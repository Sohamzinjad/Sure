import type { Prisma } from "../generated/prisma/client";
import type { z } from "zod";
import { report, type createReport } from "./contracts";
import { fixtures } from "./fixtures";

type ProfileId = z.infer<typeof createReport>["profileId"];
export const children = {
  accounts: {
    orderBy: { id: "asc" },
    include: { payments: { orderBy: { period: "asc" } } },
  },
  enquiries: { orderBy: [{ madeOn: "asc" }, { id: "asc" }] },
} satisfies Prisma.ReportInclude;
type Saved = Prisma.ReportGetPayload<{ include: typeof children }>;
const date = (value: Date) => value.toISOString().slice(0, 10);

// Only project public fields. Dates and money cross the JSON boundary as strings.
export function reportResponse(row: Saved) {
  const snapshot = report.parse({
    id: row.id,
    profileId: row.profileId,
    source: row.source,
    bureau: row.bureau,
    modelVersion: row.modelVersion,
    score: row.score,
    reportDate: date(row.reportDate),
    accounts: row.accounts.map((a) => ({
      id: a.id,
      lender: a.lender,
      type: a.type,
      status: a.status,
      ownership: a.ownership,
      secured: a.secured,
      recognised: a.recognised,
      openedOn: a.openedOn ? date(a.openedOn) : null,
      reportedOn: date(a.reportedOn),
      limitPaise: a.limitPaise?.toString() ?? null,
      balancePaise: a.balancePaise?.toString() ?? null,
      overduePaise: a.overduePaise?.toString() ?? null,
      payments: a.payments.map((p) => ({ period: date(p.period), dpd: p.dpd })),
    })),
    enquiries: row.enquiries.map((e) => ({
      id: e.id,
      kind: e.kind,
      lender: e.lender,
      madeOn: date(e.madeOn),
    })),
  });
  for (const a of snapshot.accounts) {
    if (
      a.reportedOn > snapshot.reportDate ||
      (a.openedOn && a.openedOn > a.reportedOn) ||
      a.payments.some((p) => p.period > a.reportedOn)
    )
      throw Error("INVALID_REPORT");
  }
  if (snapshot.enquiries.some((e) => e.madeOn > snapshot.reportDate))
    throw Error("INVALID_REPORT");
  return snapshot;
}

export async function createOrReadReport(
  tx: Prisma.TransactionClient,
  sessionId: string,
  profileId: ProfileId,
) {
  if (!(await lockSession(tx, sessionId))) return null;
  const existing = await tx.report.findUnique({
    where: { sessionId_profileId: { sessionId, profileId } },
    include: children,
  });
  if (existing) return { created: false, snapshot: reportResponse(existing) };
  const saved = await tx.report.create({
    data: { ...fixtures[profileId], profileId, sessionId },
    include: children,
  });
  // A validation failure here aborts the enclosing transaction.
  return { created: true, snapshot: reportResponse(saved) };
}

export async function lockSession(
  tx: Prisma.TransactionClient,
  sessionId: string,
) {
  // Serialise first writes for this owner and recheck expiry after waiting for logout.
  const [session] = await tx.$queryRaw<{ expiresAt: Date }[]>`
 SELECT "expiresAt" FROM "DemoSession" WHERE id = ${sessionId}::uuid FOR UPDATE`;
  return !!session && session.expiresAt.getTime() > Date.now();
}
