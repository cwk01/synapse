import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS synapse_memory (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL CHECK (scope IN ('personal', 'workspace', 'project', 'conversation')),
      scope_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('fact', 'decision', 'preference')),
      topic TEXT NOT NULL,
      text TEXT NOT NULL,
      normalized TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('proposed', 'approved')),
      source TEXT NOT NULL,
      source_ref TEXT NOT NULL,
      actor TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE (scope, scope_id, category, normalized)
    )
  `;
  yield* sql`
    CREATE UNIQUE INDEX IF NOT EXISTS synapse_memory_approved_topic
    ON synapse_memory (scope, scope_id, category, topic)
    WHERE status = 'approved' AND topic <> ''
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS synapse_memory_lookup ON synapse_memory (scope, scope_id, status, updated_at)
  `;
  yield* sql`
    CREATE TABLE IF NOT EXISTS synapse_memory_audit (
      id INTEGER PRIMARY KEY,
      memory_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      revision INTEGER NOT NULL,
      occurred_at TEXT NOT NULL
    )
  `;
  yield* sql`CREATE INDEX IF NOT EXISTS synapse_memory_audit_scope ON synapse_memory_audit (scope, scope_id, id)`;
});
