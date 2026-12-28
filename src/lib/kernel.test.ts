import { describe, expect, it } from "vitest";
import { ceilDiv, formatPaise, ratioBps, roundHalfUp } from "./kernel";

describe("shared integer kernel", () => {
  it("rounds ratios and money at exact integer boundaries", () => {
    expect(roundHalfUp(5n, 2n)).toBe(3n);
    expect(ratioBps(1n, 3n)).toBe(3333);
    expect(ratioBps(0n, 0n)).toBeNull();
    expect(ceilDiv(100n, 33n)).toBe(4n);
    expect(formatPaise(123456789n)).toBe("₹12,34,567.89");
  });
});
