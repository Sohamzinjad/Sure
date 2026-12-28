"use client";
import { useEffect, useState } from "react";
import { GraduationCap, Calculator, ShieldCheck } from "lucide-react";
import type { buildStudentLoanGuide } from "@/lib/student-loan-guide";
import { parseRupees } from "@/lib/experience";
import { api, money, pct, RequestError, type Story } from "./format";

type StudentGuideResult = ReturnType<typeof buildStudentLoanGuide>;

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

export function StudentLoanView({
  story,
  expired,
  onViewed,
  onCompared,
}: {
  story: Story;
  expired: () => void;
  onViewed: () => void;
  onCompared: () => void;
}) {
  const tickKey = `score-coach:student-docs:${story.analysis.id}`;
  const [country, setCountry] = useState<"INDIA" | "ABROAD">("INDIA");
  const [admissionConfirmed, setAdmissionConfirmed] = useState(false);
  const [courseMonths, setCourseMonths] = useState("48");
  const [totalCost, setTotalCost] = useState("800000");
  const [requested, setRequested] = useState("600000");
  const [ratePct, setRatePct] = useState("10");
  const [familyIncome, setFamilyIncome] = useState("720000");
  const [coIncome, setCoIncome] = useState("60000");
  const [coEmis, setCoEmis] = useState("8000");
  const [repayMonths, setRepayMonths] = useState("180");
  const [result, setResult] = useState<StudentGuideResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticks, setTicks] = useState<string[]>(() => readTicks(tickKey));

  async function calculate(isInitial = false) {
    setError("");
    const costP = parseRupees(totalCost) ?? "0";
    const reqP = parseRupees(requested);
    const famP = familyIncome.trim() ? parseRupees(familyIncome) : null;
    const coIncP = coIncome.trim() ? parseRupees(coIncome) : null;
    const coEmiP = coEmis.trim() === "0" ? "0" : parseRupees(coEmis);
    const cm = Number(courseMonths);
    const rm = Number(repayMonths);
    const rBps = Math.round(Number(ratePct) * 100);
    if (
      !reqP ||
      coEmiP === null ||
      !Number.isInteger(cm) ||
      cm < 0 ||
      cm > 120 ||
      !Number.isInteger(rm) ||
      rm < 1 ||
      rm > 180 ||
      !Number.isInteger(rBps) ||
      rBps < 0 ||
      rBps > 5000
    ) {
      setError(
        "Enter a positive loan amount, rate 0%–50%, course 0–120 months and repayment 1–180 months.",
      );
      return;
    }
    setBusy(true);
    try {
      const res = await api<StudentGuideResult>("tools/student-loan-guide", {
        admissionConfirmed,
        country,
        courseMonths: cm,
        totalCostPaise: costP,
        requestedLoanPaise: reqP,
        annualRateBps: rBps,
        familyAnnualIncomePaise: famP,
        coApplicantMonthlyIncomePaise: coIncP,
        coApplicantExistingEmisPaise: coEmiP,
        repaymentMonths: rm,
      });
      setResult(res);
      if (isInitial) onViewed();
      else onCompared();
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) expired();
      else setError("Couldn’t load the student guide. Check inputs and retry.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let alive = true;
    api<StudentGuideResult>("tools/student-loan-guide", {
      admissionConfirmed: false,
      country: "INDIA",
      courseMonths: 48,
      totalCostPaise: "80000000",
      requestedLoanPaise: "60000000",
      annualRateBps: 1000,
      familyAnnualIncomePaise: "72000000",
      coApplicantMonthlyIncomePaise: "6000000",
      coApplicantExistingEmisPaise: "800000",
      repaymentMonths: 180,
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
        else setError("Couldn’t load the student guide. Check inputs and retry.");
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
            <GraduationCap aria-hidden="true" />
            <h2>Student education-loan guide</h2>
          </div>
          <span className="severity">
            Synthetic profile · {story.person.name}
          </span>
        </div>
        <p>
          Having no credit report as a student is normal. Lenders mainly assess
          admission, institution, course cost and co-applicant details — never
          an invented student score.
        </p>
        {result && (
          <p className="evidence">
            Policy reference: {result.policyRefs[0].id} v
            {result.policyRefs[0].version} (verified{" "}
            {result.policyRefs[0].verifiedOn}) · Verify on the official portal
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
        <h3>Guided inputs</h3>
        <fieldset style={{ border: 0, padding: 0, margin: "0 0 16px" }}>
          <legend style={{ fontWeight: 700, marginBottom: 8 }}>Admission status</legend>
          <label className="line" style={{ display: "inline-flex", marginRight: 18 }}>
            <input type="radio" name="student-admission" checked={admissionConfirmed} onChange={() => setAdmissionConfirmed(true)} />
            Confirmed
          </label>
          <label className="line" style={{ display: "inline-flex" }}>
            <input type="radio" name="student-admission" checked={!admissionConfirmed} onChange={() => setAdmissionConfirmed(false)} />
            Not confirmed yet
          </label>
          <p className="muted">This changes the checklist so you can plan around your current admission stage.</p>
        </fieldset>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 12,
          }}
        >
          <div>
            <label htmlFor="stu-country">Study country</label>
            <select
              id="stu-country"
              value={country}
              onChange={(e) =>
                setCountry(e.target.value as "INDIA" | "ABROAD")
              }
            >
              <option value="INDIA">India</option>
              <option value="ABROAD">Abroad</option>
            </select>
          </div>
          <div>
            <label htmlFor="stu-cost">Total course cost (₹)</label>
            <input
              id="stu-cost"
              inputMode="decimal"
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stu-loan">Requested loan (₹)</label>
            <input
              id="stu-loan"
              inputMode="decimal"
              value={requested}
              onChange={(e) => setRequested(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stu-rate">Annual rate (%)</label>
            <input
              id="stu-rate"
              inputMode="decimal"
              value={ratePct}
              onChange={(e) => setRatePct(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stu-course">Course duration (months)</label>
            <input
              id="stu-course"
              inputMode="numeric"
              value={courseMonths}
              onChange={(e) => setCourseMonths(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stu-repay">Repayment tenure (months)</label>
            <input
              id="stu-repay"
              inputMode="numeric"
              value={repayMonths}
              onChange={(e) => setRepayMonths(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stu-fam">Family annual income (₹)</label>
            <input
              id="stu-fam"
              inputMode="decimal"
              value={familyIncome}
              onChange={(e) => setFamilyIncome(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stu-co-inc">Co-applicant monthly income (₹)</label>
            <input
              id="stu-co-inc"
              inputMode="decimal"
              value={coIncome}
              onChange={(e) => setCoIncome(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="stu-co-emi">Co-applicant existing EMIs (₹)</label>
            <input
              id="stu-co-emi"
              inputMode="decimal"
              value={coEmis}
              onChange={(e) => setCoEmis(e.target.value)}
            />
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Updating…" : "Compare moratorium scenarios"}
        </button>
      </form>

      {result && (
        <>
          <section className="surface" aria-live="polite">
            <h3>Collateral route &amp; subsidy flags</h3>
            <dl>
              <div>
                <dt>Collateral route</dt>
                <dd>{result.collateralRoute.replaceAll("_", " ")}</dd>
              </div>
              <div>
                <dt>Guarantee ceiling</dt>
                <dd>{money(result.collateralCeilingPaise)}</dd>
              </div>
              <div>
                <dt>PM-Vidyalaxmi flag</dt>
                <dd>{result.subsidyChecks.pmVidyalaxmi.replaceAll("_", " ")}</dd>
              </div>
              <div>
                <dt>CSIS flag</dt>
                <dd>{result.subsidyChecks.csis.replaceAll("_", " ")}</dd>
              </div>
            </dl>
            <p>{result.subsidyChecks.note}</p>

            <h3 style={{ marginTop: 18 }}>
              Moratorium scenarios ({result.moratorium.moratoriumMonths} months)
            </h3>
            <p>
              Extra interest cost of not servicing during moratorium:{" "}
              <strong>
                {money(result.moratorium.extraCostOfNotServicingInterestPaise)}
              </strong>
            </p>
            <div className="tablescroll">
              <table>
                <thead>
                  <tr>
                    <th>Scenario</th>
                    <th>Principal at start</th>
                    <th>First EMI</th>
                    <th>Total student interest</th>
                    <th>Total outlay</th>
                  </tr>
                </thead>
                <tbody>
                  {result.moratorium.scenarios.map((s) => (
                    <tr key={s.id}>
                      <td>{s.id.replaceAll("_", " ")}</td>
                      <td>{money(s.principalAtRepaymentPaise)}</td>
                      <td>{money(s.firstEmiPaise)}</td>
                      <td>{money(s.totalInterestPaidByStudentPaise)}</td>
                      <td>{money(s.totalOutlayPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 style={{ marginTop: 18 }}>Co-applicant affordability check</h3>
            <dl>
              <div>
                <dt>Base FOIR</dt>
                <dd>
                  {result.coApplicant.baseFoir
                    ? `${pct(result.coApplicant.baseFoir.foirPct)} (${result.coApplicant.baseFoir.band ?? "Unavailable"})`
                    : "Needs input"}
                </dd>
              </div>
              <div>
                <dt>Stress FOIR (+2% rate)</dt>
                <dd>
                  {result.coApplicant.stressFoirAtPlus200Bps
                    ? `${pct(result.coApplicant.stressFoirAtPlus200Bps.foirPct)} (${result.coApplicant.stressFoirAtPlus200Bps.band ?? "Unavailable"})`
                    : "Unavailable"}
                </dd>
              </div>
              <div>
                <dt>Co-applicant credit file</dt>
                <dd>{result.coApplicant.ownCreditProfile}</dd>
              </div>
            </dl>

            <details className="maths-drawer">
              <summary>
                <Calculator size={14} aria-hidden="true" />
                Show the maths
              </summary>
              <div className="maths-body">
                <p>
                  <strong>Formula:</strong> Equal annual tranches; monthly
                  interest = roundHalfUp(disbursed × rateBps / 120000).
                </p>
                <p>
                  <strong>Inputs:</strong> Tranches{" "}
                  {result.moratorium.tranchesPaise.map(money).join(", ")};{" "}
                  {result.moratorium.moratoriumMonths} moratorium months.
                </p>
                <p>
                  <strong>Exclusions:</strong> Lender sanction terms and
                  subsidy approvals are not modelled or assumed.
                </p>
                <p className="maths-meta">
                  Rule version {result.ruleVersion} ·{" "}
                  {result.moratorium.ruleVersion}
                </p>
              </div>
            </details>
          </section>

          <section className="surface">
            <h3>Document checklist</h3>
            <ul className="planlist">
              {result.checklist.map((item) => {
                const id = `doc-${item.slice(0, 20).replace(/\W+/g, "-")}`;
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
            <div className="notice" style={{ marginTop: 14 }}>
              <ShieldCheck size={18} aria-hidden="true" />
              <span>{result.notes.join(" ")}</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
