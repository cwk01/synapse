import * as Schema from "effect/Schema";

import { ThreadId } from "./baseSchemas.ts";

export const SynapseHandoffDraftInput = Schema.Struct({ threadId: ThreadId });

/** An editable summary of a thread, to start a fresh chat with; nothing is stored or sent. */
export const SynapseHandoffDraft = Schema.Struct({ text: Schema.String });
export type SynapseHandoffDraft = typeof SynapseHandoffDraft.Type;

export class SynapseHandoffError extends Schema.TaggedError<SynapseHandoffError>()(
  "SynapseHandoffError",
  { message: Schema.String },
) {}
