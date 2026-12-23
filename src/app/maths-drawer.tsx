"use client";
import { Calculator } from "lucide-react";
import type { MathsExplanation } from "@/lib/math-explanations";

export function MathsDrawer({ maths }: { maths: MathsExplanation }) {
  return (
    <details className="maths-drawer">
      <summary>
        <Calculator size={14} aria-hidden="true" />
        Show the maths
      </summary>
      <div className="maths-body">
        <p>
          <strong>Formula:</strong> {maths.formula}
        </p>
        <p>
          <strong>Inputs:</strong> {maths.inputs}
        </p>
        <p>
          <strong>Exclusions:</strong> {maths.exclusions}
        </p>
        <p className="maths-meta">
          Rule version {maths.ruleVersion} · {maths.explainVersion}
        </p>
      </div>
    </details>
  );
}
