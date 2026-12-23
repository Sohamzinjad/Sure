import { describe, expect, it } from "vitest";
import {
  calculateFoir,
  foirInput,
  prefillObligationsFromReport,
  ruleVersion,
} from "./foir";
import { demoSnapshot } from "./demo-snapshot";

describe("calculateFoir", () => {
  it("computes FOIR, band and max proposed EMI with exact integer paise", () => {
    const r = calculateFoir({
      grossMonthlyIncomePaise: "10000000", // ₹1,00,000
      existingObligationsPaise: "2000000", // ₹20,000
      proposedEmiPaise: "1500000", // ₹15,000
    });
    expect(r.ruleVersion).toBe(ruleVersion);
    expect(r.foirPct).toBe(35);
    expect(r.band).toBe("COMFORTABLE");
    expect(r.totalObligationsPaise).toBe("3500000");
    expect(r.maxProposedEmiPaise).toBe("3000000"); // 50% of ₹1L − ₹20k
    expect(r.illustrativeThresholdPct).toBe(50);
    expect(r.unavailableReason).toBeNull();
    expect(r.note).toMatch(/illustrative/i);
    expect(r.note).toMatch(/no approval/i);
  });

  it("handles zero obligations and zero proposed EMI", () => {
    const r = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "0",
      proposedEmiPaise: "0",
    });
    expect(r.foirPct).toBe(0);
    expect(r.band).toBe("COMFORTABLE");
    expect(r.maxProposedEmiPaise).toBe("5000000");
  });

  it("classifies bands using exact cross-products before rounding", () => {
    // 40.004% rounds to 40% for display but is strictly above 40% -> STRETCHED
    const stretched = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "4000400",
      proposedEmiPaise: "0",
    });
    expect(stretched.foirPct).toBe(40);
    expect(stretched.band).toBe("STRETCHED");

    // Exactly 40.00% -> COMFORTABLE
    const comfortable = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "4000000",
      proposedEmiPaise: "0",
    });
    expect(comfortable.foirPct).toBe(40);
    expect(comfortable.band).toBe("COMFORTABLE");

    // Exactly 55.00% -> STRETCHED, maxProposedEmi clamped to 0 when existing >= 50%
    const edge55 = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "5500000",
      proposedEmiPaise: "0",
    });
    expect(edge55.foirPct).toBe(55);
    expect(edge55.band).toBe("STRETCHED");
    expect(edge55.maxProposedEmiPaise).toBe("0");

    // 55.004% rounds to 55% for display but is strictly above 55% -> HIGH
    const high = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "5500400",
      proposedEmiPaise: "0",
    });
    expect(high.foirPct).toBe(55);
    expect(high.band).toBe("HIGH");
  });

  it("rounds half up at two decimal places", () => {
    // 1 / 3 -> 33.3333...% -> 33.33%
    const oneThird = calculateFoir({
      grossMonthlyIncomePaise: "3",
      existingObligationsPaise: "1",
      proposedEmiPaise: "0",
    });
    expect(oneThird.foirPct).toBe(33.33);
    // 2 / 3 -> 66.6666...% -> 66.67%
    const twoThirds = calculateFoir({
      grossMonthlyIncomePaise: "3",
      existingObligationsPaise: "2",
      proposedEmiPaise: "0",
    });
    expect(twoThirds.foirPct).toBe(66.67);
    // 1 / 20000 -> 0.005% -> rounds half up to 0.01%
    const halfStep = calculateFoir({
      grossMonthlyIncomePaise: "20000",
      existingObligationsPaise: "1",
      proposedEmiPaise: "0",
    });
    expect(halfStep.foirPct).toBe(0.01);
  });

  it("returns null metrics with ZERO_INCOME when income is zero", () => {
    const r = calculateFoir({
      grossMonthlyIncomePaise: "0",
      existingObligationsPaise: "1000000",
      proposedEmiPaise: "500000",
    });
    expect(r.foirPct).toBeNull();
    expect(r.band).toBeNull();
    expect(r.maxProposedEmiPaise).toBeNull();
    expect(r.totalObligationsPaise).toBe("1500000");
    expect(r.unavailableReason).toBe("ZERO_INCOME");
  });

  it("handles huge 18-digit paise values without floating-point overflow", () => {
    const r = calculateFoir({
      grossMonthlyIncomePaise: "999999999999999999",
      existingObligationsPaise: "300000000000000000",
      proposedEmiPaise: "199999999999999999",
    });
    expect(r.foirPct).toBe(50);
    expect(r.band).toBe("STRETCHED");
    // floor(999999999999999999 * 50 / 100) = 499999999999999999
    expect(r.maxProposedEmiPaise).toBe("199999999999999999");
    expect(r.totalObligationsPaise).toBe("499999999999999999");
  });

  it("allows obligations exceeding income (>100% FOIR) cleanly", () => {
    const r = calculateFoir({
      grossMonthlyIncomePaise: "5000000",
      existingObligationsPaise: "6000000",
      proposedEmiPaise: "1000000",
    });
    expect(r.foirPct).toBe(140);
    expect(r.band).toBe("HIGH");
    expect(r.maxProposedEmiPaise).toBe("0");
  });

  it("rejects invalid inputs with strict Zod validation", () => {
    for (const bad of [
      {
        grossMonthlyIncomePaise: "-100",
        existingObligationsPaise: "0",
        proposedEmiPaise: "0",
      },
      {
        grossMonthlyIncomePaise: "0100",
        existingObligationsPaise: "0",
        proposedEmiPaise: "0",
      },
      {
        grossMonthlyIncomePaise: "100.50",
        existingObligationsPaise: "0",
        proposedEmiPaise: "0",
      },
      {
        grossMonthlyIncomePaise: "1000",
        existingObligationsPaise: "0",
        proposedEmiPaise: "0",
        extra: true,
      },
      {
        grossMonthlyIncomePaise: "1000000000000000000", // 19 digits
        existingObligationsPaise: "0",
        proposedEmiPaise: "0",
      },
    ]) {
      expect(foirInput.safeParse(bad).success).toBe(false);
      expect(() => calculateFoir(bad)).toThrow("INVALID_REQUEST");
    }
  });
});

describe("prefillObligationsFromReport", () => {
  it("estimates 5% illustrative minimum for Rahul's active card only", () => {
    const rahul = demoSnapshot("rahul-v1");
    const prefill = prefillObligationsFromReport(rahul.accounts);
    // 5% of ₹80,000 = ₹4,000 (400000 paise)
    expect(prefill.estimatedCardMinimumsPaise).toBe("400000");
    expect(prefill.unestimatedLoanAccountIds).toEqual([]);
    expect(prefill.excludedUnrecognisedAccountIds).toEqual([]);
    expect(prefill.assumption).toMatch(/illustrative/i);
  });

  it("separates Priya's recognised loan (missing EMI) from her unrecognised loan", () => {
    const priya = demoSnapshot("priya-v1");
    const prefill = prefillObligationsFromReport(priya.accounts);
    expect(prefill.estimatedCardMinimumsPaise).toBe("0");
    expect(prefill.unestimatedLoanAccountIds).toEqual([priya.accounts[1].id]);
    expect(prefill.excludedUnrecognisedAccountIds).toEqual([
      priya.accounts[0].id,
    ]);
  });

  it("returns zero estimated card minimums and empty lists for Sneha", () => {
    const sneha = demoSnapshot("sneha-v1");
    const prefill = prefillObligationsFromReport(sneha.accounts);
    expect(prefill.estimatedCardMinimumsPaise).toBe("0");
    expect(prefill.unestimatedLoanAccountIds).toEqual([]);
    expect(prefill.excludedUnrecognisedAccountIds).toEqual([]);
  });

  it("rejects duplicate account IDs", () => {
    const rahul = demoSnapshot("rahul-v1");
    expect(() =>
      prefillObligationsFromReport([rahul.accounts[0], rahul.accounts[0]]),
    ).toThrow("INVALID_REPORT");
  });
});
