#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
scope=$PWD/scripts/deploy-scope.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q
git config user.name CI
git config user.email test@example.org
site=design/prototypes/lemma
mkdir -p "$site/beta" core deploy scripts bin
cp "$(dirname "$scope")/../deploy/deploy.sh" deploy/
cp "$scope" scripts/
git branch -M main
git remote add origin .
# Run the real dispatcher with read-only container stand-ins. Any other
# Docker command (especially build or up) must fail the site-only test.
cat > bin/docker <<'STUB'
#!/usr/bin/env bash
case "$*" in
  *"exec -T core /comamessenger version") echo "core ($CORE_SHA)" ;;
  *"ps -q web") echo web-id ;;
  "inspect "*"web-id") echo "$WEB_SHA" ;;
  *) exit 1 ;;
esac
STUB
cat > deploy/landing.sh <<'STUB'
#!/usr/bin/env bash
[[ "$1" == publish ]] && touch published
STUB
chmod +x bin/docker deploy/landing.sh
export PATH="$tmp/bin:$PATH"
commit() {
  git add -A
  git commit -qm fixture
}
echo code > core/server.go
commit
base=$(git rev-parse HEAD)
[[ "$("$scope")" == full ]]
[[ "$("$scope" 0000000000000000000000000000000000000000)" == full ]]
[[ "$("$scope" "$base")" == full ]]
echo html > "$site/index.html"
commit
[[ "$("$scope" "$base")" == landing ]]
echo hash > "$site/beta/android.sha256"
commit
[[ "$("$scope" "$base")" == landing ]]
export CORE_SHA="$base" WEB_SHA="$base"
head=$(git rev-parse HEAD)
./deploy/deploy.sh "$head" landing
test -f published
rm published
if WEB_SHA="$head" ./deploy/deploy.sh "$head" landing 2>/dev/null; then exit 1; fi
test ! -e published
echo app >> core/server.go
commit
[[ "$("$scope" "$base")" == full ]]
[[ "$("$scope" "$(git rev-parse HEAD^)")" == app ]]
# Even if the last push was site-only, a stale app must not be accepted.
echo html2 >> "$site/index.html"
commit
if ./deploy/deploy.sh "$(git rev-parse HEAD)" landing 2>/dev/null; then exit 1; fi
test ! -e published
mv core/server.go "$site/chat.js"
commit
[[ "$("$scope" "$(git rev-parse HEAD^)")" == full ]]
echo change > deploy/landing.sh
commit
[[ "$("$scope" "$(git rev-parse HEAD^)")" == full ]]
