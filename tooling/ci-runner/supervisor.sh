#!/usr/bin/env bash
# Shared throwaway-runner supervisor. Runs on the Windows host (Git Bash).
#
# Polls every repo in repos.conf for queued jobs whose labels this runner
# offers. Only then does it ask GitHub for a single-use JIT runner config
# (with the owner's gh login), hand it to WSL through the environment (never
# a file or an argument) and wait for that one job. No token is stored in WSL.
# One job at a time across all repos: the WSL VM has 12 GB. run-one.sh also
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
readonly MINTED="$HOME_DIR/minted" # "<repo> <runner id>" we created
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

# One supervisor only.
# shellcheck source=pidlock.sh
. "$(dirname "$0")/pidlock.sh"
take_lock() {
  take_pidlock "$LOCK" || { echo "another supervisor is running (pid $(cat "$LOCK" 2>/dev/null))" >&2; exit 1; }
  trap 'release_pidlock "$LOCK"; state "stopped"' EXIT
  trap 'exit 0' INT TERM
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
  # Healthy means WSL answers and no job still holds the job lock (between
  # jobs nothing should): a job left over from a timeout counts as a failure.
  if timeout 60 env MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root -- flock -n /run/agent-ci.lock true >/dev/null 2>&1; then
    wsl_fails=0
    return 0
  fi
  wsl_fails=$((wsl_fails + 1))
  log "WSL probe failed ($wsl_fails/3)"
  if [ "$wsl_fails" -ge 3 ]; then
    log "terminating unresponsive distro $DISTRO"
    timeout 60 wsl.exe --terminate "$DISTRO" >/dev/null 2>&1 || log "terminating $DISTRO failed (exit $?)"
    wsl_fails=0
  fi
  return 1
}

# repos.conf parsing: key=value tokens per line, values checked strictly
# because they reach run-one.sh.
declare -a R_REPO R_LABELS R_SIDECAR R_PGIMG R_PGUSER R_PGDB R_MEM R_TRUST
load_conf() {
  R_REPO=() R_LABELS=() R_SIDECAR=() R_PGIMG=() R_PGUSER=() R_PGDB=() R_MEM=() R_TRUST=()
  [ -f "$CONF" ] || { log "no config at $CONF"; return 1; }
  local line n=0 kv k v repo labels sidecar pgimg pguser pgdb mem trust bad seen=" "
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%%#*}"
    line="${line//$'\r'/}"
    [ -z "${line//[[:space:]]/}" ] && continue
    repo="" labels="" sidecar="none" pgimg="" pguser="" pgdb="" mem="4g" trust="" bad=""
    for kv in $line; do
      [[ "$kv" == *=* ]] || { bad="token without '=': $kv"; continue; }
      k="${kv%%=*}" v="${kv#*=}"
      case "$k" in
        repo) repo="$v" ;;
        labels) labels="$v" ;;
        sidecar) sidecar="$v" ;;
        pg_image) pgimg="$v" ;;
        pg_user) pguser="$v" ;;
        pg_db) pgdb="$v" ;;
        mem) mem="$v" ;;
        trust) trust="$v" ;;
        *) bad="unknown key $k" ;;
      esac
    done
    [[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || bad="bad repo '$repo'"
    [[ "$seen" == *" ${repo,,} "* ]] && bad="duplicate repo"
    [[ -z "$labels" || "$labels" =~ ^[A-Za-z0-9_.-]+(,[A-Za-z0-9_.-]+)*$ ]] || bad="bad labels"
    [[ "$mem" =~ ^([2-9]|1[0-2])g$ ]] || bad="bad mem"
    [[ -z "$trust" || "$trust" =~ ^[A-Za-z0-9-]+(,[A-Za-z0-9-]+)*$ ]] || bad="bad trust"
    case "$sidecar" in
      none) ;;
      postgres)
        [[ "$pgimg" =~ ^(docker\.io/(library/)?)?postgres:[A-Za-z0-9._-]+@sha256:[0-9a-f]{64}$ ]] ||
          bad="pg_image must be the official postgres image, pinned by digest"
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
    R_PGIMG[n]="$pgimg" R_PGUSER[n]="$pguser" R_PGDB[n]="$pgdb" R_MEM[n]="$mem" R_TRUST[n]="$trust"
    n=$((n + 1))
  done <"$CONF"
  [ "$n" -gt 0 ]
}

# Whoever can push to a repo can run code on this PC through its workflows,
# so only the owner's own repos are served: private, owned by the logged-in
# personal account (not an organization), and with no collaborator other
# than the owner and the logins the owner listed in trust= for that repo.
# Checked right before every mint; a failed lookup refuses.
is_trusted() {
  local me info others login
  me="$(gh api user --jq .login 2>/dev/null)" && [ -n "$me" ] || return 1
  info="$(gh api "repos/$1" --jq '"\(.private) \(.owner.type) \(.owner.login)"' 2>/dev/null)" || return 1
  [ "$info" = "true User $me" ] || return 1
  others="$(gh api --paginate "repos/$1/collaborators?affiliation=all&per_page=100" --jq ".[].login | select(. != \"$me\")" 2>/dev/null)" || return 1
  for login in $others; do
    [[ ",${2,,}," == *",${login,,},"* ]] || { log "$1: collaborator $login is not in trust="; return 1; }
  done
}

# Prints the id of one queued job in $1 whose labels are all in $2, if any.
# Queued jobs can sit in queued, pending (waiting on a concurrency group),
# waiting, requested or in_progress runs. This only decides that
# a runner is needed: GitHub assigns the runner any matching job in the repo.
find_job() {
  local repo="$1" have run_ids id jobs
  # GitHub matches labels case-insensitively, so compare lowercased.
  local want="${2,,}"
  have="[\"${want//,/\",\"}\"]"
  local st ids err
  run_ids=""
  for st in queued pending waiting requested in_progress; do
    ids="$(gh api --paginate "repos/$repo/actions/runs?status=$st&per_page=100" --jq '.workflow_runs[].id' 2>&1)" ||
      { err="${ids//$'\n'/ }"; log "$repo: listing $st runs failed: ${err:0:200}"; continue; }
    run_ids+="$ids"$'\n'
  done
  for id in $run_ids; do
    jobs="$(gh api --paginate "repos/$repo/actions/runs/$id/jobs?filter=latest&per_page=100" \
      --jq ".jobs[] | select(.status == \"queued\") | select(((.labels | map(ascii_downcase)) - $have) | length == 0) | .id" 2>&1)" ||
      { err="${jobs//$'\n'/ }"; log "$repo: listing jobs of run $id failed: ${err:0:200}"; continue; }
    [ -n "$jobs" ] && { echo "${jobs%%$'\n'*}"; return 0; }
  done
  return 1
}

# Deletes runners this installation minted (recorded by repo and runner id)
# that are now offline and idle: a job never came, or WSL died mid-job.
# Runners it did not mint are never touched.
clean_stale() {
  local repo="$1" r id info keep=""
  while read -r r id; do
    [ -n "$r" ] || continue
    [ "$r" = "$repo" ] || { keep+="$r $id"$'\n'; continue; }
    info="$(gh api "repos/$repo/actions/runners/$id" --jq '"\(.status) \(.busy)"' 2>&1)"
    case "$info" in
      *"Not Found"*) continue ;; # gone from GitHub: forget it
      "offline false")
        gh api -X DELETE "repos/$repo/actions/runners/$id" >/dev/null 2>&1 &&
          { log "$repo: removed stale runner $id"; continue; } ;;
    esac
    keep+="$r $id"$'\n'
  done <"$MINTED"
  printf '%s' "$keep" >"$MINTED"
}

run_job() {
  local i="$1" job="$2" img="$3" repo name out id jit label_args=() l labels rc
  repo="${R_REPO[i]}"
  is_trusted "$repo" "${R_TRUST[i]}" || { log "$repo: not a private repo of this account whose collaborators are all trusted (or lookup failed); not serving it"; return 1; }
  stop_requested "$HOME_DIR" && return 1 # stop.sh: do not mint
  name="aci-$(date +%s)-$RANDOM"
  IFS=, read -r -a labels <<<"${R_LABELS[i]}"
  for l in "${labels[@]}"; do label_args+=(-f "labels[]=$l"); done
  out="$(gh api -X POST "repos/$repo/actions/runners/generate-jitconfig" \
    -f name="$name" -F runner_group_id=1 -f work_folder=_work "${label_args[@]}" \
    --jq '"\(.runner.id) \(.encoded_jit_config)"' 2>/dev/null)" || { log "$repo: could not mint a JIT config"; return 1; }
  id="${out%% *}" jit="${out#* }"
  [[ "$id" =~ ^[0-9]+$ && -n "$jit" ]] || { log "$repo: unexpected JIT response"; return 1; }
  echo "$repo $id" >>"$MINTED"
  log "$repo: queued job $job seen; started runner $name (id $id)"
  # stop.sh --now relies on seeing this state, so no launch without it.
  state "running $repo runner $name" && grep -q " running " "$STATE" ||
    { log "$repo: could not record the running state; runner $name not started"; return 1; }
  # Checked after "running" is written: stop.sh --now writes the flag, then
  # keeps terminating the distro while the state says running, so either
  # this sees the flag or stop.sh sees the job.
  if stop_requested "$HOME_DIR"; then log "$repo: stop requested; runner $name not started"; return 1; fi
  JIT="$jit" ACI_IMAGE="$img" ACI_MEM="${R_MEM[i]}" ACI_SIDECAR="${R_SIDECAR[i]}" \
    ACI_PG_IMAGE="${R_PGIMG[i]}" ACI_PG_USER="${R_PGUSER[i]}" ACI_PG_DB="${R_PGDB[i]}" \
    ACI_JOB_TIMEOUT="$JOB_TIMEOUT" \
    WSLENV="JIT:ACI_IMAGE:ACI_MEM:ACI_SIDECAR:ACI_PG_IMAGE:ACI_PG_USER:ACI_PG_DB:ACI_JOB_TIMEOUT" \
    timeout $((JOB_TIMEOUT + 600)) env MSYS_NO_PATHCONV=1 \
    wsl.exe -d "$DISTRO" -u root -- /opt/agent-ci/run-one.sh >>"$LOG" 2>&1
  rc=$?
  log "$repo: runner $name finished (exit $rc)"
  # A job that outlived its own timeout means WSL hung: restart the distro.
  if [ "$rc" = 124 ]; then
    log "WSL did not return from the job; terminating distro $DISTRO"
    timeout 60 wsl.exe --terminate "$DISTRO" >/dev/null 2>&1 || log "terminating $DISTRO failed (exit $?)"
  fi
  clean_stale "$repo"
  # 75: run-one.sh refused before starting anything, so this repo did not
  # get its turn; the caller goes on to the next one.
  [ "$rc" != 75 ]
}

# Polling shares the owner's API quota (5000 requests an hour) with everything
# else on that login. Below a reserve, wait for the reset instead of polling.
# (The rate_limit endpoint itself is not counted.)
readonly RATE_RESERVE=1000
rate_ok() {
  local info left reset wait
  info="$(gh api rate_limit --jq '"\(.resources.core.remaining) \(.resources.core.reset)"' 2>/dev/null)" || return 0
  left="${info% *}" reset="${info#* }"
  [[ "$left" =~ ^[0-9]+$ && "$reset" =~ ^[0-9]+$ ]] || return 0
  [ "$left" -ge "$RATE_RESERVE" ] && return 0
  wait=$((reset - $(date +%s) + 5))
  [ "$wait" -lt "$POLL" ] && wait="$POLL"
  [ "$wait" -gt 3600 ] && wait=3600
  log "GitHub API quota low ($left left); pausing polling for ${wait}s"
  state "paused: API quota low"
  # Wait in short steps (no API calls) so a stop request is seen at once.
  local until_t=$(($(date +%s) + wait))
  while [ "$(date +%s)" -lt "$until_t" ]; do
    stop_requested "$HOME_DIR" && return 1
    sleep 5
  done
  return 1
}

main() {
  take_lock
  log "supervisor started (pid $$, config $CONF)"
  local next=0 i k job img last_clean=0 now repo
  while true; do
    # stop.sh asks for a stop between jobs.
    if stop_requested "$HOME_DIR"; then log "stop requested; supervisor exiting"; exit 0; fi
    rotate_log
    state "idle"
    # Probed every round, before anything else, so a hung distro is
    # restarted whatever the queue or config says.
    check_wsl || { sleep "$POLL"; continue; }
    rate_ok || continue
    if ! load_conf; then sleep "$POLL"; continue; fi
    img="$(image)" || { log "no valid image recorded in $HOME_DIR/image; run install.sh"; sleep "$POLL"; continue; }
    now="$(date +%s)"
    if [ $((now - last_clean)) -ge 600 ]; then
      for repo in "${R_REPO[@]}"; do clean_stale "$repo"; done
      last_clean="$now"
    fi
    # Round-robin from the repo after the last one served, so a busy repo
    # cannot starve the others. A repo that is refused or cannot get a
    # runner does not use up the round.
    for ((k = 0; k < ${#R_REPO[@]}; k++)); do
      i=$(((next + k) % ${#R_REPO[@]}))
      job="$(find_job "${R_REPO[i]}" "${R_LABELS[i]}")" || continue
      run_job "$i" "$job" "$img" || continue
      next=$((i + 1))
      break
    done
    sleep "$POLL"
  done
}

main "$@"
