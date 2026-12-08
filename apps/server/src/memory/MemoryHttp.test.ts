import { AuthSessionId } from "@t3tools/contracts";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { HttpRouter } from "effect/http";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import { runMigrations } from "../persistence/Migrations.ts";
import * as ServerSettings from "../serverSettings.ts";
import { runMemoryMigrations } from "./MemoryMigrations.ts";
import * as MemoryHttp from "./MemoryHttp.ts";

it("requires management access and keeps preview read-only", async () => {
  const database = NodeSqliteClient.layer({ filename: ":memory:" });
  const dependencies = Layer.mergeAll(
    Layer.effectDiscard(Effect.andThen(runMigrations(), runMemoryMigrations())).pipe(
      Layer.provideMerge(database),
    ),
    NodeCrypto.layer,
    ServerSettings.layerTest(),
    Layer.mock(EnvironmentAuth.EnvironmentAuth)({
      authenticateHttpRequest: (request) => {
        const token = request.headers.authorization;
        if (!token) return Effect.fail(new EnvironmentAuth.ServerAuthMissingCredentialError({}));
        return Effect.succeed({
          sessionId: AuthSessionId.make(token),
          subject: "fixture",
          method: "bearer-access-token",
          scopes:
            token === "owner"
              ? ["settings:write", "orchestration:operate"]
              : ["orchestration:read"],
        });
      },
    }),
  );
  const { handler, dispose } = HttpRouter.toWebHandler(
    MemoryHttp.layer.pipe(Layer.provideMerge(dependencies)),
    { disableLogger: true },
  );
  const call = (authorization: string, input: Record<string, unknown>) =>
    handler(
      new Request("http://localhost/api/synapse/memory", {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify({ scope: "workspace", ...input }),
      }),
    );
  try {
    assert.equal((await call("", { action: "list" })).status, 401);
    assert.equal((await call("reader", { action: "list" })).status, 403);
    const fields = { format: "text", category: "fact", source: "SQLite stores Synapse memories." };
    const preview = await call("owner", { action: "preview", ...fields });
    assert.equal(preview.status, 200);
    const before = await call("owner", { action: "list" });
    assert.deepEqual(await before.json(), { entries: [] });

    const confirmed = await call("owner", { action: "confirm", selected: [0], ...fields });
    assert.equal(confirmed.status, 200);
    assert.deepEqual(await confirmed.json(), { created: 1, duplicates: 0 });
    const after = await call("owner", { action: "list" });
    const result = (await after.json()) as { entries: { status: string }[] };
    assert.equal(result.entries[0]?.status, "proposed");
  } finally {
    await dispose();
  }
});
