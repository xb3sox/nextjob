#!/usr/bin/env bash
# Shared throwaway-runner supervisor. Runs on the Windows host (Git Bash).
#
# Polls every repo in repos.conf for queued jobs whose labels this runner
# offers. Only then does it ask GitHub for a single-use JIT runner config
# (with the owner's gh login), hand it to WSL through the environment (never
# a file or an argument) and wait for that one job. No token is stored in WSL.
# One job at a time across all repos: the WSL VM has 8 GB.
set -uo pipefail

readonly DISTRO="${AGENT_CI_DISTRO:-Ubuntu-24.04}"
readonly HOME_DIR="${AGENT_CI_HOME:-${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci}"
readonly CONF="${AGENT_CI_CONF:-$HOME_DIR/repos.conf}"
readonly LOG="$HOME_DIR/supervisor.log"
readonly STATE="$HOME_DIR/state"
readonly LOCK="$HOME_DIR/supervisor.lock"
# install.sh records the tag it built in $HOME_DIR/image.
IMAGE="${AGENT_CI_IMAGE:-$(cat "$HOME_DIR/image" 2>/dev/null || echo agent-ci-runner:2.338.2-1)}"
readonly IMAGE
readonly BASE_LABELS="self-hosted,linux,agent-ci"
readonly PREFIX="aci-"
readonly POLL=20             # seconds between scans when idle
readonly JOB_TIMEOUT=7200    # hard cap per job (run-one.sh enforces it too)
readonly LOG_MAX=5242880     # rotate the log at 5 MB, keep 3 old files

mkdir -p "$HOME_DIR"

log() { echo "$(date -Is) $*" >>"$LOG"; }
state() { echo "$(date -Is) $*" >"$STATE"; }

rotate_log() {
  [ -f "$LOG" ] || return 0
  [ "$(wc -c <"$LOG")" -lt "$LOG_MAX" ] && return 0
  rm -f "$LOG.3"
  for i in 2 1; do [ -f "$LOG.$i" ] && mv -f "$LOG.$i" "$LOG.$((i + 1))"; done
  mv -f "$LOG" "$LOG.1"
}

# One supervisor only. The lock holds our PID; a dead PID means a stale lock.
take_lock() {
  if ! mkdir "$LOCK" 2>/dev/null; then
    other="$(cat "$LOCK/pid" 2>/dev/null || true)"
    if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then
      echo "another supervisor is running (pid $other)" >&2
      exit 1
    fi
    rm -rf "$LOCK"
    mkdir "$LOCK" || exit 1
  fi
  echo $$ >"$LOCK/pid"
  trap 'rm -rf "$LOCK"; state "stopped"' EXIT
  trap 'exit 0' INT TERM
}

wsl_run() { MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root -- "$@"; }

# WSL can hang when its VM runs out of memory. Three failed probes in a row
# terminate the CI distro (only that one); the keep-alive starts it again.
wsl_fails=0
check_wsl() {
  if timeout 60 env MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root -- true >/dev/null 2>&1; then
    wsl_fails=0
    return 0
  fi
  wsl_fails=$((wsl_fails + 1))
  log "WSL probe failed ($wsl_fails/3)"
  if [ "$wsl_fails" -ge 3 ]; then
    log "terminating unresponsive distro $DISTRO"
    timeout 60 wsl.exe --terminate "$DISTRO" >/dev/null 2>&1 || true
    wsl_fails=0
  fi
  return 1
}

# repos.conf parsing: key=value tokens per line, values checked strictly
# because they reach run-one.sh.
declare -a R_REPO R_LABELS R_SIDECAR R_PGIMG R_PGUSER R_PGDB R_MEM
load_conf() {
  R_REPO=() R_LABELS=() R_SIDECAR=() R_PGIMG=() R_PGUSER=() R_PGDB=() R_MEM=()
  [ -f "$CONF" ] || { log "no config at $CONF"; return 1; }
  local line n=0 kv k v repo labels sidecar pgimg pguser pgdb mem bad
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%%#*}"
    [ -z "${line// /}" ] && continue
    repo="" labels="" sidecar="none" pgimg="" pguser="" pgdb="" mem="4g" bad=""
    for kv in $line; do
      k="${kv%%=*}" v="${kv#*=}"
      case "$k" in
        repo) repo="$v" ;;
        labels) labels="$v" ;;
        sidecar) sidecar="$v" ;;
        pg_image) pgimg="$v" ;;
        pg_user) pguser="$v" ;;
        pg_db) pgdb="$v" ;;
        mem) mem="$v" ;;
        *) bad="unknown key $k" ;;
      esac
    done
    [[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || bad="bad repo '$repo'"
    [[ -z "$labels" || "$labels" =~ ^[A-Za-z0-9_.-]+(,[A-Za-z0-9_.-]+)*$ ]] || bad="bad labels"
    [[ "$mem" =~ ^[2-6]g$ ]] || bad="bad mem"
    case "$sidecar" in
      none) ;;
      postgres)
        [[ "$pgimg" =~ ^[a-z0-9./_-]+(:[A-Za-z0-9._-]+)?@sha256:[0-9a-f]{64}$ ]] || bad="pg_image must be pinned by digest"
        [[ "$pguser" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || bad="bad pg_user"
        [[ "$pgdb" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || bad="bad pg_db"
        ;;
      *) bad="bad sidecar '$sidecar'" ;;
    esac
    if [ -n "$bad" ]; then
      log "config: skipping line ($bad): $line"
      continue
    fi
    R_REPO[n]="$repo" R_LABELS[n]="$BASE_LABELS${labels:+,$labels}" R_SIDECAR[n]="$sidecar"
    R_PGIMG[n]="$pgimg" R_PGUSER[n]="$pguser" R_PGDB[n]="$pgdb" R_MEM[n]="$mem"
    n=$((n + 1))
  done <"$CONF"
  [ "$n" -gt 0 ]
}

# Public repos would let anyone's pull request run code on this PC, so only
# private repos are served. Checked every 10 minutes.
declare -A PRIVATE=()
refresh_private() {
  local repo
  PRIVATE=()
  for repo in "${R_REPO[@]}"; do
    if [ "$(gh api "repos/$repo" --jq .private 2>/dev/null)" = true ]; then
      PRIVATE[$repo]=1
    else
      log "$repo: not private or not reachable; not serving it"
    fi
  done
}

# Prints the id of one queued job in $1 whose labels are all in $2, if any.
# Queued jobs can sit in queued or in_progress runs.
find_job() {
  local repo="$1" have run_ids id
  have="[\"${2//,/\",\"}\"]"
  run_ids="$( { gh api "repos/$repo/actions/runs?status=queued&per_page=20" --jq '.workflow_runs[].id'
    gh api "repos/$repo/actions/runs?status=in_progress&per_page=20" --jq '.workflow_runs[].id'; } 2>/dev/null)"
  for id in $run_ids; do
    gh api "repos/$repo/actions/runs/$id/jobs?filter=latest&per_page=100" \
      --jq ".jobs[] | select(.status == \"queued\") | select((.labels - $have) | length == 0) | .id" \
      2>/dev/null | head -n 1 | grep . && return 0
  done
  return 1
}

# Deletes our own JIT runners that are offline and idle. Between jobs no
# runner of ours should exist, so any left over is stale.
clean_stale() {
  local repo="$1" id
  for id in $(gh api "repos/$repo/actions/runners?per_page=100" \
    --jq ".runners[] | select(.status == \"offline\" and .busy == false and (.name | startswith(\"$PREFIX\"))) | .id" 2>/dev/null); do
    gh api -X DELETE "repos/$repo/actions/runners/$id" >/dev/null 2>&1 &&
      log "$repo: removed stale runner $id"
  done
}

run_job() {
  local i="$1" job="$2" repo name jit label_args=() l rc
  repo="${R_REPO[i]}"
  name="$PREFIX$(date +%s)-$RANDOM"
  IFS=, read -r -a labels <<<"${R_LABELS[i]}"
  for l in "${labels[@]}"; do label_args+=(-f "labels[]=$l"); done
  jit="$(gh api -X POST "repos/$repo/actions/runners/generate-jitconfig" \
    -f name="$name" -F runner_group_id=1 -f work_folder=_work "${label_args[@]}" \
    --jq .encoded_jit_config 2>/dev/null)" || { log "$repo: could not mint a JIT config"; return 1; }
  log "$repo: job $job -> runner $name"
  state "running $repo job $job runner $name"
  JIT="$jit" ACI_IMAGE="$IMAGE" ACI_MEM="${R_MEM[i]}" ACI_SIDECAR="${R_SIDECAR[i]}" \
    ACI_PG_IMAGE="${R_PGIMG[i]}" ACI_PG_USER="${R_PGUSER[i]}" ACI_PG_DB="${R_PGDB[i]}" \
    ACI_JOB_TIMEOUT="$JOB_TIMEOUT" \
    WSLENV="JIT:ACI_IMAGE:ACI_MEM:ACI_SIDECAR:ACI_PG_IMAGE:ACI_PG_USER:ACI_PG_DB:ACI_JOB_TIMEOUT" \
    timeout $((JOB_TIMEOUT + 600)) env MSYS_NO_PATHCONV=1 \
    wsl.exe -d "$DISTRO" -u root -- /opt/agent-ci/run-one.sh >>"$LOG" 2>&1
  rc=$?
  log "$repo: runner $name finished (exit $rc)"
  clean_stale "$repo"
}

main() {
  take_lock
  log "supervisor started (pid $$, config $CONF, image $IMAGE)"
  local next=0 i k job last_clean=0 now
  while true; do
    rotate_log
    state "idle"
    if ! load_conf; then sleep "$POLL"; continue; fi
    now="$(date +%s)"
    if [ $((now - last_clean)) -ge 600 ]; then
      refresh_private
      for repo in "${R_REPO[@]}"; do clean_stale "$repo"; done
      last_clean="$now"
    fi
    # Round-robin from the repo after the last one served, so a busy repo
    # cannot starve the others.
    for ((k = 0; k < ${#R_REPO[@]}; k++)); do
      i=$(((next + k) % ${#R_REPO[@]}))
      [ -n "${PRIVATE[${R_REPO[i]}]:-}" ] || continue
      job="$(find_job "${R_REPO[i]}" "${R_LABELS[i]}")" || continue
      check_wsl || break
      run_job "$i" "$job"
      next=$((i + 1))
      break
    done
    sleep "$POLL"
  done
}

main "$@"
