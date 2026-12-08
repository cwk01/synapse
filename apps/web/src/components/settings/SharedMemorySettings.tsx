import { T, useGT } from "gt-react";
import { useState } from "react";
import { useProjects, useThreadShells } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

interface Candidate {
  text: string;
  reference: string;
  duplicate: boolean;
}
interface Entry {
  id: string;
  text: string;
  topic: string;
  category: string;
  status: string;
  source: string;
  source_ref: string;
  revision: number;
}
interface AuditEvent {
  id: number;
  memory_id: string;
  action: string;
  actor: string;
  revision: number;
  occurred_at: string;
}

export async function requestMemory<T>(input: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/synapse/memory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("The memory server is unavailable.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result as T;
}

const field = "rounded-md border border-border bg-background px-2 py-1 text-sm";

export function SharedMemorySettings() {
  const gt = useGT();
  const primaryId = usePrimaryEnvironmentId();
  const projects = useProjects();
  const threads = useThreadShells();
  const [scope, setScope] = useState("project");
  const [scopeId, setScopeId] = useState("");
  const [format, setFormat] = useState("text");
  const [category, setCategory] = useState("fact");
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<{ candidates: Candidate[]; skipped: number }>();
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [after, setAfter] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [history, setHistory] = useState<AuditEvent[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const entriesForScope = scope === "project" ? projects : threads;
  const targetNeeded = scope === "project" || scope === "conversation";
  const disabled = busy || (targetNeeded && !scopeId);

  async function refresh(after = "") {
    const result = await requestMemory<{ entries: Entry[] }>({
      action: "list",
      scope,
      scopeId,
      after,
    });
    setEntries(result.entries);
    setAfter(result.entries.at(-1)?.id ?? "");
    setHasMore(result.entries.length === 50);
  }

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setStatus("");
    try {
      await operation();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : gt("Memory request failed."));
    }
    setBusy(false);
  }

  function resetTarget() {
    setPreview(undefined);
    setEntries([]);
    setHistory([]);
    setHasMore(false);
    setStatus("");
  }

  return (
    <details className="max-h-[65vh] shrink-0 space-y-4 overflow-y-auto border-t border-border/60 px-6 py-4">
      <summary className="cursor-pointer text-base font-semibold">
        <T>Shared memory</T>
      </summary>
      <div>
        <p className="text-sm text-muted-foreground">
          <T>
            Manage memory on the primary environment. Approve entries before they are eligible for
            provider context.
          </T>
        </p>
      </div>
      <fieldset className="space-y-3" disabled={busy}>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1">
            <T>Scope</T>
            <select
              className={field}
              value={scope}
              onChange={(event) => {
                setScope(event.currentTarget.value);
                setScopeId("");
                resetTarget();
              }}
            >
              <option value="workspace">{gt("All projects in this environment")}</option>
              <option value="personal">{gt("Personal (read-only)")}</option>
              <option value="project">{gt("Project")}</option>
              <option value="conversation">{gt("Conversation")}</option>
            </select>
          </label>
          {targetNeeded && (
            <label className="grid gap-1">
              <T>Destination</T>
              <select
                className={field}
                value={scopeId}
                onChange={(event) => {
                  setScopeId(event.currentTarget.value);
                  resetTarget();
                }}
              >
                <option value="">{gt("Choose a destination")}</option>
                {entriesForScope
                  .filter((item) => item.environmentId === primaryId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label className="grid gap-1">
            <T>Category</T>
            <select
              className={field}
              value={category}
              onChange={(event) => {
                setCategory(event.currentTarget.value);
                setPreview(undefined);
              }}
            >
              <option value="fact">{gt("Fact")}</option>
              <option value="decision">{gt("Decision")}</option>
              <option value="preference">{gt("Preference")}</option>
            </select>
          </label>
          <label className="grid gap-1">
            <T>Import format</T>
            <select
              className={field}
              value={format}
              onChange={(event) => {
                setFormat(event.currentTarget.value);
                setPreview(undefined);
              }}
            >
              <option value="text">{gt("Plain text")}</option>
              <option value="markdown">Markdown</option>
              <option value="json">JSON</option>
              <option value="chatgpt">ChatGPT</option>
              <option value="claude">Claude</option>
              <option value="mcp">{gt("MCP memory file")}</option>
            </select>
          </label>
        </div>
        <label className="grid gap-1">
          <T>Choose an export file</T>
          <input
            type="file"
            accept=".json,.jsonl,.md,.txt"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              setPreview(undefined);
              if (!file) return;
              setSource("");
              if (file.size > 2_000_000) {
                setStatus(gt("Choose a file under 2 MB."));
                return;
              }
              void run(async () => setSource(await file.text()));
            }}
          />
        </label>
        <label className="grid gap-1">
          <T>Import text</T>
          <textarea
            className={field}
            rows={5}
            value={source}
            maxLength={2_000_000}
            onChange={(event) => {
              setSource(event.currentTarget.value);
              setPreview(undefined);
            }}
          />
        </label>
        <p className="text-sm text-muted-foreground">
          <T>Extract provider archives first. Remove credentials and secrets before importing.</T>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={disabled || !source.trim()}
            onClick={() =>
              void run(async () => {
                setPreview(
                  await requestMemory({
                    action: "preview",
                    scope,
                    scopeId,
                    format,
                    category,
                    source,
                  }),
                );
                setSelected(new Set());
              })
            }
          >
            <T>Preview import</T>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => void run(() => refresh())}
          >
            <T>Load memory entries</T>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() =>
              void run(async () => {
                const result = await requestMemory<{ history: AuditEvent[] }>({
                  action: "history",
                  scope,
                  scopeId,
                });
                setHistory(result.history);
                if (result.history.length === 0)
                  setStatus(gt("This scope has no recent memory changes."));
              })
            }
          >
            <T>Scope history</T>
          </Button>
        </div>
        {preview && (
          <div className="space-y-2">
            <h3 className="font-medium">
              <T>Import preview</T>
            </h3>
            <p className="text-sm text-muted-foreground">
              {gt("Found {count} eligible entries. Skipped {skipped}.", {
                count: preview.candidates.length,
                skipped: preview.skipped,
              })}
            </p>
            <ul className="max-h-80 space-y-2 overflow-auto">
              {preview.candidates.map((candidate, index) => (
                <li key={candidate.reference}>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={selected.has(index)}
                      disabled={candidate.duplicate}
                      onChange={(event) => {
                        const next = new Set(selected);
                        if (event.currentTarget.checked) next.add(index);
                        else next.delete(index);
                        setSelected(next);
                      }}
                    />
                    <span className="min-w-0 whitespace-pre-wrap break-words text-sm">
                      <strong>{candidate.reference}</strong>{" "}
                      {candidate.duplicate && <T>Already saved. </T>}
                      {candidate.text}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <Button
              size="sm"
              disabled={disabled || selected.size === 0}
              onClick={() =>
                void run(async () => {
                  const result = await requestMemory<{ created: number; duplicates: number }>({
                    action: "confirm",
                    scope,
                    scopeId,
                    format,
                    category,
                    source,
                    selected: [...selected],
                  });
                  setPreview(undefined);
                  setSource("");
                  setStatus(
                    gt("Saved {count} proposals. Skipped {duplicates} duplicates.", {
                      count: result.created,
                      duplicates: result.duplicates,
                    }),
                  );
                  await refresh();
                })
              }
            >
              <T>Confirm selected proposals</T>
            </Button>
          </div>
        )}
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li key={`${entry.id}:${entry.revision}`}>
              <MemoryEntry
                entry={entry}
                onAction={(action, text, topic) =>
                  void run(async () => {
                    await requestMemory({
                      scope,
                      scopeId,
                      action,
                      id: entry.id,
                      revision: entry.revision,
                      text,
                      topic,
                    });
                    if (action === "delete") {
                      const result = await requestMemory<{ history: AuditEvent[] }>({
                        action: "history",
                        scope,
                        scopeId,
                        id: entry.id,
                      });
                      setHistory(result.history);
                    }
                    await refresh();
                  })
                }
                onHistory={() =>
                  void run(async () => {
                    const result = await requestMemory<{ history: AuditEvent[] }>({
                      action: "history",
                      scope,
                      scopeId,
                      id: entry.id,
                    });
                    setHistory(result.history);
                  })
                }
              />
            </li>
          ))}
        </ul>
        {hasMore && (
          <Button size="sm" variant="outline" onClick={() => void run(() => refresh(after))}>
            <T>Next page</T>
          </Button>
        )}
        {history.length > 0 && (
          <div>
            <h3 className="font-medium">
              <T>Audit history</T>
            </h3>
            <ol className="max-h-48 overflow-auto text-sm">
              {history.map((event) => (
                <li key={event.id}>
                  {event.occurred_at} · {event.action} ·{" "}
                  <Tooltip>
                    <TooltipTrigger render={<span />}>{event.actor.slice(0, 8)}</TooltipTrigger>
                    <TooltipPopup>{event.actor}</TooltipPopup>
                  </Tooltip>
                </li>
              ))}
            </ol>
          </div>
        )}
      </fieldset>
      <p role="status" className="text-sm">
        {status}
      </p>
    </details>
  );
}

function MemoryEntry({
  entry,
  onAction,
  onHistory,
}: {
  entry: Entry;
  onAction: (action: string, text: string, topic: string) => void;
  onHistory: () => void;
}) {
  const [text, setText] = useState(entry.text);
  const [topic, setTopic] = useState(entry.topic);
  const [deleting, setDeleting] = useState(false);
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="text-sm">
        {entry.status} · {entry.category} · {entry.source} · {entry.source_ref}
      </div>
      <label className="grid gap-1">
        <T>Memory</T>
        <textarea
          className={field}
          value={text}
          maxLength={4000}
          onChange={(event) => setText(event.currentTarget.value)}
        />
      </label>
      <label className="grid gap-1">
        <T>Topic</T>
        <input
          className={field}
          value={topic}
          maxLength={120}
          onChange={(event) => setTopic(event.currentTarget.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => onAction("edit", text, topic)}>
          <T>Save proposal</T>
        </Button>
        <Button size="sm" onClick={() => onAction("approve", text, topic)}>
          <T>Approve</T>
        </Button>
        <Button size="sm" variant="outline" onClick={onHistory}>
          <T>View history</T>
        </Button>
        {deleting ? (
          <>
            <Button size="sm" variant="destructive" onClick={() => onAction("delete", text, topic)}>
              <T>Confirm delete</T>
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDeleting(false)}>
              <T>Cancel</T>
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setDeleting(true)}>
            <T>Delete</T>
          </Button>
        )}
      </div>
    </div>
  );
}
