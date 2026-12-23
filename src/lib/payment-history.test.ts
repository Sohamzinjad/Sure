import { expect, test } from "vitest";
import { fixtures } from "./fixtures";
import { calculatePaymentHistory } from "./payment-history";

const rahul = fixtures["rahul-v1"];
const { reportDate } = rahul;
const source = rahul.accounts.create[0];
const card = {
  ...source,
  id: "00000000-0000-4000-8000-000000000001",
  payments: source.payments.create,
};
const secondId = "00000000-0000-4000-8000-000000000002";
const [onTime, unknown, late] = card.payments;
const run = (payments: typeof card.payments) =>
  calculatePaymentHistory({ reportDate, accounts: [{ ...card, payments }] });

test("Rahul has one historical delay and zero reported overdue", () => {
  const input = { reportDate, accounts: [card] };
  const original = structuredClone(input);
  const result = calculatePaymentHistory(input);
  expect(result).toEqual({
    observedPeriods: 2,
    unknownPeriods: 1,
    onTimePeriods: 1,
    latePeriods: 1,
    onTimePct: 50,
    coveragePct: 66.67,
    delays: [{ accountId: card.id, period: "2026-11-01", dpd: 7 }],
    overdueAccountIds: [],
    unknownOverdueAccountIds: [],
  });
  expect(input).toEqual(original);
  expect(run([late, onTime, unknown])).toEqual(result);
});
test("unknown October changes only coverage and the unknown count", () => {
  expect(run([late, onTime])).toEqual({
    ...run(card.payments),
    unknownPeriods: 0,
    coveragePct: 100,
  });
});
test("empty history has no coverage or punctuality", () => {
  expect(calculatePaymentHistory({ reportDate, accounts: [] })).toMatchObject({
    coveragePct: null,
    onTimePct: null,
    observedPeriods: 0,
    delays: [],
  });
});
test("all unknown has zero coverage and unavailable punctuality", () => {
  expect(run([unknown])).toMatchObject({
    onTimePct: null,
    coveragePct: 0,
    onTimePeriods: 0,
    latePeriods: 0,
  });
});
test("known all late and all punctual are genuine extremes", () => {
  expect(run([late]).onTimePct).toBe(0);
  expect(run([onTime]).onTimePct).toBe(100);
});
test("counts account-months across statuses, even with overlapping months", () => {
  const closed = {
    ...card,
    id: secondId,
    status: "CLOSED" as const,
    payments: [{ ...onTime, dpd: 12 }],
  };
  const result = calculatePaymentHistory({
    reportDate,
    accounts: [closed, card],
  });
  expect(result).toMatchObject({
    onTimePct: 33.33,
    coveragePct: 75,
    latePeriods: 2,
    delays: [
      { accountId: secondId, period: "2026-09-01", dpd: 12 },
      { accountId: card.id, period: "2026-11-01", dpd: 7 },
    ],
  });
  expect(
    calculatePaymentHistory({ reportDate, accounts: [card, closed] }),
  ).toEqual(result);
});
test("Priya has a recognised overdue loan without any payment history", () => {
  const accounts = fixtures["priya-v1"].accounts.create.map((a, i) => ({
    ...a,
    id: i ? secondId : card.id,
    overduePaise: "overduePaise" in a ? a.overduePaise : null,
    payments: [],
  }));
  expect(calculatePaymentHistory({ reportDate, accounts })).toMatchObject({
    onTimePct: null,
    overdueAccountIds: [secondId],
    unknownOverdueAccountIds: [],
    delays: [],
  });
});
test("unknown overdue stays separate from a positive amount even with perfect history", () => {
  const accounts = [
    { ...card, payments: [onTime], overduePaise: null },
    { ...card, id: secondId, payments: [onTime], overduePaise: 1n },
  ];
  expect(calculatePaymentHistory({ reportDate, accounts })).toMatchObject({
    onTimePct: 100,
    overdueAccountIds: [secondId],
    unknownOverdueAccountIds: [card.id],
  });
});
test.each([
  { recognised: false },
  { recognised: null },
  { ownership: "JOINT" },
  { ownership: "GUARANTOR" },
] as const)("excludes %o from history and current obligations", (patch) => {
  expect(
    calculatePaymentHistory({
      reportDate,
      accounts: [{ ...card, ...patch, overduePaise: 1n }],
    }),
  ).toEqual(calculatePaymentHistory({ reportDate, accounts: [] }));
});
test.each([-1, 0.5, NaN, Infinity])("rejects invalid DPD %s", (dpd) => {
  expect(() => run([{ ...onTime, dpd }])).toThrow("INVALID_REPORT");
});
test.each(["2026-09-02", "2027-01-01", "invalid"])(
  "rejects invalid period %s",
  (date) => {
    expect(() => run([{ ...late, period: new Date(date) }])).toThrow(
      "INVALID_REPORT",
    );
  },
);
test("rejects duplicates, inconsistent dates and negative arrears", () => {
  for (const accounts of [
    [card, card],
    [{ ...card, payments: [late, late] }],
    [{ ...card, reportedOn: new Date("2026-12-23") }],
    [{ ...card, reportedOn: new Date("2026-10-31") }],
    [{ ...card, overduePaise: -1n }],
  ]) {
    expect(() => calculatePaymentHistory({ reportDate, accounts })).toThrow(
      "INVALID_REPORT",
    );
  }
});
