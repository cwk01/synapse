import {
  ClaudeSettings,
  CodexSettings,
  type ServerSettings,
  type SynapseMcpProvider,
  type SynapseMcpServer,
  type SynapseMcpServerAddInput,
  SynapseMcpServerError,
  type SynapseMcpServerList,
} from "@t3tools/contracts";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as SmolToml from "smol-toml";

import { claudeAccountConfigPath } from "../provider/claudeResetCredits.ts";
import { resolveClaudeHomePath } from "../provider/Drivers/ClaudeHome.ts";
import { resolveCodexHomeLayout } from "../provider/Drivers/CodexHomeLayout.ts";

interface ConfigFile {
  readonly provider: SynapseMcpProvider;
  readonly path: string;
}

interface Entry {
  readonly url: string | null;
  readonly hasToken: boolean;
}

const decodeCodex = Schema.decodeUnknownOption(CodexSettings);
const decodeClaude = Schema.decodeUnknownOption(ClaudeSettings);
const isSynapseMcpServerError = Schema.is(SynapseMcpServerError);
const failure = (message: string) => new SynapseMcpServerError({ message });

const record = (value: unknown): Record<string, unknown> =>
  Predicate.isObject(value) && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const entryOf = (value: unknown, tokenKeys: ReadonlyArray<string>): Entry => {
  const server = record(value);
  return {
    url: typeof server.url === "string" ? server.url : null,
    hasToken: tokenKeys.some((key) => server[key] !== undefined),
  };
};

/** Every config file a Claude or Codex instance on this server reads, default ones included. */
export const configFiles = Effect.fn("SynapseMcpServers.configFiles")(function* (
  settings: Pick<ServerSettings, "providerInstances">,
) {
  const environment = yield* HostProcess.Environment;
  const instances = Object.values(settings.providerInstances);
  const configs = (driver: string) => [
    {},
    ...instances
      .filter((instance) => instance.driver === driver && instance.enabled !== false)
      .map((instance) => instance.config ?? {}),
  ];
  const files: ConfigFile[] = [];
  for (const config of configs("codex")) {
    const decoded = decodeCodex(config);
    if (Option.isNone(decoded)) continue;
    const layout = yield* resolveCodexHomeLayout(
      decoded.value.homePath === "" && environment.CODEX_HOME
        ? { ...decoded.value, homePath: environment.CODEX_HOME }
        : decoded.value,
    );
    files.push({
      provider: "codex",
      path: (yield* Path.Path).join(layout.sharedHomePath, "config.toml"),
    });
  }
  for (const config of configs("claudeAgent")) {
    const decoded = decodeClaude(config);
    if (Option.isNone(decoded)) continue;
    const custom = decoded.value.homePath.trim() !== "" || Boolean(environment.CLAUDE_CONFIG_DIR);
    const directory = yield* resolveClaudeHomePath(decoded.value, environment);
    files.push({
      provider: "claude",
      path: yield* claudeAccountConfigPath(custom ? directory : undefined),
    });
  }
  return files.filter(
    (file, index) => files.findIndex((other) => other.path === file.path) === index,
  );
});

const readText = Effect.fn("SynapseMcpServers.readText")(function* (path: string) {
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(path))) return "";
  return yield* fs.readFileString(path);
});

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const parseClaude = (text: string) =>
  (text.trim() === "" ? Effect.succeed({}) : decodeJson(text)).pipe(
    Effect.map(record),
    Effect.mapError(() =>
      failure("Claude's config file is not valid JSON. Fix it before adding servers."),
    ),
  );

const parseCodex = (text: string) =>
  Effect.try({
    try: () => record(SmolToml.parse(text)),
    catch: () => failure("Codex's config.toml is not valid TOML. Fix it before adding servers."),
  });

const serversIn = Effect.fn("SynapseMcpServers.serversIn")(function* (file: ConfigFile) {
  const text = yield* readText(file.path).pipe(
    Effect.mapError(() => failure(`Couldn't read ${file.path}.`)),
  );
  if (file.provider === "claude") {
    const servers = record((yield* parseClaude(text)).mcpServers);
    return Object.entries(servers).map(
      ([name, value]) => [name, entryOf(value, ["headers"])] as const,
    );
  }
  const servers = record((yield* parseCodex(text)).mcp_servers);
  return Object.entries(servers).map(
    ([name, value]) =>
      [name, entryOf(value, ["http_headers", "env_http_headers", "bearer_token_env_var"])] as const,
  );
});

export const list = Effect.fn("SynapseMcpServers.list")(function* (
  settings: Pick<ServerSettings, "providerInstances">,
) {
  const files = yield* configFiles(settings);
  const byName = new Map<string, SynapseMcpServer>();
  for (const file of files) {
    for (const [name, entry] of yield* serversIn(file)) {
      const known = byName.get(name);
      byName.set(name, {
        name,
        url: known?.url ?? entry.url,
        providers: [...new Set([...(known?.providers ?? []), file.provider])],
        hasToken: (known?.hasToken ?? false) || entry.hasToken,
      });
    }
  }
  return {
    servers: [...byName.values()].toSorted((a, b) => a.name.localeCompare(b.name)),
    files,
  } satisfies SynapseMcpServerList;
});

const tomlString = (value: string) => JSON.stringify(value);
// Claude rewrites this file itself; keep it as readable as Claude leaves it.
const prettyJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** Lines of the `[mcp_servers.<name>]` table and its subtables, so the rest of the file keeps its comments. */
const withoutCodexServer = (text: string, name: string) => {
  const header = /^\s*\[\s*mcp_servers\s*\.\s*(?:"([^"]+)"|([A-Za-z0-9_-]+))(?:\s*\.[^\]]*)?\s*\]/u;
  let skipping = false;
  return text
    .split("\n")
    .filter((line) => {
      if (/^\s*\[/u.test(line)) {
        const match = header.exec(line);
        skipping = match !== null && (match[1] ?? match[2]) === name;
      }
      return !skipping;
    })
    .join("\n");
};

const write = Effect.fn("SynapseMcpServers.write")(function* (file: ConfigFile, contents: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(path.dirname(file.path), { recursive: true });
  if (yield* fs.exists(file.path)) yield* fs.copyFile(file.path, `${file.path}.synapse-bak`);
  yield* writeFileStringAtomically({ filePath: file.path, contents });
});

const addTo = Effect.fn("SynapseMcpServers.addTo")(function* (
  file: ConfigFile,
  input: SynapseMcpServerAddInput,
) {
  const text = yield* readText(file.path);
  if (file.provider === "claude") {
    const config = yield* parseClaude(text);
    const servers = record(config.mcpServers);
    if (servers[input.name] !== undefined) return false;
    const server = {
      type: "http",
      url: input.url,
      ...(input.token ? { headers: { Authorization: `Bearer ${input.token}` } } : {}),
    };
    yield* write(file, prettyJson({ ...config, mcpServers: { ...servers, [input.name]: server } }));
    return true;
  }
  if (record((yield* parseCodex(text)).mcp_servers)[input.name] !== undefined) return false;
  const block = [
    `[mcp_servers.${input.name}]`,
    `url = ${tomlString(input.url)}`,
    ...(input.token
      ? [`http_headers = { Authorization = ${tomlString(`Bearer ${input.token}`)} }`]
      : []),
  ].join("\n");
  const next = `${text.trimEnd()}${text.trim() === "" ? "" : "\n\n"}${block}\n`;
  yield* parseCodex(next);
  yield* write(file, next);
  return true;
});

const removeFrom = Effect.fn("SynapseMcpServers.removeFrom")(function* (
  file: ConfigFile,
  name: string,
) {
  const text = yield* readText(file.path);
  if (file.provider === "claude") {
    const config = yield* parseClaude(text);
    const servers = record(config.mcpServers);
    if (servers[name] === undefined) return;
    const { [name]: _removed, ...rest } = servers;
    yield* write(file, prettyJson({ ...config, mcpServers: rest }));
    return;
  }
  if (record((yield* parseCodex(text)).mcp_servers)[name] === undefined) return;
  const next = withoutCodexServer(text, name);
  if (record((yield* parseCodex(next)).mcp_servers)[name] !== undefined) {
    return yield* failure(`Remove ${name} from ${file.path} by hand: it is not in its own table.`);
  }
  yield* write(file, next);
});

const fileFailure = (file: ConfigFile) =>
  Effect.mapError((error: unknown) =>
    isSynapseMcpServerError(error)
      ? error
      : failure(`Couldn't update ${file.path}. Check that the server can write to it.`),
  );

export const add = Effect.fn("SynapseMcpServers.add")(function* (
  settings: Pick<ServerSettings, "providerInstances">,
  input: SynapseMcpServerAddInput,
) {
  const files = yield* configFiles(settings);
  // Read every file first, so one broken file stops the change before any file is written.
  for (const file of files) yield* serversIn(file);
  let added = false;
  for (const file of files) {
    added = (yield* addTo(file, input).pipe(fileFailure(file))) || added;
  }
  if (!added) return yield* failure(`${input.name} already exists. Remove it first to change it.`);
  return yield* list(settings);
});

export const remove = Effect.fn("SynapseMcpServers.remove")(function* (
  settings: Pick<ServerSettings, "providerInstances">,
  name: string,
) {
  const files = yield* configFiles(settings);
  for (const file of files) yield* serversIn(file);
  for (const file of files) {
    yield* removeFrom(file, name).pipe(fileFailure(file));
  }
  return yield* list(settings);
});
