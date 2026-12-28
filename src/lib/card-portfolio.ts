import { z } from "zod";
import { ratioBps } from "./kernel";

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
export const portfolioCardInput = z.strictObject({
  id: z.string().min(1),
  limitPaise: money.nullable(),
  balancePaise: money.nullable(),
  status: z.enum(["OPEN", "CLOSED", "SETTLED"]),
  recognised: z.boolean().nullable().default(true),
  aprBps: z.int().nonnegative().max(100000).nullable().optional(),
});
export const portfolioBand = z.enum([
  "LOW",
  "MODERATE",
  "HIGH",
  "VERY_HIGH",
  "OVER_LIMIT",
]);
export const portfolioResult = z.strictObject({
  ruleVersion: z.literal("card-portfolio-v1"),
  eligible: z.array(
    z.strictObject({
      id: z.string(),
      limitPaise: money,
      balancePaise: money,
      utilisationBps: z.int().nonnegative(),
      band: portfolioBand,
    }),
  ),
  excluded: z.array(
    z.strictObject({
      id: z.string(),
      reason: z.enum([
        "CLOSED",
        "LIMIT_UNAVAILABLE",
        "BALANCE_UNAVAILABLE",
        "UNRECOGNISED",
        "UNKNOWN_RECOGNITION",
        "ZERO_LIMIT",
      ]),
    }),
  ),
  overallUtilisationBps: z.int().nonnegative().nullable(),
});
export type PortfolioCard = z.infer<typeof portfolioCardInput>;

export function bandFromRatio(balance: bigint, limit: bigint) {
  if (balance > limit) return "OVER_LIMIT" as const;
  const scaled = balance * 100n;
  if (scaled >= 75n * limit) return "VERY_HIGH" as const;
  if (scaled >= 50n * limit) return "HIGH" as const;
  if (scaled >= 30n * limit) return "MODERATE" as const;
  return "LOW" as const;
}

export function classifyCardPortfolio(
  input: unknown,
): z.infer<typeof portfolioResult> {
  const cards = z.array(portfolioCardInput).parse(input);
  if (new Set(cards.map((c) => c.id)).size !== cards.length) {
    throw Error("DUPLICATE_ID");
  }
  const eligible: z.infer<typeof portfolioResult>["eligible"] = [];
  const excluded: z.infer<typeof portfolioResult>["excluded"] = [];
  for (const c of [...cards].sort((a, b) => a.id.localeCompare(b.id))) {
    const reason =
      c.recognised === null
        ? "UNKNOWN_RECOGNITION"
        : !c.recognised
          ? "UNRECOGNISED"
          : c.status !== "OPEN"
            ? "CLOSED"
            : c.limitPaise === null
              ? "LIMIT_UNAVAILABLE"
              : BigInt(c.limitPaise) === 0n
                ? "ZERO_LIMIT"
                : c.balancePaise === null
                  ? "BALANCE_UNAVAILABLE"
                  : null;
    if (reason) {
      excluded.push({ id: c.id, reason });
      continue;
    }
    const limit = BigInt(c.limitPaise!);
    const balance = BigInt(c.balancePaise!);
    eligible.push({
      id: c.id,
      limitPaise: c.limitPaise!,
      balancePaise: c.balancePaise!,
      utilisationBps: ratioBps(balance, limit)!,
      band: bandFromRatio(balance, limit),
    });
  }
  const limit = eligible.reduce((n, c) => n + BigInt(c.limitPaise), 0n);
  const balance = eligible.reduce((n, c) => n + BigInt(c.balancePaise), 0n);
  return portfolioResult.parse({
    ruleVersion: "card-portfolio-v1",
    eligible,
    excluded,
    overallUtilisationBps: ratioBps(balance, limit),
  });
}
