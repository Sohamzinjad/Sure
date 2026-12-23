import type { AnalysisResult } from "./analysis";
import { enquiryReviewThreshold } from "./credit-enquiries";
import { money } from "./display-money";
import type { FoirResult } from "./foir";
import type { LoanSavingsResult } from "./loan-savings";
import type { LtvResult } from "./ltv";

export const mathExplainVersion = "explain-v1";

export type MathsExplanation = {
  explainVersion: typeof mathExplainVersion;
  title: string;
  formula: string;
  inputs: string;
  exclusions: string;
  ruleVersion: string;
};

type ReportDtoForMaths = {
  reportDate: string;
  accounts: readonly {
    id: string;
    type: "CARD" | "HOME_LOAN" | "PERSONAL_LOAN";
    limitPaise: string | null;
    balancePaise: string | null;
  }[];
};

export function buildOverviewMaths(
  report: ReportDtoForMaths,
  analysis: Pick<AnalysisResult, "ruleVersion" | "metrics">,
): Record<"utilisation" | "payments" | "age" | "enquiries", MathsExplanation> {
  const m = analysis.metrics;
  const eligibleIds = new Set(
    m.utilisation.cards.filter((c) => c.pct !== null).map((c) => c.accountId),
  );
  const eligibleCards = report.accounts.filter((a) => eligibleIds.has(a.id));
  const totalBalance = eligibleCards.reduce(
    (sum, c) => sum + BigInt(c.balancePaise ?? "0"),
    0n,
  );
  const totalLimit = eligibleCards.reduce(
    (sum, c) => sum + BigInt(c.limitPaise ?? "0"),
    0n,
  );
  const excludedCardCount = m.utilisation.cards.length - eligibleIds.size;

  return {
    utilisation: {
      explainVersion: mathExplainVersion,
      title: "Card utilisation",
      formula: "sum(eligible card balances) ÷ sum(eligible card limits) × 100 (exact cross-product bands before half-up rounding)",
      inputs:
        eligibleCards.length > 0 && m.utilisation.overallPct !== null
          ? `${money(totalBalance.toString())} ÷ ${money(totalLimit.toString())} across ${eligibleCards.length} eligible card(s) = ${m.utilisation.overallPct}%`
          : "Unavailable — no eligible active recognised individual card with a known balance and positive limit.",
      exclusions:
        excludedCardCount > 0
          ? `${excludedCardCount} card(s) excluded (inactive, non-individual, unrecognised, zero/unknown limit or unknown balance).`
          : "Non-card loans, inactive, non-individual, unrecognised, zero/unknown-limit and unknown-balance cards are excluded.",
      ruleVersion: analysis.ruleVersion,
    },
    payments: {
      explainVersion: mathExplainVersion,
      title: "On-time payments",
      formula: "onTimePeriods ÷ observedPeriods × 100 (coverage = observed ÷ supplied)",
      inputs:
        m.observedPeriods > 0 && m.onTimePct !== null
          ? `${m.onTimePeriods} / ${m.observedPeriods} observed on time (${m.onTimePct}%); coverage ${m.coveragePct ?? 0}% (${m.latePeriods} late)`
          : "Unavailable — no observed monthly payment records.",
      exclusions:
        m.unknownPeriods > 0
          ? `${m.unknownPeriods} unknown month(s) excluded from denominator (neither on time nor late). Unrecognised accounts excluded.`
          : "Unlisted months, unknown DPD rows and unrecognised/non-individual accounts are excluded.",
      ruleVersion: analysis.ruleVersion,
    },
    age: {
      explainVersion: mathExplainVersion,
      title: "Account age & mix",
      formula: "Completed UTC calendar months from openedOn to reportDate (clamped to month end)",
      inputs:
        m.oldestMonths !== null
          ? `Oldest ${m.oldestMonths} months · Newest ${m.newestMonths ?? "Unknown"} months · Average ${m.averageMonths ?? "Unknown"} months · ${m.secured} secured, ${m.unsecured} unsecured, ${m.unknownSecurity} unknown security`
          : `Unavailable — ${m.unknownAge} eligible account(s) missing opening dates; ${m.secured} secured, ${m.unsecured} unsecured.`,
      exclusions:
        m.unknownAge > 0
          ? `${m.unknownAge} eligible account(s) with missing opening date excluded from age stats. Inactive and unrecognised accounts excluded.`
          : "Inactive, non-individual, unrecognised accounts and missing opening dates are excluded.",
      ruleVersion: analysis.ruleVersion,
    },
    enquiries: {
      explainVersion: mathExplainVersion,
      title: "Hard enquiries",
      formula: `Count of HARD enquiries in (startExclusive, endInclusive] vs review threshold ${enquiryReviewThreshold}`,
      inputs: `${m.recentHardEnquiries} hard · ${m.recentSoftEnquiries} soft · Window (${m.enquiryWindow.startExclusive}, ${m.enquiryWindow.endInclusive}]`,
      exclusions:
        "Soft enquiries and any enquiries on or before startExclusive are excluded from the review count.",
      ruleVersion: analysis.ruleVersion,
    },
  };
}

export function buildFoirMaths(res: FoirResult): MathsExplanation {
  return {
    explainVersion: mathExplainVersion,
    title: "FOIR",
    formula:
      "(existingObligations + proposedEMI) ÷ grossMonthlyIncome × 100 (bands via exact cross-product: ≤40% comfortable, ≤55% stretched, >55% high)",
    inputs:
      res.foirPct !== null
        ? `${money(res.totalObligationsPaise)} (${money(res.existingObligationsPaise)} + ${money(res.proposedEmiPaise)}) ÷ ${money(res.grossMonthlyIncomePaise)} = ${res.foirPct}%. Max proposed EMI uses floor(${res.illustrativeThresholdPct}% × income) − existing.`
        : "Unavailable — gross monthly income is ₹0.",
    exclusions:
      "Illustrative thresholds only; lender policies vary. Unrecognised report accounts are excluded from prefill, and loan EMIs are absent from credit reports.",
    ruleVersion: res.ruleVersion,
  };
}

export function buildLtvMaths(res: LtvResult): MathsExplanation {
  return {
    explainVersion: mathExplainVersion,
    title: "LTV",
    formula:
      "loanAmount ÷ propertyValue × 100 vs RBI ceiling by loan amount (90% ≤₹30L, 80% >₹30L–₹75L, 75% >₹75L)",
    inputs:
      res.ltvPct !== null
        ? `${money(res.loanAmountPaise)} ÷ ${money(res.propertyValuePaise)} = ${res.ltvPct}% (down payment ${money(res.downPaymentPaise)}, cap ${res.maxLtvPct}%, slab ${res.slab}).`
        : "Unavailable — property value is ₹0.",
    exclusions:
      "Per RBI guidelines, stamp duty, registration and documentation charges are excluded from property value. Lenders may enforce stricter caps.",
    ruleVersion: res.ruleVersion,
  };
}

export function buildLoanSavingsMaths(res: LoanSavingsResult): MathsExplanation {
  return {
    explainVersion: mathExplainVersion,
    title: "Home loan savings",
    formula:
      "EMI = P·r·(1+r)^n ÷ ((1+r)^n − 1); netSaving = grossInterestSaving − fees; breakEven = ceil(fees ÷ monthlySaving)",
    inputs: `Principal ${money(res.principalPaise)}, ${res.current.annualRatePct}% → ${res.new.annualRatePct}%, ${res.remainingMonths} mo, fees ${money(res.feesPaise)}. Monthly saving ${money(res.monthlySavingPaise)}.`,
    exclusions:
      "IEEE-754 double compounding rounded to nearest paise (±1 paisa/month tolerance). No promise that a lender will match any rate cut.",
    ruleVersion: res.ruleVersion,
  };
}
