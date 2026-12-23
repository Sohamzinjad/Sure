import { fixtures } from "../src/lib/fixtures";
import { creditAgeMetrics } from "../src/lib/contracts";
import { calculateCreditAgeAndMix, ruleVersion } from "../src/lib/credit-age";

type Report = Parameters<typeof calculateCreditAgeAndMix>[0];
function row(profile: string, report: Report) {
  return {
    profile,
    asOf: report.reportDate.toISOString().slice(0, 10),
    ...creditAgeMetrics.parse(calculateCreditAgeAndMix(report)),
  };
}
console.log("Synthetic profiles", ruleVersion);
console.table(
  Object.entries(fixtures).map(([name, fixture]) => {
    const accounts =
      "accounts" in fixture
        ? fixture.accounts.create.map((a, i) => ({
            ...a,
            id: String(i),
            openedOn: "openedOn" in a ? a.openedOn : null,
          }))
        : [];
    return row(name, { reportDate: fixture.reportDate, accounts });
  }),
);

const { reportDate, accounts } = fixtures["rahul-v1"];
const card = { ...accounts.create[0], id: "A" };
function boundary(opened: string, asOf: string) {
  const date = new Date(asOf);
  return row("Opened " + opened, {
    reportDate: date,
    accounts: [{ ...card, reportedOn: date, openedOn: new Date(opened) }],
  });
}
console.log("Calendar boundaries and incomplete data");
console.table([
  boundary("2025-01-31", "2025-02-28"),
  boundary("2024-01-31", "2024-02-28"),
  boundary("2024-01-31", "2024-02-29"),
  boundary("2024-02-29", "2025-02-28"),
  boundary("2025-01-31", "2025-03-30"),
  boundary("2026-12-22", "2026-12-22"),
  row("Mixed", {
    reportDate,
    accounts: [
      card,
      { ...card, id: "B", openedOn: reportDate, secured: null },
      { ...card, id: "C", openedOn: new Date("2025-12-22"), secured: true },
      { ...card, id: "D", openedOn: null, secured: true },
    ],
  }),
  row("Closed only", { reportDate, accounts: [{ ...card, status: "CLOSED" }] }),
]);
