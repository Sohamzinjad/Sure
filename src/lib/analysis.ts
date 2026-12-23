import type { z } from "zod";
import { analysis } from "./contracts";
import { calculateCreditAgeAndMix } from "./credit-age";
import { calculateCreditEnquiries } from "./credit-enquiries";
import { detectDiscrepancies } from "./discrepancies";
import { calculatePaymentHistory } from "./payment-history";
import { rankRecommendations } from "./recommendations";
import { ruleVersion } from "./rule-version";
import { calculateUtilisation, toUtilisationMetrics } from "./utilisation";

// The service supplies a single owned report with nested account payments.
type Account = Parameters<typeof detectDiscrepancies>[0]["accounts"][number] &
  Parameters<typeof calculatePaymentHistory>[0]["accounts"][number];
export type Snapshot = {
  id: string;
  source: string;
  reportDate: Date;
  accounts: readonly Account[];
  enquiries: Parameters<typeof calculateCreditEnquiries>[0]["enquiries"];
};

// Database-generated fields belong to the persistence layer.
const resultSchema = analysis.omit({ id: true, createdAt: true });
export type AnalysisResult = z.infer<typeof resultSchema>;

export function analyseReport(report: Snapshot): AnalysisResult {
  if (
    report.source !== "DEMO" ||
    !analysis.shape.reportId.safeParse(report.id).success
  )
    throw Error("INVALID_REPORT");
  const discrepancies = detectDiscrepancies(report);
  const accounts = [...report.accounts].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  const utilisation = calculateUtilisation(accounts);
  const metrics = {
    utilisation: toUtilisationMetrics(utilisation),
    ...calculatePaymentHistory(report),
    ...calculateCreditAgeAndMix(report),
    ...calculateCreditEnquiries(report),
    ...discrepancies,
  };
  const recommendations = rankRecommendations(
    accounts,
    metrics,
    utilisation.cards,
  );
  return resultSchema.parse({
    reportId: report.id,
    source: report.source,
    reportDate: report.reportDate.toISOString().slice(0, 10),
    ruleVersion,
    metrics,
    recommendations,
  });
}
