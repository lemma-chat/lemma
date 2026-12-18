#!/usr/bin/env bash
# Called by deploy.sh on the staging host with freshly built images.
# The pending file is a root-only Compose env fragment, never shell code.
set -euo pipefail
umask 077
pending=/opt/coma-secrets/pilot-s3.pending
[[ -f "$pending" ]] || exit 0
[[ $(stat -c '%u:%a' "$pending") == 0:600 ]]
if grep -qx 'STORAGE_DRIVER=s3' .env; then
  echo 'Pilot is already using S3. Check the pending settings.' >&2
  exit 1
fi
if grep -Ev '^(STORAGE_DRIVER|S3_(ENDPOINT|PUBLIC_ENDPOINT|REGION|BUCKET|ACCESS_KEY|SECRET_KEY|PREFIX|FORCE_PATH_STYLE))=' "$pending" >/dev/null; then
  echo 'Unexpected settings in S3 fragment' >&2
  exit 1
fi
grep -qx 'STORAGE_DRIVER=s3' "$pending"
for key in S3_ENDPOINT S3_BUCKET S3_ACCESS_KEY S3_SECRET_KEY S3_REGION; do
  grep -Eq "^$key=.+" "$pending"
done

backup=$(mktemp -d /opt/coma-backups/pre-s3.XXXXXXXX)
echo "Pre-migration backup: $backup"
cp .env "$backup/local.env"
# Prepare the final configuration outside the checkout on the same filesystem.
next="$backup/next.env"
grep -Ev '^(STORAGE_DRIVER|S3_(ENDPOINT|PUBLIC_ENDPOINT|REGION|BUCKET|ACCESS_KEY|SECRET_KEY|PREFIX|FORCE_PATH_STYLE))=' .env > "$next"
printf '\n' >> "$next"
cat "$pending" >> "$next"
old=(docker compose --env-file .env -f deploy/compose.yaml)
move=(docker compose --env-file "$next" -f deploy/compose.yaml run --rm -T --no-deps core local-to-s3)
"${move[@]}" stage
cmp -s .env "$backup/local.env"
# No public writes between this backup and the verified metadata switch.
restore_local() {
  # A broken DB connection can leave the commit outcome unknown. Never
  # restart against local storage if any ready rows have switched.
  local migrated
  # shellcheck disable=SC2016 # Expand credentials only inside Postgres.
  migrated=$("${old[@]}" exec -T postgres sh -ec 'psql -XAt -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT count(*) FROM files WHERE status=\$\$ready\$\$ AND storage_driver=\$\$s3\$\$"')
  if [[ $migrated == 0 ]]; then
    "${old[@]}" start core
  else
    echo "Check the committed manifest and $backup before restarting" >&2
  fi
}
trap restore_local EXIT
"${old[@]}" stop core
# shellcheck disable=SC2016 # Container environment.
"${old[@]}" exec -T postgres sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup/database.dump"
"${move[@]}" commit
trap - EXIT
mv "$next" .env
mv "$pending" "$backup/applied.env"
