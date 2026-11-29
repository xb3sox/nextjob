#!/usr/bin/env bash
# Entry point for the logon task (see install-task.ps1). Runs on Windows in
# Git Bash from %LOCALAPPDATA%\agent-ci\bin.
#   - keep-alive: WSL stops an idle distro, so hold one `sleep infinity` in
#     it, and start it again whenever WSL restarts
#   - supervisor: restarted if it ever exits (it refuses to start twice)
set -uo pipefail

readonly DISTRO="Ubuntu-24.04"
readonly HOME_DIR="${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci"
readonly LAUNCHER="$HOME_DIR/launcher.pid"
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HOME_DIR"
# shellcheck source=pidlock.sh
. "$here/pidlock.sh"

# A stop request left from before this start is cleared before the lock is
# taken; stop.sh writes its flag again for as long as it waits, so a stop
# issued while this starts is not lost.
rm -f "$HOME_DIR/stop"
# One launcher only, decided before anything is started.
take_pidlock "$LAUNCHER" || { echo "launcher already running (pid $(cat "$LAUNCHER" 2>/dev/null))" >&2; exit 1; }

keep_alive() {
  local w=""
  trap '[ -n "$w" ] && kill "$w" 2>/dev/null; exit 0' TERM INT
  while true; do
    MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root --exec sleep infinity >/dev/null 2>&1 &
    w=$!
    wait "$w"
    echo "$(date -Is) keep-alive: $DISTRO stopped; restarting" >>"$HOME_DIR/supervisor.log"
    sleep 10
  done
}

keep_alive &
ka=$!
echo "$ka" >"$HOME_DIR/keepalive.pid"
# On exit, stop both children and wait for them: the supervisor (which then
# releases its own lock) and the keep-alive (and its wsl.exe).
sup=""
stop_children() {
  [ -n "$sup" ] && kill "$sup" 2>/dev/null && wait "$sup" 2>/dev/null
  kill "$ka" 2>/dev/null; wait "$ka" 2>/dev/null
  rm -f "$HOME_DIR/keepalive.pid"
  release_pidlock "$LAUNCHER"
}
trap stop_children EXIT
trap 'exit 0' TERM INT

# stop.sh is the way to stop this; killing bash.exe skips the cleanup.
while [ ! -e "$HOME_DIR/stop" ]; do
  bash "$here/supervisor.sh" &
  sup=$!
  wait "$sup"
  sup=""
  [ -e "$HOME_DIR/stop" ] || sleep 30
done
exit 0
