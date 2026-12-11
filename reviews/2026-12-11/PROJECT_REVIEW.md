# Greenwork project review · 11 December 2026

**Later that day:** the database release and admin/customer workflow repairs described in [Operations repair](OPERATIONS.md) supersede the schema gaps in this review. [Current desktop homepage](green-turntable.webp).

**Overall: 78/100.** The strongest journey is commissioning packaging: the customer and factory can carry one job from a brief through a revised quote, payment review, production, delivery and balance settlement. Recovery now keeps the approving administrator and the recipient separate. The biggest gap is getting the tested software and the hosted services onto the same release.

[Desktop storefront](home-desktop.webp) · [Phone storefront](home-phone.webp) · [Original-size banner](../../public/images/workshop-share.jpg)

| Area | Score | Evidence |
|---|---:|---|
| Business fit | 18/20 | Distinct paper-bag, corrugated-carton and safety-box briefs, customer and factory desks, and an academy with staff roles. |
| Customer experience and identity | 14/15 | The actual factory sign and traced emblem are readable on both tested screen sizes. The account screens share the mark and omit personal navigation. Some storefront and account text still lacks an Amharic version. |
| Orders, payments and production | 20/25 | The isolated database test reconciled deposit, rejected proof, replacement proof, delivery and separate balance. A read-only check found that the configured database lacks `public.product_payments`, which the owner’s revenue query needs. |
| Academy and staff operations | 9/15 | Scheduling, rosters and host controls exist. A failed schedule fetch can look like an empty calendar (`src/app/learn/schedule/page.tsx`); historical academy revenue uses the current class price (`src/app/api/admin/stats/route.ts`). Live video was not rehearsed in this review. |
| Account protection and deployment | 9/15 | Recovery checks the active account, its mailbox, a single-use email code and a server-held verifier. Wrong, used and expired links were refused. The configured database has the request queue but not the new private recovery table. The canonical site URL is unset in this checkout; hosted SMTP delivery was not exercised. |
| Engineering and verification | 8/10 | Production build and TypeScript passed. Lint: zero errors, 506 warnings. Regression coverage includes real SQL and phone/desktop Chromium; identity delivery and payment integrations still warrant a staging run. |
| **Total** | **78/100** | Weighted assessment of the whole platform. |

## What was exercised

- `npm run test:products`: 21 tests passed, including a cross-role manufacturing and settlement workflow against disposable PostgreSQL.
- `npm run test:recovery`: 4 tests reported passed. Real handlers and SQL, a fixture mail/Auth provider, separate admin and customer identities, dispatch failure, password-policy retry, inactive account, reissue, expiry and replay. No real customer password was changed.
- `npm run test:product-ui`: 8 browser checks passed across 360×780 and 1440×900. The full banner fit both widths. Recovery requested no account profile, submitted no sign-in cookies, and ended at an explicit sign-in screen. Browser API responses in these checks are fixtures.

## Next release priorities

1. Follow the [recovery rollout](../../VERCEL_DEPLOY.md#password-recovery-rollout) on the intended deployment. Receive one actual email at a dedicated customer mailbox and confirm the customer can sign in with the new password while the approving admin account is unaffected.
2. Rehearse the [product database upgrade](../../PRODUCT_WORKFLOW.md#upgrade-an-existing-installation) and reconcile a sample order against a verified receipt before relying on the owner’s totals.
3. Give the academy calendar an explicit load-error state, store tuition at booking, and rehearse a paid class with an instructor and a student.
