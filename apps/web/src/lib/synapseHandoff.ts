import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { msg } from "gt-react";

import { toastManager } from "~/components/ui/toast";
import type { NewThreadHandler } from "~/hooks/useHandleNewThread";
import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { serverEnvironment } from "~/state/server";

/**
 * Drafts a summary of a chat and opens a new chat in the same project and checkout with it in
 * the composer. Nothing is sent: the user edits the draft and picks the model first.
 */
export async function handOffToNewChat(
  thread: {
    readonly environmentId: EnvironmentId;
    readonly id: ThreadId;
    readonly projectId: ProjectId;
    readonly branch: string | null;
    readonly worktreePath: string | null;
  },
  handleNewThread: NewThreadHandler,
): Promise<void> {
  const toastId = toastManager.add({
    type: "loading",
    title: m(msg("Drafting handoff…")),
    timeout: 0,
  });
  const result = await runAtomCommand(
    appAtomRegistry,
    serverEnvironment.draftSynapseHandoff,
    { environmentId: thread.environmentId, input: { threadId: thread.id } },
    { reportFailure: false },
  );
  toastManager.close(toastId);
  if (result._tag === "Failure") {
    toastManager.add({
      type: "error",
      title: m(msg("Couldn't draft the handoff")),
      description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? undefined,
    });
    return;
  }
  await handleNewThread(scopeProjectRef(thread.environmentId, thread.projectId), {
    branch: thread.branch,
    worktreePath: thread.worktreePath,
    envMode: thread.worktreePath ? "worktree" : "local",
    startFromOrigin: false,
    prompt: result.value.text,
  });
}
