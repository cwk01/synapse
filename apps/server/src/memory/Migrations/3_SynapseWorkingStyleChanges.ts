import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS synapse_working_style_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      before TEXT NOT NULL,
      after TEXT NOT NULL,
      actor TEXT NOT NULL,
      thread_id TEXT,
      changed_at TEXT NOT NULL,
      undone_at TEXT
    )
  `;
});
