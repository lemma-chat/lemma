#!/usr/bin/env bash
# Compare trees, including both sides of renames, without a changed-files API limit.
set -euo pipefail
base=${1:-}
if [[ ! "$base" =~ ^[0-9a-f]{40}$ ]] || ! git merge-base --is-ancestor "$base" HEAD 2>/dev/null; then
  echo full
  exit 0
fi

changes=$(mktemp)
trap 'rm -f "$changes"' EXIT
git diff --no-renames --name-only -z "$base" HEAD > "$changes"
site=false
app=false
while IFS= read -r -d '' file; do
  case "$file" in
    design/prototypes/lemma/index.html|design/prototypes/lemma/chat.js|design/prototypes/lemma/README.md|\
    design/prototypes/lemma/beta/index.html|design/prototypes/lemma/beta/android.sha256|\
    design/prototypes/lemma/beta/chats.png|design/prototypes/lemma/beta/qr.svg|\
    design/prototypes/lemma/beta/onest.woff2|design/prototypes/lemma/beta/onest-cyr.woff2)
      site=true ;;
    .github/workflows/*|deploy/*|scripts/*|apps/web/e2e/landing.spec.ts|apps/web/playwright.config.ts)
      echo full
      exit 0 ;;
    *) app=true ;;
  esac
done < "$changes"
if [[ "$site" == true && "$app" == false ]]; then
  echo landing
elif [[ "$app" == true && "$site" == false ]]; then
  echo app
else
  echo full
fi
