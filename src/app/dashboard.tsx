import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  ListChecks,
  Wallet,
  CalendarDays,
  Check,
  CircleHelp,
  CreditCard,
  History,
  Landmark,
  Search,
  ShieldCheck,
  Clock3,
} from "lucide-react";
import { parseRupees, type Variant } from "@/lib/experience";
import { buildOverviewMaths } from "@/lib/math-explanations";
import { MathsDrawer } from "./maths-drawer";
import {
  money,
  pct,
  date,
  api,
  RequestError,
  type Simulation,
  type Story,
} from "./format";

const titles: Record<string, string> = {
  CURRENT_OVERDUE: "Confirm the overdue amount",
  UNRECOGNISED_ACCOUNT: "Verify an unfamiliar account",
  HIGH_UTILISATION: "Explore a lower card balance",
  LATE_HISTORY: "Review payment dates",
  ENQUIRY_REVIEW: "Check recent enquiries",
  POSSIBLE_DUPLICATE: "Compare similar accounts",
  CLOSED_WITH_AMOUNT: "Check the closing balance",
  ZERO_CARD_LIMIT: "Confirm the card limit",
  STALE_REPORTING: "Check the reporting date",
  LIMITED_HISTORY: "Understand a first report",
};
function Gauge({ score }: { score: number | null }) {
  const ratio = score === null ? 0 : (score - 300) / 600;
  return (
    <article className="score">
      <h2>Reported credit score</h2>
      {score === null ? (
        <div className="noscore">
          <CircleHelp size={36} />
          <strong>No score available</strong>
          <p>This report has no score to display.</p>
        </div>
      ) : (
        <div className="gauge">
          <svg viewBox="0 0 260 150" aria-hidden="true">
            <path
              d="M20 132a110 110 0 0 1 220 0"
              pathLength={100}
              stroke="#ffffff35"
              strokeWidth="15"
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M20 132a110 110 0 0 1 220 0"
              pathLength={100}
              stroke="#c4ee9e"
              strokeDasharray={ratio * 100 + " 100"}
              strokeWidth="15"
              fill="none"
              strokeLinecap="round"
            />
            <circle
              cx={130 - 110 * Math.cos(ratio * Math.PI)}
              cy={132 - 110 * Math.sin(ratio * Math.PI)}
              r="9"
              fill="#fff"
              stroke="#183e34"
              strokeWidth="3"
            />
          </svg>
          <strong>{score}</strong>
          <div className="split">
            <span>300</span>
            <span>900</span>
          </div>
        </div>
      )}
      <p>Fictional Bureau · Demo</p>
    </article>
  );
}

export function isFirstReport({ report }: Story) {
  return (
    report.score === null && !report.accounts.length && !report.enquiries.length
  );
}

function FirstReport() {
  return (
    <section className="first-report" aria-labelledby="first-title">
      <div className="first-intro">
        <BookOpen size={32} />
        <h2 id="first-title">Your first credit report</h2>
        <p>
          This report lists no credit accounts yet. There’s no score to show.
          That’s different from having a low score.
        </p>
      </div>
      <div className="first-guide">
        <article>
          <CreditCard />
          <h3>What goes into a score?</h3>
          <p>
            A score summarises your credit history, including how much you owe
            and when you make payments.
          </p>
        </article>
        <article>
          <Search />
          <h3>Check your first account</h3>
          <p>
            When an account appears, compare the lender, opening date and
            balance with your statement.
          </p>
        </article>
        <article>
          <CalendarDays />
          <h3>Keep track of due dates</h3>
          <p>
            If you take out a loan or use a card, set a reminder a few days
            before each payment is due.
          </p>
        </article>
      </div>
    </section>
  );
}

function AccountSummary({ story }: { story: Story }) {
  const { accounts } = story.report;
  const { unrecognisedAccountIds, overdueAccountIds } = story.analysis.metrics;
  const overdue = accounts.filter((a) => overdueAccountIds.includes(a.id));
  const loans = accounts.filter((a) => a.type !== "CARD" && a.recognised);
  const unfamiliar = accounts.filter((a) =>
    unrecognisedAccountIds.includes(a.id),
  );
  return (
    <>
      {overdue.map((a) => (
        <article key={a.id}>
          <h3>
            <Wallet />
            Reported overdue
          </h3>
          <strong>{money(a.overduePaise)}</strong>
          <p>{a.lender}</p>
        </article>
      ))}
      <article>
        <h3>
          <Search />
          Accounts to verify
        </h3>
        <strong>{unfamiliar.length}</strong>
        <p>{unfamiliar.map((a) => a.lender).join(", ")}</p>
      </article>
      <article>
        <h3>
          <ShieldCheck />
          Recognised loans
        </h3>
        <strong>{loans.length}</strong>
        <p>{loans.map((a) => a.lender).join(", ")}</p>
      </article>
      <article>
        <h3>
          <ListChecks />
          Total reported accounts
        </h3>
        <strong>{accounts.length}</strong>
        <p>Includes unfamiliar accounts</p>
      </article>
    </>
  );
}

export function Overview({
  story,
  variant,
  openAccount,
  jump,
}: {
  story: Story;
  variant: Variant;
  openAccount: (id: string) => void;
  jump: (next: "Accounts" | "Simulator", amount?: string) => void;
}) {
  const {
    analysis: { metrics: m, recommendations },
    report,
  } = story;
  if (isFirstReport(story)) return <FirstReport />;
  const review =
    m.utilisation.overallPct === null &&
    m.onTimePct === null &&
    (m.overdueAccountIds.length > 0 || m.unrecognisedAccountIds.length > 0);
  const maths = buildOverviewMaths(report, story.analysis);
  return (
    <>
      <div className="summary">
        <Gauge score={report.score} />
        <div className="factors">
          {review ? (
            <AccountSummary story={story} />
          ) : (
            <>
              {m.utilisation.overallPct !== null && (
                <article>
                  <h3>
                    <CreditCard />
                    Card utilisation
                  </h3>
                  <strong>{pct(m.utilisation.overallPct)}</strong>
                  <Bar value={m.utilisation.overallPct} />
                  <p>Across eligible cards</p>
                  <MathsDrawer maths={maths.utilisation} />
                </article>
              )}
              {m.onTimePct !== null && (
                <article>
                  <h3>
                    <CalendarDays />
                    On-time payments
                  </h3>
                  <strong>{pct(m.onTimePct)}</strong>
                  <p>
                    {m.onTimePeriods} of {m.observedPeriods} observed
                    {m.coveragePct !== null &&
                      " · " + pct(m.coveragePct) + " coverage"}
                  </p>
                  <MathsDrawer maths={maths.payments} />
                </article>
              )}
              {m.oldestMonths !== null && (
                <article>
                  <h3>
                    <History />
                    Oldest account
                  </h3>
                  <strong>
                    {Math.floor(m.oldestMonths / 12)}y {m.oldestMonths % 12}m
                  </strong>
                  <p>
                    {m.secured} secured · {m.unsecured} unsecured
                    {m.unknownSecurity > 0 &&
                      " · " + m.unknownSecurity + " unknown"}
                  </p>
                  <MathsDrawer maths={maths.age} />
                </article>
              )}
              <article>
                <h3>
                  <Search />
                  Hard enquiries
                </h3>
                <strong>{m.recentHardEnquiries}</strong>
                <p>Past six months · {m.recentSoftEnquiries} soft</p>
                {report.enquiries.length > 0 && (
                  <MathsDrawer maths={maths.enquiries} />
                )}
              </article>
            </>
          )}
        </div>
      </div>
      <div className="split next">
        <h2>What to do next</h2>
        <button className="textlink" onClick={() => jump("Accounts")}>
          See account details <ArrowRight size={16} />
        </button>
      </div>
      <div className="recommendations">
        {recommendations.map((r) => {
          const rows = report.accounts.filter((a) =>
            r.evidence.accountIds.includes(a.id),
          );
          const eligible = r.ruleId === "HIGH_UTILISATION";
          const specific =
            eligible &&
            variant === "B" &&
            rows.length === 1 &&
            rows[0].balancePaise !== null &&
            BigInt(rows[0].balancePaise) >= 3000000n;
          return (
            <article
              key={r.rank}
              data-view={"rank" + r.rank}
              className="surface advice"
            >
              <span className="rank">{String(r.rank).padStart(2, "0")}</span>
              <div>
                <div className="line">
                  <h3>{titles[r.ruleId] ?? r.ruleId}</h3>
                  <span className={"severity " + r.severity}>
                    {r.severity === "HIGH"
                      ? "High priority"
                      : r.severity === "MEDIUM"
                        ? "Review"
                        : "Information"}
                  </span>
                </div>
                {rows.length > 0 && (
                  <p className="evidence">
                    {rows.map((a) => a.lender).join(" · ")}
                    {r.ruleId === "CURRENT_OVERDUE"
                      ? " · " + money(String(r.evidence.value)) + " overdue"
                      : ""}
                  </p>
                )}
                <p>
                  {!review && r.reason + " "}
                  {r.action}
                </p>
                {(r.ruleId === "CURRENT_OVERDUE" ||
                  r.ruleId === "UNRECOGNISED_ACCOUNT") &&
                  rows.map((a) => (
                    <button
                      key={a.id}
                      className="textlink review-link"
                      onClick={() => openAccount(a.id)}
                    >
                      Review {a.lender} account <ArrowRight size={16} />
                    </button>
                  ))}
                {eligible && (
                  <button
                    data-view="cta"
                    className="primary"
                    onClick={() => jump("Simulator", specific ? "30000" : "")}
                  >
                    {specific
                      ? "Try a ₹30,000 repayment"
                      : "Simulate repayment"}
                    <ArrowRight size={17} />
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {!recommendations.length && (
          <p>No actions suggested for this report.</p>
        )}
      </div>
    </>
  );
}

export function Accounts({
  story,
  answers,
  onAnswer,
}: {
  story: Story;
  answers: Record<string, boolean>;
  onAnswer: (id: string, value: boolean) => void;
}) {
  const {
    report,
    analysis: { metrics: m },
  } = story;
  return (
    <div className="stack">
      {report.accounts.length === 0 && (
        <div className="surface">This report lists no credit accounts.</div>
      )}
      {report.accounts.map((a) => {
        const card = m.utilisation.cards.find((c) => c.accountId === a.id);
        return (
          <article
            className="surface account"
            key={a.id}
            id={"account-" + a.id}
            tabIndex={-1}
            aria-label={a.lender}
          >
            <div className="line">
              <Landmark />
              <h2>{a.lender}</h2>
              <span className="severity">{a.status.replaceAll("_", " ")}</span>
            </div>
            <p>
              {a.type.replaceAll("_", " ")} · {a.ownership.toLowerCase()} ·{" "}
              {a.secured === null
                ? "Security unknown"
                : a.secured
                  ? "Secured"
                  : "Unsecured"}
            </p>
            <fieldset className="recognition">
              <legend>
                Do you recognise this account?
                <span className="sr-only"> {a.lender}</span>
              </legend>
              <div>
                {[true, false].map((value) => (
                  <label key={String(value)}>
                    <input
                      type="radio"
                      name={`recognise-${a.id}`}
                      checked={answers[a.id] === value}
                      onChange={() => onAnswer(a.id, value)}
                    />
                    {value ? "Yes" : "No"}
                  </label>
                ))}
              </div>
              <p>
                Demo report ·{" "}
                {a.recognised === null
                  ? "Recognition unknown"
                  : a.recognised
                    ? "Recognised"
                    : "Unfamiliar"}
                . Your answer stays on this page and leaves the report and
                analysis unchanged.
              </p>
              <p role="status">
                {answers[a.id] === false
                  ? "Marked as unfamiliar. Check the lender and account details against your records. No dispute has been sent."
                  : answers[a.id] === true
                    ? "You recognise this account."
                    : ""}
              </p>
            </fieldset>
            <dl>
              {[
                ["Balance", money(a.balancePaise)],
                ["Overdue", money(a.overduePaise)],
                ["Opened", a.openedOn ? date(a.openedOn) : "Unknown"],
                ["Reported", date(a.reportedOn)],
                ...(card
                  ? [
                      ["Credit limit", money(a.limitPaise)],
                      ["Utilisation", pct(card.pct)],
                    ]
                  : []),
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {card?.pct === null && (
              <p>
                Excluded from the overall calculation. Only active, recognised
                individual cards with a known balance and positive limit
                qualify.
              </p>
            )}
            <h3>Monthly payment history</h3>
            {a.payments.length ? (
              <ul className="months">
                {a.payments.map((p) => (
                  <li key={p.period}>
                    <span>
                      {new Date(p.period).toLocaleDateString("en-IN", {
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                    </span>
                    <b>
                      {p.dpd === null ? (
                        <>
                          <CircleHelp />
                          Unknown
                        </>
                      ) : p.dpd === 0 ? (
                        <>
                          <Check />
                          On time
                        </>
                      ) : (
                        <>
                          <Clock3 />
                          {p.dpd} days late
                        </>
                      )}
                    </b>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No monthly observations supplied.</p>
            )}
            {m.discrepancies
              .filter((d) => d.accountIds.includes(a.id))
              .map((d) => (
                <p className="notice" key={d.code}>
                  {d.reason} {d.action}
                </p>
              ))}
          </article>
        );
      })}
      <article className="surface">
        <h2>Report coverage</h2>
        <dl>
          {[
            ["Oldest", m.oldestMonths],
            ["Newest", m.newestMonths],
            ["Average age", m.averageMonths],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v === null ? "Unknown" : v + " months"}</dd>
            </div>
          ))}
        </dl>
        <p>
          {m.unknownAge} eligible accounts missing opening dates.{" "}
          {m.observedPeriods} payment records observed, {m.unknownPeriods}{" "}
          unknown. Unknown months are excluded from punctuality.
        </p>
        <h3>Enquiries</h3>
        <p>
          Counted window starts after {date(m.enquiryWindow.startExclusive)} and
          includes {date(m.enquiryWindow.endInclusive)}.
        </p>
        {report.enquiries.map((e) => (
          <p key={e.id}>
            {e.lender} · {e.kind.toLowerCase()} · {date(e.madeOn)}
          </p>
        ))}
        {!report.enquiries.length && <p>No enquiries reported.</p>}
      </article>
    </div>
  );
}
function Bar({ value, accent = false }: { value: number; accent?: boolean }) {
  return (
    <div className={"bar" + (accent ? " accent" : "")} aria-hidden="true">
      <i style={{ width: Math.min(value, 100) + "%" }} />
    </div>
  );
}
export function Simulator({
  story,
  prefill,
  onSuccess,
  onExpired,
  back,
}: {
  story: Story;
  prefill: string;
  onSuccess: () => void;
  onExpired: () => void;
  back: () => void;
}) {
  const {
    analysis: { metrics: m },
    report,
  } = story;
  const cards = report.accounts.filter(
    (a) =>
      a.balancePaise !== null &&
      BigInt(a.balancePaise) > 0n &&
      m.utilisation.cards.some((c) => c.accountId === a.id && c.pct !== null),
  );
  const [id, select] = useState(cards[0]?.id);
  const card = cards.find((a) => a.id === id);
  const [amount, setAmount] = useState(prefill);
  const [result, setResult] = useState<Simulation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  if (!card || card.balancePaise === null)
    return (
      <div className="surface">
        <h2>No eligible card balance</h2>
        <p>
          This simulation needs a recognised individual card with an active
          balance and a positive limit.
        </p>
        <button className="primary" onClick={back}>
          Back to overview
        </button>
      </div>
    );
  const balance = card.balancePaise;
  function update(value: string) {
    setAmount(value);
    setResult(null);
    setError("");
  }
  async function calculate() {
    const repaymentPaise = parseRupees(amount);
    if (!repaymentPaise)
      return setError(
        "Enter a positive rupee amount with up to two decimal places.",
      );
    if (BigInt(repaymentPaise) > BigInt(balance))
      return setError(
        "This exceeds the reported balance of " + money(balance) + ".",
      );
    setBusy(true);
    setError("");
    try {
      const data = await api<Simulation>("simulations/utilisation", {
        accountId: id,
        reportId: report.id,
        repaymentPaise,
      });
      if (active.current) {
        setResult(data);
        onSuccess();
      }
    } catch (e) {
      if (!active.current) return;
      if (e instanceof RequestError && e.status === 401) onExpired();
      else setError("Unable to calculate. Check your amount and try again.");
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <div className="simgrid">
      <form
        className="surface"
        onSubmit={(e) => {
          e.preventDefault();
          void calculate();
        }}
      >
        <h2>Try a repayment</h2>
        <p>Explore a hypothetical change to one card.</p>
        <label htmlFor="card">Credit card</label>
        <select
          id="card"
          value={id}
          disabled={busy}
          onChange={(e) => {
            select(e.target.value);
            update("");
          }}
        >
          {cards.map((c) => (
            <option key={c.id} value={c.id}>
              {c.lender} · {money(c.limitPaise)} limit
            </option>
          ))}
        </select>
        <label htmlFor="amount">Repayment amount (₹)</label>
        <input
          id="amount"
          value={amount}
          autoComplete="off"
          inputMode="decimal"
          placeholder="Enter amount"
          disabled={busy}
          aria-invalid={!!error}
          aria-describedby={error ? "hint amount-error" : "hint"}
          onChange={(e) => update(e.target.value)}
        />
        <p id="hint">Reported balance {money(balance)}</p>
        {error && (
          <p id="amount-error" role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Calculating…" : "Calculate utilisation"}{" "}
          <ArrowRight size={17} />
        </button>
      </form>
      <section className="surface comparison" aria-live="polite">
        <h2>{result ? "Simulated result" : "Overall utilisation"}</h2>
        <div className="split">
          Reported<strong>{pct(m.utilisation.overallPct)}</strong>
        </div>
        <Bar value={m.utilisation.overallPct ?? 0} />
        {result ? (
          <>
            <div className="split">
              After simulation<strong>{pct(result.after.overallPct)}</strong>
            </div>
            <Bar accent value={result.after.overallPct ?? 0} />
            <p>
              {card.lender} · {money(balance)} →{" "}
              {money(
                String(BigInt(balance) - BigInt(parseRupees(amount) ?? 0)),
              )}
            </p>
            <p>
              Card utilisation{" "}
              {pct(
                result.before.cards.find((c) => c.accountId === id)?.pct ??
                  null,
              )}{" "}
              →{" "}
              {pct(
                result.after.cards.find((c) => c.accountId === id)?.pct ?? null,
              )}
            </p>
          </>
        ) : (
          <p>Calculate to compare the reported and simulated balances.</p>
        )}
        <p className="notice">
          <ShieldCheck size={18} />
          No payment is made. The original report stays unchanged.
        </p>
      </section>
    </div>
  );
}
