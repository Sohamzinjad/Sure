# System architecture

P0 implementation. The homepage and catalogue API query Neon Postgres at request time. Health is a process check.

The Vercel project `sured` serves `sured-six.vercel.app`. Use `Sohamzinjad/Sure` on `main` as the production source. Retain `Sohamzinjad/sured` as a backup.

The build generates the Prisma client in `src/generated/prisma` from `prisma/schema.prisma` before compiling Next.js. This directory stays out of Git.

The Next.js Node runtime reuses a Prisma client with the pg adapter and pooled DATABASE_URL. Migrations use DATABASE_URL_UNPOOLED with a DATABASE_URL fallback for local Postgres. Only the seeded demo owner supplies public profile IDs. For example, a seeded rahul-v1 report makes Rahul’s local name and scenario visible. A report belonging to a browser session cannot add a catalogue entry. No balances or session data are returned.

```mermaid
flowchart TD
  Browser[Next.js UI] -->|Same-origin JSON| Routes[Next.js Node route handlers]
  Routes --> Gate[Zod, origin and session checks]
  Gate --> Service[Report and analysis services]
  Fixtures[Versioned synthetic fixtures] --> Service
  Service --> Repo[Owner-scoped Prisma queries]
  Repo --> DB[(PostgreSQL)]
  Service --> Rules[Pure credit metrics]
  Rules --> Rank[Ranked recommendations]
  Rank --> Service
  Service --> Scenario[In-memory repayment]
  Scenario --> Rules
  Browser -.-> Filter[Event allowlist]
  Filter -.-> Counts[Local counters]
```

## Decision log • 22 December 2026

### Persona expansion decisions • 28 December 2026

| Choice | Reason and cost |
|---|---|
| Journey type is explicit profile metadata | The switcher and dashboard can choose a relevant guide without guessing from a person's name or report contents. Existing report profile IDs stay stable. |
| Policy values live in versioned JSON with provenance | Threshold changes can be reviewed as data changes and displayed with source and date. Configs carry a `needsVerification` flag and official source links. GST state-specific exceptions still require confirmation for the actual location and supply type. |
| Shared integer helpers are additive | New engines can share exact paise and ratio operations while the established v1 engines retain their existing implementations and outputs. |

ADR: [Why policy lives in config, not code](decisions/why-policy-config.md).

| Choice | Reason and cost |
|---|---|
| Next.js App Router modular monolith, Node runtime, TypeScript, Tailwind | One origin and deployment simplify cookies, types and local debugging. Express would give independent scaling and release cycles at the cost of another service and cross-origin setup. Revisit for a second client or independent backend team. Keep HTTP and Prisma out of the calculation functions. |
| Anonymous expiring sessions | No signup or personal details. Losing the cookie loses access. Each browser gets separate snapshots, even for the same profile. |
| PostgreSQL and Prisma | Foreign keys and unique constraints prevent orphan records and duplicate writes. JSONB holds version-specific metrics and evidence. Validate their shape with Zod because SQL cannot enforce the full object contract here. |
| Snapshot per versioned fixture per session | Server controls all data. A changed fixture gets a new profile ID. No update endpoint. Enforce append-only writes in the repository and test them. SQL alone currently permits updates. |
| One analysis per report and rule version | Persist metrics and ranked explanations together in a transaction. New rules create a new row. Older results remain reproducible. Simulations return directly without a write. |
| Integer paise and date-only report facts | Preserve exact balances with BigInt. Send strings over JSON. Convert UTC calendar dates explicitly. Round only at presentation. |
| Local event counters first | Verify the event boundary without sending anything externally. Defer PostHog, chart libraries and component packages until their features need them. |

### Module 4.6 • Utilisation v1

The [engine](../src/lib/utilisation.ts) takes report accounts in memory. Reject duplicate IDs across all account types before selecting cards. Each excluded card keeps a reason and null percentage. Only eligible cards contribute to both sums. Classify with integer cross-products before rounding. For example, 49.99999% rounds to 50% but remains MODERATE. Recommendations use the exact band. The current REST shape carries only percentages, so exposing reasons and bands in the UI will require a contract decision.

A simulation validates the request, copies the selected account with a reduced balance and runs the same calculation again. This takes O(n) time and O(n) space including the result, ID set and hypothetical accounts. The HTTP handler still needs to verify ownership. Run the [dry run](../scripts/utilisation.ts) with the README command.

### Module 4.6.2 • Payment history v1

[Payment history](../src/lib/payment-history.ts) shares the v1 rule version with utilisation. The caller loads each account and its payment rows from a single snapshot. The engine validates dates against the report and the account’s reporting date, detects duplicate account IDs and rejects duplicate months within one account.

Count one observation per supplied account-month across recognised individual accounts of all statuses. DPD zero counts as on time and positive DPD produces dated evidence. Null DPD affects only the unknown count and coverage. Punctuality divides on-time periods by observed periods. Coverage divides observed periods by supplied periods. Unlisted months are outside the denominator. Empty denominators yield null. Percentages round to two decimals.

Read overduePaise independently for the same eligible accounts. A positive amount flags the account, zero clears the flag and null puts it in the unknown list. Resolve amounts and dates from the original account snapshot for display. Keep unfamiliar accounts for discrepancy review. Sort historical evidence by period and ID for reproducible results.

### Module 4.6.3 • Credit age and mix v1

[Credit age and mix](../src/lib/credit-age.ts) uses active, recognised, individually owned accounts. Check every account for unique IDs and valid dates with openedOn ≤ reportedOn ≤ reportDate whenever the opening date is known. Use UTC calendar days and the report date for a reproducible calculation.

Count completed months by subtracting year and month coordinates, then subtract one if the monthly anniversary is still ahead. Clamp the original opening day to the last day of the target month. A 31 January opening reaches one month on 28 February in 2025 and two on 31 March. Reusing the February day for March would overcount.

The maximum and minimum ages are the oldest and newest. Round the mean of known ages to two decimal places. Track missing dates separately. Security classification comes from the secured flag independently of the opening date. Priya’s recognised home loan contributes to secured and unknownAge. Her unfamiliar loan stays outside both calculations for discrepancy review. The single scan is O(n) in time and uses O(n) space for duplicate detection.

### Module 4.6.4 • Credit enquiries v1

[The enquiry engine](../src/lib/credit-enquiries.ts) reads one snapshot in memory. Subtract six UTC calendar months from the report date and clamp to the target month’s last day. Exclude this cutoff and include the report date. For 22 December 2026 the first included day is 23 June. For 31 August 2024 the cutoff is 29 February.

Validate all rows before accepting a result. Reject invalid dates, unknown kinds, future entries and repeated enquiry IDs, even outside the window. Distinct IDs can represent separate events at one lender on one day. Use the supplied HARD or SOFT classification. Count both separately and sort recent hard enquiry IDs by day and ID for reproducible evidence.

The v1 demo threshold of four recent hard enquiries triggers a review prompt only. This is an illustrative product decision without any predicted score impact. The recommendation engine can use the count, dates and IDs to explain the prompt. Update the rule version if the threshold changes after release. Scanning n records and sorting h recent hard entries takes O(n + h log h) time and O(n) space.

### Module 4.6.5 • Credit report discrepancies v1

[The detector](../src/lib/discrepancies.ts) inspects account fields across all ownership and status categories. It rejects structurally invalid input such as repeated IDs, negative money and impossible date order. Missing nullable fields go into dataGaps. A null recognition field means unknown. Only explicit false triggers an unfamiliar-account review. Missing DPD remains in payment coverage.

Review flags include explicit non-recognition, closed accounts with positive balance or overdue, active cards with zero limits and active accounts last updated more than 60 UTC calendar days before the report. The freshness threshold is a demo choice. It makes no assertion about reporting deadlines. Over-limit balances alone are valid.

To find possible duplicates, group distinct IDs by lender (case and whitespace normalised), account type, ownership, known opening day and exact known balance. Cards also require an equal positive limit. Emit one finding per matching group. Two legitimate accounts can match, and duplicates with differing balances can escape detection. Never merge, suppress or edit entries automatically. Sorting a parsed copy by ID gives stable evidence order, with O(n log n) time and O(n) space. Recommendation priority belongs to Module 4.7.

Priya’s Hill Finance account requires verification and lacks an opening date and overdue amount. River Bank lacks an opening date and has a reported ₹25,000 overdue. Only the payment engine flags that obligation. No external verification or dispute submission occurs.

### Module 4.7 • Combined analysis and ranked recommendations v1

[analyseReport](../src/lib/analysis.ts) consumes one owned DEMO snapshot with UUIDs, dates, BigInt paise, nested payments and enquiries. The server loads it and enforces ownership. Each engine evaluates the same snapshot. Stable card ordering, the report date and the shared rule version make repeat runs reproducible. A validation error stops the run. The result uses JSON-safe values and contains no generated ID or wall clock time.

[rankRecommendations](../src/lib/recommendations.ts) emits evidence, reason and action for each match. Rule order controls rank, with ascending account ID within each rule. Grouped findings use the first sorted ID. Assign consecutive ranks starting at one after applying exclusions. Severity communicates urgency. Changing a threshold or priority after release requires a new rule version.

| Order | Severity | Trigger and scope |
|---|---|---|
| 1 | HIGH | CURRENT_OVERDUE per active recognised individual account with positive reported arrears. Confirm with the lender. |
| 2 | HIGH | UNRECOGNISED_ACCOUNT per explicit denial. Verify ownership. |
| 3 | MEDIUM | HIGH_UTILISATION per eligible card at or above 50% before rounding. Suppress simulation prompts on any flagged or overdue card. |
| 4 | MEDIUM | LATE_HISTORY once for all historical delays, using known observations only. |
| 5 | LOW | ENQUIRY_REVIEW once when the enquiry engine flags four or more hard enquiries. |
| 6–9 | LOW | Verify possible duplicates, closed accounts with amounts, zero limits and stale reporting in that order. |
| 10 | LOW | LIMITED_HISTORY for a report with no accounts, even if enquiries exist. |

Keep weighted utilisation in the metrics and avoid a second aggregate prompt. Preserve uncertain or missing information in the metrics. Never infer a repayment obligation from a historical delay. Age and mix describe the report and do not generate offers to borrow. An empty recommendation list is valid.

In the synthetic walkthrough Rahul gets a simulation suggestion then a reminder. Priya gets River Bank overdue verification before Hill Finance ownership verification. Sneha gets an explanation of unavailable history. No records are written.

### Module 4.8.1 • Anonymous demo sessions

[Session handlers](../src/app/api/v1/session/route.ts) use the existing DemoSession model. An anonymous cookie authenticates possession of one session. Anyone with a valid copy has that session’s access until expiry or revocation. It establishes no real-world identity. Keep health and the catalogue public. No password, identity fields, OAuth or new database tables are involved.

1. Validate the configured origin for writes and read the bounded JSON body before creating anything. Use the configured scheme for Secure. Only local loopback permits HTTP.
2. Generate 32 random bytes and encode with base64url. Return the opaque value exclusively via the host-only sc_demo cookie. Store SHA-256 of the encoded value and a fixed 24-hour expiry. Session IDs and digests stay server-side.
3. Hash the presented cookie and look up the unique digest. Reject at or after expiry. The runtime Prisma connection requests UTC to keep PostgreSQL timestamp reads and writes consistent. An independent PostgreSQL check compares the stored instant with the response and forces expiry.
4. Logout expires the matching row before clearing the browser cookie. A failed database write returns 503. Daily pruning is a separate operational task, independent of the expiry check. It excludes the reserved fixture owner.
5. On report reads, restrict queries by resource ID, authenticated session ID and live expiry. Authentication alone grants no access to a particular report.

The process-wide creation budget allows 60 attempts per minute. A restart resets the counter and separate instances have separate budgets. It is a local safeguard. Per-client limiting needs a trusted client key and shared storage before hosting. Two simultaneous initial requests without a cookie can create independent sessions. The UI disables selection during creation.

### Module 4.8.2 • Immutable report snapshots

The [report POST](../src/app/api/v1/reports/route.ts) validates origin, body size, JSON and the profile allowlist before opening a Prisma transaction. The session helper uses that transaction for lookup or creation. A failure therefore rolls back a first-time owner together with the report. A prepared response and cookie are sent only after commit.

1. [The repository](../src/lib/reports.ts) locks the authenticated DemoSession row using a parameterised SELECT FOR UPDATE and checks expiry after acquiring the lock. A competing logout either precedes this check or waits for the transaction to finish.
2. Under READ COMMITTED the subsequent lookup can see the preceding transaction’s committed report. The compound unique key (sessionId, profileId) protects against duplicates. All profile creations for one owner briefly queue behind this lock. Different owners lock different rows.
3. A hit reads stored facts. A miss uses one Prisma nested create for the report, accounts, their monthly payments and report enquiries. The server assigns IDs and foreign keys. A changed fixture requires a new versioned profile key.
4. Return only contract fields, with sorted children, UTC dates and decimal paise strings. Validate chronology and the response shape before commit. Errors abort the transaction. A lost response can be retried using the original session cookie.

Immutability is an application guarantee. No update path is exposed and simulations remain separate. Direct SQL with write privileges can still alter rows. Expired-owner cleanup intentionally cascades to dependent data. The ten-request test uses an established session, since simultaneous first requests without a cookie have no shared owner.

### Modules 4.8.3–4.8.7 • Owned reads, analysis and simulation

1. [Private request handling](../src/lib/private-api.ts) checks write origin, requires a live session and validates UUIDs. The [repository](../src/lib/owned.ts) filters by session, expiry and DEMO source in the query. Analysis access follows the parent report. Foreign and missing resources have the same response.
2. POST analysis accepts only an empty object. Lock the owner and check expiry again. Read the stored result for the report and active version, or compute all factors from the saved snapshot. One nested write persists metrics with ranked recommendation rows. Validate the complete response inside the transaction, then return 201 with Location after commit. Concurrent retries return 200 with the same ID and timestamp. The database unique key is a second safeguard.
3. GET analysis reads by analysis ID with explicit rank ordering. Replaying the same version does no new calculation. Keep response schemas compatible when introducing future versions.
4. Simulation takes the card from the owned report and uses integer paise. It performs no database write. The comparison always begins at the original balance, even after a successful scenario.

### Module 4.9 • Browser journey

The server renders the public catalogue. Cookie presence controls visibility of the logout button on reload. Every private API authenticates independently. Selection requests the report before analysis so a failed analysis can be retried using the existing snapshot. Refresh reads both saved resources. Expiry returns to selection. Switching unmounts the simulator and discards its input. No report or cookie is copied into browser storage by the app.

The dashboard separates dated facts, prioritised actions and hypothetical results. Unknown DPD remains visible beside the observation count. Text accompanies charts and status colours. Keyboard users can open a recommendation directly into the amount field. On tab changes, a layout effect moves focus before paint. This lets someone open Coach, focus the question field immediately and press Enter without a delayed panel focus interrupting submission. Font files and illustrations are local.

### Modules 4.10.1–4.10.4 • Measurement and verification

Overview selects content from the snapshot and analysis. A report with no score, accounts or enquiries gets a first-report guide. When utilisation and payment history are missing and an overdue or unfamiliar account is flagged, the summary shows account details. For example, River Bank’s ₹25,000 comes from its reported overdue amount and the review link focuses its account ID. Hill Finance is counted separately for verification. These display choices leave v1 metrics, ranking and readiness decisions unchanged.

Coach keeps recognition answers in memory by account ID. They survive tab changes and report refreshes, and clear on profile switch, session end, expiry or page reload. For example, marking River Bank unfamiliar leaves Hill Finance independent and the original analysis intact. No answer goes to storage, analytics or the API. The Demo insights button, dialog and manual variant preview have been removed. Prompt assignment remains automatic.

Session storage holds only allowlisted counters and a per-tab variant. Exposure uses viewport intersection once per recommendation or eligible prompt per profile opening. A successful simulation increments usage every time and completion only once after exposure. Refresh preserves that distinction. Blocked storage falls back to the generic prompt and suppresses counters. See [test procedure, limits and pre-release work](verification.md).

### Module 4.11 • Privacy-first AI Coach

[Report chat](../src/app/report-chat.tsx) adds a fourth **Coach** tab backed by `POST /api/v1/analyses/{id}/coach`. [The orchestrator](../src/lib/coach.ts) enforces owner-scoped analysis and report loading before running deterministic prompt-injection, prediction and PII guardrails. Any new financial calculation stays in the pure engines.

[The provider adapter](../src/lib/coach-model.ts) calls the OpenAI Responses API with `gpt-6-luna` (`OPENAI_COACH_MODEL`, trimmed, default `gpt-6-luna`), `reasoning.effort: "none"`, `store: false`, `max_output_tokens: 100`, `parallel_tool_calls: false`, `redirect: "error"` and a 5.5 s timeout. OpenAI acts strictly as a structured intent router via a single `explain_report({ topic, detail })` function tool with `additionalProperties: false` and `topic` constrained to the server-computed candidate list. The model never receives the raw user question, names, lenders, amounts, dates, scores or UUIDs—only allowlisted vocabulary keywords, active recommendation signal codes, candidate topics, intent and the previous topic.

| Safeguard | Behaviour |
|---|---|
| Hallucination prevention | Arbitrary provider text is discarded by Zod validation. All prose and numbers are rendered locally from the owned snapshot, and repayment math executes through `simulateRepayment()`. |
| Ambiguous amount safety | `scenarioAmount()` accepts one positive INR amount (up to 2 decimal places) and rejects negative, zero, scientific notation, ranges or unrecognised trailing units. |
| Fallback & kill switch | Missing key, `COACH_AI=off`, HTTP errors (including `429`), timeout, invalid tool output or rate limiting fall back cleanly to deterministic local explanations (`source: "local"`). |
| Cost & rate controls | In-memory allowance caps provider calls at 6/min per session owner and 30/min per process. Shared client-aware limiting is still required before public hosting. |
| Session revocation race | The route rechecks `requireSession()` after awaiting the provider so a session revoked mid-flight returns `401` with no answer body. |
| Safe observability | With `COACH_METRICS=on`, `coach_provider` logs only coarse outcomes (`success`, `http_429`, `http_error`, `timeout`, `invalid_output`, `network_error`, `rate_limited`), latency in ms and token counts. |

A future optional phase could add LLM-phrased explanations over validated JSON with numeric fact-checking, keeping this strict router and local renderer as the guaranteed fallback.

### Loan Readiness Calculators • FOIR v1 and LTV v1

- **[FOIR](../src/lib/foir.ts)** (`calculateFoir`, `prefillObligationsFromReport`): Pure BigInt-paise engine sharing `ruleVersion` (`v1`). Computes `FOIR = (existingObligations + proposedEMI) ÷ grossMonthlyIncome`, classifies using exact integer cross-products before half-up rounding (`≤ 40%` `COMFORTABLE`, `≤ 55%` `STRETCHED`, `> 55%` `HIGH`), and computes `maxProposedEmiPaise` against an illustrative 50% total cap (floored and clamped at `0`). Zero income returns `null` metrics with `ZERO_INCOME`. Because credit reports do not store billed EMIs, `prefillObligationsFromReport()` estimates an illustrative 5% minimum only on active recognised individual cards and lists active recognised individual loans separately (`unestimatedLoanAccountIds`) without inventing EMIs or including unrecognised entries.
- **[LTV](../src/lib/ltv.ts)** (`calculateLtv`): Pure BigInt-paise engine sharing `ruleVersion` (`v1`). Accepts either `loanAmountPaise` or `downPaymentPaise` (strict union, rejects conflicting or negative inputs and down payment above property value). Applies the RBI individual housing loan LTV ceilings by **loan amount** ([RBI Master Direction / housing finance guidelines](https://www.rbi.org.in)): **90%** up to ₹30 lakh (`300000000` paise), **80%** above ₹30 lakh to ₹75 lakh (`750000000` paise), and **75%** above ₹75 lakh. Stamp duty, registration and documentation charges are excluded from property value, and lenders may apply stricter caps. Exact integer cross-products classify `WITHIN_LIMIT`, `ABOVE_LIMIT` and `EXCEEDS_VALUE`; zero property value returns `null` metrics with `ZERO_PROPERTY_VALUE`.
- **[Home loan savings](../src/lib/loan-savings.ts)** (`calculateLoanSavings`): Computes current vs new EMI, total interest, gross/net saving, break-even month (null when saving ≤ 0 or fees exceed gross saving), a 4-step rate-cut ladder (`0.25%`–`1.00%`), and a yearly balance/cumulative-interest schedule. Compounding uses IEEE-754 double precision rounded to the nearest paise (±1 paisa/month tolerance). Rendered via a dependency-free, accessible inline SVG line chart in [loan-tools.tsx](../src/app/loan-tools.tsx) instead of adding an external chart library.
- **[90-day action plan](../src/lib/action-plan.ts)** (`buildActionPlan`, `buildPlanIcs`): Deterministically maps saved analysis recommendations (`plan-v1`) into `WEEK_1`, `WEEKS_2_4`, `WEEKS_5_8` and `WEEKS_9_13`, with recurring Day 30/60/90 report check-ins and an RFC 5545 `.ics` export. Completion checkboxes stay in browser `sessionStorage` for now; a future `PlanTaskState` table would support cross-device persistence.
- **[Borrowing readiness](../src/lib/readiness.ts)** (`buildReadiness`, version `readiness-v1`): Pure, deterministic gate check over saved analysis, owned snapshot and optional `FoirResult`. Evaluates five gates (`NO_CURRENT_OVERDUE`, `UTILISATION_UNDER_30`, `ENQUIRIES_UNDER_THRESHOLD`, `NO_UNVERIFIED_ACCOUNTS`, `FOIR_COMFORTABLE`). Reuses exact integer cross-products from [utilisation.ts](../src/lib/utilisation.ts) and computes minimum total repayment to drop **strictly under 30%** (`maxBalance = ceil(30 × limit / 100) - 1`, `minRepay = balance - maxBalance`, so Rahul’s `₹80,000 / ₹1,00,000` returns **`₹50,000.01`**). Reuses `enquiryReviewThreshold` (`4`) and exported `sixMonthsEarlier()` from [credit-enquiries.ts](../src/lib/credit-enquiries.ts) by walking forward day-by-day so month-end and leap-year clamping match v1 exactly. Overall precedence is `VERIFY_FIRST` → `NOT_YET` → `NEEDS_INPUT` → `READY`. `earliestPossibleDate` is returned only when every non-ready gate has a computable date. Unknown or missing data stays `NEEDS_INPUT`.
- **[Negotiation pack](../src/lib/negotiation-pack.ts)** (`buildNegotiationPack`, version `negotiation-v1`): Pure deterministic builder combining saved analysis facts and user-supplied home-loan inputs. Precedence: **`RESOLVE_FIRST`** if any current overdue or `recognised === false` account exists; **`BUILD_FIRST`** if eligible card utilisation is not `LOW` (`>= 30%`) or any known late payment exists (pointing to the 90-day plan tab); both return no email, strengths, ladder or talking points. When **`ELIGIBLE`**, `strengths` includes only favourable facts (`LOW` utilisation, `100%` on-time with `>= 50%` coverage, zero overdue and account age), reuses `calculateLoanSavings().rateCutLadder`, builds a plain email template containing only bracketed placeholders (`[Your name]`, `[Loan account number]`, `[Contact number]`, `[Bank name]`), 5 call talking points, a verify-before-sending checklist and lender-decides disclaimers. Zero AI-generated copy.
- **[Show the maths drawers](../src/lib/math-explanations.ts)** (`explain-v1`): Pure formatters paired with the semantic `<details>`/`<summary>` component [maths-drawer.tsx](../src/app/maths-drawer.tsx). Renders formula, inputs, exclusions and rule version directly from existing engine outputs beside Overview factor cards and Loan tools results (`FOIR`, `LTV`, `Savings`), with native keyboard support and zero extra API calls.
- **v2 persona expansion**:
  - **Policy configs** (`src/config/policies/*.v1.json`, validated by [policy-config.ts](../src/lib/policy-config.ts)): Versioned JSON files carry `id`, `version`, `verifiedOn`, `needsVerification` and official `sources`. See [why-policy-config.md](decisions/why-policy-config.md).
  - **Multi-card allocation (`allocate-v1`)**: [card-portfolio.ts](../src/lib/card-portfolio.ts) + [allocate-repayment.ts](../src/lib/allocate-repayment.ts) + [card-portfolio-view.tsx](../src/app/card-portfolio-view.tsx) prove overall utilisation depends only on total repaid while allocation changes per-card hot spots and approximate interest cost.
  - **Student education loan (`student-guide-v2` / `moratorium-v1`)**: [moratorium.ts](../src/lib/moratorium.ts) + [student-loan-guide.ts](../src/lib/student-loan-guide.ts) + [student-loan-view.tsx](../src/app/student-loan-view.tsx) compose shared `calculateEmiPaise` and `calculateFoir` with labelled moratorium scenarios, income-only scheme flags, strict result validation and an editable admission status that changes the document checklist.
  - **Small-business starter (`business-path-v2` / `cashflow-metrics-v1`)**: [cashflow-metrics.ts](../src/lib/cashflow-metrics.ts) + [business-funding-path.ts](../src/lib/business-funding-path.ts) + [business-path-view.tsx](../src/app/business-path-view.tsx) provide strict result validation, an explicit state/UT selector, separate goods and services threshold state sets, inter-state service exception handling, e-commerce/Section 9(5) review inputs, ordered formalisation steps, inline SVG cash-flow bars and Mudra ladder guidance (never approval predictions).

#### V2 release review decisions (28 December 2026)

- Student admission is a user input, defaulting to “Not confirmed yet”; the engine returns the same status and chooses the corresponding first checklist step. This avoids presenting an unconfirmed admission as a fact.
- GST input now carries the business state/UT, supply type, inter-state indicator, e-commerce indicator and a Section 9(5) operator-paid-tax review flag. Threshold state groups differ for exclusive goods and services. Mixed supplies use the service threshold conservatively. This remains an educational screening guide: commodity-specific, exempt-supply, place-of-supply, aggregate-turnover and other Section 24 exceptions are not fully evaluated.
- Both student and business guide builders parse their complete output through strict Zod schemas. The engine versions advanced to `student-guide-v2` and `business-path-v2`; policy references record the source documents used.
- No live v2 screenshot or database-backed v2 journey is claimed until it runs against an isolated disposable database. The existing `.env.local` points at a shared Neon branch; do not use it for destructive or synthetic integration checks.

## Entity relationships

```mermaid
erDiagram
  DemoSession ||--o{ Report : owns
  Report ||--o{ Account : contains
  Account ||--o{ Payment : records
  Report ||--o{ Enquiry : lists
  Report ||--o{ Analysis : produces
  Analysis ||--o{ Recommendation : ranks
  DemoSession {
    uuid id PK
    string tokenDigest UK
    timestamp expiresAt
  }
  Report {
    uuid id PK
    uuid sessionId FK
    string profileId
    string source
    string bureau
    string modelVersion
    int score
    date reportDate
  }
  Account {
    uuid id PK
    uuid reportId FK
    string lender
    enum type
    enum status
    enum ownership
    boolean recognised
    boolean secured
    date openedOn
    date reportedOn
    bigint limitPaise
    bigint balancePaise
    bigint overduePaise
  }
  Payment {
    uuid accountId PK, FK
    date period PK
    int dpd
  }
  Enquiry {
    uuid id PK
    uuid reportId FK
    enum kind
    string lender
    date madeOn
  }
  Analysis {
    uuid id PK
    uuid reportId FK
    string ruleVersion
    timestamp createdAt
    jsonb metrics
  }
  Recommendation {
    uuid analysisId PK, FK
    int rank PK
    string ruleId
    enum severity
    jsonb evidence
    string reason
    string action
  }
```

[Schema](../prisma/schema.prisma) defines nullability and indexes. [Initial SQL](../prisma/migrations/202612220001_init/migration.sql) adds checks for nonnegative money, month starts, DPD, date order, demo score bounds and positive ranks. Session deletion cascades through all branches. Payment represents an account-month observation, never a transaction.

## Threat model and deployment controls

- A guessed UUID must yield the same 404 as a missing row. Scope every report query by authenticated session and expiry. Scope analysis through its report and account through the requested report. Test with two cookies and a mismatched account.
- Reject cross-origin writes, unknown fields, oversized requests and unrecognised fixture keys. Limit creation per client and session. Use short-lived opaque cookies and store only token digests. Delete expired browser sessions daily, excluding the reserved expired-fixture-owner seed. Require HTTPS and encrypted database storage for hosted use.
- Never log bodies, cookies, connection URLs or raw paths with identifiers. Log route templates, status and duration. Only allow fixed event names plus demo source, rule version and success. Disable replay and autocapture. Never forward amounts, scores, IDs or free text.
- Validate fixture dates and money before insertion. On duplicate creation use the database unique key and return the existing owned row. Roll back partial writes. Keep simulations side-effect free.
