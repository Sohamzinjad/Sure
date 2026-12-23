import { z } from "zod";
export const topics = [
  "priority",
  "utilisation",
  "payments",
  "simulation",
  "verification",
  "age",
  "enquiries",
  "overdue",
] as const;
export type Topic = (typeof topics)[number];
export const coachInput = z.strictObject({
  message: z.string().trim().min(1).max(400),
  previous: z.enum(topics).optional(),
});
const details = ["why", "next", "brief"] as const;
const plan = z.strictObject({ topic: z.enum(topics), detail: z.enum(details) });
export type Plan = z.infer<typeof plan>;
const result = z.object({
  status: z.literal("completed"),
  output: z
    .array(z.object({ type: z.string() }).passthrough())
    .transform((items) => items.filter((x) => x.type !== "reasoning"))
    .pipe(
      z.tuple([
        z.object({
          type: z.literal("function_call"),
          name: z.literal("explain_report"),
          arguments: z.string().max(256),
        }),
      ]),
    ),
  usage: z
    .object({
      input_tokens: z.int().nonnegative(),
      output_tokens: z.int().nonnegative(),
    })
    .optional(),
});

export function makeAllowance(perOwner: number, total: number) {
  const used = new Map<string, number>();
  let reset = 0,
    calls = 0;
  return (owner: string, now: number) => {
    if (now >= reset) {
      used.clear();
      calls = 0;
      reset = now + 60000;
    }
    const count = used.get(owner) ?? 0;
    if (calls >= total || count >= perOwner) return false;
    used.set(owner, count + 1);
    calls++;
    return true;
  };
}
const allow = makeAllowance(6, 30);
type Context = {
  choices: Topic[];
  intent: Plan["detail"];
  previous?: Topic;
  signals: string[];
  keywords: string[];
};
type ProviderOutcome =
  | "success"
  | "http_429"
  | "http_error"
  | "timeout"
  | "invalid_output"
  | "network_error"
  | "rate_limited";
function logProvider(
  outcome: ProviderOutcome,
  ms: number,
  usage?: { input_tokens: number; output_tokens: number },
) {
  if (process.env.COACH_METRICS === "on")
    console.info("coach_provider", { outcome, ms, ...usage });
}
export async function selectPlan(
  context: Context,
  owner: string,
): Promise<Plan | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || process.env.COACH_AI === "off") return null;
  if (!allow(owner, Date.now())) {
    logProvider("rate_limited", 0);
    return null;
  }
  const start = Date.now();
  let outcome: ProviderOutcome = "network_error",
    usage: { input_tokens: number; output_tokens: number } | undefined;
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5500),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_COACH_MODEL?.trim() || "gpt-6-luna",
        reasoning: { effort: "none" },
        store: false,
        max_output_tokens: 100,
        parallel_tool_calls: false,
        instructions:
          "Choose the best allowed explanation for this synthetic credit coaching question. Use ordered keywords, previous topic, report signals and intent. Prefer verification for unfamiliar accounts. For causal questions use why, for actions use next and for simple lookups use brief. Never calculate or suggest amounts. The server supplies facts and executes scenarios.",
        input: JSON.stringify(context),
        tool_choice: { type: "function", name: "explain_report" },
        tools: [
          {
            type: "function",
            name: "explain_report",
            strict: true,
            description:
              "Explain a validated factor or run the requested local repayment scenario.",
            parameters: {
              type: "object",
              additionalProperties: false,
              required: ["topic", "detail"],
              properties: {
                topic: { type: "string", enum: context.choices },
                detail: { type: "string", enum: details },
              },
            },
          },
        ],
      }),
    });
    if (!response.ok) {
      outcome = response.status === 429 ? "http_429" : "http_error";
      return null;
    }
    outcome = "invalid_output";
    const parsed = result.parse(await response.json());
    usage = parsed.usage;
    const p = plan.parse(JSON.parse(parsed.output[0].arguments));
    if (!context.choices.includes(p.topic)) return null;
    outcome = "success";
    return p;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")
    )
      outcome = "timeout";
    return null;
  } finally {
    logProvider(outcome, Date.now() - start, usage);
  }
}
