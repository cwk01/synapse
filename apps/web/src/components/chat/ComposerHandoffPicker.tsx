import type { EnvironmentId, ProjectId, SynapseHandoff } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { WaypointsIcon } from "lucide-react";
import { useState } from "react";

import { setComposerHandoff } from "~/lib/composerHandoff";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** Attach an approved project handoff to the next message, after previewing its exact text. */
export function ComposerHandoffPicker(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly draftKey: string;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        render={
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={gt("Attach a handoff")}
              />
            }
          />
        }
        label={<T>Attach a handoff</T>}
      >
        <WaypointsIcon />
      </SharedTooltipTrigger>
      <PopoverPopup align="start" className="w-96">
        {open ? (
          <HandoffChoices
            {...props}
            onAttach={(handoff) => {
              setComposerHandoff(props.draftKey, handoff);
              setOpen(false);
            }}
          />
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}

function HandoffChoices(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly onAttach: (handoff: SynapseHandoff) => void;
}) {
  const gt = useGT();
  // Read only while open: the list is small but nothing else needs it live.
  const query = useEnvironmentQuery(
    serverEnvironment.synapseHandoffs({
      environmentId: props.environmentId,
      input: { projectId: props.projectId },
    }),
  );
  const approved = (query.data?.handoffs ?? []).filter((handoff) => handoff.status === "approved");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = approved.find((handoff) => handoff.id === previewId) ?? null;

  if (preview !== null) {
    return (
      <div className="flex flex-col gap-2">
        <p className="font-medium text-sm">{preview.title}</p>
        <p className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border p-2 text-xs">
          {preview.text}
        </p>
        <p className="text-muted-foreground text-xs">
          <T>
            This exact text goes with your next message as reference material. If it's revoked or
            changed before you send, the send is stopped.
          </T>
        </p>
        <div className="flex justify-end gap-2">
          <Button size="xs" variant="outline" onClick={() => setPreviewId(null)}>
            <T>Back</T>
          </Button>
          <Button size="xs" onClick={() => props.onAttach(preview)}>
            <T>Attach</T>
          </Button>
        </div>
      </div>
    );
  }
  if (query.data === null) {
    return (
      <p className="text-muted-foreground text-xs">
        {query.error === null ? gt("Loading handoffs…") : gt("Couldn't load handoffs.")}
      </p>
    );
  }
  if (approved.length === 0) {
    return (
      <p className="text-muted-foreground text-xs">
        <T>
          No approved handoffs in this project. Create one from a conversation's menu, then approve
          it in project settings.
        </T>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      {approved.map((handoff) => (
        <button
          key={handoff.id}
          type="button"
          className="flex flex-col items-start rounded-md px-2 py-1.5 text-start hover:bg-accent"
          onClick={() => setPreviewId(handoff.id)}
        >
          <span className="font-medium text-sm">{handoff.title}</span>
          <span className="line-clamp-2 text-muted-foreground text-xs">{handoff.text}</span>
        </button>
      ))}
    </div>
  );
}
