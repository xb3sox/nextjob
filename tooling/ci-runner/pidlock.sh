# Sourced by supervisor.sh and start.sh (Git Bash has no flock).
# take_pidlock <file>: creates <file> holding our PID, atomically
# (noclobber). A lock whose PID is dead is claimed by renaming it first:
# rename is atomic, so only one process can take a given stale lock, and one
# that turns out to be live again is put back. Returns 1 if a live process
# holds the lock.
take_pidlock() {
  local f="$1" other tmp
  for _ in 1 2 3; do
    (set -o noclobber; echo $$ >"$f") 2>/dev/null && return 0
    other="$(cat "$f" 2>/dev/null || true)"
    [ -n "$other" ] && kill -0 "$other" 2>/dev/null && return 1
    tmp="$f.stale.$$"
    if mv "$f" "$tmp" 2>/dev/null; then
      if [ "$(cat "$tmp" 2>/dev/null)" != "$other" ]; then
        ln "$tmp" "$f" 2>/dev/null # not the stale one: restore it
        rm -f "$tmp"
        return 1
      fi
      rm -f "$tmp"
    fi
    sleep 1
  done
  return 1
}

# release_pidlock <file>: removes the lock only if we hold it.
release_pidlock() { [ "$(cat "$1" 2>/dev/null)" = "$$" ] && rm -f "$1"; }

# lock_alive <file>: the lock's holder is running.
lock_alive() { local p; p="$(cat "$1" 2>/dev/null)" && [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }
