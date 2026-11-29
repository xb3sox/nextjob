#!/usr/bin/env bash
# Entry point for the logon task (see install-task.ps1). Runs on Windows in
# Git Bash from %LOCALAPPDATA%\agent-ci\bin.
#   - keep-alive: WSL stops an idle distro, so hold one `sleep infinity` in
#     it, and start it again whenever WSL restarts
#   - supervisor: restarted if it ever exits (it refuses to start twice)
set -uo pipefail

readonly DISTRO="Ubuntu-24.04"
readonly HOME_DIR="${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci"
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HOME_DIR"

keep_alive() {
  while true; do
    MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root --exec sleep infinity >/dev/null 2>&1
    echo "$(date -Is) keep-alive: $DISTRO stopped; restarting" >>"$HOME_DIR/supervisor.log"
    sleep 10
  done
}

alive() { local p; p="$(cat "$1" 2>/dev/null)" && [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }

# Another launcher already running: leave it be.
alive "$HOME_DIR/supervisor.pid" && { echo "supervisor already running" >&2; exit 1; }

keep_alive &
ka=$!
echo "$ka" >"$HOME_DIR/keepalive.pid"
# Clean up only our own keep-alive.
trap 'kill "$ka" 2>/dev/null; [ "$(cat "$HOME_DIR/keepalive.pid" 2>/dev/null)" = "$ka" ] && rm -f "$HOME_DIR/keepalive.pid"' EXIT

while true; do
  bash "$here/supervisor.sh"
  # Another supervisor holds the lock: stop this launcher.
  alive "$HOME_DIR/supervisor.pid" && exit 1
  sleep 30
done
