// @effect-diagnostics-next-line nodeBuiltinImport:off -- OAuth needs a cryptographically random PKCE verifier.
import * as NodeCrypto from "node:crypto";
import * as Config from "effect/Config";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import {
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import { requestUrl } from "../requestUrl.ts";
import * as EnvironmentAuth from "./EnvironmentAuth.ts";
import * as SessionStore from "./SessionStore.ts";
import { deriveAuthClientMetadata } from "./utils.ts";

const startRoute = "/api/auth/github/start";
const callbackRoute = "/api/auth/github/callback";
const statusRoute = "/api/auth/github/status";
const verifierCookie = "__Host-synapse-github-pkce";
const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

const config = Config.all({
  clientId: Config.String("SYNAPSE_GITHUB_CLIENT_ID"),
  clientSecret: Config.String("SYNAPSE_GITHUB_CLIENT_SECRET").pipe(Config.map(Redacted.make)),
  accountId: Config.String("SYNAPSE_GITHUB_ACCOUNT_ID"),
  origin: Config.URL("SYNAPSE_GITHUB_ORIGIN"),
}).pipe(
  Config.option,
  Config.map(
    Option.filter(
      ({ clientId, clientSecret, accountId, origin }) =>
        clientId.length > 0 &&
        Redacted.value(clientSecret).length > 0 &&
        /^[1-9][0-9]*$/.test(accountId) &&
        origin.protocol === "https:" &&
        origin.href === origin.origin + "/",
    ),
  ),
);

const requestConfig = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const settings = Option.getOrUndefined(
    yield* config.pipe(Effect.orElseSucceed(() => Option.none())),
  );
  const url = Option.getOrUndefined(requestUrl(request));
  return settings && url?.origin === settings.origin.origin
    ? { request, settings, url, callback: new URL(callbackRoute, settings.origin).href }
    : undefined;
});

function hash(value: string) {
  return NodeCrypto.createHash("sha256").update(value).digest("base64url");
}

function stateFor(verifier: string) {
  return hash("synapse-github-state:" + verifier);
}

function stateMatches(state: string | null, verifier: string | undefined): verifier is string {
  return (
    typeof verifier === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(verifier) &&
    typeof state === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(state) &&
    NodeCrypto.timingSafeEqual(Buffer.from(state), Buffer.from(stateFor(verifier)))
  );
}

const clearVerifier = HttpServerResponse.setCookie(verifierCookie, "", {
  ...cookieOptions,
  maxAge: 0,
});

const unavailable = HttpServerResponse.empty({ status: 404, headers });

const start = HttpRouter.add(
  "GET",
  startRoute,
  Effect.gen(function* () {
    const context = yield* requestConfig;
    if (!context) return unavailable;

    const verifier = NodeCrypto.randomBytes(32).toString("base64url");
    const authorize = new URL("https://github.com/login/oauth/authorize");
    authorize.search = new URLSearchParams({
      client_id: context.settings.clientId,
      redirect_uri: context.callback,
      state: stateFor(verifier),
      code_challenge: hash(verifier),
      code_challenge_method: "S256",
      allow_signup: "false",
      scope: "",
    }).toString();

    return yield* HttpServerResponse.redirect(authorize.href, { headers }).pipe(
      HttpServerResponse.setCookie(verifierCookie, verifier, {
        ...cookieOptions,
        maxAge: "10 minutes",
      }),
    );
  }),
);

const TokenResponse = Schema.Struct({ access_token: Schema.NonEmptyString });
const AccountResponse = Schema.Struct({ id: Schema.Int });

const identify = Effect.fn("GitHubSignIn.identify")(function* (
  settings: { clientId: string; clientSecret: Redacted.Redacted<string> },
  code: string,
  callback: string,
  verifier: string,
) {
  // Non-2xx, redirects included, fail the sign-in.
  const http = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
  const token = yield* HttpClientRequest.post("https://github.com/login/oauth/access_token").pipe(
    HttpClientRequest.acceptJson,
    HttpClientRequest.bodyUrlParams({
      client_id: settings.clientId,
      client_secret: Redacted.value(settings.clientSecret),
      code,
      redirect_uri: callback,
      code_verifier: verifier,
    }),
    http.execute,
    Effect.flatMap(HttpClientResponse.schemaBodyJson(TokenResponse)),
  );
  const account = yield* HttpClientRequest.get("https://api.github.com/user").pipe(
    HttpClientRequest.setHeaders({
      accept: "application/vnd.github+json",
      "user-agent": "Synapse",
    }),
    HttpClientRequest.bearerToken(token.access_token),
    http.execute,
    Effect.flatMap(HttpClientResponse.schemaBodyJson(AccountResponse)),
  );
  return Number.isSafeInteger(account.id) ? String(account.id) : undefined;
});

const callback = HttpRouter.add(
  "GET",
  callbackRoute,
  Effect.gen(function* () {
    const context = yield* requestConfig;
    if (!context) return unavailable;

    const failure = HttpServerResponse.redirect("/?github_signin=failed", { headers }).pipe(
      clearVerifier,
    );
    const code = context.url.searchParams.get("code");
    const verifier = context.request.cookies[verifierCookie];
    if (!code || !stateMatches(context.url.searchParams.get("state"), verifier)) {
      return yield* failure;
    }

    const accountId = yield* identify(context.settings, code, context.callback, verifier).pipe(
      Effect.timeout("10 seconds"),
      Effect.orElseSucceed(() => undefined),
    );
    if (accountId !== context.settings.accountId) return yield* failure;

    const auth = yield* EnvironmentAuth.EnvironmentAuth;
    const sessions = yield* SessionStore.SessionStore;
    const previous = EnvironmentAuth.selectRequestCredential(
      context.request,
      sessions.cookieName,
      sessions.legacyCookieName,
    );
    // Use the same policy checks and browser-session issuance as standard device pairing.
    const result = yield* auth.issuePairingCredential({ label: "GitHub sign-in" }).pipe(
      Effect.flatMap(({ credential }) =>
        auth.createBrowserSession(
          credential,
          deriveAuthClientMetadata({ request: context.request }),
          previous && EnvironmentAuth.isBrowserCookieCredential(previous.source)
            ? previous.token
            : undefined,
        ),
      ),
      Effect.option,
    );
    if (Option.isNone(result)) return yield* failure;

    return yield* HttpServerResponse.redirect("/", { headers }).pipe(
      clearVerifier,
      Effect.flatMap(
        HttpServerResponse.setCookie(
          result.value.cookieName ?? sessions.cookieName,
          result.value.sessionToken,
          { ...cookieOptions, expires: DateTime.toDate(result.value.response.expiresAt) },
        ),
      ),
    );
  }),
);

export const layer = Layer.mergeAll(
  start,
  callback,
  HttpRouter.add(
    "GET",
    statusRoute,
    Effect.map(requestConfig, (context) =>
      context ? HttpServerResponse.empty({ status: 204, headers }) : unavailable,
    ),
  ),
);
