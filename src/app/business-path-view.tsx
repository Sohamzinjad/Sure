"use client";
import { useEffect, useState } from "react";
import { BriefcaseBusiness, Calculator, ShieldCheck } from "lucide-react";
import type { buildBusinessFundingPath } from "@/lib/business-funding-path";
import { parseRupees } from "@/lib/experience";
import { api, money, RequestError, type Story } from "./format";

type BusinessPathResult = ReturnType<typeof buildBusinessFundingPath>;

const IMRAN_INFLOWS = [
  "55000",
  "65000",
  "80000",
  "95000",
  "110000",
  "70000",
  "10000",
  "85000",
  "90000",
];

const MUDRA_RUNGS = [
  ["SHISHU", "Shishu (up to ₹50,000)"],
  ["KISHOR", "Kishor (up to ₹5 lakh)"],
  ["TARUN", "Tarun (up to ₹10 lakh)"],
  ["TARUN_PLUS", "Tarun Plus (up to ₹20 lakh after repaid Tarun)"],
] as const;

const BUSINESS_STATES = [
  ["ANDHRA_PRADESH", "Andhra Pradesh"], ["ARUNACHAL_PRADESH", "Arunachal Pradesh"],
  ["ASSAM", "Assam"], ["BIHAR", "Bihar"], ["CHHATTISGARH", "Chhattisgarh"],
  ["GOA", "Goa"], ["GUJARAT", "Gujarat"], ["HARYANA", "Haryana"],
  ["HIMACHAL_PRADESH", "Himachal Pradesh"], ["JHARKHAND", "Jharkhand"],
  ["KARNATAKA", "Karnataka"], ["KERALA", "Kerala"], ["MADHYA_PRADESH", "Madhya Pradesh"],
  ["MAHARASHTRA", "Maharashtra"], ["MANIPUR", "Manipur"], ["MEGHALAYA", "Meghalaya"],
  ["MIZORAM", "Mizoram"], ["NAGALAND", "Nagaland"], ["ODISHA", "Odisha"],
  ["PUNJAB", "Punjab"], ["RAJASTHAN", "Rajasthan"], ["SIKKIM", "Sikkim"],
  ["TAMIL_NADU", "Tamil Nadu"], ["TELANGANA", "Telangana"], ["TRIPURA", "Tripura"],
  ["UTTAR_PRADESH", "Uttar Pradesh"], ["UTTARAKHAND", "Uttarakhand"],
  ["WEST_BENGAL", "West Bengal"], ["ANDAMAN_NICOBAR_ISLANDS", "Andaman and Nicobar Islands"],
  ["CHANDIGARH", "Chandigarh"], ["DADRA_NAGAR_HAVELI_DAMAN_DIU", "Dadra and Nagar Haveli and Daman and Diu"],
  ["DELHI", "Delhi"], ["JAMMU_KASHMIR", "Jammu and Kashmir"], ["LADAKH", "Ladakh"],
  ["LAKSHADWEEP", "Lakshadweep"], ["PUDUCHERRY", "Puducherry"],
] as const;

function InflowsChart({ inflowsPaise }: { inflowsPaise: string[] }) {
  if (!inflowsPaise.length) return <p>No monthly inflows supplied yet.</p>;
  const values = inflowsPaise.map((p) => Number(p) / 100);
  const max = Math.max(1, ...values);
  const w = 520;
  const h = 160;
  const padB = 26;
  const barW = Math.floor((w - 40) / values.length) - 8;
  return (
    <figure className="chartbox">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="Monthly business inflows bar chart"
        className="savings-svg"
      >
        {values.map((v, i) => {
          const bh = Math.max(2, ((v / max) * (h - padB - 14)));
          const x = 20 + i * (barW + 8);
          const y = h - padB - bh;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={bh} rx="4" fill="#08624e" />
              <text
                x={x + barW / 2}
                y={h - 8}
                textAnchor="middle"
                fontSize="11"
                fill="#51665e"
              >
                M{i + 1}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function readTicks(key: string): string[] {
  try {
    const raw = window.sessionStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function BusinessPathView({
  story,
  expired,
  onViewed,
}: {
  story: Story;
  expired: () => void;
  onViewed: () => void;
}) {
  const tickKey = `score-coach:business-steps:${story.analysis.id}`;
  const [supplyType, setSupplyType] = useState<"GOODS" | "SERVICES" | "MIXED">("SERVICES");
  const [state, setState] = useState<(typeof BUSINESS_STATES)[number][0]>("MAHARASHTRA");
  const [turnover, setTurnover] = useState("1100000");
  const [requested, setRequested] = useState("300000");
  const [interState, setInterState] = useState(false);
  const [ecommerce, setEcommerce] = useState(false);
  const [section9_5OperatorPaysTax, setSection9_5OperatorPaysTax] = useState(false);
  const [tarunRepaid, setTarunRepaid] = useState(false);
  const [surplus, setSurplus] = useState("15000");
  const [proposedEmi, setProposedEmi] = useState("10000");
  const [result, setResult] = useState<BusinessPathResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticks, setTicks] = useState<string[]>(() => readTicks(tickKey));

  const inflowPaise = IMRAN_INFLOWS.map((v) => parseRupees(v) ?? "0");

  async function calculate(isInitial = false) {
    setError("");
    const turnP = turnover.trim() === "0" ? "0" : parseRupees(turnover);
    const reqP = parseRupees(requested);
    const surP = surplus.trim() === "0" ? "0" : parseRupees(surplus);
    const emiP = proposedEmi.trim() === "0" ? "0" : parseRupees(proposedEmi);
    if (turnP === null || !reqP || surP === null || emiP === null) {
      setError("Enter valid non-negative rupee amounts (positive requested loan).");
      return;
    }
    setBusy(true);
    try {
      const res = await api<BusinessPathResult>("tools/business-funding-path", {
        supplyType,
        businessState: state,
        annualTurnoverPaise: turnP,
        interStateSupply: interState,
        ecommerceSupply: ecommerce,
        section9_5OperatorPaysTax,
        specifiedCompulsoryCategory: false,
        monthsOperating: 9,
        hasUdyam: false,
        hasGst: false,
        ownerHasCreditHistory: false,
        hasSeparateBusinessAccount: false,
        tarunLoanRepaid: tarunRepaid,
        requestedAmountPaise: reqP,
        collateralAvailable: false,
        monthlyInflowsPaise: inflowPaise,
        netMonthlySurplusPaise: surP,
        proposedEmiPaise: emiP,
      });
      setResult(res);
      if (isInitial) onViewed();
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) expired();
      else setError("Couldn’t load the business guide. Check inputs and retry.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let alive = true;
    api<BusinessPathResult>("tools/business-funding-path", {
      supplyType: "SERVICES",
      businessState: "MAHARASHTRA",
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
      monthlyInflowsPaise: inflowPaise,
      netMonthlySurplusPaise: "1500000",
      proposedEmiPaise: "1000000",
    })
      .then((res) => {
        if (!alive) return;
        setResult(res);
        setError("");
        onViewed();
      })
      .catch((err) => {
        if (!alive) return;
        if (err instanceof RequestError && err.status === 401) expired();
        else setError("Couldn’t load the business guide. Check inputs and retry.");
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.analysis.id]);

  function toggleTick(item: string) {
    setTicks((prev) => {
      const next = prev.includes(item)
        ? prev.filter((x) => x !== item)
        : [...prev, item];
      try {
        window.sessionStorage.setItem(tickKey, JSON.stringify(next));
      } catch {
        /* Storage optional. */
      }
      return next;
    });
  }

  return (
    <div className="stack">
      <section className="surface">
        <div className="split" style={{ flexWrap: "wrap" }}>
          <div className="line">
            <BriefcaseBusiness aria-hidden="true" />
            <h2>Small-business funding path</h2>
          </div>
          <span className="severity">
            Synthetic profile · {story.person.name}
          </span>
        </div>
        <p>
          Not having a GST number can be normal below the registration
          threshold. The goal is building a clean, verifiable formal trail — not
          guessing approval odds.
        </p>
        {result && (
          <p className="evidence">
            Policy refs:{" "}
            {result.policyRefs
              .map((p) => `${p.id} v${p.version} (${p.verifiedOn})`)
              .join(" · ")}
          </p>
        )}
      </section>

      <form
        className="surface"
        onSubmit={(e) => {
          e.preventDefault();
          void calculate(false);
        }}
      >
        <h3>Business details</h3>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 12,
          }}
        >
          <div>
            <label htmlFor="biz-supply">Supply type</label>
            <select
              id="biz-supply"
              value={supplyType}
              onChange={(e) =>
                setSupplyType(e.target.value as "GOODS" | "SERVICES" | "MIXED")
              }
            >
              <option value="SERVICES">Services</option>
              <option value="GOODS">Goods</option>
              <option value="MIXED">Mixed</option>
            </select>
          </div>
          <div>
            <label htmlFor="biz-state">State or Union Territory</label>
            <select id="biz-state" value={state} onChange={(e) => setState(e.target.value as (typeof BUSINESS_STATES)[number][0])}>
              {BUSINESS_STATES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="biz-turnover">Annual turnover (₹)</label>
            <input
              id="biz-turnover"
              inputMode="decimal"
              value={turnover}
              onChange={(e) => setTurnover(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="biz-requested">Requested loan (₹)</label>
            <input
              id="biz-requested"
              inputMode="decimal"
              value={requested}
              onChange={(e) => setRequested(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="biz-surplus">Net monthly surplus (₹)</label>
            <input
              id="biz-surplus"
              inputMode="decimal"
              value={surplus}
              onChange={(e) => setSurplus(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="biz-emi">Proposed EMI (₹)</label>
            <input
              id="biz-emi"
              inputMode="decimal"
              value={proposedEmi}
              onChange={(e) => setProposedEmi(e.target.value)}
            />
          </div>
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 14 }}>
          <label className="line" style={{ margin: 0 }}>
            <input
              type="checkbox"
              style={{ width: "auto" }}
              checked={interState}
              onChange={(e) => setInterState(e.target.checked)}
            />
            Inter-state supply
          </label>
          <label className="line" style={{ margin: 0 }}>
            <input
              type="checkbox"
              style={{ width: "auto" }}
              checked={ecommerce}
              onChange={(e) => setEcommerce(e.target.checked)}
            />
            Through an e-commerce operator
          </label>
          {ecommerce && supplyType === "SERVICES" && (
            <label className="line" style={{ margin: 0 }}>
              <input type="checkbox" style={{ width: "auto" }} checked={section9_5OperatorPaysTax} onChange={(e) => setSection9_5OperatorPaysTax(e.target.checked)} />
              Operator pays tax under section 9(5) (verify category)
            </label>
          )}
          <label className="line" style={{ margin: 0 }}>
            <input
              type="checkbox"
              style={{ width: "auto" }}
              checked={tarunRepaid}
              onChange={(e) => setTarunRepaid(e.target.checked)}
            />
            Repaid prior Tarun loan
          </label>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Updating…" : "Update funding path"}
        </button>
      </form>

      {result && (
        <>
          <section className="surface" aria-live="polite">
            <div className="split" style={{ flexWrap: "wrap" }}>
              <h3>Step A — GST registration check</h3>
              <span
                className={
                  result.gst.status === "BELOW_THRESHOLD"
                    ? "severity READY"
                    : "severity MEDIUM"
                }
              >
                {result.gst.status.replaceAll("_", " ")}
              </span>
            </div>
            <p>
              Reference threshold: <strong>{money(result.gst.thresholdPaise)}</strong>.{" "}
              {result.gst.note}
            </p>
          </section>

          <section className="surface">
            <h3>Step B — Formalisation checklist</h3>
            <ul className="planlist">
              {result.formalisationChecklist.map((item) => {
                const id = `biz-${item.slice(0, 20).replace(/\W+/g, "-")}`;
                const checked = ticks.includes(item);
                return (
                  <li key={item} className={checked ? "planitem done" : "planitem"}>
                    <input
                      id={id}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTick(item)}
                    />
                    <label htmlFor={id} style={{ margin: 0 }}>
                      {item}
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="surface">
            <h3>Step C — Cash-flow readiness ({result.cashflow.monthsOfHistory} months)</h3>
            <dl>
              <div>
                <dt>Average inflow</dt>
                <dd>{money(result.cashflow.averageMonthlyInflowsPaise)}</dd>
              </div>
              <div>
                <dt>Median inflow</dt>
                <dd>{money(result.cashflow.medianMonthlyInflowsPaise)}</dd>
              </div>
              <div>
                <dt>Minimum month</dt>
                <dd>{money(result.cashflow.minimumMonthlyInflowsPaise)}</dd>
              </div>
              <div>
                <dt>Capacity ratio (lite)</dt>
                <dd>
                  {result.cashflow.repaymentCapacityLiteBps === null
                    ? "Unavailable"
                    : `${(result.cashflow.repaymentCapacityLiteBps / 10000).toFixed(2)}×`}
                </dd>
              </div>
            </dl>
            <InflowsChart inflowsPaise={inflowPaise} />
            <details className="maths-drawer">
              <summary>
                <Calculator size={14} aria-hidden="true" />
                Show the maths
              </summary>
              <div className="maths-body">
                <p>
                  <strong>Formula:</strong> capacityLite = netMonthlySurplus ÷
                  proposedEMI vs illustrative threshold{" "}
                  {(result.cashflow.thresholdBps / 10000).toFixed(2)}×.
                </p>
                <p>
                  <strong>Exclusions:</strong> Display stats describe supplied
                  synthetic inflows; not a lender underwriting test.
                </p>
                <p className="maths-meta">
                  Rule version {result.ruleVersion} ·{" "}
                  {result.cashflow.ruleVersion}
                </p>
              </div>
            </details>
          </section>

          <section className="surface">
            <h3>Step D — Mudra funding ladder</h3>
            <ul className="readiness-list">
              {MUDRA_RUNGS.map(([key, label]) => {
                const active =
                  result.funding.rung === key ||
                  (key === "TARUN_PLUS" &&
                    result.funding.rung === "TARUN_PLUS_REQUIRES_REPAID_TARUN");
                return (
                  <li key={key} className="readiness-item">
                    <div className="split" style={{ flexWrap: "wrap" }}>
                      <strong>{label}</strong>
                      {active && (
                        <span className="severity READY">
                          {result.funding.rung ===
                          "TARUN_PLUS_REQUIRES_REPAID_TARUN"
                            ? "Requires repaid Tarun"
                            : "Current rung"}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <h3 style={{ marginTop: 18 }}>What lenders usually check &amp; honest limits</h3>
            <ul className="plain-list">
              {result.funding.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
              {result.risks.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <div className="notice" style={{ marginTop: 14 }}>
              <ShieldCheck size={18} aria-hidden="true" />
              <span>This guide is not an eligibility check or approval promise.</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
