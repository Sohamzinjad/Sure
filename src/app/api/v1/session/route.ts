import { NextResponse } from "next/server";
import { sessionStatus, startSession } from "@/lib/contracts";
import { ensureSession, requireSession, revokeSession } from "@/lib/session";
import { checkOrigin, readJson, sessionHandler } from "@/lib/session-http";

export const runtime = "nodejs";

function statusResponse({ expiresAt }: { expiresAt: Date }, created = false) {
  return NextResponse.json(
    sessionStatus.parse({ expiresAt: expiresAt.toISOString() }),
    {
      status: created ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function POST(request: Request) {
  return sessionHandler(async () => {
    const blocked = checkOrigin(request);
    if (blocked) return blocked;
    const body = await readJson(request, startSession);
    if (body instanceof Response) return body;
    return ensureSession(request, statusResponse);
  });
}

export async function GET(request: Request) {
  return sessionHandler(async () => {
    const owner = await requireSession(request);
    return owner instanceof Response ? owner : statusResponse(owner);
  });
}

export async function DELETE(request: Request) {
  return sessionHandler(async () => {
    const blocked = checkOrigin(request);
    if (blocked) return blocked;
    const owner = await requireSession(request);
    return owner instanceof Response ? owner : revokeSession(owner);
  });
}
