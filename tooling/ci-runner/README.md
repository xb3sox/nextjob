# Throwaway CI runners (self-hosted, $0)

**Fallback only.** Since 2026-11-29 the gate checks (`verify`, `secrets-history`, `guard`) run on GitHub-hosted runners again. Use this setup when hosted minutes are unavailable: switch those jobs' `runs-on` to `[self-hosted, linux, nextjob]` and drop the `services: postgres` block in `.github/workflows/tests.yml` (the runner starts the database itself). Every job gets a fresh runner that is deleted afterwards.

## How it is isolated

- **One job per runner.** `supervisor.sh` (Windows, Git Bash) asks GitHub for a single-use JIT runner config, then `run-one.sh` starts a new container for it. The container is removed when the job ends, so nothing carries over.
- **No tokens in WSL.** JIT configs are made on Windows with the owner's `gh` login and passed through the environment. They work for one runner only.
- **No access to the owner's files.** The WSL distro `Ubuntu-24.04` has `[automount] enabled=false` and `[interop] enabled=false` in `/etc/wsl.conf`: no `/mnt/c`, no Windows programs.
- **Unprivileged containers.** `--cap-drop ALL`, `no-new-privileges`, non-root user, no Docker socket, no host mounts, CPU/memory/pid limits.
- **Own database and network per job.** A throwaway `postgres:18-alpine` (tmpfs storage, listening on loopback only) shares its network namespace with the runner on a network created for that job (explicit subnet inside 172.30.0.0/16, checked before the runner starts, so the firewall rules always apply), so `localhost:5432` works, no other job can reach it, and the host port is untouched.
- **Pinned inputs.** Base images by digest; the runner tarball by SHA-256.
- **No access to the owner's machine or network.** Firewall rules in WSL drop new connections from containers to the Windows host, the LAN and private ranges; the internet stays reachable.
- **One job at a time** (fixed in `supervisor.sh`), capped at 5 GB of memory (the WSL VM has 8 GB, shared with Docker Desktop).

Not isolated: internet access, and the shared image cache, which jobs cannot change because they have no Docker socket.

## Set up (once, in WSL as root)

```bash
mkdir -p /opt/nextjob-ci
cat > /opt/nextjob-ci/run-one.sh   # paste run-one.sh, then chmod +x
docker build -t nextjob-runner:1 - < Dockerfile
```

## Run

```bash
bash tooling/ci-runner/supervisor.sh
```

The PC must be on, with the supervisor running, for checks to run.

## Remove

Stop the supervisor, then `docker rmi nextjob-runner:1` in WSL. JIT runners remove themselves from GitHub after their job; idle ones can be deleted under Settings, Actions, Runners.
