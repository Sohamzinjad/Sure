// Offline dry run for Borrowing Readiness (readiness-v1). Run: node --import tsx scripts/readiness.ts
import { analyseReport, type Snapshot } from "../src/lib/analysis";
import { demoSnapshot } from "../src/lib/demo-snapshot";
import { calculateFoir } from "../src/lib/foir";
import { buildReadiness } from "../src/lib/readiness";

console.log("=== Borrowing Readiness (readiness-v1) Dry Run ===\n");

const rahulFoir = calculateFoir({
  grossMonthlyIncomePaise: "10000000",
  existingObligationsPaise: "400000",
  proposedEmiPaise: "2000000",
});

for (const profileId of ["rahul-v1", "priya-v1", "sneha-v1"] as const) {
  const snap = demoSnapshot(profileId);
  const analysis = analyseReport(snap);
  const res = buildReadiness({ analysis, snapshot: snap });
  console.log(
    `${profileId}: overall=${res.overallStatus} earliestDate=${res.earliestPossibleDate ?? "null"}`,
  );
  for (const g of res.gates) {
    console.log(
      `  [${g.status}] ${g.id} — ${g.evidence}${g.repaymentTo30Paise ? ` (repay30=${g.repaymentTo30Paise})` : ""}${g.readyOnDate ? ` (date=${g.readyOnDate})` : ""}`,
    );
  }
  console.log();
}

// Show Rahul with optional FOIR result supplied
const rahul = demoSnapshot("rahul-v1");
const rahulWithFoir = buildReadiness({
  analysis: analyseReport(rahul),
  snapshot: rahul,
  foir: rahulFoir,
});
console.log(
  `rahul-v1 (with ₹1L income, ₹24k total EMI): FOIR gate=${rahulWithFoir.gates.find((g) => g.id === "FOIR_COMFORTABLE")?.status}\n`,
);

// Show month-end enquiry clamping edge case
const reportDate = new Date("2026-12-22T00:00:00Z");
const clamped: Snapshot = {
  id: "00000009-0000-4000-8000-000000000001",
  source: "DEMO",
  reportDate,
  accounts: [
    {
      id: "00000009-0000-4000-8000-000000000002",
      lender: "Safe Bank",
      type: "CARD",
      status: "ACTIVE",
      ownership: "INDIVIDUAL",
      secured: false,
      recognised: true,
      openedOn: new Date("2022-01-01T00:00:00Z"),
      reportedOn: reportDate,
      limitPaise: 10000000n,
      balancePaise: 1000000n,
      overduePaise: 0n,
      payments: [],
    },
  ],
  enquiries: ["2026-08-31", "2026-09-15", "2026-10-01", "2026-11-01"].map(
    (d, i) => ({
      id: `00000009-0000-4000-8000-${String(100 + i).padStart(12, "0")}`,
      kind: "HARD" as const,
      lender: `Lender ${i}`,
      madeOn: new Date(d + "T00:00:00Z"),
    }),
  ),
};
const clampedRes = buildReadiness({
  analysis: analyseReport(clamped),
  snapshot: clamped,
  foir: rahulFoir,
});
console.log(
  `month-end clamp case: overall=${clampedRes.overallStatus} earliestPossibleDate=${clampedRes.earliestPossibleDate}`,
);
