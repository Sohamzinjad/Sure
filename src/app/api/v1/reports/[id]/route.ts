import { ownedReport } from "@/lib/owned";
import { reportResponse } from "@/lib/reports";
import {
  resource,
  json,
  missing,
  type ResourceContext,
} from "@/lib/private-api";
export async function GET(request: Request, context: ResourceContext) {
  return resource(request, context, async (id, sessionId) => {
    const row = await ownedReport(id, sessionId);
    return row ? json(reportResponse(row)) : missing();
  });
}
