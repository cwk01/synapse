import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// A table of its own: handoffs reach a turn only by explicit selection, never through forTurn,
// and the revoked state needs no rebuild of synapse_memory's CHECK constraints.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS synapse_handoffs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('proposed', 'approved', 'revoked')),
      revision INTEGER NOT NULL DEFAULT 1,
      source_thread_id TEXT,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS synapse_handoffs_project ON synapse_handoffs (project_id, updated_at)
  `;
});
