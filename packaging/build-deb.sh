#!/bin/sh
# Build izsuite_<version>_all.deb from ZedSuite/out (run npm run build first)
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(python3 -c "import json;print(json.load(open('$ROOT/ZedSuite/package.json'))['version'])")"
STAGE="$(mktemp -d)"
chmod 755 "$STAGE"; mkdir -p "$STAGE/DEBIAN" "$STAGE/usr/bin" "$STAGE/usr/share/izsuite/app" \
  "$STAGE/usr/share/applications" "$STAGE/usr/share/icons/hicolor/128x128/apps" \
  "$STAGE/usr/share/doc/izsuite"
cp -r "$ROOT/ZedSuite/out/." "$STAGE/usr/share/izsuite/app/"
cp "$ROOT/tools/muse_power_bridge.py" "$STAGE/usr/share/izsuite/"
cp "$ROOT/packaging/deb/izsuite-launcher.py" "$STAGE/usr/bin/izsuite"
chmod 755 "$STAGE/usr/bin/izsuite"
cp "$ROOT/ZedSuite/src-tauri/icons/128x128.png" "$STAGE/usr/share/icons/hicolor/128x128/apps/izsuite.png"
cp "$ROOT/ZedSuite/LICENSE" "$STAGE/usr/share/doc/izsuite/copyright"
cat > "$STAGE/usr/share/applications/izsuite.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=IZSuite
Comment=ECU map editor
Exec=izsuite
Icon=izsuite
Terminal=false
Categories=Development;Engineering;
StartupWMClass=izsuite
EOF
cat > "$STAGE/DEBIAN/control" <<EOF
Package: izsuite
Version: $VERSION
Section: devel
Priority: optional
Architecture: all
Depends: python3, xdg-utils
Recommends: google-chrome-stable | chromium | chromium-browser
Maintainer: Amer Farag
Description: IZSuite ECU map editor (desktop)
 Local ECU map editor: defined maps (OLS/A2L/DAMOS/DCM/KB/KP),
 text/2D/3D views, whole-file 2D, Power KP. Serves the bundled
 app on 127.0.0.1:8099 and opens it as a desktop window.
 Checksum/RSA/CVN are not corrected; do not flash edited files
 without checksum correction by editor OR flasher.
EOF
chmod 755 "$STAGE/DEBIAN"
mkdir -p "$ROOT/dist"
dpkg-deb --build --root-owner-group "$STAGE" "$ROOT/dist/izsuite_${VERSION}_all.deb"
rm -rf "$STAGE"
ls -lh "$ROOT/dist/izsuite_${VERSION}_all.deb"
