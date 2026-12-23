import assert from "node:assert/strict";
import pg from "pg";
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });
const connectionString = process.env.DATABASE_URL;
assert(connectionString, "Set DATABASE_URL");
const db = new pg.Client({ connectionString, connectionTimeoutMillis: 10000 });
await db.connect();
try {
  const { rows } = await db.query(`
    SELECT r."profileId" FROM "Report" r
    JOIN "DemoSession" s ON s.id = r."sessionId"
    WHERE s."tokenDigest" = 'expired-fixture-owner' AND r.source = 'DEMO'
    ORDER BY r."profileId"
  `);
  const ids = rows.map((row) => row.profileId);
  assert.deepEqual(ids, ["priya-v1", "rahul-v1", "sneha-v1"]);
  console.log("Postgres returned", ids.join(", "));
  async function get(path) {
    const response = await fetch(
      new URL(path, process.argv[2] ?? "http://127.0.0.1:3000"),
    );
    console.log("GET", path, response.status);
    assert.equal(response.status, 200);
    return response;
  }
  assert.deepEqual(await (await get("/health")).json(), { status: "ok" });
  const { items, source } = await (await get("/api/v1/demo-profiles")).json();
  assert.equal(source, "DEMO");
  assert.deepEqual(items.map((item) => item.profileId).sort(), ids);
  const html = await (await get("/")).text();
  for (const { name, scenario } of items) {
    assert(
      html.includes(">" + name + "<") && html.includes(">" + scenario + "<"),
    );
  }
  console.log(
    "PASS: API IDs match Postgres and all three demo profiles render",
  );
} finally {
  await db.end();
}
