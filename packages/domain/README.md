# @bizni/domain

Platform-independent Bizni business rules.

This package is the first extraction boundary for the Windows, Android, and LAN editions. It must remain free of Next.js, React, Supabase, browser storage, Electron, Capacitor, and database-driver imports.

## Current scope

- Integer Rupiah and milli-quantity arithmetic.
- Shared sale pricing, discount, tax, and tier selection.
- Permission catalogue and pure permission checks.

The source was ported from the existing SaaS implementation without changing its runtime behavior. Keep the SaaS modules in place until parity tests compare both implementations. New platform code should import this package rather than reimplement these rules.

## Validation

The tests use the repository's existing Vitest installation. Run:

```sh
npx vitest run packages/domain/src
npx tsc --noEmit -p packages/domain/tsconfig.json
```

## Rules

1. No framework or platform dependencies.
2. No database or network access.
3. Monetary values are integer Rupiah.
4. Quantities have at most three decimal places.
5. Changes to pricing must be checked against the original SaaS tests and database transaction rules.
