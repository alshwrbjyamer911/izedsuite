#!/bin/sh
# Build IZSuite-<version>-x86_64.AppImage from ZedSuite/out
# (run npm run build first). Needs appimagetool on PATH or
# APPIMAGETOOL=/path/to/appimagetool (extracted AppImage works:
# ./appimagetool-x86_64.AppImage --appimage-extract).
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(python3 -c "import json;print(json.load(open('$ROOT/ZedSuite/package.json'))['version'])")"
TOOL="${APPIMAGETOOL:-appimagetool}"
APPDIR="$(mktemp -d)/IZSuite.AppDir"
mkdir -p "$APPDIR/usr/share/izsuite/app" \
  "$APPDIR/usr/share/icons/hicolor/128x128/apps"
cp -r "$ROOT/ZedSuite/out/." "$APPDIR/usr/share/izsuite/app/"
cp "$ROOT/tools/muse_power_bridge.py" "$APPDIR/usr/share/izsuite/"
cp "$ROOT/packaging/deb/izsuite-launcher.py" "$APPDIR/usr/share/izsuite/izsuite-launcher.py"
cp "$ROOT/ZedSuite/src-tauri/icons/128x128.png" \
  "$APPDIR/usr/share/icons/hicolor/128x128/apps/izsuite.png"
cp "$ROOT/ZedSuite/src-tauri/icons/128x128.png" "$APPDIR/izsuite.png"
cat > "$APPDIR/izsuite.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=IZSuite
Comment=ECU map editor
Exec=AppRun
Icon=izsuite
Terminal=false
Categories=Development;Engineering;
StartupWMClass=izsuite
X-AppImage-Version=$VERSION
EOF
cat > "$APPDIR/AppRun" <<'EOF'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
export IZSUITE_APP_DIR="$HERE/usr/share/izsuite/app"
export IZSUITE_BRIDGE="$HERE/usr/share/izsuite/muse_power_bridge.py"
exec python3 "$HERE/usr/share/izsuite/izsuite-launcher.py" "$@"
EOF
chmod 755 "$APPDIR/AppRun"
chmod -R a+rX "$APPDIR"
mkdir -p "$ROOT/dist"
ARCH=x86_64 "$TOOL" "$APPDIR" "$ROOT/dist/IZSuite-${VERSION}-x86_64.AppImage"
chmod 755 "$ROOT/dist/IZSuite-${VERSION}-x86_64.AppImage"
rm -rf "$(dirname "$APPDIR")"
ls -lh "$ROOT/dist/IZSuite-${VERSION}-x86_64.AppImage"
