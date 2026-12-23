import { describe, expect, it } from "vitest";
import { analyseReport } from "./analysis";
import { demoSnapshot } from "./demo-snapshot";
import { calculateFoir } from "./foir";
import { calculateLoanSavings } from "./loan-savings";
import { calculateLtv } from "./ltv";
import {
  buildFoirMaths,
  buildLoanSavingsMaths,
  buildLtvMaths,
  buildOverviewMaths,
  mathExplainVersion,
} from "./math-explanations";

function toDto(snap: ReturnType<typeof demoSnapshot>) {
  return {
    reportDate: snap.reportDate.toISOString().slice(0, 10),
    accounts: snap.accounts.map((a) => ({
      ...a,
      limitPaise: a.limitPaise === null ? null : a.limitPaise.toString(),
      balancePaise: a.balancePaise === null ? null : a.balancePaise.toString(),
      overduePaise: a.overduePaise === null ? null : a.overduePaise.toString(),
    })),
  };
}

describe("math-explanations", () => {
  it("builds accurate overview explanations for Rahul without NaN/undefined", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const out = buildOverviewMaths(toDto(snap), analysis);
    expect(out.utilisation.ruleVersion).toBe(analysis.ruleVersion);
    expect(out.utilisation.inputs).toContain("₹80,000");
    expect(out.utilisation.inputs).toContain("₹1,00,000");
    expect(out.payments.inputs).toContain("1 / 2");
    expect(out.payments.exclusions).toContain("1 unknown");
    expect(out.age.inputs).toContain("47 months");
    expect(out.enquiries.inputs).toContain("2026-06-22");
    expect(out.enquiries.inputs).toContain("2026-12-22");
    expect(JSON.stringify(out)).not.toMatch(/NaN|undefined/);
  });

  it("surfaces exclusions honestly for Priya and Sneha", () => {
    const priya = demoSnapshot("priya-v1");
    const priyaMaths = buildOverviewMaths(toDto(priya), analyseReport(priya));
    expect(priyaMaths.utilisation.inputs).toContain("Unavailable");
    expect(priyaMaths.age.exclusions).toMatch(/missing opening date|unknown/i);

    const sneha = demoSnapshot("sneha-v1");
    const snehaMaths = buildOverviewMaths(toDto(sneha), analyseReport(sneha));
    expect(snehaMaths.utilisation.inputs).toContain("Unavailable");
    expect(snehaMaths.payments.inputs).toContain("Unavailable");
    expect(snehaMaths.age.inputs).toContain("Unavailable");
    expect(JSON.stringify(snehaMaths)).not.toMatch(/NaN|undefined/);
  });

  it("builds tool explanations matching engine rule versions", () => {
    const foir = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "400000",
      proposedEmiPaise: "2000000",
    });
    const fMaths = buildFoirMaths(foir);
    expect(fMaths.explainVersion).toBe(mathExplainVersion);
    expect(fMaths.ruleVersion).toBe(foir.ruleVersion);
    expect(fMaths.inputs).toContain("₹24,000");

    const ltv = calculateLtv({
      propertyValuePaise: "400000000",
      loanAmountPaise: "300000000",
    });
    const lMaths = buildLtvMaths(ltv);
    expect(lMaths.ruleVersion).toBe(ltv.ruleVersion);
    expect(lMaths.exclusions).toMatch(/stamp duty/i);

    const sav = calculateLoanSavings({
      principalPaise: "500000000",
      currentAnnualRatePct: 9,
      remainingMonths: 240,
      newAnnualRatePct: 8.5,
      feesPaise: "2500000",
    });
    const sMaths = buildLoanSavingsMaths(sav);
    expect(sMaths.ruleVersion).toBe(sav.ruleVersion);
    expect(sMaths.formula).toMatch(/ceil/i);
    expect(sMaths.exclusions).toMatch(/±1 paisa/i);
  });
});
