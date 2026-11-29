// @effect-diagnostics-next-line nodeBuiltinImport:off -- OAuth needs a cryptographically random PKCE verifier.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import * as Config from "effect/Config";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { requestUrl } from "../requestUrl.ts";
import * as EnvironmentAuth from "./EnvironmentAuth.ts";
import * as SessionStore from "./SessionStore.ts";
import { deriveAuthClientMetadata } from "./utils.ts";

const route = "/api/auth/github";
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
  Config.map(Option.filter(({ clientId, clientSecret, accountId, origin }) =>
    clientId.length > 0 &&
    Redacted.value(clientSecret).length > 0 &&
    /^[1-9][0-9]*$/.test(accountId) &&
    origin.protocol === "https:" &&
    origin.href === origin.origin + "/",
  )),
);

const requestConfig = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const settings = Option.getOrUndefined(yield* config.pipe(Effect.orElseSucceed(() => Option.none())));
  const url = Option.getOrUndefined(requestUrl(request));
  return settings && url?.origin === settings.origin.origin
    ? { request, settings, url, callback: new URL(route + "/callback", settings.origin).href }
    : undefined;
});

function hash(value: string) {
  return createHash("sha256").update(value).digest("base64url");
}

function stateFor(verifier: string) {
  return hash("synapse-github-state:" + verifier);
}

function stateMatches(state: string | null, verifier: string | undefined): verifier is string {
  return typeof verifier === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(verifier) &&
    typeof state === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(state) &&
    timingSafeEqual(Buffer.from(state), Buffer.from(stateFor(verifier)));
}

const clearVerifier = HttpServerResponse.setCookie(verifierCookie, "", {
  ...cookieOptions,
  expires: new Date(0),
});

const unavailable = HttpServerResponse.empty({ status: 404, headers });

const start = HttpRouter.add("GET", route + "/start", Effect.gen(function* () {
  const context = yield* requestConfig;
  if (!context) return unavailable;

  const verifier = randomBytes(32).toString("base64url");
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
      expires: new Date(Date.now() + 10 * 60_000),
    }),
  );
}));

async function identify(
  settings: { clientId: string; clientSecret: Redacted.Redacted<string> },
  code: string,
  callback: string,
  verifier: string,
  signal: AbortSignal,
) {
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    redirect: "error",
    signal,
    headers: { accept: "application/json" },
    body: new URLSearchParams({
      client_id: settings.clientId,
      client_secret: Redacted.value(settings.clientSecret),
      code,
      redirect_uri: callback,
      code_verifier: verifier,
    }),
  });
  if (!tokenResponse.ok) return undefined;
  const token = (await tokenResponse.json()) as { access_token?: unknown } | null;
  if (typeof token?.access_token !== "string" || !token.access_token) return undefined;

  const accountResponse = await fetch("https://api.github.com/user", {
    redirect: "error",
    signal,
    headers: {
      accept: "application/vnd.github+json",
      authorization: "Bearer " + token.access_token,
      "user-agent": "Synapse",
    },
  });
  if (!accountResponse.ok) return undefined;
  const account = (await accountResponse.json()) as { id?: unknown } | null;
  return typeof account?.id === "number" && Number.isSafeInteger(account.id)
    ? String(account.id)
    : undefined;
}

const callback = HttpRouter.add("GET", route + "/callback", Effect.gen(function* () {
  const context = yield* requestConfig;
  if (!context) return unavailable;

  const failure = HttpServerResponse.redirect("/?github_signin=failed", { headers }).pipe(clearVerifier);
  const code = context.url.searchParams.get("code");
  const verifier = context.request.cookies[verifierCookie];
  if (!code || !stateMatches(context.url.searchParams.get("state"), verifier)) {
    return yield* failure;
  }

  const accountId = yield* Effect.tryPromise({
    try: (signal) => identify(
      context.settings,
      code,
      context.callback,
      verifier,
      AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    ),
    catch: () => "github_identity_unavailable" as const,
  }).pipe(Effect.orElseSucceed(() => undefined));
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
    Effect.flatMap(({ credential }) => auth.createBrowserSession(
      credential,
      deriveAuthClientMetadata({ request: context.request }),
      previous && EnvironmentAuth.isBrowserCookieCredential(previous.source) ? previous.token : undefined,
    )),
    Effect.option,
  );
  if (Option.isNone(result)) return yield* failure;

  return yield* HttpServerResponse.redirect("/", { headers }).pipe(
    clearVerifier,
    Effect.flatMap(HttpServerResponse.setCookie(
      result.value.cookieName ?? sessions.cookieName,
      result.value.sessionToken,
      { ...cookieOptions, expires: DateTime.toDate(result.value.response.expiresAt) },
    )),
  );
}));

export const layer = Layer.mergeAll(
  start,
  callback,
  HttpRouter.add("GET", route + "/status", Effect.map(requestConfig, (context) =>
    context ? HttpServerResponse.empty({ status: 204, headers }) : unavailable,
  )),
);
