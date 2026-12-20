Closes #

## What and why

<!-- One or two lines. -->

## Done when (copy from the issue, tick what is proven)

- [ ]

## Evidence (only what you actually ran)

- [ ] `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm audit:deps`
- [ ] `pnpm verify:secrets`
- [ ] UI: screenshots (en + ar, plus es where copy changed), console clean, axe clean
- [ ] Review by the other vendor; confirmed findings fixed

## Risk tier (`CONSTITUTION.md` §2)

- [ ] T1 (docs / strings / formatting)
- [ ] T2 (feature / fix: typecheck, tests, code review)
- [ ] T3 (security / auth / migration / deps / architecture / billing / CI / deploy): label `human`, rollback plan below; the owner merges

<!-- Rollback: how to revert safely. User-visible copy: en/ar/es keys in the same change. -->
