import { buildActionPlan } from "@/lib/action-plan";
import { ownedAnalysis, ownedReport } from "@/lib/owned";
import {
  json,
  missing,
  resource,
  type ResourceContext,
} from "@/lib/private-api";

export function GET(request: Request, ctx: ResourceContext) {
  return resource(request, ctx, async (id, owner) => {
    const data = await ownedAnalysis(id, owner);
    if (!data) return missing();
    const report = await ownedReport(data.reportId, owner);
    if (!report) return missing();
    return json(
      buildActionPlan({
        analysisId: data.id,
        analysis: data,
        reportDate: data.reportDate,
        profileId: report.profileId,
        enquiries: report.enquiries,
      }),
    );
  });
}
