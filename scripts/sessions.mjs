import assert from "node:assert/strict";
const origin = new URL(process.argv[2] || "http://localhost:3000").origin;
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
  throw Error("Use a local demo server");
async function step(label, method, status, cookie, from = origin, body = "{}") {
  const res = await fetch(origin + "/api/v1/session", {
    method,
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Origin: from,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: method === "POST" ? body : undefined,
  });
  assert.equal(res.status, status, label);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/i);
  const header = res.headers.get("set-cookie");
  const result = status === 204 ? null : await res.json();
  if (status === 201) {
    assert.ok(
      header?.includes("HttpOnly") &&
        header.includes("Max-Age=86400") &&
        /SameSite=Lax/i.test(header) &&
        header.includes("Path=/") &&
        !/domain=/i.test(header),
    );
    assert.equal(header.includes("Secure"), origin.startsWith("https:"));
  } else if ((status === 401 && cookie) || status === 204) {
    assert.ok(header?.includes("Max-Age=0"));
  } else assert.ok(!header);
  if (status === 201 || status === 200) {
    assert.ok(
      Object.keys(result).length === 1 &&
        Number.isFinite(Date.parse(result.expiresAt)),
    );
  }
  console.log(status, label);
  return { cookie: header?.split(";")[0], expiresAt: result?.expiresAt };
}

await step("No session", "GET", 401);
await step(
  "Cross-origin creation blocked",
  "POST",
  403,
  null,
  "https://other.example",
);
await step(
  "Client-selected owner blocked",
  "POST",
  400,
  null,
  origin,
  '{"sessionId":"other"}',
);
await step("Malformed cookie cleared", "POST", 401, "sc_demo=bad");
const a = await step("Start A", "POST", 201);
const b = await step("Start B", "POST", 201);
assert.ok(a.cookie !== b.cookie);
const repeat = await step("Reuse A", "POST", 200, a.cookie);
assert.equal(repeat.expiresAt, a.expiresAt);
await step("Read A", "GET", 200, a.cookie);
await step(
  "Cross-origin logout blocked",
  "DELETE",
  403,
  a.cookie,
  "https://other.example",
);
await step("Revoke A", "DELETE", 204, a.cookie);
await step("Replay A rejected", "GET", 401, a.cookie);
await step("B remains active", "GET", 200, b.cookie);
await step("Revoke B", "DELETE", 204, b.cookie);

// Optional integration check against a disposable, local PostgreSQL instance.
// Only change the row identified by the cookie just issued to this script.
if (process.env.SESSION_TEST_DATABASE) {
  const url = new URL(process.env.SESSION_TEST_DATABASE);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.search)
    throw Error("Expected a disposable local database");
  const { default: pg } = await import("pg");
  const { createHash } = await import("node:crypto");
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  try {
    const issued = await step("Start expiry test", "POST", 201);
    const digest = createHash("sha256")
      .update(issued.cookie.slice("sc_demo=".length))
      .digest("hex");
    const stored = await db.query(
      'SELECT "expiresAt" FROM "DemoSession" WHERE "tokenDigest" = $1',
      [digest],
    );
    assert.equal(stored.rowCount, 1);
    assert.equal(stored.rows[0].expiresAt.toISOString(), issued.expiresAt);
    await db.query(
      `UPDATE "DemoSession" SET "expiresAt" = now() - interval '1 second' WHERE "tokenDigest" = $1`,
      [digest],
    );
    await step("Database expiry enforced", "GET", 401, issued.cookie);
  } finally {
    await db.end();
  }
}
