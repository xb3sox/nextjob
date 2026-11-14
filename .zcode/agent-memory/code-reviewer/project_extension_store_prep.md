---
name: project-extension-store-prep
description: NextJob extension (apps/extension) is being prepped for Chrome Web
  Store submission; 2026-11-14 QA audit found two structural blockers
metadata:
  node_type: memory
  type: project
  originSessionId: sess_subagent_agent_b21afee1-4e55-4662-bd29-54eab149bbaf
---

NextJob browser extension is being prepared for Chrome Web Store / AMO submission (as of 2026-11-14). QA audit identified two structural blockers:

1. Build artifacts (build/chrome-mv3, build/firefox-mv2) inline `http://localhost:3000` as the API base URL with `http://localhost/*` in host_permissions — VITE_PUBLIC_API_URL was unset at build time.
2. Content script fetches the API directly from ATS page contexts; MV3 page-CORS (API cors allowlist only trusts chrome-extension:// + web origins, packages/api/src/index.ts) + SameSite=Lax session cookie (packages/auth/src/server.ts only overrides the OAuth `state` cookie to SameSite=None) means content-script fetches fail in production. Fix pattern: relay fetches through the background service worker.

**Why:** Extension must pass store review; permissions, disclosures, and working API integration are submission gates.
**How to apply:** Future extension work should prioritize the background-fetch relay for content-script API calls, env-driven build config, and removing scaffold entrypoints (newtab override, devtools, tabs, options stub) before store submission. The kill-switch (`automationPaused`) is server-enforced via dailyApplicationCap — pause/resume currently mutates the user's cap (resume force-sets it to 15).
