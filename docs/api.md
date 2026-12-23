# REST v1

The [strict Zod schemas](../src/lib/contracts.ts) define all JSON fields, enums and nullability. Responses are unwrapped. Resource IDs are UUIDs. Date-only fields use YYYY-MM-DD, timestamps use UTC ISO 8601, and INR amounts use unsigned decimal **strings in paise** up to 18 digits without leading zeros. Percentages are numbers, with null for unavailable.

| Method and path | Input schema | Success schema | State |
|---|---|---|---|
| GET /health | none | 200 health | Live locally, process liveness only |
| GET /api/v1/demo-profiles | none | 200 profiles | Live locally, fixed list |
| POST /api/v1/reports | createReport | 201 report or 200 existing | Planned |
| GET /api/v1/reports/{id} | path | 200 report | Planned |
| POST /api/v1/reports/{id}/analyses | createAnalysis | 201 analysis or 200 existing | Planned |
| GET /api/v1/analyses/{id} | path | 200 analysis | Planned |
| POST /api/v1/simulations/utilisation | simulate | 200 simulation | Planned |

## Session and retries

Public GETs need no session. First valid report POST without a cookie creates a random 32-byte opaque session and sets sc_demo with HttpOnly, SameSite=Lax, Path=/, Max-Age=86400 and Secure over HTTPS. Reject invalid or expired cookies with 401 and clear them. All other private routes require a valid cookie. Check Origin against the app origin on POST. Require application/json and limit bodies to 4 KiB. Use Cache-Control no-store for private responses.

With the same cookie, report creation is unique by profileId. Analysis creation is unique by owned report and server-selected ruleVersion. Send Location on 201. On concurrent collision return the winning resource. A lost first cookie starts another isolated session. Simulation is repeatable with no writes. Fixed-size fixtures need no pagination.

## Walkthrough for the upcoming implementation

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
{"error":{"code":"INVALID_REPAYMENT","message":"Repayment exceeds the reported balance."}}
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
| 500 | INTERNAL | Generic failure with no diagnostic details |

## Payment metrics in the planned analysis response

The analysis metrics object includes the [paymentMetrics fields](../src/lib/contracts.ts). For Rahul the engine returns observedPeriods 2, unknownPeriods 1, onTimePeriods 1, latePeriods 1, onTimePct 50 and coveragePct 66.67. Each delays entry includes accountId, period (first day of the month) and positive dpd. overdueAccountIds and unknownOverdueAccountIds are independent of delays. Both arrays are empty for Rahul. Read the reported amount from the corresponding report account.
