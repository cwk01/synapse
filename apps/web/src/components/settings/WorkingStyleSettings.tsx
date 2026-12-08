import {
  cleanWorkingStyleImport,
  looksLikeCredential,
  SYNAPSE_WORKING_STYLE_MAX_LENGTH,
  WORKING_STYLE_EXPORT_PROMPT,
} from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { useState } from "react";

import {
  usePrimarySettings,
  usePrimarySettingsAvailable,
  useUpdatePrimarySettings,
} from "../../hooks/useSettings";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { requestMemory } from "./SharedMemorySettings";

type Imported = ReturnType<typeof cleanWorkingStyleImport>;

function lineChanges(before: string, after: string) {
  const lines = (text: string) => text.split("\n").filter((line) => line.trim() !== "");
  const old = new Set(lines(before));
  const next = new Set(lines(after));
  return {
    added: [...next].filter((line) => !old.has(line)),
    removed: [...old].filter((line) => !next.has(line)),
  };
}

interface StyleChange {
  id: number;
  before: string;
  after: string;
  changed_at: string;
  undone_at: string | null;
}

export function WorkingStyleSettings() {
  const saved = usePrimarySettings((settings) => settings.synapseWorkingStyle);
  return (
    <section className="border-b border-border/60 px-6 py-4">
      <WorkingStyleEditor key={saved} saved={saved} />
      <ChatChanges />
    </section>
  );
}

function ChatChanges() {
  const gt = useGT();
  const [changes, setChanges] = useState<StyleChange[]>();
  const [error, setError] = useState("");
  const load = async () => {
    const result = await requestMemory<{ changes: StyleChange[] }>({ action: "styleChanges" });
    setChanges(result.changes);
  };
  const run = (action: () => Promise<void>) => {
    setError("");
    action().catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : gt("Something went wrong.")),
    );
  };
  return (
    <div className="mt-4 flex max-w-2xl flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        <T>
          Claude and Codex add to your working style and project memory when you tell them a lasting
          preference or fact. Undo a change here. Delete a project note under Shared memory.
        </T>
      </p>
      <div>
        <Button size="sm" variant="outline" onClick={() => run(load)}>
          <T>Show changes from chats</T>
        </Button>
      </div>
      {changes?.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          <T>No chat has changed your working style yet.</T>
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {changes?.map((change) => {
          const { added, removed } = lineChanges(change.before, change.after);
          return (
            <li key={change.id} className="rounded-md border border-border p-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground tabular-nums">{change.changed_at}</span>
                {change.undone_at ? (
                  <span className="text-muted-foreground">
                    <T>Undone</T>
                  </span>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        await requestMemory({ action: "styleUndo", id: change.id });
                        await load();
                      })
                    }
                  >
                    <T>Undo</T>
                  </Button>
                )}
              </div>
              {added.map((line) => (
                <div key={`+${line}`} className="text-success-foreground">
                  + {line}
                </div>
              ))}
              {removed.map((line) => (
                <div key={`-${line}`} className="text-destructive-foreground">
                  - {line}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
      {error ? <p className="text-xs text-destructive-foreground">{error}</p> : null}
    </div>
  );
}

function WorkingStyleEditor({ saved }: { saved: string }) {
  const gt = useGT();
  const available = usePrimarySettingsAvailable();
  const updateSettings = useUpdatePrimarySettings();
  const [draft, setDraft] = useState(saved);
  const [importing, setImporting] = useState(false);
  const [source, setSource] = useState("");
  const [imported, setImported] = useState<Imported>();
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  const text = draft.trim();
  const tooLong = text.length > SYNAPSE_WORKING_STYLE_MAX_LENGTH;
  const hasCredential = looksLikeCredential(text);
  const changes = imported ? lineChanges(saved, imported.text) : undefined;

  const closeImport = () => {
    setImporting(false);
    setSource("");
    setImported(undefined);
  };

  return (
    <>
      <h2 className="text-sm font-medium">
        <T>Working style</T>
      </h2>
      <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
        <T>
          How you want Claude and Codex to work and write. Both get it in every chat on this server,
          after the app's own instructions. Codex uses changes on the next message, Claude in new
          chats.
        </T>
      </p>

      {importing ? (
        <div className="mt-3 flex max-w-2xl flex-col gap-2">
          {imported && changes ? (
            <>
              <p className="text-xs text-muted-foreground">
                <T>
                  Review the imported text. It replaces your current working style when you save.
                </T>
              </p>
              {imported.droppedCredentials + imported.droppedContacts > 0 ? (
                <p className="text-xs text-muted-foreground">
                  <T>
                    Left out <Var>{imported.droppedCredentials}</Var> lines that look like
                    passwords, keys or tokens and <Var>{imported.droppedContacts}</Var> lines with
                    an email address or phone number.
                  </T>
                </p>
              ) : null}
              <pre className="max-h-64 overflow-auto rounded-md border border-border bg-muted/40 p-2 text-xs whitespace-pre-wrap">
                {imported.text}
              </pre>
              {saved !== "" ? (
                <div className="flex flex-col gap-1 text-xs">
                  {changes.added.map((line) => (
                    <span key={`+${line}`} className="text-success-foreground">
                      + {line}
                    </span>
                  ))}
                  {changes.removed.map((line) => (
                    <span key={`-${line}`} className="text-destructive-foreground">
                      - {line}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={!available || imported.text === ""}
                  onClick={() => {
                    setDraft(imported.text);
                    closeImport();
                  }}
                >
                  <T>Use this text</T>
                </Button>
                <Button size="sm" variant="outline" onClick={() => setImported(undefined)}>
                  <T context="verb, return to the previous step">Back</T>
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                <T>
                  Copy the export prompt, send it in ChatGPT or Claude, then upload the file it
                  makes or paste its text here.
                </T>
              </p>
              <div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(WORKING_STYLE_EXPORT_PROMPT, undefined)}
                >
                  {isCopied ? <T>Copied</T> : <T>Copy export prompt</T>}
                </Button>
              </div>
              <Textarea
                aria-label={gt("Text to import")}
                rows={8}
                value={source}
                onChange={(event) => setSource(event.target.value)}
              />
              <input
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                aria-label={gt("Upload a file")}
                className="text-xs"
                onChange={(event) => {
                  void event.target.files
                    ?.item(0)
                    ?.text()
                    .then((value) => setImported(cleanWorkingStyleImport(value)));
                }}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={source.trim() === ""}
                  onClick={() => setImported(cleanWorkingStyleImport(source))}
                >
                  <T context="verb, shows the import before it is used">Preview</T>
                </Button>
                <Button size="sm" variant="outline" onClick={closeImport}>
                  <T>Cancel</T>
                </Button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="mt-3 flex max-w-2xl flex-col gap-2">
          <Textarea
            aria-label={gt("Working style")}
            rows={8}
            value={draft}
            disabled={!available}
            placeholder={gt(
              "Write plainly. No em dashes. Ask before any commit or push. Sentence case headings.",
            )}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={!available || text === saved || tooLong || hasCredential}
              onClick={() => updateSettings({ synapseWorkingStyle: text })}
            >
              <T>Save</T>
            </Button>
            <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
              <T>Import from Claude</T>
            </Button>
            {saved !== "" ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={!available}
                onClick={() => updateSettings({ synapseWorkingStyle: "" })}
              >
                <T context="verb, removes the saved working style">Clear</T>
              </Button>
            ) : null}
            <span className="text-xs text-muted-foreground tabular-nums">
              <T>
                <Var>{text.length}</Var> of <Var>{SYNAPSE_WORKING_STYLE_MAX_LENGTH}</Var> characters
              </T>
            </span>
          </div>
          {hasCredential ? (
            <p className="text-xs text-destructive-foreground">
              <T>Remove the password, key or token before saving.</T>
            </p>
          ) : tooLong ? (
            <p className="text-xs text-destructive-foreground">
              <T>Shorten the text to save it.</T>
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}
