import { describe, expect, it } from "vitest";
import { analyseReport, type Snapshot } from "./analysis";
import { demoSnapshot } from "./demo-snapshot";
import { calculateFoir } from "./foir";
import { buildReadiness, readinessVersion } from "./readiness";
import { calculateUtilisation, simulateRepayment } from "./utilisation";

const uuid = (n: number) =>
  `00000009-0000-4000-8000-${String(n).padStart(12, "0")}`;

function makeEnquirySnapshot(
  reportDateIso: string,
  hardDates: string[],
  softDates: string[] = [],
): Snapshot {
  const reportDate = new Date(reportDateIso + "T00:00:00Z");
  return {
    id: uuid(1),
    source: "DEMO",
    reportDate,
    accounts: [
      {
        id: uuid(2),
        lender: "Safe Bank",
        type: "CARD",
        status: "ACTIVE",
        ownership: "INDIVIDUAL",
        secured: false,
        recognised: true,
        openedOn: new Date("2022-01-01T00:00:00Z"),
        reportedOn: reportDate,
        limitPaise: 10000000n,
        balancePaise: 1000000n, // 10% utilisation (< 30%)
        overduePaise: 0n,
        payments: [{ period: new Date("2026-11-01T00:00:00Z"), dpd: 0 }],
      },
    ],
    enquiries: [
      ...hardDates.map((d, i) => ({
        id: uuid(100 + i),
        kind: "HARD" as const,
        lender: `Lender ${i}`,
        madeOn: new Date(d + "T00:00:00Z"),
      })),
      ...softDates.map((d, i) => ({
        id: uuid(200 + i),
        kind: "SOFT" as const,
        lender: `Soft ${i}`,
        madeOn: new Date(d + "T00:00:00Z"),
      })),
    ],
  };
}

describe("buildReadiness", () => {
  it("evaluates Rahul across all five gates and computes minimum repayment to reach 30%", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const res = buildReadiness({ analysis, snapshot: snap });

    expect(res.readinessVersion).toBe(readinessVersion);
    expect(res.reportDate).toBe("2026-12-22");
    expect(res.overallStatus).toBe("NOT_YET");
    expect(res.earliestPossibleDate).toBeNull();
    expect(res.note).toMatch(/lenders set their own/i);
    expect(res.note).toMatch(/not an approval check/i);

    const byId = Object.fromEntries(res.gates.map((g) => [g.id, g]));
    expect(byId.NO_CURRENT_OVERDUE.status).toBe("READY");
    expect(byId.UTILISATION_UNDER_30.status).toBe("NOT_YET");
    // Strictly under 30%: maxBalance = ceil(30 * 10000000 / 100) - 1 = 2999999 -> minRepay = 5000001 (₹50,000.01)
    expect(byId.UTILISATION_UNDER_30.repaymentTo30Paise).toBe("5000001");
    expect(byId.UTILISATION_UNDER_30.evidence).toContain("₹50,000.01");
    expect(byId.ENQUIRIES_UNDER_THRESHOLD.status).toBe("READY");
    expect(byId.NO_UNVERIFIED_ACCOUNTS.status).toBe("READY");
    expect(byId.FOIR_COMFORTABLE.status).toBe("NEEDS_INPUT");

    // Deterministic across repeated calls
    expect(buildReadiness({ analysis, snapshot: snap })).toEqual(res);
  });

  it("marks Rahul's FOIR gate READY when a comfortable FOIR result is supplied", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const foir = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "400000",
      proposedEmiPaise: "2000000",
    });
    const res = buildReadiness({ analysis, snapshot: snap, foir });
    const foirGate = res.gates.find((g) => g.id === "FOIR_COMFORTABLE");
    expect(foirGate?.status).toBe("READY");
    expect(foirGate?.evidence).toContain("24%");
  });

  it("marks FOIR_COMFORTABLE NOT_YET when stretched or high, and NEEDS_INPUT on zero income", () => {
    const snap = demoSnapshot("rahul-v1");
    const analysis = analyseReport(snap);
    const stretched = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "4500000",
      proposedEmiPaise: "0",
    });
    expect(
      buildReadiness({ analysis, snapshot: snap, foir: stretched }).gates.find(
        (g) => g.id === "FOIR_COMFORTABLE",
      )?.status,
    ).toBe("NOT_YET");

    const zeroInc = calculateFoir({
      grossMonthlyIncomePaise: "0",
      existingObligationsPaise: "1000000",
      proposedEmiPaise: "0",
    });
    expect(
      buildReadiness({ analysis, snapshot: snap, foir: zeroInc }).gates.find(
        (g) => g.id === "FOIR_COMFORTABLE",
      )?.status,
    ).toBe("NEEDS_INPUT");
  });

  it("puts Priya into VERIFY_FIRST overall without implying fraud", () => {
    const snap = demoSnapshot("priya-v1");
    const analysis = analyseReport(snap);
    const res = buildReadiness({ analysis, snapshot: snap });

    expect(res.overallStatus).toBe("VERIFY_FIRST");
    expect(res.earliestPossibleDate).toBeNull();
    const byId = Object.fromEntries(res.gates.map((g) => [g.id, g]));
    expect(byId.NO_CURRENT_OVERDUE.status).toBe("NOT_YET");
    expect(byId.NO_CURRENT_OVERDUE.evidence).toContain("25,000");
    expect(byId.UTILISATION_UNDER_30.status).toBe("NEEDS_INPUT");
    expect(byId.NO_UNVERIFIED_ACCOUNTS.status).toBe("VERIFY_FIRST");
    expect(byId.NO_UNVERIFIED_ACCOUNTS.evidence).toContain("Hill Finance");
    expect(
      byId.NO_UNVERIFIED_ACCOUNTS.evidence +
        " " +
        byId.NO_UNVERIFIED_ACCOUNTS.nextStep,
    ).not.toMatch(/fraud|repay/i);
  });

  it("never invents values for Sneha (no accounts)", () => {
    const snap = demoSnapshot("sneha-v1");
    const analysis = analyseReport(snap);
    const res = buildReadiness({ analysis, snapshot: snap });

    expect(res.overallStatus).toBe("NEEDS_INPUT");
    expect(res.earliestPossibleDate).toBeNull();
    const byId = Object.fromEntries(res.gates.map((g) => [g.id, g]));
    expect(byId.NO_CURRENT_OVERDUE.status).toBe("NEEDS_INPUT");
    expect(byId.UTILISATION_UNDER_30.status).toBe("NEEDS_INPUT");
    expect(byId.UTILISATION_UNDER_30.repaymentTo30Paise).toBeNull();
    expect(byId.NO_UNVERIFIED_ACCOUNTS.status).toBe("NEEDS_INPUT");
    expect(byId.FOIR_COMFORTABLE.status).toBe("NEEDS_INPUT");
    expect(byId.ENQUIRIES_UNDER_THRESHOLD.status).toBe("READY");
  });

  it("rounds minimum repayment to 30% up on non-exact card limits and handles exact 30% boundary", () => {
    const reportDate = new Date("2026-12-22T00:00:00Z");
    const nonExact: Snapshot = {
      id: uuid(10),
      source: "DEMO",
      reportDate,
      accounts: [
        {
          id: uuid(11),
          lender: "Edge Bank",
          type: "CARD",
          status: "ACTIVE",
          ownership: "INDIVIDUAL",
          secured: false,
          recognised: true,
          openedOn: new Date("2022-01-01T00:00:00Z"),
          reportedOn: reportDate,
          limitPaise: 10001n, // 30% = 3000.3 -> floor 3000
          balancePaise: 5000n, // ceil(5000 - 3000.3) = 2000
          overduePaise: 0n,
          payments: [],
        },
      ],
      enquiries: [],
    };
    const r1 = buildReadiness({
      analysis: analyseReport(nonExact),
      snapshot: nonExact,
    });
    expect(
      r1.gates.find((g) => g.id === "UTILISATION_UNDER_30")?.repaymentTo30Paise,
    ).toBe("2000");

    // Exact 30.00% -> NOT_YET (utilisation < 30% is strict LOW band), needs 1 paisa to go under
    const exact30: Snapshot = {
      ...nonExact,
      accounts: [
        { ...nonExact.accounts[0], limitPaise: 10000n, balancePaise: 3000n },
      ],
    };
    const r2 = buildReadiness({
      analysis: analyseReport(exact30),
      snapshot: exact30,
    });
    const gate = r2.gates.find((g) => g.id === "UTILISATION_UNDER_30");
    expect(gate?.status).toBe("NOT_YET");
    expect(gate?.repaymentTo30Paise).toBe("1");
  });

  it("produces a repayment verified strictly LOW via simulateRepayment while one paisa less is not LOW", () => {
    for (const [limit, balance] of [
      [10000000n, 8000000n], // Rahul: ₹1L limit, ₹80k balance
      [10001n, 5000n], // non-exact limit
      [10000n, 3000n], // exact 30.00%
    ] as const) {
      const reportDate = new Date("2026-12-22T00:00:00Z");
      const snap: Snapshot = {
        id: uuid(30),
        source: "DEMO",
        reportDate,
        accounts: [
          {
            id: uuid(31),
            lender: "Verify Bank",
            type: "CARD",
            status: "ACTIVE",
            ownership: "INDIVIDUAL",
            secured: false,
            recognised: true,
            openedOn: new Date("2022-01-01T00:00:00Z"),
            reportedOn: reportDate,
            limitPaise: limit,
            balancePaise: balance,
            overduePaise: 0n,
            payments: [],
          },
        ],
        enquiries: [],
      };
      const res = buildReadiness({
        analysis: analyseReport(snap),
        snapshot: snap,
      });
      const minRepay = res.gates.find(
        (g) => g.id === "UTILISATION_UNDER_30",
      )!.repaymentTo30Paise!;
      const repayBig = BigInt(minRepay);

      // Apply exact suggested repayment through simulateRepayment
      const simAtMin = simulateRepayment(snap, {
        reportId: snap.id,
        accountId: snap.accounts[0].id,
        repaymentPaise: minRepay,
      });
      expect(simAtMin.simulated).toBe(true);
      const afterMinBand = calculateUtilisation([
        { ...snap.accounts[0], balancePaise: balance - repayBig },
      ]).overallBand;
      expect(afterMinBand).toBe("LOW");

      // One paisa less must NOT be LOW
      const afterOneLessBand = calculateUtilisation([
        { ...snap.accounts[0], balancePaise: balance - (repayBig - 1n) },
      ]).overallBand;
      expect(afterOneLessBand).not.toBe("LOW");
      if (repayBig > 1n) {
        const simOneLess = simulateRepayment(snap, {
          reportId: snap.id,
          accountId: snap.accounts[0].id,
          repaymentPaise: (repayBig - 1n).toString(),
        });
        expect(simOneLess.after.overallPct).toBeGreaterThanOrEqual(30);
      }
    }
  });

  it("walks month-end clamping correctly when computing earliest enquiry drop-off date", () => {
    // 4 hard enquiries; oldest is 2026-08-31. On 2027-02-28 cutoff is 2026-08-28 (still inside window).
    // On 2027-03-01 cutoff is 2026-09-01 (>= 2026-08-31), so count drops to 3.
    const snap = makeEnquirySnapshot("2026-12-22", [
      "2026-08-31",
      "2026-09-15",
      "2026-10-01",
      "2026-11-01",
    ]);
    const analysis = analyseReport(snap);
    const foir = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "0",
      proposedEmiPaise: "1000000",
    });
    const res = buildReadiness({ analysis, snapshot: snap, foir });
    const enqGate = res.gates.find((g) => g.id === "ENQUIRIES_UNDER_THRESHOLD");
    expect(enqGate?.status).toBe("NOT_YET");
    expect(enqGate?.readyOnDate).toBe("2027-03-01");
    expect(res.overallStatus).toBe("NOT_YET");
    expect(res.earliestPossibleDate).toBe("2027-03-01");

    // With 5 hard enquiries, the 2nd oldest (2026-09-15) must exit -> 2027-03-15
    const five = makeEnquirySnapshot("2026-12-22", [
      "2026-08-31",
      "2026-09-15",
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
    const res5 = buildReadiness({
      analysis: analyseReport(five),
      snapshot: five,
      foir,
    });
    expect(
      res5.gates.find((g) => g.id === "ENQUIRIES_UNDER_THRESHOLD")?.readyOnDate,
    ).toBe("2027-03-15");
    expect(res5.earliestPossibleDate).toBe("2027-03-15");
  });

  it("handles leap-year February clamping cleanly (2028-02-29)", () => {
    const snap = makeEnquirySnapshot("2027-12-22", [
      "2027-08-30",
      "2027-09-10",
      "2027-10-10",
      "2027-11-10",
    ]);
    const analysis = analyseReport(snap);
    const res = buildReadiness({ analysis, snapshot: snap });
    // On 2028-02-29 cutoff is 2027-08-29 (still inside). On 2028-03-01 cutoff is 2027-09-01 (exits).
    expect(
      res.gates.find((g) => g.id === "ENQUIRIES_UNDER_THRESHOLD")?.readyOnDate,
    ).toBe("2028-03-01");
  });

  it("returns NEEDS_INPUT for unknown overdue or unknown recognition", () => {
    const reportDate = new Date("2026-12-22T00:00:00Z");
    const snap: Snapshot = {
      id: uuid(20),
      source: "DEMO",
      reportDate,
      accounts: [
        {
          id: uuid(21),
          lender: "Fog Bank",
          type: "CARD",
          status: "ACTIVE",
          ownership: "INDIVIDUAL",
          secured: false,
          recognised: null,
          openedOn: null,
          reportedOn: reportDate,
          limitPaise: 10000000n,
          balancePaise: 1000000n,
          overduePaise: null,
          payments: [],
        },
      ],
      enquiries: [],
    };
    const res = buildReadiness({
      analysis: analyseReport(snap),
      snapshot: snap,
    });
    const byId = Object.fromEntries(res.gates.map((g) => [g.id, g]));
    expect(byId.NO_CURRENT_OVERDUE.status).toBe("NEEDS_INPUT");
    expect(byId.NO_UNVERIFIED_ACCOUNTS.status).toBe("NEEDS_INPUT");
    expect(byId.UTILISATION_UNDER_30.status).toBe("NEEDS_INPUT");
  });

  it("returns overall READY when all five gates are satisfied", () => {
    const snap = makeEnquirySnapshot("2026-12-22", ["2026-10-01"]);
    const foir = calculateFoir({
      grossMonthlyIncomePaise: "10000000",
      existingObligationsPaise: "1000000",
      proposedEmiPaise: "1500000",
    });
    const res = buildReadiness({
      analysis: analyseReport(snap),
      snapshot: snap,
      foir,
    });
    expect(res.overallStatus).toBe("READY");
    expect(res.earliestPossibleDate).toBeNull();
  });

  it("rejects mismatched analysis and snapshot IDs or dates", () => {
    const rahul = demoSnapshot("rahul-v1");
    const priya = demoSnapshot("priya-v1");
    expect(() =>
      buildReadiness({ analysis: analyseReport(rahul), snapshot: priya }),
    ).toThrow("INVALID_REPORT");
    const wrongDate = { ...rahul, reportDate: new Date("2026-12-21T00:00:00Z") };
    expect(() =>
      buildReadiness({ analysis: analyseReport(rahul), snapshot: wrongDate }),
    ).toThrow("INVALID_REPORT");
  });
});
