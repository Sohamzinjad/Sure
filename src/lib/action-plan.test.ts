import { describe, expect, it } from "vitest";
import { buildActionPlan, buildPlanIcs, planVersion } from "./action-plan";
import { analyseReport } from "./analysis";
import { demoSnapshot } from "./demo-snapshot";

describe("buildActionPlan", () => {
  it("maps Rahul to staged utilisation targets, autopay and 30/60/90 check-ins", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const plan = buildActionPlan({
      analysisId: "00000001-0000-4000-8000-000000000099",
      analysis,
      reportDate: analysis.reportDate,
      enquiries: snap.enquiries,
    });
    expect(plan.planVersion).toBe(planVersion);
    expect(plan.hasAccounts).toBe(true);
    const titles = plan.tasks.map((t) => t.title);
    expect(titles.some((t) => /50%/.test(t))).toBe(true);
    expect(titles.some((t) => /30%/.test(t))).toBe(true);
    expect(titles.some((t) => /autopay/i.test(t))).toBe(true);
    expect(titles.filter((t) => /recheck your credit report/i.test(t))).toHaveLength(3);
    // Utilisation stages land in WEEKS_2_4 and WEEKS_5_8
    expect(plan.tasks.find((t) => /50%/.test(t.title))?.bucket).toBe("WEEKS_2_4");
    expect(plan.tasks.find((t) => /30%/.test(t.title))?.bucket).toBe("WEEKS_5_8");
    // No score promises anywhere
    for (const t of plan.tasks) {
      expect(t.title + " " + t.reason).not.toMatch(
        /guarantee|will raise|will increase|approved/i,
      );
    }
    // Deterministic ordering and IDs across repeated calls
    const replay = buildActionPlan({
      analysisId: "00000001-0000-4000-8000-000000000099",
      analysis,
      reportDate: analysis.reportDate,
      enquiries: snap.enquiries,
    });
    expect(replay).toEqual(plan);
  });

  it("puts Priya's overdue and unfamiliar verification in Week 1 without fraud or dispute claims", () => {
    const snap = demoSnapshot("priya-v1");
    const analysis = analyseReport(snap);
    const plan = buildActionPlan({
      analysisId: "00000002-0000-4000-8000-000000000099",
      analysis,
      reportDate: analysis.reportDate,
      enquiries: snap.enquiries,
    });
    const week1 = plan.tasks.filter((t) => t.bucket === "WEEK_1");
    expect(week1.map((t) => t.sourceRuleId)).toEqual([
      "CURRENT_OVERDUE",
      "UNRECOGNISED_ACCOUNT",
    ]);
    const unfamiliar = week1[1];
    expect(unfamiliar.reason).toMatch(/records|lender|bureau/i);
    expect(unfamiliar.title + " " + unfamiliar.reason).not.toMatch(
      /\bfraud\b|repay|dispute submitted/i,
    );
  });

  it("handles Sneha with an empty-history state and no invented debt tasks", () => {
    const snap = demoSnapshot("sneha-v1");
    const analysis = analyseReport(snap);
    const plan = buildActionPlan({
      analysisId: "00000003-0000-4000-8000-000000000099",
      analysis,
      reportDate: analysis.reportDate,
      enquiries: snap.enquiries,
    });
    expect(plan.hasAccounts).toBe(false);
    expect(plan.tasks.some((t) => t.sourceRuleId === "LIMITED_HISTORY")).toBe(true);
    expect(plan.tasks.some((t) => t.sourceRuleId === "HIGH_UTILISATION")).toBe(false);
    expect(plan.tasks.some((t) => t.sourceRuleId === "LATE_HISTORY")).toBe(false);
  });

  it("computes enquiry cool-down date when ENQUIRY_REVIEW is present", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const synthetic = {
      ...analysis,
      recommendations: [
        {
          rank: 1,
          ruleId: "ENQUIRY_REVIEW",
          severity: "LOW" as const,
          evidence: {
            accountIds: [],
            metric: "recentHardEnquiries",
            value: 4,
          },
          reason: "Four recent hard enquiries were recorded.",
          action: "Review recent credit applications.",
        },
      ],
    };
    const plan = buildActionPlan({
      analysisId: "00000001-0000-4000-8000-000000000099",
      analysis: synthetic,
      reportDate: analysis.reportDate,
      enquiries: [{ kind: "HARD", madeOn: new Date("2026-07-10") }],
    });
    const task = plan.tasks.find((t) => t.sourceRuleId === "ENQUIRY_REVIEW");
    expect(task).toBeDefined();
    expect(task?.bucket).toBe("WEEKS_5_8");
    // 2026-07-10 + 6 months + 1 day = 2027-01-11
    expect(task?.reason).toContain("2027-01-11");
  });

  it("builds a valid RFC 5545 .ics calendar string", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const plan = buildActionPlan({
      analysisId: "00000001-0000-4000-8000-000000000099",
      analysis,
      reportDate: analysis.reportDate,
      enquiries: snap.enquiries,
    });
    const ics = buildPlanIcs(plan);
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("VERSION:2.0\r\n");
    expect(ics).toContain("BEGIN:VEVENT\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:");
    expect(ics).toContain("END:VCALENDAR\r\n");
  });

  it("builds journey-specific readiness plans for student, business and five-card profiles", () => {
    const base = analyseReport(demoSnapshot("sneha-v1"));
    const stu = buildActionPlan({
      analysisId: "00000004-0000-4000-8000-000000000099",
      analysis: base,
      reportDate: base.reportDate,
      profileId: "sneha-student-v1",
    });
    expect(stu.hasAccounts).toBe(false);
    expect(stu.tasks.some((t) => /moratorium/i.test(t.title))).toBe(true);

    const biz = buildActionPlan({
      analysisId: "00000005-0000-4000-8000-000000000099",
      analysis: base,
      reportDate: base.reportDate,
      profileId: "imran-business-v1",
    });
    expect(biz.hasAccounts).toBe(false);
    expect(biz.tasks.some((t) => /Udyam/i.test(t.title))).toBe(true);
    expect(biz.tasks.some((t) => /Mudra/i.test(t.title))).toBe(true);

    const rahul = analyseReport(demoSnapshot("rahul-v1"));
    const port = buildActionPlan({
      analysisId: "00000006-0000-4000-8000-000000000099",
      analysis: rahul,
      reportDate: rahul.reportDate,
      profileId: "priya-cards-v1",
    });
    expect(port.tasks.some((t) => t.sourceRuleId === "PORTFOLIO_ALLOCATION")).toBe(true);
  });
});
