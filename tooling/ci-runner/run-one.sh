#!/usr/bin/env bash
# Runs inside the WSL distro (as root). Starts one throwaway Postgres and one
# throwaway runner that share a network namespace, waits for the runner to
# finish its single job, then removes both. The JIT config comes in $JIT.
set -euo pipefail

: "${JIT:?JIT config missing}"
id="$(date +%s)-$RANDOM"
pg="nj-pg-$id"
run="nj-run-$id"
net="nj-net-$id"
cleanup() {
  docker rm -f "$run" "$pg" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Containers may reach the internet but not the owner's machine or local
# network. WSL runs in mirrored networking mode, so the Windows host and LAN
# addresses are local to this VM (INPUT); other private ranges are forwarded
# (DOCKER-USER). Idempotent.
iptables -C INPUT -s 172.16.0.0/12 -m conntrack --ctstate NEW -j DROP 2>/dev/null ||
  iptables -I INPUT -s 172.16.0.0/12 -m conntrack --ctstate NEW -j DROP
for dst in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16 100.64.0.0/10; do
  iptables -C DOCKER-USER -s 172.16.0.0/12 -d "$dst" -j DROP 2>/dev/null ||
    iptables -I DOCKER-USER -s 172.16.0.0/12 -d "$dst" -j DROP
done
iptables -D DOCKER-USER -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN 2>/dev/null || true
iptables -I DOCKER-USER -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN

# Each runner/database pair gets its own network, so concurrent jobs cannot
# reach each other's database. Its subnet is set explicitly inside
# 172.16.0.0/12 so the firewall rules above always match it.
for _ in 1 2 3 4 5; do
  subnet="172.30.$((RANDOM % 250 + 1)).0/24"
  docker network create --subnet "$subnet" "$net" >/dev/null 2>&1 && break
done
actual="$(docker network inspect "$net" --format '{{(index .IPAM.Config 0).Subnet}}')"
case "$actual" in
  172.30.*.0/24) ;;
  *) echo "refusing: job network subnet '$actual' is outside 172.30.0.0/16" >&2; exit 1 ;;
esac

# Disposable test database (same settings as the old `services:` block),
# listening on loopback only: just the runner sharing its namespace can reach it.
docker run -d --name "$pg" --network "$net" \
  --tmpfs /var/lib/postgresql:rw \
  -e POSTGRES_USER=nextjob -e POSTGRES_DB=nextjob_test -e POSTGRES_HOST_AUTH_METHOD=trust \
  postgres:18-alpine@sha256:0115267ab5a509022df9319c77be365cef335adb71556c75f60f5360ee247e71 \
  -c listen_addresses=127.0.0.1 >/dev/null

# Probe the loopback TCP listener (not the Unix socket, which the temporary
# init server also answers on), and give up rather than start the job early.
ready=0
for _ in $(seq 1 60); do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -p 5432 -U nextjob -d nextjob_test >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[ "$ready" = 1 ] || { echo "refusing: test database not ready on 127.0.0.1:5432" >&2; exit 1; }

# The runner: unprivileged, no capabilities, no Docker socket, no host mounts.
docker run --name "$run" \
  --network "container:$pg" \
  --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 4096 --memory 5g --memory-swap 6g --cpus 6 \
  -e JIT \
  nextjob-runner:1
