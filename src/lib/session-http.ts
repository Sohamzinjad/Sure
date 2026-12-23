import type { z } from "zod";
import { appOrigin, privateError } from "./session";

export function checkOrigin(request: Request) {
  if (request.headers.get("origin") !== appOrigin())
    return privateError(403, "FORBIDDEN", "Same-origin requests required.");
}

// Enforce the byte limit even on streamed bodies without Content-Length.
export async function readJson<T>(request: Request, schema: z.ZodType<T>) {
  const invalid = () =>
    privateError(400, "INVALID_REQUEST", "Invalid request body.");
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return privateError(415, "INVALID_REQUEST", "Use application/json.");
  const reader = request.body?.getReader();
  if (!reader) return invalid();
  const buffer = new Uint8Array(4096);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > buffer.length - offset) {
        await reader.cancel();
        return privateError(413, "INVALID_REQUEST", "Body exceeds 4096 bytes.");
      }
      buffer.set(value, offset);
      offset += value.length;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      buffer.subarray(0, offset),
    );
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : invalid();
  } catch {
    return invalid();
  } finally {
    reader.releaseLock();
  }
}

export async function sessionHandler(run: () => Promise<Response>) {
  try {
    return await run();
  } catch {
    return privateError(503, "INTERNAL", "Session service unavailable.");
  }
}
