import type { Prisma } from "../generated/prisma/client";
import { analyseReport } from "./analysis";
import { analysis } from "./contracts";
import { children, lockSession } from "./reports";
import { ruleVersion } from "./rule-version";
import { database } from "./db";

function owner(sessionId: string) {
  return {
    sessionId,
    source: "DEMO",
    session: { expiresAt: { gt: new Date() } },
  };
}
export function ownedReport(
  id: string,
  sessionId: string,
  db: Prisma.TransactionClient = database(),
) {
  return db.report.findFirst({
    where: { id, ...owner(sessionId) },
    include: children,
  });
}
const include = {
  recommendations: { orderBy: { rank: "asc" } },
  report: { select: { source: true, reportDate: true } },
} satisfies Prisma.AnalysisInclude;

function response(row: Prisma.AnalysisGetPayload<{ include: typeof include }>) {
  return analysis.parse({
    id: row.id,
    reportId: row.reportId,
    source: row.report.source,
    ruleVersion: row.ruleVersion,
    reportDate: row.report.reportDate.toISOString().slice(0, 10),
    createdAt: row.createdAt.toISOString(),
    metrics: row.metrics,
    recommendations: row.recommendations.map(
      ({ rank, ruleId, severity, reason, action, evidence }) => ({
        rank,
        ruleId,
        severity,
        reason,
        action,
        evidence,
      }),
    ),
  });
}
export async function ownedAnalysis(id: string, sessionId: string) {
  const row = await database().analysis.findFirst({
    where: { id, report: owner(sessionId) },
    include,
  });
  return row ? response(row) : null;
}
export function runAnalysis(reportId: string, sessionId: string) {
  return database().$transaction(
    async (tx) => {
      if (!(await lockSession(tx, sessionId))) return "expired";
      const prior = await tx.analysis.findFirst({
        where: { reportId, ruleVersion, report: owner(sessionId) },
        include,
      });
      if (prior) return { created: false, data: response(prior) };
      const snapshot = await ownedReport(reportId, sessionId, tx);
      if (!snapshot) return null;
      const { metrics, recommendations } = analyseReport(snapshot);
      const row = await tx.analysis.create({
        data: {
          reportId,
          ruleVersion,
          metrics,
          recommendations: { create: recommendations },
        },
        include,
      });
      return { created: true, data: response(row) };
    },
    { isolationLevel: "ReadCommitted" },
  );
}
