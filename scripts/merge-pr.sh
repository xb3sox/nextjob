#!/usr/bin/env bash
# GitHub Free private repos have no branch protection, no rulesets, and no
# required status checks. This script is the gate: every check named in
# .gate-checks must exist AND be green on the exact PR head commit.
# A missing check is a failure, never a pass.
set -euo pipefail

cd "$(dirname "$0")/.."

[[ -f .gate-checks ]] || { echo "REFUSE: .gate-checks missing" >&2; exit 2; }
mapfile -t REQUIRED < <(grep -vE '^\s*(#|$)' .gate-checks)

pr="${1:-}"
[[ -n "$pr" ]] || { echo "usage: $0 <pr-number> [--policy-ok]" >&2; exit 2; }
policy_ok="${2:-}"

repo="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
sha="$(gh pr view "$pr" --json headRefOid -q .headRefOid)"
draft="$(gh pr view "$pr" --json isDraft -q .isDraft)"
mergeable="$(gh pr view "$pr" --json mergeable -q .mergeable)"

echo "repo:      $repo"
echo "pr:        #$pr"
echo "head:      $sha"
echo "mergeable: $mergeable"

[[ "$draft" == "false" ]] || { echo "REFUSE: PR is a draft" >&2; exit 1; }
[[ "$mergeable" == "MERGEABLE" ]] || { echo "REFUSE: mergeable=$mergeable" >&2; exit 1; }

# A PR runs CI with its own workflows and gate files, so it can weaken the
# checks it is judged by. Changes to them need an explicit owner review.
policy="$(gh pr diff "$pr" --name-only | grep -E '^(\.github/|\.gitleaksignore$|\.gitleaks\.toml$|\.gate-checks$|scripts/merge-pr\.sh$|tooling/scripts/src/agent-guard|\.claude/settings\.json$|lefthook\.yml$|tooling/ci-runner/)' || true)"
if [[ -n "$policy" && "$policy_ok" != "--policy-ok" ]]; then
  echo "REFUSE: this PR changes gate policy files:" >&2
  echo "$policy" >&2
  echo "Review those changes, then re-run: $0 $pr --policy-ok" >&2
  exit 1
fi

# Strict mode: branch must contain current main, so checks ran on what lands.
base_sha="$(gh api "repos/$repo/branches/main" --jq .commit.sha)"
behind="$(gh api "repos/$repo/compare/$base_sha...$sha" --jq .behind_by)"
[[ "$behind" == "0" ]] || { echo "REFUSE: branch is $behind commit(s) behind main; rebase or merge main first" >&2; exit 1; }

runs="$(gh api --paginate "repos/$repo/commits/$sha/check-runs" \
  --jq '.check_runs[] | "\(.name)\t\(.conclusion)"')"

fail=0
for name in "${REQUIRED[@]}"; do
  conclusion="$(awk -F'\t' -v n="$name" '$1==n {print $2}' <<<"$runs" | tail -1)"
  if [[ -z "$conclusion" ]]; then
    echo "MISSING: $name" >&2
    fail=1
  elif [[ "$conclusion" != "success" ]]; then
    echo "FAILED:  $name -> $conclusion" >&2
    fail=1
  else
    echo "ok:      $name"
  fi
done

# Any other non-green check also blocks, even if it is not on the list.
other_bad="$(awk -F'\t' '$2!="success" && $2!="skipped" && $2!="neutral" {print $1" -> "$2}' <<<"$runs")"
if [[ -n "$other_bad" ]]; then
  echo "REFUSE: non-green checks present:" >&2
  echo "$other_bad" >&2
  fail=1
fi

[[ "$fail" -eq 0 ]] || { echo "REFUSE: checks not satisfied" >&2; exit 1; }

# main may have moved while the checks were read (another merge). The merge
# API cannot pin the base, so re-check as late as possible and run merges
# one at a time.
[[ "$(gh api "repos/$repo/branches/main" --jq .commit.sha)" == "$base_sha" ]] ||
  { echo "REFUSE: main moved during the checks; re-run after CI on the updated branch" >&2; exit 1; }

gh pr merge "$pr" --squash --delete-branch --match-head-commit "$sha"
echo "merged: #$pr -> main (squash)"

git checkout main >/dev/null 2>&1 || true
git pull --ff-only >/dev/null 2>&1 || true
git log --oneline -1
