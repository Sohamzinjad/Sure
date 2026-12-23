import { fixtures } from "../src/lib/fixtures";
import {
  calculateUtilisation,
  simulateRepayment,
} from "../src/lib/utilisation";

const rahul = fixtures["rahul-v1"];
const card = {
  ...rahul.accounts.create[0],
  id: "00000000-0000-4000-8000-000000000002",
};
const report = {
  id: "00000000-0000-4000-8000-000000000001",
  reportDate: rahul.reportDate,
  accounts: [card],
};
const request = {
  reportId: report.id,
  accountId: card.id,
  repaymentPaise: "3000000",
};
const result = simulateRepayment(report, request);
console.log("Rahul • synthetic report", result.reportDate, result.ruleVersion);
console.table([
  {
    step: "Reported",
    balancePaise: card.balancePaise,
    limitPaise: card.limitPaise,
    pct: result.before.overallPct,
  },
  {
    step: "Simulated",
    balancePaise: card.balancePaise - BigInt(request.repaymentPaise),
    limitPaise: card.limitPaise,
    pct: result.after.overallPct,
  },
  {
    step: "Original rechecked",
    balancePaise: card.balancePaise,
    limitPaise: card.limitPaise,
    pct: calculateUtilisation(report.accounts).overallPct,
  },
]);
console.table(
  (
    [
      ["No accounts", calculateUtilisation([])],
      ["Full repayment", calculateUtilisation([{ ...card, balancePaise: 0n }])],
      ["Zero limit", calculateUtilisation([{ ...card, limitPaise: 0n }])],
      [
        "Missing balance",
        calculateUtilisation([{ ...card, balancePaise: null }]),
      ],
      [
        "Over limit",
        calculateUtilisation([{ ...card, balancePaise: 12_000_000n }]),
      ],
      [
        "Just under 50%",
        calculateUtilisation([{ ...card, balancePaise: 4_999_999n }]),
      ],
      [
        "Two cards",
        calculateUtilisation([
          card,
          {
            ...card,
            id: "second",
            balancePaise: 1_000_000n,
            limitPaise: 5_000_000n,
          },
        ]),
      ],
    ] as const
  ).map(([scenario, result]) => ({
    scenario,
    pct: result.overallPct,
    band: result.overallBand,
    exclusion: result.cards[0]?.excludedReason ?? "—",
  })),
);
