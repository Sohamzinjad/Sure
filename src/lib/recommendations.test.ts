import { expect, test } from "vitest";
import { analysis } from "./contracts";
import { demoSnapshot } from "./demo-snapshot";
import { analyseReport, type Snapshot } from "./analysis";

const rahul = demoSnapshot("rahul-v1");
const priya = demoSnapshot("priya-v1");
const sneha = demoSnapshot("sneha-v1");
const card = { ...rahul.accounts[0], payments: [] };
const id = (n: number) =>
  "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const enquiries = Array.from({ length: 4 }, (_, i) => ({
  ...rahul.enquiries[0],
  id: id(i),
}));
const rules = (report: Snapshot) =>
  analyseReport(report).recommendations.map((r) => r.ruleId);
const single = (patch: Partial<Snapshot["accounts"][number]>) => ({
  ...rahul,
  accounts: [{ ...card, ...patch }],
});

test("Rahul: combine all five engines and put utilisation before historical delay", () => {
  const result = analyseReport(rahul);
  expect(result.metrics).toMatchObject({
    utilisation: { overallPct: 80 },
    onTimePct: 50,
    coveragePct: 66.67,
    latePeriods: 1,
    oldestMonths: 47,
    unsecured: 1,
    recentHardEnquiries: 1,
    discrepancies: [],
  });
  expect(rules(rahul)).toEqual(["HIGH_UTILISATION", "LATE_HISTORY"]);
  expect(result.recommendations[0]).toMatchObject({
    rank: 1,
    severity: "MEDIUM",
    evidence: {
      accountIds: [card.id],
      metric: "utilisation.cards.pct",
      value: 80,
    },
    action: expect.stringMatching(/afford/i),
  });
  expect(result.recommendations[1].evidence.value).toBe(1);
});
test("Priya: River Bank overdue precedes verification of Hill Finance", () => {
  const { recommendations } = analyseReport(priya);
  expect(rules(priya)).toEqual(["CURRENT_OVERDUE", "UNRECOGNISED_ACCOUNT"]);
  expect(recommendations[0]).toMatchObject({
    rank: 1,
    severity: "HIGH",
    evidence: {
      metric: "overduePaise",
      value: "2500000",
      accountIds: [priya.accounts[1].id],
    },
  });
  expect(recommendations[1]).toMatchObject({
    rank: 2,
    severity: "HIGH",
    evidence: { accountIds: [priya.accounts[0].id] },
    action: expect.stringMatching(/verify|verification/i),
  });
  expect(recommendations[1].action).not.toMatch(/repay|fraud/i);
});
test("Sneha: explain empty history without a borrowing prompt", () => {
  const { recommendations } = analyseReport(sneha);
  expect(rules(sneha)).toEqual(["LIMITED_HISTORY"]);
  expect(recommendations[0]).toMatchObject({
    severity: "LOW",
    evidence: { accountIds: [], value: 0 },
  });
  expect(recommendations[0].action).not.toMatch(/apply|borrow|open a/i);
});
test.each([rahul, priya, sneha])(
  "versioned JSON result fits the analysis response for $id",
  (snapshot) => {
    const result = analyseReport(snapshot);
    expect(result).toMatchObject({
      ruleVersion: "v1",
      source: "DEMO",
      reportId: snapshot.id,
      reportDate: "2026-12-22",
    });
    const response = {
      ...result,
      id: id(9),
      createdAt: "2026-12-22T00:00:00.000Z",
    };
    expect(analysis.parse(JSON.parse(JSON.stringify(response)))).toEqual(
      response,
    );
  },
);
test("all priority levels, consecutive ranks, stable ID ties and no mutation", () => {
  const report = {
    ...rahul,
    accounts: [
      ...rahul.accounts,
      ...priya.accounts,
      { ...priya.accounts[1], id: id(8), overduePaise: 10n },
    ],
    enquiries,
  };
  const original = structuredClone(report);
  const result = analyseReport(report);
  expect(result.recommendations.map((r) => r.ruleId)).toEqual([
    "CURRENT_OVERDUE",
    "CURRENT_OVERDUE",
    "UNRECOGNISED_ACCOUNT",
    "HIGH_UTILISATION",
    "LATE_HISTORY",
    "ENQUIRY_REVIEW",
  ]);
  expect(result.recommendations.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(
    result.recommendations.slice(0, 2).map((r) => r.evidence.accountIds[0]),
  ).toEqual([priya.accounts[1].id, id(8)].sort());
  expect(report).toEqual(original);
  expect(
    analyseReport({
      ...report,
      accounts: [...report.accounts]
        .reverse()
        .map((a) => ({ ...a, payments: [...a.payments].reverse() })),
      enquiries: [...enquiries].reverse(),
    }),
  ).toEqual(result);
});
test.each([
  [4999999n, 0],
  [5000000n, 1],
  [7500000n, 1],
  [12000000n, 1],
] as const)(
  "exact utilisation threshold for %s paise",
  (balancePaise, count) => {
    const result = analyseReport(single({ balancePaise }));
    if (!count) expect(result.metrics.utilisation.overallPct).toBe(50);
    expect(result.recommendations).toHaveLength(count);
  },
);
test("an individual high card survives low weighted utilisation without duplicating overall advice", () => {
  const report = {
    ...rahul,
    accounts: [card, { ...card, id: id(2), balancePaise: 0n }],
  };
  expect(analyseReport(report).metrics.utilisation.overallPct).toBe(40);
  expect(rules(report)).toEqual(["HIGH_UTILISATION"]);
});
test.each([
  { recognised: false },
  { recognised: null },
  { ownership: "JOINT" },
  { ownership: "GUARANTOR" },
] as const)("no financial prompt for %o", (patch) => {
  const result = rules(
    single({
      ...patch,
      overduePaise: 300n,
      payments: rahul.accounts[0].payments,
    }),
  );
  expect(result).toEqual(
    "recognised" in patch && patch.recognised === false
      ? ["UNRECOGNISED_ACCOUNT"]
      : [],
  );
});
test("an overdue card gets verification before any elective simulation", () => {
  expect(rules(single({ overduePaise: 500n }))).toEqual(["CURRENT_OVERDUE"]);
});
test("closed accounts with residual amounts require verification", () => {
  expect(rules(single({ status: "CLOSED", overduePaise: 1n }))).toEqual([
    "CLOSED_WITH_AMOUNT",
  ]);
});
test("stale, zero-limit and possible duplicate cards retain verification but suppress simulation", () => {
  expect(rules(single({ reportedOn: new Date("2026-09-01") }))).toEqual([
    "STALE_REPORTING",
  ]);
  expect(rules(single({ limitPaise: 0n }))).toEqual(["ZERO_CARD_LIMIT"]);
  const report = { ...rahul, accounts: [card, { ...card, id: id(2) }] };
  expect(rules(report)).toEqual(["POSSIBLE_DUPLICATE"]);
  expect(analyseReport(report).metrics.utilisation.cards).toHaveLength(2);
});
test("unknown data does not fabricate a problem or suggest changing credit mix", () => {
  expect(
    rules(
      single({
        limitPaise: null,
        overduePaise: null,
        payments: [rahul.accounts[0].payments[1]],
      }),
    ),
  ).toEqual([]);
});
test("combine past delays into one reminder with known account evidence", () => {
  const result = analyseReport(
    single({
      balancePaise: 0n,
      payments: [
        { period: new Date("2026-01-01"), dpd: 1 },
        { period: new Date("2026-03-01"), dpd: 8 },
      ],
    }),
  );
  expect(result.recommendations).toHaveLength(1);
  expect(result.recommendations[0].evidence).toEqual({
    metric: "latePeriods",
    value: 2,
    accountIds: [card.id],
  });
});
test("three hard plus one soft do not meet the four hard enquiry threshold", () => {
  expect(
    rules({
      ...single({ balancePaise: 0n }),
      enquiries: enquiries.map((e, i) =>
        i === 0 ? { ...e, kind: "SOFT" } : e,
      ),
    }),
  ).toEqual([]);
});
test("a malformed report never produces partial recommendations", () => {
  expect(() => analyseReport({ ...rahul, accounts: [card, card] })).toThrow(
    "INVALID_REPORT",
  );
  expect(() =>
    analyseReport({
      ...rahul,
      enquiries: [{ ...enquiries[0], madeOn: new Date("2027-01-01") }],
    }),
  ).toThrow("INVALID_REPORT");
});

test("an enquiry-only report keeps review actionable without a conflicting all-clear", () => {
  const result = analyseReport({ ...sneha, enquiries });
  expect(result.recommendations.map((r) => r.ruleId)).toEqual([
    "ENQUIRY_REVIEW",
    "LIMITED_HISTORY",
  ]);
  expect(result.recommendations[1].action).not.toMatch(/no action/i);
});
test("same-day ties on high cards remain separate and sorted", () => {
  const second = { ...card, id: id(3), lender: "Other Bank" };
  const result = analyseReport({ ...rahul, accounts: [second, card] });
  expect(result.recommendations.map((r) => r.evidence.accountIds[0])).toEqual(
    [card.id, second.id].sort(),
  );
});
test("unknown or disputed debt cannot hide a different recognised overdue amount", () => {
  const report = {
    ...priya,
    accounts: priya.accounts.map((a) => ({
      ...a,
      overduePaise: 9007199254740993n,
    })),
  };
  expect(rules(report)).toEqual(["CURRENT_OVERDUE", "UNRECOGNISED_ACCOUNT"]);
  expect(analyseReport(report).recommendations[0].evidence.value).toBe(
    "9007199254740993",
  );
});
test("reject a non-demo source", () => {
  expect(() => analyseReport({ ...rahul, source: "OTHER" })).toThrow(
    "INVALID_REPORT",
  );
});
