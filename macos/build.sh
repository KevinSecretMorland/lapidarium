#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
APP="Lapidarium.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp macos/Info.plist "$APP/Contents/Info.plist"
cp ./*.html ./*.css "$APP/Contents/Resources/web/"
cp -R src "$APP/Contents/Resources/web/"
cp -R vendor "$APP/Contents/Resources/web/"
xcrun swiftc macos/Lapidarium.swift -o "$APP/Contents/MacOS/Lapidarium" -framework Cocoa -framework WebKit -framework Network -module-cache-path /private/tmp/lapidarium-swift-cache -target arm64-apple-macosx13.0
STAGING=$(mktemp -d /private/tmp/lapidarium-build.XXXXXX)
ditto --norsrc "$APP" "$STAGING/$APP"
xattr -cr "$STAGING/$APP"
codesign --force --sign - "$STAGING/$APP"
codesign --verify --deep --strict "$STAGING/$APP"
ditto --norsrc "$STAGING/$APP" "$APP"
ditto -c -k --keepParent --norsrc "$STAGING/$APP" Lapidarium-Mac.zip
