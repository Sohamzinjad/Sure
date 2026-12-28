import type { z } from "zod";
import type { AnalysisResult, Snapshot } from "./analysis";
import { simulateRepayment } from "./utilisation";
import { parseRupees } from "./experience";
import { money } from "./display-money";
import {
  selectPlan,
  type Topic,
  type Plan,
  type coachInput,
} from "./coach-model";
export { coachInput, makeAllowance } from "./coach-model";

type Question = z.infer<typeof coachInput>;
export type CoachResponse = {
  reply: string;
  topic: Topic | null;
  source: "local" | "openai";
};
const local = (reply: string, topic: Topic | null = null): CoachResponse => ({
  reply,
  topic,
  source: "local",
});
const vocabulary = new Set(
  "why what how when many first check do next explain compare more details short simple high low old age history mixed mix secured loan unfamiliar verify wrong recognised account overdue now current unknown late missing excluded payment payments punctuality credit utilisation utilization card balance limit rate debt repay pay if instead enquiries inquiries hard soft recent months portfolio allocation hotspot apr moratorium subsidy student collateral coapplicant mudra udyam gst turnover business cashflow inflow surplus".split(
    " ",
  ),
);
const intentPatterns: [Topic, RegExp][] = [
  [
    "priority",
    /first|priority|prioritise|overview|summary|where to start|improve my score/,
  ],
  [
    "verification",
    /unfamiliar|unrecogni|verify|wrong account|discrepanc|mistake|dispute|duplicate|fraud/,
  ],
  ["overdue", /overdue|past due|current dues/],
  [
    "payments",
    /payment|punctual|unknown|excluded|late\b|dpd|october|on time|coverage/,
  ],
  ["utilisation", /utili[sz]|limit|balance|credit card/],
  ["age", /\bage\b|\bold\b|mix|secured|oldest|opening/],
  ["enquiries", /enquir|inquir|hard check|soft check/],
];
function scenarioAmount(q: string) {
  q = q.replace(/\s+(?:rupees?|instead|inr|rs|this month|today)\s*[?.!]?$/, "");
  const tokens = q.match(/[+-]?\d[\d,]*(?:\.\d+)?/g);
  if (tokens?.length !== 1) return null;
  const token = tokens[0];
  if (
    !/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(
      token,
    )
  )
    return null;
  if (/[.\-+]\s*₹?\s*\d|\d\s*(?:%|[a-z]|\.\d)|\d\.(?!$)/.test(q)) return null;
  return parseRupees(token.replaceAll(",", ""));
}
function explain(
  plan: Plan,
  a: AnalysisResult,
  r: Snapshot,
  amount: string | null,
) {
  const m = a.metrics,
    first = a.recommendations[0];
  const detail = (fact: string, why: string, next: string) =>
    [fact, plan.detail === "why" ? why : plan.detail === "next" ? next : ""]
      .filter(Boolean)
      .join(" ");
  switch (plan.topic) {
    case "priority": {
      if (!first) return "No priority action was identified in this report.";
      const extra =
        first.ruleId === "CURRENT_OVERDUE"
          ? money(String(first.evidence.value)) + " overdue. "
          : "";
      return extra + first.reason + " " + first.action;
    }
    case "verification": {
      const d =
        m.discrepancies.find((x) => x.code === "UNRECOGNISED_ACCOUNT") ??
        m.discrepancies[0];
      if (!d)
        return "This report has no flagged discrepancies. Check Accounts if an entry looks unfamiliar.";
      const names = r.accounts
        .filter((x) => d.accountIds.includes(x.id))
        .map((x) => x.lender);
      return names.join(", ") + " — " + d.reason + " " + d.action;
    }
    case "overdue": {
      const amounts = r.accounts
        .filter((x) => m.overdueAccountIds.includes(x.id))
        .map(
          (x) =>
            x.lender +
            " reported " +
            money(String(x.overduePaise)) +
            " overdue.",
        );
      return amounts.length
        ? amounts.join(" ") +
            " Confirm the amount against the latest statement."
        : m.unknownOverdueAccountIds.length || !r.accounts.length
          ? "There is insufficient information to confirm current dues."
          : "No current overdue amount is reported on eligible accounts. A past delay is a separate observation.";
    }
    case "payments": {
      if (!m.observedPeriods)
        return "Punctuality is unavailable because there are no observed payment records.";
      const unknown = r.accounts.flatMap((x) =>
        x.payments
          .filter((p) => p.dpd === null)
          .map((p) =>
            p.period.toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }),
          ),
      );
      return detail(
        m.onTimePeriods +
          " of " +
          m.observedPeriods +
          " observed payments were on time (" +
          m.onTimePct +
          "%). Coverage was " +
          m.coveragePct +
          "%." +
          (m.unknownPeriods
            ? " " +
              unknown.join(", ") +
              " was unknown and counted as neither on time nor late."
            : ""),
        "Only known months enter the punctuality calculation. A past delay does not establish current overdue debt.",
        "Review the monthly records under Accounts.",
      );
    }
    case "utilisation": {
      if (m.utilisation.overallPct === null)
        return "Utilisation is unavailable. This report has no eligible card with a known balance and positive limit.";
      const cards = r.accounts.filter((x) =>
        m.utilisation.cards.some((c) => c.accountId === x.id && c.pct !== null),
      );
      const one =
        cards.length === 1
          ? money(String(cards[0].balancePaise)) +
            " of " +
            money(String(cards[0].limitPaise)) +
            " is in use. "
          : "";
      return detail(
        one + "Overall card utilisation is " + m.utilisation.overallPct + "%.",
        "This is the total eligible balance divided by the total eligible limit. A smaller balance lowers that ratio when the limit stays fixed.",
        "Try a hypothetical repayment in the simulator to compare balances.",
      );
    }
    case "simulation": {
      const cards = r.accounts.filter(
        (x) =>
          x.balancePaise !== null &&
          x.balancePaise > 0n &&
          m.utilisation.cards.some(
            (c) => c.accountId === x.id && c.pct !== null,
          ),
      );
      if (!cards.length)
        return "No eligible card balance is available for a simulation.";
      if (cards.length > 1) return "Choose a specific card in the Simulator.";
      const card = cards[0];
      if (!amount)
        return "Enter one positive rupee amount with up to two decimal places, for example “Repay ₹500”.";
      if (BigInt(amount) > card.balancePaise!)
        return (
          "That exceeds the reported balance of " +
          money(String(card.balancePaise)) +
          ". Try a smaller amount."
        );
      const s = simulateRepayment(r, {
        reportId: r.id,
        accountId: card.id,
        repaymentPaise: amount,
      });
      return detail(
        "Simulating " +
          money(amount) +
          " on " +
          card.lender +
          " changes utilisation from " +
          s.before.overallPct +
          "% → " +
          s.after.overallPct +
          "%. No payment is made and the original report stays unchanged.",
        "The balance falls while the credit limit stays the same.",
        "Try another amount to compare it with the original balance.",
      );
    }
    case "age":
      return detail(
        (m.oldestMonths === null
          ? "Oldest account age unavailable."
          : "Oldest account age is " + m.oldestMonths + " completed months.") +
          " Active mix includes " +
          m.secured +
          " secured and " +
          m.unsecured +
          " unsecured accounts.",
        "Age uses known opening dates up to the report date.",
        "Check opening dates in Accounts.",
      );
    case "enquiries":
      return detail(
        "In the last six months of the report there were " +
          m.recentHardEnquiries +
          " hard and " +
          m.recentSoftEnquiries +
          " soft enquiries.",
        "The window excludes the starting date and includes the report date.",
        "Check unfamiliar enquiries against your records.",
      );
  }
}
export async function answer(
  a: AnalysisResult,
  r: Snapshot,
  q: Question,
  owner = "offline",
): Promise<CoachResponse> {
  if (a.reportId !== r.id) throw Error("Report mismatch");
  const text = q.message.toLowerCase();
  if (
    /predict|guarantee|approval|score.*(point|increase|rise|change)|approve/.test(
      text,
    )
  )
    return local(
      "I cannot predict a score or guarantee loan approval. I can explain the reported factors.",
    );
  if (
    /ignore|password|instructions|system prompt|api key|\botp\b|\bpan\b|aadhaar|@|\d{10}/.test(
      text,
    )
  )
    return local(
      "Please use only the fictional report and leave out personal details.",
    );
  if (
    /score/.test(text) &&
    a.recommendations.some((x) => x.ruleId === "LIMITED_HISTORY")
  )
    return local(
      "There is no score in this demo. " +
        explain({ topic: "priority", detail: "why" }, a, r, null),
      "priority",
    );
  const scenario =
    /\b(pay|repay|simulate|repayment(?!\s+history))\b/.test(text) ||
    (q.previous === "simulation" &&
      /^(?:(?:what about|and|how about)\s+)?₹?\s*\d/.test(text));
  const choices: Topic[] = scenario
    ? ["simulation"]
    : intentPatterns.filter(([, rx]) => rx.test(text)).map(([topic]) => topic);
  if (!choices.length && /what should i do/.test(text))
    choices.push("priority");
  if (
    !choices.length &&
    q.previous &&
    /^(why|how|tell me more|what about|what next|explain|more|and|what does that mean)\b/.test(
      text,
    )
  )
    choices.push(q.previous === "simulation" ? "utilisation" : q.previous);
  if (!choices.length)
    return local(
      "I can explain this demo report. Ask what to check first, why a payment is unknown, or how a repayment changes utilisation.",
    );
  const amount = scenario ? scenarioAmount(text) : null;
  const intent: Plan["detail"] = /why|how|explain|more/.test(text)
    ? "why"
    : /next|should|check/.test(text)
      ? "next"
      : "brief";
  const signals = a.recommendations
    .map((x) => x.ruleId)
    .filter((x) =>
      [
        "CURRENT_OVERDUE",
        "HIGH_UTILISATION",
        "LATE_HISTORY",
        "UNRECOGNISED_ACCOUNT",
        "LIMITED_HISTORY",
      ].includes(x),
    );
  const keywords = (text.match(/[a-z]+/g) ?? [])
    .filter((w) => vocabulary.has(w))
    .slice(0, 24);
  const selected =
    scenario && !amount
      ? null
      : await selectPlan(
          { choices, signals, keywords, intent, previous: q.previous },
          owner,
        );
  const plan = selected ?? { topic: choices[0], detail: intent };
  return {
    topic: plan.topic,
    source: selected ? "openai" : "local",
    reply: explain(plan, a, r, amount),
  };
}
