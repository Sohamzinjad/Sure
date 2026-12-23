// Offline dry run for Negotiation Pack (negotiation-v1). Run: node --import tsx scripts/negotiation-pack.ts
import { analyseReport } from "../src/lib/analysis";
import { demoSnapshot } from "../src/lib/demo-snapshot";
import { money } from "../src/lib/display-money";
import { buildNegotiationPack } from "../src/lib/negotiation-pack";

console.log("=== Negotiation Pack (negotiation-v1) Dry Run ===\n");
const input = {
  principalPaise: "500000000",
  currentAnnualRatePct: 9,
  remainingMonths: 240,
  feesPaise: "2500000",
};

for (const profileId of ["rahul-v1", "priya-v1", "sneha-v1"] as const) {
  const snap = demoSnapshot(profileId);
  const pack = buildNegotiationPack({
    analysis: analyseReport(snap),
    snapshot: snap,
    input: profileId === "rahul-v1" ? { ...input, bankName: "Example Bank" } : input,
  });
  console.log(
    `${profileId}: eligibility=${pack.eligibility.status} strengths=${pack.strengths.length} ladder=${pack.savingsLadder.length} email=${Boolean(pack.email)}`,
  );
  if (pack.eligibility.status === "RESOLVE_FIRST") {
    console.log(`  reason: ${pack.eligibility.reason}`);
  } else {
    for (const s of pack.strengths) console.log(`  + ${s}`);
    if (pack.savingsLadder[1]) {
      const step = pack.savingsLadder[1];
      console.log(
        `  ladder −${step.rateReductionPct.toFixed(2)}%: ${money(step.monthlySavingPaise)}/mo, net ${money(step.netSavingPaise)}`,
      );
    }
    console.log(`  subject: ${pack.email?.subject}`);
  }
  console.log();
}
