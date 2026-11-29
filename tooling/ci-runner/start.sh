#!/usr/bin/env bash
# Entry point for the logon task (see install-task.ps1). Runs on Windows in
# Git Bash from %LOCALAPPDATA%\agent-ci\bin.
#   - keep-alive: WSL stops an idle distro, so hold one `sleep infinity` in
#     it, and start it again whenever WSL restarts
#   - supervisor: restarted if it ever exits (it refuses to start twice)
set -uo pipefail

readonly DISTRO="${AGENT_CI_DISTRO:-Ubuntu-24.04}"
readonly HOME_DIR="${AGENT_CI_HOME:-${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci}"
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HOME_DIR"

keep_alive() {
  while true; do
    MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root --exec sleep infinity >/dev/null 2>&1
    echo "$(date -Is) keep-alive: $DISTRO stopped; restarting" >>"$HOME_DIR/supervisor.log"
    sleep 10
  done
}

keep_alive &
echo $! >"$HOME_DIR/keepalive.pid"
trap 'kill "$(cat "$HOME_DIR/keepalive.pid")" 2>/dev/null; rm -f "$HOME_DIR/keepalive.pid"' EXIT

while true; do
  bash "$here/supervisor.sh"
  rc=$?
  # Exit 1 right away means another supervisor holds the lock: leave it be.
  [ "$rc" = 1 ] && [ -f "$HOME_DIR/supervisor.lock/pid" ] && exit 1
  sleep 30
done
