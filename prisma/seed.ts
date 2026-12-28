import "./env";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { fixtures } from "../src/lib/fixtures";

if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
async function seed() {
  // Expired by design. Browser sessions always get independent copies.
  const tokenDigest = "expired-fixture-owner";
  const owner = await db.demoSession.upsert({
    where: { tokenDigest },
    update: {},
    create: {
      tokenDigest,
      expiresAt: new Date(0),
    },
  });

  // Re-running the seed must add fixture profiles introduced after the
  // reserved session was first created, while preserving existing reports.
  for (const [profileId, data] of Object.entries(fixtures)) {
    await db.report.upsert({
      where: { sessionId_profileId: { sessionId: owner.id, profileId } },
      update: {},
      create: {
        session: { connect: { id: owner.id } },
        profileId,
        ...data,
      },
    });
  }
}
seed().finally(() => db.$disconnect());
