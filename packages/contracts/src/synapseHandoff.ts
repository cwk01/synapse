import * as Schema from "effect/Schema";

import { PositiveInt, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import type { ComposerContextRecord, OrchestrationMessageContext } from "./composerContext.ts";

export const SYNAPSE_HANDOFF_TITLE_MAX_CHARS = 120;
export const SYNAPSE_HANDOFF_TEXT_MAX_CHARS = 4_000;
/** Composer context kind that attaches an approved handoff to one message. */
const SYNAPSE_HANDOFF_CONTEXT_KIND = "synapse-handoff";

export const SynapseHandoffId = Schema.String.check(Schema.isUUID());
export type SynapseHandoffId = typeof SynapseHandoffId.Type;

export const SynapseHandoffStatus = Schema.Literals(["proposed", "approved", "revoked"]);
export type SynapseHandoffStatus = typeof SynapseHandoffStatus.Type;

const Title = TrimmedNonEmptyString.check(Schema.isMaxLength(SYNAPSE_HANDOFF_TITLE_MAX_CHARS));
const Text = TrimmedNonEmptyString.check(Schema.isMaxLength(SYNAPSE_HANDOFF_TEXT_MAX_CHARS));

export const SynapseHandoff = Schema.Struct({
  id: SynapseHandoffId,
  projectId: ProjectId,
  title: Schema.String,
  text: Schema.String,
  status: SynapseHandoffStatus,
  revision: PositiveInt,
  sourceThreadId: Schema.NullOr(ThreadId),
  createdAt: Schema.String,
  updatedAt: Schema.String,
});
export type SynapseHandoff = typeof SynapseHandoff.Type;

export const SynapseHandoffListInput = Schema.Struct({ projectId: ProjectId });
export const SynapseHandoffListResult = Schema.Struct({ handoffs: Schema.Array(SynapseHandoff) });

export const SynapseHandoffProposeInput = Schema.Struct({
  projectId: ProjectId,
  title: Title,
  text: Text,
  sourceThreadId: Schema.optional(ThreadId),
});

export const SynapseHandoffEditInput = Schema.Struct({
  id: SynapseHandoffId,
  revision: PositiveInt,
  title: Title,
  text: Text,
});

export const SynapseHandoffReviewInput = Schema.Struct({
  id: SynapseHandoffId,
  revision: PositiveInt,
});

export class SynapseHandoffError extends Schema.TaggedError<SynapseHandoffError>()(
  "SynapseHandoffError",
  {
    message: Schema.String,
    reason: Schema.Literals(["not-found", "conflict", "invalid", "unavailable"]),
  },
) {}

/** A handoff attached to a message: its id and the revision the user previewed. */
export const SynapseHandoffSelection = Schema.Struct({
  handoffId: SynapseHandoffId,
  revision: PositiveInt,
});
export type SynapseHandoffSelection = typeof SynapseHandoffSelection.Type;

const isSelection = Schema.is(SynapseHandoffSelection);

/**
 * Rides as a forward-compatible composer record, so clients that don't know it keep it intact
 * and providers never see it as prompt text; the server resolves it at run start.
 */
export function synapseHandoffContextRecord(
  handoff: Pick<SynapseHandoff, "id" | "revision" | "title">,
): ComposerContextRecord {
  return {
    version: 1,
    contextId: `synapse-handoff-${handoff.id}`,
    kind: SYNAPSE_HANDOFF_CONTEXT_KIND,
    label: handoff.title.slice(0, 200),
    payload: { handoffId: handoff.id, revision: handoff.revision },
  } as ComposerContextRecord;
}

export function synapseHandoffSelections(
  context: OrchestrationMessageContext | undefined,
): ReadonlyArray<SynapseHandoffSelection> {
  return (context?.records ?? []).flatMap((record) =>
    record.kind === SYNAPSE_HANDOFF_CONTEXT_KIND &&
    "payload" in record &&
    isSelection(record.payload)
      ? [record.payload]
      : [],
  );
}
