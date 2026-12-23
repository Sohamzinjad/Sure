import { calculateLtv, ltvInput } from "@/lib/ltv";
import { json } from "@/lib/private-api";
import { checkOrigin, readJson } from "@/lib/session-http";
import { privateError } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const blocked = checkOrigin(request);
    if (blocked) return blocked;
    const input = await readJson(request, ltvInput);
    if (input instanceof Response) return input;
    return json(calculateLtv(input));
  } catch {
    return privateError(500, "INTERNAL", "Calculation failed.");
  }
}
