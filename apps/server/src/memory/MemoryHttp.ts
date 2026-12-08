import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import { isImportFormat, MAX_IMPORT_SIZE, normalizeMemory, previewImport } from "./MemoryImport.ts";
import { categories, memoryError, memoryStore, scopes, type Target } from "./MemoryStore.ts";
import { styleChanges, undoStyleChange } from "./WorkingStyle.ts";

const json = (value: unknown, status = 200) =>
  HttpServerResponse.text(JSON.stringify(value), {
    status,
    contentType: "application/json",
    headers: { "cache-control": "no-store" },
  });

export const layer = HttpRouter.add(
  "POST",
  "/api/synapse/memory",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const auth = yield* EnvironmentAuth.EnvironmentAuth;
    const session = yield* auth.authenticateHttpRequest(request).pipe(Effect.option);
    if (session._tag === "None") return json({ error: "Sign in to manage memory." }, 401);
    const { sessionId, scopes: permissions } = session.value;
    if (!permissions.includes("settings:write") || !permissions.includes("orchestration:operate")) {
      return json({ error: "Memory management requires settings and orchestration access." }, 403);
    }
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      return json({ error: "Expected a JSON request." }, 415);
    }
    const body = yield* request.json.pipe(
      Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(MAX_IMPORT_SIZE * 3)),
      Effect.option,
    );
    if (body._tag === "None" || !body.value || typeof body.value !== "object") {
      return json({ error: "Invalid or oversized memory request." }, 400);
    }

    const input = body.value as Record<string, unknown>;
    if (input.action === "styleChanges") return json({ changes: yield* styleChanges() });
    if (input.action === "styleUndo") {
      if (typeof input.id !== "number" || !Number.isSafeInteger(input.id)) {
        return json({ error: "Choose a change." }, 400);
      }
      return json(yield* undoStyleChange(input.id));
    }
    const scope = scopes.find((candidate) => candidate === input.scope);
    const category = categories.find((candidate) => candidate === input.category);
    if (!scope) return json({ error: "Choose a memory scope." }, 400);
    const scopeId =
      scope === "personal"
        ? sessionId
        : scope === "workspace"
          ? ""
          : typeof input.scopeId === "string"
            ? input.scopeId.trim()
            : "";
    if ((scope === "project" || scope === "conversation") && (!scopeId || scopeId.length > 150)) {
      return json({ error: "Choose a project or conversation in this environment." }, 400);
    }

    const target: Target = { scope, scopeId };
    const store = yield* memoryStore;
    yield* store.verifyTarget(target);
    // Personal memory is deferred until a stable owner identity exists; keep old entries readable.
    if (scope === "personal" && input.action !== "list" && input.action !== "history") {
      return json({ error: "Personal memory is read-only for now." }, 400);
    }
    if (input.action === "list") {
      const after = typeof input.after === "string" ? input.after.slice(0, 36) : "";
      return json({ entries: yield* store.list(target, after) });
    }
    if (input.action === "preview" || input.action === "confirm") {
      const { source, format } = input;
      if (typeof source !== "string" || !isImportFormat(format) || !category) {
        return json(
          { error: "Choose an import format and category, and provide source text." },
          400,
        );
      }
      const preview = yield* Effect.try({
        try: () => previewImport(source, format),
        catch: () => memoryError("The import is malformed or exceeds the size limit."),
      });
      if (input.action === "preview") {
        const existing = yield* store.duplicates(
          target,
          category,
          preview.candidates.map(({ text }) => text),
        );
        const duplicates = new Set(existing.map(({ normalized }) => normalized));
        return json({
          ...preview,
          candidates: preview.candidates.map((candidate) => ({
            ...candidate,
            duplicate: duplicates.has(normalizeMemory(candidate.text)),
          })),
        });
      }
      const { selected } = input;
      if (
        !Array.isArray(selected) ||
        selected.length === 0 ||
        selected.length > preview.candidates.length ||
        !selected.every(
          (index) => Number.isInteger(index) && index >= 0 && index < preview.candidates.length,
        )
      ) {
        return json({ error: "Select entries from the import preview." }, 400);
      }
      const selection = new Set<number>(selected);
      return json(
        yield* store.propose(
          target,
          sessionId,
          format,
          category,
          preview.candidates.filter((_, index) => selection.has(index)),
        ),
      );
    }

    const { id, revision, action, text, topic } = input;
    if (action === "history" && id === undefined)
      return json({ history: yield* store.audit(target, null) });
    if (typeof id !== "string" || id.length !== 36) return json({ error: "Choose an entry." }, 400);
    if (action === "history") return json({ history: yield* store.audit(target, id) });
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
      return json({ error: "Refresh the entry before editing it." }, 400);
    }
    if (action === "delete") {
      return json(yield* store.review(target, sessionId, id, revision, { action }));
    }
    if (
      (action === "approve" || action === "edit") &&
      typeof text === "string" &&
      typeof topic === "string"
    ) {
      return json(yield* store.review(target, sessionId, id, revision, { action, text, topic }));
    }
    return json({ error: "Unknown memory action." }, 400);
  }).pipe(
    Effect.catchTags({
      MemoryError: (error) => Effect.succeed(json({ error: error.message }, error.status)),
    }),
    Effect.orElseSucceed(() => json({ error: "Memory storage is unavailable." }, 503)),
  ),
);
