---
name: project-nextjob-rebrand
description: Mobile rebrand TurboStarter→NextJob landed 2026-11-14; known
  follow-ups (google-services.json, checkout URL, EAS ids) and parallel API work
metadata:
  node_type: memory
  type: project
  originSessionId: sess_subagent_agent_1bfc43c7-78e9-4a05-a484-c5ad274b7ff1
---

The mobile app was rebranded TurboStarter → NextJob on 2026-11-14 (app.config.ts name/slug/scheme/bundle IDs, auth cookiePrefix mobile+server, `nextjob://` trusted origin). QA fixes for the NextJob screens (swipe deck, applications, dashboard) landed the same day.

**Why:** The monorepo is the "NextJob" product; store identity and auth identity had to match before store submission.

**How to apply / open follow-ups that out of repo edits cannot fix:**
- `apps/mobile/google-services.json` still has `package_name: com.turbostarter.core` while `android.package` is now `com.nextjob.app` — Android builds with google-services will fail until a new Firebase config is generated.
- `apps/mobile/src/app/dashboard/organization/settings/index.tsx` still links a `turbostarter.lemonsqueezy.com` checkout URL (live payment link — needs the real NextJob URL from billing owner).
- EAS projectId / updates URL are unchanged (account-bound, EAS dashboard work).
- Cookie prefix change logs out existing mobile users on upgrade (expected).
- Parallel agents were working in `packages/api` (e.g. GET /today now returns `metrics.appliedTodayCount`) and `apps/extension` (their in-flight refactor broke extension postinstall `wxt prepare` in this env). Never touch those paths from mobile tasks; see [[shared-monorepo-working-tree-cautions]].
