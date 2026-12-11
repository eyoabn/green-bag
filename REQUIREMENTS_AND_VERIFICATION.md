# Greenwork: product requirements and verification

**Green Packaging Ethiopia · Owner and engineering handoff · 11 December 2026**

**Release assessment: 92/100.** The strongest verified journey is the handoff between customer, factory and finance. A customer can commission packaging, receive a quote, submit a deposit, follow production, settle the remaining balance and arrange delivery. The academy supports paid studio and live classes. Staff provisioning and real inbox delivery still need deployment attention.

This report covers the business, design, page, data and workflow requirements in [the original specification](SPEC.md), the four-role [execution plan](PLAN.md), the [current product workflow](PRODUCT_WORKFLOW.md), and the owner's ready-for-delivery and field-validation requests. It describes the checked project revision; it is not a statement that the updated Next.js application has been deployed.

## 1. What each person can do

| Person | Main capabilities | Typical starting point |
|---|---|---|
| Visitor | Explore the catalog and academy, inspect the rotating bag, shortlist a structure, prepare a design and create an account. | `/`, `/products`, `/learn` |
| Customer or student | Use one account to order packaging and book classes. View personal quotes, bank instructions, receipts, decisions, production progress, delivery choices and class admission. | `/dashboard` |
| Teacher | View assigned workshops and rosters, approve eligible registrations, mark attendance, start a live class and moderate participants. | `/teacher` |
| Owner or administrator | Manage catalog, bank accounts, workshops, people and site settings; quote designs, verify receipts, publish production stages and review revenue and audit records. | `/admin` |

**How to read the evidence:** “Browser” means the screen and its controls were exercised in Chromium. “DB” means production handlers, rules or RPCs ran against disposable PostgreSQL records. “Hosted” identifies a check on a configured external service. “Reviewed” means the implementation was inspected but the named external or manual acceptance step was not performed. “Changed” identifies an intentional difference from the original brief. “Blocked” means a dependency actually failed.

## 2. Accounts, roles and user experience

| Requirement / location | What should happen | Verification and limits |
|---|---|---|
| AUTH-01 · Public signup `/signup` | Buyers and students register as customers. The visible password rule and server both require 8–128 characters. Optional phone, name and email errors appear beside their inputs. | Browser: invalid form focuses the first field; registration and the confirmation screen passed on phone and desktop. Hosted: email signup is enabled and confirmation is required. |
| AUTH-02 · Email confirmation `/auth/confirmed` | The provider verifies the address. The link leads to an explicit password sign-in and retains the intended local destination. An unconfirmed account does not enter a portal. | Browser: a disposable inbox link, sign-in before/after confirmation and the student destination were exercised with the real app handlers and Supabase SSR client. Real SMTP delivery remains open. |
| AUTH-03 · Login and logout `/login` | A session and an active authoritative profile are required. Customers, teachers and admins land in their respective portals. Refresh preserves the cookie session; sign-out removes access. | Browser: all three roles, refresh, sign-out, inactive profile and missing profile. Roles are read from the profile, not from public signup choices. |
| AUTH-04 · Access and deep links | Guest portal visits return to login with the original path and query. Customer accounts cannot open the admin API or admin workspace. Personal dashboards request the current user's records. | Browser: guest redirects, 401s on four protected APIs, customer refusal at the admin API and redirect from the admin page. DB: two buyers and an owner saw different records under the shipped row policies. |
| AUTH-05 · Recovery `/forgot-password`, `/reset-password` | A request goes to the admin queue. Approval sends a one-use link to the registered inbox. A browser already signed in as another user cannot substitute its session or display that person's profile on recovery screens. | Recovery suite and browser tests: recipient binding, failed dispatch, retry, expiry, reissue, replay and explicit sign-in. A live inbox test is still required. |
| AUTH-06 · People and profile `/admin/users`, `/profile` | Admins can filter users, change roles and deactivate accounts. Their own admin access is protected. Accounts with order, receipt, enrollment or workshop history cannot be erased through the delete action. Members can manage their own profile. | DB: role change, deactivation, self-demotion refusal and historical deletion protection. Profile read tested through a signed-in session; live avatar editing reviewed. **Blocked:** the configured service key for creating new staff returned 401. |
| UX-01 · Field-level feedback | Accepting an invalid quote highlights the specific price, deposit, lead time, account, station or date. Focus goes to the first problem on that job. Receipt and delivery forms explain what needs correction near the action. | Browser: empty quote, deposit above price, missing dispatch location, missing final reference/file and a successful corrected submission. Draft amounts remain editable. |
| UX-02 · Responsive and accessible controls | Phone layouts stack form fields, keyboard users have connected labels/error descriptions, long identifiers wrap, and actions stay reachable. Menus scroll within short viewports. | Checked public navigation at 320, 390, 768, 1024 and 1440 px; key factory and customer controls were measured at 320 px with a long job title. This is not certification of all touch sizes, browsers, locales or assistive technologies. |

## 3. Storefront, catalog and design intake

| Requirement / location | What should happen | Verification and limits |
|---|---|---|
| PUB-01 · Landing page `/` | Present the company, product gallery, learning tracks and contact/footer using configurable content, craft colors and distinctive heading/body typography. | Browser: landing page and shared navigation. DB: CMS edit and read-back. Owner-entered marketing claims, bank beneficiaries and contact details need business confirmation. |
| PUB-02 · Signature 3D and branding | The actual bag-and-tree mark appears across the site. Desktop opens with a rotating, draggable kraft bag on a green stage; visitors can pause or switch to the factory artwork. Phone visitors can opt into 3D. | Browser: rendered canvas, rotation control, banner dimensions, logo and social image. Reduced-motion handling and the readable static fallback are implemented. |
| PUB-03 · Motion and localization | The catalog introduction uses a subtle Framer Motion reveal. Content is readable before hydration and in reduced-motion mode. English/Amharic switching is available on shared storefront surfaces. | Implementation reviewed; reduced-motion browsing exercised. The entire admin/account vocabulary has not been translated or language-audited. |
| CAT-01 · Catalog and detail `/products`, `/products/[id]` | Browse images, descriptions, prices where applicable and product specifications. A detail link opens the studio with the selected packaging type. Archived or unavailable stock is not offered as a public sale. | Browser: catalog, detail and carton brief preset. DB: create, edit, filter, read and archive a product. Failed detail loads now offer retry separately from a genuine 404. |
| CAT-02 · Shortlist and checkout `/checkout` | Shortlisted formats lead to individual design briefs. A shortlist does not reserve stock, charge a customer or create an invoice. | **Changed:** the original direct-buy and multi-item public bank-transfer checkout are not the active business flow. The current product policy uses factory quotes for online manufacturing and staff-recorded stock sales. Browser: checkout and studio entry. |
| DES-01 · Custom studio `/design-submission` | Paper bags have paper, handle, finish and artwork choices; corrugated cartons have dimensions, flute and closure; safety boxes use fixed capacities and quantities. Each has an appropriate preview. | Browser: switch structures, change specifications, preserve the draft and submit the chosen safety quantity. Rules reject invalid product specifications. |
| DES-02 · Design file and note | The signed-in customer can submit a file-backed brief or use the visual builder where allowed. Private files are scoped to their owner and visible to permitted factory staff. | DB and storage fixture: upload an actual test document through the upload handler, owner/admin preview and unrelated customer refusal. Hosted private-object upload with two real accounts remains an acceptance step. |
| DES-03 · Factory review and revision `/admin/designs` | Staff inspect the structure and artwork, return a reason if it cannot be manufactured, or issue a quote. A customer can revise a declined brief without losing its history. | DB: customer submission, notification to the owner, rejection, revision and quote. Browser: real factory review controls submitted a quote to the production decision handler. |

## 4. Orders, money and delivery

**Worked example used in the handoff test:** order value **25,000 ETB**; verified deposit **10,000 ETB**; final amount requested **15,000 ETB**. At readiness, cleared revenue is still 10,000 ETB. After finance verifies the final receipt it is 25,000 ETB. Choosing pickup, correcting a stage, or marking delivery does not create another payment.

| Requirement / location | What should happen | Verification and limits |
|---|---|---|
| ORD-01 · Quote and deposit terms | The owner specifies total ETB price, deposit, lead time, active company account, starting station and target date. The deposit cannot exceed the quote. | Browser + DB: local feedback and server validation; one valid quote was seen by the customer. Bank-account changes are rechecked by the server. |
| ORD-02 · Customer accepts and pays | The customer sees the beneficiary, selects the account actually paid, attaches a transfer screenshot/PDF and enters its reference. A submitted receipt is pending until reviewed. | Two-desk browser test: selected quote, real upload handler, deposit submission and owner approval. DB: returned receipt and replacement. Bank transfers themselves are external and manually reconciled. |
| ORD-03 · Product receipt desk `/admin/payments`, `/admin/orders` | One queue covers stock payments, design deposits, final balances and tuition. Staff inspect proof, approve or give a rejection reason. Customers see the result. | Browser + DB: order and tuition decisions, stale receipt refusal and retry. Hosted read: Overview and queue counts agreed. Source filters and pagination are supported. |
| ORD-04 · Stock sales | Staff may record an eligible stock item on behalf of a customer. The RPC calculates price, decrements stock and snapshots line items. The buyer submits proof and tracks the order. | DB: four items at 25.50 ETB became a 102 ETB order; stock moved from 20 to 16, proof was verified, delivery completed and history survived product archival. |
| ORD-05 · Production tracking | After verified payment, staff advance tooling, printing/cutting, assembly/QC, ready, then delivered. Station/ETA edits, reasoned corrections and dated history are available to the customer. | DB: stage ordering, tracking-only update, history and notification. Browser: progressed through the stages with the actual factory controls. |
| ORD-06 · Ready for delivery | A job with a verified deposit and an outstanding balance generates one customer payment request, linked directly to the receipt form. The amount comes from verified ledger entries. | Browser + DB: 15,000 ETB request. Repeating or correcting readiness did not bill twice. Paid, pending-review and unreconciled fixtures generated no new transfer demand. |
| ORD-07 · Final settlement | Both desks show order value, verified money and outstanding balance. The customer can attach the final proof and reference; finance can return or verify it. Only verification credits revenue. | Browser: a final receipt reached Payments, was approved, and the customer saw “Paid in full.” DB: rejection and replacement, amount reconciliation, separate deposit and balance rows. |
| ORD-08 · Delivery and collection | A dispatch location is required at readiness. Customer chooses factory pickup or delivery with address and receiving phone. The owner sees the choice before normal completion. | Browser: missing station focused the field; customer chose pickup and owner marked delivered. Direct-delivery validation is implemented. Current policy requests payment at readiness; it does not impose a new mandatory payment-before-release rule. |
| ORD-09 · Customer order list and detail `/dashboard/orders`, `/dashboard/orders/[id]` | See personal orders, receipt rejection, re-upload where allowed and ordered status history. Ready details link directly to final settlement and distinguish review, paid and reconciliation states. | DB: actual order transitions/history; browser: linked design handoff and receipt form. Order-detail projection and customer scope reviewed. |

## 5. Academy, portals and administration

| Requirement / location | What should happen | Verification and limits |
|---|---|---|
| ACAD-01 · Programs and schedule `/learn`, `/learn/schedule` | Explain in-person and live training. Show scheduled bookable classes, instructor, price, location/time and remaining capacity. An outage offers retry instead of claiming the calendar is empty. | Browser: both public pages. DB: publish and list studio and live classes. The model supports capacity-one appointments; it does not provide a separate private appointment negotiation system. |
| ACAD-02 · Registration and tuition | Submit bank proof, reserve a place, and await review. Booked tuition is retained when the class price changes. A rejected receipt may be corrected subject to seat availability. | DB: actual enrollment RPC, final-seat refusal, 350 ETB booking retained after repricing to 900 ETB. Browser: reject, correct, approve, refresh both desks. |
| ACAD-03 · Student dashboard `/dashboard/classes`, `/dashboard/sessions/[id]` | Show personal admission status, studio details or the live join window. Approved and confirmed are both recognized. Session-detail times labeled East Africa Time use Addis Ababa time. | Browser: held/approved registration and correction. DB: membership, time window and cancelled class. Session-detail time formatting and map destination reviewed. |
| ACAD-04 · Teachers `/teacher`, `/teacher/classes/[id]` | Assigned instructors see their roster, approve eligible registrations, and mark attendance for confirmed students. | Browser: instructor sign-in and portal routing. DB: assigned roster, recorded attendance and unrelated instructor refusal. |
| LIVE-01 · Online classroom `/dashboard/live/[id]`, `/teacher/live/[id]` | Only eligible students get viewer access during the join window. The server mints tokens; instructors can publish. | DB: student/host grants were verified with the official LiveKit token verifier; early, unpaid, in-person and cancelled admission paths checked. Hosted: a viewer decoded synthetic instructor video and the instructor received a student data message. The temporary room was removed. |
| LIVE-02 · Classroom controls | Host start/end, speaking permission, mute, participant removal and webhook-driven status are implemented. The student interface supports interaction with the host. | Reviewed implementation. The hosted rehearsal covered video and data transport, not every moderation button, webhook delivery, physical camera, microphone or network condition. |
| ADM-01 · Overview `/admin` | See items needing attention, seven-day revenue, orders, classes, new briefs, users and recent audit activity. Financial totals come from verified product entries and recorded tuition. | Hosted: one read-only database snapshot checked all queue counts. DB: receipt totals agreed after decisions. Three older tuition records lack a verified amount or date and are explicitly excluded. |
| ADM-02 · Product and bank management `/admin/products`, `/admin/bank-accounts` | Create/edit catalog records and settlement accounts, control availability, and preserve referenced history when archiving/deactivating. Only active accounts are available for new transfers. | DB: CRUD and filtering, historical product preservation, and deactivation of a bank referenced by a final-payment ledger entry. |
| ADM-03 · Class management `/admin/classes` | Create and assign workshops, edit details, see rosters and attendance, and cancel a class with existing registrations instead of erasing them. | DB: creation of both types, registration, attendance, capacity and cancellation. The edit form and class-detail handler were reviewed. |
| ADM-04 · Factory settings and audit `/admin/settings`, `/admin/audit` | Change company details, homepage copy and studio configuration; inspect administrative history by actor, action or entity. | DB: saved settings, read the new content and located its audit event. Full manual editing of every CMS option was not rehearsed. |
| ADM-05 · Notifications and database monitor | In-app messages connect the affected person to their job. Read/unread history, focus refresh and database health views are available. RLS and table availability are measured. | DB: notifications and links persisted with workflow decisions. Hosted: operational schema checks and RLS metadata. Live push delivery, every badge count and the complete monitor UI were not individually certified. |

## 6. Architecture, records and implementation baseline

| Specification requirement | Implemented records or technology | Verification |
|---|---|---|
| TECH-01 · Web application | TypeScript, Next.js App Router, React, Tailwind and Node route handlers. Inter and Playfair Display pair body and display type. | Production build and TypeScript passed. Public pages, forms and route guards exercised in Chromium. |
| TECH-02 · Supabase and access | PostgreSQL stores business records; Supabase Auth manages sessions; Storage holds public images and private proofs/artwork. Server APIs check roles; database policies scope customer data. | Hosted: all 13 tracked application tables reported RLS enabled. DB: shipped read policies separated two customers and allowed owner oversight. An enabled RLS flag alone is not proof of every policy. |
| TECH-03 · Graphics and video | React Three Fiber/drei render the homepage bag; Framer Motion enhances the catalog reveal; LiveKit components and Node SDK support real classes. | Browser: canvas and pause. Hosted: two-client synthetic-video and student-data rehearsal. |
| DATA-01 · Identity and catalog | `profiles` links to `auth.users`; `products` stores structure, images, description, price and availability; `bank_accounts` holds active payment destinations. | Hosted profile trigger inserts active customers with their Auth email. DB: catalog, bank and staff operations. |
| DATA-02 · Orders and money | `orders`, `order_items`, `order_status_history` and `product_payments` separate order value, item prices, fulfillment and verified cash. | DB: stock and custom orders, separate deposit/balance entries, stable historical totals. Hosted: product ledger/schema present. |
| DATA-03 · Custom designs | `designs` stores owner, specification, private paths, quote, deposit, designated bank, stage history, delivery balance request and receipt, linked order and delivery preference. | DB + browser: brief through delivery. Final-payment requests use existing JSON and ledger data; this change does not require another migration. |
| DATA-04 · Academy | `class_sessions` stores type, assignment, location/room, start/end, capacity, fee and status. `enrollments` implements the specification’s registration table, including tuition snapshot, receipt, decision and attendance. | DB: capacity, booking, review, attendance and cancellation; hosted schema read passed. |
| DATA-05 · Operations and recovery | `notifications`, `audit_log`, `settings`, `password_reset_requests` and the private recovery-exchange table support operations and recovery. | DB: notifications, audit, settings, recovery ownership and replay. Hosted: all seven release schema checks passed. |

The original build phases (scaffold, data/access, landing, catalog/orders, admin, academy, video, design and polish) map to TECH, DATA, PUB, CAT, ORD, ADM, ACAD, LIVE, DES and UX above. The historical tap budgets in `UX_PLAN.md` are design targets, not measured release claims; the direct checkout budgets also predate the quote-first ordering decision.

## 7. Evidence and repeatable checks

| Command or evidence | Result | What it establishes |
|---|---|---|
| `npm run test:products` | 23 passed | Workflow rules and disposable PostgreSQL: manufacturing, corrections, deposits, final requests and reconciled cash. |
| `npm run test:capabilities` | 7 passed | Storage-handler boundary, real order/enrollment RPCs, banking, catalog history, teacher/owner decisions, signed live grants, CMS, audit and shipped RLS rules. |
| `npm run test:recovery` | 4 passed | Recovery mail acceptance/failure, account binding, retries, expiry and single use with a fixture mail/Auth service. |
| `npm run test:product-ui` | 12 passed | Studio variants and presets, homepage/brand, recovery, public pages, responsive controls and anonymous route/API protection. |
| `npm run test:desks` | 8 passed | Phone/desktop signup and role routing, tuition handoff and the cross-desk factory handoff. The factory test uses the real mutation handlers and a disposable SQL ledger; the identity suite uses a local provider and inbox. |
| Build, type check and lint | Build and types passed; zero lint errors | 68 generated build entries. Lint still reports repository-wide warnings. These checks alone do not prove a customer journey. |
| `npm run operations:db` and `npm run operations:check` | Hosted reads passed | Seven expected schema elements present; Overview, receipt queues and recorded counts agree. |
| `npm run check:live-class` | Hosted rehearsal passed | Creates a unique short-lived QA room, sends synthetic video and a student data message, then deletes that room. No actual student records or physical devices are used. |

**Total: 54 automated tests reported passed**, plus the hosted media rehearsal and read-only service/database checks. The counts use each runner's own reporting, including parent integration tests. Run `npm run verify:release` for the reproducible application checks with Chromium installed. The optional LiveKit rehearsal uses configured service credentials. The older seeded suites are for a disposable Supabase installation; they were not run against the connected business database.

![Quote validation beside the invalid fields on a 320 px phone](reviews/2026-12-11/quote-fields.webp)

![Customer final-balance request on a 320 px phone](reviews/2026-12-11/delivery-balance.webp)

## 8. Score and the remaining release decisions

| Area | Points | Reason |
|---|---|---|
| Business fit and scope | 19/20 | Distinct manufacturing, stock and academy journeys; public instant retail checkout differs from the original brief. |
| Customer experience and identity | 14/15 | Responsive branding and actionable field errors are verified. A full bilingual, screen-reader and physical-device audit is outstanding. |
| Orders, payments and production | 24/25 | Both desks reconciled a complete job, including correction and final settlement. Actual bank transfers and historical exceptions require financial reconciliation. |
| Academy and staff operations | 14/15 | Scheduling, capacity, attendance, signed admission and hosted video/data passed. Full moderation and physical-device media remain to be rehearsed. |
| Account protection and deployment | 12/15 | Ordinary signup and recovery use the correct identity, but real mailbox delivery is unverified and the configured staff-provisioning key was rejected. |
| Engineering and verification | 9/10 | Repeatable browser, SQL and hosted checks, build and CI. Lint warnings, older suites and production acceptance still need attention. |
| Overall | 92/100 | Weighted release-readiness judgment; not the percentage of test assertions that passed. The earlier whole-project baseline was 78/100. |

**To substantiate a 95+ release:**

1. Replace the server-only `SUPABASE_SERVICE_ROLE_KEY` for the intended project and successfully provision a dedicated test instructor from the deployed admin screen. Supabase returned 401 for the credential configured in this checkout. Normal customer signup no longer uses it.
2. Configure the canonical storefront URL and allowed signup/recovery redirects in Supabase Auth, confirm the SMTP sender, then receive and use both emails in a dedicated staging mailbox. Test from a second browser. `NEXT_PUBLIC_SITE_URL` was unset in this checkout; hosted environment values may differ.
3. Deploy the application and rehearse one paid job using dedicated owner/customer accounts and private hosted Storage. Confirm the beneficiary, actual transferred amounts, receipt access, final handoff and totals against the bank statement. Reconcile the three historical tuition exceptions separately.
4. Have an instructor and student exercise microphone, camera, host moderation and session end on the physical devices they use. Record the outcome, resolve any failures, then reassess the score.

See [deployment settings](VERCEL_DEPLOY.md), the [factory workflow](PRODUCT_WORKFLOW.md), the [owner guide](ADMIN_GUIDE.md) and the [customer guide](USER_GUIDE.md) for operating instructions.
