#!/usr/bin/env bash
# Runs inside the WSL distro (as root), installed at /opt/agent-ci/run-one.sh.
# Starts one throwaway runner (plus an optional throwaway sidecar sharing its
# network namespace) on a network made for this job, waits for its single
# job, then removes everything. Settings come from the environment, set by
# supervisor.sh on Windows:
#   JIT              single-use runner config (required)
#   ACI_IMAGE        runner image tag
#   ACI_MEM          runner memory cap, e.g. 4g (no swap)
#   ACI_SIDECAR      none | postgres
#   ACI_PG_IMAGE     postgres image pinned by digest   (sidecar=postgres)
#   ACI_PG_USER, ACI_PG_DB                             (sidecar=postgres)
#   ACI_JOB_TIMEOUT  seconds before the job is killed
set -euo pipefail

image="${ACI_IMAGE:-}"
mem="${ACI_MEM:-4g}"
sidecar="${ACI_SIDECAR:-none}"
job_timeout="${ACI_JOB_TIMEOUT:-7200}"
idle_timeout=300 # give up if no job is assigned within 5 minutes

# Exit codes, for supervisor.sh: 0 job done (or never assigned), 1 job
# failed or timed out, 75 nothing was started (any failure before the runner
# container is up, including set -e ones). The runner's own exit code is
# logged, not passed through.
runner_up=0
fail() { echo "refusing: $*" >&2; exit 75; }
# Everything this installation creates carries its install id (written by
# install.sh), so cleanup never touches anything else.
iid="$(cat /opt/agent-ci/install-id 2>/dev/null || true)"
[[ "$iid" =~ ^[0-9a-f]{32}$ ]] || fail "no install id in /opt/agent-ci/install-id; run install.sh"
mine="agent-ci.install=$iid"

# Removes this installation's containers and networks, by ID (leftovers
# of a killed supervisor, a WSL restart or stop.sh --now).
remove_leftovers() {
  local leftover nets
  leftover="$(docker ps -aq --filter label="$mine")" || fail "cannot list containers"
  if [ -n "$leftover" ]; then
    # shellcheck disable=SC2086 # one id per word
    docker rm -fv $leftover >/dev/null || fail "cannot remove containers left from an earlier job"
  fi
  nets="$(docker network ls -q --filter label="$mine")" || fail "cannot list networks"
  if [ -n "$nets" ]; then
    # shellcheck disable=SC2086
    docker network rm $nets >/dev/null || fail "cannot remove networks left from an earlier job"
  fi
}

# stop.sh --now: only clean up, once no job holds the lock.
if [ "${1:-}" = --cleanup ]; then
  exec 9>/run/agent-ci.lock
  flock -w 60 9 || fail "a job is still running"
  remove_leftovers
  echo "cleaned up"
  exit 0
fi

[ -n "${JIT:-}" ] || fail "JIT config missing"
# Only the image install.sh builds; it also runs as the runner user below.
[[ "$image" =~ ^agent-ci-runner:[0-9]+\.[0-9]+\.[0-9]+-[0-9]+$ ]] || fail "bad image '$image'"
[[ "$mem" =~ ^([2-9]|1[0-2])g$ ]] || fail "bad memory cap '$mem'"
[[ "$job_timeout" =~ ^[0-9]{2,5}$ ]] || fail "bad job timeout"
case "$sidecar" in
  none) ;;
  postgres)
    [[ "${ACI_PG_IMAGE:-}" =~ ^(docker\.io/(library/)?)?postgres:[A-Za-z0-9._-]+@sha256:[0-9a-f]{64}$ ]] ||
      fail "postgres image must be the official postgres image, pinned by digest"
    [[ "${ACI_PG_USER:-}" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || fail "bad postgres user"
    [[ "${ACI_PG_DB:-}" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || fail "bad postgres db"
    ;;
  *) fail "unknown sidecar '$sidecar'" ;;
esac

# This distro must not see Windows files or start Windows programs.
section_disabled() { sed -n "/^\[$1\]/,/^\[/p" /etc/wsl.conf | grep -Eq '^[[:space:]]*enabled[[:space:]]*=[[:space:]]*false'; }
section_disabled automount || fail "automount is not disabled in /etc/wsl.conf"
section_disabled interop || fail "interop is not disabled in /etc/wsl.conf"
if awk '$3 == "drvfs" || ($3 == "9p" && $2 != "/usr/lib/wsl/drivers")' /proc/mounts | grep -q .; then
  fail "a Windows drive is mounted"
fi

# The #536 runner takes no lock; install.sh disables it, and nothing starts
# while it is still installed.
[ ! -e /opt/nextjob-ci/run-one.sh ] || fail "the #536 runner (/opt/nextjob-ci/run-one.sh) is still installed; run install.sh"

# One job at a time on this host, held for the whole job.
exec 9>/run/agent-ci.lock
flock -n 9 || fail "another job is running"


# This Docker is for CI only: refuse while any container that is not ours
# runs, before deleting anything. (A #536 supervisor cannot start jobs once
# install.sh has disabled it.)
others="$(docker ps --filter status=running --format '{{.ID}} {{.Label "agent-ci.install"}}')" || fail "cannot list containers"
others="$(awk -v i="$iid" '$2 != i { print $1 }' <<<"$others")"
[ -z "$others" ] || fail "containers not started by agent-ci are running in this distro: $others"

remove_leftovers

id="$(date +%s)-$RANDOM"
# Cleanup acts only on what this run created, by the IDs Docker returned.
side_id="" run_id="" net_id="" assigned=""
cleanup() {
  local rc=$?
  # Every step runs whatever the others do; the exit status is decided here.
  set +e
  if [ -n "$run_id" ]; then docker rm -fv "$run_id" >/dev/null 2>&1; fi
  if [ -n "$side_id" ]; then docker rm -fv "$side_id" >/dev/null 2>&1; fi
  if [ -n "$net_id" ]; then docker network rm "$net_id" >/dev/null 2>&1; fi
  if [ -n "$assigned" ]; then rm -f "$assigned"; fi
  # Return the job's page cache to Windows (autoMemoryReclaim), whose commit
  # limit, not the VM size, is what runs out on this PC.
  sync
  echo 1 >/proc/sys/vm/drop_caches 2>/dev/null
  if [ "$runner_up" = 0 ] && [ "$rc" != 0 ]; then rc=75; fi
  exit "$rc"
}
trap cleanup EXIT

# Containers may reach the internet but not the owner's machine or local
# network. WSL runs in mirrored networking mode, so the Windows host and LAN
# addresses are local to this VM (INPUT); other private ranges are forwarded
# (DOCKER-USER). Idempotent; re-applied every job, so a WSL restart that
# drops them is repaired before the next job.
iptables -C INPUT -s 172.16.0.0/12 -m conntrack --ctstate NEW -j DROP 2>/dev/null ||
  iptables -I INPUT -s 172.16.0.0/12 -m conntrack --ctstate NEW -j DROP
for dst in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16 100.64.0.0/10; do
  iptables -C DOCKER-USER -s 172.16.0.0/12 -d "$dst" -j DROP 2>/dev/null ||
    iptables -I DOCKER-USER -s 172.16.0.0/12 -d "$dst" -j DROP
done
iptables -D DOCKER-USER -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN 2>/dev/null || true
iptables -I DOCKER-USER -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN

# Each job gets its own network. Its subnet is set explicitly inside
# 172.30.0.0/16 (within the 172.16.0.0/12 the rules above match) and checked
# before anything starts.
for _ in 1 2 3 4 5; do
  subnet="172.30.$((RANDOM % 250 + 1)).0/24"
  net_id="$(docker network create --label "$mine" --label agent-ci.job="$id" --subnet "$subnet" "aci-net-$id" 2>/dev/null)" && break
  net_id=""
done
[ -n "$net_id" ] || fail "could not create the job network"
actual="$(docker network inspect "$net_id" --format '{{(index .IPAM.Config 0).Subnet}}' 2>/dev/null || true)"
[[ "$actual" =~ ^172\.30\.[0-9]{1,3}\.0/24$ ]] || fail "job network subnet '$actual' is outside 172.30.0.0/16"

runner_net="$net_id"
if [ "$sidecar" = postgres ]; then
  # Disposable test database on tmpfs, listening on loopback only: just the
  # runner sharing its namespace can reach it. PGDATA is set inside the
  # tmpfs for every image version, so the database never lands on disk even
  # where the image declares a volume elsewhere; rm -v drops that volume.
  side_id="$(docker run -d --name "aci-side-$id" --label "$mine" --label agent-ci.job="$id" --network "$net_id" \
    --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
    --cap-add SETUID --cap-add SETGID --security-opt no-new-privileges \
    --memory 768m --memory-swap 768m --pids-limit 512 \
    --log-driver json-file --log-opt max-size=5m --log-opt max-file=1 \
    --tmpfs /var/lib/postgresql:rw -e PGDATA=/var/lib/postgresql/aci \
    -e POSTGRES_USER="$ACI_PG_USER" -e POSTGRES_DB="$ACI_PG_DB" -e POSTGRES_HOST_AUTH_METHOD=trust \
    "$ACI_PG_IMAGE" -c listen_addresses=127.0.0.1)" || fail "could not start the test database"

  # Probe the loopback TCP listener (not the Unix socket, which the temporary
  # init server also answers on), and give up rather than start the job early.
  ready=0
  for _ in $(seq 1 60); do
    if docker exec "$side_id" pg_isready -h 127.0.0.1 -p 5432 -U "$ACI_PG_USER" -d "$ACI_PG_DB" >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 1
  done
  [ "$ready" = 1 ] || fail "test database not ready on 127.0.0.1:5432"
  runner_net="container:$side_id"
fi

# Only the image install.sh built here (its ID is recorded at build time), run
# by ID and never pulled, so a missing image fails instead of fetching one.
image_id="$(docker image inspect -f '{{.Id}}' "$image" 2>/dev/null)" || fail "runner image $image is not built here; run install.sh"
[ "$image_id" = "$(cat /opt/agent-ci/image-id 2>/dev/null)" ] || fail "runner image $image is not the one install.sh built; run install.sh"

# The runner: unprivileged, no capabilities, no Docker socket, no host mounts.
# Memory without swap, so a runaway job is OOM-killed instead of thrashing
# the VM into a hang.
run_id="$(docker run -d --name "aci-run-$id" --label "$mine" --label agent-ci.job="$id" \
  --network "$runner_net" --user 1001:1001 \
  --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 4096 --memory "$mem" --memory-swap "$mem" --cpus 6 \
  --log-driver json-file --log-opt max-size=5m --log-opt max-file=1 \
  -e JIT \
  --pull=never "$image_id")" || fail "could not start the runner"
runner_up=1
# The runner's own output is small (job steps go to GitHub); cap it anyway.
# The stream is read once, from the start, and marks when a job is assigned.
assigned="$(mktemp /run/agent-ci.assigned.XXXXXX)"
rm -f "$assigned"
docker logs -f "$run_id" 2>&1 | head -c 1048576 |
  awk -v f="$assigned" '{ print; fflush() } !s && index($0, "Running job:") { s = 1; printf "" > f; close(f) }' &

running() { [ "$(docker inspect -f '{{.State.Running}}' "$run_id" 2>/dev/null)" = true ]; }

# The job this runner was minted for may have been cancelled or taken by
# another runner; a JIT runner would then wait forever.
started=0
for _ in $(seq 1 "$idle_timeout"); do
  if [ -e "$assigned" ]; then started=1; break; fi
  running || break
  sleep 1
done
if [ "$started" = 0 ] && running; then
  echo "no job assigned within ${idle_timeout}s; removing runner" >&2
  exit 0
fi

rc="$(timeout "$job_timeout" docker wait "$run_id" || echo timeout)"
[ "$rc" = timeout ] && { echo "job exceeded ${job_timeout}s; killed" >&2; exit 1; }
echo "runner exited with $rc"
[ "$rc" = 0 ] || exit 1
exit 0
