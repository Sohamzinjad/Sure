import { buildReadiness } from "@/lib/readiness";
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
      buildReadiness({
        analysis: data,
        snapshot: report,
      }),
    );
  });
}
