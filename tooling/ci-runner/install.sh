#!/usr/bin/env bash
# Installs or updates the shared runner from this checkout. Run on Windows
# (Git Bash): bash tooling/ci-runner/install.sh
#   - copies the Windows-side scripts to %LOCALAPPDATA%\agent-ci\bin
#   - seeds %LOCALAPPDATA%\agent-ci\repos.conf (kept if it already exists)
#   - installs run-one.sh at /opt/agent-ci in WSL (piped over stdin, since
#     the distro has no access to Windows files)
#   - builds the versioned runner image in WSL; the Dockerfile checks the
#     runner tarball's SHA-256 and the build fails on a mismatch
# Bump IMAGE_REV when the Dockerfile changes without a new runner version.
set -euo pipefail

readonly IMAGE_REV=1
readonly DISTRO="Ubuntu-24.04"
readonly HOME_DIR="${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci"
here="$(cd "$(dirname "$0")" && pwd)"

version="$(sed -n 's/^ARG RUNNER_VERSION=//p' "$here/Dockerfile")"
sha="$(sed -n 's/^ARG RUNNER_SHA256=//p' "$here/Dockerfile")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$sha" =~ ^[0-9a-f]{64}$ ]] ||
  { echo "Dockerfile must set RUNNER_VERSION and RUNNER_SHA256" >&2; exit 1; }
tag="agent-ci-runner:$version-$IMAGE_REV"

wsl_root() { MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root -- "$@"; }

echo "== Windows scripts -> $HOME_DIR"
mkdir -p "$HOME_DIR/bin"
cp "$here/supervisor.sh" "$here/start.sh" "$here/stop.sh" "$here/status.sh" "$here/pidlock.sh" "$HOME_DIR/bin/"
[ -f "$HOME_DIR/repos.conf" ] || cp "$here/repos.conf" "$HOME_DIR/repos.conf"

# Hard cutover from the single-repo runner (#536): its run-one.sh takes no
# lock, so it is disabled here and its supervisor can no longer start jobs.
# Rollback: rename it back (see the README).
echo "== disabling the #536 runner in $DISTRO, if present"
wsl_root sh -c 'if [ -e /opt/nextjob-ci/run-one.sh ]; then mv /opt/nextjob-ci/run-one.sh /opt/nextjob-ci/run-one.sh.disabled || exit 1; echo disabled; fi; [ ! -e /opt/nextjob-ci/run-one.sh ]' ||
  { echo "could not disable /opt/nextjob-ci/run-one.sh; stopping" >&2; exit 1; }

echo "== run-one.sh -> $DISTRO:/opt/agent-ci"
# The install id marks every Docker resource run-one.sh creates; kept across
# updates so leftovers from before an update are still recognised.
wsl_root sh -c 'mkdir -p /opt/agent-ci && { grep -Eqx "[0-9a-f]{32}" /opt/agent-ci/install-id 2>/dev/null || od -An -tx1 -N16 /dev/urandom | tr -d " \n" >/opt/agent-ci/install-id; }'
wsl_root sh -c 'mkdir -p /opt/agent-ci && cat > /opt/agent-ci/run-one.sh.new && chmod 755 /opt/agent-ci/run-one.sh.new && mv /opt/agent-ci/run-one.sh.new /opt/agent-ci/run-one.sh' \
  <"$here/run-one.sh"

echo "== building $tag (runner $version, sha256 $sha)"
wsl_root docker build --pull=false -t "$tag" \
  --build-arg RUNNER_VERSION="$version" --build-arg RUNNER_SHA256="$sha" - <"$here/Dockerfile"
# run-one.sh runs only this exact build, by ID.
wsl_root sh -c "docker image inspect -f '{{.Id}}' '$tag' >/opt/agent-ci/image-id"
echo "$tag" >"$HOME_DIR/image"

echo "== done. Image $tag. Restart the supervisor to pick up script changes."
