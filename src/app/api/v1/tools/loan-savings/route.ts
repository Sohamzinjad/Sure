import { calculateLoanSavings, loanSavingsInput } from "@/lib/loan-savings";
import { json } from "@/lib/private-api";
import { checkOrigin, readJson } from "@/lib/session-http";
import { privateError } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const blocked = checkOrigin(request);
    if (blocked) return blocked;
    const input = await readJson(request, loanSavingsInput);
    if (input instanceof Response) return input;
    return json(calculateLoanSavings(input));
  } catch {
    return privateError(500, "INTERNAL", "Calculation failed.");
  }
}
