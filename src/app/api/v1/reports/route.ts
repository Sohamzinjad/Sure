import { NextResponse } from "next/server";
import { createReport } from "@/lib/contracts";
import { database } from "@/lib/db";
import { createOrReadReport } from "@/lib/reports";
import { ensureSession, privateError, unauthorised } from "@/lib/session";
import { checkOrigin, readJson } from "@/lib/session-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const blocked = checkOrigin(request);
    if (blocked) return blocked;
    const input = await readJson(request, createReport);
    if (input instanceof Response) return input;
    return await database().$transaction(
      (tx) =>
        ensureSession(
          request,
          async (owner) => {
            const result = await createOrReadReport(
              tx,
              owner.id,
              input.profileId,
            );
            if (!result) return unauthorised(true);
            const headers = new Headers({ "Cache-Control": "no-store" });
            if (result.created)
              headers.set("Location", "/api/v1/reports/" + result.snapshot.id);
            return NextResponse.json(result.snapshot, {
              status: result.created ? 201 : 200,
              headers,
            });
          },
          tx,
        ),
      { isolationLevel: "ReadCommitted" },
    );
  } catch {
    return privateError(503, "INTERNAL", "Report service unavailable.");
  }
}
