import { test, expect, vi, beforeEach, afterEach } from "vitest";
import { GET as getReport } from "../app/api/v1/reports/[id]/route";
import { POST as analyse } from "../app/api/v1/reports/[id]/analyses/route";
import { GET as getAnalysis } from "../app/api/v1/analyses/[id]/route";
import { POST as simulate } from "../app/api/v1/simulations/utilisation/route";
import { POST as foirTool } from "../app/api/v1/tools/foir/route";
import { POST as ltvTool } from "../app/api/v1/tools/ltv/route";
import { POST as savingsTool } from "../app/api/v1/tools/loan-savings/route";
import { GET as getPlan } from "../app/api/v1/analyses/[id]/plan/route";
import { GET as getReadiness } from "../app/api/v1/analyses/[id]/readiness/route";
import { POST as postNegotiation } from "../app/api/v1/analyses/[id]/negotiation-pack/route";
import { POST as postCardAllocation } from "../app/api/v1/analyses/[id]/card-allocation/route";
import { POST as postStudentGuide } from "../app/api/v1/tools/student-loan-guide/route";
import { POST as postBusinessPath } from "../app/api/v1/tools/business-funding-path/route";
import { demoSnapshot } from "./demo-snapshot";
import { analysis, report, simulation } from "./contracts";
import { analyseReport } from "./analysis";
const db = vi.hoisted(() => ({
  demoSession: { findUnique: vi.fn() },
  report: { findFirst: vi.fn() },
  analysis: { findFirst: vi.fn(), create: vi.fn() },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}));
vi.mock("./db", () => ({ database: () => db }));
const origin = "https://demo.example";
const owner = { id: "owner", expiresAt: new Date("2099-01-01") };
const row = {
  ...demoSnapshot("rahul-v1"),
  bureau: "Fictional Bureau",
  score: 690,
  modelVersion: null,
  profileId: "rahul-v1",
};
const id = "90000000-0000-4000-8000-000000000001";
const saved = { ...analyseReport(row), id, createdAt: new Date(), report: row };
const context = (key = row.id) => ({ params: Promise.resolve({ id: key }) });
function request(body?: object, from = origin, auth = true) {
  return new Request(origin + "/api/v1/test", {
    method: body ? "POST" : "GET",
    headers: {
      Origin: from,
      "content-type": "application/json",
      ...(auth ? { Cookie: "sc_demo=" + "A".repeat(43) } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const input = {
  reportId: row.id,
  accountId: row.accounts[0].id,
  repaymentPaise: "3000000",
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_ORIGIN", origin);
  db.demoSession.findUnique.mockResolvedValue(owner);
  db.$transaction.mockImplementation((fn) => fn(db));
  db.$queryRaw.mockResolvedValue([owner]);
  db.report.findFirst.mockResolvedValue(row);
  db.analysis.findFirst.mockResolvedValue(saved);
  db.analysis.create.mockResolvedValue(saved);
});
afterEach(() => vi.unstubAllEnvs());
test("read report with owner and expiry predicates", async () => {
  const r = await getReport(request(), context());
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect(report.parse(await r.json()).score).toBe(690);
  expect(db.report.findFirst.mock.calls[0][0].where).toMatchObject({
    id: row.id,
    sessionId: owner.id,
    session: { expiresAt: { gt: expect.any(Date) } },
  });
});
test("read ranked results through owned report only", async () => {
  const r = await getAnalysis(request(), context(id));
  expect(analysis.parse(await r.json()).recommendations[0].ruleId).toBe(
    "HIGH_UTILISATION",
  );
  expect(db.analysis.findFirst.mock.calls[0][0].where).toMatchObject({
    id,
    report: {
      sessionId: owner.id,
      session: { expiresAt: { gt: expect.any(Date) } },
    },
  });
});
test("atomic first analysis stores metrics and ranked rows and returns Location", async () => {
  db.analysis.findFirst.mockResolvedValue(null);
  const r = await analyse(request({}), context());
  expect(r.status).toBe(201);
  expect(r.headers.get("location")).toBe("/api/v1/analyses/" + id);
  const result = analysis.parse(await r.json());
  expect(db.analysis.create.mock.calls[0][0].data).toMatchObject({
    reportId: row.id,
    ruleVersion: "v1",
    metrics: result.metrics,
    recommendations: { create: result.recommendations },
  });
  expect(db.$transaction).toHaveBeenCalledTimes(1);
});
test("same rule version returns previous analysis", async () => {
  const r = await analyse(request({}), context());
  expect(r.status).toBe(200);
  expect(db.analysis.create).not.toHaveBeenCalled();
  expect(db.analysis.findFirst.mock.calls[0][0].where).toMatchObject({
    reportId: row.id,
    ruleVersion: "v1",
    report: { sessionId: owner.id },
  });
});
test("reject revoked session after waiting for lock", async () => {
  db.$queryRaw.mockResolvedValue([]);
  expect((await analyse(request({}), context())).status).toBe(401);
  expect(db.analysis.create).not.toHaveBeenCalled();
});
test("all four routes reject missing cookie", async () => {
  const results = await Promise.all([
    getReport(request(undefined, origin, false), context()),
    getAnalysis(request(undefined, origin, false), context(id)),
    analyse(request({}, origin, false), context()),
    simulate(request(input, origin, false)),
  ]);
  expect(results.map((r) => r.status)).toEqual([401, 401, 401, 401]);
});
test("unknown and unowned resources share a generic 404", async () => {
  db.report.findFirst.mockResolvedValue(null);
  db.analysis.findFirst.mockResolvedValue(null);
  const results = await Promise.all([
    getReport(request(), context()),
    getAnalysis(request(), context(id)),
    analyse(request({}), context()),
    simulate(request(input)),
  ]);
  for (const r of results) {
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("NOT_FOUND");
  }
  expect(db.analysis.create).not.toHaveBeenCalled();
});
test("invalid UUIDs return 400", async () => {
  for (const r of [
    await getReport(request(), context("bad")),
    await getAnalysis(request(), context("bad")),
    await analyse(request({}), context("bad")),
  ])
    expect(r.status).toBe(400);
});
test("writes reject hostile origins and untrusted fields", async () => {
  for (const r of [
    await simulate(request(input, "https://elsewhere.example")),
    await analyse(request({}, "null"), context()),
  ])
    expect(r.status).toBe(403);
  for (const r of [
    await simulate(request({ ...input, balance: 2 })),
    await analyse(request({ ruleVersion: "fake" }), context()),
  ])
    expect(r.status).toBe(400);
});
test("simulation preserves actuals", async () => {
  const before = structuredClone(row);
  const result = simulation.parse(
    await (await simulate(request(input))).json(),
  );
  expect([result.before.overallPct, result.after.overallPct]).toEqual([80, 50]);
  expect(row).toEqual(before);
});
test.each([
  ["8000001", 422],
  ["0", 400],
  ["-1", 400],
  ["1.1", 400],
])("invalid repayment %s", async (repaymentPaise, status) => {
  expect((await simulate(request({ ...input, repaymentPaise }))).status).toBe(
    status,
  );
});
test("wrong card returns 404", async () =>
  expect((await simulate(request({ ...input, accountId: id }))).status).toBe(
    404,
  ));
test("database error redacted", async () => {
  db.report.findFirst.mockRejectedValueOnce(Error("private-value"));
  const r = await getReport(request(), context());
  expect(r.status).toBe(503);
  expect(await r.text()).not.toContain("private-value");
});
test("invalid persisted result aborts the transaction before returning 503", async () => {
  db.analysis.findFirst.mockResolvedValue(null);
  db.analysis.create.mockResolvedValue({ ...saved, metrics: {} });
  const r = await analyse(request({}), context());
  expect(r.status).toBe(503);
  expect(r.headers.has("location")).toBe(false);
  await expect(db.$transaction.mock.results[0].value).rejects.toThrow();
});
test("coach enforces ownership, session, origin and body before any model call", async () => {
  const { POST } = await import("../app/api/v1/analyses/[id]/coach/route");
  vi.stubEnv("OPENAI_API_KEY", "");
  const ask = { message: "What should I check first?" };
  expect((await POST(request(ask, origin, false), context(id))).status).toBe(
    401,
  );
  expect((await POST(request(ask, "null"), context(id))).status).toBe(403);
  expect(
    (await POST(request({ ...ask, score: 800 }), context(id))).status,
  ).toBe(400);
  db.analysis.findFirst.mockResolvedValueOnce(null);
  expect((await POST(request(ask), context(id))).status).toBe(404);
  const r = await POST(request(ask), context(id));
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("no-store");
  expect((await r.json()).reply).toContain("80%");
});
test("coach rechecks the session after waiting for a provider", async () => {
  const { POST } = await import("../app/api/v1/analyses/[id]/coach/route");
  vi.stubEnv("OPENAI_API_KEY", "unit-test-only");
  vi.stubEnv("COACH_AI", "on");
  const provider = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => {
      db.demoSession.findUnique.mockResolvedValue(null);
      return Response.json({
        status: "completed",
        output: [
          {
            type: "function_call",
            name: "explain_report",
            arguments: JSON.stringify({ topic: "utilisation", detail: "why" }),
          },
        ],
      });
    });
  try {
    const r = await POST(
      request({ message: "Explain utilisation" }),
      context(id),
    );
    expect(provider).toHaveBeenCalledTimes(1);
    expect(r.status).toBe(401);
    expect(await r.text()).not.toContain("80%");
  } finally {
    provider.mockRestore();
  }
});
test("stateless loan tool routes enforce origin, content-type, strict Zod and no-store", async () => {
  const foir = foirTool;
  const ltv = ltvTool;
  const savings = savingsTool;
  const badOrigin = new Request("http://localhost:3000/api/v1/tools/foir", {
    method: "POST",
    headers: { origin: "https://evil.example", "content-type": "application/json" },
    body: JSON.stringify({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "2000000",
      proposedEmiPaise: "1000000",
    }),
  });
  expect((await foir(badOrigin)).status).toBe(403);
  const wrongType = new Request("http://localhost:3000/api/v1/tools/ltv", {
    method: "POST",
    headers: { origin, "content-type": "text/plain" },
    body: "{}",
  });
  expect((await ltv(wrongType)).status).toBe(415);
  expect(
    (
      await foir(
        request({ grossMonthlyIncomePaise: "100", extra: true }, origin, false),
      )
    ).status,
  ).toBe(400);
  const okFoir = await foir(
    request(
      {
        grossMonthlyIncomePaise: "10000000",
        existingObligationsPaise: "2000000",
        proposedEmiPaise: "1000000",
      },
      origin,
      false,
    ),
  );
  expect(okFoir.status).toBe(200);
  expect(okFoir.headers.get("cache-control")).toBe("no-store");
  expect((await okFoir.json()).foirPct).toBe(30);

  const okLtv = await ltv(
    request(
      { propertyValuePaise: "800000000", loanAmountPaise: "600000000" },
      origin,
      false,
    ),
  );
  expect(okLtv.status).toBe(200);
  expect(okLtv.headers.get("cache-control")).toBe("no-store");
  expect((await okLtv.json()).maxLtvPct).toBe(80);

  const okSavings = await savings(
    request(
      {
        principalPaise: "500000000",
        currentAnnualRatePct: 9,
        remainingMonths: 240,
        newAnnualRatePct: 8.5,
        feesPaise: "2500000",
      },
      origin,
      false,
    ),
  );
  expect(okSavings.status).toBe(200);
  expect(okSavings.headers.get("cache-control")).toBe("no-store");
  expect((await okSavings.json()).breakEvenMonths).toBeGreaterThan(0);
});
test("plan endpoint enforces session and ownership and returns deterministic plan-v1", async () => {
  const GET = getPlan;
  const get = (cookie = true) => request(undefined, origin, cookie);
  expect((await GET(get(false), context(id))).status).toBe(401);
  expect((await GET(get(true), context("not-a-uuid"))).status).toBe(400);
  db.analysis.findFirst.mockResolvedValueOnce(null);
  expect((await GET(get(true), context(id))).status).toBe(404);
  const ok = await GET(get(true), context(id));
  expect(ok.status).toBe(200);
  expect(ok.headers.get("cache-control")).toBe("no-store");
  const body = await ok.json();
  expect(body.planVersion).toBe("plan-v1");
  expect(body.tasks.length).toBeGreaterThanOrEqual(4);
});
test("readiness endpoint enforces session and ownership and returns readiness-v1", async () => {
  const GET = getReadiness;
  const get = (cookie = true) => request(undefined, origin, cookie);
  expect((await GET(get(false), context(id))).status).toBe(401);
  expect((await GET(get(true), context("not-a-uuid"))).status).toBe(400);
  db.analysis.findFirst.mockResolvedValueOnce(null);
  expect((await GET(get(true), context(id))).status).toBe(404);
  const ok = await GET(get(true), context(id));
  expect(ok.status).toBe(200);
  expect(ok.headers.get("cache-control")).toBe("no-store");
  const body = await ok.json();
  expect(body.readinessVersion).toBe("readiness-v1");
  expect(body.gates).toHaveLength(5);
  expect(body.overallStatus).toBe("NOT_YET");
});
test("negotiation-pack endpoint enforces session, origin, ownership and strict body", async () => {
  const POST = postNegotiation;
  const payload = {
    principalPaise: "500000000",
    currentAnnualRatePct: 9,
    remainingMonths: 240,
    feesPaise: "2500000",
    bankName: "Example Bank",
  };
  expect((await POST(request(payload, origin, false), context(id))).status).toBe(
    401,
  );
  expect(
    (await POST(request(payload, "https://evil.example"), context(id))).status,
  ).toBe(403);
  expect(
    (await POST(request({ ...payload, extra: 1 }), context(id))).status,
  ).toBe(400);
  db.analysis.findFirst.mockResolvedValueOnce(null);
  expect((await POST(request(payload), context(id))).status).toBe(404);
  const ok = await POST(request(payload), context(id));
  expect(ok.status).toBe(200);
  expect(ok.headers.get("cache-control")).toBe("no-store");
  const body = await ok.json();
  expect(body.negotiationVersion).toBe("negotiation-v1");
  expect(body.eligibility.status).toBe("BUILD_FIRST");
  expect(body.email).toBeNull();
  expect(body.eligibility.reason).toMatch(/90-day plan/i);
});
test("v2 student-loan-guide and business-funding-path enforce origin, session and strict Zod", async () => {
  const student = postStudentGuide;
  const business = postBusinessPath;
  const stuPayload = {
    admissionConfirmed: true,
    country: "INDIA",
    courseMonths: 48,
    totalCostPaise: "80000000",
    requestedLoanPaise: "60000000",
    annualRateBps: 1000,
    familyAnnualIncomePaise: "72000000",
    coApplicantMonthlyIncomePaise: "6000000",
    coApplicantExistingEmisPaise: "800000",
    repaymentMonths: 180,
  };
  expect((await student(request(stuPayload, origin, false))).status).toBe(401);
  expect(
    (await student(request(stuPayload, "https://evil.example"))).status,
  ).toBe(403);
  expect((await student(request({ ...stuPayload, extra: true }))).status).toBe(
    400,
  );
  const stuOk = await student(request(stuPayload));
  expect(stuOk.status).toBe(200);
  expect(stuOk.headers.get("cache-control")).toBe("no-store");
  expect((await stuOk.json()).ruleVersion).toBe("student-guide-v1");

  const bizPayload = {
    supplyType: "SERVICES",
    specialCategoryState: false,
    annualTurnoverPaise: "110000000",
    interStateSupply: false,
    ecommerceSupply: false,
    specifiedCompulsoryCategory: false,
    goodsExemptionApplies: false,
    monthsOperating: 9,
    hasUdyam: false,
    hasGst: false,
    ownerHasCreditHistory: false,
    hasSeparateBusinessAccount: false,
    tarunLoanRepaid: false,
    requestedAmountPaise: "30000000",
    collateralAvailable: false,
    monthlyInflowsPaise: ["5500000", "6500000"],
    netMonthlySurplusPaise: "1500000",
    proposedEmiPaise: "1000000",
  };
  expect((await business(request(bizPayload, origin, false))).status).toBe(401);
  expect(
    (await business(request(bizPayload, "https://evil.example"))).status,
  ).toBe(403);
  expect((await business(request({ ...bizPayload, extra: true }))).status).toBe(
    400,
  );
  const bizOk = await business(request(bizPayload));
  expect(bizOk.status).toBe(200);
  expect(bizOk.headers.get("cache-control")).toBe("no-store");
  expect((await bizOk.json()).funding.rung).toBe("KISHOR");
});

test("card-allocation enforces ownership and returns portfolio strategies", async () => {
  const POST = postCardAllocation;
  const payload = { budgetPaise: "3000000" };
  expect((await POST(request(payload, origin, false), context(id))).status).toBe(
    401,
  );
  expect(
    (await POST(request(payload, "https://evil.example"), context(id))).status,
  ).toBe(403);
  expect(
    (await POST(request({ ...payload, extra: true }), context(id))).status,
  ).toBe(400);
  expect((await POST(request(payload), context("not-a-uuid"))).status).toBe(
    400,
  );
  db.analysis.findFirst.mockResolvedValueOnce(null);
  expect((await POST(request(payload), context(id))).status).toBe(404);

  db.analysis.findFirst.mockResolvedValueOnce({
    report: {
      profileId: "priya-cards-v1",
      accounts: [
        { id: "a", lender: "Card A", type: "CARD", status: "ACTIVE", recognised: true, limitPaise: 15_000_000n, balancePaise: 12_000_000n },
        { id: "b", lender: "Card B", type: "CARD", status: "ACTIVE", recognised: true, limitPaise: 20_000_000n, balancePaise: 2_000_000n },
        { id: "c", lender: "Card C", type: "CARD", status: "ACTIVE", recognised: true, limitPaise: 5_000_000n, balancePaise: 4_900_000n },
      ],
    },
  });
  const ok = await POST(request(payload), context(id));
  expect(ok.status).toBe(200);
  expect(ok.headers.get("cache-control")).toBe("no-store");
  const result = await ok.json();
  expect(result.ruleVersion).toBe("allocate-v1");
  expect(result.strategies).toHaveLength(2);
  expect(result.strategies[0].totalPaymentPaise).toBe("3000000");
  expect(result.strategies[1].available).toBe(true);
});
