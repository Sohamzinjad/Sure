import { runAnalysis } from "@/lib/owned";
import { createAnalysis } from "@/lib/contracts";
import { unauthorised } from "@/lib/session";
import { readJson } from "@/lib/session-http";
import {
  resource,
  json,
  missing,
  type ResourceContext,
} from "@/lib/private-api";
export async function POST(request: Request, context: ResourceContext) {
  return resource(request, context, async (id, sessionId) => {
    const body = await readJson(request, createAnalysis);
    if (body instanceof Response) return body;
    const result = await runAnalysis(id, sessionId);
    if (result === "expired") return unauthorised(true);
    if (!result) return missing();
    return json(
      result.data,
      result.created ? "/api/v1/analyses/" + result.data.id : undefined,
    );
  });
}
