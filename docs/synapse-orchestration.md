# Synapse orchestration

Use existing server orchestration, provider-instance identities, durable projections and outbox. Extend declared capabilities, not provider-name branches. Provider adapters already classify usage_limit; verify the actual event and portable-handoff path before implementation.

## Handoff contract

Persist task goal, approved requirements, thread/message references, current provider instance, workspace identity, last settled checkpoint, observed diff, pending approvals and unresolved work. Capture deterministic state continuously; optional summaries are supplementary, never required from an exhausted provider. Do not claim a native provider session transfers.

On confirmed usage limit, show reset time if available. If automatic fallback is enabled and permitted, stop or settle the source turn, verify no active tool or background mutation, record the workspace state and transfer context using the upstream portable handoff. If settlement cannot be proven, require user intervention. Preserve permissions; never transfer pending approvals as grants. One writer per worktree, idempotent handoff IDs, bounded retries, no circular fallback, no automatic paid API use. Manual switch and wait for reset remain available. Do not switch on arbitrary errors.

## Tests

Use replay fixtures and synthetic quota failures before live testing. Cover duplicate events, partial writes, cancellation, pending approvals, provider restart, both providers unavailable, reconnect, and crash between settlement and dispatch. Verify provider policies before enabling automatic fallback. Start with sequential collaboration and isolated review tasks.
