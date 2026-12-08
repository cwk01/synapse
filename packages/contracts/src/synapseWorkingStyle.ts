import * as Schema from "effect/Schema";

import { TrimmedString } from "./baseSchemas.ts";

export const SYNAPSE_WORKING_STYLE_MAX_LENGTH = 4_000;

export function looksLikeCredential(text: string): boolean {
  return /-----BEGIN [^-\r\n]*PRIVATE KEY-----|\b(?:sk-[\w-]{16,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[\w-]{12,}|eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,})\b|\b(?:bearer|basic)\s+[\w.+/=:-]{12,}|(?:password|passwd|aws_secret_access_key|api[_ -]?key|client[_ -]?secret|access[_ -]?token|refresh[_ -]?token|authorization)\s*["']?\s*[:=]\s*["']?\S+|:\/\/[^\s/@]+:[^\s/@]+@/i.test(
    text.normalize("NFKC"),
  );
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/u;
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/u;

/** The working style reaches every Claude and Codex chat, so it never holds a credential. */
export const SynapseWorkingStyle = TrimmedString.check(
  Schema.isMaxLength(SYNAPSE_WORKING_STYLE_MAX_LENGTH),
  Schema.makeFilter((text) => !looksLikeCredential(text), {
    description: "text without passwords, keys or tokens",
  }),
);

/** Drops lines that hold a credential, an email address or a phone number. */
export function cleanWorkingStyleImport(source: string) {
  const kept: string[] = [];
  let droppedCredentials = 0;
  let droppedContacts = 0;
  for (const line of source.replace(/^﻿/u, "").split(/\r?\n/u)) {
    if (looksLikeCredential(line)) droppedCredentials++;
    else if (EMAIL.test(line) || PHONE.test(line)) droppedContacts++;
    else kept.push(line);
  }
  const text = kept
    .join("\n")
    .replace(/^---\n[\s\S]*?\n---\n/u, "")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
  return { text, droppedCredentials, droppedContacts };
}

/** For the user to paste into ChatGPT or Claude; it stays English because a model reads it. */
export const WORKING_STYLE_EXPORT_PROMPT = `Write down how I want you to work and write, from your memory of me and my custom instructions, as a Markdown file named working-style.md that I can download.

Include my working habits and how I give instructions, writing rules (tone, formatting, punctuation, banned words and phrases), coding and git rules, UI and design preferences, and anything else I asked you to always or never do.

Write each rule as one short bullet in the second person, such as "- Write plainly.", grouped under sentence case headings. Leave out facts about my life, the people and companies I work with, contact details, addresses, passwords, keys and tokens. Keep it under 3,500 characters.

If you can't create a file, put the whole thing in one Markdown code block so I can copy it.`;
