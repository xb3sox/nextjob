#!/usr/bin/env bash
# Stops the shared runner cleanly (Windows, Git Bash). Run from
# %LOCALAPPDATA%\agent-ci\bin or the checkout:
#   bash stop.sh        let a running job finish, then stop
#   bash stop.sh --now  also end a running job (terminates the CI distro)
# The supervisor stops between jobs, then start.sh stops its keep-alive and
# exits. Waits until neither is running; exit 1 if they did not stop.
set -uo pipefail

readonly DISTRO="Ubuntu-24.04"
readonly HOME_DIR="${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci"
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=pidlock.sh
. "$here/pidlock.sh"

touch "$HOME_DIR/stop"
if [ "${1:-}" = --now ]; then
  echo "ending any running job: terminating $DISTRO"
  MSYS_NO_PATHCONV=1 timeout 60 wsl.exe --terminate "$DISTRO" >/dev/null 2>&1 || echo "terminating $DISTRO failed" >&2
fi

limit=$((7200 + 900)) # longest job plus margin
for ((t = 0; t < limit; t += 5)); do
  if ! lock_alive "$HOME_DIR/supervisor.pid" && ! lock_alive "$HOME_DIR/launcher.pid"; then
    echo "stopped"
    exit 0
  fi
  [ $((t % 60)) = 0 ] && echo "waiting for the supervisor and launcher to stop ($(cat "$HOME_DIR/state" 2>/dev/null))"
  sleep 5
done
echo "still running after ${limit}s" >&2
exit 1
