import { describe, expect, it } from "vitest";
import { calculateEmiPaise } from "./kernel";
import { calculateMoratorium } from "./moratorium";

describe("moratorium-v1", () => {
  it("splits tranches with final remainder and rounds monthly interest before summing", () => {
    const result = calculateMoratorium({
      principalPaise: "10001",
      annualRateBps: 1200,
      courseMonths: 24,
      extraMonths: 0,
      repaymentMonths: 12,
      maxRepaymentMonths: 180,
    });
    expect(result.tranchesPaise).toEqual(["5000", "5001"]);
    expect(result.moratoriumMonths).toBe(24);
    expect(result.monthlyMoratoriumInterestTotalPaise).toBe("1800");
    // Cross-check first EMI against shared kernel EMI helper
    const expectedEmi = calculateEmiPaise(10001n, 12, 12);
    expect(result.scenarios[0].firstEmiPaise).toBe(expectedEmi.toString());
    expect(BigInt(result.extraCostOfNotServicingInterestPaise)).toBeGreaterThan(0n);
  });

  it("handles 1-month and 0-month courses and rejects repayment above config maximum", () => {
    const oneMo = calculateMoratorium({
      principalPaise: "1000000",
      annualRateBps: 1200,
      courseMonths: 1,
      extraMonths: 12,
      repaymentMonths: 12,
      maxRepaymentMonths: 180,
    });
    expect(oneMo.tranchesPaise).toEqual(["1000000"]);
    expect(oneMo.moratoriumMonths).toBe(13);

    expect(
      calculateMoratorium({
        principalPaise: "10000",
        annualRateBps: 0,
        courseMonths: 0,
        extraMonths: 12,
        repaymentMonths: 12,
        maxRepaymentMonths: 180,
      }).monthlyMoratoriumInterestTotalPaise,
    ).toBe("0");

    expect(() =>
      calculateMoratorium({
        principalPaise: "10000",
        annualRateBps: 0,
        courseMonths: 0,
        extraMonths: 0,
        repaymentMonths: 181,
        maxRepaymentMonths: 180,
      }),
    ).toThrow("REPAYMENT_TERM_EXCEEDS_POLICY");
  });
});
