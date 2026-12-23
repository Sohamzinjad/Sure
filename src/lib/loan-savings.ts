import { z } from "zod";
import { ruleVersion } from "./rule-version";
export { ruleVersion };

const positiveMoney = z.string().regex(/^[1-9]\d{0,14}$/);
const money = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const signedMoney = z.string().regex(/^-?(0|[1-9]\d*)$/);

export const loanSavingsInput = z.strictObject({
  principalPaise: positiveMoney,
  currentAnnualRatePct: z.number().finite().min(0).max(50),
  remainingMonths: z.int().min(1).max(600),
  newAnnualRatePct: z.number().finite().min(0).max(50),
  feesPaise: money.optional().default("0"),
});

const scenarioMetrics = z.strictObject({
  annualRatePct: z.number().min(0).max(50),
  emiPaise: z.string().regex(/^(0|[1-9]\d*)$/),
  totalPaymentPaise: z.string().regex(/^(0|[1-9]\d*)$/),
  totalInterestPaise: z.string().regex(/^(0|[1-9]\d*)$/),
});

const ladderStep = z.strictObject({
  rateReductionPct: z.number().positive(),
  newAnnualRatePct: z.number().min(0).max(50),
  clampedToZero: z.boolean(),
  newEmiPaise: z.string().regex(/^(0|[1-9]\d*)$/),
  monthlySavingPaise: signedMoney,
  grossSavingPaise: signedMoney,
  netSavingPaise: signedMoney,
  breakEvenMonths: z.int().nonnegative().nullable(),
});

const schedulePoint = z.strictObject({
  month: z.int().nonnegative(),
  currentBalancePaise: z.string().regex(/^(0|[1-9]\d*)$/),
  newBalancePaise: z.string().regex(/^(0|[1-9]\d*)$/),
  currentCumulativeInterestPaise: z.string().regex(/^(0|[1-9]\d*)$/),
  newCumulativeInterestPaise: z.string().regex(/^(0|[1-9]\d*)$/),
});

export const loanSavingsResult = z.strictObject({
  ruleVersion: z.string().min(1),
  principalPaise: positiveMoney,
  remainingMonths: z.int().min(1).max(600),
  feesPaise: money,
  current: scenarioMetrics,
  new: scenarioMetrics,
  monthlySavingPaise: signedMoney,
  grossSavingPaise: signedMoney,
  netSavingPaise: signedMoney,
  breakEvenMonths: z.int().nonnegative().nullable(),
  rateCutLadder: z.array(ladderStep).length(4),
  schedule: z.array(schedulePoint).min(2),
  note: z.string().min(1),
});

export type LoanSavingsInput = z.input<typeof loanSavingsInput>;
export type LoanSavingsResult = z.infer<typeof loanSavingsResult>;

const LADDER_CUTS = [0.25, 0.5, 0.75, 1] as const;

const NOTE =
  "What a lower spread could be worth — illustrative only, with no promise that a bank will agree. Compounding uses IEEE-754 double precision and rounds EMI to the nearest paise (tolerance ±1 paisa per month).";

/**
 * Compute monthly EMI in integer paise.
 * Zero-rate loans divide principal evenly; positive rates use standard reducing-balance compounding.
 */
function computeEmiPaise(
  principalPaise: bigint,
  annualRatePct: number,
  months: number,
): bigint {
  if (annualRatePct === 0) {
    return (principalPaise + BigInt(months) / 2n) / BigInt(months);
  }
  const p = Number(principalPaise);
  const r = annualRatePct / 1200;
  const factor = Math.pow(1 + r, months);
  const emi = (p * r * factor) / (factor - 1);
  return BigInt(Math.round(emi));
}

function buildScenario(
  principal: bigint,
  annualRatePct: number,
  months: number,
) {
  const emi = computeEmiPaise(principal, annualRatePct, months);
  const totalPayment = emi * BigInt(months);
  const totalInterest = totalPayment > principal ? totalPayment - principal : 0n;
  return {
    emi,
    totalPayment,
    totalInterest,
    dto: {
      annualRatePct,
      emiPaise: emi.toString(),
      totalPaymentPaise: totalPayment.toString(),
      totalInterestPaise: totalInterest.toString(),
    },
  };
}

function breakEven(
  monthlySaving: bigint,
  grossSaving: bigint,
  fees: bigint,
): number | null {
  if (monthlySaving <= 0n || grossSaving <= 0n || fees > grossSaving) return null;
  if (fees === 0n) return 0;
  return Number((fees + monthlySaving - 1n) / monthlySaving);
}

function simulateSeries(
  principal: bigint,
  annualRatePct: number,
  months: number,
  emi: bigint,
): Array<{ balance: bigint; cumInterest: bigint }> {
  const r = annualRatePct / 1200;
  const points: Array<{ balance: bigint; cumInterest: bigint }> = [
    { balance: principal, cumInterest: 0n },
  ];
  let balance = principal;
  let cumInterest = 0n;
  for (let m = 1; m <= months; m++) {
    const interest =
      r === 0 ? 0n : BigInt(Math.round(Number(balance) * r));
    cumInterest += interest;
    if (m === months) {
      balance = 0n;
    } else {
      const next = balance + interest - emi;
      balance = next > 0n ? next : 0n;
    }
    if (m % 12 === 0 || m === months) {
      points.push({ balance, cumInterest });
    }
  }
  return points;
}

export function calculateLoanSavings(input: unknown): LoanSavingsResult {
  const parsed = loanSavingsInput.safeParse(input);
  if (!parsed.success) throw Error("INVALID_REQUEST");

  const {
    principalPaise,
    currentAnnualRatePct,
    remainingMonths,
    newAnnualRatePct,
    feesPaise,
  } = parsed.data;
  const principal = BigInt(principalPaise);
  const fees = BigInt(feesPaise);

  const current = buildScenario(principal, currentAnnualRatePct, remainingMonths);
  const next = buildScenario(principal, newAnnualRatePct, remainingMonths);

  const monthlySaving = current.emi - next.emi;
  const grossSaving = current.totalInterest - next.totalInterest;
  const netSaving = grossSaving - fees;

  const rateCutLadder = LADDER_CUTS.map((cut) => {
    const clampedToZero = currentAnnualRatePct < cut;
    const targetRate = clampedToZero
      ? 0
      : Number((currentAnnualRatePct - cut).toFixed(2));
    const step = buildScenario(principal, targetRate, remainingMonths);
    const stepMonthly = current.emi - step.emi;
    const stepGross = current.totalInterest - step.totalInterest;
    const stepNet = stepGross - fees;
    return {
      rateReductionPct: cut,
      newAnnualRatePct: targetRate,
      clampedToZero,
      newEmiPaise: step.emi.toString(),
      monthlySavingPaise: stepMonthly.toString(),
      grossSavingPaise: stepGross.toString(),
      netSavingPaise: stepNet.toString(),
      breakEvenMonths: breakEven(stepMonthly, stepGross, fees),
    };
  });

  const curSeries = simulateSeries(
    principal,
    currentAnnualRatePct,
    remainingMonths,
    current.emi,
  );
  const newSeries = simulateSeries(
    principal,
    newAnnualRatePct,
    remainingMonths,
    next.emi,
  );
  const schedule = curSeries.map((pt, idx) => {
    const isLast = idx === curSeries.length - 1;
    const month = isLast ? remainingMonths : idx * 12;
    return {
      month,
      currentBalancePaise: pt.balance.toString(),
      newBalancePaise: newSeries[idx].balance.toString(),
      currentCumulativeInterestPaise: pt.cumInterest.toString(),
      newCumulativeInterestPaise: newSeries[idx].cumInterest.toString(),
    };
  });

  return {
    ruleVersion,
    principalPaise,
    remainingMonths,
    feesPaise,
    current: current.dto,
    new: next.dto,
    monthlySavingPaise: monthlySaving.toString(),
    grossSavingPaise: grossSaving.toString(),
    netSavingPaise: netSaving.toString(),
    breakEvenMonths: breakEven(monthlySaving, grossSaving, fees),
    rateCutLadder,
    schedule,
    note: NOTE,
  };
}
