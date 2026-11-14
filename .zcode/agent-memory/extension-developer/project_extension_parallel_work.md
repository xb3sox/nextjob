---
name: extension-parallel-work
description: Extension P0 work (2026-11-14) calls two backend endpoints added in
  parallel — capture and autopilot tick
metadata:
  node_type: memory
  type: project
  originSessionId: sess_subagent_agent_2e09b8a3-3452-4b7c-a794-bb99a630d4c9
---

As of 2026-11-14, the extension (P0 work) calls two NextJob API endpoints that the backend team was adding in parallel, not yet present in `packages/api/src/modules/nextjob/router.ts` at the time:

- `POST /api/nextjob/jobs/capture` (body `{ url, title, text }`, returns job with fit; 401 if not signed in) — called from content script "Save to NextJob" button.
- `POST /api/nextjob/autopilot/tick` (empty body, cookie auth) — called from background worker every 4h via `browser.alarms`.

**Why:** Backend and extension P0 work ran concurrently; the extension side was expected to ship first.
**How to apply:** If these endpoints 404 or fail in testing, check `packages/api/src/modules/nextjob/router.ts` before assuming an extension bug. If the backend landed with a different response shape than `{ isDuplicate?: boolean }` for capture, the content script's save handler may need a small update.

Related: [[extension-build-env]]
