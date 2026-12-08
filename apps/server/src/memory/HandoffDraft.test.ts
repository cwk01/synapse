import { describe, expect, it } from "@effect/vitest";

import { handoffTranscript } from "./HandoffDraft.ts";

describe("handoffTranscript", () => {
  it("labels user and assistant turns in order and skips the rest", () => {
    expect(
      handoffTranscript([
        { role: "user", text: "Fix the login bug" },
        { role: "system", text: "internal" },
        { role: "assistant", text: "  Fixed in auth.ts  " },
        { role: "user", text: "   " },
      ]),
    ).toBe("User:\nFix the login bug\n\nAssistant:\nFixed in auth.ts");
  });

  it("keeps the newest turns when the chat is too long", () => {
    const transcript = handoffTranscript(
      [
        { role: "user", text: "old ".repeat(200) },
        { role: "assistant", text: "newest answer" },
      ],
      400,
    );
    expect(transcript.endsWith("Assistant:\nnewest answer")).toBe(true);
    expect(transcript.startsWith("User:\n…")).toBe(true);
    expect(transcript.length).toBeLessThanOrEqual(400);
  });
});
