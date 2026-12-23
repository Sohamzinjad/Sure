import { z } from "zod";
import { ruleVersion } from "./rule-version";
export { ruleVersion };

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);

// RBI Master Direction housing loan LTV ceilings (by loan amount):
// up to ₹30 lakh -> 90%, >₹30 lakh to ₹75 lakh -> 80%, >₹75 lakh -> 75%.
const SLAB_30L_PAISE = 300_000_000n;
const SLAB_75L_PAISE = 750_000_000n;

export const ltvInput = z.union([
  z.strictObject({
    propertyValuePaise: money,
    loanAmountPaise: money,
  }),
  z
    .strictObject({
      propertyValuePaise: money,
      downPaymentPaise: money,
    })
    .refine(
      (v) => BigInt(v.downPaymentPaise) <= BigInt(v.propertyValuePaise),
      "Down payment cannot exceed property value.",
    ),
]);

export const ltvSlab = z.enum(["UP_TO_30L", "30L_TO_75L", "ABOVE_75L"]);
export const ltvBand = z.enum(["WITHIN_LIMIT", "ABOVE_LIMIT", "EXCEEDS_VALUE"]);

export const ltvResult = z.strictObject({
  ruleVersion: z.string().min(1),
  propertyValuePaise: money,
  loanAmountPaise: money,
  downPaymentPaise: money,
  ltvPct: z.number().nonnegative().nullable(),
  slab: ltvSlab.nullable(),
  maxLtvPct: z.union([z.literal(90), z.literal(80), z.literal(75)]).nullable(),
  band: ltvBand.nullable(),
  minDownPaymentPaise: money.nullable(),
  shortfallPaise: money.nullable(),
  exceedsPropertyValue: z.boolean(),
  unavailableReason: z.literal("ZERO_PROPERTY_VALUE").nullable(),
  note: z.string().min(1),
});

export type LtvInput = z.infer<typeof ltvInput>;
export type LtvResult = z.infer<typeof ltvResult>;

const NOTE =
  "Slabs reflect RBI individual housing loan LTV ceilings (90% up to ₹30 lakh, 80% above ₹30 lakh–₹75 lakh, 75% above ₹75 lakh). Stamp duty, registration and documentation charges are excluded from property value. Lenders may apply stricter caps.";

function slabForLoan(loan: bigint): {
  slab: z.infer<typeof ltvSlab>;
  maxLtvPct: 90 | 80 | 75;
} {
  if (loan <= SLAB_30L_PAISE) return { slab: "UP_TO_30L", maxLtvPct: 90 };
  if (loan <= SLAB_75L_PAISE) return { slab: "30L_TO_75L", maxLtvPct: 80 };
  return { slab: "ABOVE_75L", maxLtvPct: 75 };
}

function roundPctHalfUp(numerator: bigint, denominator: bigint): number {
  const hundredths = (numerator * 10000n + denominator / 2n) / denominator;
  return Number(hundredths) / 100;
}

export function calculateLtv(input: unknown): LtvResult {
  const parsed = ltvInput.safeParse(input);
  if (!parsed.success) throw Error("INVALID_REQUEST");

  const property = BigInt(parsed.data.propertyValuePaise);
  const loan =
    "loanAmountPaise" in parsed.data
      ? BigInt(parsed.data.loanAmountPaise)
      : property - BigInt(parsed.data.downPaymentPaise);
  const actualDownPayment = property > loan ? property - loan : 0n;

  if (property === 0n) {
    return {
      ruleVersion,
      propertyValuePaise: parsed.data.propertyValuePaise,
      loanAmountPaise: loan.toString(),
      downPaymentPaise: actualDownPayment.toString(),
      ltvPct: null,
      slab: null,
      maxLtvPct: null,
      band: null,
      minDownPaymentPaise: null,
      shortfallPaise: null,
      exceedsPropertyValue: false,
      unavailableReason: "ZERO_PROPERTY_VALUE",
      note: "LTV cannot be calculated when property value is zero. " + NOTE,
    };
  }

  const { slab, maxLtvPct } = slabForLoan(loan);
  const exceedsPropertyValue = loan > property;

  // Exact integer cross-product before rounding so 80.0000002% stays ABOVE_LIMIT.
  const band: z.infer<typeof ltvBand> = exceedsPropertyValue
    ? "EXCEEDS_VALUE"
    : loan * 100n <= BigInt(maxLtvPct) * property
      ? "WITHIN_LIMIT"
      : "ABOVE_LIMIT";

  // Floor max allowed loan at the slab cap so minDownPayment never understates the requirement.
  const maxLoanAtCap = (property * BigInt(maxLtvPct)) / 100n;
  const minDownPayment = property - maxLoanAtCap;
  const shortfall =
    actualDownPayment < minDownPayment ? minDownPayment - actualDownPayment : 0n;

  return {
    ruleVersion,
    propertyValuePaise: property.toString(),
    loanAmountPaise: loan.toString(),
    downPaymentPaise: actualDownPayment.toString(),
    ltvPct: roundPctHalfUp(loan, property),
    slab,
    maxLtvPct,
    band,
    minDownPaymentPaise: minDownPayment.toString(),
    shortfallPaise: shortfall.toString(),
    exceedsPropertyValue,
    unavailableReason: null,
    note: NOTE,
  };
}
