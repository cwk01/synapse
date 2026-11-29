# Synapse

Synapse is an unofficial derivative of the MIT-licensed T3 Code source, not affiliated with or endorsed by T3 Tools, Inc.

## Goals

- Unified, persistent conversations across desktop and mobile.
- Provider-independent project knowledge via an external MCP service.
- Explicit provider handoffs, followed by automatic failover where supported and permitted.
- Chat, coding, and turn-based agent collaboration.

## Phase 0

Deploy and validate the upstream server in an isolated Linux container before modifying orchestration. Verify authentication, durable state, reconnect behavior, resource usage, and backups. Keep credentials, private project data, and deployment-specific configuration out of this public repository.

Preserve the upstream license and minimize changes to upstream code. Replace upstream branding before distributing customized builds.
