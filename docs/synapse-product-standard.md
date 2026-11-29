# Synapse product standard

Synapse is an unofficial derivative of T3 Code, not affiliated with or endorsed by T3 Tools, Inc.

## Direction

One workspace, multiple providers, continuous project knowledge. Simple by default, flexible by choice. The initial approved interface concept establishes Workspace, Memory and Settings as the primary destinations. The visual direction is provisional; preserve upstream accessibility, keyboard navigation, localization and remote-client behavior.

## Workspace

Project selector, persistent thread history and new chat. General conversations need not belong to a repository. The composer provides Chat, Code and Collaborate modes, provider selection (Auto, Claude, Codex), attachments where supported, and a send action. Show actual provider identity on responses and actual handoff status. Auto selects only configured, permitted providers. Never silently incur API charges.

Chat is discussion and planning without repository mutation. Code exposes implementation, tools, approvals and diffs. Collaborate initially means sequential delegation and independent review, with explicit approval for consequential changes. Mode labels must reflect enforced capabilities: do not promise read-only operation if a provider cannot enforce it. Preserve native approval boundaries.

## Memory

Show project-scoped curated knowledge, pending updates, provenance, version history and conflicts. Keep transcript search separate from curated facts. Require approval for durable product decisions and instructions. No secrets or unrelated personal information in technical project memory. External MCP remains independently usable.

## Settings

Provider configuration, actual usage availability and reset times when exposed, failover preferences, device access, resource limits and memory policy. Unknown status is unknown, not available. Do not show simulated values in production.

## Responsive behavior

Desktop can show project/thread sidebar and optional detail panel. Mobile uses a compact navigation drawer and single-column chat with accessible composer. Same server-owned thread and approvals across devices; reconnect resumes from committed state. PWA is the initial custom mobile target; native parity is later. Support HTML preview through isolated, sandboxed surfaces; no arbitrary artifact access to app credentials.

## Acceptance criteria

- Switch projects without deleting threads or drafts.
- Switch devices without duplicating a turn or losing committed messages.
- Show actual provider, mode and pending approvals on every relevant surface.
- No automatic write to source files in Chat mode; disable unsupported modes until enforceable.
- No automatic paid fallback, approval bypass or fabricated usage indicators.
- Preserve original license; replace upstream branding in customized distributions.
