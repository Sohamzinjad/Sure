import { describe, expect, it } from "vitest";
import { buildBusinessFundingPath } from "./business-funding-path";

const fixture = {
  supplyType: "SERVICES" as const,
  businessState: "MAHARASHTRA" as const,
  annualTurnoverPaise: "110000000",
  interStateSupply: false,
  ecommerceSupply: false,
  section9_5OperatorPaysTax: false,
  specifiedCompulsoryCategory: false,
  monthsOperating: 9,
  hasUdyam: false,
  hasGst: false,
  ownerHasCreditHistory: false,
  hasSeparateBusinessAccount: false,
  tarunLoanRepaid: false,
  requestedAmountPaise: "30000000",
  collateralAvailable: false,
  monthlyInflowsPaise: [
    "5500000",
    "6500000",
    "8000000",
    "9500000",
    "11000000",
    "7000000",
    "1000000",
    "8500000",
    "9000000",
  ],
  netMonthlySurplusPaise: "1500000",
  proposedEmiPaise: "1000000",
};

describe("business-path-v1", () => {
  it("returns a formalisation path and honest funding ladder for Imran", () => {
    const result = buildBusinessFundingPath(fixture);
    expect(result.gst.status).toBe("BELOW_THRESHOLD");
    expect(result.funding.rung).toBe("KISHOR");
    expect(result.formalisationChecklist[0]).toMatch(/Udyam/);
    expect(result.cashflow.historyGateMet).toBe(true);
    expect(result.cashflow.capacityGateMet).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/will be approved|guaranteed|you will get/i);
    expect(buildBusinessFundingPath(fixture)).toEqual(result);
  });

  it("checks GST boundaries by supply type and the applicable state exception", () => {
    expect(
      buildBusinessFundingPath({ ...fixture, annualTurnoverPaise: "200000000" }).gst.status,
    ).toBe("BELOW_THRESHOLD");
    expect(
      buildBusinessFundingPath({ ...fixture, annualTurnoverPaise: "200000001" }).gst.status,
    ).toBe("ABOVE_THRESHOLD");
    expect(
      buildBusinessFundingPath({
        ...fixture,
        supplyType: "GOODS",
        annualTurnoverPaise: "400000000",
      }).gst.status,
    ).toBe("BELOW_THRESHOLD");
    expect(
      buildBusinessFundingPath({
        ...fixture,
        supplyType: "GOODS",
        annualTurnoverPaise: "400000001",
      }).gst.status,
    ).toBe("ABOVE_THRESHOLD");
    expect(
      buildBusinessFundingPath({
        ...fixture,
        supplyType: "MIXED",
        annualTurnoverPaise: "200000001",
      }).gst.status,
    ).toBe("ABOVE_THRESHOLD");
    expect(
      buildBusinessFundingPath({
        ...fixture,
        supplyType: "MIXED",
        businessState: "ASSAM",
        annualTurnoverPaise: "300000000",
      }).gst.status,
    ).toBe("ABOVE_THRESHOLD");
    expect(
      buildBusinessFundingPath({
        ...fixture,
        businessState: "MANIPUR",
        supplyType: "SERVICES",
        annualTurnoverPaise: "100000001",
      }).gst.status,
    ).toBe("ABOVE_THRESHOLD");
    expect(
      buildBusinessFundingPath({
        ...fixture,
        supplyType: "GOODS",
        businessState: "UTTARAKHAND",
        supplyType: "GOODS",
        annualTurnoverPaise: "200000001",
      }).gst.status,
    ).toBe("ABOVE_THRESHOLD");
    expect(buildBusinessFundingPath({ ...fixture, interStateSupply: true }).gst.status).toBe("BELOW_THRESHOLD");
    expect(buildBusinessFundingPath({ ...fixture, supplyType: "GOODS", interStateSupply: true }).gst.status).toBe("VERIFY_COMPULSORY");
    expect(
      buildBusinessFundingPath({ ...fixture, ecommerceSupply: true }).gst.status,
    ).toBe("VERIFY_COMPULSORY");
    expect(buildBusinessFundingPath({ ...fixture, ecommerceSupply: true, section9_5OperatorPaysTax: true }).gst.status).toBe("BELOW_THRESHOLD");
  });

  it("uses separate state lists for goods and services", () => {
    expect(buildBusinessFundingPath({ ...fixture, supplyType: "GOODS", businessState: "MANIPUR", annualTurnoverPaise: "200000001" }).gst.thresholdPaise).toBe("200000000");
    expect(buildBusinessFundingPath({ ...fixture, supplyType: "SERVICES", businessState: "MANIPUR", annualTurnoverPaise: "100000001" }).gst.status).toBe("ABOVE_THRESHOLD");
    expect(buildBusinessFundingPath({ ...fixture, supplyType: "GOODS", businessState: "ASSAM", annualTurnoverPaise: "300000000" }).gst.status).toBe("BELOW_THRESHOLD");
    expect(buildBusinessFundingPath({ ...fixture, supplyType: "SERVICES", businessState: "ASSAM", annualTurnoverPaise: "300000000" }).gst.status).toBe("ABOVE_THRESHOLD");
  });

  it("rejects unknown inputs and malformed output data", async () => {
    const { businessPathInput, businessPathResult } = await import("./business-funding-path");
    expect(() => businessPathInput.parse({ ...fixture, unexpected: true })).toThrow();
    expect(() => businessPathResult.parse({ ...buildBusinessFundingPath(fixture), extra: true })).toThrow();
    expect(() => buildBusinessFundingPath({ ...fixture, businessState: "UNKNOWN" })).toThrow();
  });

  it("checks all Mudra boundaries including Tarun Plus gating", () => {
    expect(
      buildBusinessFundingPath({ ...fixture, requestedAmountPaise: "5000000" }).funding.rung,
    ).toBe("SHISHU");
    expect(
      buildBusinessFundingPath({ ...fixture, requestedAmountPaise: "5000001" }).funding.rung,
    ).toBe("KISHOR");
    expect(
      buildBusinessFundingPath({ ...fixture, requestedAmountPaise: "50000000" }).funding.rung,
    ).toBe("KISHOR");
    expect(
      buildBusinessFundingPath({ ...fixture, requestedAmountPaise: "50000001" }).funding.rung,
    ).toBe("TARUN");
    expect(
      buildBusinessFundingPath({ ...fixture, requestedAmountPaise: "100000000" }).funding.rung,
    ).toBe("TARUN");
    expect(
      buildBusinessFundingPath({ ...fixture, requestedAmountPaise: "100000001" }).funding.rung,
    ).toBe("TARUN_PLUS_REQUIRES_REPAID_TARUN");
    expect(
      buildBusinessFundingPath({
        ...fixture,
        requestedAmountPaise: "200000000",
        tarunLoanRepaid: true,
      }).funding.rung,
    ).toBe("TARUN_PLUS");
    expect(
      buildBusinessFundingPath({ ...fixture, requestedAmountPaise: "200000001" }).funding.rung,
    ).toBe("ABOVE_LISTED_MUDRA_CEILING");
  });

  it("handles empty, zero, 12-month and flat cash-flow arrays safely", () => {
    const empty = buildBusinessFundingPath({ ...fixture, monthlyInflowsPaise: [] });
    expect(empty.cashflow.averageMonthlyInflowsPaise).toBeNull();
    expect(empty.cashflow.rangeToAverageBps).toBeNull();
    expect(empty.cashflow.historyGateMet).toBe(false);

    const zeros = buildBusinessFundingPath({
      ...fixture,
      monthlyInflowsPaise: ["0", "0", "0"],
    });
    expect(zeros.cashflow.averageMonthlyInflowsPaise).toBe("0");
    expect(zeros.cashflow.rangeToAverageBps).toBeNull();

    const flat = buildBusinessFundingPath({
      ...fixture,
      monthlyInflowsPaise: Array(12).fill("8000000"),
    });
    expect(flat.cashflow.monthsOfHistory).toBe(12);
    expect(flat.cashflow.rangeToAverageBps).toBe(0);
    expect(flat.cashflow.historyGateMet).toBe(true);
  });

  it("uses the exact capacity ratio at its illustrative threshold", () => {
    const justBelow = buildBusinessFundingPath({
      ...fixture,
      netMonthlySurplusPaise: "29999",
      proposedEmiPaise: "20000",
    });
    expect(justBelow.cashflow.repaymentCapacityLiteBps).toBe(15000);
    expect(justBelow.cashflow.capacityGateMet).toBe(false);
    const atThreshold = buildBusinessFundingPath({
      ...fixture,
      netMonthlySurplusPaise: "30000",
      proposedEmiPaise: "20000",
    });
    expect(atThreshold.cashflow.capacityGateMet).toBe(true);
  });
});
