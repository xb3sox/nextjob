#!/usr/bin/env bash
# Runs on the Windows host (Git Bash). Keeps one throwaway runner waiting.
# Each loop asks GitHub for a single-use JIT runner config with the owner's
# gh login, hands it to WSL through the environment (never a file or an
# argument), and waits for that one job to finish. No token is stored in WSL.
# One job at a time, by design: the WSL VM has 8 GB, shared with Docker
# Desktop, and run-one.sh assumes a single job per host.
set -uo pipefail

readonly REPO="xb3sox/nextjob"
readonly DISTRO="Ubuntu-24.04"

while true; do
  name="nj-eph-$(date +%s)"
  jit="$(gh api -X POST "repos/$REPO/actions/runners/generate-jitconfig" \
    -f name="$name" -F runner_group_id=1 -f work_folder=_work \
    -f 'labels[]=self-hosted' -f 'labels[]=linux' -f 'labels[]=nextjob' \
    --jq .encoded_jit_config 2>/dev/null)" || { sleep 30; continue; }
  echo "$(date -Is) $name waiting for a job"
  # MSYS_NO_PATHCONV stops Git Bash rewriting /opt/... into a Windows path.
  JIT="$jit" WSLENV="JIT" MSYS_NO_PATHCONV=1 wsl.exe -d "$DISTRO" -u root -- /opt/nextjob-ci/run-one.sh \
    >>"${LOG:-/dev/null}" 2>&1
  echo "$(date -Is) $name finished"
  sleep 2
done
