import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { appAtomRegistry } from "~/rpc/atomRegistry";

/** The thread whose Create handoff dialog is open; menus close as they run, so the root hosts it. */
export const createHandoffDialogThreadAtom = Atom.make<ScopedThreadRef | null>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("synapse-handoff:create-dialog-thread"),
);

export function openCreateHandoffDialog(threadRef: ScopedThreadRef): void {
  appAtomRegistry.set(createHandoffDialogThreadAtom, threadRef);
}
