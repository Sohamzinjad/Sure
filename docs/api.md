# REST v1

The [strict Zod schemas](../src/lib/contracts.ts) define all JSON fields, enums and nullability. Responses are unwrapped. Resource IDs are UUIDs. Date-only fields use YYYY-MM-DD, timestamps use UTC ISO 8601, and INR amounts use unsigned decimal **strings in paise** up to 18 digits without leading zeros. Percentages are numbers, with null for unavailable.

| Method and path | Input schema | Success schema | State |
|---|---|---|---|
| GET /health | none | 200 health | Live locally, process liveness only |
| GET /api/v1/demo-profiles | none | 200 profiles | Live locally, fixed list |
| POST /api/v1/session | startSession (`{}`) | 201 sessionStatus or 200 existing | Implemented |
| GET /api/v1/session | sc_demo cookie | 200 sessionStatus | Implemented |
| DELETE /api/v1/session | sc_demo cookie, no body | 204 empty | Implemented |
| POST /api/v1/reports | createReport | 201 report or 200 existing | Implemented |
| GET /api/v1/reports/{id} | path | 200 report | Implemented |
| POST /api/v1/reports/{id}/analyses | createAnalysis | 201 analysis or 200 existing | Implemented |
| GET /api/v1/analyses/{id} | path | 200 analysis | Implemented |
| POST /api/v1/analyses/{id}/coach | coachInput | 200 coachResponse | Implemented |
| GET /api/v1/analyses/{id}/plan | path | 200 actionPlan | Implemented |
| GET /api/v1/analyses/{id}/readiness | path | 200 readinessReport | Implemented |
| POST /api/v1/analyses/{id}/negotiation-pack | negotiationPackInput | 200 negotiationPackResult | Implemented |
| POST /api/v1/analyses/{id}/card-allocation | allocationInput | 200 allocationResult | Implemented |
| POST /api/v1/tools/student-loan-guide | studentGuideInput | 200 studentGuideResult | Implemented (owner-session required) |
| POST /api/v1/tools/business-funding-path | businessPathInput | 200 businessPathResult | Implemented (owner-session required) |
| POST /api/v1/tools/foir | foirInput | 200 foirResult | Implemented (stateless) |
| POST /api/v1/tools/ltv | ltvInput | 200 ltvResult | Implemented (stateless) |
| POST /api/v1/tools/loan-savings | loanSavingsInput | 200 loanSavingsResult | Implemented (stateless) |
| POST /api/v1/simulations/utilisation | simulate | 200 simulation | Implemented |

## Session and retries

Health and catalogue GETs are public. POST /api/v1/session accepts only an empty JSON object. Without a cookie it creates an anonymous owner and issues sc_demo with HttpOnly, SameSite=Lax, Path=/, Max-Age=86400, no Domain and Secure over HTTPS. GET and repeat POST return only expiresAt in UTC, for example `{"expiresAt":"2026-12-24T08:00:00.000Z"}`. Neither extends the session. DELETE expires the database row and clears the cookie. A second DELETE returns 401. All responses use Cache-Control no-store.

POST and DELETE require Origin equal to APP_ORIGIN. POST requires application/json and a body of at most 4096 bytes. Missing required cookies return 401. Unknown, malformed, duplicate, expired or revoked cookies return 401 with Max-Age=0. Retry POST without the stale cookie to start over. Never send an owner ID or token in JSON. POST /api/v1/reports calls ensureSession after validating the request. Other private handlers call requireSession and filter resource queries by the returned owner and current expiry.

With the same cookie, report creation is unique by profileId. Analysis creation is unique by owned report and server-selected ruleVersion. Send Location on 201. On concurrent collision return the winning resource. A lost first cookie starts another isolated session. Simulation is repeatable with no writes. Fixed-size fixtures need no pagination.

## Creating a report

Send `{"profileId":"rahul-v1"}`, `{"profileId":"priya-v1"}` or `{"profileId":"sneha-v1"}` as the entire JSON body. Unknown fields and invalid profile IDs return 400 before session creation. The server uses its own versioned fixtures. A valid first request without a cookie starts a session in the same transaction. For parallel requests, first await POST /api/v1/session and share its cookie. Two independent requests without cookies intentionally receive separate sessions.

The 201 response sets Location to /api/v1/reports/{id}. This identifies the resource for the owner-scoped GET. A retry with the same cookie and profile ID returns 200 and the same stored JSON. Both responses are no-store and conform to the strict report schema. Requests cannot override owner, dates, amounts or account IDs. A failed transaction returns a generic 503 with no new cookie or Location. Expired or revoked cookies return 401.

## Walkthrough for the full journey

1. POST /api/v1/reports with `{"profileId":"rahul-v1"}`. Retain the cookie, report id and card id. The server maps the fixture to a snapshot. It never accepts an owner or balance from the client.
2. POST /api/v1/reports/{id}/analyses with `{}`. Expect metrics.utilisation.overallPct of 80 and ranked recommendations. GET /api/v1/analyses/{id} uses the returned analysis ID.
3. POST /api/v1/simulations/utilisation using the IDs from step 1. Illustrative request and response follow.

```json
{
  "reportId": "00000000-0000-4000-8000-000000000001",
  "accountId": "00000000-0000-4000-8000-000000000002",
  "repaymentPaise": "3000000"
}
```

```json
{
  "reportId": "00000000-0000-4000-8000-000000000001",
  "accountId": "00000000-0000-4000-8000-000000000002",
  "reportDate": "2026-12-22",
  "ruleVersion": "v1",
  "simulated": true,
  "before": {"overallPct":80,"cards":[{"accountId":"00000000-0000-4000-8000-000000000002","pct":80}]},
  "after": {"overallPct":50,"cards":[{"accountId":"00000000-0000-4000-8000-000000000002","pct":50}]}
}
```

4. GET the report again. Its balancePaise remains "8000000". The engine subtracts 3000000 from 8000000 in memory and divides the remaining 5000000 by the unchanged limit of 10000000.

## Error contract

```json
{"error":{"code":"INVALID_REPAYMENT","message":"Check card eligibility and the reported balance."}}
```

| HTTP | Code | Trigger |
|---|---|---|
| 400 | INVALID_REQUEST | Invalid JSON, UUID, profile key, extra field or invalid amount format including zero |
| 401 | SESSION_REQUIRED | Missing required session or expired cookie |
| 403 | FORBIDDEN | Origin check failed |
| 404 | NOT_FOUND | Absent or unowned resource, including mismatched card and report |
| 413 / 415 | INVALID_REQUEST | Body too large or unsupported media type |
| 422 | INVALID_REPAYMENT | Ineligible owned account or amount above reported balance |
| 429 | RATE_LIMITED | Request limit exceeded, include Retry-After |
| 503 | INTERNAL | Private service unavailable, including transaction failure |
| 500 | INTERNAL | Generic failure with no diagnostic details |

## Payment metrics in the analysis response

The analysis metrics object includes the [paymentMetrics fields](../src/lib/contracts.ts). For Rahul the engine returns observedPeriods 2, unknownPeriods 1, onTimePeriods 1, latePeriods 1, onTimePct 50 and coveragePct 66.67. Each delays entry includes accountId, period (first day of the month) and positive dpd. overdueAccountIds and unknownOverdueAccountIds are independent of delays. Both arrays are empty for Rahul. Read the reported amount from the corresponding report account.

## Credit age and mix in the analysis response

The [creditAgeMetrics fields](../src/lib/contracts.ts) live directly in analysis.metrics. oldestMonths, newestMonths and averageMonths are null when no eligible opening dates are known. Zero means less than one completed month. secured, unsecured and unknownSecurity count eligible accounts by collateral status. unknownAge counts eligible accounts without an opening date, overlapping those three categories. The number used for the average is secured + unsecured + unknownSecurity − unknownAge.

## Enquiries in the analysis response

[enquiryMetrics](../src/lib/contracts.ts) adds recentHardEnquiries, recentSoftEnquiries, recentHardEnquiryIds, enquiryWindow and reviewEnquiries to analysis.metrics. enquiryWindow.startExclusive and enquiryWindow.endInclusive are UTC calendar dates. For Rahul the interval runs after 2026-06-22 through 2026-12-22. The October entry yields one hard enquiry, zero soft enquiries and reviewEnquiries false. IDs refer to the report’s enquiries and stay within the owned report flow. Never send them to analytics.

## Discrepancies in the analysis response

[discrepancyMetrics](../src/lib/contracts.ts) keeps unrecognisedAccountIds for explicit recognition denials. The discrepancies array contains code, accountIds, reason and action. Codes are UNRECOGNISED_ACCOUNT, POSSIBLE_DUPLICATE, CLOSED_WITH_AMOUNT, ZERO_CARD_LIMIT and STALE_REPORTING. Resolve the affected rows from the owned report. A possible duplicate group links multiple IDs. The separate dataGaps array contains accountId and fields for each incomplete account. A credit limit is expected only for an active card. Neither array changes report facts. Do not send evidence to analytics.

## Ranked recommendations in the analysis response

Module 4.7 implements the in-memory portion of the analysis response. The persistence layer supplies id and createdAt. Each recommendation inherits the analysis ruleVersion and contains a one-based rank, ruleId, severity, evidence, reason and action. The array may be empty. Evidence links to account IDs in the same snapshot. For enquiries use metrics.recentHardEnquiryIds. Values for overduePaise are decimal strings. Percentages and counts are numbers.

For Priya, rank 1 is CURRENT_OVERDUE with evidence value "2500000" on the River Bank account. Rank 2 is UNRECOGNISED_ACCOUNT on Hill Finance. Both have HIGH severity. See the [ranking table](architecture.md#module-47--combined-analysis-and-ranked-recommendations-v1) for ordering and exclusions.

## AI Coach endpoint

`POST /api/v1/analyses/{id}/coach` requires the same-origin header and a valid `sc_demo` session owning the analysis and its parent report. Request bodies are strict JSON objects containing `message` (trimmed, 1–400 chars) and optional `previous` topic (`priority`, `utilisation`, `payments`, `simulation`, `verification`, `age`, `enquiries` or `overdue`). Unknown fields return `400`. Missing/revoked sessions return `401`; foreign or missing analyses return `404`.

Responses return `Cache-Control: no-store` with `{ "reply": string, "topic": Topic | null, "source": "local" | "openai" }`. OpenAI receives only allowlisted keywords, signal codes, allowed topic enums, intent and `previous` topic—never raw questions, amounts, lender names, scores or IDs. Provider failures (including HTTP `429`), invalid tool arguments, timeouts, `COACH_AI=off` and missing keys degrade safely to `200` with `source: "local"`. The session is rechecked after any provider call before returning the reply.

## Loan tools and 90-day action plan

- `POST /api/v1/tools/foir`, `/api/v1/tools/ltv` and `/api/v1/tools/loan-savings` are stateless (no session required, no database writes) and enforce same-origin checks (`403`), `application/json` (`415`), 4096-byte body limit (`413`), strict Zod schemas (`400`) and `Cache-Control: no-store`.
- `GET /api/v1/analyses/{id}/plan` requires a valid `sc_demo` session owning the analysis and its parent report (`401`/`404`) and returns a deterministic `plan-v1` task list grouped across Weeks 1–13 with `Cache-Control: no-store`.
- `GET /api/v1/analyses/{id}/readiness` requires a valid `sc_demo` session owning the analysis and its parent report (`401`/`404`) and returns a deterministic `readiness-v1` assessment across five gates (`NO_CURRENT_OVERDUE`, `UTILISATION_UNDER_30`, `ENQUIRIES_UNDER_THRESHOLD`, `NO_UNVERIFIED_ACCOUNTS`, `FOIR_COMFORTABLE`) with `Cache-Control: no-store`. Missing income keeps `FOIR_COMFORTABLE` as `NEEDS_INPUT`.
- `POST /api/v1/analyses/{id}/negotiation-pack` requires a valid same-origin `sc_demo` session owning the analysis and its parent report (`401`/`403`/`404`), validates `negotiationPackInput` with strict Zod (`400`/`413`/`415`), and returns a deterministic `negotiation-v1` pack with `Cache-Control: no-store`. Current overdue or unrecognised accounts return `eligibility.status: "RESOLVE_FIRST"`; non-`LOW` utilisation or any known late payment returns `eligibility.status: "BUILD_FIRST"` pointing to the 90-day plan. Both withhold the email, strengths, ladder and talking points. When `ELIGIBLE`, `strengths` includes only favourable facts (`LOW` utilisation, `100%` on-time with `>= 50%` coverage, zero overdue and account age).
- `POST /api/v1/analyses/{id}/card-allocation` enforces same-origin, session and ownership (`400`/`401`/`403`/`404`/`422`), evaluates `HOT_SPOTS_FIRST` and `COST_FIRST` (`allocate-v1`) on open recognised cards with known balances/limits (disabling `COST_FIRST` when any eligible card lacks APR), and returns `Cache-Control: no-store`.
- `POST /api/v1/tools/student-loan-guide` and `POST /api/v1/tools/business-funding-path` require a valid same-origin `sc_demo` session (`401`/`403`/`400`/`422`), load versioned policy configs with provenance (`policyRefs`), and return `Cache-Control: no-store`.
