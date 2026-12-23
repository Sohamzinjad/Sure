// Offline dry run for FOIR v1. Run: node --import tsx scripts/foir.ts
import { calculateFoir, prefillObligationsFromReport } from "../src/lib/foir";
import { demoSnapshot } from "../src/lib/demo-snapshot";
import { money } from "../src/lib/display-money";

console.log("=== FOIR v1 Dry Run ===\n");

for (const profileId of ["rahul-v1", "priya-v1", "sneha-v1"] as const) {
  const report = demoSnapshot(profileId);
  const prefill = prefillObligationsFromReport(report.accounts);
  console.log(`${profileId}:`);
  console.log(
    `  Illustrative card min: ${money(prefill.estimatedCardMinimumsPaise)}`,
  );
  console.log(
    `  Unestimated active loans: ${prefill.unestimatedLoanAccountIds.length}`,
  );
  console.log(
    `  Excluded unrecognised: ${prefill.excludedUnrecognisedAccountIds.length}`,
  );
}

console.log("\nScenarios (gross income ₹1,00,000):");
for (const [label, existing, proposed] of [
  ["Comfortable (20k + 15k)", "2000000", "1500000"],
  ["Boundary 40.004% (40,004 + 0)", "4000400", "0"],
  ["Stretched 55% (55k + 0)", "5500000", "0"],
  ["High 55.004% (55,004 + 0)", "5500400", "0"],
  ["Rahul prefill + ₹30k EMI", "400000", "3000000"],
] as const) {
  const res = calculateFoir({
    grossMonthlyIncomePaise: "10000000",
    existingObligationsPaise: existing,
    proposedEmiPaise: proposed,
  });
  console.log(
    `  ${label}: FOIR=${res.foirPct}% band=${res.band} maxProposedEMI=${money(res.maxProposedEmiPaise)}`,
  );
}

const zeroIncome = calculateFoir({
  grossMonthlyIncomePaise: "0",
  existingObligationsPaise: "1000000",
  proposedEmiPaise: "500000",
});
console.log(
  `  Zero income: FOIR=${zeroIncome.foirPct} reason=${zeroIncome.unavailableReason}`,
);
