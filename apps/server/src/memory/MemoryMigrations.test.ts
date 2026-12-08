import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { migrationManifest, runMigrations } from "../persistence/Migrations.ts";
import Migration0001 from "./Migrations/1_SynapseMemory.ts";
import { runMemoryMigrations } from "./MemoryMigrations.ts";

const upstreamHistory = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly migration_id: number; readonly name: string }>`
    SELECT migration_id, name FROM effect_sql_migrations ORDER BY migration_id`;
  return rows.map(({ migration_id, name }) => [migration_id, name] as const);
});

it.layer(NodeSqliteClient.layer({ filename: ":memory:" }))("Synapse memory migrations", (it) => {
  it.effect("adopts a staging database that recorded the schema as upstream id 121", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations();
      yield* Migration0001;
      yield* sql`INSERT INTO effect_sql_migrations (migration_id, name) VALUES (121, 'SynapseMemory')`;
      yield* sql`INSERT INTO synapse_memory
        (id, scope, scope_id, category, topic, text, normalized, status, source, source_ref, actor, updated_at)
        VALUES ('kept', 'workspace', '', 'fact', '', 'Kept', 'kept', 'approved', 'text', '', 'owner', '2026-01-01')`;
      yield* sql`INSERT INTO synapse_memory
        (id, scope, scope_id, category, topic, text, normalized, status, source, source_ref, actor, updated_at)
        VALUES ('pending', 'project', 'p', 'fact', '', 'Pending', 'pending', 'proposed', 'text', '', 'owner', '2026-01-01')`;

      yield* runMemoryMigrations();
      // Reopening runs it again; nothing changes the second time.
      yield* runMemoryMigrations();

      assert.deepStrictEqual(yield* upstreamHistory, migrationManifest);
      const ledger = yield* sql<{ readonly name: string }>`SELECT name FROM synapse_sql_migrations`;
      assert.deepStrictEqual(
        ledger.map(({ name }) => name),
        ["SynapseMemory", "SynapseHandoffs"],
      );
      const rows = yield* sql<{ readonly id: string; readonly status: string }>`
        SELECT id, status FROM synapse_memory ORDER BY id`;
      assert.deepStrictEqual(
        rows.map(({ id, status }) => [id, status]),
        [
          ["kept", "approved"],
          ["pending", "proposed"],
        ],
      );
    }),
  );
});
