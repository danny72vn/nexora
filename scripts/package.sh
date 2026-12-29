#!/bin/zsh
# Build NEXORA.app (arm64), sign it, and wrap it in a DMG.
set -e
cd "$(dirname "$0")/.."
npm run build >/dev/null
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dir
# Sign with the local "NEXORA Local Signing" certificate when it exists: a stable identity means macOS
# remembers Keychain "Always Allow" and the mic permission across rebuilds. Falls back to ad-hoc.
SIGN_ID=$(security find-identity -p codesigning 2>/dev/null | awk '/"NEXORA Local Signing"/ {print $2; exit}')
if [[ -n "$SIGN_ID" ]]; then codesign --force --deep -s "$SIGN_ID" release/mac-arm64/NEXORA.app && echo "signed with NEXORA Local Signing"
else codesign --force --deep -s - release/mac-arm64/NEXORA.app; fi
TMP=$(mktemp -d); cp -R release/mac-arm64/NEXORA.app "$TMP/"; ln -s /Applications "$TMP/Applications"
rm -f release/NEXORA-*.dmg(N); hdiutil create -volname NEXORA -srcfolder "$TMP" -ov -format UDZO "release/NEXORA-$(node -p "require('./package.json').version")-arm64.dmg" >/dev/null
rm -rf "$TMP"; echo "OK → release/"
