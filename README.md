# Score Coach

Understand your credit. Improve your habits. Borrow smarter.

An independent portfolio prototype for prospective borrowers. All profiles are fictional. The first release should help someone identify one issue worth checking and explore a repayment without altering a report.

**Module 4 • 22 December 2026** — Design and initialisation complete. The homepage and API list three synthetic profiles backed by Neon Postgres. Health and profile listing work. Utilisation, repayment simulation and payment history work in memory. The remaining routes, session handling, other credit metrics, dashboard and analytics are planned.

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

Open [the profile preview](http://localhost:3000), [health](http://localhost:3000/health) or [the catalogue](http://localhost:3000/api/v1/demo-profiles). Only health runs without a database. Next.js reads the pooled DATABASE_URL from .env.local. Prisma Migrate uses DATABASE_URL_UNPOOLED when available. Keep both URLs on the same branch. Run `npm run check` for schema validation, client generation, lint, types, Vitest and production build.

With the server running, use `node scripts/smoke.mjs http://127.0.0.1:3000` to compare the catalogue and rendered page with a read-only database query. Adjust the port to match the server.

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

The example credentials are for local development only. Check DATABASE_URL before migrating. For an existing disposable PostgreSQL database set DATABASE_URL yourself and skip Docker. Seed creates one expired owner for the public synthetic catalogue. Never run prisma/verify.ts against production. Disposable verification attempts invalid inserts and expects both to fail. Browser sessions will copy fixtures separately. CI repeats the seed to check retry safety.

## Delivery order

1. **Done** — MVP boundary, architecture, contracts, migration, fixtures, basic routes and CI configuration.
2. **Module 4.6** — [Weighted utilisation and repayment](src/lib/utilisation.ts) implemented. Run `npm test -- src/lib/utilisation.test.ts` for the focused tests or `npx tsx scripts/utilisation.ts` for the synthetic walkthrough. Both work offline with installed dependencies.
   - **Module 4.6.2** — [Payment history and DPD](src/lib/payment-history.ts) implemented. Run `npm test -- src/lib/payment-history.test.ts` or `node --import tsx scripts/payment-history.ts` for Rahul’s cumulative dry run. His two known periods give 50% punctuality and 66.67% coverage across three supplied records. His reported overdue amount is zero.
   - **Next** — Add age, credit mix, enquiry and discrepancy rules, ranking, session isolation and REST persistence.
3. Build keyboard-accessible profile selection, dashboard and simulator. Exercise loading, unavailable and error states.
4. Verify event filtering, add a feature flag, test the full journey and measure performance. Review before deployment. Prepare a short demo and trade-off discussion.

Keep optional features behind the P0 release checks. No real reports, public deployment or external tracking.
# Sure
