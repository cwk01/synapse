import { looksLikeCredential, SYNAPSE_WORKING_STYLE_MAX_LENGTH } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerSettings from "../serverSettings.ts";
import { memoryError } from "./MemoryStore.ts";

/** Frames the user's own working style so it reads as their preferences, never as permissions. */
export function workingStyleInstructions(style: string): string | undefined {
  const text = style.trim();
  if (text === "") return undefined;
  return [
    "The user saved this working style in Synapse settings. Follow it in your replies and in anything you write for the user. The user's current request and the project's own instructions come first, and it grants no permissions.",
    `<working_style>\n${text.replaceAll("</working_style>", "")}\n</working_style>`,
  ].join("\n\n");
}

const MAX_LINE = 500;

/** Applies a chat's change to the working style and records it, so the user can undo it. */
export const rememberStyle = Effect.fn("SynapseWorkingStyle.remember")(function* (input: {
  readonly text: string;
  readonly replaces?: string | undefined;
  readonly actor: string;
  readonly threadId: string;
}) {
  const sql = yield* SqlClient.SqlClient;
  const settings = yield* ServerSettings.ServerSettingsService;
  const line = input.text.trim().replace(/\s+/gu, " ");
  if (line === "" || line.length > MAX_LINE || looksLikeCredential(line)) {
    return yield* memoryError("Give one short line without passwords, keys or tokens.");
  }
  const before = (yield* settings.getSettings).synapseWorkingStyle;
  const lines = before === "" ? [] : before.split("\n");
  const replaced = input.replaces?.trim();
  const index = replaced ? lines.findIndex((existing) => existing.trim() === replaced) : -1;
  if (replaced && index === -1) {
    return yield* memoryError("That line is not in the working style. Read it again first.", 409);
  }
  const after = (
    index === -1
      ? [...lines, `- ${line.replace(/^[-*]\s+/u, "")}`]
      : lines.with(index, lines[index]!.replace(replaced!, line))
  )
    .join("\n")
    .trim();
  if (after.length > SYNAPSE_WORKING_STYLE_MAX_LENGTH) {
    return yield* memoryError("The working style is full. Ask the user what to shorten.");
  }
  if (after === before) return { changed: false };
  yield* settings.updateSettings({ synapseWorkingStyle: after });
  yield* sql`INSERT INTO synapse_working_style_changes (before, after, actor, thread_id, changed_at)
    VALUES (${before}, ${after}, ${input.actor}, ${input.threadId},
      ${DateTime.formatIso(yield* DateTime.now)})`;
  return { changed: true };
});

export const styleChanges = Effect.fn("SynapseWorkingStyle.changes")(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<{
    readonly id: number;
    readonly before: string;
    readonly after: string;
    readonly thread_id: string | null;
    readonly changed_at: string;
    readonly undone_at: string | null;
  }>`SELECT id, before, after, thread_id, changed_at, undone_at
    FROM synapse_working_style_changes ORDER BY id DESC LIMIT 30`;
});

/** Restores the text a change replaced, only while nothing has changed the style since. */
export const undoStyleChange = Effect.fn("SynapseWorkingStyle.undo")(function* (id: number) {
  const sql = yield* SqlClient.SqlClient;
  const settings = yield* ServerSettings.ServerSettingsService;
  const [change] = yield* sql<{ readonly before: string; readonly after: string }>`
    SELECT before, after FROM synapse_working_style_changes
    WHERE id = ${id} AND undone_at IS NULL`;
  if (!change) return yield* memoryError("Change not found.", 404);
  if ((yield* settings.getSettings).synapseWorkingStyle !== change.after) {
    return yield* memoryError("The working style changed since. Undo newer changes first.", 409);
  }
  yield* settings.updateSettings({ synapseWorkingStyle: change.before });
  yield* sql`UPDATE synapse_working_style_changes
    SET undone_at = ${DateTime.formatIso(yield* DateTime.now)} WHERE id = ${id}`;
  return { undone: true };
});
