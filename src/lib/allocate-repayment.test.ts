import { describe, expect, it } from "vitest";
import { allocateRepayment } from "./allocate-repayment";
import { classifyCardPortfolio } from "./card-portfolio";
import { calculateUtilisation } from "./utilisation";

const cards = [
  { id: "a", limitPaise: "15000000", balancePaise: "12000000", status: "OPEN" as const, aprBps: 4200 },
  { id: "b", limitPaise: "20000000", balancePaise: "2000000", status: "OPEN" as const, aprBps: 3600 },
  { id: "c", limitPaise: "5000000", balancePaise: "4900000", status: "OPEN" as const, aprBps: 4000 },
  { id: "d", limitPaise: "8000000", balancePaise: "0", status: "CLOSED" as const },
  { id: "e", limitPaise: null, balancePaise: "1500000", status: "OPEN" as const },
];

describe("card-portfolio-v1", () => {
  it("classifies eligible, over-limit, closed, zero/missing limit and unknown recognition", () => {
    const res = classifyCardPortfolio([
      ...cards,
      { id: "f", limitPaise: "0", balancePaise: "100", status: "OPEN" as const },
      { id: "g", limitPaise: "100000", balancePaise: null, status: "OPEN" as const },
      { id: "h", limitPaise: "100000", balancePaise: "120000", status: "OPEN" as const },
      { id: "i", limitPaise: "100000", balancePaise: "10000", status: "OPEN" as const, recognised: false },
      { id: "j", limitPaise: "100000", balancePaise: "10000", status: "OPEN" as const, recognised: null },
    ]);
    expect(res.eligible.find((x) => x.id === "h")?.band).toBe("OVER_LIMIT");
    expect(res.excluded.map((x) => [x.id, x.reason])).toEqual([
      ["d", "CLOSED"],
      ["e", "LIMIT_UNAVAILABLE"],
      ["f", "ZERO_LIMIT"],
      ["g", "BALANCE_UNAVAILABLE"],
      ["i", "UNRECOGNISED"],
      ["j", "UNKNOWN_RECOGNITION"],
    ]);
  });
});

describe("allocate-v1", () => {
  it("shows hot spots under moderate portfolio utilisation and deterministic strategies", () => {
    const result = allocateRepayment({ cards, budgetPaise: "3000000" });
    expect(result.ruleVersion).toBe("allocate-v1");
    expect(result.excluded.map((x) => x.id)).toEqual(["d", "e"]);
    expect(result.strategies[0].totalPaymentPaise).toBe("3000000");
    expect(result.strategies[1].available).toBe(true);
    expect(result.strategies[1].totalPaymentPaise).toBe("3000000");
    // Shuffled order gives identical output
    expect(allocateRepayment({ cards: [...cards].reverse(), budgetPaise: "3000000" })).toEqual(result);
  });

  it("disables COST_FIRST without fabricating payments when any eligible card lacks APR", () => {
    const missingApr = cards.map((c) => (c.id === "b" ? { ...c, aprBps: null } : c));
    const result = allocateRepayment({ cards: missingApr, budgetPaise: "3000000" });
    expect(result.strategies[0].available).toBe(true);
    expect(result.strategies[1].available).toBe(false);
    expect(result.strategies[1].payments).toEqual([]);
    expect(result.strategies[1].totalPaymentPaise).toBe("0");
    expect(result.strategies[1].approxMonthlyInterestSavedPaise).toBeNull();
  });

  it("handles zero budget, oversized budget, single eligible card and no eligible cards", () => {
    const zero = allocateRepayment({ cards, budgetPaise: "0" });
    expect(zero.strategies[0].totalPaymentPaise).toBe("0");
    expect(zero.strategies[0].reachesUnder30).toBe(false);

    const huge = allocateRepayment({ cards, budgetPaise: "999999999" });
    for (const s of huge.strategies) {
      expect(s.totalPaymentPaise).toBe("18900000");
      expect(s.overallUtilisationBps).toBe(0);
      expect(s.reachesUnder30).toBe(true);
      expect(s.payments.every((p) => p.balanceAfterPaise === "0")).toBe(true);
    }

    const single = allocateRepayment({ cards: [cards[0]], budgetPaise: "100000" });
    expect(single.strategies[0].totalPaymentPaise).toBe("100000");

    const none = allocateRepayment({ cards: [cards[3], cards[4]], budgetPaise: "100000" });
    expect(none.strategies[0].overallUtilisationBps).toBeNull();
    expect(none.strategies[0].minimumBudgetToReachUnder30Paise).toBe("0");
    expect(none.strategies[1].available).toBe(false);
  });

  it("enforces strict <30% boundary on minimumBudgetToReachUnder30Paise", () => {
    const oneCard = [{ id: "only", limitPaise: "10000000", balancePaise: "8000000", status: "OPEN" as const, aprBps: 3600 }];
    const under = allocateRepayment({ cards: oneCard, budgetPaise: "5000001" });
    expect(under.strategies[0].minimumBudgetToReachUnder30Paise).toBe("5000001");
    expect(under.strategies[0].reachesUnder30).toBe(true);
    expect(under.strategies[0].payments[0].band).toBe("LOW");

    const exact30 = allocateRepayment({ cards: oneCard, budgetPaise: "5000000" });
    expect(exact30.strategies[0].reachesUnder30).toBe(false);
    expect(exact30.strategies[0].payments[0].band).toBe("MODERATE");
  });

  it("satisfies deterministic property invariants across 80 generated portfolios", () => {
    let seed = 4219;
    const rand = (max: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % max;
    };
    for (let i = 0; i < 80; i++) {
      const count = 1 + rand(5);
      const sample = Array.from({ length: count }, (_, j) => ({
        id: `c${j}`,
        limitPaise: String((1 + rand(50)) * 100000),
        balancePaise: String(rand(60) * 100000),
        status: "OPEN" as const,
        recognised: true,
        aprBps: 1800 + rand(2800),
      }));
      const totalBal = sample.reduce((n, c) => n + BigInt(c.balancePaise), 0n);
      const budget = BigInt(rand(600)) * 100000n;
      const res = allocateRepayment({ cards: sample, budgetPaise: budget.toString() });
      const [hot, cost] = res.strategies;
      for (const s of res.strategies) {
        const spent = BigInt(s.totalPaymentPaise);
        expect(spent).toBeLessThanOrEqual(budget);
        if (budget <= totalBal) expect(spent).toBe(budget);
        for (const p of s.payments) {
          const orig = BigInt(sample.find((c) => c.id === p.id)!.balancePaise);
          expect(BigInt(p.paymentPaise)).toBeLessThanOrEqual(orig);
          expect(BigInt(p.balanceAfterPaise)).toBe(orig - BigInt(p.paymentPaise));
        }
      }
      // Overall utilisation depends only on total repaid, not allocation strategy.
      expect(hot.overallUtilisationBps).toBe(cost.overallUtilisationBps);

      // Re-run suggested HOT_SPOTS_FIRST balances through existing utilisation.ts engine.
      const utilAfter = calculateUtilisation(
        sample.map((c) => ({
          id: c.id,
          type: "CARD" as const,
          status: "ACTIVE" as const,
          ownership: "INDIVIDUAL" as const,
          recognised: true,
          limitPaise: BigInt(c.limitPaise),
          balancePaise: BigInt(hot.payments.find((p) => p.id === c.id)!.balanceAfterPaise),
        })),
      );
      if (hot.reachesUnder30) expect(utilAfter.overallBand).toBe("LOW");
      else expect(utilAfter.overallBand).not.toBe("LOW");
    }
  });
});
