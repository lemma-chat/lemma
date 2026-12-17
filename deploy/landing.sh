#!/usr/bin/env bash
# Run from the checkout root. Only the staging workflow publishes these files.
set -euo pipefail
mode=${1:?expected check or publish}
landing=${2:?expected landing directory}
cache=${3:?expected private Android artifact directory}
source_dir=design/prototypes/lemma
[[ "$mode" == check || "$mode" == publish ]] || exit 2
[[ -d "$landing/beta" ]] || { echo "Missing landing directory: $landing/beta" >&2; exit 1; }

# Publish only the reviewed static files. Do not copy the entire prototype
# directory or replace independently managed legal pages and favicons.
assets=(chat.js beta/chats.png beta/qr.svg beta/onest-cyr.woff2 beta/onest.woff2)
pages=(beta/index.html index.html)
for file in "${assets[@]}" "${pages[@]}" beta/android.sha256; do
  [[ -f "$source_dir/$file" && -s "$source_dir/$file" && ! -L "$source_dir/$file" ]] || {
    echo "Missing or unsafe landing source: $file" >&2
    exit 1
  }
done

read -r digest name < "$source_dir/beta/android.sha256"
[[ "$digest" =~ ^[a-f0-9]{64}$ && "$name" =~ ^lemma-[0-9]+\.[0-9]+\.[0-9]+-[0-9]+\.apk$ ]] &&
  grep -Fq "href=\"/beta/$name\"" "$source_dir/beta/index.html" &&
  grep -Fq "download=\"$name\"" "$source_dir/beta/index.html" &&
  grep -Fq "$digest" "$source_dir/beta/index.html" || {
    echo "Invalid Android manifest or beta page" >&2
    exit 1
  }

verify_apk() {
  printf '%s  %s\n' "$digest" "$1" | sha256sum -c -
}

# Never replace a published version with different bytes.
target="$landing/beta/$name"
input="$cache/$digest.apk"
if [[ -e "$target" ]]; then
  verify_apk "$target"
else
  verify_apk "$input"
fi
[[ "$mode" == publish ]] || exit 0

publish_file() (
  set -e
  local temp
  temp=$(mktemp "$2.XXXXXXXX")
  trap 'rm -f "$temp"' EXIT
  cat "$1" > "$temp"
  if [[ "$2" == "$target" ]]; then
    verify_apk "$temp"
  fi
  chmod 0644 "$temp"
  mv -f "$temp" "$2"
)
if [[ ! -e "$target" ]]; then
  publish_file "$input" "$target"
fi
for page in "${assets[@]}" "${pages[@]}"; do
  if ! cmp -s "$source_dir/$page" "$landing/$page"; then
    echo "▶ updating lemma.chat/$page"
    publish_file "$source_dir/$page" "$landing/$page"
  fi
done
