#!/usr/bin/env bash
# Store release without store credentials in the cloud:
#   1. asks the store for the next build number (this Mac's App Store Connect
#      key / Play service account),
#   2. compiles the app in GitHub Actions without signing keys,
#   3. downloads the result, signs it here and uploads it.
#
#   apps/mobile/scripts/store-release.sh ios
#   apps/mobile/scripts/store-release.sh android
#
# Needs gh (signed in), bundler and apps/mobile/.env; see
# docs/runbooks/mobile-store-builds.md.
set -euo pipefail

mode="${1:?usage: store-release.sh ios|android|android-apk [main]}"
case "$mode" in
  ios|android) platform="$mode" ;;
  android-apk)
    # A dedicated website bundle. Never promote it to the closed test.
    platform=android
    export GOOGLE_PLAY_TRACK=internal GOOGLE_PLAY_RELEASE_STATUS=draft
    ;;
  *) echo "Expected ios, android or android-apk" >&2; exit 2 ;;
esac
cd "$(dirname "$0")/.."
ref="${2:-main}"
[[ "$ref" == main ]] || { echo "Store releases require main" >&2; exit 1; }
commit=$(gh api 'repos/{owner}/{repo}/commits/main' --jq .sha)
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || exit 1
ci=$(gh run list --workflow ci.yml --branch main --commit "$commit" --event push \
  --limit 1 --json conclusion --jq '.[0].conclusion')
[[ "$ci" == success ]] || { echo "No successful main CI for $commit" >&2; exit 1; }
[ -d /opt/homebrew/opt/ruby/bin ] && export PATH="/opt/homebrew/opt/ruby/bin:$PATH"

echo "→ next $platform build number"
number=$(bundle exec fastlane "$platform" next_build 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -o 'NEXT_BUILD=[0-9]*' | tail -1 | cut -d= -f2)
[ -n "$number" ] || { echo "could not get the next build number (run: bundle exec fastlane $platform next_build)" >&2; exit 1; }
echo "  $number"

echo "→ cloud build of $ref"
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
gh workflow run mobile-release.yml --ref "$ref" -f platform="$mode" -f build_number="$number"
run=""
for _ in $(seq 1 30); do
  run=$(gh run list --workflow mobile-release.yml --event workflow_dispatch --branch main --commit "$commit" --limit 5 \
    --json databaseId,createdAt,displayTitle \
    -q "[.[] | select(.createdAt >= \"$started\" and .displayTitle == \"Store $mode build $number\")][0].databaseId // empty")
  [ -n "$run" ] && break
  sleep 4
done
[ -n "$run" ] || { echo "the workflow run did not start" >&2; exit 1; }
echo "  https://github.com/$(gh repo view --json nameWithOwner -q .nameWithOwner)/actions/runs/$run"
gh run watch "$run" --exit-status --interval 30 >/dev/null

dir="build/ci/$run"
rm -rf "$dir" && mkdir -p "$dir"
gh run download "$run" -n "coma-$platform-$number" -D "$dir"

[[ "$(gh api 'repos/{owner}/{repo}/commits/main' --jq .sha)" == "$commit" ]] || {
  echo "main changed during the store build, stopping before signing" >&2
  exit 1
}
echo "→ sign and upload $commit"
if [ "$platform" = ios ]; then
  ditto -x -k "$dir/Coma.xcarchive.zip" "$dir"
  bundle exec fastlane ios publish archive:"$PWD/$dir/Coma.xcarchive"
else
  bundle exec fastlane android publish aab:"$PWD/$dir/coma-$number.aab"
fi
