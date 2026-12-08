import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { memoryStore } from "../../../memory/MemoryStore.ts";
import { rememberStyle } from "../../../memory/WorkingStyle.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { unavailable } from "../../threadAccess.ts";
import { MemoryToolkit } from "./tools.ts";

export const layer = McpToolAccess.toLayer(MemoryToolkit, {
  t3_remember: McpToolAccess.actsAsCaller(({ kind, text, replaces, category }) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const thread = yield* McpInvocationContext.requireThreadScope(scope, "This tool");
      const threadId = thread.thread.threadId;
      if (kind === "style") {
        const { changed } = yield* rememberStyle({
          text,
          replaces,
          actor: `chat:${threadId}`,
          threadId,
        });
        return { saved: changed };
      }
      const store = yield* memoryStore;
      return yield* store.remember(threadId, category ?? "fact", text);
    }).pipe(
      Effect.catchTags({
        MemoryError: (error) =>
          Effect.fail(
            new OrchestratorMcpFailure({ code: "invalid_request", message: error.message }),
          ),
        ServerSettingsError: () => Effect.fail(unavailable()),
        SqlError: () => Effect.fail(unavailable()),
      }),
    ),
  ),
});
