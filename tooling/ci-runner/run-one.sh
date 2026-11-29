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

# Each runner/database pair gets its own network, so concurrent jobs cannot
# reach each other's database.
docker network create "$net" >/dev/null

# Disposable test database (same settings as the old `services:` block),
# listening on loopback only: just the runner sharing its namespace can reach it.
docker run -d --name "$pg" --network "$net" \
  --tmpfs /var/lib/postgresql:rw \
  -e POSTGRES_USER=nextjob -e POSTGRES_DB=nextjob_test -e POSTGRES_HOST_AUTH_METHOD=trust \
  postgres:18-alpine@sha256:0115267ab5a509022df9319c77be365cef335adb71556c75f60f5360ee247e71 \
  -c listen_addresses=127.0.0.1 >/dev/null

for _ in $(seq 1 60); do
  docker exec "$pg" pg_isready -U nextjob -d nextjob_test >/dev/null 2>&1 && break
  sleep 1
done

# The runner: unprivileged, no capabilities, no Docker socket, no host mounts.
docker run --name "$run" \
  --network "container:$pg" \
  --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 4096 --memory 8g --cpus 4 \
  -e JIT \
  nextjob-runner:1
