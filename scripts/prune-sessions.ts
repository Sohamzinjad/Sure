import "../prisma/env";
import { database } from "../src/lib/db";
import { pruneExpiredSessions } from "../src/lib/session";

async function main() {
  try {
    const { count } = await pruneExpiredSessions();
    console.log("Expired demo sessions removed", count);
  } finally {
    await database().$disconnect();
  }
}
main().catch(() => {
  console.error("Session cleanup failed");
  process.exitCode = 1;
});
