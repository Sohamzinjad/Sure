# Score Coach

Understand your credit. Improve your habits. Borrow smarter.

An independent portfolio prototype for prospective borrowers. All profiles are fictional. The first release should help someone identify one issue worth checking and explore a repayment without altering a report.

**Implemented through Module 4.11 (AI Coach)** — Choose a fictional profile, review its dated report and ranked recommendations, simulate a card repayment, or ask the privacy-first **Coach** tab. All REST v1 endpoints are implemented. [Local verification, AI evaluation and deployment prerequisites](docs/verification.md) cover the production build, browser tests, security review and timings.

[Release criteria](docs/mvp.md) · [Architecture, decisions and ER diagram](docs/architecture.md) · [REST contracts](docs/api.md) · [Prisma schema](prisma/schema.prisma)

## Run locally

Use Node 24 and npm. From this directory on a fresh checkout run

```sh
npm ci
npm run db:generate
# With a linked Neon project, check the selected branch before migrating
neon env pull
npm run db:migrate
npm run db:seed
npm run dev
```

Open [Score Coach](http://localhost:3000), [health](http://localhost:3000/health) or [the catalogue](http://localhost:3000/api/v1/demo-profiles). Only health runs without a database. Next.js reads the pooled DATABASE_URL from .env.local. Prisma Migrate uses DATABASE_URL_UNPOOLED when available. Keep both URLs on the same branch. Run `npm run check` for schema validation, client generation, lint, types, Vitest and production build.

With the server running, use `node scripts/smoke.mjs http://127.0.0.1:3000` to compare the catalogue and rendered page with a read-only database query. Adjust the port to match the server.

## Anonymous session walkthrough

Set APP_ORIGIN to the exact browser origin. Development defaults to `http://localhost:3000`. A production build requires an explicit value. Use HTTPS for any remote host. A local server can use an explicit loopback HTTP origin. Restart after environment changes. The existing DemoSession table is sufficient.

Run `npm test -- src/lib/session.test.ts` offline. With the app running against a disposable local database, run `node scripts/sessions.mjs http://localhost:3000` to exercise two cookie jars, invalid requests and logout. This creates and revokes test sessions. CI additionally sets SESSION_TEST_DATABASE to the same disposable loopback database for an independent timestamp and expiry check.

Maintenance command `node --import tsx scripts/prune-sessions.ts` deletes expired sessions and their dependent snapshots from the configured database. Verify the target before running. The catalogue owner is excluded. Schedule daily cleanup and add a shared client-aware rate limiter before public deployment.

## Report snapshot walkthrough

Run `npm test -- src/lib/reports.test.ts` offline. With the app running against a disposable local database, run `node --import tsx scripts/reports.ts http://localhost:3000`. This creates two demo sessions, sends ten simultaneous requests using one cookie, compares the responses, exercises all three profiles and revokes both sessions. Use the origin configured for the app.

For the additional database checks, CI explicitly sets REPORT_TEST_DATABASE and DATABASE_URL to the same disposable loopback database, and APP_ORIGIN to the local server origin. The script counts rows and injects a duplicate payment in its own process to verify rollback. Never run the database checks against a shared database.

## Exercise persistence locally

Use a dedicated local database in a checkout without .env.local or exported database URLs. These take precedence over .env. With Docker running, on first setup run

```sh
cp -n .env.example .env
docker compose up -d --wait db
npm run db:migrate
npm run db:seed
npx tsx prisma/verify.ts
npm run dev
# Stop the server before running docker compose stop db
```

The example credentials are for local development only. Check DATABASE_URL before migrating. For an existing disposable PostgreSQL database set DATABASE_URL yourself and skip Docker. Seed creates one expired owner for the public synthetic catalogue. Never run prisma/verify.ts against production. Disposable verification attempts invalid inserts and expects both to fail. Browser sessions copy fixtures separately. CI repeats the seed to check retry safety.

## Delivery order

1. **Done** — MVP boundary, architecture, contracts, migration, fixtures, basic routes and CI configuration.
2. **Module 4.6** — [Weighted utilisation and repayment](src/lib/utilisation.ts) implemented. Run `npm test -- src/lib/utilisation.test.ts` for the focused tests or `npx tsx scripts/utilisation.ts` for the synthetic walkthrough. Both work offline with installed dependencies.
   - **Module 4.6.2** — [Payment history and DPD](src/lib/payment-history.ts) implemented. Run `npm test -- src/lib/payment-history.test.ts` or `node --import tsx scripts/payment-history.ts` for Rahul’s cumulative dry run. His two known periods give 50% punctuality and 66.67% coverage across three supplied records. His reported overdue amount is zero.
   - **Module 4.6.3** — [Credit age and mix](src/lib/credit-age.ts) implemented. Run `npm test -- src/lib/credit-age.test.ts` for focused tests or `node --import tsx scripts/credit-age.ts` for all three profiles and calendar edge cases.
   - **Module 4.6.4** — [Credit enquiries](src/lib/credit-enquiries.ts) implemented. Run `npm test -- src/lib/credit-enquiries.test.ts` or `node --import tsx scripts/credit-enquiries.ts` to check the three profiles, calendar boundaries and invalid rows.
   - **Module 4.6.5** — [Discrepancy detection](src/lib/discrepancies.ts) implemented. Run `npm test -- src/lib/discrepancies.test.ts` or `node --import tsx scripts/discrepancies.ts`. The dry run combines payment and discrepancy checks on all three synthetic profiles, then exercises boundary cases.
   - **Module 4.7** — [Report analysis](src/lib/analysis.ts) and [ranked recommendations](src/lib/recommendations.ts) implemented. Run `npm test -- src/lib/recommendations.test.ts` or `node --import tsx scripts/recommendations.ts` for the three profiles and 13 edge cases. No database connection is needed.
   - **Module 4.8.1** — [Anonymous demo sessions](src/lib/session.ts) implemented. See [session API](docs/api.md#session-and-retries).
   - **Module 4.8.2** — [Report snapshots](src/lib/reports.ts) implemented. POST /api/v1/reports accepts a versioned demo profile ID. Retry with the same session to read the existing snapshot.
   - **Modules 4.8.3–4.8.7** — [Owned reads and analysis storage](src/lib/owned.ts), simulation and [HTTP integration tests](scripts/journey.ts).
3. **Module 4.9** — [Profile selection](src/app/coach.tsx), [dashboard, account history and repayment simulator](src/app/dashboard.tsx) with keyboard navigation and responsive layouts.
4. **Modules 4.10.1–4.10.4** — [Local event counters and experiment](src/lib/experience.ts), [browser tests](scripts/browser.mjs), performance measurements and security review. Set SIMULATOR_EXPERIMENT=off and reload after restarting to force the generic prompt.
5. **Module 4.11 — AI Coach** — [Privacy-first Coach orchestrator](src/lib/coach.ts), [OpenAI `gpt-6-luna` strict tool router](src/lib/coach-model.ts), `POST /api/v1/analyses/{id}/coach` and [Coach tab UI](src/app/report-chat.tsx). Configure `OPENAI_API_KEY` (server-only in `.env.local`), `COACH_AI=on|off`, `OPENAI_COACH_MODEL=gpt-6-luna` and `COACH_METRICS=on|off`. Run `node --import tsx scripts/coach-eval.ts` offline (0 API spend) or `node --import tsx scripts/coach-smoke.ts` for an explicit single-call live check.
6. **Loan readiness tools & 90-day plan (v1 / plan-v1)** — [FOIR](src/lib/foir.ts) (`scripts/foir.ts`), [LTV](src/lib/ltv.ts) (`scripts/ltv.ts`), [Home loan savings](src/lib/loan-savings.ts) (`scripts/loan-savings.ts`) and [90-day action plan](src/lib/action-plan.ts) (`scripts/action-plan.ts`, with `.ics` export), exposed via stateless `/api/v1/tools/*`, owner-scoped `GET /api/v1/analyses/{id}/plan`, and the **Loan tools** and **Plan** dashboard tabs.
7. **Next** — Deployment (Vercel + Neon, shared rate limiting, scheduled session pruning, rotated OpenAI key with credits, production verification) and slides/rehearsal. Deployment requires explicit permission.

Keep optional features behind the P0 release checks. No real reports, public deployment or external tracking.
