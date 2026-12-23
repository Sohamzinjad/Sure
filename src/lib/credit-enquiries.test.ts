import { expect, test } from "vitest";
import { fixtures } from "./fixtures";
import { calculateCreditEnquiries } from "./credit-enquiries";

const rahul = fixtures["rahul-v1"];
const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
function entry(day: string, n = 1, kind: "HARD" | "SOFT" = "HARD") {
  return { id: id(n), madeOn: new Date(day), kind, lender: "Lake Bank" };
}
function run(
  enquiries: ReturnType<typeof entry>[],
  reportDate = rahul.reportDate,
) {
  return calculateCreditEnquiries({ reportDate, enquiries });
}

test("Rahul's October enquiry is in the December snapshot", () => {
  const enquiries = rahul.enquiries.create.map((e) => ({ ...e, id: id(1) }));
  expect(run(enquiries)).toEqual({
    recentHardEnquiries: 1,
    recentSoftEnquiries: 0,
    recentHardEnquiryIds: [id(1)],
    enquiryWindow: { startExclusive: "2026-06-22", endInclusive: "2026-12-22" },
    reviewEnquiries: false,
  });
});
test.each(["priya-v1", "sneha-v1"] as const)(
  "%s has no reported enquiries",
  (key) => {
    const profile = fixtures[key];
    expect(profile).not.toHaveProperty("enquiries");
    expect(run([], profile.reportDate)).toMatchObject({
      recentHardEnquiries: 0,
      recentSoftEnquiries: 0,
      recentHardEnquiryIds: [],
      reviewEnquiries: false,
    });
  },
);
test.each([
  ["2026-06-21", 0],
  ["2026-06-22", 0],
  ["2026-06-23", 1],
  ["2026-12-21", 1],
  ["2026-12-22", 1],
] as const)("hard enquiry on %s contributes %i", (day, expected) => {
  expect(run([entry(day)]).recentHardEnquiries).toBe(expected);
});
test.each([
  ["2026-01-31", "2025-07-31", "2025-08-01"],
  ["2025-08-31", "2025-02-28", "2025-03-01"],
  ["2024-08-31", "2024-02-29", "2024-03-01"],
  ["2024-08-29", "2024-02-29", "2024-03-01"],
  ["2026-03-31", "2025-09-30", "2025-10-01"],
  ["2024-02-29", "2023-08-29", "2023-08-30"],
])("six calendar months before %s is %s", (asOf, cutoff, first) => {
  const result = run([entry(cutoff), entry(first, 2)], new Date(asOf));
  expect(result.enquiryWindow).toEqual({
    startExclusive: cutoff,
    endInclusive: asOf,
  });
  expect(result.recentHardEnquiryIds).toEqual([id(2)]);
});
test("counts separate same-day enquiries, orders evidence by date then ID and preserves input", () => {
  const rows = [
    entry("2026-12-22", 3),
    entry("2026-10-01", 2),
    entry("2026-12-22", 1),
  ];
  const original = structuredClone(rows);
  const result = run(rows);
  expect(result.recentHardEnquiryIds).toEqual([id(2), id(1), id(3)]);
  expect(result.recentHardEnquiries).toBe(3);
  expect(rows).toEqual(original);
  expect(run([...rows].reverse())).toEqual(result);
});
test("soft enquiries and expired hard enquiries cannot trigger review", () => {
  const rows = [
    entry("2026-07-01"),
    entry("2026-08-01", 2),
    entry("2026-09-01", 3),
    entry("2026-06-22", 4),
    entry("2026-12-22", 5, "SOFT"),
    entry("2026-06-22", 6, "SOFT"),
  ];
  expect(run(rows)).toMatchObject({
    recentHardEnquiries: 3,
    recentSoftEnquiries: 1,
    reviewEnquiries: false,
  });
  expect(run([...rows, entry("2026-12-01", 7)])).toMatchObject({
    recentHardEnquiries: 4,
    reviewEnquiries: true,
  });
});
test("a later snapshot ages an enquiry out without changing the input", () => {
  const rows = [entry("2026-06-23")];
  expect(run(rows).recentHardEnquiries).toBe(1);
  expect(run(rows, new Date("2026-12-23")).recentHardEnquiries).toBe(0);
});
test("UTC dates control the boundary regardless of local offsets", () => {
  expect(
    run([
      entry("2026-06-23T01:30:00+05:30"),
      entry("2026-06-22T23:30:00-07:00", 2),
    ]).recentHardEnquiryIds,
  ).toEqual([id(2)]);
});
test.each(["HARD", "SOFT"] as const)("rejects future %s entries", (kind) => {
  expect(() => run([entry("2026-12-23", 1, kind)])).toThrow("INVALID_REPORT");
});
test("rejects duplicate IDs across dates and kinds before filtering", () => {
  expect(() =>
    run([entry("2026-01-01"), entry("2026-11-01", 1, "SOFT")]),
  ).toThrow("INVALID_REPORT");
});
test("rejects invalid dates even for an empty or soft-only snapshot", () => {
  expect(() => run([], new Date(NaN))).toThrow("INVALID_REPORT");
  expect(() => run([entry("invalid", 1, "SOFT")])).toThrow("INVALID_REPORT");
});
test("rejects an unknown kind at runtime", () => {
  const row = entry("2026-11-01");
  Object.assign(row, { kind: "UNKNOWN" });
  expect(() => run([row])).toThrow("INVALID_REPORT");
});
