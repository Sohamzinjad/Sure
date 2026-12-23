import { z } from "zod";
import { enquiry, type enquiryMetrics } from "./contracts";
export { ruleVersion } from "./rule-version";

// Product heuristic for a review prompt. The raw count is independent of it.
export const enquiryReviewThreshold = 4;

const snapshot = z.object({
  reportDate: z.date(),
  enquiries: z.array(
    z.object({
      id: enquiry.shape.id,
      kind: enquiry.shape.kind,
      madeOn: z.date(),
    }),
  ),
});

function day(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function sixMonthsEarlier(asOf: Date) {
  const cutoff = new Date(asOf);
  // Day zero of the following month finds the last day of the target month.
  cutoff.setUTCMonth(asOf.getUTCMonth() - 6 + 1, 0);
  cutoff.setUTCDate(Math.min(asOf.getUTCDate(), cutoff.getUTCDate()));
  return day(cutoff);
}

type Snapshot = z.infer<typeof snapshot>;
export function calculateCreditEnquiries(report: {
  reportDate: Date;
  enquiries: readonly Snapshot["enquiries"][number][];
}): z.infer<typeof enquiryMetrics> {
  const input = snapshot.safeParse(report);
  if (!input.success) throw Error("INVALID_REPORT");
  const { reportDate, enquiries } = input.data;
  const startExclusive = sixMonthsEarlier(reportDate);
  const endInclusive = day(reportDate);
  const seen = new Set<string>();
  const hard: { id: string; date: string }[] = [];
  let recentSoftEnquiries = 0;

  for (const { id, kind, madeOn } of enquiries) {
    const date = day(madeOn);
    if (seen.has(id) || date > endInclusive) throw Error("INVALID_REPORT");
    seen.add(id);
    if (date <= startExclusive) continue;
    if (kind === "HARD") hard.push({ id, date });
    else recentSoftEnquiries++;
  }
  hard.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return {
    enquiryWindow: { startExclusive, endInclusive },
    recentHardEnquiries: hard.length,
    recentSoftEnquiries,
    recentHardEnquiryIds: hard.map((e) => e.id),
    reviewEnquiries: hard.length >= enquiryReviewThreshold,
  };
}
