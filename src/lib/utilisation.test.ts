import { expect, test } from "vitest";
import { fixtures } from "./fixtures";
import { simulation } from "./contracts";
import {
  calculateUtilisation,
  simulateRepayment,
  type AccountInput,
} from "./utilisation";

const rahul = fixtures["rahul-v1"];
const card: AccountInput = {
  ...rahul.accounts.create[0],
  id: "00000000-0000-4000-8000-000000000002",
};
const other = {
  ...card,
  id: "00000000-0000-4000-8000-000000000003",
  balancePaise: 1_000_000n,
  limitPaise: 5_000_000n,
};
const report = {
  id: "00000000-0000-4000-8000-000000000001",
  reportDate: rahul.reportDate,
  accounts: [card],
};
const request = {
  reportId: report.id,
  accountId: card.id,
  repaymentPaise: "3000000",
};

test("Rahul: ₹30,000 takes 80% to 50% and leaves the report intact", () => {
  const original = structuredClone(report);
  const result = simulation.parse(simulateRepayment(report, request));
  expect(result).toEqual({
    reportId: report.id,
    accountId: card.id,
    reportDate: "2026-12-22",
    ruleVersion: "v1",
    simulated: true,
    before: { overallPct: 80, cards: [{ accountId: card.id, pct: 80 }] },
    after: { overallPct: 50, cards: [{ accountId: card.id, pct: 50 }] },
  });
  expect(report).toEqual(original);
  expect(simulateRepayment(report, request)).toEqual(result);
});

test("weights by limit and repays only the selected card", () => {
  const result = simulateRepayment(
    { ...report, accounts: [card, other] },
    request,
  );
  expect(result.before.overallPct).toBe(60);
  expect(result.after.overallPct).toBe(40);
  expect(result.after.cards.map((c) => c.pct)).toEqual([50, 20]);
});

test("no cards or loans only give unavailable utilisation", () => {
  for (const accounts of [[], [{ ...card, type: "HOME_LOAN" as const }]]) {
    expect(calculateUtilisation(accounts)).toEqual({
      overallPct: null,
      overallBand: null,
      cards: [],
    });
  }
});

test.each([
  [{ limitPaise: null }, "UNKNOWN_LIMIT"],
  [{ limitPaise: 0n }, "ZERO_LIMIT"],
  [{ balancePaise: null }, "UNKNOWN_BALANCE"],
  [{ recognised: false }, "UNRECOGNISED"],
  [{ recognised: null }, "UNKNOWN_RECOGNITION"],
  [{ ownership: "JOINT" }, "NON_INDIVIDUAL"],
  [{ ownership: "GUARANTOR" }, "NON_INDIVIDUAL"],
  [{ status: "CLOSED" }, "INACTIVE"],
  [{ status: "SETTLED" }, "INACTIVE"],
  [{ status: "WRITTEN_OFF" }, "INACTIVE"],
] as const)(
  "exclude %o from both sums and block repayment",
  (patch, reason) => {
    const excluded = { ...card, ...patch };
    const only = calculateUtilisation([excluded]);
    expect(only.overallPct).toBeNull();
    expect(only.cards[0]).toEqual({
      accountId: card.id,
      pct: null,
      band: null,
      excludedReason: reason,
    });
    expect(calculateUtilisation([excluded, other]).overallPct).toBe(20);
    expect(() =>
      simulateRepayment({ ...report, accounts: [excluded] }, request),
    ).toThrow("INVALID_REPAYMENT");
  },
);

test.each([
  [0n, 0, "LOW"],
  [299949n, 29.99, "LOW"],
  [299950n, 30, "LOW"],
  [300000n, 30, "MODERATE"],
  [499999n, 50, "MODERATE"],
  [500000n, 50, "HIGH"],
  [749999n, 75, "HIGH"],
  [750000n, 75, "VERY_HIGH"],
  [1200000n, 120, "VERY_HIGH"],
] as const)(
  "classifies %s paise before rounding",
  (balancePaise, pct, band) => {
    const result = calculateUtilisation([
      { ...card, balancePaise, limitPaise: 1_000_000n },
    ]);
    expect(result).toEqual({
      overallPct: pct,
      overallBand: band,
      cards: [{ accountId: card.id, pct, band, excludedReason: null }],
    });
  },
);

test("keeps one paise differences beyond Number.MAX_SAFE_INTEGER", () => {
  const large = {
    ...card,
    limitPaise: 100_000_000_000_000_000n,
    balancePaise: 49_999_999_999_999_999n,
  };
  expect(calculateUtilisation([large]).overallBand).toBe("MODERATE");
  expect(() =>
    simulateRepayment(
      { ...report, accounts: [large] },
      { ...request, repaymentPaise: "50000000000000000" },
    ),
  ).toThrow("INVALID_REPAYMENT");
});
test("full repayment yields a real zero", () => {
  expect(
    simulateRepayment(report, { ...request, repaymentPaise: "8000000" }).after
      .overallPct,
  ).toBe(0);
});
test.each(["0", "-1", "1.5", "01", "1e3", ""])(
  "rejects malformed paise %j",
  (repaymentPaise) => {
    expect(() =>
      simulateRepayment(report, { ...request, repaymentPaise }),
    ).toThrow("INVALID_REQUEST");
  },
);
test("rejects a repayment one paise too large", () => {
  expect(() =>
    simulateRepayment(report, { ...request, repaymentPaise: "8000001" }),
  ).toThrow("INVALID_REPAYMENT");
});
test("rejects a mismatched report or missing account", () => {
  for (const patch of [{ accountId: other.id }, { reportId: other.id }]) {
    expect(() => simulateRepayment(report, { ...request, ...patch })).toThrow(
      "NOT_FOUND",
    );
  }
});
test("loans cannot be repaid in the card simulator", () => {
  expect(() =>
    simulateRepayment(
      { ...report, accounts: [{ ...card, type: "PERSONAL_LOAN" }] },
      request,
    ),
  ).toThrow("INVALID_REPAYMENT");
});
test("rejects duplicate IDs and negative report values", () => {
  for (const accounts of [
    [card, card],
    [{ ...card, limitPaise: -1n }],
    [{ ...card, balancePaise: -1n }],
  ]) {
    expect(() => calculateUtilisation(accounts)).toThrow("INVALID_REPORT");
  }
});

test("a loan and card sharing an ID cannot redirect the simulation", () => {
  const loan = { ...card, type: "PERSONAL_LOAN" as const };
  expect(() =>
    simulateRepayment({ ...report, accounts: [loan, card] }, request),
  ).toThrow("INVALID_REPORT");
});
