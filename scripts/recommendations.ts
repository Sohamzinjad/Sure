import { analyseReport, type Snapshot } from "../src/lib/analysis";
import { demoSnapshot } from "../src/lib/demo-snapshot";

const rahul = demoSnapshot("rahul-v1");
const priya = demoSnapshot("priya-v1");
const sneha = demoSnapshot("sneha-v1");
for (const [name, profile] of Object.entries({
  Rahul: rahul,
  Priya: priya,
  Sneha: sneha,
})) {
  const {
    reportDate,
    ruleVersion,
    metrics: m,
    recommendations,
  } = analyseReport(profile);
  console.log(name, reportDate, ruleVersion, {
    utilisation: m.utilisation.overallPct,
    onTime: m.onTimePct,
    oldestMonths: m.oldestMonths,
    hard: m.recentHardEnquiries,
    flags: m.discrepancies.length,
  });
  for (const r of recommendations) {
    const lenders = r.evidence.accountIds.map(
      (id) => profile.accounts.find((a) => a.id === id)?.lender,
    );
    console.log(
      r.rank,
      r.severity,
      r.ruleId,
      lenders.join(", "),
      r.evidence.metric,
      r.evidence.value,
    );
    console.log(r.reason, r.action);
  }
}
const card = { ...rahul.accounts[0], payments: [] };
const second = { ...card, id: "10000000-0000-4000-8000-000000000002" };
const enquiries = Array.from({ length: 4 }, (_, i) => ({
  ...rahul.enquiries[0],
  id: `20000000-0000-4000-8000-00000000000${i}`,
}));
function edge(
  scenario: string,
  accounts: Snapshot["accounts"],
  events: Snapshot["enquiries"] = [],
) {
  const result = analyseReport({ ...rahul, accounts, enquiries: events });
  return {
    scenario,
    overallPct: result.metrics.utilisation.overallPct,
    rules: result.recommendations.map((r) => r.ruleId).join(" → ") || "none",
  };
}
console.table([
  edge("49.99999%", [{ ...card, balancePaise: 4999999n }]),
  edge("Exactly 50%", [{ ...card, balancePaise: 5000000n }]),
  edge("Over limit", [{ ...card, balancePaise: 12000000n }]),
  edge("Unknown limit", [{ ...card, limitPaise: null }]),
  edge("Overdue card", [{ ...card, overduePaise: 100n }]),
  edge("Possible duplicate", [card, second]),
  edge("Stale card", [{ ...card, reportedOn: new Date("2026-09-01") }]),
  edge("Unfamiliar debt", [{ ...card, recognised: false, overduePaise: 100n }]),
  edge("Closed with balance", [{ ...card, status: "CLOSED" }]),
  edge("High card, low overall", [card, { ...second, balancePaise: 0n }]),
  edge("No triggered rules", [{ ...card, balancePaise: 0n }]),
  edge("Enquiries only", [], enquiries),
  edge(
    "Combined synthetic case",
    [...rahul.accounts, ...priya.accounts],
    enquiries,
  ),
]);
