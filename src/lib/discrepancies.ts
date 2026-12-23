import { z } from "zod";
import { account, type discrepancyMetrics } from "./contracts";
export { ruleVersion } from "./rule-version";

export const staleAfterDays = 60;
const amount = z.bigint().nonnegative().nullable();
const row = z.object({
  ...account.pick({
    id: true,
    type: true,
    ownership: true,
    status: true,
    recognised: true,
    secured: true,
  }).shape,
  lender: z.string().trim().min(1),
  reportedOn: z.date(),
  openedOn: z.date().nullable(),
  balancePaise: amount,
  overduePaise: amount,
  limitPaise: amount,
});
const snapshot = z.object({ reportDate: z.date(), accounts: z.array(row) });
type Row = z.infer<typeof row>;
type Metrics = z.infer<typeof discrepancyMetrics>;
type Finding = Metrics["discrepancies"][number];

function day(date: Date) {
  return Math.floor(date.getTime() / 86_400_000);
}

function duplicateKey(a: Row) {
  if (a.openedOn === null || a.balancePaise === null) return null;
  if (a.type === "CARD" && (a.limitPaise === null || a.limitPaise === 0n))
    return null;
  // Structured keys preserve field boundaries and exact paise.
  return JSON.stringify([
    a.lender.toLowerCase().replace(/\s+/g, " "),
    a.type,
    a.ownership,
    day(a.openedOn),
    a.balancePaise.toString(),
    a.type === "CARD" ? a.limitPaise?.toString() : null,
  ]);
}

function missingFields(a: Row) {
  const fields: Metrics["dataGaps"][number]["fields"] = [];
  for (const key of [
    "recognised",
    "secured",
    "openedOn",
    "balancePaise",
    "overduePaise",
  ] as const) {
    if (a[key] === null) fields.push(key);
  }
  if (a.type === "CARD" && a.status === "ACTIVE" && a.limitPaise === null)
    fields.push("limitPaise");
  return fields;
}

export function detectDiscrepancies(report: {
  reportDate: Date;
  accounts: readonly Row[];
}): Metrics {
  const parsed = snapshot.safeParse(report);
  if (!parsed.success) throw Error("INVALID_REPORT");
  const { reportDate, accounts } = parsed.data;
  const seen = new Set<string>();
  const groups = new Map<string, string[]>();
  const discrepancies: Finding[] = [];
  const dataGaps: Metrics["dataGaps"] = [];
  const unrecognisedAccountIds: string[] = [];
  // Zod produced a new array. Sorting it leaves the caller's snapshot intact.
  accounts.sort((a, b) => a.id.localeCompare(b.id));
  for (const a of accounts) {
    const ageDays = day(reportDate) - day(a.reportedOn);
    if (
      seen.has(a.id) ||
      ageDays < 0 ||
      (a.openedOn !== null && day(a.openedOn) > day(a.reportedOn))
    )
      throw Error("INVALID_REPORT");
    seen.add(a.id);
    const fields = missingFields(a);
    if (fields.length) dataGaps.push({ accountId: a.id, fields });
    const accountIds = [a.id];
    if (a.recognised === false) {
      unrecognisedAccountIds.push(a.id);
      discrepancies.push({
        code: "UNRECOGNISED_ACCOUNT",
        accountIds,
        reason: "You marked this account as unrecognised.",
        action:
          "Check the lender name and account details against your records. If it remains unfamiliar, contact the lender or bureau for verification.",
      });
    }
    if (
      a.status === "CLOSED" &&
      ((a.balancePaise ?? 0n) > 0n || (a.overduePaise ?? 0n) > 0n)
    ) {
      discrepancies.push({
        code: "CLOSED_WITH_AMOUNT",
        accountIds,
        reason:
          "The account is marked closed and shows a positive balance or overdue amount.",
        action:
          "Compare the closure confirmation with the dated statement and ask the lender to clarify any difference.",
      });
    }
    if (a.status === "ACTIVE") {
      if (a.type === "CARD" && a.limitPaise === 0n)
        discrepancies.push({
          code: "ZERO_CARD_LIMIT",
          accountIds,
          reason: "The active card shows a zero credit limit.",
          action:
            "Check the limit and card status on the latest statement before interpreting utilisation.",
        });
      if (ageDays > staleAfterDays)
        discrepancies.push({
          code: "STALE_REPORTING",
          accountIds,
          reason: `The account update predates the report by ${ageDays} days.`,
          action:
            "Compare the reporting date with your latest statement before interpreting the balance.",
        });
    }
    const key = duplicateKey(a);
    if (key !== null) {
      const group = groups.get(key);
      if (group) group.push(a.id);
      else groups.set(key, [a.id]);
    }
  }
  for (const accountIds of groups.values()) {
    if (accountIds.length < 2) continue;
    discrepancies.push({
      code: "POSSIBLE_DUPLICATE",
      accountIds,
      reason:
        "These entries share a lender, account type, ownership, opening date and balance.",
      action:
        "Compare the entries against separate account statements. Ask the lender to verify them if only one account matches.",
    });
  }
  return { unrecognisedAccountIds, discrepancies, dataGaps };
}
