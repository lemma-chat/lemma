#!/usr/bin/env bash
# Exercise the staging publisher with dummy bytes, never a real Android download.
set -euo pipefail
cd "$(dirname "$0")/.."
publisher=$PWD/deploy/landing.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"

src=design/prototypes/lemma
mkdir -p "$src/beta" site/beta cache
for asset in chat.js beta/chats.png beta/qr.svg beta/onest-cyr.woff2 beta/onest.woff2; do
  echo asset > "$src/$asset"
done
echo previous > site/beta/index.html
echo previous > site/chat.js
echo homepage > "$src/index.html"
echo payload > package
digest=$(sha256sum package | cut -d' ' -f1)
name=lemma-1.0.1-13.apk
echo "$digest  $name" > "$src/beta/android.sha256"
echo "<a href=\"/beta/$name\" download=\"$name\">$digest</a>" > "$src/beta/index.html"
expect_failure() {
  if "$publisher" publish site cache > /dev/null 2>&1; then
    echo "Unexpected publication: $1" >&2
    exit 1
  fi
  grep -qx previous site/beta/index.html
  grep -qx previous site/chat.js
  test ! -e site/index.html
}

expect_failure missing
echo corrupted > "cache/$digest.apk"
expect_failure corrupt
cp package "cache/$digest.apk"
mv "$src/chat.js" demo
ln -s "$tmp/demo" "$src/chat.js"
expect_failure symlink
rm "$src/chat.js"
mv demo "$src/chat.js"
echo different > "site/beta/$name"
expect_failure conflict
rm "site/beta/$name"
"$publisher" check site cache
test ! -e "site/beta/$name"
"$publisher" publish site cache
cmp "site/beta/$name" package
cmp site/chat.js "$src/chat.js"
cmp site/beta/qr.svg "$src/beta/qr.svg"
cmp site/index.html "$src/index.html"
cmp site/beta/index.html "$src/beta/index.html"
rm "cache/$digest.apk"
"$publisher" publish site cache
