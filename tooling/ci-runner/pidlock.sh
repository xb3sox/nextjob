# Sourced by supervisor.sh and start.sh. Git Bash has no flock, so the lock
# is a Windows file handle opened with no sharing, held by a small
# PowerShell process that waits for this bash process to exit. Windows
# closes the handle when that process ends, so a lock can never go stale and
# is never reclaimed by checking a PID. <file> itself only records our PID
# for status.sh.
#
# take_pidlock <file>: returns 0 once we hold <file>.lock, 1 if another
# process holds it (or the lock could not be taken).
_pidlock_q() { local s="$1"; printf "'%s'" "${s//\'/\'\'}"; }
take_pidlock() {
  local f="$1" ok="$1.ok.$$" wp holder
  wp="$(cat /proc/$$/winpid 2>/dev/null)" && [[ "$wp" =~ ^[0-9]+$ ]] || return 1
  rm -f "$ok"
  powershell.exe -NoProfile -NonInteractive -Command "
    try { \$h = [IO.File]::Open($(_pidlock_q "$(cygpath -w "$f.lock")"), 'OpenOrCreate', 'ReadWrite', 'None') } catch { exit 1 }
    Set-Content -LiteralPath $(_pidlock_q "$(cygpath -w "$ok")") -Value ok
    Wait-Process -Id $wp -ErrorAction SilentlyContinue
    \$h.Close()" >/dev/null 2>&1 &
  holder=$!
  for _ in $(seq 1 60); do
    if [ -e "$ok" ]; then
      rm -f "$ok"
      echo $$ >"$f"
      _PIDLOCK_HOLDER="$holder"
      return 0
    fi
    kill -0 "$holder" 2>/dev/null || return 1 # could not open: held elsewhere
    sleep 0.5
  done
  kill "$holder" 2>/dev/null
  rm -f "$ok"
  return 1
}

# release_pidlock <file>: drops our lock (it also goes when we exit).
release_pidlock() {
  [ "$(cat "$1" 2>/dev/null)" = "$$" ] && rm -f "$1"
  [ -n "${_PIDLOCK_HOLDER:-}" ] && kill "$_PIDLOCK_HOLDER" 2>/dev/null
  return 0
}

# lock_held <file>: some process holds <file>.lock (the Windows handle, not
# the recorded PID). Opening it ourselves for a moment makes a launcher
# starting at that instant fail to take it, which is safe.
lock_held() {
  powershell.exe -NoProfile -NonInteractive -Command "
    try { \$h = [IO.File]::Open($(_pidlock_q "$(cygpath -w "$1.lock")"), 'OpenOrCreate', 'ReadWrite', 'None'); \$h.Close(); exit 1 } catch { exit 0 }" >/dev/null 2>&1
}

# Stop requests: each stop.sh owns one file, <dir>/stop.<its pid>, writes it
# again while it waits and removes it itself, so no other process ever
# deletes a live request. stop_requested <dir>: one exists whose stop.sh is
# still running; files of stop.sh runs that died are removed here.
stop_requested() {
  local f p found=1
  while IFS= read -r f; do
    p="${f#stop.}"
    [[ "$p" =~ ^[0-9]+$ ]] || continue
    if kill -0 "$p" 2>/dev/null; then found=0; else rm -f "$1/$f"; fi
  done < <(ls -1 "$1" 2>/dev/null | grep -E '^stop\.[0-9]+$')
  return "$found"
}

# lock_alive <file>: the recorded holder is running.
lock_alive() { local p; p="$(cat "$1" 2>/dev/null)" && [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }
