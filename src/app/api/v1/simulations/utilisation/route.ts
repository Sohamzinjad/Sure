import { ownedReport } from "@/lib/owned";
import { simulate, simulation } from "@/lib/contracts";
import { privateError } from "@/lib/session";
import { readJson } from "@/lib/session-http";
import { protectedRequest, json, missing } from "@/lib/private-api";
import { simulateRepayment } from "@/lib/utilisation";
export async function POST(request: Request) {
  return protectedRequest(request, async (sessionId) => {
    const input = await readJson(request, simulate);
    if (input instanceof Response) return input;
    const row = await ownedReport(input.reportId, sessionId);
    if (!row) return missing();
    try {
      return json(simulation.parse(simulateRepayment(row, input)));
    } catch (error) {
      if (error instanceof Error && error.message === "NOT_FOUND")
        return missing();
      if (error instanceof Error && error.message === "INVALID_REPAYMENT")
        return privateError(
          422,
          "INVALID_REPAYMENT",
          "Check card eligibility and the reported balance.",
        );
      throw error;
    }
  });
}
