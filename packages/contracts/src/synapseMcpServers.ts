import * as Schema from "effect/Schema";

import { TrimmedString } from "./baseSchemas.ts";

export const SynapseMcpProvider = Schema.Literals(["claude", "codex"]);
export type SynapseMcpProvider = typeof SynapseMcpProvider.Type;

export const SynapseMcpServerName = TrimmedString.check(
  Schema.isPattern(/^[A-Za-z0-9_-]{1,64}$/u, {
    description: "letters, numbers, dashes and underscores",
  }),
);

export const SynapseMcpServerAddInput = Schema.Struct({
  name: SynapseMcpServerName,
  url: TrimmedString.check(
    Schema.isMaxLength(2_000),
    Schema.isPattern(/^https:\/\/\S+$/u, { description: "an https:// address" }),
  ),
  /** Sent as `Authorization: Bearer <token>`; written into each provider's config file. */
  token: Schema.optionalKey(TrimmedString.check(Schema.isMaxLength(4_096))),
});
export type SynapseMcpServerAddInput = typeof SynapseMcpServerAddInput.Type;

export const SynapseMcpServerRemoveInput = Schema.Struct({ name: SynapseMcpServerName });

export const SynapseMcpServer = Schema.Struct({
  name: Schema.String,
  /** Null for a server that runs a command; Synapse lists those but leaves them alone. */
  url: Schema.NullOr(Schema.String),
  providers: Schema.Array(SynapseMcpProvider),
  hasToken: Schema.Boolean,
});
export type SynapseMcpServer = typeof SynapseMcpServer.Type;

export const SynapseMcpServerList = Schema.Struct({
  servers: Schema.Array(SynapseMcpServer),
  files: Schema.Array(Schema.Struct({ provider: SynapseMcpProvider, path: Schema.String })),
});
export type SynapseMcpServerList = typeof SynapseMcpServerList.Type;

export class SynapseMcpServerError extends Schema.TaggedError<SynapseMcpServerError>()(
  "SynapseMcpServerError",
  { message: Schema.String },
) {}
