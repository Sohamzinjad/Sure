import { describe, expect, it } from "vitest";
import {
  calculateLoanSavings,
  loanSavingsInput,
  ruleVersion,
} from "./loan-savings";

describe("calculateLoanSavings", () => {
  it("matches hand-checked ₹50 lakh, 9%, 20 years EMI (≈ ₹44,986)", () => {
    const r = calculateLoanSavings({
      principalPaise: "500000000", // ₹50,00,000
      currentAnnualRatePct: 9,
      remainingMonths: 240,
      newAnnualRatePct: 8.5,
      feesPaise: "2500000", // ₹25,000
    });
    expect(r.ruleVersion).toBe(ruleVersion);
    // Exact formula: 5000000 * 0.0075 * (1.0075^240) / (1.0075^240 - 1) = ₹44,986.30
    expect(Math.abs(Number(r.current.emiPaise) - 4498630)).toBeLessThanOrEqual(2);
    expect(r.monthlySavingPaise.startsWith("-")).toBe(false);
    expect(Number(r.monthlySavingPaise)).toBeGreaterThan(150000); // > ₹1,500/mo
    expect(BigInt(r.grossSavingPaise)).toBe(
      BigInt(r.current.totalInterestPaise) - BigInt(r.new.totalInterestPaise),
    );
    expect(BigInt(r.netSavingPaise)).toBe(
      BigInt(r.grossSavingPaise) - 2500000n,
    );
    expect(r.breakEvenMonths).toBeGreaterThan(0);
    expect(r.breakEvenMonths).toBeLessThan(20);
    expect(r.rateCutLadder.map((x) => x.rateReductionPct)).toEqual([
      0.25, 0.5, 0.75, 1,
    ]);
    expect(r.schedule[0].month).toBe(0);
    expect(r.schedule.at(-1)?.month).toBe(240);
    expect(r.schedule.at(-1)?.currentBalancePaise).toBe("0");
    expect(r.schedule.at(-1)?.newBalancePaise).toBe("0");
    expect(r.note).toMatch(/no promise|cannot guarantee|illustrative/i);
  });

  it("handles zero interest rate without division by zero", () => {
    const r = calculateLoanSavings({
      principalPaise: "120000000", // ₹12,00,000
      currentAnnualRatePct: 0,
      remainingMonths: 12,
      newAnnualRatePct: 0,
      feesPaise: "0",
    });
    expect(r.current.emiPaise).toBe("10000000"); // ₹1,00,000
    expect(r.current.totalInterestPaise).toBe("0");
    expect(r.grossSavingPaise).toBe("0");
    expect(r.netSavingPaise).toBe("0");
    expect(r.breakEvenMonths).toBeNull();
    expect(r.rateCutLadder.every((x) => x.clampedToZero)).toBe(true);
  });

  it("handles equal rates with zero gross saving and no break-even", () => {
    const r = calculateLoanSavings({
      principalPaise: "100000000",
      currentAnnualRatePct: 8.5,
      remainingMonths: 120,
      newAnnualRatePct: 8.5,
      feesPaise: "100000",
    });
    expect(r.monthlySavingPaise).toBe("0");
    expect(r.grossSavingPaise).toBe("0");
    expect(r.netSavingPaise).toBe("-100000");
    expect(r.breakEvenMonths).toBeNull();
  });

  it("reports negative savings when the new rate is higher", () => {
    const r = calculateLoanSavings({
      principalPaise: "500000000",
      currentAnnualRatePct: 8,
      remainingMonths: 240,
      newAnnualRatePct: 9,
      feesPaise: "0",
    });
    expect(BigInt(r.monthlySavingPaise)).toBeLessThan(0n);
    expect(BigInt(r.grossSavingPaise)).toBeLessThan(0n);
    expect(BigInt(r.netSavingPaise)).toBeLessThan(0n);
    expect(r.breakEvenMonths).toBeNull();
  });

  it("returns null break-even when fees exceed total savings", () => {
    const r = calculateLoanSavings({
      principalPaise: "100000000",
      currentAnnualRatePct: 9,
      remainingMonths: 12,
      newAnnualRatePct: 8.75,
      feesPaise: "50000000", // huge ₹5L fee vs tiny 1-year saving
    });
    expect(BigInt(r.grossSavingPaise)).toBeGreaterThan(0n);
    expect(BigInt(r.netSavingPaise)).toBeLessThan(0n);
    expect(r.breakEvenMonths).toBeNull();
  });

  it("returns 0 break-even months when saving is positive and fees are zero", () => {
    const r = calculateLoanSavings({
      principalPaise: "500000000",
      currentAnnualRatePct: 9,
      remainingMonths: 240,
      newAnnualRatePct: 8.5,
    });
    expect(r.feesPaise).toBe("0");
    expect(r.breakEvenMonths).toBe(0);
  });

  it("supports a very short 1-month tenure", () => {
    const r = calculateLoanSavings({
      principalPaise: "10000000", // ₹1,00,000
      currentAnnualRatePct: 12, // 1%/month
      remainingMonths: 1,
      newAnnualRatePct: 6, // 0.5%/month
      feesPaise: "10000", // ₹100
    });
    expect(r.current.emiPaise).toBe("10100000");
    expect(r.new.emiPaise).toBe("10050000");
    expect(r.monthlySavingPaise).toBe("50000"); // ₹500
    expect(r.netSavingPaise).toBe("40000");
    expect(r.breakEvenMonths).toBe(1);
    expect(r.schedule.map((x) => x.month)).toEqual([0, 1]);
  });

  it("rejects invalid inputs strictly", () => {
    for (const bad of [
      {
        principalPaise: "0",
        currentAnnualRatePct: 9,
        remainingMonths: 120,
        newAnnualRatePct: 8,
      },
      {
        principalPaise: "500000000",
        currentAnnualRatePct: -1,
        remainingMonths: 120,
        newAnnualRatePct: 8,
      },
      {
        principalPaise: "500000000",
        currentAnnualRatePct: 9,
        remainingMonths: 0,
        newAnnualRatePct: 8,
      },
      {
        principalPaise: "500000000",
        currentAnnualRatePct: 9,
        remainingMonths: 12.5,
        newAnnualRatePct: 8,
      },
      {
        principalPaise: "500000000",
        currentAnnualRatePct: 9,
        remainingMonths: 120,
        newAnnualRatePct: 8,
        extra: true,
      },
    ]) {
      expect(loanSavingsInput.safeParse(bad).success).toBe(false);
      expect(() => calculateLoanSavings(bad)).toThrow("INVALID_REQUEST");
    }
  });
});
