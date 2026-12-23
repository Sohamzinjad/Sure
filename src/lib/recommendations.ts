import type { AnalysisResult, Snapshot } from "./analysis";
import type { calculateUtilisation } from "./utilisation";

// List order controls rank. Severity communicates urgency to the reader.
const rules = [
  ["CURRENT_OVERDUE", "HIGH"],
  ["UNRECOGNISED_ACCOUNT", "HIGH"],
  ["HIGH_UTILISATION", "MEDIUM"],
  ["LATE_HISTORY", "MEDIUM"],
  ["ENQUIRY_REVIEW", "LOW"],
  ["POSSIBLE_DUPLICATE", "LOW"],
  ["CLOSED_WITH_AMOUNT", "LOW"],
  ["ZERO_CARD_LIMIT", "LOW"],
  ["STALE_REPORTING", "LOW"],
  ["LIMITED_HISTORY", "LOW"],
] as const;
type RuleId = (typeof rules)[number][0];
type Recommendation = AnalysisResult["recommendations"][number];
type Suggestion = Pick<Recommendation, "reason" | "action" | "evidence">;

export function rankRecommendations(
  accounts: Snapshot["accounts"],
  metrics: AnalysisResult["metrics"],
  cards: ReturnType<typeof calculateUtilisation>["cards"],
): Recommendation[] {
  const groups = new Map<RuleId, Suggestion[]>();
  function add(rule: RuleId, suggestion: Suggestion) {
    const group = groups.get(rule);
    if (group) group.push(suggestion);
    else groups.set(rule, [suggestion]);
  }

  const verification = new Set<string>();
  for (const issue of metrics.discrepancies) {
    const { code, accountIds, reason, action } = issue;
    for (const id of accountIds) verification.add(id);
    add(code, {
      reason,
      action,
      evidence: { accountIds, metric: "discrepancies.code", value: code },
    });
  }

  const overdue = new Set(metrics.overdueAccountIds);
  for (const a of accounts) {
    if (!overdue.has(a.id) || a.status !== "ACTIVE" || a.overduePaise === null)
      continue;
    add("CURRENT_OVERDUE", {
      evidence: {
        accountIds: [a.id],
        metric: "overduePaise",
        value: a.overduePaise.toString(),
      },
      reason: `${a.lender} reported an overdue amount on this account.`,
      action:
        "Check the latest statement and contact the lender to confirm the amount and discuss available options.",
    });
  }

  const byId = new Map(accounts.map((a) => [a.id, a]));
  for (const { accountId, pct, band } of cards) {
    // The exact ratio determines the band. Display percentages may round up.
    if (
      (band !== "HIGH" && band !== "VERY_HIGH") ||
      pct === null ||
      verification.has(accountId) ||
      overdue.has(accountId)
    )
      continue;
    const a = byId.get(accountId);
    if (!a) throw Error("INVALID_REPORT");
    add("HIGH_UTILISATION", {
      evidence: {
        accountIds: [accountId],
        metric: "utilisation.cards.pct",
        value: pct,
      },
      reason: `The reported balance uses ${pct}% of the ${a.lender} card limit.`,
      action:
        "Check current dues first. If affordable, simulate a smaller balance to see how utilisation changes.",
    });
  }

  if (metrics.latePeriods > 0) {
    const accountIds = [
      ...new Set(metrics.delays.map((d) => d.accountId)),
    ].sort();
    add("LATE_HISTORY", {
      evidence: {
        accountIds,
        metric: "latePeriods",
        value: metrics.latePeriods,
      },
      reason: `Of ${metrics.observedPeriods} monthly records with known payment status, ${metrics.latePeriods} showed a delay.`,
      action:
        "Review the reported dates against your records and set reminders for upcoming due dates.",
    });
  }
  if (metrics.reviewEnquiries) {
    add("ENQUIRY_REVIEW", {
      evidence: {
        accountIds: [],
        metric: "recentHardEnquiries",
        value: metrics.recentHardEnquiries,
      },
      reason: `The report lists ${metrics.recentHardEnquiries} hard enquiries in six months.`,
      action:
        "Match the enquiries to your applications and check any unfamiliar entries with the lender.",
    });
  }
  if (accounts.length === 0) {
    add("LIMITED_HISTORY", {
      evidence: { accountIds: [], metric: "accounts.length", value: 0 },
      reason:
        "This report lists no credit accounts, so account age and payment history are unavailable.",
      action:
        "If you expected to see an account, compare the report date with your lender records.",
    });
  }

  const ranked: Recommendation[] = [];
  for (const [ruleId, severity] of rules) {
    const group = groups.get(ruleId) ?? [];
    group.sort((a, b) =>
      (a.evidence.accountIds[0] ?? "").localeCompare(
        b.evidence.accountIds[0] ?? "",
      ),
    );
    for (const suggestion of group)
      ranked.push({ ...suggestion, rank: ranked.length + 1, ruleId, severity });
  }
  return ranked;
}
