# Synapse roadmap

| Phase | Work and acceptance |
| --- | --- |
| Baseline | The operator reported desktop and mobile browser access, Codex sign-in, and a successful read-only Codex task. Controlled restart, authenticated reconnect, resource measurements, backup/restore, and live Claude remain pending. |
| First source build | Run the web/server image build off-host. Verify the web client, CLI, and fresh isolated state on Linux x86-64. Rehearse staging restart and rollback before considering promotion. |
| Web workspace | Replace upstream branding before distribution. Build responsive Workspace, Memory, and Settings views over the existing web app, with the installable web app first. |
| Modes and handoff | Implement enforceable Chat, Code, and Collaborate presets. Validate portable manual handoff and durable task settlement before enabling automatic failover. |
| Collaboration and memory | Rehearse sequential delegation and independent review. Integrate scoped, externally managed MCP memory after authorization, provenance, and conflict checks pass in a scratch namespace. |

## Decision record

- Keep upstream orchestration, conversation storage, provider adapters, and the shared client runtime. Extend existing chat, project, and HTML rendering surfaces. Preserve internal package, database, and protocol identifiers.
- Build only the server and responsive web application for the staging image. Distribute private development artifacts through GHCR and select deployments manually by digest. Store staging home and workspace in dedicated Compose volumes.
- Treat Chat, Code, and Collaborate as policy presets enforced by capability. Persist a single active task owner so same-provider usage-limit recovery cannot reclaim work after a cross-provider handoff.
- Keep shared MCP memory independent of the application and its conversation store.

See the [staging runbook](../deploy/staging/README.md), [product standard](synapse-product-standard.md), [handoff design](synapse-orchestration.md), and [memory standard](synapse-memory.md).
