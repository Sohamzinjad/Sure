import { buildNegotiationPack, negotiationPackInput } from "@/lib/negotiation-pack";
import { ownedAnalysis, ownedReport } from "@/lib/owned";
import {
  json,
  missing,
  resource,
  type ResourceContext,
} from "@/lib/private-api";
import { readJson } from "@/lib/session-http";

export function POST(request: Request, ctx: ResourceContext) {
  return resource(request, ctx, async (id, owner) => {
    const input = await readJson(request, negotiationPackInput);
    if (input instanceof Response) return input;
    const data = await ownedAnalysis(id, owner);
    if (!data) return missing();
    const report = await ownedReport(data.reportId, owner);
    if (!report) return missing();
    return json(
      buildNegotiationPack({
        analysis: data,
        snapshot: report,
        input,
      }),
    );
  });
}
