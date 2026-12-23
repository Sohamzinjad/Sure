import { expect, test } from "vitest";
import { fixtures } from "./fixtures";
import { calculateCreditAgeAndMix } from "./credit-age";

const rahul = fixtures["rahul-v1"];
const { reportDate } = rahul;
const card = { ...rahul.accounts.create[0], id: "card" };
const empty = {
  oldestMonths: null,
  newestMonths: null,
  averageMonths: null,
  unknownAge: 0,
  secured: 0,
  unsecured: 0,
  unknownSecurity: 0,
};

test("Rahul has one unsecured card aged 47 completed months", () => {
  expect(calculateCreditAgeAndMix({ reportDate, accounts: [card] })).toEqual({
    ...empty,
    oldestMonths: 47,
    newestMonths: 47,
    averageMonths: 47,
    unsecured: 1,
  });
});
test("Priya's recognised loan has known security but unknown age", () => {
  const priya = fixtures["priya-v1"];
  const accounts = priya.accounts.create.map((a) => ({
    ...a,
    id: a.lender,
    openedOn: null,
  }));
  expect(
    calculateCreditAgeAndMix({ reportDate: priya.reportDate, accounts }),
  ).toEqual({ ...empty, secured: 1, unknownAge: 1 });
});
test("Sneha has no accounts", () => {
  expect(
    calculateCreditAgeAndMix({
      reportDate: fixtures["sneha-v1"].reportDate,
      accounts: [],
    }),
  ).toEqual(empty);
});
test.each([
  ["2026-12-22", "2026-12-22", 0],
  ["2026-12-01", "2026-12-22", 0],
  ["2025-12-23", "2026-12-22", 11],
  ["2025-12-22", "2026-12-22", 12],
  ["2025-01-31", "2025-02-27", 0],
  ["2025-01-31", "2025-02-28", 1],
  ["2024-01-31", "2024-02-28", 0],
  ["2024-01-31", "2024-02-29", 1],
  ["2024-02-29", "2025-02-28", 12],
  ["2025-01-31", "2025-03-30", 1],
  ["2025-01-31", "2025-03-31", 2],
  ["2025-03-31", "2025-04-30", 1],
] as const)("%s to %s gives %i completed months", (opened, asOf, expected) => {
  const date = new Date(asOf);
  const result = calculateCreditAgeAndMix({
    reportDate: date,
    accounts: [{ ...card, openedOn: new Date(opened), reportedOn: date }],
  });
  expect(result).toMatchObject({
    oldestMonths: expected,
    newestMonths: expected,
    averageMonths: expected,
  });
});
test("stale account dates do not replace the report clock", () => {
  expect(
    calculateCreditAgeAndMix({
      reportDate,
      accounts: [{ ...card, reportedOn: new Date("2026-01-01") }],
    }).oldestMonths,
  ).toBe(47);
});
test("age and mix handle their missing values independently without mutating the report", () => {
  const accounts = [
    card,
    { ...card, id: "new", openedOn: reportDate, secured: null },
    { ...card, id: "year", openedOn: new Date("2025-12-22"), secured: true },
    { ...card, id: "missing", openedOn: null, secured: true },
  ];
  const original = structuredClone(accounts);
  const result = calculateCreditAgeAndMix({ reportDate, accounts });
  expect(result).toEqual({
    oldestMonths: 47,
    newestMonths: 0,
    averageMonths: 19.67,
    unknownAge: 1,
    secured: 2,
    unsecured: 1,
    unknownSecurity: 1,
  });
  expect(accounts).toEqual(original);
  expect(
    calculateCreditAgeAndMix({ reportDate, accounts: [...accounts].reverse() }),
  ).toEqual(result);
});
test.each([
  { status: "CLOSED" },
  { status: "WRITTEN_OFF" },
  { status: "SETTLED" },
  { ownership: "JOINT" },
  { ownership: "GUARANTOR" },
  { recognised: false },
  { recognised: null },
] as const)("exclude %o from both metrics", (patch) => {
  expect(
    calculateCreditAgeAndMix({ reportDate, accounts: [{ ...card, ...patch }] }),
  ).toEqual(empty);
});
test.each([
  { openedOn: new Date("invalid") },
  { reportedOn: new Date("invalid") },
  { openedOn: new Date("2026-12-23") },
  { reportedOn: new Date("2026-12-23") },
  { reportedOn: new Date("2022-12-31") },
])("reject invalid chronology %o", (patch) => {
  expect(() =>
    calculateCreditAgeAndMix({ reportDate, accounts: [{ ...card, ...patch }] }),
  ).toThrow("INVALID_REPORT");
});
test("reject duplicate account IDs and an invalid report clock", () => {
  expect(() =>
    calculateCreditAgeAndMix({ reportDate, accounts: [card, card] }),
  ).toThrow("INVALID_REPORT");
  expect(() =>
    calculateCreditAgeAndMix({ reportDate: new Date("invalid"), accounts: [] }),
  ).toThrow("INVALID_REPORT");
});
