#!/bin/bash
# Pass the UDID of a booted iOS simulator. No APNs account or Apple ID needed.
set -euo pipefail
cd "$(dirname "$0")"
device=${1:?Expected a booted iOS simulator UDID}
tmp=$(mktemp -d)
bundle=chat.lemma.pushcheck
cleanup() {
  for suffix in '' '.notification-service'; do
    xcrun simctl uninstall "$device" "$bundle$suffix" >/dev/null 2>&1 || true
  done
  rm -rf "$tmp"
}
trap cleanup EXIT
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
for suffix in '' '.notification-service'; do
  app="$tmp/Check$suffix.app"
  mkdir "$app"
  cat > "$app/Info.plist" <<EOF
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$bundle$suffix</string>
<key>CFBundleExecutable</key><string>Check</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleName</key><string>PushCheck</string>
<key>MinimumOSVersion</key><string>16.4</string>
</dict></plist>
EOF
  cat > "$tmp/entitlements.plist" <<EOF
<plist version="1.0"><dict>
<key>application-identifier</key><string>TEST123456.$bundle$suffix</string>
<key>com.apple.security.application-groups</key><array><string>group.$bundle</string></array>
</dict></plist>
EOF
  # Simulator entitlements belong in the Mach-O section, as in an Xcode simulator build.
  xcrun --sdk iphonesimulator swiftc -sdk "$sdk" -target "$(uname -m)-apple-ios16.4-simulator" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$tmp/entitlements.plist" \
    main.swift ../../targets/notification-service/NotificationService.swift -o "$app/Check"
  codesign --force --sign - "$app"
  xcrun simctl install "$device" "$app"
done
for mode in current legacy both corrupt missing; do
  for suffix in '' '.notification-service'; do
    xcrun simctl launch --console "$device" "$bundle$suffix" "$mode" | tee "$tmp/log"
    grep -q "PASS $mode" "$tmp/log"
  done
done
