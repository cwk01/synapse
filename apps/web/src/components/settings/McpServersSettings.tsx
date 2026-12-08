import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, SynapseMcpServerList } from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { useState } from "react";

import { m as resolveMessage } from "~/i18n/messages";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SettingsSection } from "./settingsLayout";

const PRESETS = [
  { name: "cwk5", url: "https://mcp.cwk5.com/mcp" },
  { name: "supabase", url: "https://mcp.supabase.com/mcp" },
  { name: "cloudflare", url: "https://mcp.cloudflare.com/mcp" },
  { name: "github", url: "https://api.githubcopilot.com/mcp/" },
] as const;

const PROVIDER_LABELS = { claude: "Claude", codex: "Codex" } as const;

export function McpServersSettings({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const options = { reportFailure: false, reportDefect: false };
  const listServers = useAtomCommand(serverEnvironment.listSynapseMcpServers, options);
  const addServer = useAtomCommand(serverEnvironment.addSynapseMcpServer, options);
  const removeServer = useAtomCommand(serverEnvironment.removeSynapseMcpServer, options);
  const canManage = useAtomValue(
    serverEnvironment.addSynapseMcpServer.permissionAtom(environmentId),
  );
  const [list, setList] = useState<SynapseMcpServerList>();
  const [draft, setDraft] = useState({ name: "", url: "", token: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const run = async (request: () => Promise<AtomCommandResult<SynapseMcpServerList, unknown>>) => {
    setPending(true);
    setError("");
    const result = await request();
    setPending(false);
    if (result._tag === "Success") {
      setList(result.value);
      return true;
    }
    if (!isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(
        failure instanceof Error
          ? (thrownErrorMessage(failure, resolveMessage) ?? failure.message)
          : gt("Something went wrong."),
      );
    }
    return false;
  };

  const load = () => run(() => listServers({ environmentId, input: {} }));
  const add = async () => {
    const token = draft.token.trim();
    const added = await run(() =>
      addServer({
        environmentId,
        input: { name: draft.name.trim(), url: draft.url.trim(), ...(token ? { token } : {}) },
      }),
    );
    if (added) setDraft({ name: "", url: "", token: "" });
  };

  if (!canManage) return null;

  return (
    <SettingsSection title={gt("MCP servers")}>
      <div className="flex flex-col gap-3 px-4 py-3">
        <p className="text-xs text-muted-foreground">
          <T>
            Add a server once and both Claude and Codex can use it in new chats. Synapse writes it
            into each provider's own config file and keeps a backup of the old file.
          </T>
        </p>
        <div>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => void load()}>
            {list ? <T>Refresh list</T> : <T>Show servers</T>}
          </Button>
        </div>
        {list ? (
          list.servers.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              <T>No MCP servers yet.</T>
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border/60 rounded-md border border-border/60">
              {list.servers.map((server) => (
                <li key={server.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{server.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {server.url ?? gt("Runs a local command")}
                      {" · "}
                      {server.providers.map((provider) => PROVIDER_LABELS[provider]).join(", ")}
                      {server.hasToken ? ` · ${gt("token saved")}` : ""}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      void run(() => removeServer({ environmentId, input: { name: server.name } }))
                    }
                  >
                    <T>Remove</T>
                  </Button>
                </li>
              ))}
            </ul>
          )
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <Button
              key={preset.name}
              size="sm"
              variant="outline"
              onClick={() => setDraft({ ...draft, name: preset.name, url: preset.url })}
            >
              {preset.name}
            </Button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <Input
            aria-label={gt("Server name")}
            placeholder={gt("Name")}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <Input
            aria-label={gt("Server address")}
            placeholder="https://"
            value={draft.url}
            onChange={(event) => setDraft({ ...draft, url: event.target.value })}
          />
        </div>
        <Input
          aria-label={gt("Access token")}
          type="password"
          placeholder={gt("Access token (optional)")}
          value={draft.token}
          onChange={(event) => setDraft({ ...draft, token: event.target.value })}
        />
        <p className="text-xs text-muted-foreground">
          <T>
            Leave the token empty for servers that sign you in, such as the CWK5 portal. A token you
            enter is saved in plain text in the providers' config files on this server.
          </T>
        </p>
        <div>
          <Button
            size="sm"
            disabled={pending || !draft.name.trim() || !draft.url.trim()}
            onClick={() => void add()}
          >
            <T>Add for Claude and Codex</T>
          </Button>
        </div>
        {list?.files.length ? (
          <p className="text-xs text-muted-foreground">
            <T>
              Config files: <Var>{list.files.map((file) => file.path).join(", ")}</Var>
            </T>
          </p>
        ) : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
    </SettingsSection>
  );
}
