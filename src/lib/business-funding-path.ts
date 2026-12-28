import { z } from "zod";
import { calculateCashflowMetrics } from "./cashflow-metrics";
import { policies } from "./policy-config";

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
export const businessState = z.enum([
  "ANDHRA_PRADESH", "ARUNACHAL_PRADESH", "ASSAM", "BIHAR", "CHHATTISGARH",
  "GOA", "GUJARAT", "HARYANA", "HIMACHAL_PRADESH", "JHARKHAND", "KARNATAKA",
  "KERALA", "MADHYA_PRADESH", "MAHARASHTRA", "MANIPUR", "MEGHALAYA",
  "MIZORAM", "NAGALAND", "ODISHA", "PUNJAB", "RAJASTHAN", "SIKKIM",
  "TAMIL_NADU", "TELANGANA", "TRIPURA", "UTTAR_PRADESH", "UTTARAKHAND",
  "WEST_BENGAL", "ANDAMAN_NICOBAR_ISLANDS", "CHANDIGARH",
  "DADRA_NAGAR_HAVELI_DAMAN_DIU", "DELHI", "JAMMU_KASHMIR", "LADAKH",
  "LAKSHADWEEP", "PUDUCHERRY",
]);

export const businessPathInput = z.strictObject({
  supplyType: z.enum(["GOODS", "SERVICES", "MIXED"]),
  businessState,
  annualTurnoverPaise: money,
  interStateSupply: z.boolean(),
  ecommerceSupply: z.boolean(),
  section9_5OperatorPaysTax: z.boolean(),
  specifiedCompulsoryCategory: z.boolean(),
  monthsOperating: z.int().min(0).max(600),
  hasUdyam: z.boolean(),
  hasGst: z.boolean(),
  ownerHasCreditHistory: z.boolean(),
  hasSeparateBusinessAccount: z.boolean(),
  tarunLoanRepaid: z.boolean(),
  requestedAmountPaise: money,
  collateralAvailable: z.boolean(),
  monthlyInflowsPaise: z.array(money).max(12),
  netMonthlySurplusPaise: money,
  proposedEmiPaise: money,
});

const policyRef = z.strictObject({
  id: z.string().min(1),
  version: z.string().min(1),
  verifiedOn: z.iso.date(),
});
const cashflowSchema = z.strictObject({
  ruleVersion: z.string().min(1),
  monthsOfHistory: z.int().min(0).max(12),
  averageMonthlyInflowsPaise: money.nullable(),
  medianMonthlyInflowsPaise: money.nullable(),
  minimumMonthlyInflowsPaise: money.nullable(),
  rangeToAverageBps: z.number().int().nonnegative().nullable(),
  netMonthlySurplusPaise: money,
  proposedEmiPaise: money,
  repaymentCapacityLiteBps: z.number().int().nonnegative().nullable(),
  historyGateMet: z.boolean(),
  capacityGateMet: z.boolean(),
  thresholdBps: z.number().int().positive(),
  note: z.string().min(1),
});
export const businessPathResult = z.strictObject({
  ruleVersion: z.literal("business-path-v2"),
  policyRefs: z.array(policyRef).length(3),
  gst: z.strictObject({
    status: z.enum(["BELOW_THRESHOLD", "ABOVE_THRESHOLD", "VERIFY_COMPULSORY"]),
    thresholdPaise: money,
    businessState,
    supplyType: z.enum(["GOODS", "SERVICES", "MIXED"]),
    note: z.string().min(1),
  }),
  formalisationChecklist: z.array(z.string().min(1)),
  cashflow: cashflowSchema,
  funding: z.strictObject({
    rung: z.enum([
      "SHISHU", "KISHOR", "TARUN", "TARUN_PLUS",
      "TARUN_PLUS_REQUIRES_REPAID_TARUN", "ABOVE_LISTED_MUDRA_CEILING",
    ]),
    ceilingPaise: money,
    requestedAmountPaise: money,
    collateralAvailable: z.boolean(),
    notes: z.array(z.string().min(1)),
  }),
  risks: z.array(z.string().min(1)),
  formalisationContext: z.strictObject({
    monthsOperating: z.int().min(0).max(600),
    hasGst: z.boolean(),
    ownerHasCreditHistory: z.boolean(),
  }),
});

function fundingCategory(amount: bigint, tarunRepaid: boolean) {
  const mudra = policies.mudra.values;
  if (amount <= BigInt(String(mudra.shishuCeilingPaise))) return { rung: "SHISHU" as const, ceilingPaise: String(mudra.shishuCeilingPaise) };
  if (amount <= BigInt(String(mudra.kishorCeilingPaise))) return { rung: "KISHOR" as const, ceilingPaise: String(mudra.kishorCeilingPaise) };
  if (amount <= BigInt(String(mudra.tarunCeilingPaise))) return { rung: "TARUN" as const, ceilingPaise: String(mudra.tarunCeilingPaise) };
  if (amount <= BigInt(String(mudra.tarunPlusCeilingPaise))) return { rung: tarunRepaid ? "TARUN_PLUS" as const : "TARUN_PLUS_REQUIRES_REPAID_TARUN" as const, ceilingPaise: String(mudra.tarunPlusCeilingPaise) };
  return { rung: "ABOVE_LISTED_MUDRA_CEILING" as const, ceilingPaise: String(mudra.tarunPlusCeilingPaise) };
}

const lowerGoodsStates = new Set([
  "ARUNACHAL_PRADESH", "MANIPUR", "MEGHALAYA", "MIZORAM", "NAGALAND",
  "SIKKIM", "TELANGANA", "TRIPURA", "UTTARAKHAND", "PUDUCHERRY",
]);
const lowerServicesStates = new Set(["MANIPUR", "MIZORAM", "NAGALAND", "TRIPURA"]);

export function buildBusinessFundingPath(raw: unknown) {
  const input = businessPathInput.parse(raw);
  const gstPolicy = policies["gst-threshold"];
  const gst = gstPolicy.values;
  // Mixed supplies use the service threshold as a conservative display rule.
  const goodsOnly = input.supplyType === "GOODS";
  const lowState = goodsOnly
    ? lowerGoodsStates.has(input.businessState)
    : lowerServicesStates.has(input.businessState);
  const threshold = BigInt(String(
    goodsOnly
      ? lowState ? gst.specialCategoryGoodsThresholdPaise : gst.goodsThresholdPaise
      : lowState ? gst.specialCategoryServicesThresholdPaise : gst.servicesThresholdPaise,
  ));
  const interstateNeedsReview = input.interStateSupply && (goodsOnly || input.supplyType === "MIXED");
  const ecommerceNeedsReview = input.ecommerceSupply && !(
    input.supplyType === "SERVICES" && input.section9_5OperatorPaysTax
  );
  const compulsoryNeedsReview = input.specifiedCompulsoryCategory || interstateNeedsReview || ecommerceNeedsReview;
  const gstStatus = compulsoryNeedsReview
    ? "VERIFY_COMPULSORY"
    : BigInt(input.annualTurnoverPaise) > threshold ? "ABOVE_THRESHOLD" : "BELOW_THRESHOLD";
  const gstNote = [
    input.supplyType === "MIXED" ? "Mixed supplies are shown against the service threshold as a conservative guide." : "",
    input.interStateSupply && input.supplyType === "SERVICES" ? "A notification provides a turnover-based registration exemption for some inter-state taxable services; confirm its conditions." : "",
    input.interStateSupply && goodsOnly ? "Inter-state goods generally trigger registration; handicraft and other notified exceptions are not evaluated." : "",
    input.ecommerceSupply && input.section9_5OperatorPaysTax ? "Section 9(5) service treatment is selected; confirm the notified service and operator conditions." : "",
    input.ecommerceSupply && !input.section9_5OperatorPaysTax ? "E-commerce collection and compulsory-registration rules depend on the operator and supply; verify before relying on this result." : "",
    "Thresholds are indicative only. Aggregate turnover, exempt or specified goods, supply place, and other Section 24 categories can change the result; confirm with a GST professional or portal.",
  ].filter(Boolean).join(" ");
  const cashflow = calculateCashflowMetrics({
    inflowsPaise: input.monthlyInflowsPaise,
    netMonthlySurplusPaise: input.netMonthlySurplusPaise,
    proposedEmiPaise: input.proposedEmiPaise,
  });
  const result = {
    ruleVersion: "business-path-v2" as const,
    policyRefs: [gstPolicy, policies.mudra, policies["msme-credit"]].map((p) => ({ id: p.id, version: p.version, verifiedOn: p.verifiedOn })),
    gst: { status: gstStatus, thresholdPaise: threshold.toString(), businessState: input.businessState, supplyType: input.supplyType, note: gstNote },
    formalisationChecklist: [
      ...(input.hasUdyam ? [] : ["Register for Udyam recognition; registration is free and is not a loan"]),
      ...(input.hasSeparateBusinessAccount ? [] : ["Open a separate business or current account"]),
      "Route customer receipts through the business account",
      "Keep invoices or a simple dated ledger",
      "Update business records annually",
    ],
    cashflow,
    funding: {
      ...fundingCategory(BigInt(input.requestedAmountPaise), input.tarunLoanRepaid),
      requestedAmountPaise: input.requestedAmountPaise,
      collateralAvailable: input.collateralAvailable,
      notes: [
        "Mudra category ceilings are not assurances. Apply through a lender or official portal; lender decides and the scheme has no subsidy of its own.",
        "A smaller first loan that can be serviced cleanly may create a track record before stepping up.",
        "Credit guarantee support applies to eligible micro and small enterprises; medium enterprises are outside this route.",
        "When the business has no credit file, the owner's personal credit history may also matter.",
        "Do not reject a first-time borrower solely for lack of credit history; confirm current RBI directions.",
      ],
    },
    risks: [
      "Mixed personal and business money makes underwriting harder.",
      "Turnover and scheme limits are ceilings or checks, not assurances of funding.",
      "This guide is not an eligibility check.",
    ],
    formalisationContext: { monthsOperating: input.monthsOperating, hasGst: input.hasGst, ownerHasCreditHistory: input.ownerHasCreditHistory },
  };
  return businessPathResult.parse(result);
}
