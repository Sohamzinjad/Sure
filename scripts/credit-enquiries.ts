import { fixtures } from "../src/lib/fixtures";
import { enquiryMetrics } from "../src/lib/contracts";
import {
  calculateCreditEnquiries,
  ruleVersion,
} from "../src/lib/credit-enquiries";

const id = (i: number) =>
  "00000000-0000-4000-8000-" + String(i + 1).padStart(12, "0");
type Rows = Parameters<typeof calculateCreditEnquiries>[0]["enquiries"];
function summary(scenario: string, reportDate: Date, enquiries: Rows) {
  const metrics = enquiryMetrics.parse(
    calculateCreditEnquiries({ reportDate, enquiries }),
  );
  return {
    scenario,
    ...metrics.enquiryWindow,
    hard: metrics.recentHardEnquiries,
    soft: metrics.recentSoftEnquiries,
    review: metrics.reviewEnquiries,
  };
}
console.log("Synthetic enquiry analysis", ruleVersion);
console.table(
  Object.entries(fixtures).map(([name, fixture]) => {
    const rows =
      "enquiries" in fixture
        ? fixture.enquiries.create.map((row, i) => ({ ...row, id: id(i) }))
        : [];
    return summary(name, fixture.reportDate, rows);
  }),
);
const { reportDate } = fixtures["rahul-v1"];
function hard(date: string, i = 0) {
  return { id: id(i), kind: "HARD" as const, madeOn: new Date(date) };
}
console.table([
  ...["2026-06-21", "2026-06-22", "2026-06-23", "2026-12-22"].map((day) =>
    summary(day, reportDate, [hard(day)]),
  ),
  summary("Soft only", reportDate, [{ ...hard("2026-12-22"), kind: "SOFT" }]),
  summary(
    "Four hard",
    reportDate,
    ["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01"].map(hard),
  ),
  summary("Leap year", new Date("2024-08-31"), [
    hard("2024-02-29"),
    hard("2024-03-01", 1),
  ]),
  summary("Short February", new Date("2025-08-31"), [
    hard("2025-02-28"),
    hard("2025-03-01", 1),
  ]),
]);
for (const [label, rows] of Object.entries({
  future: [hard("2026-12-23")],
  duplicate: [hard("2026-08-01"), hard("2026-09-01")],
})) {
  try {
    summary(label, reportDate, rows);
    throw Error("Expected rejection");
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "INVALID_REPORT")
      throw error;
    console.log(label, error.message);
  }
}
