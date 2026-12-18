#!/usr/bin/env bash
# GitHub Actions advances the staging checkout to the tested SHA before invoking this script.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
ref="${1:?expected the commit tested by GitHub Actions}"
mode=${2:-full}
[[ "$mode" =~ ^(app|landing|full)$ ]] || exit 2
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

verify_running_app() {
  local core_version web_id web_commit
  core_version=$("${compose[@]}" exec -T core /comamessenger version)
  web_id=$("${compose[@]}" ps -q web)
  web_commit=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$web_id")
  [[ "$web_commit" =~ ^[0-9a-f]{40}$ && "$core_version" == *"($web_commit)" ]] || {
    echo "Running Core and web revisions disagree" >&2
    exit 1
  }
  if [[ "$web_commit" != "$ref" ]]; then
    [[ "$mode" == landing && "$(./scripts/deploy-scope.sh "$web_commit")" == landing ]] || {
      echo "Running application is behind. Dispatch full CI on current main." >&2
      exit 1
    }
  fi
  echo "Core and web revision: $web_commit"
}

landing_paths=(/var/www/lemma-landing /var/lib/lemma-artifacts/android)
if [[ "$mode" == landing ]]; then
  # Check the actual running images, not just the previous checkout on disk.
  verify_running_app
  require_current_main
  ./deploy/landing.sh publish "${landing_paths[@]}"
  echo "✔ published landing $ref without rebuilding services"
  exit 0
fi

# Validate mixed releases before changing any running service.
./scripts/check-migration-versions.sh
if [[ "$mode" == full ]]; then
  ./deploy/landing.sh check "${landing_paths[@]}"
fi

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
./deploy/switch-storage.sh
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

verify_running_app

# Opt in with a standalone environment that has its own DB, auth and S3 keys.
workspace_env=/opt/coma-secrets/secondary.env
if [[ -f "$workspace_env" ]]; then
  [[ $(stat -c '%u:%a' "$workspace_env") == 0:600 ]]
  workspace=(docker compose -p lemma-secondary --env-file "$workspace_env"
    -f deploy/compose.yaml -f deploy/compose.workspace.yaml)
  "${workspace[@]}" up -d --no-build --wait --wait-timeout 180 core web
  curl -fsS --retry 3 --max-time 10 http://127.0.0.1:18083/readyz | jq -e '.status == "ready"'
  curl -fsS --retry 3 --max-time 10 http://127.0.0.1:15176/ | grep -q '/assets/index-.*\.js'
  [[ $("${workspace[@]}" exec -T core /comamessenger version) == *"($ref)" ]]
  [[ $(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$("${workspace[@]}" ps -q web)") == "$ref" ]]
  echo "Secondary Core and web revision: $ref"
fi
"${compose[@]}" ps --format 'table {{.Name}}\t{{.Status}}'
if [[ "$mode" == full ]]; then
  require_current_main
  ./deploy/landing.sh publish "${landing_paths[@]}"
fi
echo "✔ deployed $(git rev-parse --short HEAD)"
