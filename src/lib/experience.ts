export function parseRupees(raw: string) {
  const match = /^(\d{1,16})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  const paise = BigInt(match[1] + (match[2] ?? "").padEnd(2, "0"));
  return paise > 0n ? String(paise) : null;
}
export const events = [
  "onboarding_started",
  "credit_analysis_started",
  "credit_analysis_completed",
  "credit_analysis_failed",
  "recommendation_viewed",
  "simulator_used",
  "cta_seen",
  "cta_completed",
  "foir_calculated",
  "ltv_calculated",
  "savings_simulated",
  "plan_viewed",
  "plan_task_completed",
  "readiness_viewed",
  "negotiation_pack_generated",
  "allocation_compared",
  "student_guide_viewed",
  "moratorium_option_compared",
  "business_path_viewed",
  "gst_check_viewed",
] as const;
type EventName = (typeof events)[number];
export type Variant = "A" | "B";
type Store = Pick<Storage, "getItem" | "setItem">;
const key = "score-coach:v1:";
export function chooseVariant(
  store: Store,
  enabled: boolean,
  random: number,
): Variant {
  if (!enabled) return "A";
  try {
    const existing = store.getItem(key + "variant");
    if (existing === "A" || existing === "B") return existing;
    const variant = random < 0.5 ? "A" : "B";
    store.setItem(key + "variant", variant);
    return variant;
  } catch {
    return "A";
  }
}
function read(store: Store, name: EventName, variant: Variant) {
  try {
    const value = Number(store.getItem(key + variant + ":" + name));
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}
export function countEvent(store: Store, name: EventName, variant: Variant) {
  if (!events.includes(name) || !(variant === "A" || variant === "B")) return;
  try {
    store.setItem(
      key + variant + ":" + name,
      String(read(store, name, variant) + 1),
    );
  } catch {
    /* Storage is optional. */
  }
}
export function readCounts(store: Store, variant: Variant) {
  return Object.fromEntries(
    events.map((name) => [name, read(store, name, variant)]),
  ) as Record<EventName, number>;
}
