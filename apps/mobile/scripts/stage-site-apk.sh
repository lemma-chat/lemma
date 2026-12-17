#!/usr/bin/env bash
# Cache the already verified Play APK privately. Only Actions can publish it.
set -euo pipefail
cd "$(dirname "$0")/../../.."
read -r digest name < design/prototypes/lemma/beta/android.sha256
[[ "$digest" =~ ^[a-f0-9]{64}$ && "$name" =~ ^lemma-[0-9]+\.[0-9]+\.[0-9]+-[0-9]+\.apk$ ]]
file="apps/mobile/build/android/$name"
[[ "$(shasum -a 256 "$file" | cut -d' ' -f1)" == "$digest" ]] || {
  echo "Local APK does not match android.sha256" >&2
  exit 1
}
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes coma-messenger-dev "digest=$digest;"'
  set -eu
  umask 077
  mkdir -p /var/lib/lemma-artifacts/android
  cd /var/lib/lemma-artifacts/android
  tmp=$(mktemp .upload.XXXXXXXX)
  trap '\''rm -f "$tmp"'\'' EXIT
  cat > "$tmp"
  printf "%s  %s\n" "$digest" "$tmp" | sha256sum -c -
  mv "$tmp" "$digest.apk"
' < "$file"
