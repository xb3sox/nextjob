---
name: NextJob Design System
description: Pipeline — the four steps of a job search, always on screen
# Light mode of the `pipeline` theme (D-06). Dark values are in the Colors
# section; the theme file lands in packages/ui/shared/src/styles/themes (#482).
colors:
  background: "oklch(0.985 0.002 265)"
  foreground: "oklch(0.2 0.03 265)"
  card: "oklch(1 0 0)"
  card-foreground: "oklch(0.2 0.03 265)"
  sidebar: "oklch(0.97 0.006 265)"
  muted: "oklch(0.95 0.01 265)"
  muted-foreground: "oklch(0.5 0.025 265)"
  border: "oklch(0.91 0.01 265)"
  primary: "oklch(0.48 0.18 268)"
  primary-foreground: "oklch(0.99 0 0)"
  ring: "oklch(0.48 0.18 268)"
  success: "oklch(0.48 0.1 157)"
  warning: "oklch(0.5 0.155 46)"
  destructive: "oklch(0.5 0.2 27)"
typography:
  display:
    fontFamily: "var(--font-sans), Geist, -apple-system, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.03em"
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
  base: "0.65rem"
  sm: "calc(0.65rem - 4px)"
  md: "calc(0.65rem - 2px)"
  lg: "0.65rem"
  xl: "calc(0.65rem + 4px)"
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
    rounded: "{rounded.xl}"
    padding: "16px"
---

## Overview

NextJob's look is **Pipeline** (DECISIONS.md D-06; mockups in `docs/design/directions/c-pipeline.html`). A job search is four steps, **Find → Prep → Apply → Track**, and those steps are the product's navigation: the sidebar groups them with live counts, the landing page shows them on a real product card, and every page says which step it serves. Someone new should be able to name the four steps within five seconds of any screen.

It sits on TurboStarter's defaults on purpose: Base UI primitives through the shadcn `base-vega` style, Geist, OKLCH tokens, a 0.65rem radius, the kit's Sidebar shell. NextJob changes the tokens, not the system.

## Colors

One theme, `pipeline`: neutral surfaces with a slight cool tint (hue 265, chroma ≤ 0.03) and one indigo action colour. People choose light, dark or the system's; palette, radius and font are configuration, not user settings.

Each colour means one thing:

- **Indigo (`primary`, `ring`)**: the one action to take on this screen, and the current step. Never a status, never decoration, never a milestone.
- **Neutrals**: text, surfaces, borders, and neutral badges (milestones such as an interview, counts, tags).
- **Success (moss green)**: done well — verified facts, confirmed submissions, eligible roles, trusted postings.
- **Warning (amber)**: waiting on the candidate — approvals, applications ready to submit, outcomes not known yet, facts to check.
- **Destructive (red)**: failed or blocking — rejected or failed applications, disputed facts, ineligible roles, errors.
- **Outline (no colour)**: in progress or neutral.

| Token                                                                    | Light                                                                         | Dark                                                                         |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| background                                                               | 0.985 0.002 265                                                               | 0.16 0.02 265                                                                |
| foreground                                                               | 0.2 0.03 265                                                                  | 0.96 0.005 265                                                               |
| card                                                                     | 1 0 0                                                                         | 0.2 0.022 265                                                                |
| card-foreground                                                          | = foreground                                                                  | = foreground                                                                 |
| sidebar                                                                  | 0.97 0.006 265                                                                | 0.18 0.02 265                                                                |
| sidebar-foreground                                                       | 0.2 0.03 265                                                                  | 0.96 0.005 265                                                               |
| sidebar-accent (active step background)                                  | 0.94 0.04 268                                                                 | 0.28 0.06 268                                                                |
| sidebar-accent-foreground (active step text and icon)                    | 0.45 0.18 268                                                                 | 0.86 0.08 268                                                                |
| sidebar-primary, sidebar-ring                                            | = primary                                                                     | = primary                                                                    |
| sidebar-primary-foreground                                               | = primary-foreground                                                          | = primary-foreground                                                         |
| sidebar-border                                                           | = border                                                                      | = border                                                                     |
| muted                                                                    | 0.95 0.01 265                                                                 | 0.26 0.025 265                                                               |
| muted-foreground                                                         | 0.5 0.025 265                                                                 | 0.72 0.02 265                                                                |
| border                                                                   | 0.91 0.01 265                                                                 | 0.3 0.025 265                                                                |
| input (field outline, ≥ 3:1 on page and card)                            | 0.62 0.02 265                                                                 | 0.52 0.025 265                                                               |
| popover, popover-foreground                                              | = card, card-foreground                                                       | = card, card-foreground                                                      |
| accent, accent-foreground (hover and focused options)                    | = muted, foreground                                                           | = muted, foreground                                                          |
| secondary, secondary-foreground                                          | = muted, foreground                                                           | = muted, foreground                                                          |
| primary, ring                                                            | 0.48 0.18 268                                                                 | 0.7 0.15 268                                                                 |
| primary-foreground                                                       | 0.99 0 0                                                                      | 0.16 0.03 268                                                                |
| success                                                                  | 0.48 0.1 157                                                                  | 0.696 0.17 162.48                                                            |
| warning                                                                  | 0.5 0.155 46                                                                  | 0.8 0.15 60                                                                  |
| destructive                                                              | 0.5 0.2 27                                                                    | 0.72 0.18 22                                                                 |
| success-, warning-, destructive-foreground (text on a solid status fill) | 0.99 0 0                                                                      | 0.16 0.02 265                                                                |
| chart-1 … chart-5 (one slate ramp, each ≥ 3:1 on page and card)          | 0.28 0.03 265 · 0.38 0.03 265 · 0.48 0.03 265 · 0.56 0.03 265 · 0.62 0.03 265 | 0.88 0.03 265 · 0.8 0.03 265 · 0.72 0.03 265 · 0.64 0.03 265 · 0.58 0.03 265 |

The active step in the sidebar is the one place indigo marks navigation: its row uses `sidebar-accent` (a light indigo tint) with `sidebar-accent-foreground` (indigo) text and icon, and its count badge stays neutral. Hover uses `muted`. `sidebar-accent-foreground` on `sidebar-accent` must reach 4.5:1 in both modes. Implementation note for #484: the vendored `SidebarMenuButton` paints `sidebar-accent` on hover and its built-in count inherits `sidebar-accent-foreground`, so #484 overrides hover on inactive rows to `muted` and renders counts as a neutral `Badge`.

Charts: a series that _is_ a status (claims by verification state, applications by outcome) uses that status colour, or neutral for states with none; several states may share a colour when their labels tell them apart, and every named status keeps its own label and value. Any other series uses the slate ramp: indigo stays reserved for the primary action and the current step (D-06), and brass is gone. Every mark reaches 3:1 against the card, and colour never carries a category alone: each slice or bar has a direct label or a legend entry with its name and value. Only a chart of non-status categories with more categories than the ramp groups the rest as "Other".

Field outlines must reach 3:1 as rendered, in both modes: #482 checks them and replaces opacity overrides that defeat it (the vendored Combobox search field uses `border-input/30`).

Status values are deliberately kept from the `ink` theme (they differ slightly from the mockup's), because their meanings and tints are already tuned. Their contrast must still be proven again: the test checks each palette against its own page and card surfaces, and Pipeline changes those surfaces, so #482 adds the theme file and the test must pass for it. Status badges write their colour as text on a tint of itself (10% in light mode, 20% in dark); every pair must keep 4.5:1 or more over both the page background and cards, and `apps/web/src/lib/test/status-contrast.test.ts` checks it. Body text on `background` and `card`, and `primary-foreground` on `primary`, must also reach 4.5:1.

## Typography

- **Geist (sans)** for everything a person reads in the product and on the marketing site: headings, body, controls, tables, numbers in prose.
- **Geist Mono** for hashes, receipt codes, dates in tables and tabular numbers (`tabular-nums`).
- **No serif in the UI.** Source Serif 4 leaves the web app and marketing site in #482. Exported CV documents are documents, not UI: they keep their own typography, chosen per template.
- **Arabic**: full `dir="rtl"`, logical properties only (`ps-`/`pe-`, `ms-`/`me-`, `start`/`end`), directional icons mirrored (`rtl:rotate-180`). Geist has no Arabic glyphs; the system Arabic face takes over. The wordmark is outlined Geist (paths, not text).

### Type scale

| Role            | Size             | Weight | Line height |
| --------------- | ---------------- | ------ | ----------- |
| Display (hero)  | 30px / 1.875rem  | 700    | 1.1         |
| Page title      | 20px / 1.25rem   | 600    | 1.25        |
| Section title   | 15px / 0.9375rem | 600    | 1.3         |
| Body            | 14px / 0.875rem  | 400    | 1.5         |
| Small, labels   | 13px / 0.8125rem | 500    | 1.4         |
| Caption, badges | 12px / 0.75rem   | 500    | 1.4         |

**12px is the floor.** Nothing a person needs to read is smaller: no `text-[10px]`, no `text-[11px]`, including badges, chart ticks and table meta. Display headings tighten tracking (−0.02 to −0.03em); body text never does.

## Spacing and radius

- Spacing follows the 4px grid: 4, 8, 12, 16, 24, 32. Page gutters are 16px on phones and 20–24px from tablet up; cards pad 16px.
- Radius is TurboStarter's `--radius: 0.65rem` and its derived steps (`sm` −4px, `md` −2px, `lg`, `xl` +4px). Buttons and inputs use `md`, cards `xl`, badges and chips are fully rounded.
- Layouts work at 390px wide with no horizontal page scroll; tables scroll inside their own box.

## Elevation

- Surfaces are separated by `1px solid border`, not shadows. Shadows are at most `shadow-xs`.
- One level of surface: **never nest a card in a card.** Group with spacing, a separator, or a list inside one card.
- Dialogs and sheets use a light backdrop (`bg-black/40`, at most `backdrop-blur-sm`).

## Motion

- Motion explains a change; it never decorates. Use it for: a step completing, an item entering or leaving a list, a sheet or dialog opening, a value updating.
- Durations: 120–150ms for hover and press, 200–250ms for enter and exit, nothing over 300ms. Ease-out for entering, ease-in for leaving.
- Animate `opacity` and `transform` only. No layout-shifting animation, no count-up numbers, no looping or attention-seeking motion, no scroll-jacking.
- `prefers-reduced-motion: reduce` turns every non-essential animation off (opacity changes may stay).

## Components

One component per job. The left column is the job; the right column is the only component that does it. Everything comes from shadcn core (`base-vega`) or a registry listed in `packages/ui/web/components.json`, vendored per DECISIONS.md D-05 into `packages/ui/web/src/components/`. A screen that needs something not on this list adds a row here first; a row marked "vendor on first use" is added with `shadcn add` when the first screen needs it.

| Job                                                      | Component                                                                                                                                                                 | Source                               |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| App shell and navigation                                 | Sidebar (grouped by step, counts as Badge)                                                                                                                                | shadcn core                          |
| Marketing navigation                                     | NavigationMenu                                                                                                                                                            | shadcn core                          |
| Page header (title, one action)                          | project `PageHeader` over Button                                                                                                                                          | project composite (#484)             |
| The four steps                                           | Stepper                                                                                                                                                                   | project composite (D-05)             |
| Primary and secondary actions                            | Button (`default`, `outline`, `ghost`)                                                                                                                                    | shadcn core                          |
| A surface                                                | Card                                                                                                                                                                      | shadcn core                          |
| A row in a list (job, action, fact)                      | Item (vendor on first use)                                                                                                                                                | shadcn core                          |
| Status                                                   | Badge (status variants)                                                                                                                                                   | shadcn core                          |
| Match score                                              | Meter                                                                                                                                                                     | coss                                 |
| Progress toward a total                                  | Progress                                                                                                                                                                  | shadcn core                          |
| Tabular data                                             | Table (DataTable pattern)                                                                                                                                                 | shadcn core                          |
| Switching views of one list                              | Tabs                                                                                                                                                                      | shadcn core                          |
| An on/off filter                                         | Toggle                                                                                                                                                                    | shadcn core                          |
| One of up to 4 filter values, choices always visible     | ToggleGroup                                                                                                                                                               | shadcn core                          |
| One value from 5 or more fixed choices, no search needed | Select                                                                                                                                                                    | shadcn core                          |
| One value from any list that needs search                | Combobox                                                                                                                                                                  | coss                                 |
| Search with an icon or button                            | InputGroup                                                                                                                                                                | shadcn core                          |
| A single-line field                                      | Input                                                                                                                                                                     | shadcn core                          |
| A multi-line field                                       | Textarea                                                                                                                                                                  | shadcn core                          |
| Numbers                                                  | NumberField                                                                                                                                                               | coss                                 |
| Detail without leaving the list                          | Sheet                                                                                                                                                                     | shadcn core                          |
| Confirmation of something irreversible                   | AlertDialog                                                                                                                                                               | shadcn core                          |
| Other modal tasks                                        | Dialog                                                                                                                                                                    | shadcn core                          |
| Feedback after an action                                 | Toast (`toast.tsx`)                                                                                                                                                       | project (vendored)                   |
| Inline notice                                            | Alert                                                                                                                                                                     | shadcn core                          |
| Nothing here yet                                         | Empty                                                                                                                                                                     | shadcn core                          |
| Loading                                                  | Skeleton                                                                                                                                                                  | shadcn core                          |
| History of an application                                | Timeline                                                                                                                                                                  | project composite (D-05)             |
| Keyboard hint                                            | Kbd                                                                                                                                                                       | shadcn core                          |
| Person                                                   | Avatar                                                                                                                                                                    | shadcn core                          |
| Landing hero                                             | `modules/marketing/home/hero.tsx`, composed of Card, Badge, Button                                                                                                        | project composite (exception below)  |
| Pricing                                                  | Home: `PricingTeaser`, an ordered list of plans with inline labels and an outline Button link. `/pricing`: plan cards of Card, Badge, Button (`modules/billing/pricing/`) | project composites (exception below) |
| Charts (only where they answer a question)               | Chart (recharts)                                                                                                                                                          | shadcn core                          |

**Exception (#481): hero and pricing have no registry item.** Checked on 2026-11-29: Magic UI offers only `hero-video-dialog`; coss has no hero or pricing item; Beautiful UI's `plan-compare` and `seat-pricing` need its own `notchset-foundation` theme and its `cta` needs a Pro item; the shadcn studio blocks are not published for the `base-vega` style; Aceternity and Tailark are rejected in D-05. Vendoring any of them would bring a second styling dialect, so both stay project composites of the core items above, at the entry points named in the table. Domain composites (receipt inspector, statement review row, evidence badge) are built the same way, never from new primitives.

## Do's and Don'ts

### Do

- Name the step a screen serves, and keep **one primary action** per screen in indigo.
- Show what needs the person first; history and analytics come after, or on demand.
- Show the exact reason when a job is ineligible or a fact blocks an application.
- Keep verified facts and proposed changes visibly distinct.
- Support keyboard navigation, visible focus rings (`ring`), and correct ARIA on every interactive part.

### Don't (anti-references)

- No neon, no purple-to-pink gradients, no gradient text.
- No glassmorphism or floating glass cards as a default style.
- No decorative charts: a chart must answer a question the person has right now, or it moves off the main path.
- No nested cards, no coloured side-stripe borders on cards.
- No indigo for status or decoration, and no status colour for decoration.
- No stock photography or placeholder testimonials; illustrations are drawn from tokens so they follow the theme and the reading direction.
- Never show an automated action as confirmed without its receipt.
