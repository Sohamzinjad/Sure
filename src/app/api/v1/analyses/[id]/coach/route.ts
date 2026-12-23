import { ownedReport, ownedAnalysis } from "@/lib/owned";
import {
  json,
  resource,
  missing,
  type ResourceContext,
} from "@/lib/private-api";
import { readJson } from "@/lib/session-http";
import { answer, coachInput } from "@/lib/coach";
import { requireSession } from "@/lib/session";
export function POST(request: Request, ctx: ResourceContext) {
  return resource(request, ctx, async (id, owner) => {
    const input = await readJson(request, coachInput);
    if (input instanceof Response) return input;
    const data = await ownedAnalysis(id, owner);
    if (!data) return missing();
    const report = await ownedReport(data.reportId, owner);
    if (!report) return missing();
    const reply = await answer(data, report, input, owner);
    const active = await requireSession(request);
    if (active instanceof Response) return active;
    return json(reply);
  });
}
