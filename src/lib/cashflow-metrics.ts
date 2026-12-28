import { z } from "zod";
import { ratioBps, roundHalfUp } from "./kernel";
import { policies } from "./policy-config";

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
export const cashflowInput = z.strictObject({ inflowsPaise: z.array(money).max(12), netMonthlySurplusPaise: money, proposedEmiPaise: money });
export function calculateCashflowMetrics(raw: unknown) {
  const input = cashflowInput.parse(raw);
  const values = input.inflowsPaise.map(BigInt).sort((a,b)=>a<b?-1:a>b?1:0);
  const n=BigInt(values.length); const sum=values.reduce((a,b)=>a+b,0n);
  const average=n===0n?null:roundHalfUp(sum,n);
  const median=values.length===0?null:values.length%2===1?values[(values.length-1)/2].toString():roundHalfUp(values[values.length/2-1]+values[values.length/2],2n).toString();
  const range=values.length===0?null:ratioBps(values.at(-1)!-values[0],average!);
  const surplus = BigInt(input.netMonthlySurplusPaise);
  const emi = BigInt(input.proposedEmiPaise);
  const capacity=emi===0n?null:ratioBps(surplus,emi);
  const threshold=Number(policies["msme-credit"].values.illustrativeRepaymentCapacityBps);
  const capacityGateMet = emi > 0n && surplus * 10000n >= emi * BigInt(threshold);
  return { ruleVersion:"cashflow-metrics-v1", monthsOfHistory:values.length, averageMonthlyInflowsPaise:average?.toString()??null, medianMonthlyInflowsPaise:median, minimumMonthlyInflowsPaise:values[0]?.toString()??null, rangeToAverageBps:range, netMonthlySurplusPaise:input.netMonthlySurplusPaise, proposedEmiPaise:input.proposedEmiPaise, repaymentCapacityLiteBps:capacity, historyGateMet:values.length>=Number(policies["msme-credit"].values.minimumCashflowMonths), capacityGateMet, thresholdBps:threshold, note:"Display metrics describe supplied synthetic cash flows. This ratio is a lightweight guide, not a lender affordability or eligibility test." };
}
