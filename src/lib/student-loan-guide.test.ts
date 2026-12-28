import { describe, expect, it } from "vitest";
import { buildStudentLoanGuide } from "./student-loan-guide";

const fixture = {
  admissionConfirmed: true,
  country: "INDIA" as const,
  courseMonths: 48,
  totalCostPaise: "80000000",
  requestedLoanPaise: "60000000",
  annualRateBps: 1000,
  familyAnnualIncomePaise: "72000000",
  coApplicantMonthlyIncomePaise: "6000000",
  coApplicantExistingEmisPaise: "800000",
  repaymentMonths: 180,
};

describe("student-guide-v1", () => {
  it("composes policy flags, moratorium scenarios and FOIR without promises", () => {
    const result = buildStudentLoanGuide(fixture);
    expect(result.collateralRoute).toBe("MAY_QUALIFY_COLLATERAL_FREE_LENDER_DECIDES");
    expect(result.subsidyChecks.pmVidyalaxmi).toBe("LIKELY_ELIGIBLE_VERIFY");
    expect(result.subsidyChecks.csis).toBe("NOT_ELIGIBLE_BY_INCOME");
    expect(result.subsidisedScenarioAvailable).toBe(false);
    expect(result.moratorium.scenarios.map((s) => s.id)).toEqual([
      "SERVICED_DURING_MORATORIUM",
      "ACCRUED_AND_CAPITALISED",
    ]);
    expect(result.coApplicant.baseFoir?.foirPct).not.toBeNull();
    expect(result.coApplicant.stressFoirAtPlus200Bps?.foirPct).toBeGreaterThan(
      result.coApplicant.baseFoir!.foirPct!,
    );
    expect(JSON.stringify(result)).not.toMatch(/will be approved|guaranteed|you will get/i);
  });

  it("keeps ceilings inclusive and exposes conditional subsidised scenario only when CSIS flag passes", () => {
    const atLimit = buildStudentLoanGuide({
      ...fixture,
      requestedLoanPaise: "75000000",
      familyAnnualIncomePaise: "45000000",
    });
    expect(atLimit.collateralRoute).toBe("MAY_QUALIFY_COLLATERAL_FREE_LENDER_DECIDES");
    expect(atLimit.subsidyChecks.csis).toBe("LIKELY_ELIGIBLE_VERIFY");
    expect(atLimit.subsidisedScenarioAvailable).toBe(true);
    expect(atLimit.moratorium.scenarios.map((s) => s.id)).toContain(
      "SUBSIDISED_IF_ELIGIBLE",
    );

    const above = buildStudentLoanGuide({
      ...fixture,
      requestedLoanPaise: "75000001",
      familyAnnualIncomePaise: "45000001",
    });
    expect(above.collateralRoute).toBe("COLLATERAL_MAY_BE_EXPECTED");
    expect(above.subsidyChecks.csis).toBe("NOT_ELIGIBLE_BY_INCOME");
    expect(above.subsidisedScenarioAvailable).toBe(false);
  });

  it("handles abroad, missing family income, missing co-applicant income and rate near cap", () => {
    const abroad = buildStudentLoanGuide({
      ...fixture,
      country: "ABROAD",
      familyAnnualIncomePaise: null,
      coApplicantMonthlyIncomePaise: null,
    });
    expect(abroad.collateralRoute).toBe("ABROAD_POLICY_REQUIRES_VERIFICATION");
    expect(abroad.subsidyChecks.pmVidyalaxmi).toBe("NEEDS_INPUT");
    expect(abroad.subsidyChecks.csis).toBe("NEEDS_INPUT");
    expect(abroad.coApplicant.baseFoir).toBeNull();
    expect(abroad.coApplicant.stressFoirAtPlus200Bps).toBeNull();

    const highRate = buildStudentLoanGuide({ ...fixture, annualRateBps: 4900 });
    expect(highRate.coApplicant.stressFoirAtPlus200Bps).toBeNull();
  });

  it("is deterministic and enforces positive loan and policy max tenure", () => {
    expect(buildStudentLoanGuide(fixture)).toEqual(buildStudentLoanGuide(fixture));
    expect(() => buildStudentLoanGuide({ ...fixture, requestedLoanPaise: "0" })).toThrow();
    expect(() => buildStudentLoanGuide({ ...fixture, repaymentMonths: 181 })).toThrow();
  });

  it("uses admission status to shape a concrete next step and validates output strictly", async () => {
    const { studentGuideResult } = await import("./student-loan-guide");
    const confirmed = buildStudentLoanGuide({ ...fixture, admissionConfirmed: true });
    const pending = buildStudentLoanGuide({ ...fixture, admissionConfirmed: false });
    expect(confirmed.checklist[0]).toBe("Admission letter");
    expect(pending.checklist[0]).toMatch(/obtain an admission or conditional-offer letter/i);
    expect(() => studentGuideResult.parse({ ...confirmed, unexpected: true })).toThrow();
    expect(() => studentGuideResult.parse({ ...confirmed, admissionConfirmed: "yes" })).toThrow();
  });
});
