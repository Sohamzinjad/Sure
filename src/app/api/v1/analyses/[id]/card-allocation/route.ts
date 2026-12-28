import { z } from "zod";
import { allocateRepayment } from "@/lib/allocate-repayment";
import { database } from "@/lib/db";
import { json, missing, resource } from "@/lib/private-api";
import { privateError } from "@/lib/session";
import { readJson } from "@/lib/session-http";

const requestSchema = z.strictObject({
  budgetPaise: z.string().regex(/^(0|[1-9]\d{0,17})$/),
  ceilingBps: z.int().min(1).max(10000).optional(),
  targetBps: z.int().min(1).max(9999).optional(),
});

// Illustrative synthetic APRs for the five-card demo profile only.
const PRIYA_CARDS_APR_BPS: Readonly<Record<string, number>> = {
  "Card A": 4200,
  "Card B": 3600,
  "Card C": 4000,
};

export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return resource(request, context, async (id, sessionId) => {
    const body = await readJson(request, requestSchema);
    if (body instanceof Response) return body;
    const found = await database().analysis.findFirst({
      where: {
        id,
        report: {
          sessionId,
          source: "DEMO",
          session: { expiresAt: { gt: new Date() } },
        },
      },
      select: {
        report: {
          select: {
            profileId: true,
            accounts: {
              select: {
                id: true,
                lender: true,
                type: true,
                status: true,
                recognised: true,
                limitPaise: true,
                balancePaise: true,
              },
            },
          },
        },
      },
    });
    if (!found) return missing();
    try {
      const isPortfolioDemo = found.report.profileId === "priya-cards-v1";
      const cards = found.report.accounts
        .filter((a) => a.type === "CARD")
        .map((a) => ({
          id: a.id,
          limitPaise: a.limitPaise?.toString() ?? null,
          balancePaise: a.balancePaise?.toString() ?? null,
          status:
            a.status === "ACTIVE"
              ? ("OPEN" as const)
              : a.status === "CLOSED"
                ? ("CLOSED" as const)
                : ("SETTLED" as const),
          recognised: a.recognised,
          aprBps: isPortfolioDemo ? (PRIYA_CARDS_APR_BPS[a.lender] ?? null) : null,
        }));
      return json(
        allocateRepayment({
          cards,
          budgetPaise: body.budgetPaise,
          ceilingBps: body.ceilingBps,
          targetBps: body.targetBps,
        }),
      );
    } catch {
      return privateError(
        422,
        "INVALID_REQUEST",
        "Portfolio cannot be calculated from this report.",
      );
    }
  });
}
