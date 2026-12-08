import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as SynapseMcpServers from "./SynapseMcpServers.ts";

const withHome = <A, E, R>(use: (home: string) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const home = yield* fs.makeTempDirectoryScoped({ prefix: "synapse-mcp-" });
    return yield* use(home).pipe(
      Effect.provideService(HostProcess.HomeDirectory, home),
      Effect.provideService(HostProcess.Environment, {}),
    );
  }).pipe(Effect.scoped);

const noInstances = { providerInstances: {} };

it.layer(NodeServices.layer)("Synapse MCP servers", (it) => {
  it.effect("adds a server to both providers and keeps everything else in their files", () =>
    withHome((home) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const claudePath = path.join(home, ".claude.json");
        const codexPath = path.join(home, ".codex", "config.toml");
        yield* fs.makeDirectory(path.dirname(codexPath), { recursive: true });
        yield* fs.writeFileString(claudePath, JSON.stringify({ numStartups: 3 }));
        yield* fs.writeFileString(
          codexPath,
          '# my settings\nmodel = "gpt-5.4"\n\n[mcp_servers.local]\ncommand = "npx"\n',
        );

        const result = yield* SynapseMcpServers.add(noInstances, {
          name: "cwk5",
          url: "https://mcp.cwk5.com/mcp",
          token: 'se"cret',
        });

        assert.deepStrictEqual(result.servers, [
          {
            name: "cwk5",
            url: "https://mcp.cwk5.com/mcp",
            providers: ["codex", "claude"],
            hasToken: true,
          },
          { name: "local", url: null, providers: ["codex"], hasToken: false },
        ]);
        const claude = JSON.parse(yield* fs.readFileString(claudePath));
        assert.strictEqual(claude.numStartups, 3);
        assert.deepStrictEqual(claude.mcpServers.cwk5, {
          type: "http",
          url: "https://mcp.cwk5.com/mcp",
          headers: { Authorization: 'Bearer se"cret' },
        });
        const codex = yield* fs.readFileString(codexPath);
        assert.isTrue(codex.startsWith("# my settings\n"));
        assert.include(codex, '[mcp_servers.cwk5]\nurl = "https://mcp.cwk5.com/mcp"');
        assert.isTrue(yield* fs.exists(`${codexPath}.synapse-bak`));

        const again = yield* Effect.flip(
          SynapseMcpServers.add(noInstances, { name: "cwk5", url: "https://example.com/mcp" }),
        );
        assert.include(again.message, "already exists");
      }),
    ),
  );

  it.effect("removes only that server's tables", () =>
    withHome((home) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const codexPath = path.join(home, ".codex", "config.toml");
        yield* SynapseMcpServers.add(noInstances, {
          name: "supabase",
          url: "https://mcp.supabase.com/mcp",
        });
        yield* fs.writeFileString(
          codexPath,
          `${yield* fs.readFileString(codexPath)}[mcp_servers.supabase.tools]\nenabled = true\n\n[profiles.fast]\nmodel = "x"\n`,
        );

        const result = yield* SynapseMcpServers.remove(noInstances, "supabase");

        assert.deepStrictEqual(result.servers, []);
        const codex = yield* fs.readFileString(codexPath);
        assert.notInclude(codex, "supabase");
        assert.include(codex, '[profiles.fast]\nmodel = "x"');
        const claude = JSON.parse(yield* fs.readFileString(path.join(home, ".claude.json")));
        assert.deepStrictEqual(claude.mcpServers, {});
      }),
    ),
  );

  it.effect("writes to every Claude and Codex home an instance uses", () =>
    withHome((home) =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const files = yield* SynapseMcpServers.configFiles({
          providerInstances: {
            [ProviderInstanceId.make("codex_work")]: {
              driver: ProviderDriverKind.make("codex"),
              config: { homePath: path.join(home, "work-codex") },
            },
            [ProviderInstanceId.make("claude_work")]: {
              driver: ProviderDriverKind.make("claudeAgent"),
              config: { homePath: path.join(home, "work-claude") },
            },
          },
        });
        assert.deepStrictEqual(
          files.map((file) => file.path),
          [
            path.join(home, ".codex", "config.toml"),
            path.join(home, "work-codex", "config.toml"),
            path.join(home, ".claude.json"),
            path.join(home, "work-claude", ".claude.json"),
          ],
        );
      }),
    ),
  );

  it.effect("refuses a broken config file instead of overwriting it", () =>
    withHome((home) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* fs.writeFileString(path.join(home, ".claude.json"), "{ not json");
        const error = yield* Effect.flip(
          SynapseMcpServers.add(noInstances, { name: "x", url: "https://example.com/mcp" }),
        );
        assert.include(error.message, "not valid JSON");
        assert.strictEqual(yield* fs.readFileString(path.join(home, ".claude.json")), "{ not json");
      }),
    ),
  );
});
