import { describe, expect, it } from "vitest";
import { analyseReport, type Snapshot } from "./analysis";
import { demoSnapshot } from "./demo-snapshot";
import { calculateLoanSavings } from "./loan-savings";
import {
  buildNegotiationPack,
  negotiationPackInput,
  negotiationVersion,
} from "./negotiation-pack";

const baseInput = {
  principalPaise: "500000000", // ₹50,00,000
  currentAnnualRatePct: 9,
  remainingMonths: 240,
  feesPaise: "2500000", // ₹25,000
};

describe("buildNegotiationPack", () => {
  it("generates an eligible pack for Rahul matching loan-savings ladder and placeholders only", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const pack = buildNegotiationPack({
      analysis,
      snapshot: snap,
      input: { ...baseInput, bankName: "Example Housing Bank" },
    });

    expect(pack.negotiationVersion).toBe(negotiationVersion);
    expect(pack.eligibility.status).toBe("ELIGIBLE");
    expect(pack.strengths.length).toBeGreaterThanOrEqual(3);
    expect(pack.strengths.some((s) => s.includes("80%"))).toBe(true);
    expect(pack.strengths.some((s) => s.includes("50%") && s.includes("66.67%"))).toBe(true);
    expect(pack.strengths.some((s) => s.includes("47"))).toBe(true);

    // Ladder must match calculateLoanSavings() identically
    const ref = calculateLoanSavings({
      ...baseInput,
      newAnnualRatePct: 8.5,
    });
    expect(pack.savingsLadder).toEqual(ref.rateCutLadder);

    // Email uses only allowed placeholders and has no undefined/NaN/null leaks
    expect(pack.email).not.toBeNull();
    const text = pack.email!.subject + "\n" + pack.email!.body;
    expect(text).toContain("Example Housing Bank");
    expect(text).toContain("[Your name]");
    expect(text).toContain("[Loan account number]");
    expect(text).not.toMatch(/\bundefined\b|\bNaN\b|\bnull\b/);
    const brackets = text.match(/\[[^\]]+\]/g) ?? [];
    for (const token of brackets) {
      expect(pack.email!.placeholders).toContain(token);
    }

    // 4 to 6 talking points
    expect(pack.talkingPoints.length).toBeGreaterThanOrEqual(4);
    expect(pack.talkingPoints.length).toBeLessThanOrEqual(6);
    expect(pack.verifyChecklist.length).toBeGreaterThanOrEqual(2);
    expect(pack.disclaimers.join(" ")).toMatch(/no promise|cannot guarantee/i);
    expect(pack.disclaimers.join(" ")).toMatch(/lender decides/i);

    // Deterministic across calls
    expect(
      buildNegotiationPack({
        analysis,
        snapshot: snap,
        input: { ...baseInput, bankName: "Example Housing Bank" },
      }),
    ).toEqual(pack);
  });

  it("uses [Bank name] placeholder when bankName is omitted", () => {
    const snap = demoSnapshot("rahul-v1");
    const pack = buildNegotiationPack({
      analysis: analyseReport(snap),
      snapshot: snap,
      input: baseInput,
    });
    expect(pack.email?.body).toContain("[Bank name]");
    expect(pack.email?.placeholders).toContain("[Bank name]");
  });

  it("returns RESOLVE_FIRST with zero negotiation claims for Priya (overdue + unverified)", () => {
    const snap = demoSnapshot("priya-v1");
    const pack = buildNegotiationPack({
      analysis: analyseReport(snap),
      snapshot: snap,
      input: baseInput,
    });
    expect(pack.eligibility.status).toBe("RESOLVE_FIRST");
    expect(pack.eligibility.reason).toMatch(/overdue|unrecognised/i);
    expect(pack.eligibility.reason).not.toMatch(/fraud/i);
    expect(pack.strengths).toEqual([]);
    expect(pack.savingsLadder).toEqual([]);
    expect(pack.email).toBeNull();
    expect(pack.talkingPoints).toEqual([]);
    expect(pack.verifyChecklist.length).toBeGreaterThanOrEqual(1);
  });

  it("returns RESOLVE_FIRST when only an unrecognised account exists (no overdue)", () => {
    const reportDate = new Date("2026-12-22T00:00:00Z");
    const snap: Snapshot = {
      id: "00000008-0000-4000-8000-000000000001",
      source: "DEMO",
      reportDate,
      accounts: [
        {
          id: "00000008-0000-4000-8000-000000000002",
          lender: "Unknown Corp",
          type: "PERSONAL_LOAN",
          status: "ACTIVE",
          ownership: "INDIVIDUAL",
          secured: false,
          recognised: false,
          openedOn: null,
          reportedOn: reportDate,
          limitPaise: null,
          balancePaise: 5000000n,
          overduePaise: 0n,
          payments: [],
        },
      ],
      enquiries: [],
    };
    const pack = buildNegotiationPack({
      analysis: analyseReport(snap),
      snapshot: snap,
      input: baseInput,
    });
    expect(pack.eligibility.status).toBe("RESOLVE_FIRST");
    expect(pack.email).toBeNull();
  });

  it("omits null/unknown facts cleanly for Sneha without inventing values", () => {
    const snap = demoSnapshot("sneha-v1");
    const pack = buildNegotiationPack({
      analysis: analyseReport(snap),
      snapshot: snap,
      input: baseInput,
    });
    expect(pack.eligibility.status).toBe("ELIGIBLE");
    expect(pack.strengths).toEqual([]);
    expect(pack.email).not.toBeNull();
    expect(pack.email!.body).not.toMatch(/undefined|null|NaN|0% utilisation/i);
    expect(pack.savingsLadder).toHaveLength(4);
  });

  it("rejects invalid inputs and mismatched report/analysis", () => {
    const rahul = demoSnapshot("rahul-v1");
    const priya = demoSnapshot("priya-v1");
    for (const bad of [
      { ...baseInput, principalPaise: "0" },
      { ...baseInput, currentAnnualRatePct: -0.5 },
      { ...baseInput, remainingMonths: 0 },
      { ...baseInput, bankName: "" },
      { ...baseInput, extra: true },
    ]) {
      expect(negotiationPackInput.safeParse(bad).success).toBe(false);
      expect(() =>
        buildNegotiationPack({
          analysis: analyseReport(rahul),
          snapshot: rahul,
          input: bad,
        }),
      ).toThrow("INVALID_REQUEST");
    }
    expect(() =>
      buildNegotiationPack({
        analysis: analyseReport(rahul),
        snapshot: priya,
        input: baseInput,
      }),
    ).toThrow("INVALID_REPORT");
  });
});
