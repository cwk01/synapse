import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthProvidersManageScope,
  type EnvironmentId,
  type SynapseMcpServerList,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react-native";
import { useState } from "react";

import { ListActionRow } from "../../components/ui/ListActionRow";
import { AppText as Text } from "../../components/ui/AppText";
import { m } from "../../i18n/messages";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsSection } from "./components/SettingsSection";

export function McpServersSection({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const options = { reportFailure: false, reportDefect: false };
  const listServers = useAtomCommand(serverEnvironment.listSynapseMcpServers, options);
  const removeServer = useAtomCommand(serverEnvironment.removeSynapseMcpServer, options);
  const [list, setList] = useState<SynapseMcpServerList>();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (!canManage) return null;

  const run = async (
    key: string,
    request: () => Promise<AtomCommandResult<SynapseMcpServerList, unknown>>,
  ) => {
    setPending(key);
    setError("");
    const result = await request();
    setPending(null);
    if (result._tag === "Success") setList(result.value);
    else if (!isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(
        failure instanceof Error
          ? (errorDisplayMessage(failure, m) ?? failure.message)
          : gt("Something went wrong."),
      );
    }
  };

  return (
    <SettingsSection title={gt("MCP servers")}>
      <ListActionRow
        icon="arrow.clockwise"
        label={list ? gt("Refresh MCP servers") : gt("Show MCP servers")}
        description={gt(
          "Servers here reach both Claude and Codex. Add new ones on web or desktop.",
        )}
        disabled={pending !== null}
        loading={pending === "list"}
        onPress={() => void run("list", () => listServers({ environmentId, input: {} }))}
      />
      {list?.servers.length === 0 ? (
        <Text className="p-4 text-sm text-foreground-muted">
          <T>No MCP servers yet.</T>
        </Text>
      ) : null}
      {list?.servers.map((server) => (
        <ListActionRow
          key={server.name}
          icon="trash"
          tone="danger"
          label={gt("Remove {name}", { name: server.name })}
          description={server.url ?? gt("Runs a local command")}
          disabled={pending !== null}
          loading={pending === server.name}
          onPress={() =>
            void run(server.name, () =>
              removeServer({ environmentId, input: { name: server.name } }),
            )
          }
        />
      ))}
      {error ? (
        <Text selectable className="p-4 text-sm text-danger-foreground">
          {error}
        </Text>
      ) : null}
    </SettingsSection>
  );
}
