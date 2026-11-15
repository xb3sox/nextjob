---
name: nextjob-p1-wave-review
description: P1 wave (interview/network/digest/trust) reviewed 2026-11-15 on
  feat/p1-wave-interview-network-trust-loop — findings that later reviewers
  should not re-report once fixed
metadata:
  node_type: memory
  type: project
  originSessionId: sess_subagent_agent_0369b1ef-f0e9-4e49-b071-eeabc05fb655
---

Reviewed the P1 feature wave (branch feat/p1-wave-interview-network-trust-loop, 66 files, +15368) on 2026-11-15: interview-service, network-service, digest-service, computeTrustScore, 6 new Drizzle tables + migration 0018, cron route, web/mobile surfaces.

Key findings reported (verdict: REQUEST-CHANGES):
1. GDPR erasure in privacy-service.ts misses the 6 new tables (interviewStory/interviewSession/networkContact/referralRequest/pushDevice/notificationState); Article 20 export also omits them.
2. db-persistence steps 10/11 lack the notInArray delete for absent rows → deleted contacts/referrals resurrect on rehydrate (steps 7/8 have the pattern).
3. POST /network/referrals/draft mutates referral.outreachDraft without requireDurableSync.
4. Digest cron (runDailyDigest) iterates in-memory listAllUserStores() only — on serverless it sends nothing; sendDigestEmail never wired; lastDigestSentAt not persisted from cron.

**Why:** Branch was under pre-merge review; coordinator split priorities (auth/GDPR/data-integrity first).

**How to apply:** In future reviews of this repo, verify these were fixed rather than re-reporting blindly; if fixed, the patterns to check are the db-persistence "delete absent rows" mirror and the erasure transaction table list. Architecture traits noted as pre-existing (not wave bugs): cold-process reads serve unhydrated empty stores until first mutation; /api/* is the Hono app in the same Next process (apps/web/src/app/api/[...route]/route.ts). Related: [[nextjob-mobile-qa-context]].
