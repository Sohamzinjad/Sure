"use client";
import { useRef, useState, useEffect, useLayoutEffect } from "react";
import {
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  RefreshCw,
  LogOut,
  LoaderCircle,
  TrendingUp,
} from "lucide-react";
import {
  chooseVariant,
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
import { CardPortfolioView } from "./card-portfolio-view";
import { StudentLoanView } from "./student-loan-view";
import { BusinessPathView } from "./business-path-view";
import { Overview, Accounts, Simulator, isFirstReport } from "./dashboard";

type Tab =
  | "Overview"
  | "Accounts"
  | "Simulator"
  | "Portfolio"
  | "Student guide"
  | "Business guide"
  | "Loan tools"
  | "Plan"
  | "Coach";

function tabsForPerson(person: Story["person"]): readonly Tab[] {
  if (person.journey === "STUDENT_LOAN") {
    return ["Student guide", "Loan tools", "Plan"];
  }
  if (person.journey === "BUSINESS_STARTER") {
    return ["Business guide", "Loan tools", "Plan"];
  }
  if (person.profileId === "priya-cards-v1") {
    return [
      "Portfolio",
      "Overview",
      "Accounts",
      "Simulator",
      "Loan tools",
      "Plan",
      "Coach",
    ];
  }
  return ["Overview", "Accounts", "Simulator", "Loan tools", "Plan", "Coach"];
}

function defaultTab(person: Story["person"]): Tab {
  if (person.journey === "STUDENT_LOAN") return "Student guide";
  if (person.journey === "BUSINESS_STARTER") return "Business guide";
  if (person.profileId === "priya-cards-v1") return "Portfolio";
  return "Overview";
}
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
  "priya-cards-v1": "Card portfolio",
  "sneha-student-v1": "Student loan guide",
  "imran-business-v1": "Business starter guide",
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
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [assigned, setAssigned] = useState<Variant>("A");
  const variant = experiment ? assigned : "A";
  const [prefill, setPrefill] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const tracked = useRef(new Set<string>());
  const accountTarget = useRef<string | null>(null);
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
    setAnswers({});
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
      setTab(defaultTab(person));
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
    setAnswers({});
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
  // Focus the new panel before paint so a later frame cannot interrupt typing.
  useLayoutEffect(() => {
    const panel = viewed.current;
    if (!panel) return;
    if (tab === "Accounts" && accountTarget.current) {
      const account = document.getElementById(
        "account-" + accountTarget.current,
      );
      accountTarget.current = null;
      if (account) {
        account.focus({ preventScroll: true });
        account.scrollIntoView({ block: "start" });
        return;
      }
    }
    const target = panel.querySelector<HTMLElement>("#amount") ?? panel;
    target.focus({ preventScroll: true });
    panel.previousElementSibling?.scrollIntoView({ block: "start" });
  }, [tab]);

  function jump(next: Tab, amount = "") {
    if (tab === next) return;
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
                Choose a <em>demo journey</em>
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
                      <span className="scenario">{p.journey.replaceAll("_", " ")}</span>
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
              {tabsForPerson(story.person).map((t) => (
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
              {tab === "Portfolio" ? (
                <CardPortfolioView
                  key={story.analysis.id}
                  story={story}
                  expired={expired}
                  onCompared={() => track("allocation_compared")}
                />
              ) : tab === "Student guide" ? (
                <StudentLoanView
                  key={story.analysis.id}
                  story={story}
                  expired={expired}
                  onViewed={() => track("student_guide_viewed")}
                  onCompared={() => track("moratorium_option_compared")}
                />
              ) : tab === "Business guide" ? (
                <BusinessPathView
                  key={story.analysis.id}
                  story={story}
                  expired={expired}
                  onViewed={() => {
                    track("business_path_viewed");
                    track("gst_check_viewed");
                  }}
                />
              ) : tab === "Overview" ? (
                <>
                  <Overview
                    story={story}
                    variant={variant}
                    jump={jump}
                    openAccount={(id) => {
                      accountTarget.current = id;
                      jump("Accounts");
                    }}
                  />
                  {!isFirstReport(story) && (
                    <ReadinessCard
                      key={story.analysis.id}
                      story={story}
                      onViewed={() => track("readiness_viewed")}
                      onExpired={expired}
                      jumpToTools={() => jump("Loan tools")}
                      jumpToSimulator={(amount) => jump("Simulator", amount)}
                    />
                  )}
                </>
              ) : tab === "Accounts" ? (
                <Accounts
                  story={story}
                  answers={answers}
                  onAnswer={(id, value) =>
                    setAnswers((prev) => ({ ...prev, [id]: value }))
                  }
                />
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
    </>
  );
}
