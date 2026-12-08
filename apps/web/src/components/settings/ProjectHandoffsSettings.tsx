import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  AuthSettingsWriteScope,
  type SynapseHandoff,
} from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import type { SidebarProjectGroupMember } from "../../sidebarProjectGrouping";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { SettingsRow, SettingsSection } from "./settingsLayout";

/** Review, approve and revoke the handoffs proposed in each checkout's project. */
export function ProjectHandoffsSettings({
  members,
}: {
  members: ReadonlyArray<SidebarProjectGroupMember>;
}) {
  return members
    .filter((member) => !member.isScratch)
    .map((member) => <CheckoutHandoffs key={member.physicalProjectKey} member={member} />);
}

function CheckoutHandoffs({ member }: { member: SidebarProjectGroupMember }) {
  const gt = useGT();
  const environmentId = member.environmentId;
  const canReview = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canEdit = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const query = useEnvironmentQuery(
    serverEnvironment.synapseHandoffs({ environmentId, input: { projectId: member.id } }),
  );
  const handoffs = query.data?.handoffs ?? [];
  return (
    <SettingsSection id="project-handoffs" title={gt("Shared memory handoffs")}>
      <SettingsRow
        title={gt("Who can approve")}
        description={
          canReview
            ? gt(
                "This session has settings access, so it can approve and revoke handoffs. Any paired device with settings access can too. Only approved handoffs can be attached to a conversation in this project.",
              )
            : gt(
                "Approving and revoking need settings access on this environment. Only approved handoffs can be attached to a conversation in this project.",
              )
        }
      />
      {query.error !== null && query.data === null ? (
        <SettingsRow
          title={gt("Couldn't load handoffs")}
          description={gt("Check the connection to this environment, then reopen settings.")}
        />
      ) : handoffs.length === 0 ? (
        <SettingsRow
          title={gt("No handoffs yet")}
          description={gt("Create one from a conversation's menu with Create handoff.")}
        />
      ) : (
        handoffs.map((handoff) => (
          <HandoffRow
            key={handoff.id}
            handoff={handoff}
            environmentId={environmentId}
            canReview={canReview}
            canEdit={canEdit}
            onChanged={query.refresh}
          />
        ))
      )}
    </SettingsSection>
  );
}

function HandoffRow({
  handoff,
  environmentId,
  canReview,
  canEdit,
  onChanged,
}: {
  handoff: SynapseHandoff;
  environmentId: SidebarProjectGroupMember["environmentId"];
  canReview: boolean;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const approve = useAtomCommand(serverEnvironment.approveSynapseHandoff, { reportFailure: false });
  const revoke = useAtomCommand(serverEnvironment.revokeSynapseHandoff, { reportFailure: false });
  const edit = useAtomCommand(serverEnvironment.editSynapseHandoff, { reportFailure: false });
  const [draft, setDraft] = useState<{ title: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async <E,>(
    action: () => Promise<AtomCommandResult<SynapseHandoff, E>>,
    failureTitle: string,
  ) => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: failureTitle,
        description:
          thrownErrorMessage(squashAtomCommandFailure(result), m) ?? gt("Refresh and try again."),
      });
    } else {
      setDraft(null);
    }
    onChanged();
  };
  const input = { id: handoff.id, revision: handoff.revision };
  const status =
    handoff.status === "approved" ? (
      <Badge variant="success">{gt("Approved")}</Badge>
    ) : handoff.status === "revoked" ? (
      <Badge variant="secondary">{gt("Revoked")}</Badge>
    ) : (
      <Badge variant="warning">{gt("Proposed")}</Badge>
    );

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-2 px-4 py-3">
        <Input
          aria-label={gt("Handoff title")}
          value={draft.title}
          maxLength={120}
          onChange={(event) => setDraft({ ...draft, title: event.currentTarget.value })}
        />
        <Textarea
          aria-label={gt("Handoff text")}
          value={draft.text}
          maxLength={4000}
          rows={8}
          onChange={(event) => setDraft({ ...draft, text: event.currentTarget.value })}
        />
        <div className="flex justify-end gap-2">
          <Button size="xs" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
            <T>Cancel</T>
          </Button>
          <Button
            size="xs"
            disabled={busy || !draft.title.trim() || !draft.text.trim()}
            onClick={() =>
              run(
                () => edit({ environmentId, input: { ...input, ...draft } }),
                gt("Couldn't save the handoff"),
              )
            }
          >
            <T>Save</T>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <SettingsRow
      title={handoff.title}
      status={status}
      description={<span className="line-clamp-3 whitespace-pre-wrap">{handoff.text}</span>}
      control={
        <div className="flex gap-2">
          {handoff.status === "proposed" && canEdit ? (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => setDraft({ title: handoff.title, text: handoff.text })}
            >
              <T>Edit</T>
            </Button>
          ) : null}
          {handoff.status === "proposed" && canReview ? (
            <Button
              size="xs"
              disabled={busy}
              onClick={() =>
                run(() => approve({ environmentId, input }), gt("Couldn't approve the handoff"))
              }
            >
              <T>Approve</T>
            </Button>
          ) : null}
          {handoff.status !== "revoked" && canReview ? (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(() => revoke({ environmentId, input }), gt("Couldn't revoke the handoff"))
              }
            >
              <T>Revoke</T>
            </Button>
          ) : null}
        </div>
      }
    />
  );
}
