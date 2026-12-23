# System architecture

Target for P0. The homepage and catalogue API query Neon Postgres at request time. Health is a process check.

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

The [engine](../src/lib/utilisation.ts) takes report accounts in memory. Reject duplicate IDs across all account types before selecting cards. Each excluded card keeps a reason and null percentage. Only eligible cards contribute to both sums. Classify with integer cross-products before rounding. For example, 49.99999% rounds to 50% but remains MODERATE. Future recommendations must use the exact band. The current REST shape carries only percentages, so exposing reasons and bands in the UI will require a contract decision.

A simulation validates the request, copies the selected account with a reduced balance and runs the same calculation again. This takes O(n) time and O(n) space including the result, ID set and hypothetical accounts. The HTTP handler still needs to verify ownership. Run the [dry run](../scripts/utilisation.ts) with the README command.

### Module 4.6.2 • Payment history v1

[Payment history](../src/lib/payment-history.ts) shares the v1 rule version with utilisation. The caller loads each account and its payment rows from a single snapshot. The engine validates dates against the report and the account’s reporting date, detects duplicate account IDs and rejects duplicate months within one account.

Count one observation per supplied account-month across recognised individual accounts of all statuses. DPD zero counts as on time and positive DPD produces dated evidence. Null DPD affects only the unknown count and coverage. Punctuality divides on-time periods by observed periods. Coverage divides observed periods by supplied periods. Unlisted months are outside the denominator. Empty denominators yield null. Percentages round to two decimals.

Read overduePaise independently for the same eligible accounts. A positive amount flags the account, zero clears the flag and null puts it in the unknown list. Resolve amounts and dates from the original account snapshot for display. Keep unfamiliar accounts for discrepancy review. Sort historical evidence by period and ID for reproducible results.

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

## Threat model and required controls before enabling writes

- A guessed UUID must yield the same 404 as a missing row. Scope every report query by authenticated session and expiry. Scope analysis through its report and account through the requested report. Test with two cookies and a mismatched account.
- Reject cross-origin writes, unknown fields, oversized requests and unrecognised fixture keys. Limit creation per client and session. Use short-lived opaque cookies and store only token digests. Delete expired browser sessions daily, excluding the reserved expired-fixture-owner seed. Require HTTPS and encrypted database storage for hosted use.
- Never log bodies, cookies, connection URLs or raw paths with identifiers. Log route templates, status and duration. Only allow fixed event names plus demo source, rule version and success. Disable replay and autocapture. Never forward amounts, scores, IDs or free text.
- Validate fixture dates and money before insertion. On duplicate creation use the database unique key and return the existing owned row. Roll back partial writes. Keep simulations side-effect free.
