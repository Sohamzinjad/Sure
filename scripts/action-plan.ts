// Offline dry run for 90-day Action Plan (plan-v1). Run: node --import tsx scripts/action-plan.ts
import { buildActionPlan } from "../src/lib/action-plan";
import { analyseReport } from "../src/lib/analysis";
import { demoSnapshot } from "../src/lib/demo-snapshot";

console.log("=== 90-Day Action Plan (plan-v1) Dry Run ===\n");
for (const profileId of ["rahul-v1", "priya-v1", "sneha-v1"] as const) {
  const snap = demoSnapshot(profileId);
  const analysis = analyseReport(snap);
  const plan = buildActionPlan({
    analysisId: snap.id,
    analysis,
    reportDate: analysis.reportDate,
    enquiries: snap.enquiries,
  });
  console.log(`${profileId} (hasAccounts=${plan.hasAccounts}, tasks=${plan.tasks.length}):`);
  for (const t of plan.tasks) {
    console.log(`  [${t.bucket} · W${t.targetWeek} · ${t.effort}] ${t.title}`);
  }
  console.log();
}
