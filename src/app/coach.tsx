"use client";
import { useRef, useState, useEffect } from "react";
import {
  ArrowRight,
  ArrowLeft,
  ChartNoAxesColumn,
  ShieldCheck,
  RefreshCw,
  LogOut,
  X,
  LoaderCircle,
  TrendingUp,
} from "lucide-react";
import {
  chooseVariant,
  readCounts,
  countEvent,
  events,
  type Variant,
} from "@/lib/experience";
import {
  api,
  RequestError,
  date,
  type Catalogue,
  type Story,
  type Report,
  type Analysis,
} from "./format";
import { Landscape } from "./landscapes";
import { ReportChat } from "./report-chat";
import { LoanTools } from "./loan-tools";
import { ActionPlanView } from "./action-plan-view";
import { ReadinessCard } from "./readiness-card";
import { Overview, Accounts, Simulator } from "./dashboard";

const labels = [
  "Profile starts",
  "Analyses started",
  "Analyses completed",
  "Analyses failed",
  "Recommendation views",
  "Simulations",
  "Eligible CTA views",
  "First simulations after view",
  "FOIR calculations",
  "LTV calculations",
  "Savings simulations",
  "Plan views",
  "Plan tasks completed",
  "Readiness views",
  "Negotiation packs",
];
const tabs = [
  "Overview",
  "Accounts",
  "Simulator",
  "Loan tools",
  "Plan",
  "Coach",
] as const;
type Tab = (typeof tabs)[number];
function storage() {
  try {
    return window.sessionStorage;
  } catch {
    return {
      getItem: () => {
        throw Error("Storage unavailable");
      },
      setItem: () => {},
    };
  }
}
const titles = {
  "rahul-v1": "Credit utilisation",
  "priya-v1": "Account verification",
  "sneha-v1": "First credit report",
};
export default function Coach({
  catalogue,
  experiment,
  hasCookie,
}: {
  catalogue: Catalogue | null;
  experiment: boolean;
  hasCookie: boolean;
}) {
  const [story, setStory] = useState<Story | null>(null);
  const [tab, setTab] = useState<Tab>("Overview");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [started, setStarted] = useState(hasCookie);
  const [insights, setInsights] = useState(false);
  const [override, setOverride] = useState<Variant | null>(null);
  const [assigned, setAssigned] = useState<Variant>("A");
  const variant = experiment ? (override ?? assigned) : "A";
  const [prefill, setPrefill] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const tracked = useRef(new Set<string>());
  const viewed = useRef<HTMLDivElement>(null);
  const focusTitle = () =>
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  function track(name: (typeof events)[number]) {
    countEvent(storage(), name, variant);
  }
  useEffect(() => {
    const picked = chooseVariant(storage(), experiment, Math.random());
    const timer = setTimeout(() => setAssigned(picked), 0);
    return () => clearTimeout(timer);
  }, [experiment]);
  useEffect(() => {
    if (!story || tab !== "Overview" || !viewed.current) return;
    const seen = tracked.current;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const key = entry.target.getAttribute("data-view");
        if (!entry.isIntersecting || !key || seen.has(key)) continue;
        seen.add(key);
        countEvent(
          storage(),
          key === "cta" ? "cta_seen" : "recommendation_viewed",
          variant,
        );
      }
    });
    viewed.current
      .querySelectorAll("[data-view]")
      .forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [story, tab, variant]);
  function expired() {
    setStory(null);
    setStarted(false);
    setError("This session ended. Choose a profile to start again.");
    focusTitle();
  }
  async function load(person: Story["person"], refresh = false) {
    if (busy) return;
    setError("");
    setBusy(
      refresh
        ? "Refreshing report…"
        : "Analysing " + person.name + "’s report…",
    );
    if (!refresh) {
      track("onboarding_started");
      track("credit_analysis_started");
    }
    try {
      const report =
        refresh && story
          ? await api<Report>("reports/" + story.report.id)
          : await api<Report>("reports", { profileId: person.profileId });
      setStarted(true);
      const analysis =
        refresh && story
          ? await api<Analysis>("analyses/" + story.analysis.id)
          : await api<Analysis>("reports/" + report.id + "/analyses", {});
      if (!refresh) {
        track("credit_analysis_completed");
        tracked.current.clear();
      }
      setStory({ report, analysis, person });
      setTab("Overview");
      focusTitle();
    } catch (e) {
      if (!refresh) track("credit_analysis_failed");
      if (e instanceof RequestError && e.status === 401) expired();
      else
        setError(
          e instanceof RequestError && e.status === 429
            ? "Too many requests. Try again in a minute."
            : "We couldn’t load the report. Please try again.",
        );
    } finally {
      setBusy("");
    }
  }
  function switchProfile() {
    setStory(null);
    setError("");
    setTab("Overview");
    focusTitle();
  }
  async function logout() {
    setBusy("Ending session…");
    try {
      await api("session", undefined, "DELETE");
      switchProfile();
      setStarted(false);
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) expired();
      else setError("Couldn’t end the session. Please retry.");
    } finally {
      setBusy("");
    }
  }
  function jump(next: Tab, amount = "") {
    if (tab === next) return;
    requestAnimationFrame(() => {
      const panel = viewed.current;
      if (!panel) return;
      const target = panel.querySelector<HTMLElement>("#amount") ?? panel;
      target.focus({ preventScroll: true });
      panel.previousElementSibling?.scrollIntoView({ block: "start" });
    });
    setPrefill(amount);
    setTab(next);
    setError("");
  }
  function recordSimulation() {
    track("simulator_used");
    if (tracked.current.has("cta") && !tracked.current.has("completed")) {
      tracked.current.add("completed");
      track("cta_completed");
    }
  }
  const a = insights ? readCounts(storage(), "A") : null,
    b = insights ? readCounts(storage(), "B") : null;
  return (
    <>
      <header className="mast">
        <div className="wrap mastinner">
          <div className="brand">
            <span className="mark">
              <TrendingUp size={24} strokeWidth={2.5} />
            </span>
            Score Coach
          </div>
          <div className="tools">
            <button
              className="quiet"
              disabled={!!busy}
              onClick={() => {
                setInsights(true);
                dialog.current?.showModal();
              }}
              aria-label="Demo insights"
            >
              <ChartNoAxesColumn size={18} />
              <span>Demo insights</span>
            </button>
            {started && (
              <button
                className="quiet"
                disabled={!!busy}
                onClick={logout}
                aria-label="End session"
              >
                <LogOut size={17} />
                <span>End session</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {busy && (
          <div role="status" className="loading">
            <LoaderCircle className="spin" size={18} />
            {busy}
          </div>
        )}
        {!story ? (
          <section className="landing">
            <div className="intro">
              <div className="eyebrow">
                <span />
                Interactive demo
              </div>
              <h1 ref={heading} tabIndex={-1}>
                Choose a <em>credit story</em>
              </h1>
              <p>
                Explore a sample report, see what needs attention and try a
                repayment.
              </p>
            </div>
            {catalogue?.items.length ? (
              <div className="stories">
                {catalogue.items.map((p) => (
                  <button
                    className="story"
                    key={p.profileId}
                    disabled={!!busy}
                    onClick={() => load(p)}
                  >
                    <Landscape profile={p.profileId} />
                    <span className="storybody">
                      <span className="label">{titles[p.profileId]}</span>
                      <span className="person">{p.name}</span>
                      <span className="scenario">{p.scenario}</span>
                      <span className="open">
                        Explore profile <ArrowRight size={19} />
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div role="alert" className="surface">
                {catalogue
                  ? "No demo reports available."
                  : "Demo profiles are temporarily unavailable."}{" "}
                <button className="textlink" onClick={() => location.reload()}>
                  Retry
                </button>
              </div>
            )}
            <p className="safe">
              <ShieldCheck size={18} />
              Fictional profiles only. No personal details or credit checks.
            </p>
          </section>
        ) : (
          <section className="workspace">
            <div className="split">
              <button
                className="quiet"
                disabled={!!busy}
                onClick={switchProfile}
              >
                <ArrowLeft size={17} />
                Switch profile
              </button>
              <button
                className="quiet"
                disabled={!!busy}
                onClick={() => load(story.person, true)}
              >
                <RefreshCw size={15} />
                Refresh report
              </button>
            </div>
            <div className="reportHeading">
              <h1 tabIndex={-1} ref={heading}>
                {story.person.name}’s credit overview
              </h1>
              <p>
                <b>Demo</b> {story.report.bureau} ·{" "}
                {date(story.report.reportDate)} · Rules{" "}
                {story.analysis.ruleVersion}
              </p>
            </div>
            <nav aria-label="Report sections">
              {tabs.map((t) => (
                <button
                  key={t}
                  aria-current={t === tab ? "page" : undefined}
                  disabled={!!busy}
                  onClick={() => jump(t)}
                >
                  {t}
                </button>
              ))}
            </nav>
            <div ref={viewed} tabIndex={-1} className="panels">
              {tab === "Overview" ? (
                <>
                  <Overview story={story} variant={variant} jump={jump} />
                  <ReadinessCard
                    key={story.analysis.id}
                    story={story}
                    onViewed={() => track("readiness_viewed")}
                    onExpired={expired}
                    jumpToTools={() => jump("Loan tools")}
                    jumpToSimulator={(amount) => jump("Simulator", amount)}
                  />
                </>
              ) : tab === "Accounts" ? (
                <Accounts story={story} />
              ) : tab === "Loan tools" ? (
                <LoanTools
                  key={story.report.id}
                  story={story}
                  expired={expired}
                  onEvent={track}
                />
              ) : tab === "Plan" ? (
                <ActionPlanView
                  key={story.analysis.id}
                  story={story}
                  expired={expired}
                  onViewed={() => track("plan_viewed")}
                  onCompleted={() => track("plan_task_completed")}
                />
              ) : tab === "Coach" ? (
                <ReportChat
                  key={story.analysis.id}
                  story={story}
                  expired={expired}
                />
              ) : (
                <Simulator
                  story={story}
                  prefill={prefill}
                  onSuccess={recordSimulation}
                  onExpired={expired}
                  back={() => jump("Overview")}
                />
              )}
            </div>
            <p className="safe">
              <ShieldCheck size={17} />
              Synthetic data · Educational demo · No score predictions or loan
              offers
            </p>
          </section>
        )}
      </main>
      <dialog
        ref={dialog}
        aria-labelledby="insights-title"
        onClose={() => setInsights(false)}
      >
        <div className="split">
          <h2 id="insights-title">Demo insights</h2>
          <button
            className="quiet"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          Counts stay in this browser tab. Only event names and variants are
          recorded. Storage may be unavailable in private mode.
        </p>
        <h3>Repayment prompt</h3>
        <p>
          A shows a general prompt. B offers a ₹30,000 scenario on Rahul’s card.
          Switch profiles to try another version.
        </p>
        <fieldset disabled={!experiment || !!story}>
          <legend>
            {!experiment
              ? "Experiment off"
              : story
                ? "Current version " + variant
                : "Preview a version"}
          </legend>
          {([null, "A", "B"] as const).map((v) => (
            <button
              key={String(v)}
              aria-pressed={override === v}
              onClick={() => setOverride(v)}
            >
              {v ?? "Auto (" + assigned + ")"}
            </button>
          ))}
        </fieldset>
        {a && b && (
          <table>
            <caption>Local demo counters</caption>
            <thead>
              <tr>
                <th>Event</th>
                <th>A</th>
                <th>B</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event, i) => (
                <tr key={event}>
                  <td>{labels[i]}</td>
                  <td>{a[event]}</td>
                  <td>{b[event]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p>
          CTA means the simulator button. One completion counts per eligible
          profile view. Repeated runs and manual previews make these
          illustrative counts.
        </p>
      </dialog>
    </>
  );
}
