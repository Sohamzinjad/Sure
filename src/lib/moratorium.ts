import { z } from "zod";
import { calculateEmiPaise, roundHalfUp } from "./kernel";

export const moratoriumInput = z.strictObject({
  principalPaise: z.string().regex(/^[1-9]\d{0,17}$/),
  annualRateBps: z.int().min(0).max(5000),
  courseMonths: z.int().min(0).max(120),
  extraMonths: z.int().min(0).max(36),
  repaymentMonths: z.int().min(1).max(600),
  maxRepaymentMonths: z.int().positive().max(600),
});
export type MoratoriumInput = z.infer<typeof moratoriumInput>;

export function calculateMoratorium(raw: unknown) {
  const input = moratoriumInput.parse(raw);
  if (input.repaymentMonths > input.maxRepaymentMonths) {
    throw Error("REPAYMENT_TERM_EXCEEDS_POLICY");
  }
  const principal = BigInt(input.principalPaise);
  const months = input.courseMonths + input.extraMonths;
  const years = Math.max(1, Math.ceil(input.courseMonths / 12));
  const base = principal / BigInt(years);
  const tranches = Array.from({ length: years }, (_, i) =>
    i === years - 1 ? principal - base * BigInt(years - 1) : base,
  );
  let servicedInterest = 0n;
  for (let month = 0; month < months; month++) {
    const yearsDisbursed = Math.min(years, Math.floor(month / 12) + 1);
    const outstanding = tranches
      .slice(0, yearsDisbursed)
      .reduce((n, p) => n + p, 0n);
    servicedInterest += roundHalfUp(
      outstanding * BigInt(input.annualRateBps),
      120000n,
    );
  }
  const capitalised = principal + servicedInterest;
  const scenarios = [
    {
      id: "SERVICED_DURING_MORATORIUM" as const,
      principalAtRepaymentPaise: principal.toString(),
      moratoriumInterestPaise: servicedInterest.toString(),
      interestPaidByStudentPaise: servicedInterest.toString(),
      assumption:
        "Monthly interest is paid during the moratorium; principal remains unchanged.",
    },
    {
      id: "ACCRUED_AND_CAPITALISED" as const,
      principalAtRepaymentPaise: capitalised.toString(),
      moratoriumInterestPaise: servicedInterest.toString(),
      interestPaidByStudentPaise: "0",
      assumption:
        "Moratorium interest is added to principal at repayment start; lender-dependent assumption.",
    },
  ].map((scenario) => {
    const repPrincipal = BigInt(scenario.principalAtRepaymentPaise);
    const emi = calculateEmiPaise(
      repPrincipal,
      input.annualRateBps / 100,
      input.repaymentMonths,
    );
    const repaymentTotal = emi * BigInt(input.repaymentMonths);
    const repaymentInterest =
      repaymentTotal > repPrincipal ? repaymentTotal - repPrincipal : 0n;
    const totalOutlay =
      repaymentTotal + BigInt(scenario.interestPaidByStudentPaise);
    // True interest cost paid by the student is total cash outlay minus original borrowed principal.
    const totalInterestPaid =
      totalOutlay > principal ? totalOutlay - principal : 0n;
    return {
      ...scenario,
      firstEmiPaise: emi.toString(),
      repaymentInterestPaise: repaymentInterest.toString(),
      totalInterestPaidByStudentPaise: totalInterestPaid.toString(),
      totalOutlayPaise: totalOutlay.toString(),
    };
  });
  return {
    ruleVersion: "moratorium-v1",
    moratoriumMonths: months,
    tranchesPaise: tranches.map(String),
    monthlyMoratoriumInterestTotalPaise: servicedInterest.toString(),
    scenarios,
    extraCostOfNotServicingInterestPaise: (
      BigInt(scenarios[1].totalInterestPaidByStudentPaise) -
      BigInt(scenarios[0].totalInterestPaidByStudentPaise)
    ).toString(),
    note: "Illustrative scenarios only. Equal annual tranches, monthly rounding and capitalization are assumptions; the lender's sanction and agreement determine actual disbursal and repayment terms.",
  };
}
