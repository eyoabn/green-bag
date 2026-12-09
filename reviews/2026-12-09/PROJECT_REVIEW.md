# Greenwork project review — Green Packaging Ethiopia

**አረንጓዴ የወረቀት ዉጤቶች ማምረቻ · 9 December 2026 · Reviewed commit `8e616dc`**

**Baseline review:** the findings below describe the revision above. For the subsequent product-flow implementation, verification and outstanding hosted rollout, see [Product workflow](../../PRODUCT_WORKFLOW.md).

**Overall: 60/100.** Present the storefront and paper-bag design concept tomorrow. Seek agreement on a pilot before taking customer payments. The main weakness is at the handoff between customer, finance and factory: the same deposit can look verified to one person and pending to another, and the dashboard can lose the sale altogether at delivery.

The [one-page owner brief](OWNER_BRIEF.md) is designed for the meeting. This document is the technical handover. It evaluates the build against `SPEC.md` and the additional packaging lines implemented in the current code. The owner's answers may change which features belong in the first release.

## Scorecard

| Area | Points | Basis |
|---|---:|---|
| Fit to the business and scope | 18/20 | Stock sales, made-to-order manufacturing, paid workshops, and separate customer, teacher and owner journeys. The quote, deposit and lead-time steps fit a manufacturer particularly well. |
| Customer experience and company identity | 11/15 | The mobile storefront and cart worked. Inconsistent branding, partial Amharic and misleading box estimates undermine trust. |
| Orders, money and production records | 12/25 | Stock locking, price snapshots, rejection reasons and stage history are good foundations. Deposits, balances, approval and reporting do not reconcile. |
| Academy and staff operations | 8/15 | Sessions, rosters, seat reservation and presenter/viewer roles exist. The schedule failed in the tested build; capacity and approval rules differ by entry point. |
| Data protection and deployment | 4/15 | Private uploads and access checks are implemented. A tracked database password, a destructive setup step and missing database changes block release. |
| Engineering and verification | 7/10 | Build, type checking and 19 rule tests pass. The tests in continuous integration do not exercise the business journeys; several screens silently hide server errors. |
| **Total** | **60/100** | A weighted product assessment, not a test pass rate. |

## What was verified

| Check | Evidence on 9 December |
|---|---|
| Local production build | `npm run build` succeeded with Next.js 16.4.6; 66 static entries generated. `npm run typecheck` passed. The repository contains 41 page modules including redirects and 37 API route modules. |
| Tests and lint | `node --test tests/unit/order-workflow.test.mjs`: **19 passed, 0 failed**. `npm run lint`: **0 errors, 543 warnings**. `npm audit`: **0 known dependency advisories reported**. Most important defects below are business behavior, not compilation errors. |
| Real browser, guest journeys | Chromium at **360×780** and **1440×900**: homepage, nine-item catalog, product detail, add-to-cart, populated checkout, design studio, schedule and login. No uncaught page errors or horizontal document overflow on the sampled views. The product-detail API failed but the browser's second data path recovered the product and cart. |
| Public data and routing | Three active bank records; 19 portfolio API entries, nine derived from catalog products. Unauthenticated visits to `/admin`, `/teacher` and `/dashboard` redirected to login. A public, count-only HTTPS query found **one future scheduled class** while the schedule API returned 500. |
| Database compatibility | Zero-row HTTPS reads confirmed three expected columns were missing from the configured database. A disposable PostgreSQL engine (PGlite) independently rejected the shipped payment-reference migration. |
| Cross-role business logic | Ran the repository's actual design workflow, payment-queue order handler and statistics handler with fictitious records in an in-memory PostgreSQL fixture. Authentication, storage and notification delivery were outside this fixture. It demonstrated the mismatches in findings 4 and 5. |
| Limits of the evidence | Browser and hosted database checks used public reads. No real order, account, payment, migration or LiveKit room was created. The configured database was remote and the full DB/E2E suites write to it; the payment, email and two-device video integrations still need a dedicated staging rehearsal. No separate deployed site was supplied. |

## Findings in priority order

### 1. Critical — a configured database password is committed to Git

Three tracked maintenance scripts contain a literal connection string. An offline comparison confirmed that both the host and password match the current local database configuration. This is exposure in the repository; it is not evidence that anyone has used it. `.env.local` being ignored does not protect copies elsewhere.

**Action:** Rotate the database password, update the local and deployment environments, redeploy, and review database access logs. Replace the literals with environment lookups and remove the secret from repository history after rotation. Check any deployed demo accounts separately: the README publishes shared seed credentials, but their current login status was not tested.

**Evidence:** `scratch/check_all_policies.js:2`, `scratch/check_storage.js:2`, `scratch/drop_legacy_storage_policy.js:2`, `README.md:7–18`.

### 2. Critical — following the setup guide can erase operating data; checkout shows seed destinations

The production guide recommends the demo seed. That script deletes all rows from orders, order history, designs, enrollments, classes, bank accounts and products, then inserts samples. It can reset existing seeded passwords. Its protection checks the invoking process's `NODE_ENV`, not whether the database it targets is a real business database. A local shell can still be pointed at a hosted database.

All **three** account numbers returned by the public checkout API matched the seed examples. That does not establish who owns the accounts. It does mean that a working bank selector is not evidence that the payment destinations have been approved by the owner.

**Action:** Separate production setup from disposable demo data. Have the owner confirm the beneficiary and account details through an independent channel before enabling payments. Use a demo project for the meeting, with clearly marked sample records.

**Evidence:** `README.md:104–117`; `scripts/seed.js:9–36,98–104,127–141,223–251`; `/api/bank-accounts` (read-only comparison, numbers omitted).

### 3. Release blocker — the front end is ahead of its database, and direct database access fails in the tested build

These are two independent problems; fixing either one alone is insufficient.

- **Database structure:** Supabase returned `42703` for `products.product_type`, `designs.product_type` and `orders.payment_reference`. The current design list/submission requests `product_type` explicitly, and custom payments use `payment_reference`. The documented migration runner applies only the October master file. The December payment migration also failed in an isolated enum-backed database with `42P17`: its index predicate casts the status enum to text. Comparing the native enum directly passed the same isolated test.
- **Connection trust:** In local production mode, `/api/classes?upcoming=true` and the product-detail API returned **500**. The server logged `SELF_SIGNED_CERT_IN_CHAIN` for the schedule. The product detail recovered via browser HTTPS. The schedule instead displayed **“No sessions scheduled”**, even though the configured project's public HTTPS interface counted a future class. Owner statistics and other operations also use this direct connection; their behavior on the owner's deployment has not been established.
- **Failure hidden by the catalog:** The fallback query omits the type field and filter. “All”, “Corrugated Boxes” and “Safety Boxes” returned the **same nine product IDs**. The UI defaults missing types to paper bags.

**Action:** Configure the trusted PostgreSQL CA in the target environment, correct the migration predicate, rehearse the ordered migrations on a backed-up staging copy and classify the actual products. Exercise both data paths. Show a load failure and retry action separately from a genuine empty catalog/calendar. A passing build alone cannot establish any of these.

**Evidence:** `src/utils/db.ts:8–19`; `scripts/run-migration.js:19–24`; `supabase/migrations/20261208000001_phase3_payment_reference_unique.sql:23–29`; `supabase/migrations/20261208000002_phase6_product_types.sql:9–26`; `src/app/api/products/route.ts:149–194`; `src/app/api/designs/route.ts:52–59,167–187`; `src/app/learn/schedule/page.tsx:129–141,291–295`.

### 4. High — a deposit is reported as the full sale, then disappears at delivery

| One fictitious custom job | Customer/owner meaning | Actual result from the workflow and statistics handlers |
|---|---|---|
| Quote: **25,000 ETB**; deposit: **10,000 ETB** | Customer owes a deposit; 15,000 ETB remains after it is paid | Customer UI asks for the deposit; the payment queue uses the linked order's **25,000 ETB** total as the amount. |
| Owner verifies the deposit in Designs | **10,000 ETB** received | The job adds **25,000 ETB** to “Total Revenue”. |
| Factory delivers the same job | Delivery should not erase a receipt or the sale | The job's contribution falls to **0 ETB** because `delivered` is excluded from revenue. |

Class revenue also sums the **current** class price, so editing tuition can change historical totals. The revenue chart is labelled **14 days**, uses **7 days**, and buckets orders by creation rather than payment date. The owner needs a definition of cash received versus contracted order value before relying on either number.

**Action:** Record each verified payment amount, date, reference and order/enrollment; show order value, received cash and outstanding balance separately. Snapshot tuition at booking. Agree when the balance is due and whether it blocks dispatch. Reconcile the example above through delivery, including a second payment and a rejected receipt.

**Evidence:** `src/app/dashboard/designs/page.tsx:728–750`; `src/app/admin/payments/page.tsx:96–106`; `src/utils/orderWorkflow.ts:742–766,835–865`; `src/app/api/admin/stats/route.ts:26–54,115–140`; `src/app/admin/page.tsx:325–332`.

### 5. High — the owner's two approval screens can disagree on the same job

In the fixture, approving a custom order through the handler used by **Payments** succeeded. The order became `approved`, while the design remained `payment_submitted` with no verified flag. **Designs** uses that flag to show the owner what needs review. Trying to verify there then returned **409, “Payment has already been verified.”** A customer and the factory can therefore receive incompatible instructions after a successful approval.

The collection-level order route has its own transition rules and writes; the order-detail route uses a shared transaction that also updates the linked design. Even the shared rules allow `pending_verification → in_production`, while the collection route does not. Separately, the customer order timeline recognises `completed` but not the `delivered` value written by the design flow.

**Action:** Have every approval, rejection, receipt retry and production change use one transaction and one interpretation of the stages. Define whether approval merely releases a job or actually starts plate engraving. Test the same order from Payments, Designs and the customer timeline.

**Evidence:** `src/app/admin/payments/page.tsx:153–165`; `src/app/api/orders/route.ts:349–379,505–577`; `src/app/api/orders/[id]/route.ts:94–107`; `src/utils/orderWorkflow.ts:267–335`; `src/utils/orderWorkflowRules.ts:57–66`; `src/app/admin/designs/page.tsx:99–118`; `src/app/dashboard/orders/[id]/page.tsx:24–31,167`.

### 6. High — the studio quotes boxes using the paper-bag calculator

On **both** browser sizes, selecting **100** safety boxes showed **20,800 ETB**. Selecting **2,500** still showed **20,800 ETB**, with the explanation “for 1,000 pcs” and a unit label of “/ bag”. Submission uses the chosen safety quantity, so the request and its attached estimate can disagree. Corrugated dimensions and flute grade are also absent from the estimate. Reloading the studio in the browser lost the chosen box type. The mobile home links for both box lines open the studio's default paper bag.

**Action:** Use a type-specific estimate only after the owner supplies the pricing rules. Until then, display “request a factory quote” for boxes. Carry product type, dimensions and quantity from the entry link through the draft, confirmation and factory specification. Hide irrelevant bag controls and artwork inputs for fixed-spec safety boxes.

**Evidence:** `src/app/design-submission/page.tsx:536–543,574–589,688–769,888–953,2383–2401`; `src/components/HomeClient.tsx:280–298`; `src/app/products/[id]/page.tsx:86–108,153`.

### 7. High — an owner cannot reliably mark a client's product “showcase only”

The catalog editor offers **“showcase only, not orderable”**. Create sends the flag and client name, but the API schema and SQL insert omit both. Edit does not send the flag. On a database with the documented default, a new available, stocked item can consequently be offered for direct sale even when the owner chose otherwise. All nine current public catalog rows came back without the showcase flag set; confirm their intended classification with the owner.

**Action:** Persist the flag and client name on create and edit. Verify a client-branded sample stays visible, cannot be ordered directly and can still be used to request a similar design. Display type-specific facts on the detail page instead of fallback bag handles, dimensions or universal environmental claims.

**Evidence:** `src/app/admin/products/page.tsx:300–347,882–902`; `src/app/api/products/route.ts:13–38,247–271`; `supabase/migrations/20261107000000_unify_schema_drift.sql:57`; `src/app/products/[id]/page.tsx:255–270,351–391`.

## Other workflow and presentation findings

| Area | What matters to the owner | Recommended change |
|---|---|---|
| Stock reservations | Checkout creates an order before uploading proof and immediately reduces stock. Cancellation restores stock, but no timed release for abandoned orders was found. A rejected order can continue to reserve inventory. (`src/app/checkout/page.tsx:128–151`; `supabase/migrations/20261202000000_security_hardening_v2.sql:101–147`; `src/utils/orderWorkflow.ts:183–206`.) | Agree on an unpaid reservation window and a retry period after rejection; release stock exactly once. |
| Receipt review | Customers can submit PDFs, but Payments renders the signed file in an image element, including in zoom. Also, an unsuccessful queue request can produce “All customer bank settlement proofs have been reviewed.” (`src/app/api/upload/route.ts:10–18`; `src/app/admin/payments/page.tsx:65–85,353–358,470–486,591`.) | Support a PDF viewer or signed download, distinguish load errors, and make proof availability clear before approval. |
| Workshop seats and payment authority | Initial registration locks the session when counting seats. Retrying a rejected receipt changes it back to pending without the same capacity check. The assigned teacher can approve paid registrations; admin approval does not perform the teacher's proof or pending-state checks. The original brief assigns payment verification to the owner. (`src/app/api/enrollments/route.ts:378–407,423–465,510–563`; December hardening migration, lines 271–326; `SPEC.md:68–74`.) | Agree who verifies money and who records attendance. Route every seat activation through the same capacity and payment rules. Decide on cancellation, refunds and rebooking. |
| Live classes | The host/student permission split and timing checks exist. Scheduling accepts up to 500, while live rooms allow 100 participants including staff. A normal teacher start calls the start endpoint from the dashboard and again when the studio mounts; the handler sends student notifications on each successful start. (`src/app/api/classes/route.ts:193–196`; `src/utils/livekit.ts:72–79`; `src/app/teacher/page.tsx:119–131`; `src/app/teacher/live/[id]/page.tsx:687–704`; `src/app/api/live/[sessionId]/start/route.ts:40–59`.) | Match bookable seats to room capacity, make start repeat-safe, and rehearse on two devices with the connection the teacher will actually use. |
| Branding, language and access | The exact Amharic company name appears in the mobile hero. The tab/share title still says **Arenguade**, desktop and mobile have different primary headlines, and the public catalog says **“Food gread bags.”** After selecting Amharic, login still said **“Welcome Back”** and reload reset the language to English. The email input had no accessible name matching its visible label. (`src/config/brand.ts:5–14`; `src/app/layout.tsx:26–53`; `src/components/HomeClient.tsx:218–231,325–338`; `src/context/LanguageContext.tsx:405–417`; `src/app/login/page.tsx:94–96,124–136`.) | Use owner-approved English/Amharic names, contacts, locations and portfolio claims across the CMS, metadata and pages. Prioritize language and labels on sign-in, quotes, checkout and receipt errors. |
| Mobile performance and shared devices | Small screens avoid the 3D canvas. One cold 360px homepage load transferred about **1.75 MiB** of same-origin resources through network idle, including prefetch; about **316 KiB** was script. This is a local sample, not a mobile-network speed score. A single browser-wide design draft stores contact details and is not cleared on sign-out. (`src/components/HomeClient.tsx:170–177`; `src/app/design-submission/page.tsx:688–706`; `src/utils/auth.ts:124–145`.) | Measure on an actual phone and mobile connection. Scope drafts to the person, preserve relevant configuration and clear personal fields on sign-out. |
| Owner information and recovery | Mobile “Today's Orders” shows the count of pending order payments across all dates. The database inspector reports “100%” row-level security without querying whether it is enabled. Notification history/unread count uses only the newest 20. Password reset can be marked “sent” when a copyable link was generated for staff but no email was sent. (`src/app/admin/page.tsx:178–182`; `src/app/api/admin/database/route.ts:62–92`; `src/app/api/notifications/route.ts:12–26`; `src/app/api/admin/password-resets/route.ts:93–155`.) | Make operational labels match measurements; paginate history and distinguish recovery link generated, delivered and completed. |

## What to keep

- The paper-bag specification captures choices a factory actually needs: quantity, paper weight, printing, artwork, contact details, lead time and deposit. A factory-reviewed quote is a useful distinction from a browser estimate.
- Standard stock orders calculate the price on the server, lock stock and save historical unit prices. The design-specific workflow records stage, actor, time and correction reason. These foundations are worth extending rather than replacing.
- Customer-specific access checks, private receipt storage with short-lived links, and presenter/viewer roles are implemented. The browser checks confirmed unauthenticated portal redirects; the entire access policy still needs staging verification.
- A customer can view packaging and reach checkout on a narrow phone. The public storefront and design preview already give the owner something concrete to evaluate.

## Release sequence and acceptance examples

1. **Before sharing or taking money:** rotate the exposed credential; keep demo and business data separate; obtain approved bank destinations, brand spelling, contact details and permission for the portfolio photography/testimonials. The headline counts and “100%” claims have CMS defaults, not independent evidence (`src/components/HomeClient.tsx:157–163`).
2. **Before demonstrating a live transaction:** deploy the corrected migrations to staging, verify TLS there, and check a real scheduled class, one saleable product, one showcase-only product and the three type filters. Rehearse with demo staff and customer accounts, a sample receipt and the exact build to be shown.
3. **Before a paid pilot:** have the owner follow one **25,000 / 10,000 / 15,000 ETB** job from quote through deposit, production, final balance and pickup. Payments, Designs, the customer view and the cash report must agree after each step. Repeat once with a rejected receipt and once with a PDF. Verify that a delivery does not subtract revenue and changing tuition does not rewrite past payments.
4. **Before wider rollout:** prove that the last workshop seat cannot be sold twice, that an abandoned stock reservation is released once, and that an approved student can join a live teacher on a second device. Run the relevant scenarios automatically against disposable data. `ci.yml` currently checks types and builds but runs neither the workflow unit tests nor Playwright. `tests/e2e/master-flows.spec.ts:195–209` can pass a payment-approval scenario without approving anything if the queue is empty. The checked-in mobile report dated 2 November recorded **13 passes and 3 failures**; the October “100% verified” report is not a sign-off for this revision.

**The decision to ask for tomorrow:** Which single workflow would the owner most like to trial with staff first, and how would the owner know it worked? Get a real example of that job and use it as the first acceptance test.
