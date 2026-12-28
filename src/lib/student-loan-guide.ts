import { z } from "zod";
import { calculateFoir } from "./foir";
import { policies } from "./policy-config";
import { calculateMoratorium } from "./moratorium";

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
export const studentGuideInput = z.strictObject({
  admissionConfirmed: z.boolean(),
  country: z.enum(["INDIA", "ABROAD"]),
  courseMonths: z.int().min(0).max(120),
  totalCostPaise: money,
  requestedLoanPaise: z.string().regex(/^[1-9]\d{0,17}$/),
  annualRateBps: z.int().min(0).max(5000),
  familyAnnualIncomePaise: money.nullable(),
  coApplicantMonthlyIncomePaise: money.nullable(),
  coApplicantExistingEmisPaise: money,
  repaymentMonths: z.int().min(1).max(600),
});
const foir = z.strictObject({
  ruleVersion: z.string().min(1),
  grossMonthlyIncomePaise: money,
  existingObligationsPaise: money,
  proposedEmiPaise: money,
  totalObligationsPaise: money,
  foirPct: z.number().nonnegative().nullable(),
  band: z.enum(["COMFORTABLE", "STRETCHED", "HIGH"]).nullable(),
  illustrativeThresholdPct: z.literal(50),
  maxProposedEmiPaise: money.nullable(),
  unavailableReason: z.literal("ZERO_INCOME").nullable(),
  note: z.string().min(1),
});
const moratoriumScenario = z.strictObject({
  id: z.enum(["SERVICED_DURING_MORATORIUM", "ACCRUED_AND_CAPITALISED", "SUBSIDISED_IF_ELIGIBLE"]),
  principalAtRepaymentPaise: money,
  moratoriumInterestPaise: money,
  interestPaidByStudentPaise: money,
  assumption: z.string().min(1),
  firstEmiPaise: money,
  repaymentInterestPaise: money,
  totalInterestPaidByStudentPaise: money,
  totalOutlayPaise: money,
});
export const studentGuideResult = z.strictObject({
  ruleVersion: z.literal("student-guide-v2"),
  policyRefs: z.array(z.strictObject({ id: z.string().min(1), version: z.string().min(1), verifiedOn: z.iso.date() })).length(1),
  collateralRoute: z.enum(["ABROAD_POLICY_REQUIRES_VERIFICATION", "MAY_QUALIFY_COLLATERAL_FREE_LENDER_DECIDES", "COLLATERAL_MAY_BE_EXPECTED"]),
  collateralCeilingPaise: money,
  admissionConfirmed: z.boolean(),
  subsidyChecks: z.strictObject({
    pmVidyalaxmi: z.enum(["NEEDS_INPUT", "LIKELY_ELIGIBLE_VERIFY", "NOT_ELIGIBLE_BY_INCOME"]),
    csis: z.enum(["NEEDS_INPUT", "LIKELY_ELIGIBLE_VERIFY", "NOT_ELIGIBLE_BY_INCOME"]),
    note: z.string().min(1),
  }),
  moratorium: z.strictObject({
    ruleVersion: z.literal("moratorium-v1"),
    moratoriumMonths: z.int().nonnegative(),
    tranchesPaise: z.array(money).min(1).max(10),
    monthlyMoratoriumInterestTotalPaise: money,
    scenarios: z.array(moratoriumScenario).min(2).max(3),
    extraCostOfNotServicingInterestPaise: money,
    note: z.string().min(1),
  }),
  subsidisedScenarioAvailable: z.boolean(),
  coApplicant: z.strictObject({ baseFoir: foir.nullable(), stressFoirAtPlus200Bps: foir.nullable(), ownCreditProfile: z.string().min(1) }),
  checklist: z.array(z.string().min(1)),
  notes: z.array(z.string().min(1)),
});
const flag = (income: string | null, ceiling: string) => income === null ? "NEEDS_INPUT" as const : BigInt(income) <= BigInt(ceiling) ? "LIKELY_ELIGIBLE_VERIFY" as const : "NOT_ELIGIBLE_BY_INCOME" as const;
export function buildStudentLoanGuide(raw: unknown) {
  const input = studentGuideInput.parse(raw);
  const education = policies["education-loan"];
  const values = education.values;
  const ceiling = input.country === "INDIA" ? String(values.noCollateralGuaranteeCeilingPaise) : String(values.abroadNoCollateralCeilingPaise);
  const atOrBelowCeiling = BigInt(input.requestedLoanPaise) <= BigInt(ceiling);
  const pm = flag(input.familyAnnualIncomePaise, String(values.pmVidyalaxmiFamilyIncomeCeilingPaise));
  const csis = flag(input.familyAnnualIncomePaise, String(values.csisFamilyIncomeCeilingPaise));
  const maxMonths = Number(values.maxRepaymentMonths);
  const moratorium = calculateMoratorium({ principalPaise: input.requestedLoanPaise, annualRateBps: input.annualRateBps, courseMonths: input.courseMonths, extraMonths: Number(values.moratoriumExtraMonths), repaymentMonths: input.repaymentMonths, maxRepaymentMonths: maxMonths });
  const base = input.coApplicantMonthlyIncomePaise === null ? null : calculateFoir({ grossMonthlyIncomePaise: input.coApplicantMonthlyIncomePaise, existingObligationsPaise: input.coApplicantExistingEmisPaise, proposedEmiPaise: moratorium.scenarios[0].firstEmiPaise });
  const stressRate = input.annualRateBps + 200;
  const stress =
    input.coApplicantMonthlyIncomePaise === null || stressRate > 5000
      ? null
      : (() => {
          const stressed = calculateMoratorium({
            principalPaise: input.requestedLoanPaise,
            annualRateBps: stressRate,
            courseMonths: input.courseMonths,
            extraMonths: Number(values.moratoriumExtraMonths),
            repaymentMonths: input.repaymentMonths,
            maxRepaymentMonths: maxMonths,
          });
          return calculateFoir({
            grossMonthlyIncomePaise: input.coApplicantMonthlyIncomePaise!,
            existingObligationsPaise: input.coApplicantExistingEmisPaise,
            proposedEmiPaise: stressed.scenarios[0].firstEmiPaise,
          });
        })();
  const moratoriumScenarios = csis === "LIKELY_ELIGIBLE_VERIFY" ? [...moratorium.scenarios, { ...moratorium.scenarios[0], id: "SUBSIDISED_IF_ELIGIBLE" as const, interestPaidByStudentPaise: "0", totalInterestPaidByStudentPaise: moratorium.scenarios[0].repaymentInterestPaise, totalOutlayPaise: (BigInt(moratorium.scenarios[0].firstEmiPaise) * BigInt(input.repaymentMonths)).toString(), assumption: "Moratorium interest may be borne by the scheme if approved; verify on the official portal." }] : moratorium.scenarios;
  const result = {
    ruleVersion: "student-guide-v2", policyRefs: [{ id: education.id, version: education.version, verifiedOn: education.verifiedOn }],
    collateralRoute: input.country !== "INDIA" ? "ABROAD_POLICY_REQUIRES_VERIFICATION" : atOrBelowCeiling ? "MAY_QUALIFY_COLLATERAL_FREE_LENDER_DECIDES" : "COLLATERAL_MAY_BE_EXPECTED",
    collateralCeilingPaise: ceiling, admissionConfirmed: input.admissionConfirmed,
    subsidyChecks: { pmVidyalaxmi: pm, csis: csis, note: "Income checks are flags only; verify terms and apply on the official portal. Scheme support cannot be assumed or stacked." },
    moratorium: { ...moratorium, scenarios: moratoriumScenarios }, subsidisedScenarioAvailable: csis === "LIKELY_ELIGIBLE_VERIFY",
    coApplicant: { baseFoir: base, stressFoirAtPlus200Bps: stress, ownCreditProfile: "Not analysed here." },
    checklist: [input.admissionConfirmed ? "Admission letter" : "Shortlist eligible institutions and obtain an admission or conditional-offer letter", "Fee structure", "KYC documents", "Family income proof", "Bank statements", "Co-applicant income and credit documents", ...(BigInt(input.requestedLoanPaise) > BigInt(ceiling) ? ["Collateral papers, if required by the lender"] : []), "File any subsidy application separately on the official portal", "Ask whether repayments are reported to credit bureaus and avoid late payments"],
    notes: ["A student may not have a credit report; that is normal. Lenders commonly assess admission, institution, course cost and co-applicant details.", "The lender decides the product, terms, collateral and sanction. No loan or subsidy outcome is promised."],
  };
  return studentGuideResult.parse(result);
}
