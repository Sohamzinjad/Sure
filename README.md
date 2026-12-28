# Score Coach

> **Prompt** — Create a solution that helps users improve their credit score

Score Coach helps borrowers read a credit report, choose what to work on first and track a 90-day plan. They can simulate a card repayment, check borrowing readiness and compare home-loan options. The demo uses fictional data and makes no score predictions or lending decisions.

[Run the demo locally](#run-locally) · [Live synthetic demo](https://sured-six.vercel.app/)

Under **Accounts**, answer Yes or No for each lender. Answers last until you switch profiles, end the session or reload the page. The report and analysis stay unchanged. Priya’s overview links directly to each loan for review. Sneha’s first report explains why there is no score yet. Rahul’s dashboard shows card usage and payment history.

## Four-journey demo

1. Start with Rahul for the existing credit-health loop and simulation.
2. Priya's portfolio journey shows why moderate total utilisation can hide near-limit cards.
3. Sneha's student-loan guide compares explicitly labelled moratorium assumptions and lets the user set admission status.
4. Imran's business guide maps formalisation steps and a funding ladder without predicting eligibility. GST inputs include the business state/UT and supply-type-specific thresholds.

The source and seeded demo catalogue include all four journeys. V2 engine inputs and outputs have offline route/unit coverage. A clean database-backed v2 browser pass and v2 screenshots are still pending; the current shared Neon branch must not be used for that integration run.

[Profile selection](docs/previews/home1360.png) · [Rahul dashboard](docs/previews/dashboard1360.png) · [Priya dashboard](docs/previews/priya390.png) · [Mobile simulator](docs/previews/simulation390.png) · [Loan tools](docs/previews/loan-tools1360.png) · [Plan](docs/previews/plan1360.png) · [Readiness](docs/previews/readiness1360.png)

[Local verification and limitations](docs/verification.md) · [Release criteria](docs/mvp.md) · [Architecture and decisions](docs/architecture.md) · [REST API contracts](docs/api.md) · [Prisma schema](prisma/schema.prisma)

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

Open [Score Coach](http://localhost:3000) and select Rahul, Priya, Sneha or Imran. Use a disposable local PostgreSQL database for live journey verification.

<details>
<summary><strong>Developer verification</strong></summary>

### Build and smoke checks

Use the default `npm run build` command on Vercel. It generates the Prisma client before Next.js compiles. Run migrations and seeding separately against the intended database.

Check [health](http://localhost:3000/health) or [the catalogue](http://localhost:3000/api/v1/demo-profiles). Only health runs without a database. Next.js reads the pooled DATABASE_URL from .env.local. Prisma Migrate uses DATABASE_URL_UNPOOLED when available. Keep both URLs on the same branch. Run `npm run check` for schema validation, client generation, lint, types, Vitest and production build.

With the server running, use `node scripts/smoke.mjs http://127.0.0.1:3000` to compare the catalogue and rendered page with a read-only database query. Adjust the port to match the server.

With a disposable local database and Playwright Chromium installed, run `node scripts/browser.mjs http://localhost:3000` to check desktop and mobile navigation, including immediate keyboard input in Coach.

### Anonymous session walkthrough

Set APP_ORIGIN to the exact browser origin. Development defaults to `http://localhost:3000`. A production build requires an explicit value. Use HTTPS for any remote host. A local server can use an explicit loopback HTTP origin. Restart after environment changes. The existing DemoSession table is sufficient.

Run `npm test -- src/lib/session.test.ts` offline. With the app running against a disposable local database, run `node scripts/sessions.mjs http://localhost:3000` to exercise two cookie jars, invalid requests and logout. This creates and revokes test sessions. CI additionally sets SESSION_TEST_DATABASE to the same disposable loopback database for an independent timestamp and expiry check.

Maintenance command `node --import tsx scripts/prune-sessions.ts` deletes expired sessions and their dependent snapshots from the configured database. Verify the target before running. The catalogue owner is excluded. Schedule daily cleanup and add a shared client-aware rate limiter before public deployment.

### Report snapshot walkthrough

Run `npm test -- src/lib/reports.test.ts` offline. With the app running against a disposable local database, run `node --import tsx scripts/reports.ts http://localhost:3000`. This creates two demo sessions, sends ten simultaneous requests using one cookie, compares the responses, exercises all three profiles and revokes both sessions. Use the origin configured for the app.

For the additional database checks, CI explicitly sets REPORT_TEST_DATABASE and DATABASE_URL to the same disposable loopback database, and APP_ORIGIN to the local server origin. The script counts rows and injects a duplicate payment in its own process to verify rollback. Never run the database checks against a shared database.

### Exercise persistence locally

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

</details>

## Delivery order

1. **Credit report analysis (v1)** — Synthetic profiles (Rahul, Priya, Sneha), PostgreSQL snapshots, anonymous expiring sessions, utilisation, payment history, credit age/mix, enquiries, discrepancy detection and ranked recommendations.
2. **Repayment simulator & dashboard** — Responsive UI with exact integer-paise card repayment simulation, local analytics counters and an A/B prompt experiment.
3. **Privacy-first AI Coach** — Optional OpenAI `gpt-6-luna` strict intent router with local deterministic rendering, fallback on errors/quota and offline evaluation harness (`scripts/coach-eval.ts`).
4. **Loan tools & 90-day plan** — FOIR, RBI-slab LTV, home loan savings simulator (rate-cut ladder + inline SVG chart) and deterministic `plan-v1` checklist with `.ics` export.
5. **Borrowing readiness (`readiness-v1`)** — Five-gate readiness view (`GET /api/v1/analyses/{id}/readiness`, dashboard card, `readiness_viewed` event and `scripts/readiness.ts`).
6. **Negotiation pack (`negotiation-v1`)** — Deterministic rate-review email, talking points and checklist (`POST /api/v1/analyses/{id}/negotiation-pack`, **Loan tools → Negotiation** sub-tab with copy/`.txt` download, `negotiation_pack_generated` event and `scripts/negotiation-pack.ts`).
7. **Show the maths drawers (`explain-v1`)** — Expandable formula, inputs, exclusions and rule-version panels beside Overview metrics and Loan tools results (`src/lib/math-explanations.ts`, `src/app/maths-drawer.tsx`).
8. **Score Coach v2 journeys** — Versioned policy configs (`src/config/policies/`), five-card portfolio allocation (`priya-cards-v1`, `allocate-v1`, **Portfolio** tab), student education-loan guide (`sneha-student-v1`, `student-guide-v2`, `moratorium-v1`, **Student guide** tab), and small-business funding path (`imran-business-v1`, `business-path-v2`, `cashflow-metrics-v1`, **Business guide** tab). Demo order: Rahul → Priya (five-card portfolio) → Sneha (student loan) → Imran (small business). Student and business engines enforce strict input and output schemas. GST guide uses separate state lists for goods and services and retains explicit legal-review caveats.
9. **Next** — Run the v2 browser journeys and capture screenshots against a disposable database; rotate the Neon credential previously exposed in chat; then complete hosted operational controls (shared rate limiting, scheduled session pruning and production monitoring). Deploy only with explicit permission.

Keep optional features behind the P0 release checks. Use synthetic reports only. No external tracking.
