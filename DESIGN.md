---
name: NextJob Design System
description: Editorial, high-contrast, verified career workspace
# Light mode of the shipped `ink` theme. Source of truth:
# packages/ui/shared/src/styles/themes/colors/ink.ts (dark values there).
colors:
  primary: "oklch(0.22 0.025 260)"
  primary-foreground: "oklch(0.975 0.004 95)"
  background: "oklch(0.975 0.004 95)"
  foreground: "oklch(0.22 0.025 260)"
  muted: "oklch(0.945 0.006 260)"
  muted-foreground: "oklch(0.5 0.02 260)"
  card: "oklch(0.985 0.003 95)"
  card-foreground: "oklch(0.22 0.025 260)"
  border: "oklch(0.915 0.006 260)"
  brand-brass: "oklch(0.66 0.1 78)"
  success: "oklch(0.48 0.1 157)"
  warning: "oklch(0.5 0.155 46)"
  destructive: "oklch(0.5 0.2 27)"
typography:
  display:
    fontFamily: "var(--font-serif), Source Serif 4, Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  sans:
    fontFamily: "var(--font-sans), Geist, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  mono:
    fontFamily: "var(--font-mono), Geist Mono, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  card-surface:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

## Overview

NextJob employs a calm, high-contrast editorial design language termed "Ink & Paper". It prioritizes reading clarity, verifiable evidence, and actionability over decorative animations or analytics noise. Interfaces serve the candidate through dense, structured layouts, crisp typography, and semantic verification cues.

## Colors

NextJob ships one brand, the `ink` theme: ink on warm paper in light mode, warm paper on ink-night in dark mode, with brass as the brand accent. Palette, radius and font are configuration, not user settings; people choose only light, dark or the system's (M4a).

Each color means one thing:

- **Ink / Paper**: text and surfaces. Neutrals are tinted slightly toward slate (ink) and warm grey (paper).
- **Brass (`secondary`)**: the brand accent and milestones worth noticing (an interview). Never a status.
- **Success (moss green)**: done well: verified facts, re-verified receipts, confirmed submissions, eligible roles, trusted postings.
- **Warning (amber, more orange and more saturated than brass)**: waiting on the candidate: approvals, applications ready to submit, submissions whose outcome is unknown, claims to review, eligibility not known yet, postings worth a look.
- **Destructive (red)**: it failed or blocks: rejected or failed applications, disputed claims, ineligible roles, flagged postings, errors.
- **Outline (no color)**: in progress or neutral.

Status values in the `ink` theme (OKLCH). Every palette shares the warning, light-mode success and destructive values; dark-mode success differs per palette (see its file):

| Token       | Light        | Dark              |
| ----------- | ------------ | ----------------- |
| success     | 0.48 0.1 157 | 0.696 0.17 162.48 |
| warning     | 0.5 0.155 46 | 0.8 0.15 60       |
| destructive | 0.5 0.2 27   | 0.72 0.18 22      |

Status badges write their color as text on a tint of itself (10% in light mode, 20% in dark). Every palette must keep those at 4.5:1 or more over both the page background and cards; `apps/web/src/lib/test/status-contrast.test.ts` checks it.

## Typography

- **Sans (`Geist`)**: Used for all UI controls, data tables, metrics, navigation, and body copy.
- **Editorial Display (`Source Serif 4`)**: Reserved for document titles and CV headings. Marketing and app chrome are all-sans (Geist) by decision (Nov 2026): the serif no longer appears on marketing surfaces.
- **Monospace (`Geist Mono`)**: Used for SHA-256 hashes, submission receipt codes, dates, and tabular numbers.
- **Arabic Typography**: Full native directionality (`dir="rtl"`) with natural line heights and aligned text flows. Use logical properties (`ps-`/`pe-`, `ms-`/`me-`, `start`/`end`) and mirror directional icons (`rtl:rotate-180`). The wordmark is outlined Geist (paths, not text), so it renders the same in either direction and on every platform; regenerate it from the font rather than typing text into the SVG.

## Elevation

- Flat, tactile borders (`1px solid {colors.border}`) define surface boundaries.
- Shadows are ultra-subtle (`shadow-xs` / `shadow-2xs`), avoiding floating card clichés.
- High-contrast modals and dialogs use clean borders with minimal backdrop dimming (`backdrop-blur-sm`).

## Components

- **Metric Cards**: Minimal horizontal rhythm, single key number, secondary status context. Never nested.
- **Evidence Pill**: Compact badge indicating claim verification state (`verified`, `pending_review`, `unverified`).
- **Cryptographic Receipt Inspector**: Monospaced fingerprint viewer displaying payload SHA-256 and proof verification.
- **Statement Review Row**: Interactive sentence-level diff allowing single-click accept, edit, or reject.

## Do's and Don'ts

### Do:

- Keep the primary action immediately apparent on every screen.
- Provide clear visual distinction between verified facts and proposed updates.
- Display exact reason codes when an opportunity is deemed ineligible.
- Support full keyboard navigation and accessible ARIA attributes across all interactive components.

### Don't:

- Never use decorative side-stripe colored borders on cards.
- Never use gradient text or floating glassmorphism as a default style.
- Never nest cards within cards.
- Never present automated actions as confirmed without verifying backend cryptographic receipts.
- Never use brass (`secondary`) to mean a status, or a status color for decoration.
- Never use stock photography: brand panels are drawn from tokens so they follow the theme and the reading direction.
