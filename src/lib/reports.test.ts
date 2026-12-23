import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../app/api/v1/reports/route";
import { demoSnapshot } from "./demo-snapshot";
import { fixtures } from "./fixtures";
import { report } from "./contracts";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  lock: vi.fn(),
  find: vi.fn(),
  insert: vi.fn(),
  create: vi.fn(),
  lookup: vi.fn(),
}));
vi.mock("./db", () => ({
  database: () => ({ $transaction: mocks.transaction }),
}));
const origin = "https://demo.example";
const owner = {
  id: "00000000-0000-4000-8000-000000000010",
  expiresAt: new Date("2099-01-01"),
};
const cookie = "sc_demo=" + "A".repeat(43);
function post(
  body: unknown = { profileId: "rahul-v1" },
  token?: string,
  from = origin,
  type = "application/json",
) {
  return POST(
    new Request(origin + "/api/v1/reports", {
      method: "POST",
      headers: {
        "content-type": type,
        origin: from,
        ...(token ? { cookie: token } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}
function stored(key: keyof typeof fixtures) {
  const snapshot = demoSnapshot(key);
  return {
    ...snapshot,
    profileId: key,
    sessionId: owner.id,
    bureau: fixtures[key].bureau,
    score: fixtures[key].score,
    modelVersion: null,
    accounts: snapshot.accounts.map((a) => ({
      ...a,
      reportId: snapshot.id,
      payments: a.payments.map((p) => ({ ...p, accountId: a.id })),
    })),
    enquiries: snapshot.enquiries.map((e) => ({ ...e, reportId: snapshot.id })),
  };
}
beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", origin);
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(async (callback) =>
    callback({
      demoSession: { create: mocks.create, findUnique: mocks.lookup },
      $queryRaw: mocks.lock,
      report: { findUnique: mocks.find, create: mocks.insert },
    }),
  );
  mocks.create.mockResolvedValue(owner);
  mocks.lookup.mockResolvedValue(owner);
  mocks.lock.mockResolvedValue([owner]);
  mocks.find.mockResolvedValue(null);
  mocks.insert.mockResolvedValue(stored("rahul-v1"));
});
afterEach(() => vi.unstubAllEnvs());

test("first POST issues a cookie and stores a nested server fixture under the owner", async () => {
  const r = await post();
  expect(r.status).toBe(201);
  const data = report.parse(await r.json());
  expect(r.headers.get("location")).toBe("/api/v1/reports/" + data.id);
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(r.headers.get("set-cookie")).toContain("HttpOnly");
  expect(mocks.transaction).toHaveBeenCalledTimes(1);
  expect(mocks.insert.mock.calls[0][0].data).toMatchObject({
    ...fixtures["rahul-v1"],
    sessionId: owner.id,
    profileId: "rahul-v1",
  });
  expect(data.accounts[0]).toMatchObject({
    balancePaise: "8000000",
    limitPaise: "10000000",
    overduePaise: "0",
    openedOn: "2023-01-01",
    payments: [
      { period: "2026-09-01", dpd: 0 },
      { period: "2026-10-01", dpd: null },
      { period: "2026-11-01", dpd: 7 },
    ],
  });
  expect(data.enquiries[0].madeOn).toBe("2026-10-09");
});
test("retry returns stored facts and never recreates or refreshes a snapshot", async () => {
  const prior = stored("rahul-v1");
  prior.score = 701;
  mocks.find.mockResolvedValue(prior);
  const r = await post(undefined, cookie);
  expect(r.status).toBe(200);
  expect((await r.json()).score).toBe(701);
  expect(mocks.lock).toHaveBeenCalledBefore(mocks.find);
  expect(mocks.find.mock.calls[0][0].where).toMatchObject({
    sessionId_profileId: { sessionId: owner.id, profileId: "rahul-v1" },
  });
  expect(r.headers.has("set-cookie")).toBe(false);
  expect(mocks.insert).not.toHaveBeenCalled();
});
test.each(["priya-v1", "sneha-v1"] as const)(
  "serialises nullable fields for %s",
  async (key) => {
    mocks.insert.mockResolvedValue(stored(key));
    const r = await post({ profileId: key }, cookie);
    expect(r.status).toBe(201);
    const result = report.parse(await r.json());
    expect(result.score).toBe(fixtures[key].score);
    expect(result.accounts.length).toBe(key === "priya-v1" ? 2 : 0);
    if (key === "priya-v1") expect(result.accounts[0].overduePaise).toBeNull();
  },
);
test.each([
  {},
  null,
  "{",
  { profileId: "unknown" },
  { profileId: "rahul-v1", sessionId: owner.id },
  { profileId: "rahul-v1", balancePaise: "0" },
])("reject bad payload %# before opening a transaction", async (body) => {
  expect((await post(body)).status).toBe(400);
  expect(mocks.transaction).not.toHaveBeenCalled();
});
test("origin, size and media checks happen before database access", async () => {
  expect((await post(undefined, cookie, "https://other.example")).status).toBe(
    403,
  );
  expect((await post(" ".repeat(4097))).status).toBe(413);
  expect((await post(undefined, cookie, origin, "text/plain")).status).toBe(
    415,
  );
  expect(mocks.transaction).not.toHaveBeenCalled();
});
test("revoked or malformed cookies cannot bootstrap new owners", async () => {
  mocks.lookup.mockResolvedValue(null);
  for (const c of [cookie, "sc_demo=bad"]) {
    const r = await post(undefined, c);
    expect(r.status).toBe(401);
    expect(r.headers.get("set-cookie")).toContain("Max-Age=0");
  }
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.insert).not.toHaveBeenCalled();
});
test.each(
  [[], [{ ...owner, expiresAt: new Date(0) }]].map((rows) => ({ rows })),
)(
  "recheck the locked session after a competing revocation %#",
  async ({ rows }) => {
    mocks.lock.mockResolvedValue(rows);
    const r = await post(undefined, cookie);
    expect(r.status).toBe(401);
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  },
);
test("database failure never leaks details or issues a new cookie", async () => {
  mocks.insert.mockRejectedValue(Error("private database detail"));
  const r = await post();
  expect(r.status).toBe(503);
  expect(r.headers.has("set-cookie")).toBe(false);
  expect(await r.text()).not.toContain("private");
});
test("invalid result fails inside the transaction", async () => {
  mocks.insert.mockResolvedValue({ ...stored("rahul-v1"), score: 12 });
  const r = await post();
  expect(r.status).toBe(503);
  await expect(mocks.transaction.mock.results[0].value).rejects.toThrow();
});

test.each(["account", "payment", "enquiry"] as const)(
  "future %s date aborts the transaction",
  async (kind) => {
    const row = stored("rahul-v1");
    const future = new Date("2027-01-01");
    if (kind === "account") row.accounts[0].reportedOn = future;
    if (kind === "payment") row.accounts[0].payments[0].period = future;
    if (kind === "enquiry") row.enquiries[0].madeOn = future;
    mocks.insert.mockResolvedValue(row);
    const r = await post();
    expect(r.status).toBe(503);
    expect(r.headers.has("set-cookie")).toBe(false);
    await expect(mocks.transaction.mock.results[0].value).rejects.toThrow(
      "INVALID_REPORT",
    );
  },
);
test("commit failure discards the prepared cookie and location", async () => {
  const run = mocks.transaction.getMockImplementation()!;
  mocks.transaction.mockImplementationOnce(async (callback) => {
    await run(callback);
    throw Error("commit failed");
  });
  const r = await post();
  expect(r.status).toBe(503);
  expect(r.headers.has("set-cookie")).toBe(false);
  expect(r.headers.has("location")).toBe(false);
});
