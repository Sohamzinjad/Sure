import { expect, test } from "vitest";
import {
  countEvent,
  readCounts,
  chooseVariant,
  parseRupees,
} from "./experience";
function store() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    data,
  };
}
test.each([
  ["30000", "3000000"],
  ["0.01", "1"],
  ["100.2", "10020"],
  ["001.20", "120"],
])("parse exact INR %s", (amount, value) =>
  expect(parseRupees(amount)).toBe(value),
);
test.each(["", "0", "0.00", "1e3", "1.234", "-1", "x", "10000000000000000"])(
  "reject %s",
  (amount) => expect(parseRupees(amount)).toBeNull(),
);
test("assignment stable and kill switch wins", () => {
  const s = store();
  expect(chooseVariant(s, true, 0.9)).toBe("B");
  expect(chooseVariant(s, true, 0.1)).toBe("B");
  expect(chooseVariant(s, false, 0.9)).toBe("A");
});
test("only fixed event names and variant counters reach storage", () => {
  const s = store();
  countEvent(s, "simulator_used", "A");
  countEvent(s, "simulator_used", "B");
  countEvent(s, "score=690" as never, "A");
  countEvent(s, "simulator_used", "private" as never);
  expect(readCounts(s, "A").simulator_used).toBe(1);
  expect(JSON.stringify([...s.data])).not.toMatch(/690|private/);
});
test("unavailable storage never breaks the product", () => {
  const s = {
    getItem() {
      throw Error();
    },
    setItem() {
      throw Error();
    },
  };
  expect(() => countEvent(s, "credit_analysis_completed", "A")).not.toThrow();
  expect(chooseVariant(s, true, 0.8)).toBe("A");
  expect(readCounts(s, "B").simulator_used).toBe(0);
});
test("tracks loan tool and action plan events", () => {
  const s = store();
  for (const name of [
    "foir_calculated",
    "ltv_calculated",
    "savings_simulated",
    "plan_viewed",
    "plan_task_completed",
    "readiness_viewed",
    "negotiation_pack_generated",
  ] as const) {
    countEvent(s, name, "A");
  }
  const counts = readCounts(s, "A");
  expect(counts.foir_calculated).toBe(1);
  expect(counts.ltv_calculated).toBe(1);
  expect(counts.savings_simulated).toBe(1);
  expect(counts.plan_viewed).toBe(1);
  expect(counts.plan_task_completed).toBe(1);
  expect(counts.readiness_viewed).toBe(1);
  expect(counts.negotiation_pack_generated).toBe(1);
});
