import type { z } from "zod";
import type { account, creditAgeMetrics } from "./contracts";
export { ruleVersion } from "./rule-version";

type CreditAccount = Pick<
  z.infer<typeof account>,
  "id" | "ownership" | "recognised" | "status" | "secured"
> & {
  openedOn: Date | null;
  reportedOn: Date;
};

function utcDay(date: Date) {
  if (!Number.isFinite(date.getTime())) throw Error("INVALID_REPORT");
  return Math.floor(date.getTime() / 86_400_000);
}

function completedMonths(opened: Date, asOf: Date, lastDay: number) {
  const months =
    (asOf.getUTCFullYear() - opened.getUTCFullYear()) * 12 +
    asOf.getUTCMonth() -
    opened.getUTCMonth();
  // Always anchor to the opening day, even after a shorter month.
  const anniversary = Math.min(opened.getUTCDate(), lastDay);
  return asOf.getUTCDate() < anniversary ? months - 1 : months;
}

export function calculateCreditAgeAndMix({
  reportDate,
  accounts,
}: {
  reportDate: Date;
  accounts: readonly CreditAccount[];
}): z.infer<typeof creditAgeMetrics> {
  const reportDay = utcDay(reportDate);
  const monthEnd = new Date(reportDate);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  const lastDay = monthEnd.getUTCDate();
  const seen = new Set<string>();
  let secured = 0,
    unsecured = 0,
    unknownSecurity = 0,
    unknownAge = 0;
  let knownAges = 0,
    totalMonths = 0;
  let oldestMonths: number | null = null;
  let newestMonths: number | null = null;

  for (const {
    id,
    openedOn,
    reportedOn,
    recognised,
    ownership,
    status,
    secured: security,
  } of accounts) {
    const reportedDay = utcDay(reportedOn);
    if (
      seen.has(id) ||
      reportedDay > reportDay ||
      (openedOn !== null && utcDay(openedOn) > reportedDay)
    )
      throw Error("INVALID_REPORT");
    seen.add(id);
    if (
      status !== "ACTIVE" ||
      ownership !== "INDIVIDUAL" ||
      recognised !== true
    )
      continue;

    if (security === null) unknownSecurity++;
    else if (security) secured++;
    else unsecured++;

    if (openedOn === null) {
      unknownAge++;
      continue;
    }
    const months = completedMonths(openedOn, reportDate, lastDay);
    oldestMonths = Math.max(oldestMonths ?? months, months);
    newestMonths = Math.min(newestMonths ?? months, months);
    totalMonths += months;
    knownAges++;
  }
  return {
    oldestMonths,
    newestMonths,
    averageMonths: knownAges
      ? Math.round((totalMonths * 100) / knownAges) / 100
      : null,
    unknownAge,
    secured,
    unsecured,
    unknownSecurity,
  };
}
