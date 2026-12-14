# Lemma

Lemma (`lemma.chat`) is an open-source self-hosted corporate messenger with chats, read-only channels, threads and an agent-first architecture.

The product specification and phased implementation plan live in [`docs/`](docs/README.md).

## Install on your server

**[Установка на свой сервер → docs/install.md](docs/install.md)** — ready-made images, HTTPS out of the box, backups and updates. No source code or build needed: a Linux server with Docker (2 vCPU, 4 GB RAM, 40 GB SSD for ~100 people) and a domain.

The example uses the `v0.1.0-rc.2` prerelease. The archive and its pinned GHCR images are public. This build still displays the previous product name. To build locally from source, see [Local start](#local-start-development).

```sh
mkdir -p /opt/coma && cd /opt/coma
curl -fsSL https://github.com/lemma-chat/lemma/releases/download/v0.1.0-rc.2/coma-deploy-0.1.0-rc.2.tar.gz | tar xz --strip-components 1
./generate-env.sh chat.example.com
docker compose up -d --wait
```

Updates and rollback: [docs/upgrade.md](docs/upgrade.md). Backups: [docs/backup.md](docs/backup.md). Security reports: [SECURITY.md](SECURITY.md).

## License

The Go server and agent runtime use `AGPL-3.0-only`. Clients, protocol packages, deployment assets and documentation use `Apache-2.0`. See [`LICENSE`](LICENSE) for the directory-level map and [`LICENSES/`](LICENSES/) for the complete terms.

## Repository layout

```text
core/                Go server
apps/web/            React web client
apps/mobile/         Expo iOS/Android phone client
apps/agent-runtime/  TypeScript agent runtime
packages/protocol/   OpenAPI contract and generated clients
packages/core/       Platform-neutral client engine (API/realtime/store/outbox/markdown)
packages/tokens/     Shared light/dark design tokens
deploy/              Local and production deployment assets
docs/                Product, architecture and phase documents
```

## Prerequisites

- Go 1.26.5+
- Node.js 22+
- pnpm 10+
- Docker with Compose v2

## Local start (development)

The commands below build Lemma from source for development. To run Lemma for a team, use [docs/install.md](docs/install.md).

```sh
./deploy/generate-env.sh
docker compose --env-file .env -f deploy/compose.yaml --profile agents up --build
```

The generator creates `.env` with independent random secrets and mode `0600`; it never overwrites an existing file or prints secret values. Core automatically provisions the bundled runtime's hidden worker credential after the first-owner bootstrap. The web application is available at `http://localhost:5173` and the API at `http://localhost:8080`. PostgreSQL is the source of truth; the bundled Redis process provides realtime coordination and is not exposed outside the Compose network. If port 5173 is occupied, set `WEB_PORT` in `.env` before starting Compose.

For a public host, begin with `./deploy/generate-env.sh --production`, then set the public URLs, allowed host and TLS-related values in `.env` before starting Compose. Keep the file outside version control and preserve it across upgrades.

Web Push is optional. Generate VAPID keys with `docker compose --env-file .env -f deploy/compose.yaml run --rm --no-deps core vapid`, copy the two emitted variables into `.env`, set `VAPID_SUBJECT`, and restart Core.

If SMTP is not configured and a user has completely forgotten their password, the local server operator can issue a one-use recovery link:

```sh
docker compose --env-file .env -f deploy/compose.yaml run --rm --no-deps core admin issue-password-reset --email user@example.com
```

The link is printed only to the terminal, expires after one hour, invalidates any previously issued link for that account, and is recorded in the audit log. Treat it as a secret and deliver it to the user through a trusted channel.

## Local checks

```sh
make test
make build
make generate
pnpm --filter @comamessenger/web test:e2e
docker compose --env-file .env.example -f deploy/compose.yaml config --quiet
```

To verify the complete stack without creating a local `.env`, run:

```sh
ENV_FILE=.env.example make smoke
```

## Status

Versioned installation bundles and release notes are available under [GitHub Releases](https://github.com/lemma-chat/lemma/releases).
