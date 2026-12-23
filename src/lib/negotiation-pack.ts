import type { z } from "zod";
import type { AnalysisResult, Snapshot } from "./analysis";
import {
  negotiationPackInput,
  negotiationPackResult,
  negotiationVersion,
} from "./contracts";
import { money } from "./display-money";
import { calculateLoanSavings } from "./loan-savings";
import { calculateUtilisation } from "./utilisation";

export { negotiationPackInput, negotiationPackResult, negotiationVersion };
export type NegotiationPackInput = z.input<typeof negotiationPackInput>;
export type NegotiationPackResult = z.infer<typeof negotiationPackResult>;

const PLACEHOLDERS = [
  "[Your name]",
  "[Loan account number]",
  "[Contact number]",
  "[Bank name]",
] as const;

const DISCLAIMERS = [
  "There is no promise of outcome — your lender decides independently whether to adjust the interest rate or spread.",
  "Illustrative savings figures assume a constant remaining principal, rate and tenure; confirm exact terms on your latest loan statement.",
  "Generated deterministically from a synthetic demo report with placeholders only. Do not send real personal details through this prototype.",
];

const VERIFY_CHECKLIST = [
  "Confirm the outstanding principal, current annual rate and remaining tenure against your latest home-loan statement.",
  "Confirm the credit report date matches your most recent bureau report.",
  "Ask about conversion fees, processing charges and reset terms before agreeing to a rate change.",
  "Replace all bracketed placeholders ([Your name], [Loan account number], [Contact number]) before sending.",
];

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function buildNegotiationPack(params: {
  analysis: Pick<
    AnalysisResult,
    "reportId" | "reportDate" | "ruleVersion" | "metrics"
  >;
  snapshot: Snapshot;
  input: unknown;
}): NegotiationPackResult {
  const { analysis, snapshot } = params;
  if (
    snapshot.source !== "DEMO" ||
    snapshot.id !== analysis.reportId ||
    isoDay(snapshot.reportDate) !== analysis.reportDate
  ) {
    throw Error("INVALID_REPORT");
  }
  const parsed = negotiationPackInput.safeParse(params.input);
  if (!parsed.success) throw Error("INVALID_REQUEST");

  const {
    principalPaise,
    currentAnnualRatePct,
    remainingMonths,
    bankName,
    feesPaise,
  } = parsed.data;
  const m = analysis.metrics;

  const overdueCount = m.overdueAccountIds.length;
  const unrecognisedAccounts = snapshot.accounts.filter(
    (a) => a.recognised === false,
  );
  if (overdueCount > 0 || unrecognisedAccounts.length > 0) {
    const parts: string[] = [];
    if (overdueCount > 0) {
      parts.push(`${overdueCount} account(s) with reported current overdue`);
    }
    if (unrecognisedAccounts.length > 0) {
      parts.push(
        `${unrecognisedAccounts.length} unrecognised account(s) pending verification`,
      );
    }
    return negotiationPackResult.parse({
      negotiationVersion,
      reportId: analysis.reportId,
      reportDate: analysis.reportDate,
      ruleVersion: analysis.ruleVersion,
      eligibility: {
        status: "RESOLVE_FIRST",
        reason: `Resolve before negotiating: ${parts.join(" and ")}. Confirm these records with the lender or bureau first.`,
      },
      strengths: [],
      savingsLadder: [],
      email: null,
      talkingPoints: [],
      verifyChecklist: [
        "Verify any overdue balance or unrecognised entry against your lender statements before requesting a rate review.",
        ...VERIFY_CHECKLIST.slice(0, 2),
      ],
      disclaimers: DISCLAIMERS,
    });
  }

  const util = calculateUtilisation(snapshot.accounts);
  const notLowUtil =
    util.overallBand !== null && util.overallBand !== "LOW";
  const hasLatePayments = m.latePeriods > 0;
  if (notLowUtil || hasLatePayments) {
    const reasons: string[] = [];
    if (notLowUtil) {
      reasons.push(
        `eligible card utilisation is ${m.utilisation.overallPct}% (above the 30% LOW band)`,
      );
    }
    if (hasLatePayments) {
      reasons.push(`${m.latePeriods} late payment period(s) were observed`);
    }
    return negotiationPackResult.parse({
      negotiationVersion,
      reportId: analysis.reportId,
      reportDate: analysis.reportDate,
      ruleVersion: analysis.ruleVersion,
      eligibility: {
        status: "BUILD_FIRST",
        reason: `Build your profile first: ${reasons.join(" and ")}. Follow the 90-day plan tab to track utilisation targets and autopay before requesting a rate review.`,
      },
      strengths: [],
      savingsLadder: [],
      email: null,
      talkingPoints: [],
      verifyChecklist: [
        "Open the Plan tab to follow your 90-day plan steps before contacting the lender.",
        ...VERIFY_CHECKLIST.slice(0, 2),
      ],
      disclaimers: DISCLAIMERS,
    });
  }

  // Favourable proven facts only — omit unfavourable, null or low-coverage metrics.
  const strengths: string[] = [];
  if (util.overallBand === "LOW" && m.utilisation.overallPct !== null) {
    strengths.push(
      `Reported eligible card utilisation is ${m.utilisation.overallPct}% (under 30%) as of ${analysis.reportDate}.`,
    );
  }
  if (
    m.observedPeriods > 0 &&
    m.onTimePct === 100 &&
    (m.coveragePct ?? 0) >= 50
  ) {
    strengths.push(
      `${m.onTimePeriods} of ${m.observedPeriods} observed payment periods were on time (100%; ${m.coveragePct}% coverage).`,
    );
  }
  const hasKnownEligibleAccount = snapshot.accounts.some(
    (a) => a.recognised === true && a.ownership === "INDIVIDUAL",
  );
  if (
    m.overdueAccountIds.length === 0 &&
    m.unknownOverdueAccountIds.length === 0 &&
    hasKnownEligibleAccount
  ) {
    strengths.push(
      "₹0 current overdue reported across recognised individual accounts.",
    );
  }
  if (m.oldestMonths !== null) {
    strengths.push(
      `Oldest active recognised account age is ${m.oldestMonths} completed months.`,
    );
  }

  // Reuse loan-savings engine directly for exact ladder consistency.
  const reference = calculateLoanSavings({
    principalPaise,
    currentAnnualRatePct,
    remainingMonths,
    newAnnualRatePct: Math.max(
      0,
      Number((currentAnnualRatePct - 0.5).toFixed(2)),
    ),
    feesPaise,
  });
  const savingsLadder = reference.rateCutLadder;

  const bankLabel = bankName?.trim() || "[Bank name]";
  const ladderLines = savingsLadder.map(
    (step) =>
      `- ${step.rateReductionPct.toFixed(2)}% lower (${step.newAnnualRatePct}%): ${money(step.monthlySavingPaise)}/month, ${money(step.netSavingPaise)} total net saving after ${money(feesPaise)} fees`,
  );
  const strengthSection =
    strengths.length > 0
      ? ["A few factual points from my latest report:", ...strengths.map((s) => `- ${s}`), ""].join("\n")
      : "";

  const subject =
    "Request to review home loan interest rate — [Loan account number]";
  const body = [
    `Dear ${bankLabel} Home Loans Team,`,
    "",
    "I am writing to politely request a review of the applicable interest rate on my home loan ([Loan account number]).",
    "",
    `As per my current estimate, the outstanding principal is ${money(principalPaise)} at ${currentAnnualRatePct}% per annum with ${remainingMonths} months remaining (report reference date: ${analysis.reportDate}).`,
    "",
    strengthSection + "For reference, here is what a lower spread could mean on an illustrative basis:",
    ...ladderLines,
    "",
    "Could you please share whether an internal rate review or spread reduction option is available, along with any applicable conversion fee and documentation requirements?",
    "",
    "All figures above are subject to confirmation against your official loan statement.",
    "",
    "Thank you for your time and assistance.",
    "",
    "Warm regards,",
    "[Your name]",
    "[Contact number]",
  ].join("\n");

  const talkingPoints = [
    `Start politely by referencing your loan details (${money(principalPaise)} principal, ${currentAnnualRatePct}%, ${remainingMonths} months left).`,
    "Ask specifically whether an internal spread review or conversion scheme applies to existing floating-rate borrowers.",
    "Request the exact conversion fee in writing so you can compare it against the illustrative monthly savings.",
    `Share the report date (${analysis.reportDate}) and only the verified facts from your own records.`,
    "Ask for the revised EMI, reset frequency and confirmation timeline in writing before deciding.",
  ];

  return negotiationPackResult.parse({
    negotiationVersion,
    reportId: analysis.reportId,
    reportDate: analysis.reportDate,
    ruleVersion: analysis.ruleVersion,
    eligibility: {
      status: "ELIGIBLE",
      reason:
        "No current overdue balances or unrecognised accounts are reported on this snapshot.",
    },
    strengths,
    savingsLadder,
    email: {
      subject,
      body,
      placeholders: [...PLACEHOLDERS],
    },
    talkingPoints,
    verifyChecklist: VERIFY_CHECKLIST,
    disclaimers: DISCLAIMERS,
  });
}
