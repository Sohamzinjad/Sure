import { z } from "zod";
import { ratioBps } from "./kernel";
import {
  bandFromRatio,
  portfolioBand,
  portfolioCardInput,
} from "./card-portfolio";

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
export const allocationInput = z.strictObject({
  cards: z.array(portfolioCardInput),
  budgetPaise: money,
  ceilingBps: z.int().min(1).max(10000).default(7000),
  targetBps: z.int().min(1).max(9999).default(3000),
});
const cardOutput = z.strictObject({
  id: z.string(),
  paymentPaise: money,
  balanceAfterPaise: money,
  utilisationBps: z.int().nonnegative(),
  band: portfolioBand,
});
const strategyOutput = z.strictObject({
  strategy: z.enum(["HOT_SPOTS_FIRST", "COST_FIRST"]),
  available: z.boolean(),
  payments: z.array(cardOutput),
  totalPaymentPaise: money,
  overallUtilisationBps: z.int().nonnegative().nullable(),
  reachesUnder30: z.boolean(),
  minimumBudgetToReachUnder30Paise: money,
  approxMonthlyInterestSavedPaise: money.nullable(),
  note: z.string(),
});
export const allocationResult = z.strictObject({
  ruleVersion: z.literal("allocate-v1"),
  strategies: z.array(strategyOutput).length(2),
  excluded: z.array(z.strictObject({ id: z.string(), reason: z.string() })),
  timingTip: z.string(),
});
export type AllocationInput = z.infer<typeof allocationInput>;
export type AllocationResult = z.infer<typeof allocationResult>;
type Eligible = { id: string; limit: bigint; balance: bigint; apr: number | null };

function strictTargetMaxBalance(limit: bigint, targetBps: number): bigint {
  // Largest integer balance such that balance * 10000 < limit * targetBps.
  const product = limit * BigInt(targetBps);
  return product === 0n ? 0n : (product - 1n) / 10000n;
}

function minimumBudgetFor(cards: Eligible[], targetBps: number): bigint {
  const totalLimit = cards.reduce((n, c) => n + c.limit, 0n);
  if (totalLimit === 0n) return 0n;
  const originalTotal = cards.reduce((n, c) => n + c.balance, 0n);
  const maxStrict = strictTargetMaxBalance(totalLimit, targetBps);
  return originalTotal > maxStrict ? originalTotal - maxStrict : 0n;
}

function allocate(
  input: AllocationInput,
  strategy: "HOT_SPOTS_FIRST" | "COST_FIRST",
  cards: Eligible[],
) {
  const remaining = new Map(cards.map((c) => [c.id, c.balance]));
  const payments = new Map(cards.map((c) => [c.id, 0n]));
  let budget = BigInt(input.budgetPaise);
  const pay = (c: Eligible, requested: bigint) => {
    const available = remaining.get(c.id)!;
    const amount = [requested, available, budget].reduce((a, b) =>
      a < b ? a : b,
    );
    if (amount > 0n) {
      remaining.set(c.id, available - amount);
      payments.set(c.id, payments.get(c.id)! + amount);
      budget -= amount;
    }
  };
  const compareRatioDesc = (a: Eligible, b: Eligible) => {
    const exact =
      remaining.get(b.id)! * a.limit - remaining.get(a.id)! * b.limit;
    if (exact !== 0n) return exact > 0n ? 1 : -1;
    const balance = remaining.get(b.id)! - remaining.get(a.id)!;
    return balance === 0n ? a.id.localeCompare(b.id) : balance > 0n ? 1 : -1;
  };
  const byBalanceDesc = () =>
    [...cards].sort((a, b) => {
      const diff = remaining.get(b.id)! - remaining.get(a.id)!;
      return diff === 0n ? a.id.localeCompare(b.id) : diff > 0n ? 1 : -1;
    });

  if (cards.length > 0 && budget > 0n) {
    if (strategy === "COST_FIRST") {
      const ordered = [...cards].sort(
        (a, b) => (b.apr ?? -1) - (a.apr ?? -1) || compareRatioDesc(a, b),
      );
      for (const c of ordered) pay(c, remaining.get(c.id)!);
    } else {
      // Pass 1: bring every card above ceilingBps down to ceilingBps.
      for (const c of [...cards].sort(compareRatioDesc)) {
        const ceilingBalance = (c.limit * BigInt(input.ceilingBps)) / 10000n;
        if (remaining.get(c.id)! > ceilingBalance) {
          pay(c, remaining.get(c.id)! - ceilingBalance);
        }
      }
      // Pass 2: continue from highest ratio down toward strictly under targetBps per card.
      for (const c of [...cards].sort(compareRatioDesc)) {
        const targetBalance = strictTargetMaxBalance(c.limit, input.targetBps);
        if (remaining.get(c.id)! > targetBalance) {
          pay(c, remaining.get(c.id)! - targetBalance);
        }
      }
      // Pass 3: spend any remainder on largest remaining balances.
      for (const c of byBalanceDesc()) pay(c, remaining.get(c.id)!);
    }
  }

  const totalLimit = cards.reduce((n, c) => n + c.limit, 0n);
  const totalAfter = cards.reduce((n, c) => n + remaining.get(c.id)!, 0n);
  const minimum = minimumBudgetFor(cards, input.targetBps);
  const outputs = cards
    .map((c) => {
      const after = remaining.get(c.id)!;
      return {
        id: c.id,
        paymentPaise: payments.get(c.id)!.toString(),
        balanceAfterPaise: after.toString(),
        utilisationBps: ratioBps(after, c.limit)!,
        band: bandFromRatio(after, c.limit),
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  const spent = cards.reduce((n, c) => n + payments.get(c.id)!, 0n);
  const allApr = cards.length > 0 && cards.every((c) => c.apr !== null);
  const interest = allApr
    ? cards.reduce(
        (n, c) => n + (payments.get(c.id)! * BigInt(c.apr!)) / 120000n,
        0n,
      )
    : null;
  const reaches =
    totalLimit > 0n && totalAfter * 10000n < totalLimit * BigInt(input.targetBps);
  const targetPctLabel = input.targetBps / 100;
  const nextNote =
    cards.length === 0
      ? "No eligible open cards with known limits and balances."
      : reaches
        ? `Reaches strictly below ${targetPctLabel}% overall utilisation. Illustrative only; issuer reporting varies.`
        : `Does not reach strictly below ${targetPctLabel}% overall yet. Minimum total budget needed: ${minimum} paise.`;

  return {
    strategy,
    available: true,
    payments: outputs,
    totalPaymentPaise: spent.toString(),
    overallUtilisationBps: totalLimit === 0n ? null : ratioBps(totalAfter, totalLimit),
    reachesUnder30: reaches,
    minimumBudgetToReachUnder30Paise: minimum.toString(),
    approxMonthlyInterestSavedPaise: interest?.toString() ?? null,
    note: nextNote,
  };
}

export function allocateRepayment(unknownInput: unknown): AllocationResult {
  const input = allocationInput.parse(unknownInput);
  if (new Set(input.cards.map((c) => c.id)).size !== input.cards.length) {
    throw Error("DUPLICATE_ID");
  }
  const eligible: Eligible[] = [];
  const excluded: Array<{ id: string; reason: string }> = [];
  for (const c of [...input.cards].sort((a, b) => a.id.localeCompare(b.id))) {
    if (c.recognised === null) {
      excluded.push({
        id: c.id,
        reason: "Recognition status unknown: verify account ownership first.",
      });
    } else if (!c.recognised) {
      excluded.push({
        id: c.id,
        reason: "Unrecognised account: verify with the lender first.",
      });
    } else if (c.status !== "OPEN") {
      excluded.push({ id: c.id, reason: "Closed account." });
    } else if (c.limitPaise === null) {
      excluded.push({ id: c.id, reason: "Credit limit unavailable." });
    } else if (BigInt(c.limitPaise) === 0n) {
      excluded.push({ id: c.id, reason: "Limit is zero." });
    } else if (c.balancePaise === null) {
      excluded.push({ id: c.id, reason: "Balance unavailable." });
    } else {
      eligible.push({
        id: c.id,
        limit: BigInt(c.limitPaise),
        balance: BigInt(c.balancePaise),
        apr: c.aprBps ?? null,
      });
    }
  }

  const hotSpots = allocate(input, "HOT_SPOTS_FIRST", eligible);
  const costAvailable =
    eligible.length > 0 && eligible.every((c) => c.apr !== null);
  const costFirst = costAvailable
    ? allocate(input, "COST_FIRST", eligible)
    : {
        strategy: "COST_FIRST" as const,
        available: false,
        payments: [],
        totalPaymentPaise: "0",
        overallUtilisationBps: null,
        reachesUnder30: false,
        minimumBudgetToReachUnder30Paise: minimumBudgetFor(
          eligible,
          input.targetBps,
        ).toString(),
        approxMonthlyInterestSavedPaise: null,
        note:
          eligible.length === 0
            ? "COST_FIRST is unavailable because there are no eligible cards."
            : "COST_FIRST is unavailable until APR is supplied for every eligible card.",
      };

  return allocationResult.parse({
    ruleVersion: "allocate-v1",
    strategies: [hotSpots, costFirst],
    excluded,
    timingTip:
      "Check with your issuer: card balances are commonly reported as of a statement date, so a payment before that date may affect the reported balance.",
  });
}
