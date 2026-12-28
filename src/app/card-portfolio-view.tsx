"use client";
import { useState } from "react";
import { CreditCard, Calculator, ShieldCheck } from "lucide-react";
import type { AllocationResult } from "@/lib/allocate-repayment";
import { classifyCardPortfolio } from "@/lib/card-portfolio";
import { parseRupees } from "@/lib/experience";
import { api, money, RequestError, type Story } from "./format";

const APR_BY_LENDER: Readonly<Record<string, number>> = {
  "Card A": 4200,
  "Card B": 3600,
  "Card C": 4000,
};

function fmtBps(bps: number | null) {
  return bps === null ? "Unavailable" : `${(bps / 100).toFixed(2)}%`;
}

function bandClass(band: string) {
  if (band === "LOW") return "severity READY";
  if (band === "MODERATE") return "severity MEDIUM";
  return "severity HIGH";
}

export function CardPortfolioView({
  story,
  expired,
  onCompared,
}: {
  story: Story;
  expired: () => void;
  onCompared: () => void;
}) {
  const cardAccounts = story.report.accounts.filter((a) => a.type === "CARD");
  const nameById = Object.fromEntries(cardAccounts.map((a) => [a.id, a.lender]));
  const portfolio = classifyCardPortfolio(
    cardAccounts.map((a) => ({
      id: a.id,
      limitPaise: a.limitPaise,
      balancePaise: a.balancePaise,
      status:
        a.status === "ACTIVE"
          ? ("OPEN" as const)
          : a.status === "CLOSED"
            ? ("CLOSED" as const)
            : ("SETTLED" as const),
      recognised: a.recognised,
      aprBps:
        story.person.profileId === "priya-cards-v1"
          ? (APR_BY_LENDER[a.lender] ?? null)
          : null,
    })),
  );
  const totalBalance = portfolio.eligible.reduce(
    (sum, c) => sum + BigInt(c.balancePaise),
    0n,
  );
  const maxRupees = Math.max(1000, Math.ceil(Number(totalBalance) / 100));

  const [budget, setBudget] = useState("60000");
  const [result, setResult] = useState<AllocationResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const trimmed = budget.trim();
    const paise =
      trimmed === "0" || trimmed === "0.00" ? "0" : parseRupees(trimmed);
    if (paise === null) {
      setError("Enter a non-negative rupee amount (up to 2 decimal places).");
      return;
    }
    setBusy(true);
    try {
      const res = await api<AllocationResult>(
        `analyses/${story.analysis.id}/card-allocation`,
        { budgetPaise: paise },
      );
      setResult(res);
      onCompared();
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) expired();
      else setError("Couldn’t compare strategies. Check the budget and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="surface">
        <div className="split" style={{ flexWrap: "wrap" }}>
          <div className="line">
            <CreditCard aria-hidden="true" />
            <h2>Card portfolio &amp; allocation</h2>
          </div>
          <span className="severity">
            Synthetic profile · {story.person.name} · {portfolio.ruleVersion}
          </span>
        </div>
        <p>
          Overall eligible utilisation:{" "}
          <strong>{fmtBps(portfolio.overallUtilisationBps)}</strong>. Overall
          utilisation depends only on the total repaid — allocation changes
          per-card hot spots and approximate interest cost.
        </p>

        <h3 style={{ marginTop: 18 }}>Eligible cards</h3>
        {portfolio.eligible.length === 0 ? (
          <p>No eligible open cards with known limits and balances.</p>
        ) : (
          <ul className="readiness-list">
            {portfolio.eligible.map((c) => {
              const pctVal = Math.min(c.utilisationBps / 100, 100);
              const apr =
                story.person.profileId === "priya-cards-v1"
                  ? APR_BY_LENDER[nameById[c.id]]
                  : undefined;
              return (
                <li key={c.id} className="readiness-item">
                  <div className="split" style={{ flexWrap: "wrap" }}>
                    <strong>
                      {nameById[c.id] ?? c.id}
                      {apr ? ` · ${(apr / 100).toFixed(0)}% APR (demo)` : ""}
                    </strong>
                    <span className={bandClass(c.band)}>
                      {fmtBps(c.utilisationBps)} · {c.band.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p>
                    {money(c.balancePaise)} of {money(c.limitPaise)} limit
                  </p>
                  <div className="bar" aria-hidden="true">
                    <i style={{ width: `${pctVal}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {portfolio.excluded.length > 0 && (
          <>
            <h3 style={{ marginTop: 18 }}>Excluded cards</h3>
            <ul className="plain-list">
              {portfolio.excluded.map((e) => (
                <li key={e.id}>
                  <strong>{nameById[e.id] ?? e.id}:</strong>{" "}
                  {e.reason.replaceAll("_", " ").toLowerCase()}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <form className="surface" onSubmit={run}>
        <h3>Compare repayment strategies</h3>
        <label htmlFor="alloc-budget">Monthly repayment budget (₹)</label>
        <input
          id="alloc-budget"
          inputMode="decimal"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
        />
        <input
          type="range"
          aria-label="Adjust repayment budget slider"
          min={0}
          max={maxRupees}
          step={1000}
          value={Math.min(maxRupees, Math.max(0, Number(budget) || 0))}
          onChange={(e) => setBudget(e.target.value)}
          style={{ marginTop: 10 }}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Comparing…" : "Compare strategies"}
        </button>
      </form>

      {result && (
        <section className="surface" aria-live="polite">
          <div className="split" style={{ flexWrap: "wrap" }}>
            <h3>Strategy comparison</h3>
            <span className="severity">{result.ruleVersion}</span>
          </div>
          <p>
            Takeaway: both strategies produce the same overall utilisation when
            spending the same total, while targeting different card hot spots
            and interest rates.
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 16,
              marginTop: 16,
            }}
          >
            {result.strategies.map((s) => (
              <div key={s.strategy} className="readiness-item">
                <div className="split" style={{ flexWrap: "wrap" }}>
                  <strong>{s.strategy.replaceAll("_", " ")}</strong>
                  <span
                    className={
                      s.available
                        ? s.reachesUnder30
                          ? "severity READY"
                          : "severity MEDIUM"
                        : "severity"
                    }
                  >
                    {!s.available
                      ? "Unavailable"
                      : s.reachesUnder30
                        ? "Under 30%"
                        : "Above 30%"}
                  </span>
                </div>
                {s.available ? (
                  <>
                    <p>
                      Spent: {money(s.totalPaymentPaise)} · Overall after:{" "}
                      {fmtBps(s.overallUtilisationBps)}
                    </p>
                    <p>
                      Min budget for &lt;30%:{" "}
                      {money(s.minimumBudgetToReachUnder30Paise)}
                    </p>
                    {s.approxMonthlyInterestSavedPaise !== null && (
                      <p>
                        Approx. monthly interest saved:{" "}
                        {money(s.approxMonthlyInterestSavedPaise)}
                      </p>
                    )}
                    <ul className="plain-list">
                      {s.payments.map((p) => (
                        <li key={p.id}>
                          <strong>{nameById[p.id] ?? p.id}:</strong> pay{" "}
                          {money(p.paymentPaise)} → {money(p.balanceAfterPaise)}{" "}
                          ({fmtBps(p.utilisationBps)}, {p.band})
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>{s.note}</p>
                )}
                <p className="evidence">{s.note}</p>
              </div>
            ))}
          </div>

          <div className="notice" style={{ marginTop: 16 }}>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>{result.timingTip}</span>
          </div>

          <details className="maths-drawer">
            <summary>
              <Calculator size={14} aria-hidden="true" />
              Show the maths
            </summary>
            <div className="maths-body">
              <p>
                <strong>Formula:</strong> HOT_SPOTS_FIRST brings cards above 70%
                down first, then continues highest-ratio-first toward strictly
                under 30%. COST_FIRST pays highest APR descending.
              </p>
              <p>
                <strong>Inputs:</strong> {portfolio.eligible.length} eligible
                card(s), budget {money(result.strategies[0].totalPaymentPaise)}{" "}
                spent.
              </p>
              <p>
                <strong>Exclusions:</strong> {result.excluded.length} excluded
                card(s) listed above.
              </p>
              <p className="maths-meta">Rule version {result.ruleVersion}</p>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
