# Sourced by supervisor.sh and start.sh (Git Bash has no flock).
# take_pidlock <file>: creates <file> holding our PID. The PID is written to
# a private file first and then hard-linked into place, which fails if
# <file> exists, so a lock never exists without its PID. A lock whose PID is
# dead is removed only while holding <file>.reap (mkdir, atomic), after
# reading it again: a dead lock cannot be replaced by a live one while it
# still exists, so the lock removed is always the dead one. Returns 1 if a
# live process holds the lock.
take_pidlock() {
  local f="$1" mine="$1.$$" reap="$1.reap" other
  echo $$ >"$mine" || return 1
  for _ in 1 2 3 4 5; do
    if ln "$mine" "$f" 2>/dev/null; then rm -f "$mine"; return 0; fi
    other="$(cat "$f" 2>/dev/null || true)"
    if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then rm -f "$mine"; return 1; fi
    # A reaper that died mid-way leaves its directory; it only ever holds it
    # for a moment, so one older than a minute is abandoned.
    [ -n "$(find "$reap" -maxdepth 0 -mmin +1 2>/dev/null)" ] && rmdir "$reap" 2>/dev/null
    if mkdir "$reap" 2>/dev/null; then
      other="$(cat "$f" 2>/dev/null || true)"
      if [ -n "$other" ] && ! kill -0 "$other" 2>/dev/null; then rm -f "$f"; fi
      rmdir "$reap"
    fi
    sleep 1
  done
  rm -f "$mine"
  return 1
}

# release_pidlock <file>: removes the lock only if we hold it.
release_pidlock() { [ "$(cat "$1" 2>/dev/null)" = "$$" ] && rm -f "$1"; }

# lock_alive <file>: the lock's holder is running.
lock_alive() { local p; p="$(cat "$1" 2>/dev/null)" && [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }
