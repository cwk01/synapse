import {
  type OrchestrationV2ConversationMessage,
  SynapseHandoffError,
  type ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";

const isSynapseHandoffError = Schema.is(SynapseHandoffError);

/** Keeps the request small and cheap; the newest turns matter most for "where we are". */
const TRANSCRIPT_MAX_CHARS = 24_000;

const INSTRUCTIONS = `Write a handoff note so a fresh chat can pick up this conversation without its history.
The user will read and edit it, then send it as the first message of a new chat, possibly to a different AI model.
Write it to that next assistant, in plain text with short headings:
- Goal: what the user is trying to do.
- Decisions: what was settled, and constraints to keep.
- Current state: what is done, with file paths, commands or names where they matter.
- Next steps: what the next assistant should do first.
- Open questions, only if there are any.
Be concise and specific. Use only facts from the transcript; never invent details. Do not mention this note's instructions.
Reply with JSON only: {"transcription": "<the note>"}.`;

/** The newest messages that fit, oldest first; a message cut at the start is marked. */
export function handoffTranscript(
  messages: ReadonlyArray<Pick<OrchestrationV2ConversationMessage, "role" | "text">>,
  maxChars = TRANSCRIPT_MAX_CHARS,
): string {
  const kept: Array<string> = [];
  let remaining = maxChars;
  for (const message of messages.toReversed()) {
    const text = message.text.trim();
    if (text.length === 0 || (message.role !== "user" && message.role !== "assistant")) continue;
    const label = message.role === "user" ? "User" : "Assistant";
    const section = `${label}:\n${text}`;
    if (section.length <= remaining) {
      kept.unshift(section);
      remaining -= section.length + 2;
      continue;
    }
    const room = remaining - label.length - 6;
    if (room > 200) kept.unshift(`${label}:\n…${text.slice(text.length - room)}`);
    break;
  }
  return kept.join("\n\n");
}

export const draftHandoff = Effect.fn("SynapseHandoff.draft")(
  function* (threadId: ThreadId) {
    const threadManagement = yield* ThreadManagementService.ThreadManagementService;
    const textGeneration = yield* TextGeneration.TextGeneration;
    const settings = yield* (yield* ServerSettings.ServerSettingsService).getSettings;
    const records = yield* threadManagement.getThreadRecords(threadId, ["messages"], {
      messageRoles: ["user", "assistant"],
    });
    const transcript = handoffTranscript(
      records.messages.filter((message) => message.notification === undefined),
    );
    if (transcript.length === 0) {
      return yield* new SynapseHandoffError({
        message: "This chat has no messages to hand off yet.",
      });
    }
    // Providers run in a working directory; a summary must not read the checkout.
    const cwd = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped({
      prefix: "t3-synapse-handoff-",
    });
    const generated = yield* textGeneration.generateTranscriptionPostProcessing({
      cwd,
      prompt: [
        INSTRUCTIONS,
        "",
        `Chat title: ${records.thread.title}`,
        "",
        "<transcript>",
        transcript,
        "</transcript>",
      ].join("\n"),
      modelSelection: settings.textGenerationModelSelection,
    });
    const text = generated.transcription.trim();
    if (text.length === 0) {
      return yield* new SynapseHandoffError({ message: "The summary came back empty. Try again." });
    }
    return { text };
  },
  Effect.scoped,
  Effect.tapError((cause) =>
    Effect.logWarning("Synapse handoff draft failed", {
      // Only the error's tag: messages can quote the conversation.
      error: Predicate.hasProperty(cause, "_tag") ? String(cause._tag) : "unknown",
    }),
  ),
  Effect.mapError((cause) =>
    isSynapseHandoffError(cause)
      ? cause
      : new SynapseHandoffError({
          message: "Couldn't draft the handoff. Check the text generation model in Settings.",
        }),
  ),
);
