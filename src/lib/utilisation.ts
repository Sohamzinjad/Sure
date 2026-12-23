import type { z } from "zod";
import { type account, simulate, type simulation } from "./contracts";

import { ruleVersion } from "./rule-version";
export { ruleVersion };

export type AccountInput = Readonly<
  Pick<
    z.infer<typeof account>,
    "id" | "type" | "status" | "ownership" | "recognised"
  > & {
    balancePaise: bigint | null;
    limitPaise: bigint | null;
  }
>;
type ReportInput = {
  id: string;
  reportDate: Date;
  accounts: readonly AccountInput[];
};

function eligibleAmounts(card: AccountInput) {
  if (card.status !== "ACTIVE") return "INACTIVE";
  if (card.ownership !== "INDIVIDUAL") return "NON_INDIVIDUAL";
  if (card.recognised === null) return "UNKNOWN_RECOGNITION";
  if (!card.recognised) return "UNRECOGNISED";
  if (card.limitPaise === null) return "UNKNOWN_LIMIT";
  if (card.limitPaise === 0n) return "ZERO_LIMIT";
  if (card.balancePaise === null) return "UNKNOWN_BALANCE";
  return { balance: card.balancePaise, limit: card.limitPaise };
}

function measure(balance: bigint, limit: bigint) {
  if (limit === 0n) return { pct: null, band: null };
  const scaled = balance * 100n;
  // Cross-multiply so display rounding cannot trigger a recommendation.
  const band =
    scaled < 30n * limit
      ? "LOW"
      : scaled < 50n * limit
        ? "MODERATE"
        : scaled < 75n * limit
          ? "HIGH"
          : "VERY_HIGH";

  // BigInt division truncates. Adding half the denominator rounds half up.
  const hundredths = (scaled * 100n + limit / 2n) / limit;
  return { pct: Number(hundredths) / 100, band };
}

export function calculateUtilisation(accounts: readonly AccountInput[]) {
  const ids = new Set(accounts.map((account) => account.id));
  if (ids.size !== accounts.length) throw Error("INVALID_REPORT");
  let balance = 0n;
  let limit = 0n;
  const cards = accounts
    .filter((a) => a.type === "CARD")
    .map((card) => {
      const accountId = card.id;
      if ((card.balancePaise ?? 0n) < 0n || (card.limitPaise ?? 0n) < 0n)
        throw Error("INVALID_REPORT");

      const amounts = eligibleAmounts(card);
      if (typeof amounts === "string")
        return { accountId, pct: null, band: null, excludedReason: amounts };

      balance += amounts.balance;
      limit += amounts.limit;
      return {
        accountId,
        ...measure(amounts.balance, amounts.limit),
        excludedReason: null,
      };
    });
  const overall = measure(balance, limit);
  return { overallPct: overall.pct, overallBand: overall.band, cards };
}

// The existing v1 response exposes percentages only.
export function toUtilisationMetrics(
  result: ReturnType<typeof calculateUtilisation>,
) {
  return {
    overallPct: result.overallPct,
    cards: result.cards.map(({ accountId, pct }) => ({ accountId, pct })),
  };
}

// The caller must load the report through an owner-scoped query.
export function simulateRepayment(
  report: ReportInput,
  input: unknown,
): z.infer<typeof simulation> {
  const parsed = simulate.safeParse(input);
  if (!parsed.success) throw Error("INVALID_REQUEST");
  const { reportId, accountId, repaymentPaise } = parsed.data;
  const target = report.accounts.find((a) => a.id === accountId);
  if (reportId !== report.id || !target) throw Error("NOT_FOUND");

  const before = calculateUtilisation(report.accounts);
  const payment = BigInt(repaymentPaise);
  const card = before.cards.find((c) => c.accountId === accountId);
  if (
    !card ||
    card.excludedReason !== null ||
    target.balancePaise === null ||
    payment > target.balancePaise
  )
    throw Error("INVALID_REPAYMENT");

  const newBalance = target.balancePaise - payment;
  const hypothetical = report.accounts.map((a) =>
    a.id === accountId ? { ...a, balancePaise: newBalance } : a,
  );
  return {
    reportId,
    accountId,
    reportDate: report.reportDate.toISOString().slice(0, 10),
    ruleVersion,
    simulated: true,
    before: toUtilisationMetrics(before),
    after: toUtilisationMetrics(calculateUtilisation(hypothetical)),
  };
}
