import type { z } from "zod";
import type { AnalysisResult, Snapshot } from "./analysis";
import {
  readinessGate,
  readinessReport,
  readinessStatus,
  readinessVersion,
} from "./contracts";
import {
  calculateCreditEnquiries,
  enquiryReviewThreshold,
  sixMonthsEarlier,
} from "./credit-enquiries";
import { money } from "./display-money";
import { foirResult, type FoirResult } from "./foir";
import { calculateUtilisation } from "./utilisation";

export { readinessGate, readinessReport, readinessStatus, readinessVersion };

export type ReadinessStatus = z.infer<typeof readinessStatus>;
export type ReadinessGate = z.infer<typeof readinessGate>;
export type ReadinessReport = z.infer<typeof readinessReport>;

const NOTE =
  "Lenders set their own criteria and this is not an approval check. No bureau score change or loan approval is promised.";

function addOneDayUtc(date: Date): Date {
  return new Date(date.getTime() + 86_400_000);
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Walk forward day-by-day using credit-enquiries.ts sixMonthsEarlier() so
 * month-end clamping (including Feb 28/29) matches the v1 window rule exactly.
 */
function earliestDateBelowThreshold(
  reportDate: Date,
  enquiries: Snapshot["enquiries"],
): string | null {
  const startExclusive = sixMonthsEarlier(reportDate);
  const endInclusive = isoDay(reportDate);
  const hardDates = enquiries
    .filter((e) => e.kind === "HARD")
    .map((e) => isoDay(e.madeOn))
    .filter((d) => d > startExclusive && d <= endInclusive)
    .sort();
  if (hardDates.length < enquiryReviewThreshold) return null;

  // To drop strictly below threshold (<= threshold - 1 remaining), this enquiry must exit.
  const targetExitDate = hardDates[hardDates.length - enquiryReviewThreshold];
  let cursor = addOneDayUtc(reportDate);
  for (let i = 0; i < 200; i++) {
    if (sixMonthsEarlier(cursor) >= targetExitDate) {
      return isoDay(cursor);
    }
    cursor = addOneDayUtc(cursor);
  }
  return null;
}

function resolveOverall(gates: readonly ReadinessGate[]): ReadinessStatus {
  if (gates.some((g) => g.status === "VERIFY_FIRST")) return "VERIFY_FIRST";
  if (gates.some((g) => g.status === "NOT_YET")) return "NOT_YET";
  if (gates.some((g) => g.status === "NEEDS_INPUT")) return "NEEDS_INPUT";
  return "READY";
}

function resolveEarliestDate(gates: readonly ReadinessGate[]): string | null {
  const pending = gates.filter((g) => g.status !== "READY");
  if (!pending.length) return null;
  if (pending.some((g) => g.readyOnDate === null)) return null;
  return pending
    .map((g) => g.readyOnDate!)
    .sort()
    .at(-1)!;
}

export function buildReadiness(input: {
  analysis: Pick<
    AnalysisResult,
    "reportId" | "reportDate" | "ruleVersion" | "metrics"
  >;
  snapshot: Snapshot;
  foir?: FoirResult;
}): ReadinessReport {
  const { analysis, snapshot } = input;
  if (
    snapshot.source !== "DEMO" ||
    snapshot.id !== analysis.reportId ||
    isoDay(snapshot.reportDate) !== analysis.reportDate
  ) {
    throw Error("INVALID_REPORT");
  }
  if (input.foir !== undefined) {
    const parsed = foirResult.safeParse(input.foir);
    if (!parsed.success) throw Error("INVALID_REQUEST");
  }

  const m = analysis.metrics;
  const gates: ReadinessGate[] = [];

  // 1. NO_CURRENT_OVERDUE
  const overdueAccounts = snapshot.accounts.filter((a) =>
    m.overdueAccountIds.includes(a.id),
  );
  const hasKnownEligibleAccount = snapshot.accounts.some(
    (a) => a.recognised === true && a.ownership === "INDIVIDUAL",
  );
  if (overdueAccounts.length > 0) {
    const totalOverdue = overdueAccounts.reduce(
      (sum, a) => sum + (a.overduePaise ?? 0n),
      0n,
    );
    gates.push({
      id: "NO_CURRENT_OVERDUE",
      label: "No current overdue balances",
      status: "NOT_YET",
      evidence: `${money(totalOverdue.toString())} overdue reported across ${overdueAccounts.length} account(s).`,
      nextStep:
        "Confirm the latest balance with the lender before applying for new credit.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else if (
    m.unknownOverdueAccountIds.length > 0 ||
    snapshot.accounts.length === 0 ||
    !hasKnownEligibleAccount
  ) {
    gates.push({
      id: "NO_CURRENT_OVERDUE",
      label: "No current overdue balances",
      status: "NEEDS_INPUT",
      evidence:
        snapshot.accounts.length === 0
          ? "No credit accounts are listed on this report, so overdue status is unavailable."
          : "Overdue status is unknown or awaiting account verification.",
      nextStep: "Verify account records or wait for reported overdue fields.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else {
    gates.push({
      id: "NO_CURRENT_OVERDUE",
      label: "No current overdue balances",
      status: "READY",
      evidence: "₹0 overdue across recognised individual accounts.",
      nextStep: "Continue checking monthly statements for accuracy.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  }

  // 2. UTILISATION_UNDER_30 (reuses exact integer cross-product rule from utilisation.ts)
  const util = calculateUtilisation(snapshot.accounts);
  const eligibleIds = new Set(
    util.cards.filter((c) => c.excludedReason === null).map((c) => c.accountId),
  );
  const eligibleCards = snapshot.accounts.filter((a) => eligibleIds.has(a.id));
  if (util.overallBand === null || eligibleCards.length === 0) {
    gates.push({
      id: "UTILISATION_UNDER_30",
      label: "Card utilisation under 30%",
      status: "NEEDS_INPUT",
      evidence:
        "Unavailable — no active recognised individual card with a known balance and positive limit.",
      nextStep:
        "No card utilisation action applies unless an eligible card is reported.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else if (util.overallBand === "LOW") {
    gates.push({
      id: "UTILISATION_UNDER_30",
      label: "Card utilisation under 30%",
      status: "READY",
      evidence: `Overall eligible card utilisation is ${util.overallPct}% (strictly under 30%).`,
      nextStep: "Keep reported balances within your affordable range.",
      repaymentTo30Paise: "0",
      readyOnDate: null,
    });
  } else {
    const balance = eligibleCards.reduce(
      (sum, c) => sum + (c.balancePaise ?? 0n),
      0n,
    );
    const limit = eligibleCards.reduce(
      (sum, c) => sum + (c.limitPaise ?? 0n),
      0n,
    );
    // Floor(0.30 * limit) is the largest balance at <= 30%, so balance - floor equals ceil(balance - 0.30 * limit).
    // If balance is already exactly 30% (scaled === 30 * limit), 1 paisa is required to drop strictly below 30%.
    const scaled = balance * 100n;
    const minRepay =
      scaled > 30n * limit ? balance - (limit * 30n) / 100n : 1n;
    gates.push({
      id: "UTILISATION_UNDER_30",
      label: "Card utilisation under 30%",
      status: "NOT_YET",
      evidence: `Overall eligible card utilisation is ${util.overallPct}%. Minimum total repayment to reach 30% (or drop strictly under from an exact 30% boundary): ${money(minRepay.toString())}.`,
      nextStep:
        "If affordable, explore this repayment in the Simulator. No score change is promised.",
      repaymentTo30Paise: minRepay.toString(),
      readyOnDate: null,
    });
  }

  // 3. ENQUIRIES_UNDER_THRESHOLD (reuses v1 threshold and six-month window rule)
  const enq = calculateCreditEnquiries(snapshot);
  if (!enq.reviewEnquiries) {
    gates.push({
      id: "ENQUIRIES_UNDER_THRESHOLD",
      label: `Recent hard enquiries below ${enquiryReviewThreshold}`,
      status: "READY",
      evidence:
        snapshot.accounts.length === 0 && enq.recentHardEnquiries === 0
          ? `0 hard enquiries reported in the six-month window through ${enq.enquiryWindow.endInclusive}.`
          : `${enq.recentHardEnquiries} hard enquiry(ies) recorded in the six-month window through ${enq.enquiryWindow.endInclusive}.`,
      nextStep: "Avoid unnecessary new credit applications before applying.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else {
    const readyOnDate = earliestDateBelowThreshold(
      snapshot.reportDate,
      snapshot.enquiries,
    );
    gates.push({
      id: "ENQUIRIES_UNDER_THRESHOLD",
      label: `Recent hard enquiries below ${enquiryReviewThreshold}`,
      status: "NOT_YET",
      evidence: `${enq.recentHardEnquiries} hard enquiries recorded (illustrative threshold: ${enquiryReviewThreshold}).`,
      nextStep: readyOnDate
        ? `Without new hard enquiries, the count drops below ${enquiryReviewThreshold} on ${readyOnDate}.`
        : "Avoid new credit applications until older enquiries age past six months.",
      repaymentTo30Paise: null,
      readyOnDate,
    });
  }

  // 4. NO_UNVERIFIED_ACCOUNTS
  const unrecognised = snapshot.accounts.filter((a) => a.recognised === false);
  const unknownRec = snapshot.accounts.filter((a) => a.recognised === null);
  if (unrecognised.length > 0) {
    const names = unrecognised.map((a) => a.lender).join(", ");
    gates.push({
      id: "NO_UNVERIFIED_ACCOUNTS",
      label: "No unverified accounts",
      status: "VERIFY_FIRST",
      evidence: `${unrecognised.length} unfamiliar account(s) flagged for review: ${names}.`,
      nextStep:
        "Compare this entry against your records, then contact the lender or bureau if you do not recognise it.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else if (unknownRec.length > 0 || snapshot.accounts.length === 0) {
    gates.push({
      id: "NO_UNVERIFIED_ACCOUNTS",
      label: "No unverified accounts",
      status: "NEEDS_INPUT",
      evidence:
        snapshot.accounts.length === 0
          ? "No credit accounts are listed on this report."
          : `${unknownRec.length} account(s) have unknown recognition status.`,
      nextStep: "Confirm account ownership against your records.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else {
    gates.push({
      id: "NO_UNVERIFIED_ACCOUNTS",
      label: "No unverified accounts",
      status: "READY",
      evidence: "All listed accounts are marked as recognised.",
      nextStep: "Recheck periodically for unexpected entries.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  }

  // 5. FOIR_COMFORTABLE
  if (!input.foir || input.foir.band === null || input.foir.foirPct === null) {
    gates.push({
      id: "FOIR_COMFORTABLE",
      label: "Monthly obligations within comfortable range",
      status: "NEEDS_INPUT",
      evidence:
        "Unavailable — gross monthly income and obligations have not been entered yet.",
      nextStep: "Open Loan tools → FOIR to check your illustrative ratio.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else if (input.foir.band === "COMFORTABLE") {
    gates.push({
      id: "FOIR_COMFORTABLE",
      label: "Monthly obligations within comfortable range",
      status: "READY",
      evidence: `FOIR is ${input.foir.foirPct}% (${input.foir.band}, illustrative ≤ 40%).`,
      nextStep: "Keep existing obligations manageable alongside a new EMI.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  } else {
    gates.push({
      id: "FOIR_COMFORTABLE",
      label: "Monthly obligations within comfortable range",
      status: "NOT_YET",
      evidence: `FOIR is ${input.foir.foirPct}% (${input.foir.band}, illustrative cap for comfortable is ≤ 40%).`,
      nextStep:
        "Review existing monthly commitments or test a smaller proposed EMI in Loan tools → FOIR.",
      repaymentTo30Paise: null,
      readyOnDate: null,
    });
  }

  return readinessReport.parse({
    readinessVersion,
    reportId: analysis.reportId,
    reportDate: analysis.reportDate,
    ruleVersion: analysis.ruleVersion,
    overallStatus: resolveOverall(gates),
    earliestPossibleDate: resolveEarliestDate(gates),
    gates,
    note: NOTE,
  });
}
