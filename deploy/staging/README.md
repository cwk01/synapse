# Synapse staging

The development image packages the repository's web client and server together for Linux x86-64. The server serves both on port 3774. The image runs as UID/GID 1000 and includes the server's existing provider adapters. Configure any required provider CLI and sign-in independently in staging.

## First build

GitHub requires the workflow file on the repository's default branch before it will accept a manual run. The build job itself accepts only `development` in `cwk01/synapse`. Once the workflow is registered on the default branch through a separately approved change, open **Actions → Synapse development image → Run workflow**, select **development**, and leave **publish** off for the first run. The equivalent command is:

```sh
gh workflow run synapse-build.yml --repo cwk01/synapse --ref development
```

To validate before workflow registration, use a clean checkout on a separate Linux x86-64 Docker machine. From the repository root, run:

```sh
sha=$(git rev-parse HEAD)
base_version=$(jq -r .version apps/server/package.json)
version="$base_version-dev.g$sha"
docker build --platform linux/amd64 -f deploy/staging/Dockerfile \
  --build-arg APP_VERSION="$version" -t "synapse-staging:$version" .
export SYNAPSE_STAGING_IMAGE="synapse-staging:$version"
```

The first run checks the CLI version, the bundled web page and a JavaScript asset, the unauthenticated session, and both volumes across container recreation. After a successful build-only run, dispatch again with `-f publish=true` for private testing. The workflow publishes to `ghcr.io/cwk01/synapse-staging`. If that package already exists, confirm it is private and grants this repository Actions write access before publishing. After the first publish, verify the package shows **Private** before staging. Keep it private while the web client carries upstream branding. The workflow uses its GitHub-provided token and publishes a version tag, `sha-<full-commit-sha>`, and the moving `dev` tag. Deploy using the `ghcr.io/cwk01/synapse-staging@sha256:…` reference in the run summary. Record that digest with the matching backup. Rebuilds can move tags, so use the digest for rollback.

## Start and test

Run Compose from this directory. For GHCR deployments, set `SYNAPSE_STAGING_IMAGE` to the selected digest in a local `.env` and use an existing authorized registry session with read access. Pull before starting. For a locally built image, use the exported reference from the first-build instructions.

```sh
docker compose config --quiet
docker compose pull                         # GHCR images only
docker compose up -d --pull never
docker compose logs --tail=80
curl -fsS http://127.0.0.1:3774/api/auth/session
```

### Optional GitHub sign-in

GitHub sign-in is available when staging has a device-reachable HTTPS origin. Register a dedicated GitHub OAuth app with that origin as its homepage and `https://<staging-origin>/api/auth/github/callback` as its authorization callback URL. Configure the following values in the host-only staging `.env` file:

- `SYNAPSE_GITHUB_ORIGIN` holds the exact HTTPS origin, without a path.
- `SYNAPSE_GITHUB_CLIENT_ID` and `SYNAPSE_GITHUB_CLIENT_SECRET` come from the dedicated OAuth app.
- `SYNAPSE_GITHUB_ACCOUNT_ID` is the numeric `id` returned for the approved account by the [GitHub user API](https://docs.github.com/en/rest/users/users#get-a-user). Use the account ID rather than its username.

Keep the OAuth secret out of Git and shared logs. From the HTTPS staging address, a fresh browser should offer **Continue with GitHub**. Verify the approved account opens the workspace and an unapproved account receives no session. GitHub sign-in issues a standard Synapse browser session with the same access as standard pairing. Pairing remains available for recovery. Sign in separately to any provider you use for agent work.

### Pair the first browser

Open staging in a separate browser profile. Use a local browser on the Docker host or an authorized SSH forward to reach the loopback port. From this directory on the Docker host, generate a one-time link:

```sh
docker compose exec synapse t3 pair --label "Staging browser"
```

Open the printed **Pairing URL** using the same origin that already reaches staging. If the printed origin differs, replace only the scheme, host and port. Keep the link's path and token intact. Treat the link as a password.

### Add another device

On a browser already paired with staging and authorized to manage access, choose **Settings → Sharing & access → Authorized clients → Create pairing link**. Open the new link on the device you want to add, using an address that device can reach. The same settings panel lets you review and revoke connected devices. An SSH forward on one computer only reaches staging from that computer.

The Compose project creates its own named home and workspace volumes. The home holds application data and any staging provider sign-in. The workspace holds scratch projects. For acceptance, pair a browser and a phone through an approved access path, create a scratch thread and file, reconnect both clients, and recreate the container. Verify the thread, file, and staging sign-in survive. Check unauthenticated requests, WebSocket reconnect, and resource use with `docker compose stats --no-stream`. Stop staging when testing ends.

## Backup and restore

Wait for active turns to settle. Stop staging before taking both archives so the SQLite files and workspace match. Use a directory on encrypted storage outside the checkout. A backup can contain staging sign-in data and conversations.

```sh
umask 077
docker compose stop synapse
docker compose run --rm --no-deps -T --entrypoint tar synapse \
  -C /home/node -cf - . > "$BACKUP_DIR/home.tar"
docker compose run --rm --no-deps -T --entrypoint tar synapse \
  -C /workspace -cf - . > "$BACKUP_DIR/workspace.tar"
tar -tf "$BACKUP_DIR/home.tar" > /dev/null
tar -tf "$BACKUP_DIR/workspace.tar" > /dev/null
```

Set `BACKUP_DIR` to a new, existing destination before running the backup. Keep the archive pair with its image digest. Restart with `docker compose up -d --pull never` after the backup if continuing to use the same staging instance.

For a restore drill, keep the original project stopped and use a fresh project name with the backup's image digest selected. This avoids both a port conflict and reuse of the current volumes. Run the following against trusted backup archives:

```sh
docker compose -p synapse-staging-restore run --rm --no-deps -T --entrypoint tar synapse \
  --no-same-owner -C /home/node -xf - < "$BACKUP_DIR/home.tar"
docker compose -p synapse-staging-restore run --rm --no-deps -T --entrypoint tar synapse \
  --no-same-owner -C /workspace -xf - < "$BACKUP_DIR/workspace.tar"
docker compose -p synapse-staging-restore up -d --pull never
```

Verify the restored thread, workspace file and staging sign-in, then stop the restore project before starting the original. For rollback after an upgrade, restore the **pre-upgrade** archive pair into a fresh project and start the **pre-upgrade** image digest. Keep the failed upgrade volumes available for investigation and recovery of any newer work. An older image can be incompatible with a database migrated by a newer build. Avoid `docker compose down --volumes` on staging projects with data you need.
