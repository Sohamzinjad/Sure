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

function makeStrongSnapshot(coveragePayments: { period: string; dpd: number | null }[]): Snapshot {
  const reportDate = new Date("2026-12-22T00:00:00Z");
  return {
    id: "00000007-0000-4000-8000-000000000001",
    source: "DEMO",
    reportDate,
    accounts: [
      {
        id: "00000007-0000-4000-8000-000000000002",
        lender: "Prime Bank",
        type: "CARD",
        status: "ACTIVE",
        ownership: "INDIVIDUAL",
        secured: false,
        recognised: true,
        openedOn: new Date("2022-12-01T00:00:00Z"), // 48 completed months
        reportedOn: reportDate,
        limitPaise: 10000000n, // ₹1L
        balancePaise: 1500000n, // ₹15k -> 15% (LOW)
        overduePaise: 0n,
        payments: coveragePayments.map((p) => ({
          period: new Date(p.period + "T00:00:00Z"),
          dpd: p.dpd,
        })),
      },
    ],
    enquiries: [],
  };
}

describe("buildNegotiationPack", () => {
  it("returns BUILD_FIRST for Rahul pointing to the 90-day plan with no email", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const pack = buildNegotiationPack({
      analysis,
      snapshot: snap,
      input: { ...baseInput, bankName: "Example Housing Bank" },
    });

    expect(pack.negotiationVersion).toBe(negotiationVersion);
    expect(pack.eligibility.status).toBe("BUILD_FIRST");
    expect(pack.eligibility.reason).toMatch(/90-day plan/i);
    expect(pack.eligibility.reason).toMatch(/80%/);
    expect(pack.eligibility.reason).toMatch(/late payment/i);
    expect(pack.strengths).toEqual([]);
    expect(pack.savingsLadder).toEqual([]);
    expect(pack.email).toBeNull();
    expect(pack.talkingPoints).toEqual([]);
    expect(pack.verifyChecklist.length).toBeGreaterThanOrEqual(1);
  });

  it("generates an eligible pack for a strong synthetic profile with only favourable facts", () => {
    const snap = makeStrongSnapshot([
      { period: "2026-10-01", dpd: 0 },
      { period: "2026-11-01", dpd: 0 },
    ]);
    const analysis = analyseReport(snap);
    const pack = buildNegotiationPack({
      analysis,
      snapshot: snap,
      input: { ...baseInput, bankName: "Example Housing Bank" },
    });

    expect(pack.eligibility.status).toBe("ELIGIBLE");
    expect(pack.strengths).toHaveLength(4);
    expect(pack.strengths.some((s) => s.includes("15%"))).toBe(true);
    expect(pack.strengths.some((s) => s.includes("100%") && s.includes("100% coverage"))).toBe(true);
    expect(pack.strengths.some((s) => s.includes("₹0 current overdue"))).toBe(true);
    expect(pack.strengths.some((s) => s.includes("48 completed months"))).toBe(true);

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

  it("omits on-time strength when 100% punctuality has coverage below 50%", () => {
    const snap = makeStrongSnapshot([
      { period: "2026-09-01", dpd: 0 },
      { period: "2026-10-01", dpd: null },
      { period: "2026-11-01", dpd: null },
    ]);
    const pack = buildNegotiationPack({
      analysis: analyseReport(snap),
      snapshot: snap,
      input: baseInput,
    });
    expect(pack.eligibility.status).toBe("ELIGIBLE");
    expect(pack.strengths.some((s) => /on time/i.test(s))).toBe(false);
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
  });

  it("returns BUILD_FIRST when utilisation is MODERATE (30%–49%) even with zero late payments", () => {
    const snap = makeStrongSnapshot([{ period: "2026-11-01", dpd: 0 }]);
    snap.accounts = [
      { ...snap.accounts[0], balancePaise: 3000000n }, // exact 30% -> MODERATE
    ];
    const pack = buildNegotiationPack({
      analysis: analyseReport(snap),
      snapshot: snap,
      input: baseInput,
    });
    expect(pack.eligibility.status).toBe("BUILD_FIRST");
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
