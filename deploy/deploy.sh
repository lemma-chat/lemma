#!/usr/bin/env bash
# GitHub Actions advances the staging checkout to the tested SHA before invoking this script.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
ref="${1:?expected the commit tested by GitHub Actions}"
compose=(docker compose --env-file .env -f deploy/compose.yaml)

require_current_main() {
  git fetch --quiet origin main
  if [[ "$(git rev-parse HEAD)" != "$ref" || "$(git rev-parse FETCH_HEAD)" != "$ref" ]]; then
    echo "Refusing to deploy a commit other than the current main" >&2
    exit 1
  fi
  git diff --quiet HEAD
}
require_current_main

# Two merged branches with the same migration number would stop Core from
# starting; refuse before touching the running services.
./scripts/check-migration-versions.sh

services=(core web)
# Core skips worker provisioning when the optional runtime key is empty.
# Starting agent-runtime in that configuration would create a restart loop.
if grep -Eq '^AGENT_RUNTIME_API_KEY=.+' .env; then
  services+=(agent-runtime)
fi
# The push relay runs only on the host that publishes the mobile app.
if grep -Eq '^PUSH_RELAY_KEYS_DIR=.+' .env; then
  services+=(push-relay)
fi
# The mail relay runs only on the Lemma project's host.
if grep -Eq '^MAIL_RELAY_SECRETS_DIR=.+' .env; then
  services+=(mail-relay)
fi

echo "▶ building images"
"${compose[@]}" build --pull --build-arg "COMA_COMMIT=$ref" "${services[@]}"

# A newer merge may have landed during the build.
require_current_main
echo "▶ restarting services"
"${compose[@]}" up -d --no-build --wait --wait-timeout 180 "${services[@]}"

echo "▶ health"
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null http://127.0.0.1:8080/healthz; then
    echo "  core: ok"
    break
  fi
  sleep 2
done
curl -fsS -o /dev/null http://127.0.0.1:8080/healthz || { echo "core is not healthy"; "${compose[@]}" logs --tail 50 core; exit 1; }

core_version=$("${compose[@]}" exec -T core /comamessenger version)
web_id=$("${compose[@]}" ps -q web)
web_commit=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$web_id")
[[ "$core_version" == *"($ref)" && "$web_commit" == "$ref" ]] || {
  echo "Running Core or web does not match the tested commit" >&2
  exit 1
}
"${compose[@]}" ps --format 'table {{.Name}}\t{{.Status}}'
# lemma.chat serves a static homepage separately from the workspace container.
# Publish just the entry point, keeping the beta, legal and support pages intact.
landing=/var/www/lemma-landing
source_dir=design/prototypes/lemma
if [[ -d "$landing" ]] && ! cmp -s "$source_dir/index.html" "$landing/index.html"; then
  require_current_main
  for asset in chat.js beta/chats.png beta/index.html; do
    test -s "$landing/$asset" || { echo "Landing asset missing: $asset"; exit 1; }
  done
  echo "▶ updating lemma.chat homepage"
  temp=$(mktemp "$landing/.index.XXXXXXXX")
  trap 'rm -f "$temp"' EXIT
  install -m 0644 "$source_dir/index.html" "$temp"
  mv -f "$temp" "$landing/index.html"
  trap - EXIT
fi
echo "✔ deployed $(git rev-parse --short HEAD)"
