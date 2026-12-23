import { expect, test } from "vitest";
import { fixtures } from "./fixtures";
import { detectDiscrepancies } from "./discrepancies";

const { reportDate } = fixtures["rahul-v1"];
const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const card = { ...fixtures["rahul-v1"].accounts.create[0], id: id(1) };
const clean = { unrecognisedAccountIds: [], discrepancies: [], dataGaps: [] };

test("Priya: verify Hill Finance, keep missing fields separate and leave River Bank to the overdue engine", () => {
  const accounts = fixtures["priya-v1"].accounts.create.map((a, i) => ({
    ...a,
    id: id(i + 1),
    openedOn: null,
    limitPaise: null,
    overduePaise: "overduePaise" in a ? a.overduePaise : null,
  }));
  const result = detectDiscrepancies({ reportDate, accounts });
  expect(result.unrecognisedAccountIds).toEqual([id(1)]);
  expect(result.discrepancies).toEqual([
    expect.objectContaining({
      code: "UNRECOGNISED_ACCOUNT",
      accountIds: [id(1)],
      reason: expect.stringMatching(/recognis/i),
      action: expect.stringMatching(/lender|bureau/i),
    }),
  ]);
  expect(result.dataGaps).toEqual([
    { accountId: id(1), fields: ["openedOn", "overduePaise"] },
    { accountId: id(2), fields: ["openedOn"] },
  ]);
  expect(JSON.stringify(result)).not.toMatch(/fraud|pay immediately/i);
});
test("Rahul: utilisation and a past delay do not imply report errors", () => {
  expect(detectDiscrepancies({ reportDate, accounts: [card] })).toEqual(clean);
});
test("Sneha: an empty file has no flagged accounts", () => {
  expect(
    detectDiscrepancies({
      reportDate: fixtures["sneha-v1"].reportDate,
      accounts: [],
    }),
  ).toEqual(clean);
});
test("unknown recognition is a gap and never an explicit denial", () => {
  const result = detectDiscrepancies({
    reportDate,
    accounts: [
      {
        ...card,
        recognised: null,
        secured: null,
        limitPaise: null,
        balancePaise: null,
      },
    ],
  });
  expect(result).toEqual({
    ...clean,
    dataGaps: [
      {
        accountId: id(1),
        fields: ["recognised", "secured", "balancePaise", "limitPaise"],
      },
    ],
  });
});
test("group three distinct matching rows once, preserving the report and stable output", () => {
  const accounts = [
    { ...card, id: id(3), lender: " lake   BANK " },
    card,
    { ...card, id: id(2) },
  ];
  const original = structuredClone(accounts);
  const result = detectDiscrepancies({ reportDate, accounts });
  expect(result.discrepancies).toEqual([
    expect.objectContaining({
      code: "POSSIBLE_DUPLICATE",
      accountIds: [id(1), id(2), id(3)],
      action: expect.stringMatching(/compare/i),
    }),
  ]);
  expect(accounts).toEqual(original);
  expect(
    detectDiscrepancies({ reportDate, accounts: [...accounts].reverse() }),
  ).toEqual(result);
});
test.each([
  { openedOn: null },
  { openedOn: new Date("2024-01-01") },
  { balancePaise: null },
  { balancePaise: 1n },
  { ownership: "JOINT" },
  { lender: "Lake Bank Two" },
  { limitPaise: 1n },
  { type: "HOME_LOAN" },
] as const)("avoid weak duplicate match %o", (patch) => {
  const result = detectDiscrepancies({
    reportDate,
    accounts: [card, { ...card, id: id(2), ...patch }],
  });
  expect(result.discrepancies).toEqual([]);
});
test("missing opening dates on both rows are insufficient evidence", () => {
  const a = { ...card, openedOn: null };
  expect(
    detectDiscrepancies({ reportDate, accounts: [a, { ...a, id: id(2) }] })
      .discrepancies,
  ).toEqual([]);
});
test.each([
  ["2026-10-23", 0],
  ["2026-10-22", 1],
] as const)("freshness on %s", (day, count) => {
  const r = detectDiscrepancies({
    reportDate,
    accounts: [{ ...card, reportedOn: new Date(day) }],
  });
  expect(r.discrepancies).toHaveLength(count);
  if (count)
    expect(r.discrepancies[0]).toMatchObject({
      code: "STALE_REPORTING",
      reason: expect.stringContaining("61"),
    });
});
test("closed zero balance needs no ongoing updates", () => {
  expect(
    detectDiscrepancies({
      reportDate,
      accounts: [
        {
          ...card,
          status: "CLOSED",
          reportedOn: new Date("2024-01-01"),
          balancePaise: 0n,
        },
      ],
    }),
  ).toEqual(clean);
});
test.each([
  { balancePaise: 1n, overduePaise: 0n },
  { balancePaise: 0n, overduePaise: 1n },
])("closed with reported amounts %o", (money) => {
  const result = detectDiscrepancies({
    reportDate,
    accounts: [{ ...card, status: "CLOSED", ...money }],
  });
  expect(result.discrepancies).toEqual([
    expect.objectContaining({ code: "CLOSED_WITH_AMOUNT" }),
  ]);
});
test("over-limit is valid, zero limit on an active card merits review", () => {
  expect(
    detectDiscrepancies({
      reportDate,
      accounts: [{ ...card, balancePaise: 12_000_000n }],
    }),
  ).toEqual(clean);
  expect(
    detectDiscrepancies({ reportDate, accounts: [{ ...card, limitPaise: 0n }] })
      .discrepancies[0].code,
  ).toBe("ZERO_CARD_LIMIT");
});
test("preserve multiple signals without losing the recognition flag", () => {
  const account = {
    ...card,
    recognised: false,
    limitPaise: 0n,
    reportedOn: new Date("2026-01-01"),
  };
  const result = detectDiscrepancies({ reportDate, accounts: [account] });
  expect(result.discrepancies.map((d) => d.code)).toEqual([
    "UNRECOGNISED_ACCOUNT",
    "ZERO_CARD_LIMIT",
    "STALE_REPORTING",
  ]);
});
test.each([
  { reportedOn: new Date("2026-12-23") },
  { openedOn: new Date("invalid") },
  { openedOn: new Date("2026-12-23") },
  { balancePaise: -1n },
  { limitPaise: -1n },
  { overduePaise: -1n },
  { lender: " " },
])("invalid source data fails before review %o", (patch) => {
  expect(() =>
    detectDiscrepancies({ reportDate, accounts: [{ ...card, ...patch }] }),
  ).toThrow("INVALID_REPORT");
});
test("duplicate IDs and invalid report dates are input errors", () => {
  expect(() =>
    detectDiscrepancies({ reportDate, accounts: [card, card] }),
  ).toThrow("INVALID_REPORT");
  expect(() =>
    detectDiscrepancies({ reportDate: new Date(NaN), accounts: [] }),
  ).toThrow("INVALID_REPORT");
});
