# Score Coach • Modules 4.8.3–4.10.4

## Score Coach v2 release follow-up (28 December 2026)

- Updated student admission from a hard-coded confirmed value to an editable confirmed/not-yet-confirmed input. The returned checklist now matches that input.
- Replaced the single GST special-category checkbox with a state/UT selector, separate lower-threshold state groups for exclusive goods and services, inter-state service handling, and an explicit e-commerce Section 9(5) review input. Mixed supply uses the service threshold conservatively. The result continues to call out exceptions the guide does not evaluate.
- Added strict output schemas to `student-guide-v2` and `business-path-v2`; policy configs now link to specific official source documents/pages.
- Focused unit verification passed: 12 tests across `student-loan-guide.test.ts` and `business-funding-path.test.ts`.
- Full repository check was started but stalled during the repository-wide lint step without diagnostics. A follow-up typecheck and full test run also stalled before returning output. These checks are not recorded as passed.
- Docker is unavailable on this machine and the existing server on port 3000 uses the shared Neon setup. No v2 database-backed browser journey or screenshot was captured, to avoid writing test sessions to that shared branch. Set up the documented disposable local PostgreSQL database, then rerun `npm run check`, `node scripts/journey.ts`, and the expanded browser checks before release.
- The Neon connection credential previously pasted into chat remains a rotation task. Rotate it in Neon, then update local environment secrets outside source control before any hosted deployment.

[Profile selection](previews/home1360.png) · [Rahul](previews/dashboard1360.png) · [Mobile simulation](previews/simulation390.png) · [Priya](previews/priya390.png)

## Repeat the checks

Use Node 24 and an isolated, migrated and seeded local PostgreSQL database following [local setup](../README.md#exercise-persistence-locally). Ensure both database URLs point to that database. Run the following from the project root.

```sh
npm run check
APP_ORIGIN=http://localhost:3000 SIMULATOR_EXPERIMENT=on npm start
```

In a second terminal, use the same origin and local database configuration. The scripts create and revoke synthetic sessions. The benchmark creates 35 sessions. Allow a minute between repeated benchmark runs for the creation budget to reset.

```sh
node scripts/smoke.mjs http://localhost:3000
node scripts/sessions.mjs http://localhost:3000
node --import tsx scripts/reports.ts http://localhost:3000
node --import tsx scripts/journey.ts http://localhost:3000
node --import tsx scripts/journey.ts http://localhost:3000 --bench
CHROME_CHANNEL=chrome node scripts/browser.mjs http://localhost:3000
```

The browser command uses installed Chrome. For bundled Chromium run `npx playwright install chromium` and omit CHROME_CHANNEL. [CI](../.github/workflows/check.yml) configures disposable PostgreSQL and Chromium, enables database-specific expiry and rollback checks and checks the seed again after cleanup. Timing measurements are local and separate from CI.

## Dry run on 23 December 2026

The new route and experience tests went in before implementation. The final local check passed 259 tests across 11 files, schema validation, generation, lint, TypeScript and the production build. The integration scripts exercised the compiled server and disposable PostgreSQL separately.

1. Choose Rahul. The app creates an anonymous session and an immutable report. Ten simultaneous snapshot requests sharing an existing cookie produced one 201 and nine 200 responses. Ten analysis requests did the same. All returned the same saved result within each batch. A deliberately duplicated payment aborted the snapshot transaction, leaving counts in all five tables unchanged.
2. Open Accounts. September was on time, October unknown and November seven days late. Punctuality is 1/2 or 50%. Observation coverage is 2/3 or 66.67%. Current overdue is ₹0. High utilisation ranks above the historical delay.
3. Simulate ₹30,000 against ₹80,000 on a ₹1,00,000 limit. The browser sends "3000000" paise. The simulated balance is ₹50,000 and utilisation falls from 80% to 50%. A separate ₹80,000 scenario reaches 0%. Fetching the original report and analysis returns identical data after both runs.
4. Switch to Priya. River Bank’s ₹25,000 overdue ranks first. Hill Finance requires verification and receives no payment prompt. Sneha has no score and no accounts. Her limited-history explanation and unavailable simulator avoid inventing a zero balance or score.
5. Revoke the session, then refresh. The report disappears and a fresh selection works. A failed analysis request also allows retry. Ending the new session clears access. Cleanup removed 47 expired owners in the combined run and preserved the seed.

| Edge case | Observed behaviour |
|---|---|
| Foreign report or analysis, including writes | 404 on all four new endpoints |
| Required session missing | 401 on all four |
| Wrong card paired with an owned report | 404 |
| Invalid UUID, extra fields, zero, negative or fractional paise | 400 |
| ₹80,000.01 against ₹80,000 or an ineligible owned account | 422 |
| Bad origin, oversized request or wrong content type | 403, 413 or 415 respectively |
| Failed database read or malformed analysis result | Generic 503 in route tests. Invalid output rejected inside the transaction. |
| Blocked browser storage | Generic prompt, report and simulator still usable |

## Browser and experiment

Chrome at 1360 × 920 and 390 × 844 passed keyboard activation, amount focus, Escape, retry, session loss, sign-out and overflow checks. axe reported zero violations for its WCAG 2.0 and 2.1 A/AA rules on seven views at each width. Manual screen-reader testing and other browser engines remain unverified.

The app assigns A or B with equal probability per tab. A opens a blank simulator. B offers Rahul an editable ₹30,000 example. Both use the same server rules. Set SIMULATOR_EXPERIMENT=off and restart to force A. The browser suite exercises both variants via session storage with the experiment enabled. Unit tests verify the off switch.

The hypothesis is that a specific example increases successful simulations. Compare cta_completed divided by cta_seen within each variant, counting at most one completion per exposed profile opening. Repeated simulations still contribute to simulator_used. A direct tab visit without exposure contributes only to usage. Repeat visits make these counters illustrative. No external analytics, replay, personal fields or real experiment. Before a real trial define the randomisation unit, sample size, duration and stop criteria. Watch for calculation errors, confusing suggestions and mistaken expectations of a real payment.

## Latency

The production build used loopback HTTP and local PostgreSQL. One creation and retry per fixture warmed both paths. Each timed group rotates across the three profiles and includes HTTP and JSON parsing. Session and report setup, client schema assertions and cleanup fall outside the timer. Percentiles use nearest ranks.

| Analysis request | Samples | p50 | p95 | Maximum |
|---|---:|---:|---:|---:|
| First creation | 100 | 3.54 ms | 4.37 ms | 6.00 ms |
| Existing version | 100 | 2.18 ms | 2.76 ms | 5.93 ms |

Both passed the 500 ms local p95 target. These sequential measurements exclude hosted networking, cold starts and sustained concurrent load.

## Security review

The two-session checks exercise [OWASP object-level authorisation guidance](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/). Private responses use no-store. Verified no-sniff, frame denial and no-referrer headers. [Response configuration](../next.config.ts) also limits base URLs, embedded objects and device permissions. The policy does not restrict script sources. See the [OWASP REST security checklist](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html).

Initial npm audit flagged four dependency entries across two advisories. Scoped npm overrides pin effect 3.22.6 under @prisma/config and mysql2 3.27.0 under Prisma. Both full and production-only audits then returned zero findings. Revisit the pins with the next Prisma upgrade. This is a local review, with no independent penetration test.

Before hosting, use a shared client-aware limiter, schedule expiry pruning, validate HTTPS cookie behaviour, verify encrypted storage and restrict database and proxy logs. The disposable database emitted synthetic row identifiers on intentional constraint failures. Keep those logs private and configure redaction and retention before hosting. Deployment requires explicit approval.

## Module 4.11 • AI Coach verification (23 December 2026)

- **Offline unit & route tests**: Added [coach.test.ts](../src/lib/coach.test.ts) (28 tests covering deterministic explanations, INR scenario parsing, PII/injection/prediction guardrails, strict tool-call validation, fallback on errors/429/timeout/invalid arguments, kill switch, rate limits and safe `COACH_METRICS=on` coarse outcomes) plus 2 ownership/session-recheck tests in [private-api.test.ts](../src/lib/private-api.test.ts).
- **Offline evaluation harness**: `node --import tsx scripts/coach-eval.ts` passed **13/13** cases across Rahul, Priya and Sneha with zero API spend, verifying zero snapshot mutation, no leaked lender names or amounts in outbound payloads, Priya's overdue-before-unfamiliar separation, Sneha's no-invented-score handling, ambiguous-unit rejection and `429` local fallback.
- **Live OpenAI smoke check**: `node --import tsx scripts/coach-smoke.ts` confirmed connectivity and auth against `https://api.openai.com/v1/responses` (`model: gpt-6-luna`), receiving HTTP `429` (`insufficient_quota` / `credit_balance_exhausted`). Because of the missing billing balance, live AI routing did not succeed yet; the application safely fell back to `source: "local"` with no crash or leaked details. Add OpenAI billing credits and use a freshly rotated key in `.env.local` before re-running `scripts/coach-smoke.ts`.
