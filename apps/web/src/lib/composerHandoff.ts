import { type SynapseHandoff, synapseHandoffContextRecord } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { appAtomRegistry } from "~/rpc/atomRegistry";

/** The approved handoff a composer will attach to its next message, keyed by draft target. */
export const composerHandoffAtom = Atom.family((draftKey: string) =>
  Atom.make<SynapseHandoff | null>(null).pipe(
    Atom.keepAlive,
    Atom.withLabel(`synapse-handoff:composer:${draftKey}`),
  ),
);

export function setComposerHandoff(draftKey: string, handoff: SynapseHandoff | null): void {
  appAtomRegistry.set(composerHandoffAtom(draftKey), handoff);
}

/** Takes the selection for one send; it goes with that message only. */
export function takeComposerHandoffRecords(draftKey: string) {
  const handoff = appAtomRegistry.get(composerHandoffAtom(draftKey));
  if (handoff === null) return [];
  setComposerHandoff(draftKey, null);
  return [synapseHandoffContextRecord(handoff)];
}
