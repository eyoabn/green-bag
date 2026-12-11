# Green Packaging Ethiopia · Product workflow

**Product-pilot assessment: 85/100.** Product-specific studio/catalog: 22/25; order approvals and tracking: 23/25; verified payments and reporting: 22/25; testing and rollout: 18/25. This is an assessment of the implemented product path, separate from the earlier whole-platform score. The production build, 21 rule/integration tests and 4 phone/desktop browser checks passed. The configured hosted database still needs the product release; live account, file and notification delivery need a staging rehearsal. [See the visual proofs](reviews/2026-12-09/STUDIO_PREVIEWS.png).

## From brief to delivery

1. Open `/design-submission`, or choose a catalog item and **Configure design**. Paper bags use paper, handles, artwork and a gusset; corrugated cartons use three dimensions, flute and closure; safety boxes use a fixed capacity, standard marking and fixed batch size. Boxes are factory-quoted. A shortlist is not an invoice or a stock reservation.
2. **Customer submits.** The owner receives an in-app message linked to `/admin/designs`. A decline includes a reason and lets the customer revise the existing request. The original decision remains in its history.
3. **Owner accepts.** Enter the price, required deposit (up to the full price), lead time, initial station, target completion date and active company payment account. The customer receives the decision and sees transfer instructions in `/dashboard/designs`. Only use bank beneficiaries confirmed by the owner.
4. **Customer transfers and submits proof.** Upload a screenshot or PDF and enter the transfer reference. Submission alone does not release the job. The owner can review from Designs or Payments. Rejection returns a reason and allows another receipt. Verification records the deposit, starts production and sends the customer's notification in the same database transaction.
5. **Factory reports progress.** Advance prepress/tooling → printing and cutting → assembly and quality check → ready. A station, revised ETA or note can also be posted without changing stage. Both portals read the same history; dates of reported events are shown in Addis Ababa time. This is staff-reported tracking. The customer chooses pickup or delivery before the normal final handoff.
6. **Ready for delivery requests the remaining balance.** For a 25,000 ETB job with a 10,000 ETB verified deposit, the customer receives one in-app request for 15,000 ETB with a link to the receipt form. The order and both desks show the same verified figures. Paid-in-full jobs get no payment request; a pending final receipt gets a review notice; missing historical payment evidence requires reconciliation. Choosing a delivery method does not mark anything paid. Only finance verification credits the balance, and a later stage correction does not issue another bill.

## Upgrade an existing installation

Use your existing Greenwork/Supabase baseline with the December 2 hardening migrations. Use a backed-up **staging** project first. `DIRECT_URL`/`DATABASE_URL`, the public Supabase URL and keys must point to the same intended project. `DIRECT_URL` should use the direct/session connection, not transaction pooling for schema management.

```sh
npm run products:db                  # read-only compatibility check
npm run products:db -- --apply       # apply the four product migrations, in one transaction
npm run products:db                  # confirm required fields are ready
```

The updater records applied versions and reloads PostgREST's schema cache. It does not seed or reset records. It imports historical receipts only where verification evidence and a known amount exist; reconcile other historical records against bank statements. Existing products default to paper bags: classify actual cartons and safety boxes in `/admin/products` and mark client work showcase-only. The demo reset is restricted to disposable loopback databases.

Supabase connections use certificate verification and the provider's public root CA. Set `PG_SSL_CA` if the target environment uses a different trusted CA. Replace the database password previously committed in maintenance scripts and update the deployment secrets; changing source files does not revoke the old password.

## Rehearse the release

```sh
npm run test:products       # state rules + an isolated, in-memory PostgreSQL factory job
npm run build
npm run test:product-ui     # phone and desktop studio with test API responses
```

For a hosted rehearsal use two dedicated test accounts, one customer and one owner. Submit a brief, return a revision, quote it, reject a receipt once, then approve its replacement from Payments. Keep both portals open; publish a station/ETA change and verify the customer receives it without reloading. Check the actual uploaded PDF/image and final balance before inviting paying customers. The automated tests do not exercise the hosted authentication, storage or Realtime services end to end.
