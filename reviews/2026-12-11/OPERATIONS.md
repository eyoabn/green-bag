# Operations repair · 11 December 2026

The connected database was behind the application: order references, catalog/design fields, the product payment ledger and the private recovery table were missing. The operations release was rehearsed with rollback, then applied in one transaction. All seven schema checks passed. The existing five orders and five enrollments remained present.

Overview and Payments now use the same receipt selection. A customer’s replacement file invalidates a stale tuition decision. A decision, its customer notification and its audit record commit together. New bookings keep their agreed tuition when a class price changes. Three older approved tuition records have no recorded amount or verification date; the dashboard identifies them and excludes them from cleared revenue pending reconciliation.

**Checks:** `npm run operations:db` checks schema readiness; `npm run operations:check` (Node 22.13+ or 24) runs the actual overview and queue queries in a read-only transaction and compares their counts. Both passed on the configured database. `npm run test:products` exercises writes on disposable PostgreSQL; `npm run test:desks` exercises rejection, replacement, approval and customer feedback on desktop and phone with fixture responses.

**Rollout:** Deploy the updated Next.js application. Supabase Auth returned `401 Invalid API key` for the configured staff-provisioning credential. Set a valid `SUPABASE_SERVICE_ROLE_KEY` on the server; Overview and Payments use the PostgreSQL connection independently of that key. Recovery email delivery still depends on the site URL, redirect and mail settings in the [deployment guide](../../VERCEL_DEPLOY.md#password-recovery-rollout).

[Restored 360° homepage preview](green-turntable.webp). The stage rotates slowly, supports drag and pause, and respects reduced motion. Only the model stage uses the new green backdrop.
