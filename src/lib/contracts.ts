import { z } from "zod";

const id = z.uuid();
const count = z.int().nonnegative();
const pct = z.number().nonnegative().nullable();
const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
const text = z.string().min(1);
const date = z.iso.date();
const profileId = z.enum(["rahul-v1", "priya-v1", "sneha-v1", "priya-cards-v1", "sneha-student-v1", "imran-business-v1"]);
const source = z.literal("DEMO");
export const journeyType = z.enum(["CREDIT_HEALTH", "STUDENT_LOAN", "BUSINESS_STARTER"]);
export const health = z.strictObject({ status: z.literal("ok") });
export const profiles = z.strictObject({
  source,
  items: z.array(z.strictObject({ profileId, name: text, scenario: text, journey: journeyType })),
});
export const createReport = z.strictObject({ profileId });
export const createAnalysis = z.strictObject({});
export const account = z.strictObject({
  id,
  lender: text,
  type: z.enum(["CARD", "HOME_LOAN", "PERSONAL_LOAN"]),
  status: z.enum(["ACTIVE", "CLOSED", "SETTLED", "WRITTEN_OFF"]),
  ownership: z.enum(["INDIVIDUAL", "JOINT", "GUARANTOR"]),
  secured: z.boolean().nullable(),
  recognised: z.boolean().nullable(),
  openedOn: date.nullable(),
  reportedOn: date,
  limitPaise: money.nullable(),
  balancePaise: money.nullable(),
  overduePaise: money.nullable(),
  payments: z.array(
    z.strictObject({ period: date.regex(/-01$/), dpd: count.nullable() }),
  ),
});
export const enquiry = z.strictObject({
  id,
  kind: z.enum(["HARD", "SOFT"]),
  lender: text,
  madeOn: date,
});
export const enquiryMetrics = z.strictObject({
  recentHardEnquiries: count,
  recentSoftEnquiries: count,
  recentHardEnquiryIds: z.array(id),
  enquiryWindow: z.strictObject({ startExclusive: date, endInclusive: date }),
  reviewEnquiries: z.boolean(),
});
export const report = z.strictObject({
  id,
  profileId,
  source,
  bureau: text,
  modelVersion: text.nullable(),
  score: z.int().min(300).max(900).nullable(),
  reportDate: date,
  accounts: z.array(account),
  enquiries: z.array(enquiry),
});
const utilisation = z.strictObject({
  overallPct: pct,
  cards: z.array(z.strictObject({ accountId: id, pct })),
});
export const paymentMetrics = z.strictObject({
  observedPeriods: count,
  unknownPeriods: count,
  onTimePct: z.number().min(0).max(100).nullable(),
  overdueAccountIds: z.array(id),
  unknownOverdueAccountIds: z.array(id),
  onTimePeriods: count,
  latePeriods: count,
  coveragePct: z.number().min(0).max(100).nullable(),
  delays: z.array(
    z.strictObject({
      accountId: id,
      period: date.regex(/-01$/),
      dpd: z.int().positive(),
    }),
  ),
});
export const creditAgeMetrics = z.strictObject({
  oldestMonths: count.nullable(),
  newestMonths: count.nullable(),
  averageMonths: z.number().nonnegative().nullable(),
  secured: count,
  unsecured: count,
  unknownSecurity: count,
  unknownAge: count,
});
export const discrepancyMetrics = z.strictObject({
  unrecognisedAccountIds: z.array(id),
  discrepancies: z.array(
    z.strictObject({
      code: z.enum([
        "UNRECOGNISED_ACCOUNT",
        "POSSIBLE_DUPLICATE",
        "CLOSED_WITH_AMOUNT",
        "ZERO_CARD_LIMIT",
        "STALE_REPORTING",
      ]),
      accountIds: z.array(id).min(1),
      reason: text,
      action: text,
    }),
  ),
  dataGaps: z.array(
    z.strictObject({
      accountId: id,
      fields: z
        .array(
          z.enum([
            "recognised",
            "secured",
            "openedOn",
            "balancePaise",
            "overduePaise",
            "limitPaise",
          ]),
        )
        .min(1),
    }),
  ),
});
export const analysis = z.strictObject({
  id,
  reportId: id,
  source,
  reportDate: date,
  ruleVersion: text,
  createdAt: z.iso.datetime(),
  metrics: z.strictObject({
    utilisation,
    ...paymentMetrics.shape,
    ...creditAgeMetrics.shape,
    ...enquiryMetrics.shape,
    ...discrepancyMetrics.shape,
  }),
  recommendations: z.array(
    z.strictObject({
      rank: z.int().positive(),
      ruleId: text,
      severity: z.enum(["HIGH", "MEDIUM", "LOW"]),
      evidence: z.strictObject({
        accountIds: z.array(id),
        metric: text,
        value: z.union([text, z.number(), z.boolean()]),
      }),
      reason: text,
      action: text,
    }),
  ),
});
export const simulate = z.strictObject({
  reportId: id,
  accountId: id,
  repaymentPaise: money.refine((value) => value !== "0"),
});
export const simulation = z.strictObject({
  reportId: id,
  accountId: id,
  reportDate: date,
  ruleVersion: text,
  simulated: z.literal(true),
  before: utilisation,
  after: utilisation,
});
export const apiError = z.strictObject({
  error: z.strictObject({
    code: z.enum([
      "INVALID_REQUEST",
      "SESSION_REQUIRED",
      "FORBIDDEN",
      "NOT_FOUND",
      "INVALID_REPAYMENT",
      "RATE_LIMITED",
      "INTERNAL",
    ]),
    message: text,
  }),
});

export const startSession = z.strictObject({});
export const sessionStatus = z.strictObject({ expiresAt: z.iso.datetime() });
export { foirInput, foirResult } from "./foir";
export { ltvInput, ltvResult } from "./ltv";
export { loanSavingsInput, loanSavingsResult } from "./loan-savings";
export { actionPlan } from "./action-plan";
export const readinessVersion = "readiness-v1";
export const readinessStatus = z.enum([
  "READY",
  "NOT_YET",
  "NEEDS_INPUT",
  "VERIFY_FIRST",
]);
export const readinessGateId = z.enum([
  "NO_CURRENT_OVERDUE",
  "UTILISATION_UNDER_30",
  "ENQUIRIES_UNDER_THRESHOLD",
  "NO_UNVERIFIED_ACCOUNTS",
  "FOIR_COMFORTABLE",
]);
export const readinessGate = z.strictObject({
  id: readinessGateId,
  label: text,
  status: readinessStatus,
  evidence: text,
  nextStep: text,
  repaymentTo30Paise: money.nullable(),
  readyOnDate: date.nullable(),
});
export const readinessReport = z.strictObject({
  readinessVersion: z.literal(readinessVersion),
  reportId: id,
  reportDate: date,
  ruleVersion: text,
  overallStatus: readinessStatus,
  earliestPossibleDate: date.nullable(),
  gates: z.array(readinessGate).length(5),
  note: text,
});

export const negotiationVersion = "negotiation-v1";
const positiveLoanMoney = z.string().regex(/^[1-9]\d{0,14}$/);
const nonNegLoanMoney = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const signedMoney = z.string().regex(/^-?(0|[1-9]\d*)$/);

export const negotiationPackInput = z.strictObject({
  principalPaise: positiveLoanMoney,
  currentAnnualRatePct: z.number().finite().min(0).max(50),
  remainingMonths: z.int().min(1).max(600),
  bankName: z.string().trim().min(1).max(80).optional(),
  feesPaise: nonNegLoanMoney.optional().default("0"),
});

export const negotiationLadderRow = z.strictObject({
  rateReductionPct: z.number().positive(),
  newAnnualRatePct: z.number().min(0).max(50),
  clampedToZero: z.boolean(),
  newEmiPaise: z.string().regex(/^(0|[1-9]\d*)$/),
  monthlySavingPaise: signedMoney,
  grossSavingPaise: signedMoney,
  netSavingPaise: signedMoney,
  breakEvenMonths: z.int().nonnegative().nullable(),
});

export const negotiationPackResult = z.strictObject({
  negotiationVersion: z.literal(negotiationVersion),
  reportId: id,
  reportDate: date,
  ruleVersion: text,
  eligibility: z.strictObject({
    status: z.enum(["ELIGIBLE", "BUILD_FIRST", "RESOLVE_FIRST"]),
    reason: text,
  }),
  strengths: z.array(text),
  savingsLadder: z.array(negotiationLadderRow),
  email: z
    .strictObject({
      subject: text,
      body: text,
      placeholders: z.array(text),
    })
    .nullable(),
  talkingPoints: z.array(text),
  verifyChecklist: z.array(text).min(1),
  disclaimers: z.array(text).min(1),
});
