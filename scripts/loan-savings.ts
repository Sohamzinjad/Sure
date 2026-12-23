// Offline dry run for Home Loan Savings v1. Run: node --import tsx scripts/loan-savings.ts
import { calculateLoanSavings } from "../src/lib/loan-savings";
import { money } from "../src/lib/display-money";

console.log("=== Home Loan Savings v1 Dry Run ===\n");
const r = calculateLoanSavings({
  principalPaise: "500000000", // ₹50,00,000
  currentAnnualRatePct: 9,
  remainingMonths: 240,
  newAnnualRatePct: 8.5,
  feesPaise: "2500000", // ₹25,000
});
console.log(
  `Principal: ${money(r.principalPaise)} · Tenure: ${r.remainingMonths} months · Fees: ${money(r.feesPaise)}`,
);
console.log(
  `Current (${r.current.annualRatePct}%): EMI=${money(r.current.emiPaise)} · Total interest=${money(r.current.totalInterestPaise)}`,
);
console.log(
  `New     (${r.new.annualRatePct}%): EMI=${money(r.new.emiPaise)} · Total interest=${money(r.new.totalInterestPaise)}`,
);
console.log(
  `Monthly saving: ${money(r.monthlySavingPaise)} · Gross: ${money(r.grossSavingPaise)} · Net: ${money(r.netSavingPaise)} · Break-even: ${r.breakEvenMonths ?? "None"} mo`,
);
console.log("\nRate-cut ladder:");
for (const step of r.rateCutLadder) {
  console.log(
    `  −${step.rateReductionPct.toFixed(2)}% -> ${step.newAnnualRatePct}%: EMI=${money(step.newEmiPaise)} · Monthly=${money(step.monthlySavingPaise)} · Net=${money(step.netSavingPaise)} · BE=${step.breakEvenMonths ?? "None"} mo`,
  );
}
