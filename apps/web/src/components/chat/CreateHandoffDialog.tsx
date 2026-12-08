import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  type ScopedThreadRef,
  SYNAPSE_HANDOFF_TEXT_MAX_CHARS,
  SYNAPSE_HANDOFF_TITLE_MAX_CHARS,
} from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useThreadProjection } from "~/state/entities";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { createHandoffDialogThreadAtom } from "./handoffDialogState";

export function CreateHandoffDialogHost() {
  const threadRef = useAtomValue(createHandoffDialogThreadAtom);
  if (threadRef === null) return null;
  return (
    <CreateHandoffDialog
      key={`${threadRef.environmentId}:${threadRef.threadId}`}
      threadRef={threadRef}
      onClose={() => appAtomRegistry.set(createHandoffDialogThreadAtom, null)}
    />
  );
}

/** The user picks messages, edits the text, and saves it as a proposal; nothing is summarized. */
function CreateHandoffDialog({
  threadRef,
  onClose,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const projection = useThreadProjection(threadRef)?.projection ?? null;
  const propose = useAtomCommand(serverEnvironment.proposeSynapseHandoff, {
    reportFailure: false,
  });
  const messages = (projection?.messages ?? []).filter(
    (message) => (message.role === "user" || message.role === "assistant") && message.text.trim(),
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [title, setTitle] = useState(projection?.thread.title ?? "");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const projectId = projection?.thread.projectId ?? null;

  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    setSelected(next);
    setText(
      messages
        .filter((message) => next.has(message.id))
        .map(
          (message) =>
            `${message.role === "user" ? gt("User") : gt("Assistant")}:\n${message.text.trim()}`,
        )
        .join("\n\n")
        .slice(0, SYNAPSE_HANDOFF_TEXT_MAX_CHARS),
    );
  };

  const save = async () => {
    if (projectId === null) return;
    setSaving(true);
    const result = await propose({
      environmentId: threadRef.environmentId,
      input: {
        projectId,
        title: title.trim(),
        text: text.trim(),
        sourceThreadId: threadRef.threadId,
      },
    });
    setSaving(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: gt("Couldn't save the handoff"),
        description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? gt("Try again."),
      });
      return;
    }
    toastManager.add({
      type: "success",
      title: gt("Handoff proposed"),
      description: gt(
        "Approve it in this project's settings before attaching it to a conversation.",
      ),
    });
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            <T>Create handoff</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Pick the messages to carry over and edit the text. It's saved as a proposal for this
              project and stays out of every conversation until someone with settings access
              approves it.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3">
            {projectId === null ? (
              <p className="text-muted-foreground text-sm">
                <T>Handoffs belong to a project. This conversation isn't in one.</T>
              </p>
            ) : (
              <>
                <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md border p-2">
                  {messages.length === 0 ? (
                    <p className="text-muted-foreground text-xs">
                      <T>No messages are loaded yet. You can still write the handoff below.</T>
                    </p>
                  ) : (
                    messages.map((message) => (
                      <label key={message.id} className="flex items-start gap-2 text-xs">
                        <Checkbox
                          checked={selected.has(message.id)}
                          onCheckedChange={(checked) => toggle(message.id, checked === true)}
                        />
                        <span className="line-clamp-2">
                          <span className="font-medium">
                            {message.role === "user" ? gt("User") : gt("Assistant")}:
                          </span>{" "}
                          {message.text}
                        </span>
                      </label>
                    ))
                  )}
                </div>
                <Input
                  aria-label={gt("Handoff title")}
                  placeholder={gt("Title")}
                  value={title}
                  maxLength={SYNAPSE_HANDOFF_TITLE_MAX_CHARS}
                  onChange={(event) => setTitle(event.currentTarget.value)}
                />
                <Textarea
                  aria-label={gt("Handoff text")}
                  value={text}
                  rows={10}
                  maxLength={SYNAPSE_HANDOFF_TEXT_MAX_CHARS}
                  onChange={(event) => setText(event.currentTarget.value)}
                />
                <p className="text-muted-foreground text-xs">
                  {gt("{count} of {max} characters", {
                    count: text.length,
                    max: SYNAPSE_HANDOFF_TEXT_MAX_CHARS,
                  })}
                </p>
              </>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            <T>Cancel</T>
          </Button>
          <Button
            size="sm"
            onClick={() => void save()}
            disabled={saving || projectId === null || !title.trim() || !text.trim()}
          >
            {saving ? gt("Saving...") : gt("Save as proposal")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
