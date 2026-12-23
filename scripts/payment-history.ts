import { fixtures } from "../src/lib/fixtures";
import { paymentMetrics } from "../src/lib/contracts";
import {
  calculatePaymentHistory,
  ruleVersion,
} from "../src/lib/payment-history";

const { reportDate, accounts } = fixtures["rahul-v1"];
const source = accounts.create[0];
const card = {
  ...source,
  id: "00000000-0000-4000-8000-000000000001",
  payments: source.payments.create,
};

console.log(
  "Rahul • synthetic report",
  reportDate.toISOString().slice(0, 10),
  ruleVersion,
);
console.table(
  card.payments.map(({ period, dpd }, i) => {
    const result = paymentMetrics.parse(
      calculatePaymentHistory({
        reportDate,
        accounts: [{ ...card, payments: card.payments.slice(0, i + 1) }],
      }),
    );
    return {
      month: period.toISOString().slice(0, 7),
      dpd: dpd ?? "Unknown",
      observed: result.observedPeriods,
      onTime: result.onTimePeriods,
      late: result.latePeriods,
      unknown: result.unknownPeriods,
      onTimePct: result.onTimePct,
      coveragePct: result.coveragePct,
    };
  }),
);
console.log("Reported overdue (paise)", card.overduePaise.toString());
