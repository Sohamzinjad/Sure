import { z } from "zod";
import { ruleVersion } from "./rule-version";
export { ruleVersion };

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
const ILLUSTRATIVE_MAX_FOIR_PCT = 50;
const COMFORTABLE_MAX_PCT = 40n;
const STRETCHED_MAX_PCT = 55n;
const ILLUSTRATIVE_CARD_MIN_PCT = 5n;

export const foirInput = z.strictObject({
  grossMonthlyIncomePaise: money,
  existingObligationsPaise: money,
  proposedEmiPaise: money,
});

export const foirBand = z.enum(["COMFORTABLE", "STRETCHED", "HIGH"]);

export const foirResult = z.strictObject({
  ruleVersion: z.string().min(1),
  grossMonthlyIncomePaise: money,
  existingObligationsPaise: money,
  proposedEmiPaise: money,
  totalObligationsPaise: z.string().regex(/^(0|[1-9]\d*)$/),
  foirPct: z.number().nonnegative().nullable(),
  band: foirBand.nullable(),
  illustrativeThresholdPct: z.literal(ILLUSTRATIVE_MAX_FOIR_PCT),
  maxProposedEmiPaise: money.nullable(),
  unavailableReason: z.literal("ZERO_INCOME").nullable(),
  note: z.string().min(1),
});

export type FoirInput = z.infer<typeof foirInput>;
export type FoirResult = z.infer<typeof foirResult>;

const NOTE =
  "Thresholds are illustrative (40% comfortable, 55% stretched, 50% cap for max EMI). Lenders vary by policy and income profile. No approval is promised.";

function roundPctHalfUp(numerator: bigint, denominator: bigint): number {
  const hundredths = (numerator * 10000n + denominator / 2n) / denominator;
  return Number(hundredths) / 100;
}

export function calculateFoir(input: unknown): FoirResult {
  const parsed = foirInput.safeParse(input);
  if (!parsed.success) throw Error("INVALID_REQUEST");

  const {
    grossMonthlyIncomePaise,
    existingObligationsPaise,
    proposedEmiPaise,
  } = parsed.data;
  const income = BigInt(grossMonthlyIncomePaise);
  const existing = BigInt(existingObligationsPaise);
  const proposed = BigInt(proposedEmiPaise);
  const total = existing + proposed;

  if (income === 0n) {
    return {
      ruleVersion,
      grossMonthlyIncomePaise,
      existingObligationsPaise,
      proposedEmiPaise,
      totalObligationsPaise: total.toString(),
      foirPct: null,
      band: null,
      illustrativeThresholdPct: ILLUSTRATIVE_MAX_FOIR_PCT,
      maxProposedEmiPaise: null,
      unavailableReason: "ZERO_INCOME",
      note: "FOIR cannot be calculated when gross monthly income is zero. " + NOTE,
    };
  }

  // Exact integer cross-products prevent display rounding from changing the band.
  const scaled = total * 100n;
  const band: z.infer<typeof foirBand> =
    scaled <= COMFORTABLE_MAX_PCT * income
      ? "COMFORTABLE"
      : scaled <= STRETCHED_MAX_PCT * income
        ? "STRETCHED"
        : "HIGH";

  const maxTotal = (income * BigInt(ILLUSTRATIVE_MAX_FOIR_PCT)) / 100n;
  const maxProposed = maxTotal > existing ? maxTotal - existing : 0n;

  return {
    ruleVersion,
    grossMonthlyIncomePaise,
    existingObligationsPaise,
    proposedEmiPaise,
    totalObligationsPaise: total.toString(),
    foirPct: roundPctHalfUp(total, income),
    band,
    illustrativeThresholdPct: ILLUSTRATIVE_MAX_FOIR_PCT,
    maxProposedEmiPaise: maxProposed.toString(),
    unavailableReason: null,
    note: NOTE,
  };
}

export type ReportAccountForFoir = Readonly<{
  id: string;
  type: "CARD" | "HOME_LOAN" | "PERSONAL_LOAN";
  status: "ACTIVE" | "CLOSED" | "SETTLED" | "WRITTEN_OFF";
  ownership: "INDIVIDUAL" | "JOINT" | "GUARANTOR";
  recognised: boolean | null;
  balancePaise: bigint | null;
}>;

export type FoirPrefill = {
  estimatedCardMinimumsPaise: string;
  unestimatedLoanAccountIds: string[];
  excludedUnrecognisedAccountIds: string[];
  assumption: string;
};

/**
 * Reports carry balances rather than billed EMIs. Estimate an illustrative 5%
 * minimum only for active, recognised, individual cards and surface active
 * recognised loans separately so missing EMIs are never invented as zero.
 */
export function prefillObligationsFromReport(
  accounts: readonly ReportAccountForFoir[],
): FoirPrefill {
  const ids = new Set(accounts.map((a) => a.id));
  if (ids.size !== accounts.length) throw Error("INVALID_REPORT");

  let estimatedCardMinimums = 0n;
  const unestimatedLoanAccountIds: string[] = [];
  const excludedUnrecognisedAccountIds: string[] = [];

  for (const a of accounts) {
    if (a.recognised === false) {
      excludedUnrecognisedAccountIds.push(a.id);
      continue;
    }
    if (
      a.status !== "ACTIVE" ||
      a.ownership !== "INDIVIDUAL" ||
      a.recognised !== true
    )
      continue;

    if (a.type === "CARD") {
      if (a.balancePaise !== null && a.balancePaise > 0n) {
        // Round half up: floor((balance * 5 + 50) / 100)
        estimatedCardMinimums +=
          (a.balancePaise * ILLUSTRATIVE_CARD_MIN_PCT + 50n) / 100n;
      }
    } else {
      unestimatedLoanAccountIds.push(a.id);
    }
  }

  return {
    estimatedCardMinimumsPaise: estimatedCardMinimums.toString(),
    unestimatedLoanAccountIds: unestimatedLoanAccountIds.sort(),
    excludedUnrecognisedAccountIds: excludedUnrecognisedAccountIds.sort(),
    assumption:
      "Illustrative estimate uses 5% of eligible active card balances. Loan EMIs are not stored in the credit report and must be entered by the user. Unrecognised accounts are excluded pending verification.",
  };
}
