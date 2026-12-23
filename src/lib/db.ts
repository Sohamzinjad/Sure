import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const shared = globalThis as typeof globalThis & { scoreCoachDb?: PrismaClient };

export function database() {
  if (shared.scoreCoachDb) return shared.scoreCoachDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Set DATABASE_URL");
  shared.scoreCoachDb = new PrismaClient({
    adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 10000 }),
  });
  return shared.scoreCoachDb;
}
