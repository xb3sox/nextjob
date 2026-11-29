# Shared throwaway CI runner (self-hosted, $0)

**Fallback for private repos.** Since 2026-11-29 NextJob's gate checks (`verify`, `secrets-history`, `guard`) run on GitHub-hosted runners again, and the repo is public, which this runner refuses. To use it (repo private again, or hosted minutes unavailable): set those jobs' `runs-on` to `[self-hosted, linux, agent-ci]` and drop the `services: postgres` block in `.github/workflows/tests.yml` (the runner starts the database itself).

CI jobs labelled `agent-ci` run on the owner's PC. One supervisor serves every repo in its config. Every job gets a fresh runner that is deleted afterwards, and only one job runs at a time across all repos (the WSL VM has 12 GB).

## How it works

- `supervisor.sh` (Windows, Git Bash) polls each configured repo for queued jobs whose labels it offers (`self-hosted, linux, agent-ci` plus the repo's extra labels). Only when it finds one does it mint a single-use JIT runner config for that repo with the owner's `gh` login.
- It passes the config to WSL through the environment (`WSLENV`), and `/opt/agent-ci/run-one.sh` starts a new container for that one job, plus the repo's sidecar if it has one. Everything is removed when the job ends.
- It serves repos in turn (round robin), removes its own stale offline runners, and terminates the CI distro if WSL stops responding (the keep-alive starts it again).
- A runner that gets no job within 5 minutes (the job was cancelled or taken) is removed. Jobs are killed after 2 hours.

## How it is isolated

- **No tokens in WSL.** JIT configs are made on Windows and work for one runner only.
- **No access to the owner's files.** The WSL distro `Ubuntu-24.04` has `[automount] enabled=false` and `[interop] enabled=false` in `/etc/wsl.conf`: no `/mnt/c`, no Windows programs.
- **Unprivileged containers.** `--cap-drop ALL`, `no-new-privileges`, non-root user, no Docker socket, no host mounts, CPU/pid limits, and a memory cap without swap (a runaway job is OOM-killed instead of hanging the VM).
- **Own network per job.** Explicit subnet inside 172.30.0.0/16, checked before anything starts, so the firewall rules always apply.
- **Optional Postgres sidecar per job.** A digest-pinned image with all its data on tmpfs (anonymous volumes removed with the container), listening on loopback only, sharing its network namespace with the runner, so `localhost:5432` works and no other job can reach it. The job starts only after a TCP readiness probe succeeds.
- **No access to the owner's machine or network.** Firewall rules in WSL (INPUT and DOCKER-USER, re-applied every job) drop new connections from containers to the Windows host, the LAN and private ranges; the internet stays reachable.
- **Only these runners take the jobs.** The repos are on a personal account, which has no organization or enterprise runners, so `agent-ci` jobs can only go to runners registered on that repo, which only the owner can add. Each one here is a single-use JIT runner scoped to that repo. `status.sh` lists each repo's runners; any other runner should not be there.
- **Pinned inputs.** Base images by digest; the runner tarball by SHA-256 (the image build fails on a mismatch).

Not isolated: internet access, and the shared image cache, which jobs cannot change because they have no Docker socket. Jobs cannot use Docker themselves (no `services:` or container actions).

## Install or update

Once, the WSL distro needs Docker and the `/etc/wsl.conf` above. Then, from a checkout on Windows (Git Bash):

```bash
bash tooling/ci-runner/install.sh
```

Coming from the single-repo runner (#536), before anything else: stop its supervisor (its `bash` in Task Manager, or the session that started it), let its job finish, and check `docker ps` in the distro shows nothing. install.sh then disables it for good by renaming `/opt/nextjob-ci/run-one.sh` to `run-one.sh.disabled`, so it cannot start jobs even if its supervisor is started again. To roll back, rename it back and stop this supervisor.

It copies the scripts to `%LOCALAPPDATA%\agent-ci\bin`, seeds `%LOCALAPPDATA%\agent-ci\repos.conf` (an existing one is kept), installs `run-one.sh` in WSL and builds `agent-ci-runner:<runner version>-<IMAGE_REV>`. To move to a new runner release, change `RUNNER_VERSION` and `RUNNER_SHA256` in the `Dockerfile` (from the release notes) and run it again. Then restart the supervisor.

Start at logon (the owner runs this once, in PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File tooling\ci-runner\install-task.ps1
Start-ScheduledTask agent-ci-runner
```

The task runs `start.sh`, which keeps the distro alive (WSL stops idle distros) and restarts the supervisor if it exits. Only one supervisor can run; a second one exits.

## Add a repo

1. Add a line to `%LOCALAPPDATA%\agent-ci\repos.conf` (and to `repos.conf` here so new installs get it). The supervisor reads it every scan, so no restart is needed.

   ```
   repo=xb3sox/other-app
   repo=xb3sox/api sidecar=postgres pg_image=postgres:18-alpine@sha256:<digest> pg_user=app pg_db=app_test mem=4g
   ```

   Keys: `repo` (required), `labels` (extra labels), `sidecar` (`none` or `postgres`; `postgres` needs `pg_image`: the official `postgres` image pinned by digest, `pg_user`, `pg_db`), `mem` (`2g` to `12g`, default `4g`), `trust` (comma-separated collaborator logins allowed to run code here). Bad lines are skipped and logged.

2. In that repo's workflows: `runs-on: [self-hosted, linux, agent-ci]`. With the Postgres sidecar, use `postgres://<pg_user>@localhost:5432/<pg_db>`, and drop any `services:` block.
3. Anyone who can push to the repo can run code on this PC, so the supervisor serves a repo only if it is private, owned by the logged-in personal account (not an organization), and every collaborator other than the owner is listed in that line's `trust=`. Otherwise it skips the repo and logs why.
   This is the security boundary, not the labels: a runner registered on a repo can be given any of that repo's jobs whose labels it has, including ones that ask only for `self-hosted`. So every workflow in a served repo is treated as trusted code, and a repo should be added only if all of its self-hosted jobs may run here.

## Check health

```bash
bash "$LOCALAPPDATA/agent-ci/bin/status.sh"
```

It checks the supervisor, keep-alive, WSL, Docker, image, firewall-relevant setup and `gh` login, then shows the current state, memory, runners per repo and recent log lines. The log is `%LOCALAPPDATA%\agent-ci\supervisor.log`, rotated at 5 MB (3 old files kept).

## Stop

```bash
bash "$LOCALAPPDATA/agent-ci/bin/stop.sh"        # after the running job
bash "$LOCALAPPDATA/agent-ci/bin/stop.sh" --now  # end the running job too
```

The supervisor stops between jobs, `start.sh` then stops its keep-alive and exits, and `stop.sh` waits until neither runs. Don't end `bash.exe` from Task Manager: that skips this cleanup. The logon task starts it all again at the next logon.

## Remove

- One repo: delete its line from `repos.conf` and switch its `runs-on` back.
- Everything: `install-task.ps1 -Remove`, then `bash "$LOCALAPPDATA/agent-ci/bin/stop.sh"` (waits for a running job; `--now` ends it) until it prints `stopped`, then in WSL `docker rmi agent-ci-runner:<tag>` and `rm -r /opt/agent-ci`, and delete `%LOCALAPPDATA%\agent-ci`. Leftover runners are deleted under each repo's Settings, Actions, Runners.
