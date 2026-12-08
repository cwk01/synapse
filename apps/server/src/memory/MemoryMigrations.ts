import * as Effect from "effect/Effect";
import * as Migrator from "effect/sql/Migrator";
import * as SqlClient from "effect/sql/SqlClient";

import Migration0001 from "./Migrations/1_SynapseMemory.ts";
import Migration0002 from "./Migrations/2_SynapseHandoffs.ts";

// Upstream's migrator skips every id at or below the highest recorded one, so Synapse keeps its own
// ledger instead of claiming ids in upstream's sequence.
const run = Migrator.make({});

export const runMemoryMigrations = Effect.fn("SynapseMemory.runMigrations")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const ledger = yield* sql`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'effect_sql_migrations'
  `;
  // Staging builds recorded this schema as upstream id 121; release that id for upstream.
  if (ledger.length > 0) {
    yield* sql`DELETE FROM effect_sql_migrations
      WHERE migration_id = 121 AND name = 'SynapseMemory'`;
  }
  return yield* run({
    loader: Migrator.fromRecord({
      "1_SynapseMemory": Migration0001,
      "2_SynapseHandoffs": Migration0002,
    }),
    table: "synapse_sql_migrations",
  });
});
