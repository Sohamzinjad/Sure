import { z } from "zod";
import { requireSession, privateError } from "./session";
import { checkOrigin } from "./session-http";

export type ResourceContext = { params: Promise<{ id: string }> };
export const missing = () =>
  privateError(404, "NOT_FOUND", "Resource not found.");
export function json(data: unknown, location?: string) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (location) headers.set("Location", location);
  return Response.json(data, { status: location ? 201 : 200, headers });
}
export async function protectedRequest(
  request: Request,
  handle: (sessionId: string) => Promise<Response>,
) {
  try {
    if (request.method === "POST") {
      const blocked = checkOrigin(request);
      if (blocked) return blocked;
    }
    const session = await requireSession(request);
    if (session instanceof Response) return session;
    return await handle(session.id);
  } catch {
    return privateError(
      503,
      "INTERNAL",
      "Service unavailable. Please try again.",
    );
  }
}
export function resource(
  request: Request,
  context: ResourceContext,
  handle: (id: string, sessionId: string) => Promise<Response>,
) {
  return protectedRequest(request, async (sessionId) => {
    const id = z.uuid().safeParse((await context.params).id);
    if (!id.success)
      return privateError(400, "INVALID_REQUEST", "Invalid resource ID.");
    return handle(id.data, sessionId);
  });
}
