import { describe, expect, it } from "vitest";
import { calculateLtv, ltvInput, ruleVersion } from "./ltv";

describe("calculateLtv", () => {
  it("applies RBI 90% slab for loans up to and including ₹30,00,000", () => {
    const r = calculateLtv({
      propertyValuePaise: "350000000", // ₹35L
      loanAmountPaise: "300000000", // exactly ₹30L
    });
    expect(r.ruleVersion).toBe(ruleVersion);
    expect(r.slab).toBe("UP_TO_30L");
    expect(r.maxLtvPct).toBe(90);
    expect(r.ltvPct).toBe(85.71); // 30/35 = 85.714...%
    expect(r.band).toBe("WITHIN_LIMIT");
    expect(r.exceedsPropertyValue).toBe(false);
    expect(r.downPaymentPaise).toBe("50000000"); // ₹5L
    expect(r.minDownPaymentPaise).toBe("35000000"); // 10% of ₹35L
    expect(r.shortfallPaise).toBe("0");
    expect(r.unavailableReason).toBeNull();
  });

  it("switches to RBI 80% slab at ₹30,00,000.01 through ₹75,00,000", () => {
    const justAbove30 = calculateLtv({
      propertyValuePaise: "375000000", // ₹37.5L
      loanAmountPaise: "300000001", // ₹30L + 1 paisa
    });
    expect(justAbove30.slab).toBe("30L_TO_75L");
    expect(justAbove30.maxLtvPct).toBe(80);
    // 300000001 / 375000000 = 80.00000026...% -> rounds to 80% but strictly ABOVE_LIMIT!
    expect(justAbove30.ltvPct).toBe(80);
    expect(justAbove30.band).toBe("ABOVE_LIMIT");
    expect(justAbove30.shortfallPaise).toBe("1");

    const exact75 = calculateLtv({
      propertyValuePaise: "937500000", // ₹93.75L
      loanAmountPaise: "750000000", // exactly ₹75L
    });
    expect(exact75.slab).toBe("30L_TO_75L");
    expect(exact75.maxLtvPct).toBe(80);
    expect(exact75.ltvPct).toBe(80);
    expect(exact75.band).toBe("WITHIN_LIMIT");
    expect(exact75.shortfallPaise).toBe("0");
  });

  it("switches to RBI 75% slab above ₹75,00,000", () => {
    const justAbove75 = calculateLtv({
      propertyValuePaise: "1000000000", // ₹1 Cr
      loanAmountPaise: "750000001", // ₹75L + 1 paisa
    });
    expect(justAbove75.slab).toBe("ABOVE_75L");
    expect(justAbove75.maxLtvPct).toBe(75);
    expect(justAbove75.ltvPct).toBe(75);
    expect(justAbove75.band).toBe("ABOVE_LIMIT");
    expect(justAbove75.minDownPaymentPaise).toBe("250000000"); // ₹25L
    expect(justAbove75.shortfallPaise).toBe("1");
  });

  it("accepts downPaymentPaise instead of loanAmountPaise", () => {
    const r = calculateLtv({
      propertyValuePaise: "800000000", // ₹80L
      downPaymentPaise: "200000000", // ₹20L -> ₹60L loan (80% slab)
    });
    expect(r.loanAmountPaise).toBe("600000000");
    expect(r.downPaymentPaise).toBe("200000000");
    expect(r.slab).toBe("30L_TO_75L");
    expect(r.maxLtvPct).toBe(80);
    expect(r.ltvPct).toBe(75);
    expect(r.band).toBe("WITHIN_LIMIT");
  });

  it("flags loan amounts exceeding property value without crashing", () => {
    const r = calculateLtv({
      propertyValuePaise: "500000000", // ₹50L
      loanAmountPaise: "550000000", // ₹55L
    });
    expect(r.ltvPct).toBe(110);
    expect(r.band).toBe("EXCEEDS_VALUE");
    expect(r.exceedsPropertyValue).toBe(true);
    expect(r.downPaymentPaise).toBe("0");
    expect(r.minDownPaymentPaise).toBe("100000000"); // 20% of ₹50L
    expect(r.shortfallPaise).toBe("100000000");
  });

  it("returns null metrics with ZERO_PROPERTY_VALUE when property value is zero", () => {
    const r = calculateLtv({
      propertyValuePaise: "0",
      loanAmountPaise: "100000000",
    });
    expect(r.ltvPct).toBeNull();
    expect(r.maxLtvPct).toBeNull();
    expect(r.slab).toBeNull();
    expect(r.band).toBeNull();
    expect(r.minDownPaymentPaise).toBeNull();
    expect(r.shortfallPaise).toBeNull();
    expect(r.exceedsPropertyValue).toBe(false);
    expect(r.unavailableReason).toBe("ZERO_PROPERTY_VALUE");
  });

  it("handles zero loan amount cleanly", () => {
    const r = calculateLtv({
      propertyValuePaise: "500000000",
      loanAmountPaise: "0",
    });
    expect(r.ltvPct).toBe(0);
    expect(r.slab).toBe("UP_TO_30L");
    expect(r.maxLtvPct).toBe(90);
    expect(r.band).toBe("WITHIN_LIMIT");
    expect(r.downPaymentPaise).toBe("500000000");
    expect(r.shortfallPaise).toBe("0");
  });

  it("rejects ambiguous, negative, fractional or oversized inputs", () => {
    for (const bad of [
      {
        propertyValuePaise: "500000000",
        loanAmountPaise: "400000000",
        downPaymentPaise: "100000000",
      },
      { propertyValuePaise: "500000000" },
      { propertyValuePaise: "500000000", downPaymentPaise: "600000000" },
      { propertyValuePaise: "-1", loanAmountPaise: "0" },
      { propertyValuePaise: "500.5", loanAmountPaise: "100" },
      { propertyValuePaise: "500", loanAmountPaise: "0100" },
      { propertyValuePaise: "500", loanAmountPaise: "100", extra: 1 },
    ]) {
      expect(ltvInput.safeParse(bad).success).toBe(false);
      expect(() => calculateLtv(bad)).toThrow("INVALID_REQUEST");
    }
  });
});
