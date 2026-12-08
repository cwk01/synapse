import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_SERVER_SETTINGS, ServerSettingsPatch } from "./settings.ts";
import {
  cleanWorkingStyleImport,
  SYNAPSE_WORKING_STYLE_MAX_LENGTH,
  SynapseWorkingStyle,
} from "./synapseWorkingStyle.ts";

const decodePatch = Schema.decodeUnknownSync(ServerSettingsPatch);
const decodeStyle = Schema.decodeUnknownExit(SynapseWorkingStyle);

describe("Synapse working style", () => {
  it("defaults to empty and saves plain text through a settings patch", () => {
    expect(DEFAULT_SERVER_SETTINGS.synapseWorkingStyle).toEqual("");
    expect(decodePatch({ synapseWorkingStyle: " No em dashes. " })).toEqual({
      synapseWorkingStyle: "No em dashes.",
    });
  });

  it("rejects a credential or over-long text on save", () => {
    expect(decodeStyle("api_key = abc123def456")._tag).toEqual("Failure");
    expect(decodeStyle("x".repeat(SYNAPSE_WORKING_STYLE_MAX_LENGTH + 1))._tag).toEqual("Failure");
  });

  it("drops credential and contact lines and the front matter on import", () => {
    const result = cleanWorkingStyleImport(
      [
        "---",
        "name: preferences",
        "description: How Colby wants Claude to work",
        "---",
        "## Working style",
        "- Very terse.",
        "- Email me at someone@example.com",
        "- Call (860) 555-0142 after 5",
        "- token: ghp_abcdefghijklmnopqrstuvwxyz0123",
        "",
        "",
        "",
        "- Ship on 2026-12-08 from 192.168.4.59.",
      ].join("\n"),
    );
    expect(result.text).toEqual(
      "## Working style\n- Very terse.\n\n- Ship on 2026-12-08 from 192.168.4.59.",
    );
    expect(result.droppedCredentials).toEqual(1);
    expect(result.droppedContacts).toEqual(2);
  });
});
