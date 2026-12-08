import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as Layer from "effect/Layer";
import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../persistence/Migrations.ts";
import { runMemoryMigrations } from "./MemoryMigrations.ts";
import { memoryStore } from "./MemoryStore.ts";

it.layer(Layer.merge(NodeSqliteClient.layer({ filename: ":memory:" }), NodeCrypto.layer))(
  "Synapse memory",
  (it) => {
    it.effect(
      "isolates targets, requires approval, prevents conflicting edits and retains deletion audit",
      () =>
        Effect.gen(function* () {
          yield* runMigrations();
          yield* runMemoryMigrations();
          const sql = yield* SqlClient.SqlClient;
          for (const projectId of ["project-a", "project-b"]) {
            yield* sql`INSERT INTO projection_projects
          (project_id, title, workspace_root, scripts_json, created_at, updated_at)
          VALUES (${projectId}, ${projectId}, ${projectId}, '[]', '2026-01-01', '2026-01-01')`;
            yield* sql`INSERT INTO orchestration_v2_projection_threads
          (thread_id, project_id, title, default_provider, runtime_mode, interaction_mode, created_at, updated_at, payload_json)
          VALUES (${projectId + "-thread"}, ${projectId}, 'Example', 'codex', 'full-access', 'default',
            '2026-01-01', '2026-01-01', '{}')`;
          }
          const store = yield* memoryStore;
          const project = { scope: "project", scopeId: "project-a" } as const;
          const other = { scope: "project", scopeId: "project-b" } as const;
          const candidate = {
            text: "Store Synapse decisions in SQLite.",
            reference: "paragraph 1",
          };
          assert.deepEqual(
            yield* store.propose(project, "owner", "text", "decision", [candidate, candidate]),
            {
              created: 1,
              duplicates: 1,
            },
          );
          const [first] = yield* store.list(project, "");
          assert.isDefined(first);
          assert.deepEqual(yield* store.list(other, ""), []);
          assert.deepEqual(yield* store.forTurn("project-a-thread", "Synapse decisions"), []);
          yield* store.review(project, "owner", first!.id, 1, {
            action: "approve",
            text: candidate.text,
            topic: "storage",
          });
          assert.lengthOf(yield* store.forTurn("project-a-thread", "Synapse decisions"), 1);
          assert.deepEqual(yield* store.forTurn("project-b-thread", "Synapse decisions"), []);
          assert.deepEqual(yield* store.forTurn("project-a-thread", "unrelated"), []);
          assert.isFalse(
            (yield* Effect.result(store.review(other, "owner", first!.id, 2, { action: "delete" })))
              ._tag === "Success",
          );
          yield* store.propose(project, "owner", "text", "decision", [
            { ...candidate, text: "Store Synapse decisions in a document." },
          ]);
          const second = (yield* store.list(project, "")).find(({ id }) => id !== first!.id);
          assert.isDefined(second);
          const conflict = yield* Effect.result(
            store.review(project, "owner", second!.id, 1, {
              action: "approve",
              text: second!.text,
              topic: "storage",
            }),
          );
          assert.strictEqual(conflict._tag, "Failure");
          assert.strictEqual(
            (yield* Effect.result(
              store.review(project, "owner", first!.id, 1, { action: "delete" }),
            ))._tag,
            "Failure",
          );
          yield* store.review(project, "owner", first!.id, 2, { action: "delete" });
          assert.deepEqual(yield* store.forTurn("project-a-thread", "Synapse decisions"), []);
          assert.lengthOf(yield* store.audit(project, first!.id), 3);
          assert.deepEqual(yield* store.audit(other, first!.id), []);
        }),
    );

    it.effect(
      "saves what a chat remembers to its own project, approved, and lets it be deleted",
      () =>
        Effect.gen(function* () {
          const store = yield* memoryStore;
          const project = { scope: "project", scopeId: "project-a" } as const;
          const note = "Deploys go through the staging container first.";
          assert.deepEqual(yield* store.remember("project-a-thread", "fact", note), {
            saved: true,
          });
          assert.deepEqual(yield* store.remember("project-a-thread", "fact", note), {
            saved: false,
          });
          assert.lengthOf(yield* store.forTurn("project-a-thread", "staging deploys"), 1);
          assert.deepEqual(yield* store.forTurn("project-b-thread", "staging deploys"), []);
          const saved = (yield* store.list(project, "")).find(({ text }) => text === note);
          assert.strictEqual(saved?.source, "chat");
          assert.strictEqual(
            (yield* Effect.result(store.remember("project-a-thread", "fact", "password: hunter22")))
              ._tag,
            "Failure",
          );
          yield* store.review(project, "owner", saved!.id, 1, { action: "delete" });
          assert.deepEqual(yield* store.forTurn("project-a-thread", "staging deploys"), []);
        }),
    );
  },
);
