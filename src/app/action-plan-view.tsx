"use client";
import { useEffect, useState } from "react";
import { CalendarCheck, Download, ShieldCheck } from "lucide-react";
import { buildPlanIcs, type ActionPlan, type PlanBucket } from "@/lib/action-plan";
import { api, RequestError, type Story } from "./format";

const bucketLabels: Record<PlanBucket, string> = {
  WEEK_1: "Week 1",
  WEEKS_2_4: "Weeks 2–4",
  WEEKS_5_8: "Weeks 5–8",
  WEEKS_9_13: "Weeks 9–13",
};
const buckets: PlanBucket[] = ["WEEK_1", "WEEKS_2_4", "WEEKS_5_8", "WEEKS_9_13"];

function readDone(storageKey: string): string[] {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function ActionPlanView({
  story,
  expired,
  onViewed,
  onCompleted,
}: {
  story: Story;
  expired: () => void;
  onViewed: () => void;
  onCompleted: () => void;
}) {
  const storageKey = `score-coach:plan:${story.analysis.id}`;
  const [plan, setPlan] = useState<ActionPlan | null>(null);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<string[]>(() => readDone(storageKey));

  useEffect(() => {
    let alive = true;
    api<ActionPlan>(`analyses/${story.analysis.id}/plan`)
      .then((res) => {
        if (!alive) return;
        setPlan(res);
        setError(false);
        onViewed();
      })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof RequestError && e.status === 401) expired();
        else setError(true);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.analysis.id]);

  function toggleTask(taskId: string) {
    setDone((prev) => {
      const exists = prev.includes(taskId);
      const next = exists ? prev.filter((id) => id !== taskId) : [...prev, taskId];
      if (!exists) onCompleted();
      try {
        window.sessionStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* Storage is optional. */
      }
      return next;
    });
  }

  function downloadIcs() {
    if (!plan) return;
    const blob = new Blob([buildPlanIcs(plan)], {
      type: "text/calendar;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `score-coach-${story.person.profileId}-90-day-plan.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (error) {
    return (
      <div className="surface">
        <p className="error" role="alert">
          Couldn’t load the 90-day plan. Please refresh the report and try again.
        </p>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="surface">
        <p role="status">Building 90-day action plan…</p>
      </div>
    );
  }

  const completedCount = plan.tasks.filter((t) => done.includes(t.id)).length;

  return (
    <div className="stack">
      <div className="surface">
        <div className="split" style={{ flexWrap: "wrap" }}>
          <div className="line">
            <CalendarCheck aria-hidden="true" />
            <h2>90-day action plan</h2>
          </div>
          <button className="primary" style={{ marginTop: 0 }} onClick={downloadIcs}>
            <Download size={16} />
            Download .ics
          </button>
        </div>
        <p>
          Synthetic profile · {story.person.name} · Plan {plan.planVersion} ·{" "}
          {completedCount} of {plan.tasks.length} tasks checked off in this tab.
        </p>
        {!plan.hasAccounts && (
          <div className="notice" style={{ marginTop: 14 }}>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>
              No credit accounts appear in this report yet, so repayment and
              autopay tasks are skipped.
            </span>
          </div>
        )}
      </div>

      {buckets.map((bucket) => {
        const items = plan.tasks.filter((t) => t.bucket === bucket);
        if (!items.length) return null;
        return (
          <section className="surface" key={bucket}>
            <h3>{bucketLabels[bucket]}</h3>
            <ul className="planlist">
              {items.map((task) => {
                const checked = done.includes(task.id);
                return (
                  <li key={task.id} className={checked ? "planitem done" : "planitem"}>
                    <input
                      id={task.id}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTask(task.id)}
                    />
                    <div>
                      <label htmlFor={task.id} style={{ margin: 0 }}>
                        {task.title}{" "}
                        <span className="severity">{task.effort} effort</span>
                      </label>
                      <p>{task.reason}</p>
                      <p className="evidence">
                        Week {task.targetWeek} · {task.evidence}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <div className="notice">
        <ShieldCheck size={18} aria-hidden="true" />
        <span>{plan.note}</span>
      </div>
    </div>
  );
}
