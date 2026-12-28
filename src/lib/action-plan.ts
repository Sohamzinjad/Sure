import { z } from "zod";
import type { AnalysisResult } from "./analysis";

export const planVersion = "plan-v1";

export const planBucket = z.enum([
  "WEEK_1",
  "WEEKS_2_4",
  "WEEKS_5_8",
  "WEEKS_9_13",
]);
export const planEffort = z.enum(["LOW", "MEDIUM", "HIGH"]);

export const planTask = z.strictObject({
  id: z.string().min(1),
  sourceRuleId: z.string().min(1),
  bucket: planBucket,
  targetWeek: z.int().min(1).max(13),
  effort: planEffort,
  title: z.string().min(1),
  reason: z.string().min(1),
  evidence: z.string().min(1),
});

export const actionPlan = z.strictObject({
  planVersion: z.literal(planVersion),
  analysisId: z.uuid(),
  reportId: z.uuid(),
  reportDate: z.iso.date(),
  ruleVersion: z.string().min(1),
  hasAccounts: z.boolean(),
  tasks: z.array(planTask),
  note: z.string().min(1),
});

export type PlanTask = z.infer<typeof planTask>;
export type ActionPlan = z.infer<typeof actionPlan>;
export type PlanBucket = z.infer<typeof planBucket>;

function addMonthsClampedUtc(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const targetYear = y + Math.floor(m / 12);
  const targetMonth = ((m % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(date.getUTCDate(), lastDay);
  return new Date(Date.UTC(targetYear, targetMonth, day));
}

function addDaysUtc(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function oldestHardEnquiryClearDate(
  reportDate: string,
  enquiries?: readonly { kind: "HARD" | "SOFT"; madeOn: Date }[],
): string {
  const ref = new Date(reportDate + "T00:00:00Z");
  const cutoff = addMonthsClampedUtc(ref, -6);
  const hardDates = (enquiries ?? [])
    .filter((e) => e.kind === "HARD" && e.madeOn > cutoff && e.madeOn <= ref)
    .map((e) => e.madeOn)
    .sort((a, b) => a.getTime() - b.getTime());
  const anchor = hardDates[0] ?? ref;
  // Enquiry window is (reportDate - 6 months, reportDate]; it exits the day after anchor + 6 months.
  return isoDate(addDaysUtc(addMonthsClampedUtc(anchor, 6), 1));
}

export function buildActionPlan(input: {
  analysisId: string;
  analysis: Pick<
    AnalysisResult,
    "reportId" | "reportDate" | "ruleVersion" | "metrics" | "recommendations"
  >;
  reportDate: string;
  profileId?: string;
  enquiries?: readonly { kind: "HARD" | "SOFT"; madeOn: Date }[];
}): ActionPlan {
  const { analysisId, analysis, reportDate, profileId, enquiries } = input;
  const tasks: PlanTask[] = [];

  if (profileId === "sneha-student-v1") {
    return {
      planVersion,
      analysisId,
      reportId: analysis.reportId,
      reportDate,
      ruleVersion: analysis.ruleVersion,
      hasAccounts: false,
      tasks: [
        {
          id: `${planVersion}:STUDENT:docs`,
          sourceRuleId: "STUDENT_READINESS",
          bucket: "WEEK_1",
          targetWeek: 1,
          effort: "LOW",
          title: "Gather admission, fee structure and KYC documents",
          reason:
            "Students commonly lack a credit report; lenders review admission, course cost and co-applicant records instead.",
          evidence: `reportDate: ${reportDate}`,
        },
        {
          id: `${planVersion}:STUDENT:moratorium`,
          sourceRuleId: "STUDENT_READINESS",
          bucket: "WEEKS_2_4",
          targetWeek: 3,
          effort: "MEDIUM",
          title: "Compare moratorium scenarios and verify subsidy flags",
          reason:
            "Check PM-Vidyalaxmi and PM-USP CSIS eligibility on the official portal and review co-applicant FOIR under a +2% rate stress.",
          evidence: `reportDate: ${reportDate}`,
        },
        {
          id: `${planVersion}:STUDENT:reporting`,
          sourceRuleId: "STUDENT_READINESS",
          bucket: "WEEKS_5_8",
          targetWeek: 6,
          effort: "LOW",
          title: "Confirm bureau reporting and repayment terms with lender",
          reason:
            "Ask whether education-loan repayments are reported to bureaus and plan reminders before repayment starts.",
          evidence: `reportDate: ${reportDate}`,
        },
        {
          id: `${planVersion}:STUDENT:recheck`,
          sourceRuleId: "RECURRING_CHECKIN",
          bucket: "WEEKS_9_13",
          targetWeek: 13,
          effort: "LOW",
          title: "Recheck sanction terms and student budget (Day 90)",
          reason:
            "Verify exact disbursal schedule, moratorium rules and interest rate against the official sanction letter.",
          evidence: `reportDate: ${reportDate}`,
        },
      ],
      note: "Derived deterministically as a student readiness plan (plan-v1). Task completion is stored locally in your browser. No loan or subsidy approval is promised.",
    };
  }

  if (profileId === "imran-business-v1") {
    return {
      planVersion,
      analysisId,
      reportId: analysis.reportId,
      reportDate,
      ruleVersion: analysis.ruleVersion,
      hasAccounts: false,
      tasks: [
        {
          id: `${planVersion}:BUSINESS:udyam`,
          sourceRuleId: "BUSINESS_FORMALISATION",
          bucket: "WEEK_1",
          targetWeek: 1,
          effort: "LOW",
          title: "Register for free Udyam recognition and separate account",
          reason:
            "Udyam is free recognition (not a loan) and helps priority-sector visibility. Keeping personal and business money separate makes underwriting clearer.",
          evidence: `reportDate: ${reportDate}`,
        },
        {
          id: `${planVersion}:BUSINESS:gst`,
          sourceRuleId: "BUSINESS_FORMALISATION",
          bucket: "WEEKS_2_4",
          targetWeek: 2,
          effort: "LOW",
          title: "Verify GST threshold and route receipts to business account",
          reason:
            "Confirm state and compulsory-category rules on gst.gov.in and route customer UPI receipts consistently through one business account.",
          evidence: `reportDate: ${reportDate}`,
        },
        {
          id: `${planVersion}:BUSINESS:ledger`,
          sourceRuleId: "BUSINESS_FORMALISATION",
          bucket: "WEEKS_5_8",
          targetWeek: 6,
          effort: "MEDIUM",
          title: "Maintain dated invoices and 6+ months of inflow records",
          reason:
            "Consistent bank inflows and simple records help document cash-flow capacity before approaching a lender.",
          evidence: `reportDate: ${reportDate}`,
        },
        {
          id: `${planVersion}:BUSINESS:mudra`,
          sourceRuleId: "BUSINESS_FORMALISATION",
          bucket: "WEEKS_9_13",
          targetWeek: 12,
          effort: "MEDIUM",
          title: "Review Mudra Shishu/Kishor entry options with lenders (Day 90)",
          reason:
            "Compare lender terms via official portals. Category ceilings are not assurances and lenders decide independently.",
          evidence: `reportDate: ${reportDate}`,
        },
      ],
      note: "Derived deterministically as a business-starter readiness plan (plan-v1). Task completion is stored locally in your browser. No loan approval is promised.",
    };
  }

  const hasAccounts = !analysis.recommendations.some(
    (r) => r.ruleId === "LIMITED_HISTORY",
  );

  for (const rec of analysis.recommendations) {
    const ev = `${rec.evidence.metric}: ${String(rec.evidence.value)}`;
    switch (rec.ruleId) {
      case "CURRENT_OVERDUE":
        tasks.push({
          id: `${planVersion}:CURRENT_OVERDUE:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEK_1",
          targetWeek: 1,
          effort: "MEDIUM",
          title: "Confirm current overdue amount with lender",
          reason: rec.reason + " " + rec.action,
          evidence: ev,
        });
        break;
      case "UNRECOGNISED_ACCOUNT":
        tasks.push({
          id: `${planVersion}:UNRECOGNISED_ACCOUNT:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEK_1",
          targetWeek: 1,
          effort: "MEDIUM",
          title: "Verify unfamiliar account with your records",
          reason:
            "Compare this entry with your records, then contact the lender or bureau if you do not recognise it. Score Coach does not submit disputes.",
          evidence: ev,
        });
        break;
      case "HIGH_UTILISATION":
        tasks.push({
          id: `${planVersion}:HIGH_UTILISATION:target-50:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEKS_2_4",
          targetWeek: 3,
          effort: "HIGH",
          title: "Target card utilisation down toward 50%",
          reason:
            "If affordable within your budget, explore lowering the reported balance toward 50% of the limit before the next statement date. No score change is promised.",
          evidence: ev,
        });
        tasks.push({
          id: `${planVersion}:HIGH_UTILISATION:target-30:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEKS_5_8",
          targetWeek: 7,
          effort: "MEDIUM",
          title: "Check in on card utilisation toward 30%",
          reason:
            "After reviewing the first statement cycle, explore whether moving closer to 30% utilisation fits your cash flow.",
          evidence: ev,
        });
        break;
      case "LATE_HISTORY":
        tasks.push({
          id: `${planVersion}:LATE_HISTORY:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEKS_2_4",
          targetWeek: 2,
          effort: "LOW",
          title: "Set up autopay to prevent future missed due dates",
          reason:
            "Historical delays were observed on known months. Autopay for at least the minimum due helps avoid missed dates going forward.",
          evidence: ev,
        });
        break;
      case "ENQUIRY_REVIEW": {
        const clearDate = oldestHardEnquiryClearDate(reportDate, enquiries);
        tasks.push({
          id: `${planVersion}:ENQUIRY_REVIEW:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEKS_5_8",
          targetWeek: 6,
          effort: "LOW",
          title: "Avoid new credit applications while enquiries age",
          reason: `Wait until after ${clearDate} for the oldest recent hard enquiry to move past the six-month review window.`,
          evidence: ev,
        });
        break;
      }
      case "LIMITED_HISTORY":
        tasks.push({
          id: `${planVersion}:LIMITED_HISTORY:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEK_1",
          targetWeek: 1,
          effort: "LOW",
          title: "Review your first credit report baseline",
          reason:
            "No credit accounts appear in this report yet, so utilisation and payment metrics remain unavailable. Keep checking as history begins.",
          evidence: ev,
        });
        break;
      default:
        tasks.push({
          id: `${planVersion}:${rec.ruleId}:${rec.rank}`,
          sourceRuleId: rec.ruleId,
          bucket: "WEEKS_2_4",
          targetWeek: 4,
          effort: "LOW",
          title: rec.action.slice(0, 72),
          reason: rec.reason + " " + rec.action,
          evidence: ev,
        });
        break;
    }
  }

  if (profileId === "priya-cards-v1") {
    tasks.push({
      id: `${planVersion}:PORTFOLIO:allocate`,
      sourceRuleId: "PORTFOLIO_ALLOCATION",
      bucket: "WEEKS_2_4",
      targetWeek: 2,
      effort: "MEDIUM",
      title: "Compare multi-card allocation (hot spots vs APR cost)",
      reason:
        "Use the Portfolio tab to compare HOT_SPOTS_FIRST and COST_FIRST strategies while keeping overall repayment unchanged.",
      evidence: `reportDate: ${reportDate}`,
    });
  }

  for (const [days, bucket, week] of [
    [30, "WEEKS_2_4", 4],
    [60, "WEEKS_5_8", 8],
    [90, "WEEKS_9_13", 13],
  ] as const) {
    tasks.push({
      id: `${planVersion}:CHECKIN:day-${days}`,
      sourceRuleId: "RECURRING_CHECKIN",
      bucket,
      targetWeek: week,
      effort: "LOW",
      title: `Recheck your credit report (Day ${days})`,
      reason:
        "Verify whether recent repayments, autopay updates or lender confirmations are reflected accurately.",
      evidence: `reportDate: ${reportDate}`,
    });
  }

  const order: Record<PlanBucket, number> = {
    WEEK_1: 1,
    WEEKS_2_4: 2,
    WEEKS_5_8: 3,
    WEEKS_9_13: 4,
  };
  tasks.sort(
    (a, b) =>
      order[a.bucket] - order[b.bucket] || a.targetWeek - b.targetWeek,
  );

  return {
    planVersion,
    analysisId,
    reportId: analysis.reportId,
    reportDate,
    ruleVersion: analysis.ruleVersion,
    hasAccounts,
    tasks,
    note: "Derived deterministically from saved analysis recommendations (plan-v1). Task completion is stored locally in your browser. A future PlanTaskState table would support cross-device sync. No score changes or approvals are promised.",
  };
}

function escapeIcs(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n");
}

function icsDate(date: Date): string {
  return isoDate(date).replaceAll("-", "");
}

export function buildPlanIcs(plan: ActionPlan): string {
  const base = new Date(plan.reportDate + "T00:00:00Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Score Coach//90-Day Action Plan v1//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const task of plan.tasks) {
    const start = addDaysUtc(base, (task.targetWeek - 1) * 7);
    const end = addDaysUtc(start, 1);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${task.id}@score-coach.demo`,
      `DTSTAMP:${icsDate(base)}T000000Z`,
      `DTSTART;VALUE=DATE:${icsDate(start)}`,
      `DTEND;VALUE=DATE:${icsDate(end)}`,
      `SUMMARY:${escapeIcs(task.title)}`,
      `DESCRIPTION:${escapeIcs(task.reason + " (Synthetic demo plan; no score promises.)")}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR", "");
  return lines.join("\r\n");
}
