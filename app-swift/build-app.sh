#!/bin/bash
# Build Second Brain.app (Swift WKWebView wrapper)

set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
APP_NAME="Second Brain"
APP="$HERE/$APP_NAME.app"

echo "==> Compile Universal Binary"
cd "$HERE"
swiftc -O -framework Cocoa -framework WebKit -target arm64-apple-macos12  main.swift -o SecondBrain-arm64
swiftc -O -framework Cocoa -framework WebKit -target x86_64-apple-macos12 main.swift -o SecondBrain-x86_64
lipo -create SecondBrain-arm64 SecondBrain-x86_64 -output SecondBrain
rm SecondBrain-arm64 SecondBrain-x86_64

echo "==> Build bundle"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web/icons"

cp SecondBrain "$APP/Contents/MacOS/SecondBrain"
chmod +x "$APP/Contents/MacOS/SecondBrain"

cp "$ROOT/icons/icon.icns" "$APP/Contents/Resources/AppIcon.icns"

# Bundle web assets (without sw.js — service workers don't work on custom URL schemes)
cp "$ROOT/index.html"    "$APP/Contents/Resources/web/"
cp "$ROOT/app.js"        "$APP/Contents/Resources/web/"
cp "$ROOT/styles.css"    "$APP/Contents/Resources/web/"
cp "$ROOT/manifest.json" "$APP/Contents/Resources/web/" 2>/dev/null || true
cp "$ROOT/icons/icon-192.png" "$APP/Contents/Resources/web/icons/"
cp "$ROOT/icons/icon-512.png" "$APP/Contents/Resources/web/icons/"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDisplayName</key>
    <string>Second Brain</string>
    <key>CFBundleName</key>
    <string>Second Brain</string>
    <key>CFBundleIdentifier</key>
    <string>com.sokol.secondbrain</string>
    <key>CFBundleExecutable</key>
    <string>SecondBrain</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleVersion</key>
    <string>1</string>
    <key>CFBundleShortVersionString</key>
    <string>1.0.0</string>
    <key>LSMinimumSystemVersion</key>
    <string>12.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSPrincipalClass</key>
    <string>NSApplication</string>
    <key>NSAppTransportSecurity</key>
    <dict>
        <key>NSAllowsLocalNetworking</key>
        <true/>
    </dict>
</dict>
</plist>
PLIST

echo "==> Code sign (ad-hoc)"
codesign --force --deep --sign - "$APP" 2>&1 | tail -2
codesign --verify --verbose "$APP" 2>&1 | tail -2

echo ""
du -sh "$APP"
echo "✓ Built at: $APP"
