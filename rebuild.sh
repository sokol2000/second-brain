#!/bin/bash
# Second Brain — rebuild & install completo (Swift WKWebView wrapper)
# Compila il wrapper Swift, costruisce il bundle .app, installa in /Applications,
# crea il DMG di distribuzione e aggiorna docs/.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
APP_NAME="Second Brain"
APP_DEST="/Applications/$APP_NAME.app"
APP_SRC="$ROOT/app-swift/$APP_NAME.app"

echo "==> Quit running instances"
osascript -e "tell application \"$APP_NAME\" to quit" 2>/dev/null || true
pkill -f "Second Brain Menu.app/Contents/MacOS/SecondBrainMenu" 2>/dev/null || true
sleep 1

echo "==> Build .app bundle"
"$ROOT/app-swift/build-app.sh"

echo "==> Install to /Applications"
rm -rf "$APP_DEST"
cp -R "$APP_SRC" /Applications/
xattr -dr com.apple.quarantine "$APP_DEST" 2>/dev/null || true

echo "==> Create distribution DMG"
DMG="$ROOT/app-swift/$APP_NAME.dmg"
rm -f "$DMG"
STAGING=/tmp/sb-dmg-staging
rm -rf "$STAGING"
mkdir -p "$STAGING"
cp -R "$APP_SRC" "$STAGING/"
ln -s /Applications "$STAGING/Applications"
hdiutil create -volname "$APP_NAME" -srcfolder "$STAGING" -ov -format UDZO "$DMG" 2>&1 | tail -2
rm -rf "$STAGING"

echo "==> Copy DMG to docs/ for distribution"
mkdir -p "$ROOT/docs"
cp "$DMG" "$ROOT/docs/Second-Brain.dmg"

echo ""
echo "✓ Build completata."
du -sh "$APP_DEST"
du -sh "$DMG"
echo "Apri da Spotlight: $APP_NAME"
