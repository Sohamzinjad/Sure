import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET, POST, DELETE } from "../app/api/v1/session/route";
import {
  creationBudget,
  pruneExpiredSessions,
  requireSession,
} from "./session";

const store = vi.hoisted(() => ({
  create: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
}));
vi.mock("./db", () => ({ database: () => ({ demoSession: store }) }));
const origin = "https://demo.example";
const now = new Date("2026-12-22T12:00:00Z");
const rows = new Map<string, { id: string; expiresAt: Date }>();
function req(
  method: string,
  cookie?: string,
  from = origin,
  body = "{}",
  type = "application/json",
) {
  const headers = new Headers({ "Content-Type": type });
  if (cookie !== undefined) headers.set("cookie", cookie);
  if (from) headers.set("origin", from);
  return new Request(origin + "/api/v1/session", {
    method,
    headers,
    body: method === "POST" ? body : undefined,
  });
}
const cookieOf = (r: Response) => r.headers.get("set-cookie")!.split(";")[0];
const start = () => POST(req("POST"));
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("APP_ORIGIN", origin);
  rows.clear();
  vi.resetAllMocks();
  store.create.mockImplementation(async ({ data }) => {
    const row = { id: "internal-" + rows.size, expiresAt: data.expiresAt };
    rows.set(data.tokenDigest, row);
    return row;
  });
  store.findUnique.mockImplementation(
    async ({ where }) => rows.get(where.tokenDigest) ?? null,
  );
  store.updateMany.mockImplementation(async ({ where, data }) => {
    for (const row of rows.values())
      if (row.id === where.id) row.expiresAt = data.expiresAt;
    return { count: 1 };
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("creation stores only a digest and sets a host-only 24-hour cookie", async () => {
  const r = await start();
  expect(r.status).toBe(201);
  expect(r.headers.get("cache-control")).toContain("no-store");
  const header = r.headers.get("set-cookie")!;
  expect(header).toMatch(/^sc_demo=[A-Za-z0-9_-]{43};/);
  for (const flag of [
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Path=/",
    "Max-Age=86400",
  ])
    expect(header.toLowerCase()).toContain(flag.toLowerCase());
  expect(header).not.toMatch(/Domain=/i);
  const raw = cookieOf(r).slice(8);
  expect(store.create.mock.calls[0][0].data).toEqual({
    tokenDigest: createHash("sha256").update(raw).digest("hex"),
    expiresAt: new Date("2026-12-23T12:00:00Z"),
  });
  expect(await r.json()).toEqual({ expiresAt: "2026-12-23T12:00:00.000Z" });
});
test("two browsers have distinct owners, repeat POST and GET do not extend expiry", async () => {
  const a = await start(),
    b = await start();
  const ca = cookieOf(a),
    cb = cookieOf(b);
  expect(ca).not.toBe(cb);
  const owner = await requireSession(req("GET", ca));
  const other = await requireSession(req("GET", cb));
  expect(owner).toMatchObject({ id: "internal-0" });
  expect(other).toMatchObject({ id: "internal-1" });
  vi.advanceTimersByTime(86399999);
  for (const r of [
    await GET(req("GET", "theme=dark; " + ca)),
    await POST(req("POST", ca)),
  ]) {
    expect(r.status).toBe(200);
    expect(r.headers.has("set-cookie")).toBe(false);
    expect(await r.json()).toEqual({ expiresAt: "2026-12-23T12:00:00.000Z" });
  }
  expect(store.create).toHaveBeenCalledTimes(2);
});
test("missing cookie cannot authenticate or write", async () => {
  for (const r of [await GET(req("GET")), await DELETE(req("DELETE"))]) {
    expect(r.status).toBe(401);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect((await r.json()).error.code).toBe("SESSION_REQUIRED");
  }
  expect(store.create).not.toHaveBeenCalled();
  expect(store.findUnique).not.toHaveBeenCalled();
});
test.each([
  "sc_demo=",
  "sc_demo=bad",
  "sc_demo",
  "sc_demo=bad; sc_demo=bad",
  "sc_demo=expired-fixture-owner",
])("malformed or ambiguous cookie %s is cleared", async (cookie) => {
  const r = await POST(req("POST", cookie));
  expect(r.status).toBe(401);
  expect(r.headers.get("set-cookie")).toContain("Max-Age=0");
  expect(store.findUnique).not.toHaveBeenCalled();
  expect(store.create).not.toHaveBeenCalled();
});
test("unknown valid-shaped cookie never becomes a new session", async () => {
  const r = await POST(req("POST", "sc_demo=" + "A".repeat(43)));
  expect(r.status).toBe(401);
  expect(r.headers.get("set-cookie")).toContain("Max-Age=0");
  expect(rows.size).toBe(0);
});
test("exact expiry rejects even if browser retained its cookie", async () => {
  const c = cookieOf(await start());
  vi.advanceTimersByTime(86400000);
  const r = await GET(req("GET", c));
  expect(r.status).toBe(401);
  expect(r.headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await POST(req("POST", c))).status).toBe(401);
});
test("logout revokes only this owner, clears cookie, and rejects replay", async () => {
  const a = cookieOf(await start()),
    b = cookieOf(await start());
  const r = await DELETE(req("DELETE", a));
  expect(r.status).toBe(204);
  expect(r.headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await GET(req("GET", a))).status).toBe(401);
  expect((await GET(req("GET", b))).status).toBe(200);
});
test.each([
  "",
  "null",
  "https://demo.example.evil",
  "https://other.example",
  "http://demo.example",
])("reject origin %s on writes", async (from) => {
  for (const r of [
    await POST(req("POST", undefined, from)),
    await DELETE(req("DELETE", undefined, from)),
  ])
    expect(r.status).toBe(403);
  expect(store.create).not.toHaveBeenCalled();
  expect(store.updateMany).not.toHaveBeenCalled();
});
test.each([
  ["{", 400],
  ['{"sessionId":"owner"}', 400],
  ["null", 400],
  [" ".repeat(4095) + "{}", 413],
])("reject invalid POST body %#", async (body, status) => {
  expect((await POST(req("POST", undefined, origin, body))).status).toBe(
    status,
  );
  expect(rows.size).toBe(0);
});
test("reject non-JSON POST", async () =>
  expect(
    (await POST(req("POST", undefined, origin, "{}", "text/plain"))).status,
  ).toBe(415));
test("loopback HTTP is explicit, remote HTTP fails closed", async () => {
  const local = "http://127.0.0.1:3000";
  vi.stubEnv("APP_ORIGIN", local);
  const r = await POST(req("POST", undefined, local));
  expect(r.status).toBe(201);
  expect(r.headers.get("set-cookie")).not.toMatch(/secure/i);
  vi.stubEnv("APP_ORIGIN", "http://remote.example");
  expect(
    (await POST(req("POST", undefined, "http://remote.example"))).status,
  ).toBe(503);
});
test("database errors do not leak detail or erase cookies", async () => {
  store.findUnique.mockRejectedValueOnce(Error("private connection details"));
  const r = await GET(req("GET", cookieOf(await start())));
  expect(r.status).toBe(503);
  expect(await r.text()).not.toContain("private");
  expect(r.headers.has("set-cookie")).toBe(false);
});
test("creation budget recovers and leaves existing sessions usable", async () => {
  const c = cookieOf(await start());
  vi.spyOn(creationBudget, "take").mockReturnValueOnce(false);
  const r = await start();
  expect(r.status).toBe(429);
  expect(r.headers.has("retry-after")).toBe(true);
  expect((await POST(req("POST", c))).status).toBe(200);
  vi.advanceTimersByTime(60000);
  expect((await start()).status).toBe(201);
});
test("cleanup restricts deletion to expired browser sessions and protects fixture owner", async () => {
  await pruneExpiredSessions();
  expect(store.deleteMany).toHaveBeenCalledWith({
    where: {
      expiresAt: { lte: now },
      tokenDigest: { not: "expired-fixture-owner" },
    },
  });
});

test("actual budget resets at one minute", async () => {
  const { makeBudget } = await import("./session");
  const budget = makeBudget(2);
  expect([budget.take(), budget.take(), budget.take()]).toEqual([
    true,
    true,
    false,
  ]);
  vi.advanceTimersByTime(59999);
  expect(budget.take()).toBe(false);
  vi.advanceTimersByTime(1);
  expect(budget.take()).toBe(true);
});
test("a failed database logout does not claim success", async () => {
  const cookie = cookieOf(await start());
  store.updateMany.mockRejectedValueOnce(Error("private"));
  const result = await DELETE(req("DELETE", cookie));
  expect(result.status).toBe(503);
  expect(result.headers.has("set-cookie")).toBe(false);
  expect((await GET(req("GET", cookie))).status).toBe(200);
});
test("production requires an explicit origin even for a previously valid cookie", async () => {
  const cookie = cookieOf(await start());
  vi.stubEnv("APP_ORIGIN", "");
  expect((await GET(req("GET", cookie))).status).toBe(503);
});
test("a cross-origin logout leaves a valid session intact", async () => {
  const cookie = cookieOf(await start());
  expect(
    (await DELETE(req("DELETE", cookie, "https://evil.example"))).status,
  ).toBe(403);
  expect((await GET(req("GET", cookie))).status).toBe(200);
});
