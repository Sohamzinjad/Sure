"use client";
import { useEffect, useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import type { ReadinessReport, ReadinessStatus } from "@/lib/readiness";
import { api, RequestError, type Story } from "./format";

const statusLabel: Record<ReadinessStatus, string> = {
  READY: "Ready",
  NOT_YET: "Not yet",
  NEEDS_INPUT: "Needs input",
  VERIFY_FIRST: "Verify first",
};

const statusClass: Record<ReadinessStatus, string> = {
  READY: "severity READY",
  NOT_YET: "severity MEDIUM",
  NEEDS_INPUT: "severity",
  VERIFY_FIRST: "severity HIGH",
};

export function ReadinessCard({
  story,
  onViewed,
  onExpired,
  jumpToTools,
  jumpToSimulator,
}: {
  story: Story;
  onViewed: () => void;
  onExpired: () => void;
  jumpToTools: () => void;
  jumpToSimulator: (amount?: string) => void;
}) {
  const [data, setData] = useState<ReadinessReport | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    api<ReadinessReport>(`analyses/${story.analysis.id}/readiness`)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setError(false);
        onViewed();
      })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof RequestError && e.status === 401) onExpired();
        else setError(true);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.analysis.id]);

  return (
    <section className="surface readiness" aria-labelledby="readiness-title">
      <div className="split" style={{ flexWrap: "wrap" }}>
        <h2 id="readiness-title">Borrowing readiness</h2>
        {data && (
          <span className={statusClass[data.overallStatus]}>
            {statusLabel[data.overallStatus]} · {data.readinessVersion}
          </span>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          Couldn’t load readiness checks. Refresh the report to retry.
        </p>
      )}
      {!data && !error && <p role="status">Checking readiness gates…</p>}
      {data && (
        <>
          <p>
            Snapshot date {data.reportDate} · Rules {data.ruleVersion}
            {data.earliestPossibleDate
              ? ` · Earliest possible date: ${data.earliestPossibleDate}`
              : ""}
          </p>
          <ul className="readiness-list">
            {data.gates
              .filter(
                (gate) =>
                  gate.id !== "UTILISATION_UNDER_30" ||
                  story.analysis.metrics.utilisation.overallPct !== null,
              )
              .map((gate) => (
                <li key={gate.id} className="readiness-item">
                  <div className="split" style={{ flexWrap: "wrap" }}>
                    <strong>{gate.label}</strong>
                    <span className={statusClass[gate.status]}>
                      {statusLabel[gate.status]}
                    </span>
                  </div>
                  {gate.id === "FOIR_COMFORTABLE" &&
                  gate.status === "NEEDS_INPUT" ? (
                    <p>
                      Enter your monthly income and repayments to check this
                      ratio.
                    </p>
                  ) : (
                    <>
                      <p>{gate.evidence}</p>
                      <p className="evidence">{gate.nextStep}</p>
                    </>
                  )}
                  {gate.id === "UTILISATION_UNDER_30" &&
                    gate.status === "NOT_YET" &&
                    gate.repaymentTo30Paise && (
                      <button
                        type="button"
                        className="textlink"
                        onClick={() => {
                          const paise = BigInt(gate.repaymentTo30Paise!);
                          const frac = paise % 100n;
                          const rupees =
                            (paise / 100n).toString() +
                            (frac ? "." + String(frac).padStart(2, "0") : "");
                          jumpToSimulator(rupees);
                        }}
                      >
                        Simulate this amount <ArrowRight size={15} />
                      </button>
                    )}
                  {gate.id === "FOIR_COMFORTABLE" &&
                    gate.status === "NEEDS_INPUT" && (
                      <button
                        type="button"
                        className="textlink"
                        onClick={jumpToTools}
                      >
                        Open FOIR calculator <ArrowRight size={15} />
                      </button>
                    )}
                </li>
              ))}
          </ul>
          <p className="notice" style={{ marginTop: 14 }}>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>{data.note}</span>
          </p>
        </>
      )}
    </section>
  );
}
