const formats = ["chatgpt", "claude", "mcp", "json", "markdown", "text"] as const;
export type ImportFormat = (typeof formats)[number];
export const isImportFormat = (value: unknown): value is ImportFormat =>
  formats.some((format) => format === value);

export const MAX_IMPORT_SIZE = 2_000_000;
export const MAX_ENTRY_SIZE = 4_000;
export const MAX_CANDIDATES = 100;

export function looksLikeCredential(text: string): boolean {
  return /-----BEGIN [^-\r\n]*PRIVATE KEY-----|\b(?:sk-[\w-]{16,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[\w-]{12,}|eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,})\b|\b(?:bearer|basic)\s+[\w.+/=:-]{12,}|(?:password|passwd|aws_secret_access_key|api[_ -]?key|client[_ -]?secret|access[_ -]?token|refresh[_ -]?token|authorization)\s*["']?\s*[:=]\s*["']?\S+|:\/\/[^\s/@]+:[^\s/@]+@/i.test(
    text,
  );
}

export const normalizeMemory = (text: string) =>
  text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseJson(source: string, format: ImportFormat): unknown[] {
  if (format === "mcp") {
    try {
      const parsed: unknown = JSON.parse(source);
      return Array.isArray(parsed) ? parsed : array(record(parsed).entities);
    } catch {
      return source
        .split(/\r?\n/u)
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line));
    }
  }
  const parsed: unknown = JSON.parse(source);
  if (Array.isArray(parsed)) return parsed;
  const root = record(parsed);
  return array(root.conversations ?? root.memories ?? root.entries);
}

export function previewImport(source: string, format: ImportFormat) {
  if (source.length > MAX_IMPORT_SIZE) throw new Error("Import exceeds the size limit.");
  const candidates: { text: string; reference: string }[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const add = (value: unknown, reference: string) => {
    if (typeof value !== "string" || !value.trim()) return;
    const text = value.trim();
    const normalized = normalizeMemory(text);
    if (
      text.length > MAX_ENTRY_SIZE ||
      looksLikeCredential(text.normalize("NFKC")) ||
      seen.has(normalized) ||
      candidates.length >= MAX_CANDIDATES
    ) {
      skipped++;
      return;
    }
    seen.add(normalized);
    candidates.push({ text, reference });
  };

  if (format === "text" || format === "markdown") {
    source
      .split(/\r?\n[\t ]*\r?\n/u)
      .forEach((paragraph, i) => add(paragraph, `paragraph ${i + 1}`));
  } else {
    parseJson(source, format).forEach((item, index) => {
      const row = record(item);
      const reference = `record ${index + 1}`;
      if (format === "chatgpt" && row.mapping) {
        Object.values(record(row.mapping)).forEach((node, i) => {
          const message = record(record(node).message);
          const role = record(message.author).role;
          if (role === "user" || role === "assistant") {
            const parts = array(record(message.content).parts);
            add(
              parts.filter((part) => typeof part === "string").join("\n"),
              `${reference}, message ${i + 1}`,
            );
          }
        });
      } else if (format === "claude" && Array.isArray(row.chat_messages)) {
        row.chat_messages.forEach((item, i) => {
          const message = record(item);
          const content = array(message.content).map((part) => record(part).text);
          add(
            message.text || content.filter((part) => typeof part === "string").join("\n"),
            `${reference}, message ${i + 1}`,
          );
        });
      } else if (format === "mcp") {
        if (row.type === "relation") return;
        array(row.observations).forEach((text, i) =>
          add(text, `${reference}, observation ${i + 1}`),
        );
      } else {
        add(typeof item === "string" ? item : (row.text ?? row.content ?? row.memory), reference);
      }
    });
  }
  return { candidates, skipped };
}
