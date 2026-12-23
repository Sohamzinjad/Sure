import { ownedAnalysis } from "@/lib/owned";
import {
  resource,
  json,
  missing,
  type ResourceContext,
} from "@/lib/private-api";
export async function GET(request: Request, context: ResourceContext) {
  return resource(request, context, async (id, sessionId) => {
    const row = await ownedAnalysis(id, sessionId);
    return row ? json(row) : missing();
  });
}
