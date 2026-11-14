---
name: nextjob-mobile-qa-context
description: NextJob mobile (apps/mobile) is in launch-prep QA as of 2026-11-14;
  known findings from a prior reviewer that should not be re-reported
metadata:
  node_type: memory
  type: project
  originSessionId: sess_subagent_agent_246f2930-2589-48bf-9d4e-e52d19980a80
---

NextJob (D:\Projects\Development\Projects\nextjob) mobile app is being QA-audited for store launch (audit run 2026-11-14). The repo is a Turbostarter template not yet rebranded (bundle IDs com.turbostarter.core, scheme turbostarter://) — flagged as P0 launch blocker in my audit.

**Why:** Parallel reviewers are splitting the audit; coordinator explicitly listed another reviewer's findings to avoid duplication.

**How to apply:** When reviewing apps/mobile again, do NOT re-report these already-known findings: hardcoded English in applications-list.tsx / swipe-deck.tsx / job-card.tsx; no I18nManager RTL enablement; applications-list queryFn returning [] on error; swipe stage failure silent; Latin-only fonts; bottom-sheet lacks accessibilityViewIsModal. Go deeper or cover different dimensions instead.
