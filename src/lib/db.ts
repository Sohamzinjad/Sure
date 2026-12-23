import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const shared = globalThis as typeof globalThis & {
  scoreCoachDb?: PrismaClient;
};

export function database() {
  if (shared.scoreCoachDb) return shared.scoreCoachDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Set DATABASE_URL");
  shared.scoreCoachDb = new PrismaClient({
    // Keep Prisma timestamp parameters and PostgreSQL results on the same clock.
    adapter: new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 10000,
      options: "-c timezone=UTC",
    }),
  });
  return shared.scoreCoachDb;
}
