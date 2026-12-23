import assert from "node:assert/strict";
import { report } from "../src/lib/contracts";
import { fixtures } from "../src/lib/fixtures";
import { database } from "../src/lib/db";
import { POST } from "../src/app/api/v1/reports/route";

const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const local = ["127.0.0.1", "localhost", "[::1]"];
assert.ok(local.includes(new URL(origin).hostname), "Local app only");
const path = origin + "/api/v1/reports";
const headers = { origin, "content-type": "application/json" };
async function send(profileId: string, cookie?: string) {
  const r = await fetch(path, {
    method: "POST",
    headers: { ...headers, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ profileId }),
    redirect: "error",
  });
  assert.ok(r.headers.get("cache-control")?.includes("no-store"));
  return r;
}
function cookieOf(r: Response) {
  const cookie = r.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie?.startsWith("sc_demo="));
  return cookie!;
}
async function run() {
  const session = origin + "/api/v1/session";
  const owner = await fetch(session, { method: "POST", headers, body: "{}" });
  assert.equal(owner.status, 201);
  const cookie = cookieOf(owner);
  const responses = await Promise.all(
    Array.from({ length: 10 }, () => send("rahul-v1", cookie)),
  );
  assert.equal(responses.filter((r) => r.status === 201).length, 1);
  assert.equal(responses.filter((r) => r.status === 200).length, 9);
  const reports = await Promise.all(
    responses.map(async (r) => report.parse(await r.json())),
  );
  const first = reports[0];
  for (const snapshot of reports) assert.deepEqual(snapshot, first);
  assert.equal(
    responses.find((r) => r.status === 201)?.headers.get("location"),
    "/api/v1/reports/" + first.id,
  );
  assert.equal(first.accounts[0].balancePaise, "8000000");
  assert.deepEqual(
    first.accounts[0].payments.map((p) => p.dpd),
    [0, null, 7],
  );
  assert.equal(first.enquiries.length, 1);
  console.log(
    "Rahul • ten concurrent POSTs, one 201 and nine 200s, identical report and child IDs",
  );
  const retry = await send("rahul-v1", cookie);
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), first);
  const second = await send("rahul-v1");
  assert.equal(second.status, 201);
  const cookieB = cookieOf(second);
  const b = report.parse(await second.json());
  assert.ok(
    cookieB !== cookie &&
      first.id !== b.id &&
      first.accounts[0].id !== b.accounts[0].id &&
      first.enquiries[0].id !== b.enquiries[0].id,
  );
  console.log(
    "Retry unchanged • second browser gets independent report, card and enquiry",
  );
  for (const key of ["priya-v1", "sneha-v1"]) {
    const r = await send(key, cookie);
    assert.equal(r.status, 201);
    const data = report.parse(await r.json());
    assert.equal(data.accounts.length, key === "priya-v1" ? 2 : 0);
    console.log(key, data.accounts.length, "accounts");
  }
  assert.equal((await send("invalid", cookie)).status, 400);
  const update = await fetch(path, {
    method: "PATCH",
    headers: { ...headers, cookie },
    body: "{}",
  });
  assert.equal(update.status, 405);
  if (process.env.REPORT_TEST_DATABASE) {
    const dbUrl = new URL(process.env.REPORT_TEST_DATABASE);
    assert.ok(
      local.includes(dbUrl.hostname) &&
        !dbUrl.search &&
        dbUrl.href === process.env.DATABASE_URL,
      "Use matching disposable local databases",
    );
    const db = database();
    try {
      const saved = await db.report.findUniqueOrThrow({
        where: { id: first.id },
      });
      assert.equal(
        await db.report.count({
          where: { sessionId: saved.sessionId, profileId: "rahul-v1" },
        }),
        1,
      );
      assert.equal(
        await db.account.count({ where: { reportId: first.id } }),
        1,
      );
      assert.equal(
        await db.payment.count({ where: { accountId: first.accounts[0].id } }),
        3,
      );
      assert.equal(
        await db.enquiry.count({ where: { reportId: first.id } }),
        1,
      );
      console.log(
        "PostgreSQL • one Rahul report, one card, three payments, one enquiry",
      );
      const counts = () =>
        Promise.all([
          db.demoSession.count(),
          db.report.count(),
          db.account.count(),
          db.payment.count(),
          db.enquiry.count(),
        ]);
      const before = await counts();
      // Only this isolated Node process sees the deliberately invalid nested fixture.
      const payments = fixtures["rahul-v1"].accounts.create[0].payments.create;
      payments.push({ ...payments[0] });
      try {
        const response = await POST(
          new Request(path, {
            method: "POST",
            headers,
            body: JSON.stringify({ profileId: "rahul-v1" }),
          }),
        );
        assert.equal(response.status, 503);
        assert.ok(!response.headers.has("set-cookie"));
        assert.deepEqual(await counts(), before);
      } finally {
        payments.pop();
      }
      console.log(
        "Duplicate payment rejected • all five table counts unchanged",
      );
    } finally {
      await db.$disconnect();
    }
  }
  async function logout(c: string) {
    const r = await fetch(session, {
      method: "DELETE",
      headers: { ...headers, cookie: c },
    });
    assert.equal(r.status, 204);
  }
  await logout(cookie);
  assert.equal((await send("rahul-v1", cookie)).status, 401);
  assert.equal((await send("rahul-v1", cookieB)).status, 200);
  await logout(cookieB);
  console.log(
    "Unknown profile 400 • PATCH 405 • revoked session 401 • other browser 200",
  );
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
