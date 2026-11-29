# Synapse deployment requirements

See the [staging runbook](../deploy/staging/README.md) for the source-built development image, isolated staging, and rollback. The [roadmap](synapse-roadmap.md) records baseline validation and project decisions.

Start with an unmodified, pinned upstream server for baseline testing. Linux container, non-root user, dedicated persistent home and explicitly scoped workspace mounts. Do not mount the Docker socket or full host filesystem. Docker restart policy replaces systemd inside the container. Keep provider logins and server state persistent and protected. Verify binary compatibility, CLI options, UID/GID and data paths against the chosen release before writing the production image.

Initial resource target: 4 GiB container budget, one active resource-intensive task, measured baseline and build peaks. Avoid hard limits without testing recovery. Build images off-host when practical. No additional database service required for baseline. Verify SQLite locking and durability on the chosen local filesystem; consistent backup via SQLite backup API or stopped service, with restore test. Persist provider credentials separately and encrypt backups.

Use an existing authenticated HTTPS reverse tunnel; protect all HTTP and WebSocket endpoints with identity access policy and retain upstream pairing/authentication. Do not expose unprotected origin ports. Test unauthorized requests, websocket reconnect, session expiry, mobile browser access and approval continuity. Configure origin only after confirming network topology and free port. No automatic deployment or changes to existing services.

Gates: pinned image starts; provider login succeeds; test thread survives client disconnect and container restart; workspace persists; backup restores; memory and CPU remain within acceptable bounds; no anonymous access. Validate official provider terms before live automatic failover.
