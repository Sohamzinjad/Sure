import type { z } from "zod";
import type { account, paymentMetrics } from "./contracts";
export { ruleVersion } from "./rule-version";

type PaymentAccount = Pick<
  z.infer<typeof account>,
  "id" | "ownership" | "recognised" | "status"
> & {
  reportedOn: Date;
  overduePaise: bigint | null;
  payments: readonly { period: Date; dpd: number | null }[];
};
type PaymentMetrics = z.infer<typeof paymentMetrics>;

function percentage(part: number, total: number) {
  if (total === 0) return null;
  return Math.round((part * 10000) / total) / 100;
}

function utcDay(date: Date) {
  if (!Number.isFinite(date.getTime())) throw Error("INVALID_REPORT");
  return date.toISOString().slice(0, 10);
}

export function calculatePaymentHistory(report: {
  reportDate: Date;
  accounts: readonly PaymentAccount[];
}): PaymentMetrics {
  const asOf = utcDay(report.reportDate);
  const ids = new Set<string>();
  const overdueAccountIds: string[] = [];
  const unknownOverdueAccountIds: string[] = [];
  const delays: PaymentMetrics["delays"] = [];
  let onTimePeriods = 0;
  let unknownPeriods = 0;

  for (const account of report.accounts) {
    const { id, overduePaise } = account;
    const reported = utcDay(account.reportedOn);
    if (
      ids.has(id) ||
      reported > asOf ||
      (overduePaise !== null && overduePaise < 0n)
    )
      throw Error("INVALID_REPORT");
    ids.add(id);
    const eligible =
      account.recognised === true && account.ownership === "INDIVIDUAL";
    // The reported overdue amount is independent of historical DPD.
    if (eligible) {
      if (overduePaise === null) unknownOverdueAccountIds.push(id);
      else if (overduePaise > 0n) overdueAccountIds.push(id);
    }

    const months = new Set<string>();
    for (const payment of account.payments) {
      const period = utcDay(payment.period);
      const { dpd } = payment;
      if (
        !period.endsWith("-01") ||
        period > reported ||
        months.has(period) ||
        (dpd !== null && (!Number.isSafeInteger(dpd) || dpd < 0))
      )
        throw Error("INVALID_REPORT");
      months.add(period);
      if (!eligible) continue;
      if (dpd === null) unknownPeriods++;
      else if (dpd === 0) onTimePeriods++;
      else delays.push({ accountId: id, period, dpd });
    }
  }
  const latePeriods = delays.length;
  const observedPeriods = onTimePeriods + latePeriods;
  delays.sort(
    (a, b) =>
      a.period.localeCompare(b.period) ||
      a.accountId.localeCompare(b.accountId),
  );
  return {
    observedPeriods,
    unknownPeriods,
    onTimePeriods,
    latePeriods,
    onTimePct: percentage(onTimePeriods, observedPeriods),
    coveragePct: percentage(observedPeriods, observedPeriods + unknownPeriods),
    delays,
    overdueAccountIds: overdueAccountIds.sort(),
    unknownOverdueAccountIds: unknownOverdueAccountIds.sort(),
  };
}
