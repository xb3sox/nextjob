---
target: landing page
total_score: 22
p0_count: 1
p1_count: 3
timestamp: 2026-11-20T23-55-50Z
slug: apps-web-src-app-locale-marketing-page-tsx
---
## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 1 | Footer always says "Systems degraded": it fetches /api/status, admin-only since #353 |
| 2 | Match System / Real World | 2 | "FIG. 01", "Entry 03", "12 states, human-gated", SHA-256 up front: insider jargon |
| 3 | User Control and Freedom | 3 | Cookie banner covers a third of the hero at 1440 and most of the first screen at 390 |
| 4 | Consistency and Standards | 1 | Two container widths (platforms strip and pipeline band are wider than every other section); brass used as a status in the hero |
| 5 | Error Prevention | 3 | n/a for a marketing page |
| 6 | Recognition Rather Than Recall | 3 | Navigation is clear |
| 7 | Flexibility and Efficiency | 2 | No skip link; the no-signup fit preview, the best demo, is not linked from the homepage |
| 8 | Aesthetic and Minimalist Design | 1 | 9 sections, a mono kicker on every one, a mostly empty bento card, zero imagery of the real product |
| 9 | Error Recovery | 3 | n/a |
| 10 | Help and Documentation | 3 | FAQ answers the real objections |
| **Total** | | **22/40** | **Needs significant work** |

## Anti-Patterns Verdict

Reads as AI-made. It sits squarely in the saturated editorial-typographic lane: a mono kicker with a rule above every heading ("Entry 03: The pipeline"), "FIG. 01" labels, ruled tables, hairline grids, and almost no imagery. Every section has the same skeleton: kicker, big tight sans headline, grey paragraph, hairline box. The hero-metric template appears in the proof strip (12 / SHA-256 / 3 / 4). The bento grid is an identical-card grid with one oversized, mostly empty cell. Deterministic scan unavailable (bundled detector missing from the skill install); browser evidence used instead.

## Overall Impression

The trust story is right and the hero receipt artifact is a good idea, but the page never shows the product. It describes guarantees in tables and labels instead of letting a visitor watch a claim get verified, a statement tailored, and a receipt issued. It is long, flat in rhythm, and visibly misaligned. The single biggest opportunity: make the hero a live, animated walk through the real flow (claim, tailor, approve, receipt) and cut the page to the sections that carry a decision.

## What's Working

- The submission-receipt artifact in the hero: a concrete object that embodies the promise (verified, approved, hashed).
- Honest, specific copy in places ("Nothing goes out without your approval", the FAQ questions are the real objections).
- Bilingual intent is visible (Arabic in the RTL persona card, language strip).

## Priority Issues

- [P0] The page says the service is down. Footer StatusIndicator fetches /api/status/api/metrics, which #353 made admin-only, so every visitor sees a red "Systems degraded". Fix: read the public /api/health instead (or drop the indicator from marketing). Command: harden.
- [P1] Layout misalignment. Platforms strip and the pipeline band use `sm:container` (wider) while every other section is clamped to max-w-6xl, so their content starts at a different x and the pipeline sits flush left at 1440. The cream band also flips the page into light mode mid-scroll. Fix: one shared content width token for every section; keep the inverted act but align it. Command: layout.
- [P1] No product imagery and no motion story. 0 images, decorative SVG only; the bento's largest cell is mostly empty (content-center in a 2-row span). Fix: real product UI captured from the app (claims ledger, diff review, approval, receipt) in a scroll-driven sequence; HyperFrames for a short product film. Command: bolder, animate.
- [P1] Too long, one rhythm. 9 sections after the hero with identical kicker/heading/paragraph/box structure. Fix: hero, show-the-flow, guarantees, plans with prices, FAQ, close; fold platforms into the hero proof and personas into the flow. Command: distill, layout.
- [P2] Conversion gaps: pricing teaser hides prices; the no-signup preview is not offered; "proof" numbers are static claims. Fix: show starting prices; add "Try it on a job post" as the secondary CTA; replace the stat strip with checkable statements. Command: clarify.

## Persona Red Flags

- Jordan (first-time job seeker): lands on "Built on verifiable guarantees", "FIG. 01", "SHA-256 receipts"; must sign up before seeing what NextJob does with their resume; pricing teaser has no numbers.
- Sam (accessibility user): no skip link; sticky header on every page; low-contrast 11px mono labels across the page.
- Layla (Arabic-first candidate): RTL is supported, but the persona and copy treat Arabic as a feature line, not the experience; check the Arabic hero screenshot for mixed-direction digests.

## Minor Observations

- Hero headline is 50px at 1440: small for a brand hero; the type scale is flat between section titles and the hero.
- Wax-seal "N" floats (home-float animation) for no reason.
- Final CTA repeats the hero almost verbatim.
- Cookie banner is large and placed over the hero copy on first visit.

## Questions to Consider

- What if the hero were the product, mid-action, rather than a description of it?
- Does a candidate need to read the word SHA-256 before they trust you?
- What would this page look like with half the sections and twice the visual evidence?
