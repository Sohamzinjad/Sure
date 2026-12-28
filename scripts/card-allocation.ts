import { allocateRepayment } from "../src/lib/allocate-repayment";
const cards = [
  { id: "card-a", limitPaise: "15000000", balancePaise: "12000000", status: "OPEN", aprBps: 4200 },
  { id: "card-b", limitPaise: "20000000", balancePaise: "2000000", status: "OPEN", aprBps: 3600 },
  { id: "card-c", limitPaise: "5000000", balancePaise: "4900000", status: "OPEN", aprBps: 4000 },
  { id: "card-d", limitPaise: "10000000", balancePaise: "0", status: "CLOSED" },
  { id: "card-e", limitPaise: null, balancePaise: "1500000", status: "OPEN" },
];
const result = allocateRepayment({ cards, budgetPaise: "3000000" });
console.log("Priya synthetic portfolio · allocate-v1");
for (const strategy of result.strategies) console.log(`${strategy.strategy}: ${strategy.available ? `${strategy.totalPaymentPaise} paise paid, overall ${strategy.overallUtilisationBps} bps` : strategy.note}`);
console.log(`Excluded: ${result.excluded.map((x) => `${x.id} (${x.reason})`).join(", ")}`);
