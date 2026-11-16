<!-- Risk tier per CONSTITUTION.md §2. T3 changes need explicit user approval BEFORE implementation. -->

## Risk tier

- [ ] T1 (docs / strings / formatting)
- [ ] T2 (feature / fix — typecheck + tests + code-reviewer required)
- [ ] T3 (security / auth / migration / deps / architecture — approval + rollback plan attached)

## Verification (commands actually run — do not check what you did not run)

- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm verify:secrets`

## Change notes

- **User-visible changes:** en/ar/es translation keys added in the same change? (see `.cursor/rules/i18n-translator.mdc`)
- **Schema changes:** migration generated via `db:generate`, `db:check` green, additive only, rollback documented per `TURBOSTARTER_INTEGRATION.md`
- **Security surface:** auth gate on new routes (`enforceAuth`/`enforceAdmin`), webhook HMAC fail-closed, no secrets in code
- **Rollback:** how to revert this safely if it breaks production
