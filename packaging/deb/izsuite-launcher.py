#!/usr/bin/env python3
"""IZSuite desktop launcher: serves the bundled static app on
127.0.0.1:8099 (same origin as the existing PC service, so saved
projects in browser storage are kept), starts the Power bridge
helper on 8765 if free, and opens the app window."""
import os, shutil, socket, subprocess, sys, time
APP_DIR = os.environ.get("IZSUITE_APP_DIR", "/usr/share/izsuite/app")
BRIDGE = os.environ.get("IZSUITE_BRIDGE", "/usr/share/izsuite/muse_power_bridge.py")
PORT = 8099
def listening(port):
    s = socket.socket()
    try:
        s.settimeout(0.3); return s.connect_ex(("127.0.0.1", port)) == 0
    finally:
        s.close()
def spawn(args, **kw):
    return subprocess.Popen(args, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, start_new_session=True, **kw)
if not listening(PORT):
    spawn([sys.executable, "-m", "http.server", str(PORT),
           "--bind", "127.0.0.1", "--directory", APP_DIR])
    for _ in range(50):
        if listening(PORT): break
        time.sleep(0.1)
if os.path.exists(BRIDGE) and not listening(8765):
    spawn([sys.executable, BRIDGE])
url = f"http://127.0.0.1:{PORT}/"
for browser in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "brave-browser"):
    exe = shutil.which(browser)
    if exe:
        spawn([exe, f"--app={url}", "--window-size=1500,950"])
        break
else:
    spawn(["xdg-open", url])
