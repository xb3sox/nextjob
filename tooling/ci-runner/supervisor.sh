#!/usr/bin/env bash
# Shared throwaway-runner supervisor. Runs on the Windows host (Git Bash).
#
# Polls every repo in repos.conf for queued jobs whose labels this runner
# offers. Only then does it ask GitHub for a single-use JIT runner config
# (with the owner's gh login), hand it to WSL through the environment (never
# a file or an argument) and wait for that one job. No token is stored in WSL.
# One job at a time across all repos: the WSL VM has 16 GB. run-one.sh also
# holds a lock in WSL for the whole job, so two jobs can never overlap.
set -uo pipefail
set -f # no globbing: config tokens are split on spaces only

# Fixed on purpose: run-one.sh checks this distro's isolation before a job.
readonly DISTRO="Ubuntu-24.04"
readonly HOME_DIR="${LOCALAPPDATA:?LOCALAPPDATA unset}/agent-ci"
readonly CONF="$HOME_DIR/repos.conf"
readonly LOG="$HOME_DIR/supervisor.log"
readonly STATE="$HOME_DIR/state"
readonly LOCK="$HOME_DIR/supervisor.pid"
readonly MINTED="$HOME_DIR/minted" # "<repo> <runner name>" we created
readonly BASE_LABELS="self-hosted,linux,agent-ci"
readonly POLL=20          # seconds between scans when idle
readonly JOB_TIMEOUT=7200 # hard cap per job (run-one.sh enforces it too)
readonly LOG_MAX=5242880  # rotate the log at 5 MB, keep 3 old files

mkdir -p "$HOME_DIR"
touch "$MINTED"

log() { echo "$(date -Is) $*" >>"$LOG"; }
state() { echo "$(date -Is) $*" >"$STATE"; }

rotate_log() {
  [ -f "$LOG" ] || return 0
  [ "$(wc -c <"$LOG")" -lt "$LOG_MAX" ] && return 0
  rm -f "$LOG.3"
  for i in 2 1; do [ -f "$LOG.$i" ] && mv -f "$LOG.$i" "$LOG.$((i + 1))"; done
  mv -f "$LOG" "$LOG.1"
}

# One supervisor only. The PID file is created atomically (noclobber); a
# dead PID means a stale lock. Only the owner removes it.
take_lock() {
  local other
  for _ in 1 2; do
    if (set -o noclobber; echo $$ >"$LOCK") 2>/dev/null; then
      trap '[ "$(cat "$LOCK" 2>/dev/null)" = $$ ] && rm -f "$LOCK"; state "stopped"' EXIT
      trap 'exit 0' INT TERM
      return 0
    fi
    other="$(cat "$LOCK" 2>/dev/null || true)"
    if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then
      echo "another supervisor is running (pid $other)" >&2
      exit 1
    fi
    sleep 1
    [ "$(cat "$LOCK" 2>/dev/null || true)" = "$other" ] && rm -f "$LOCK"
  done
  echo "could not take $LOCK" >&2
  exit 1
}

# The image install.sh built and recorded; run-one.sh checks it again.
image() {
  local tag
  tag="$(tr -d '\r\n' <"$HOME_DIR/image" 2>/dev/null)"
  [[ "$tag" =~ ^agent-ci-runner:[0-9]+\.[0-9]+\.[0-9]+-[0-9]+$ ]] && echo "$tag"
}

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
  local line n=0 kv k v repo labels sidecar pgimg pguser pgdb mem bad seen=" "
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%%#*}"
    line="${line//$'\r'/}"
    [ -z "${line//[[:space:]]/}" ] && continue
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
    [[ "$seen" == *" ${repo,,} "* ]] && bad="duplicate repo"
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
    seen+="${repo,,} "
    R_REPO[n]="$repo" R_LABELS[n]="$BASE_LABELS${labels:+,$labels}" R_SIDECAR[n]="$sidecar"
    R_PGIMG[n]="$pgimg" R_PGUSER[n]="$pguser" R_PGDB[n]="$pgdb" R_MEM[n]="$mem"
    n=$((n + 1))
  done <"$CONF"
  [ "$n" -gt 0 ]
}

# Public repos would let anyone's pull request run code on this PC. Checked
# right before every mint; a failed lookup counts as public.
is_private() { [ "$(gh api "repos/$1" --jq .private 2>/dev/null)" = true ]; }

# Prints the id of one queued job in $1 whose labels are all in $2, if any.
# Queued jobs can sit in queued or in_progress runs. This only decides that
# a runner is needed: GitHub assigns the runner any matching job in the repo.
find_job() {
  local repo="$1" have run_ids id
  have="[\"${2//,/\",\"}\"]"
  run_ids="$( { gh api "repos/$repo/actions/runs?status=queued&per_page=100" --jq '.workflow_runs[].id'
    gh api "repos/$repo/actions/runs?status=in_progress&per_page=100" --jq '.workflow_runs[].id'; } 2>/dev/null)"
  for id in $run_ids; do
    gh api --paginate "repos/$repo/actions/runs/$id/jobs?filter=latest&per_page=100" \
      --jq ".jobs[] | select(.status == \"queued\") | select((.labels - $have) | length == 0) | .id" \
      2>/dev/null | head -n 1 | grep . && return 0
  done
  return 1
}

# Deletes runners this installation minted that are now offline and idle
# (a job never came, or WSL died mid-job). Others' runners are never touched.
clean_stale() {
  local repo="$1" names line id name keep=""
  names="$(gh api --paginate "repos/$repo/actions/runners?per_page=100" \
    --jq '.runners[] | "\(.id) \(.name) \(.status) \(.busy)"' 2>/dev/null)" || return 0
  while read -r r name; do
    [ "$r" = "$repo" ] || { keep+="$r $name"$'\n'; continue; }
    line="$(grep -E "^[0-9]+ $name " <<<"$names" || true)"
    [ -z "$line" ] && continue # gone from GitHub: forget it
    read -r id _ status busy <<<"$line"
    if [ "$status" = offline ] && [ "$busy" = false ]; then
      gh api -X DELETE "repos/$repo/actions/runners/$id" >/dev/null 2>&1 &&
        { log "$repo: removed stale runner $name"; continue; }
    fi
    keep+="$r $name"$'\n'
  done <"$MINTED"
  printf '%s' "$keep" >"$MINTED"
}

run_job() {
  local i="$1" job="$2" img="$3" repo name jit label_args=() l labels rc
  repo="${R_REPO[i]}"
  is_private "$repo" || { log "$repo: not private (or lookup failed); not serving it"; return 1; }
  name="aci-$(date +%s)-$RANDOM"
  IFS=, read -r -a labels <<<"${R_LABELS[i]}"
  for l in "${labels[@]}"; do label_args+=(-f "labels[]=$l"); done
  jit="$(gh api -X POST "repos/$repo/actions/runners/generate-jitconfig" \
    -f name="$name" -F runner_group_id=1 -f work_folder=_work "${label_args[@]}" \
    --jq .encoded_jit_config 2>/dev/null)" || { log "$repo: could not mint a JIT config"; return 1; }
  echo "$repo $name" >>"$MINTED"
  log "$repo: queued job $job seen; started runner $name"
  state "running $repo runner $name"
  JIT="$jit" ACI_IMAGE="$img" ACI_MEM="${R_MEM[i]}" ACI_SIDECAR="${R_SIDECAR[i]}" \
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
  log "supervisor started (pid $$, config $CONF)"
  local next=0 i k job img last_clean=0 now repo
  while true; do
    rotate_log
    state "idle"
    if ! load_conf; then sleep "$POLL"; continue; fi
    img="$(image)" || { log "no valid image recorded in $HOME_DIR/image; run install.sh"; sleep "$POLL"; continue; }
    now="$(date +%s)"
    if [ $((now - last_clean)) -ge 600 ]; then
      for repo in "${R_REPO[@]}"; do clean_stale "$repo"; done
      last_clean="$now"
    fi
    # Round-robin from the repo after the last one served, so a busy repo
    # cannot starve the others.
    for ((k = 0; k < ${#R_REPO[@]}; k++)); do
      i=$(((next + k) % ${#R_REPO[@]}))
      job="$(find_job "${R_REPO[i]}" "${R_LABELS[i]}")" || continue
      check_wsl || break
      run_job "$i" "$job" "$img"
      next=$((i + 1))
      break
    done
    sleep "$POLL"
  done
}

main "$@"
