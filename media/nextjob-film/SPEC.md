# NextJob film: one application, from a verified claim to a receipt

**Idea:** the AI drafts, the candidate decides; nothing is sent without approval, and every sent application leaves a receipt that can be re-verified.
**Length:** 30 s, 1920×1080, 30 fps, silent (for a landing-page player with its own captions and transcript). Plays with controls in a dialog; never autoplays with sound.
**Source of truth:** the copy on screen is the site's own demo copy (`marketing.json` `hero.demo` and `flow.visual`), so the film and the page never disagree. Everything is sample data and the film says so in its last two seconds.

## Look (Ink & Paper)

- Ground `#f7f7f4` paper, text `#141b26` ink, card `#fbfaf8`, border `#e1e3e7`, muted `#5d646f`, brass `#b48a46` (accent, used once per scene at most), moss `#1e6e46` (verified), amber `#a63d00` (waiting).
- Type: Inter 700 for statements, Inter 400 for supporting text, JetBrains Mono for the step number and the digest. Sizes: statement 72 px, claim 46 px, supporting 28 px, mono label 24 px.
- Banned: gradients, glow, glass, drop-shadow stacks, neon, bouncing, any decorative motion, stock music, emoji, icons in circles, three-cards-in-a-row.
- Motion: one move per beat, power3.out, 0.5 s, 24 px travel at most. No loops.

## Shots (frame = s × 30)

| #   | Time      | Beat       | On screen                                                                                                                                                                                               |
| --- | --------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | 0.0–3.5   | Title      | "From your resume to a receipt." small mono "NextJob · one example"                                                                                                                                     |
| 1   | 3.5–9.5   | 01 Verify  | claim card "Cut deployment rollbacks 38% by moving staging migrations to AWS", source "2024 performance review, confirmed by you", moss pill "Verified" lands at 3.0 s into the scene                   |
| 2   | 9.5–15.5  | 02 Tailor  | generic line struck through; the verified line takes its place with "38%" and "AWS" underlined in brass; stamp "Every line traces to a verified claim"                                                  |
| 3   | 15.5–22.0 | 03 Approve | three rows (tailored resume, answers to 4 screening questions, cover letter), amber "Waiting for your approval", the button "Approve and submit" is pressed and the status turns moss "Approved by you" |
| 4   | 22.0–28.0 | 04 Receipt | rows: application, sent time, SHA-256 digest; "Receipt saved, re-verifiable"                                                                                                                            |
| 5   | 28.0–30.0 | Close      | "You approve every application." and mono "Sample data. Nothing is sent without you."                                                                                                                   |

## Safe areas

Content stays inside the 90% action-safe box (1728×972) and text inside 80% (1536×864). Statements never exceed 12 words.
