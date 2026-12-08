import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../persistence/Migrations.ts";
import { handoffContext, handoffStore } from "./HandoffStore.ts";
import { runMemoryMigrations } from "./MemoryMigrations.ts";
import { memoryStore } from "./MemoryStore.ts";

const failureReason = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flip(effect).pipe(
    Effect.map((error) => ("reason" in error ? String(error.reason) : error._tag)),
  );

it.layer(Layer.merge(NodeSqliteClient.layer({ filename: ":memory:" }), NodeCrypto.layer))(
  "Synapse handoffs",
  (it) => {
    it.effect("attach only when approved, unchanged and in the same live project", () =>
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
        const store = yield* handoffStore;
        const proposed = yield* store.propose(
          {
            projectId: "project-a",
            title: "Auth plan",
            text: "Use passkeys for the admin panel.",
            sourceThreadId: "project-a-thread",
          },
          "operator",
        );
        assert.strictEqual(proposed.status, "proposed");
        const selection = (handoff: { id: string; revision: number }) => [
          { handoffId: handoff.id, revision: handoff.revision },
        ];

        // Proposed handoffs never attach, and automatic memory retrieval never sees handoffs.
        assert.strictEqual(
          yield* failureReason(store.resolveForThread("project-a-thread", selection(proposed))),
          "unavailable",
        );
        const edited = yield* store.edit(
          { id: proposed.id, revision: 1, title: "Auth plan", text: "Use passkeys everywhere." },
          "operator",
        );
        assert.strictEqual(
          yield* failureReason(store.approve({ id: proposed.id, revision: 1 }, "owner")),
          "conflict",
        );
        const approved = yield* store.approve(
          { id: edited.id, revision: edited.revision },
          "owner",
        );
        const memory = yield* memoryStore;
        assert.deepEqual(yield* memory.forTurn("project-a-thread", "passkeys everywhere"), []);

        // Attaches in project A only, with the exact approved text.
        const [attached] = yield* store.resolveForThread("project-a-thread", selection(approved));
        assert.include(handoffContext(attached!).text, "Use passkeys everywhere.");
        assert.strictEqual(
          yield* failureReason(store.resolveForThread("project-b-thread", selection(approved))),
          "unavailable",
        );
        assert.strictEqual(
          yield* failureReason(store.resolve("project-b", selection(approved))),
          "unavailable",
        );
        assert.deepEqual(yield* store.list("project-b"), []);

        // Approved text is frozen; a stale preview revision is rejected.
        assert.strictEqual(
          yield* failureReason(
            store.edit(
              { id: approved.id, revision: approved.revision, title: "x", text: "y" },
              "operator",
            ),
          ),
          "conflict",
        );
        assert.strictEqual(
          yield* failureReason(
            store.resolve("project-a", [{ handoffId: approved.id, revision: edited.revision }]),
          ),
          "unavailable",
        );

        // Revoked: kept in the list, never attachable.
        const revoked = yield* store.revoke(
          { id: approved.id, revision: approved.revision },
          "owner",
        );
        assert.strictEqual(revoked.status, "revoked");
        assert.deepEqual(
          (yield* store.list("project-a")).map(({ status }) => status),
          ["revoked"],
        );
        assert.strictEqual(
          yield* failureReason(store.resolve("project-a", selection(approved))),
          "unavailable",
        );
        const actions = yield* sql<{ readonly action: string }>`
          SELECT action FROM synapse_memory_audit WHERE memory_id = ${approved.id} ORDER BY id`;
        assert.deepEqual(
          actions.map(({ action }) => action),
          ["handoff.proposed", "handoff.edit", "handoff.approve", "handoff.revoke"],
        );

        // A deleted project's handoffs are ineligible immediately.
        const second = yield* store.propose(
          { projectId: "project-a", title: "Next", text: "Ship the slice." },
          "operator",
        );
        const live = yield* store.approve({ id: second.id, revision: 1 }, "owner");
        yield* sql`UPDATE projection_projects SET deleted_at = '2026-02-01' WHERE project_id = 'project-a'`;
        assert.strictEqual(
          yield* failureReason(store.resolve("project-a", selection(live))),
          "unavailable",
        );
        assert.strictEqual(yield* failureReason(store.list("project-a")), "not-found");

        // Credentials and cross-project source conversations are refused.
        assert.strictEqual(
          yield* failureReason(
            store.propose(
              { projectId: "project-b", title: "Keys", text: "token ghp_" + "a".repeat(36) },
              "operator",
            ),
          ),
          "invalid",
        );
        assert.strictEqual(
          yield* failureReason(
            store.propose(
              {
                projectId: "project-b",
                title: "Plan",
                text: "Notes",
                sourceThreadId: "project-a-thread",
              },
              "operator",
            ),
          ),
          "invalid",
        );
      }),
    );
  },
);
