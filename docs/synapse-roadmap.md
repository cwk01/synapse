# Synapse roadmap

| Phase                    | Work and acceptance                                                                                                                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline                 | The operator reported desktop and mobile browser access, Codex sign-in, and a successful read-only Codex task. Controlled restart, authenticated reconnect, resource measurements, backup/restore, and live Claude remain pending. |
| First source build       | Run the web/server image build off-host. Verify the web client, CLI, and fresh isolated state on Linux x86-64. Rehearse staging restart and rollback before considering promotion.                                                 |
| Web workspace            | Replace upstream branding before distribution. Build responsive Workspace, Memory, and Settings views over the existing web app, with the installable web app first.                                                               |
| Modes and handoff        | Implement enforceable Chat, Code, and Collaborate presets. Validate portable manual handoff and durable task settlement before enabling automatic failover.                                                                        |
| Collaboration and memory | Rehearse sequential delegation and independent review. Add native project memory and reviewable imports from ChatGPT, Claude, and other LLMs. Verify both providers retrieve the same approved facts in a scratch project.         |

## Decision record

- Keep upstream orchestration, conversation storage, provider adapters, and the shared client runtime. Extend existing chat, project, and HTML rendering surfaces. Preserve internal package, database, and protocol identifiers.
- Build only the server and responsive web application for the staging image. Distribute private development artifacts through GHCR and select deployments manually by digest. Store staging home and workspace in dedicated Compose volumes.
- Treat Chat, Code, and Collaborate as policy presets enforced by capability. Persist a single active task owner so same-provider usage-limit recovery cannot reclaim work after a cross-provider handoff.
- Keep native project memory separate from conversation history. Support the independent MCP service as an optional import source.

See the [staging runbook](../deploy/staging/README.md), [product standard](synapse-product-standard.md), [handoff design](synapse-orchestration.md), and [memory standard](synapse-memory.md).

## Approved project routing and usage direction

Project Properties is the first functional custom interface after a verified source-built staging image. Reuse existing project storage and shared contracts; preferences are server-owned, versioned and synchronized across devices. Start with explicit role selection and manual override before automatic classification.

Default project role preferences: OpenAI (through Codex) for product design, UI/UX, writing, content, marketing, branding and independent review; Claude for software implementation and refactoring; either eligible provider for architecture, troubleshooting and technical documentation. These are configurable preferences, not hard constraints. Users may require a specific provider or allow eligible fallback. Never imply that consumer ChatGPT or Claude Chats features are provided by their coding harnesses.

Design and writing outputs remain drafts until explicitly approved for implementation. The handoff records approved artifact revision, requirements, workspace and task state. Independent review is on demand by default; no automatic extra model call just to review every output. Deployment requires separate approval.

Usage optimization is a cross-cutting requirement from the first routing implementation: deterministic local routing where practical; one provider per request by default; selective project-memory retrieval; compact relevant handoff context with source references; reuse compatible sessions; expose actual usage/reset metrics when supported; no automatic paid API fallback. Ambiguous or ineligible routes prompt for a choice rather than guessing or silently spending credits. Measure consumption where exposed; do not promise token savings.

Sequence: verify staging build and rollback; brand and implement Workspace shell; persist Project Properties, native project memory, and reviewable imports; explicit role routing and manual handoff; approval-gated design/content delivery; opt-in quota failover with single task ownership; selective memory maintenance and advanced collaboration. Acceptance requires persistence across devices, permission preservation, no duplicate executions, no fabricated usage, and tests for unsupported providers and unavailable quota.
