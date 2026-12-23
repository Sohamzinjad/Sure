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
  if (pack.eligibility.status !== "ELIGIBLE") {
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

const reportDate = new Date("2026-12-22T00:00:00Z");
const strong = {
  id: "00000007-0000-4000-8000-000000000001",
  source: "DEMO" as const,
  reportDate,
  accounts: [
    {
      id: "00000007-0000-4000-8000-000000000002",
      lender: "Prime Bank",
      type: "CARD" as const,
      status: "ACTIVE" as const,
      ownership: "INDIVIDUAL" as const,
      secured: false,
      recognised: true,
      openedOn: new Date("2022-12-01T00:00:00Z"),
      reportedOn: reportDate,
      limitPaise: 10000000n,
      balancePaise: 1500000n,
      overduePaise: 0n,
      payments: [
        { period: new Date("2026-10-01T00:00:00Z"), dpd: 0 },
        { period: new Date("2026-11-01T00:00:00Z"), dpd: 0 },
      ],
    },
  ],
  enquiries: [],
};
const strongPack = buildNegotiationPack({
  analysis: analyseReport(strong),
  snapshot: strong,
  input: { ...input, bankName: "Example Bank" },
});
console.log(
  `strong-synthetic: eligibility=${strongPack.eligibility.status} strengths=${strongPack.strengths.length} ladder=${strongPack.savingsLadder.length} email=${Boolean(strongPack.email)}`,
);
for (const s of strongPack.strengths) console.log(`  + ${s}`);
