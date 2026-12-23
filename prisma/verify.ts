import "./env";
import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
async function verify() {
  const owner = await db.demoSession.findUniqueOrThrow({
    where: { tokenDigest: "expired-fixture-owner" },
    include: {
      reports: { include: { accounts: { include: { payments: true } } } },
    },
  });
  assert.equal(owner.reports.length, 3);
  const card = owner.reports.find((r) => r.profileId === "rahul-v1")!
    .accounts[0];
  assert.equal(card.balancePaise, 8000000n);
  assert.equal(card.payments.filter((p) => p.dpd === null).length, 1);
  await assert.rejects(
    db.payment.create({
      data: { accountId: card.id, period: card.payments[0].period, dpd: 1 },
    }),
    { code: "P2002" },
  );
  await assert.rejects(
    db.payment.create({
      data: { accountId: card.id, period: new Date("2025-01-01"), dpd: -1 },
    }),
    /check constraint/i,
  );
  console.log(
    "Verified seed, unknown DPD, uniqueness and negative DPD constraint",
  );
}
verify().finally(() => db.$disconnect());
