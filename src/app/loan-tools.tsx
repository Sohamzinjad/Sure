"use client";
import { useState } from "react";
import { Calculator, Copy, Download, ShieldCheck } from "lucide-react";
import { prefillObligationsFromReport, type FoirResult } from "@/lib/foir";
import type { LtvResult } from "@/lib/ltv";
import type { LoanSavingsResult } from "@/lib/loan-savings";
import type { NegotiationPackResult } from "@/lib/negotiation-pack";
import { parseRupees } from "@/lib/experience";
import {
  buildFoirMaths,
  buildLoanSavingsMaths,
  buildLtvMaths,
} from "@/lib/math-explanations";
import { MathsDrawer } from "./maths-drawer";
import { api, money, pct, RequestError, type Story } from "./format";

type SubTool = "FOIR" | "LTV" | "Savings" | "Negotiation";
const subTools: SubTool[] = ["FOIR", "LTV", "Savings", "Negotiation"];

function parseNonNegativeRupees(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "0" || trimmed === "0.0" || trimmed === "0.00") return "0";
  return parseRupees(trimmed);
}

function rupeesFromPaise(paise: string): string {
  const v = BigInt(paise);
  const frac = v % 100n;
  return (v / 100n).toString() + (frac ? "." + String(frac).padStart(2, "0") : "");
}

function SavingsChart({
  data,
  mode,
}: {
  data: LoanSavingsResult["schedule"];
  mode: "balance" | "interest";
}) {
  const width = 560;
  const height = 220;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxMonth = Math.max(1, data.at(-1)?.month ?? 1);
  const getCur = (d: LoanSavingsResult["schedule"][number]) =>
    Number(
      mode === "balance"
        ? d.currentBalancePaise
        : d.currentCumulativeInterestPaise,
    ) / 100;
  const getNew = (d: LoanSavingsResult["schedule"][number]) =>
    Number(
      mode === "balance" ? d.newBalancePaise : d.newCumulativeInterestPaise,
    ) / 100;
  const maxVal = Math.max(1, ...data.flatMap((d) => [getCur(d), getNew(d)]));
  const x = (m: number) => padL + (m / maxMonth) * plotW;
  const y = (v: number) => padT + plotH - (v / maxVal) * plotH;
  const curLine = data.map((d) => `${x(d.month).toFixed(1)},${y(getCur(d)).toFixed(1)}`).join(" ");
  const newLine = data.map((d) => `${x(d.month).toFixed(1)},${y(getNew(d)).toFixed(1)}`).join(" ");
  const label =
    mode === "balance"
      ? "Remaining balance over time: current rate versus new rate"
      : "Cumulative interest paid over time: current rate versus new rate";
  return (
    <figure className="chartbox">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={label}
        className="savings-svg"
      >
        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#839c90" />
        <line
          x1={padL}
          y1={padT + plotH}
          x2={padL + plotW}
          y2={padT + plotH}
          stroke="#839c90"
        />
        <text x={padL - 8} y={padT + 8} textAnchor="end" fontSize="11" fill="#51665e">
          ₹{(maxVal / 100000).toFixed(0)}L
        </text>
        <text x={padL - 8} y={padT + plotH} textAnchor="end" fontSize="11" fill="#51665e">
          ₹0
        </text>
        <text x={padL} y={height - 10} fontSize="11" fill="#51665e">
          0 mo
        </text>
        <text x={padL + plotW} y={height - 10} textAnchor="end" fontSize="11" fill="#51665e">
          {maxMonth} mo
        </text>
        <polyline
          fill="none"
          stroke="#952f16"
          strokeWidth="2.5"
          strokeDasharray="6 4"
          points={curLine}
        />
        <polyline fill="none" stroke="#08624e" strokeWidth="2.8" points={newLine} />
      </svg>
      <figcaption className="chartlegend">
        <span>
          <i className="swatch cur" /> Current rate (dashed)
        </span>
        <span>
          <i className="swatch new" /> New rate (solid)
        </span>
      </figcaption>
    </figure>
  );
}

export function LoanTools({
  story,
  expired,
  onEvent,
}: {
  story: Story;
  expired: () => void;
  onEvent: (
    name:
      | "foir_calculated"
      | "ltv_calculated"
      | "savings_simulated"
      | "negotiation_pack_generated",
  ) => void;
}) {
  const [sub, setSub] = useState<SubTool>("FOIR");
  const prefill = prefillObligationsFromReport(
    story.report.accounts.map((a) => ({
      ...a,
      balancePaise: a.balancePaise === null ? null : BigInt(a.balancePaise),
    })),
  );
  const recognisedLoan = story.report.accounts.find(
    (a) =>
      a.type !== "CARD" &&
      a.status === "ACTIVE" &&
      a.ownership === "INDIVIDUAL" &&
      a.recognised === true &&
      a.balancePaise !== null,
  );
  const defaultPrincipal = recognisedLoan?.balancePaise
    ? rupeesFromPaise(recognisedLoan.balancePaise)
    : "5000000";

  // FOIR state
  const [income, setIncome] = useState("100000");
  const [existing, setExisting] = useState(
    rupeesFromPaise(prefill.estimatedCardMinimumsPaise),
  );
  const [proposed, setProposed] = useState("20000");
  const [foirRes, setFoirRes] = useState<FoirResult | null>(null);
  const [foirErr, setFoirErr] = useState("");
  const [foirBusy, setFoirBusy] = useState(false);

  // LTV state
  const [propVal, setPropVal] = useState(
    recognisedLoan ? "6500000" : "4000000",
  );
  const [ltvMode, setLtvMode] = useState<"loan" | "down">("loan");
  const [ltvAmount, setLtvAmount] = useState(
    recognisedLoan?.balancePaise
      ? rupeesFromPaise(recognisedLoan.balancePaise)
      : "3000000",
  );
  const [ltvRes, setLtvRes] = useState<LtvResult | null>(null);
  const [ltvErr, setLtvErr] = useState("");
  const [ltvBusy, setLtvBusy] = useState(false);

  // Savings state
  const [principal, setPrincipal] = useState(defaultPrincipal);
  const [curRate, setCurRate] = useState("9");
  const [months, setMonths] = useState("240");
  const [newRate, setNewRate] = useState("8.5");
  const [fees, setFees] = useState("25000");
  const [chartMode, setChartMode] = useState<"balance" | "interest">("balance");
  const [savRes, setSavRes] = useState<LoanSavingsResult | null>(null);
  const [savErr, setSavErr] = useState("");
  const [savBusy, setSavBusy] = useState(false);

  // Negotiation pack state
  const [negBank, setNegBank] = useState("");
  const [negRes, setNegRes] = useState<NegotiationPackResult | null>(null);
  const [negErr, setNegErr] = useState("");
  const [negBusy, setNegBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function runFoir(e: React.FormEvent) {
    e.preventDefault();
    setFoirErr("");
    const inc = parseNonNegativeRupees(income);
    const ex = parseNonNegativeRupees(existing);
    const pr = parseNonNegativeRupees(proposed);
    if (inc === null || ex === null || pr === null) {
      setFoirErr("Enter valid non-negative rupee amounts (up to 2 decimals).");
      return;
    }
    setFoirBusy(true);
    try {
      const res = await api<FoirResult>("tools/foir", {
        grossMonthlyIncomePaise: inc,
        existingObligationsPaise: ex,
        proposedEmiPaise: pr,
      });
      setFoirRes(res);
      onEvent("foir_calculated");
    } catch {
      setFoirErr("Couldn’t calculate FOIR. Check the amounts and retry.");
    } finally {
      setFoirBusy(false);
    }
  }

  async function runLtv(e: React.FormEvent) {
    e.preventDefault();
    setLtvErr("");
    const pv = parseNonNegativeRupees(propVal);
    const amt = parseNonNegativeRupees(ltvAmount);
    if (pv === null || amt === null) {
      setLtvErr("Enter valid non-negative rupee amounts (up to 2 decimals).");
      return;
    }
    if (ltvMode === "down" && BigInt(amt) > BigInt(pv)) {
      setLtvErr("Down payment cannot exceed property value.");
      return;
    }
    setLtvBusy(true);
    try {
      const body =
        ltvMode === "loan"
          ? { propertyValuePaise: pv, loanAmountPaise: amt }
          : { propertyValuePaise: pv, downPaymentPaise: amt };
      const res = await api<LtvResult>("tools/ltv", body);
      setLtvRes(res);
      onEvent("ltv_calculated");
    } catch {
      setLtvErr("Couldn’t calculate LTV. Check the amounts and retry.");
    } finally {
      setLtvBusy(false);
    }
  }

  async function runSavings(e: React.FormEvent) {
    e.preventDefault();
    setSavErr("");
    const p = parseRupees(principal);
    const f = parseNonNegativeRupees(fees);
    const cr = Number(curRate);
    const nr = Number(newRate);
    const m = Number(months);
    if (
      !p ||
      f === null ||
      !Number.isFinite(cr) ||
      cr < 0 ||
      cr > 50 ||
      !Number.isFinite(nr) ||
      nr < 0 ||
      nr > 50 ||
      !Number.isInteger(m) ||
      m < 1 ||
      m > 600
    ) {
      setSavErr(
        "Enter a positive principal, rates between 0% and 50%, tenure 1–600 months, and non-negative fees.",
      );
      return;
    }
    setSavBusy(true);
    try {
      const res = await api<LoanSavingsResult>("tools/loan-savings", {
        principalPaise: p,
        currentAnnualRatePct: cr,
        remainingMonths: m,
        newAnnualRatePct: nr,
        feesPaise: f,
      });
      setSavRes(res);
      onEvent("savings_simulated");
    } catch {
      setSavErr("Couldn’t simulate savings. Check the inputs and retry.");
    } finally {
      setSavBusy(false);
    }
  }

  async function runNegotiation(e: React.FormEvent) {
    e.preventDefault();
    setNegErr("");
    setCopied(false);
    const p = parseRupees(principal);
    const f = parseNonNegativeRupees(fees);
    const cr = Number(curRate);
    const m = Number(months);
    if (
      !p ||
      f === null ||
      !Number.isFinite(cr) ||
      cr < 0 ||
      cr > 50 ||
      !Number.isInteger(m) ||
      m < 1 ||
      m > 600
    ) {
      setNegErr(
        "Enter a positive principal, annual rate between 0% and 50%, tenure 1–600 months, and non-negative fees.",
      );
      return;
    }
    setNegBusy(true);
    try {
      const bankName = negBank.trim();
      const body = bankName
        ? {
            principalPaise: p,
            currentAnnualRatePct: cr,
            remainingMonths: m,
            feesPaise: f,
            bankName,
          }
        : {
            principalPaise: p,
            currentAnnualRatePct: cr,
            remainingMonths: m,
            feesPaise: f,
          };
      const res = await api<NegotiationPackResult>(
        `analyses/${story.analysis.id}/negotiation-pack`,
        body,
      );
      setNegRes(res);
      onEvent("negotiation_pack_generated");
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) expired();
      else setNegErr("Couldn’t build the negotiation pack. Check inputs and retry.");
    } finally {
      setNegBusy(false);
    }
  }

  async function copyEmail() {
    if (!negRes?.email) return;
    const text = `Subject: ${negRes.email.subject}\n\n${negRes.email.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
      setNegErr("Clipboard access blocked. Download the .txt file instead.");
    }
  }

  function downloadTxt() {
    if (!negRes?.email) return;
    const text = [
      `Subject: ${negRes.email.subject}`,
      "",
      negRes.email.body,
      "",
      "--- Call talking points ---",
      ...negRes.talkingPoints.map((x) => `- ${x}`),
      "",
      "--- Verify before sending ---",
      ...negRes.verifyChecklist.map((x) => `- ${x}`),
      "",
      "--- Disclaimers ---",
      ...negRes.disclaimers.map((x) => `- ${x}`),
      "",
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `score-coach-${story.person.profileId}-negotiation-pack.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="stack">
      <div className="surface">
        <div className="split" style={{ flexWrap: "wrap" }}>
          <div className="line">
            <Calculator aria-hidden="true" />
            <h2>Loan readiness tools</h2>
          </div>
          <span className="severity">Synthetic profile · {story.person.name}</span>
        </div>
        <p>
          Explore illustrative affordability and refinancing math without
          changing the saved credit report.
        </p>
        <div className="subtabs" role="tablist" aria-label="Loan tools">
          {subTools.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={sub === t}
              className={sub === t ? "subtab active" : "subtab"}
              onClick={() => setSub(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {sub === "FOIR" && (
        <div className="simgrid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          <form className="surface" onSubmit={runFoir}>
            <h3>FOIR calculator</h3>
            <p>
              Fixed Obligation to Income Ratio (illustrative).{" "}
              {story.report.accounts.length === 0
                ? "Sneha has no accounts on file, so existing obligations start at ₹0."
                : prefill.unestimatedLoanAccountIds.length > 0
                  ? `Prefilled card minimums (${money(prefill.estimatedCardMinimumsPaise)}). ${prefill.unestimatedLoanAccountIds.length} active recognised loan(s) do not list EMIs in the report — add your actual EMI below.`
                  : `Prefilled with an illustrative 5% card minimum (${money(prefill.estimatedCardMinimumsPaise)}) from active recognised cards.`}
            </p>
            <label htmlFor="foir-income">Gross monthly income (₹)</label>
            <input
              id="foir-income"
              inputMode="decimal"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
            />
            <label htmlFor="foir-existing">
              Existing monthly obligations (₹)
            </label>
            <input
              id="foir-existing"
              inputMode="decimal"
              value={existing}
              onChange={(e) => setExisting(e.target.value)}
            />
            <label htmlFor="foir-proposed">Proposed new EMI (₹)</label>
            <input
              id="foir-proposed"
              inputMode="decimal"
              value={proposed}
              onChange={(e) => setProposed(e.target.value)}
            />
            {foirErr && (
              <p className="error" role="alert">
                {foirErr}
              </p>
            )}
            <button className="primary" disabled={foirBusy}>
              {foirBusy ? "Calculating…" : "Calculate FOIR"}
            </button>
          </form>
          <section className="surface" aria-live="polite">
            <h3>FOIR result</h3>
            {!foirRes ? (
              <p>Enter income and obligations to see your illustrative ratio.</p>
            ) : (
              <>
                <dl>
                  <div>
                    <dt>FOIR</dt>
                    <dd>{pct(foirRes.foirPct)}</dd>
                  </div>
                  <div>
                    <dt>Band</dt>
                    <dd>
                      {foirRes.band ?? foirRes.unavailableReason ?? "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt>Total obligations</dt>
                    <dd>{money(foirRes.totalObligationsPaise)}</dd>
                  </div>
                  <div>
                    <dt>Max proposed EMI ({foirRes.illustrativeThresholdPct}% cap)</dt>
                    <dd>
                      {foirRes.maxProposedEmiPaise === null
                        ? "Unavailable"
                        : money(foirRes.maxProposedEmiPaise)}
                    </dd>
                  </div>
                </dl>
                <div className="notice">
                  <ShieldCheck size={18} aria-hidden="true" />
                  <span>{foirRes.note}</span>
                </div>
                <MathsDrawer maths={buildFoirMaths(foirRes)} />
              </>
            )}
          </section>
        </div>
      )}

      {sub === "LTV" && (
        <div className="simgrid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          <form className="surface" onSubmit={runLtv}>
            <h3>LTV calculator (RBI housing slabs)</h3>
            <label htmlFor="ltv-property">Property value (₹)</label>
            <input
              id="ltv-property"
              inputMode="decimal"
              value={propVal}
              onChange={(e) => setPropVal(e.target.value)}
            />
            <fieldset style={{ marginTop: 16 }}>
              <legend>Enter by</legend>
              <button
                type="button"
                aria-pressed={ltvMode === "loan"}
                onClick={() => setLtvMode("loan")}
              >
                Loan amount
              </button>
              <button
                type="button"
                aria-pressed={ltvMode === "down"}
                onClick={() => setLtvMode("down")}
              >
                Down payment
              </button>
            </fieldset>
            <label htmlFor="ltv-amount">
              {ltvMode === "loan" ? "Loan amount (₹)" : "Down payment (₹)"}
            </label>
            <input
              id="ltv-amount"
              inputMode="decimal"
              value={ltvAmount}
              onChange={(e) => setLtvAmount(e.target.value)}
            />
            {ltvErr && (
              <p className="error" role="alert">
                {ltvErr}
              </p>
            )}
            <button className="primary" disabled={ltvBusy}>
              {ltvBusy ? "Calculating…" : "Calculate LTV"}
            </button>
          </form>
          <section className="surface" aria-live="polite">
            <h3>LTV result</h3>
            {!ltvRes ? (
              <p>Calculate to compare against RBI housing loan LTV slabs.</p>
            ) : (
              <>
                <dl>
                  <div>
                    <dt>LTV</dt>
                    <dd>{pct(ltvRes.ltvPct)}</dd>
                  </div>
                  <div>
                    <dt>RBI ceiling</dt>
                    <dd>
                      {ltvRes.maxLtvPct === null
                        ? "Unavailable"
                        : `${ltvRes.maxLtvPct}% (${ltvRes.slab})`}
                    </dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{ltvRes.band ?? ltvRes.unavailableReason}</dd>
                  </div>
                  <div>
                    <dt>Min down payment</dt>
                    <dd>
                      {ltvRes.minDownPaymentPaise === null
                        ? "Unavailable"
                        : money(ltvRes.minDownPaymentPaise)}
                    </dd>
                  </div>
                  <div>
                    <dt>Shortfall</dt>
                    <dd>
                      {ltvRes.shortfallPaise === null
                        ? "Unavailable"
                        : money(ltvRes.shortfallPaise)}
                    </dd>
                  </div>
                </dl>
                <div className="notice">
                  <ShieldCheck size={18} aria-hidden="true" />
                  <span>{ltvRes.note}</span>
                </div>
                <MathsDrawer maths={buildLtvMaths(ltvRes)} />
              </>
            )}
          </section>
        </div>
      )}

      {sub === "Savings" && (
        <div className="stack">
          <div className="simgrid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
            <form className="surface" onSubmit={runSavings}>
              <h3>Home loan savings simulator</h3>
              <label htmlFor="sav-principal">Outstanding principal (₹)</label>
              <input
                id="sav-principal"
                inputMode="decimal"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
              />
              <label htmlFor="sav-cur">Current annual rate (%)</label>
              <input
                id="sav-cur"
                inputMode="decimal"
                value={curRate}
                onChange={(e) => setCurRate(e.target.value)}
              />
              <label htmlFor="sav-new">New annual rate (%)</label>
              <input
                id="sav-new"
                inputMode="decimal"
                value={newRate}
                onChange={(e) => setNewRate(e.target.value)}
              />
              <label htmlFor="sav-months">Remaining months</label>
              <input
                id="sav-months"
                inputMode="numeric"
                value={months}
                onChange={(e) => setMonths(e.target.value)}
              />
              <label htmlFor="sav-fees">Switching / processing fees (₹)</label>
              <input
                id="sav-fees"
                inputMode="decimal"
                value={fees}
                onChange={(e) => setFees(e.target.value)}
              />
              {savErr && (
                <p className="error" role="alert">
                  {savErr}
                </p>
              )}
              <button className="primary" disabled={savBusy}>
                {savBusy ? "Simulating…" : "Simulate savings"}
              </button>
            </form>
            <section className="surface" aria-live="polite">
              <h3>Comparison</h3>
              {!savRes ? (
                <p>Run the simulation to see EMI savings, break-even and the rate-cut ladder.</p>
              ) : (
                <>
                  <dl>
                    <div>
                      <dt>Current EMI</dt>
                      <dd>{money(savRes.current.emiPaise)}</dd>
                    </div>
                    <div>
                      <dt>New EMI</dt>
                      <dd>{money(savRes.new.emiPaise)}</dd>
                    </div>
                    <div>
                      <dt>Monthly saving</dt>
                      <dd>{money(savRes.monthlySavingPaise)}</dd>
                    </div>
                    <div>
                      <dt>Gross interest saving</dt>
                      <dd>{money(savRes.grossSavingPaise)}</dd>
                    </div>
                    <div>
                      <dt>Net saving after fees</dt>
                      <dd>{money(savRes.netSavingPaise)}</dd>
                    </div>
                    <div>
                      <dt>Break-even</dt>
                      <dd>
                        {savRes.breakEvenMonths === null
                          ? "No break-even"
                          : `${savRes.breakEvenMonths} month(s)`}
                      </dd>
                    </div>
                  </dl>
                  <fieldset>
                    <legend>Chart view</legend>
                    <button
                      type="button"
                      aria-pressed={chartMode === "balance"}
                      onClick={() => setChartMode("balance")}
                    >
                      Remaining balance
                    </button>
                    <button
                      type="button"
                      aria-pressed={chartMode === "interest"}
                      onClick={() => setChartMode("interest")}
                    >
                      Cumulative interest
                    </button>
                  </fieldset>
                  <SavingsChart data={savRes.schedule} mode={chartMode} />
                  <MathsDrawer maths={buildLoanSavingsMaths(savRes)} />
                </>
              )}
            </section>
          </div>
          {savRes && (
            <section className="surface">
              <h3>What a lower spread could be worth</h3>
              <p>{savRes.note}</p>
              <div className="tablescroll">
                <table>
                  <thead>
                    <tr>
                      <th>Rate cut</th>
                      <th>New rate</th>
                      <th>New EMI</th>
                      <th>Monthly saving</th>
                      <th>Net saving</th>
                      <th>Break-even</th>
                    </tr>
                  </thead>
                  <tbody>
                    {savRes.rateCutLadder.map((row) => (
                      <tr key={row.rateReductionPct}>
                        <td>−{row.rateReductionPct.toFixed(2)}%</td>
                        <td>{row.newAnnualRatePct}%</td>
                        <td>{money(row.newEmiPaise)}</td>
                        <td>{money(row.monthlySavingPaise)}</td>
                        <td>{money(row.netSavingPaise)}</td>
                        <td>
                          {row.breakEvenMonths === null
                            ? "None"
                            : `${row.breakEvenMonths} mo`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {sub === "Negotiation" && (
        <div className="stack">
          <form className="surface" onSubmit={runNegotiation}>
            <h3>Negotiation pack ({story.person.name})</h3>
            <p>
              Deterministic email template and call notes based only on proven
              facts from this report. No real personal details are collected.
            </p>
            <div
              className="simgrid"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              }}
            >
              <div>
                <label htmlFor="neg-principal">Outstanding principal (₹)</label>
                <input
                  id="neg-principal"
                  inputMode="decimal"
                  value={principal}
                  onChange={(e) => setPrincipal(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="neg-rate">Current annual rate (%)</label>
                <input
                  id="neg-rate"
                  inputMode="decimal"
                  value={curRate}
                  onChange={(e) => setCurRate(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="neg-months">Remaining months</label>
                <input
                  id="neg-months"
                  inputMode="numeric"
                  value={months}
                  onChange={(e) => setMonths(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="neg-fees">Estimated fees (₹)</label>
                <input
                  id="neg-fees"
                  inputMode="decimal"
                  value={fees}
                  onChange={(e) => setFees(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="neg-bank">Bank name (optional)</label>
                <input
                  id="neg-bank"
                  maxLength={80}
                  placeholder="[Bank name]"
                  value={negBank}
                  onChange={(e) => setNegBank(e.target.value)}
                />
              </div>
            </div>
            {negErr && (
              <p className="error" role="alert">
                {negErr}
              </p>
            )}
            <button className="primary" disabled={negBusy}>
              {negBusy ? "Preparing pack…" : "Build negotiation pack"}
            </button>
          </form>

          {negRes && (
            <section className="surface" aria-live="polite">
              <div className="split" style={{ flexWrap: "wrap" }}>
                <h3>
                  {negRes.eligibility.status === "RESOLVE_FIRST"
                    ? "Resolve report issues first"
                    : negRes.eligibility.status === "BUILD_FIRST"
                      ? "Build credit profile first"
                      : "Ready to review before sending"}
                </h3>
                <span
                  className={
                    negRes.eligibility.status === "RESOLVE_FIRST"
                      ? "severity HIGH"
                      : negRes.eligibility.status === "BUILD_FIRST"
                        ? "severity MEDIUM"
                        : "severity READY"
                  }
                >
                  {negRes.eligibility.status} · {negRes.negotiationVersion}
                </span>
              </div>
              <p>{negRes.eligibility.reason}</p>

              {negRes.eligibility.status === "ELIGIBLE" && negRes.email && (
                <>
                  {negRes.strengths.length > 0 ? (
                    <>
                      <h3 style={{ marginTop: 18 }}>Proven report facts</h3>
                      <ul className="plain-list">
                        {negRes.strengths.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p style={{ marginTop: 14 }}>
                      No account strengths are available on this report, so none
                      are added to the template.
                    </p>
                  )}

                  <h3 style={{ marginTop: 18 }}>Savings ladder</h3>
                  <div className="tablescroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Rate cut</th>
                          <th>New rate</th>
                          <th>Monthly saving</th>
                          <th>Gross saving</th>
                          <th>Net saving</th>
                        </tr>
                      </thead>
                      <tbody>
                        {negRes.savingsLadder.map((row) => (
                          <tr key={row.rateReductionPct}>
                            <td>−{row.rateReductionPct.toFixed(2)}%</td>
                            <td>{row.newAnnualRatePct}%</td>
                            <td>{money(row.monthlySavingPaise)}</td>
                            <td>{money(row.grossSavingPaise)}</td>
                            <td>{money(row.netSavingPaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div
                    className="split"
                    style={{ marginTop: 18, flexWrap: "wrap" }}
                  >
                    <h3>Email template</h3>
                    <div className="line">
                      <button
                        type="button"
                        className="quiet"
                        onClick={copyEmail}
                      >
                        <Copy size={16} />
                        {copied ? "Copied" : "Copy email"}
                      </button>
                      <button
                        type="button"
                        className="primary"
                        style={{ marginTop: 0 }}
                        onClick={downloadTxt}
                      >
                        <Download size={16} />
                        Download .txt
                      </button>
                    </div>
                  </div>
                  <p>
                    <strong>Subject:</strong> {negRes.email.subject}
                  </p>
                  <pre className="email-preview">{negRes.email.body}</pre>

                  <h3 style={{ marginTop: 18 }}>Call talking points</h3>
                  <ul className="plain-list">
                    {negRes.talkingPoints.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              )}

              <h3 style={{ marginTop: 18 }}>Verify before sending</h3>
              <ul className="plain-list">
                {negRes.verifyChecklist.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              <div className="notice" style={{ marginTop: 16 }}>
                <ShieldCheck size={18} aria-hidden="true" />
                <span>{negRes.disclaimers.join(" ")}</span>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
