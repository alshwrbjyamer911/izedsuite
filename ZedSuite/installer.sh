#!/usr/bin/env bash
# IZSuite installer / runner for Ubuntu 22.04 (and other Debian/Ubuntu releases)
#
# What it does:
#   1. Checks what is already installed: curl, Python 3, Node.js, npm
#   2. Installs ONLY what is missing (or too old) using apt / NodeSource
#   3. Installs the app dependencies (npm ci) if node_modules is missing
#   4. Builds the app (npm run build) if the static output is missing
#   5. Runs IZSuite and opens it in your browser
#
# Usage:
#   ./installer.sh              check + install missing + build + run
#   ./installer.sh --check      only check, install/run nothing
#   ./installer.sh --no-run     check + install + build, do not start server
#   ./installer.sh --rebuild    force a fresh build, then run
#   ./installer.sh --port 8099  use a different port (default: 8099)
#   ./installer.sh --no-open    run, but do not open the browser
#   ./installer.sh --help       show this help
#
# Stop the program any time with Ctrl+C.

set -u

PORT="${PORT:-8099}"
CHECK_ONLY=0
NO_RUN=0
REBUILD=0
NO_OPEN=0
NODE_MAJOR_WANTED=20   # Next.js 15 needs Node >= 18.18; 20 LTS is the safe target

while [ $# -gt 0 ]; do
  case "$1" in
    --check)   CHECK_ONLY=1 ;;
    --no-run)  NO_RUN=1 ;;
    --rebuild) REBUILD=1 ;;
    --no-open) NO_OPEN=1 ;;
    --port)    shift; PORT="${1:?--port needs a number}" ;;
    --port=*)  PORT="${1#--port=}" ;;
    -h|--help)
      sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "Unknown option: $1  (try --help)"; exit 2 ;;
  esac
  shift
done

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    [OK]      %s\n' "$*"; }
miss() { printf '    [MISSING] %s\n' "$*"; }
die()  { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- app folder
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$SCRIPT_DIR/package.json" ]; then
  APP_DIR="$SCRIPT_DIR"                 # installer.sh sits inside the app
elif [ -f "$SCRIPT_DIR/ZedSuite/package.json" ]; then
  APP_DIR="$SCRIPT_DIR/ZedSuite"        # installer.sh sits in IZSuite/ root
else
  die "Cannot find package.json next to installer.sh or in ./ZedSuite/ . Put installer.sh inside the IZSuite folder."
fi
cd "$APP_DIR" || die "Cannot enter $APP_DIR"
say "IZSuite folder: $APP_DIR"

# ------------------------------------------------------------------- checks
have() { command -v "$1" >/dev/null 2>&1; }

node_major() {
  have node || { echo 0; return; }
  node -v 2>/dev/null | sed 's/^v//' | cut -d. -f1
}

NEED_APT=()        # plain apt packages to install
NEED_NODE=0        # Node.js missing or too old -> NodeSource install

say "Checking what is installed"

if have curl; then ok "curl $(curl --version | head -1 | awk '{print $2}')"
else miss "curl"; NEED_APT+=(curl ca-certificates); fi

if have python3; then ok "$(python3 --version 2>&1)"
else miss "python3 (needed to serve the app + map converter)"; NEED_APT+=(python3); fi

NM="$(node_major)"
if have node && [ "${NM:-0}" -ge 18 ] 2>/dev/null; then
  ok "Node.js $(node -v)"
else
  if have node; then miss "Node.js $(node -v) is too old (need >= 18.18, will install $NODE_MAJOR_WANTED LTS)"
  else miss "Node.js (need >= 18.18, will install $NODE_MAJOR_WANTED LTS)"; fi
  NEED_NODE=1
fi

if have npm && [ "$NEED_NODE" -eq 0 ]; then ok "npm $(npm -v)"
elif [ "$NEED_NODE" -eq 1 ]; then miss "npm (comes with the Node.js install)"
else miss "npm"; NEED_NODE=1; fi

if [ -d node_modules ]; then ok "App dependencies (node_modules present)"
else miss "App dependencies (node_modules) - will run npm ci"; fi

if [ -f out/index.html ] && [ "$REBUILD" -eq 0 ]; then ok "Built app (out/index.html present)"
else miss "Built app - will run npm run build"; fi

if [ "$CHECK_ONLY" -eq 1 ]; then
  say "Check only - nothing was installed or started."
  exit 0
fi

# ------------------------------------------------------------------ install
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  have sudo || die "sudo is not installed and you are not root. Install sudo or run as root."
  SUDO="sudo"
fi

apt_install() {
  # $* = packages
  say "Installing with apt: $*"
  $SUDO apt-get update -y || die "apt-get update failed. Check your internet connection."
  DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y "$@" \
    || die "apt-get install failed for: $*"
}

if [ "${#NEED_APT[@]}" -gt 0 ] || [ "$NEED_NODE" -eq 1 ]; then
  have apt-get || die "apt-get not found. This installer is for Ubuntu/Debian. Install Node.js $NODE_MAJOR_WANTED LTS + Python 3 manually, then run again."
fi

if [ "${#NEED_APT[@]}" -gt 0 ]; then
  # de-duplicate
  mapfile -t NEED_APT < <(printf '%s\n' "${NEED_APT[@]}" | sort -u)
  apt_install "${NEED_APT[@]}"
fi

if [ "$NEED_NODE" -eq 1 ]; then
  say "Installing Node.js $NODE_MAJOR_WANTED LTS from NodeSource"
  have curl || apt_install curl ca-certificates gnupg
  # Official NodeSource setup for Ubuntu/Debian (adds their apt repository)
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR_WANTED}.x" | $SUDO -E bash - \
    || die "NodeSource setup failed. Check your internet connection."
  apt_install nodejs
fi

# Re-check after installing - never continue on a broken setup
have node   || die "Node.js still not found after install."
have npm    || die "npm still not found after install."
have python3 || die "python3 still not found after install."
[ "$(node_major)" -ge 18 ] || die "Node.js $(node -v) is still too old (need >= 18.18)."
ok "Node.js $(node -v) / npm $(npm -v) / $(python3 --version 2>&1)"

# ------------------------------------------------------------- dependencies
if [ ! -d node_modules ]; then
  say "Installing app dependencies (npm ci) - first time only, can take a few minutes"
  if [ -f package-lock.json ]; then
    npm ci --ignore-scripts || { say "npm ci failed, falling back to npm install"; npm install --ignore-scripts || die "npm install failed."; }
  else
    npm install --ignore-scripts || die "npm install failed."
  fi
else
  ok "Dependencies already installed - skipping npm ci"
fi

# -------------------------------------------------------------------- build
if [ ! -f out/index.html ] || [ "$REBUILD" -eq 1 ]; then
  say "Building IZSuite (npm run build)"
  npm run build || die "Build failed. Read the error above, fix it, then run ./installer.sh again."
  [ -f out/index.html ] || die "Build finished but out/index.html is missing."
else
  ok "Already built - skipping build (use --rebuild to force)"
fi

if [ "$NO_RUN" -eq 1 ]; then
  say "Done. Start it any time with:  ./installer.sh"
  exit 0
fi

# ---------------------------------------------------------------------- run
URL="http://localhost:${PORT}/"
say "Starting IZSuite at $URL   (Ctrl+C to stop)"

if [ "$NO_OPEN" -eq 0 ] && have xdg-open; then
  ( sleep 2; xdg-open "$URL" >/dev/null 2>&1 || true ) &
fi

# Static export in out/ - no Node server needed at runtime.
exec python3 -m http.server "$PORT" --directory out
