---
name: oxlint-react-compiler-rules
description: Repo oxlint enforces React Compiler rules that reject sync setState
  in effects and setState inside .then() callbacks; use derive-in-render +
  async/await in effects
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_subagent_agent_ffdcfe7c-10b3-40ed-bb8c-59843bc64a6c
---

In apps/web, oxlint's React Compiler rules fail on: (1) calling `setState` synchronously inside `useEffect` (react/set-state-in-effect), (2) `setState` inside `.then()` callbacks (promise/no-callback-in-promise, promise/always-return), (3) effects whose deps don't exactly match referenced values (react/exhaustive-effect-dependencies flags "extra" deps).

**Why:** `pnpm lint` runs React Compiler-based rules over apps/web; existing code that passes uses async functions awaited inside effects, or state derived during render instead of effect-reset state.

**How to apply:** When a client island needs fetch-on-param-change + stale-state reset, derive the active value during render (e.g. `record[paramId] ?? null` from a Record state, or keying a result object by the selected id and comparing in render) instead of a reset effect. Inside effects, define an inner `async` function, `await` the fetch, guard with abort/mount flags after each `await`, and call setState only after awaits. Verified passing with tsc --noEmit, pnpm lint, and pnpm --filter web build (2026-11-14, nextjob P0 UI tasks).
