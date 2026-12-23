import { fixtures } from "../src/lib/fixtures";
import { discrepancyMetrics } from "../src/lib/contracts";
import { detectDiscrepancies, ruleVersion } from "../src/lib/discrepancies";
import { calculatePaymentHistory } from "../src/lib/payment-history";

type Report = Parameters<typeof detectDiscrepancies>[0];
const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

console.log("Synthetic report review", ruleVersion);
for (const [name, profile] of Object.entries(fixtures)) {
  const rows = "accounts" in profile ? profile.accounts.create : [];
  const accounts = rows.map((a, i) => ({
    ...a,
    id: id(i + 1),
    openedOn: "openedOn" in a ? a.openedOn : null,
    overduePaise: "overduePaise" in a ? a.overduePaise : null,
    limitPaise: "limitPaise" in a ? a.limitPaise : null,
    payments: "payments" in a ? a.payments.create : [],
  }));
  const report = { reportDate: profile.reportDate, accounts };
  const { discrepancies, dataGaps } = discrepancyMetrics.parse(
    detectDiscrepancies(report),
  );
  const payment = calculatePaymentHistory(report);
  console.log(
    name,
    profile.reportDate.toISOString().slice(0, 10),
    discrepancies.length,
    "review flags",
  );
  for (const a of accounts) {
    console.log(a.lender, {
      flags: discrepancies
        .filter((d) => d.accountIds.includes(a.id))
        .map((d) => d.code),
      missing: dataGaps.find((d) => d.accountId === a.id)?.fields ?? [],
      reportedOverduePaise: a.overduePaise?.toString() ?? null,
      overdueFlag: payment.overdueAccountIds.includes(a.id),
    });
  }
  for (const d of discrepancies) console.log(d.reason, d.action);
}

const { reportDate } = fixtures["rahul-v1"];
const card = { ...fixtures["rahul-v1"].accounts.create[0], id: id(1) };
function example(scenario: string, accounts: Report["accounts"]) {
  try {
    const { discrepancies, dataGaps } = discrepancyMetrics.parse(
      detectDiscrepancies({ reportDate, accounts }),
    );
    return {
      scenario,
      flags: discrepancies.map((d) => d.code).join(", ") || "none",
      missing: dataGaps.flatMap((g) => g.fields).join(", ") || "none",
    };
  } catch (e) {
    if (!(e instanceof Error) || e.message !== "INVALID_REPORT") throw e;
    return { scenario, flags: e.message, missing: "—" };
  }
}
console.table([
  example("Same fields, different IDs", [card, { ...card, id: id(2) }]),
  example("Different opening dates", [
    card,
    { ...card, id: id(2), openedOn: new Date("2023-01-02") },
  ]),
  example("Recognition unknown", [{ ...card, recognised: null }]),
  example("Closed, balance left", [{ ...card, status: "CLOSED" }]),
  example("Active, zero limit", [{ ...card, limitPaise: 0n }]),
  example("120% utilisation", [{ ...card, balancePaise: 12_000_000n }]),
  example("60 days old", [{ ...card, reportedOn: new Date("2026-10-23") }]),
  example("61 days old", [{ ...card, reportedOn: new Date("2026-10-22") }]),
  example("Duplicate ID", [card, card]),
  example("Future update", [{ ...card, reportedOn: new Date("2026-12-23") }]),
]);
