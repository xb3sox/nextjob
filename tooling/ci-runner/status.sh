#!/usr/bin/env bash
# Health check for the shared runner. Run on Windows (Git Bash):
#   bash "$LOCALAPPDATA/agent-ci/bin/status.sh"
# Exit 0 when everything is healthy, 1 otherwise.
set -uo pipefail

readonly DISTRO="${AGENT_CI_DISTRO:-Ubuntu-24.04}"
readonly HOME_DIR="${AGENT_CI_HOME:-${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci}"
readonly CONF="${AGENT_CI_CONF:-$HOME_DIR/repos.conf}"
image="$(cat "$HOME_DIR/image" 2>/dev/null || echo agent-ci-runner:2.338.2-1)"
ok=0

check() { # check <label> <command...>
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then echo "ok    $label"; else echo "FAIL  $label"; ok=1; fi
}
alive() { local p; p="$(cat "$1" 2>/dev/null)" && [ -n "$p" ] && kill -0 "$p"; }
wsl_root() { timeout 60 env MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root -- "$@"; }

check "supervisor running" alive "$HOME_DIR/supervisor.lock/pid"
check "keep-alive running" alive "$HOME_DIR/keepalive.pid"
check "WSL $DISTRO responds" wsl_root true
check "docker in WSL" wsl_root docker info
check "image $image" wsl_root docker image inspect "$image"
check "run-one.sh installed" wsl_root test -x /opt/agent-ci/run-one.sh
check "Windows drives not mounted" wsl_root sh -c '! grep -q " /mnt/c " /proc/mounts'
check "gh logged in" gh auth status
check "config $CONF" test -s "$CONF"

echo
echo "state: $(cat "$HOME_DIR/state" 2>/dev/null || echo unknown)"
echo "memory (MB): $(wsl_root sh -c "free -m | awk '/Mem:/ {print \$3\" used / \"\$2}'" 2>/dev/null || echo '?')"
echo
echo "runners per repo:"
grep -oE '^repo=[^ ]+' "$CONF" 2>/dev/null | cut -d= -f2 | while read -r repo; do
  n="$(gh api "repos/$repo/actions/runners" --jq '[.runners[] | "\(.name):\(.status)"] | join(" ")' 2>/dev/null)"
  echo "  $repo: ${n:-none}"
done
echo
echo "last log lines ($HOME_DIR/supervisor.log):"
tail -n 8 "$HOME_DIR/supervisor.log" 2>/dev/null | sed 's/^/  /'
exit "$ok"
