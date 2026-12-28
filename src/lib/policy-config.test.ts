import { describe, expect, it } from "vitest";
import { policyConfigs, validatePolicyConfigs } from "./policy-config";

describe("versioned policy config provenance", () => {
  it("loads all four configs with source and verification date", () => {
    expect(policyConfigs).toHaveLength(4);
    expect(policyConfigs.every((p) => p.sources.length > 0 && p.verifiedOn)).toBe(true);
  });
  it("rejects missing source and date", () => {
    const base = { id: "x", version: "1", verifiedOn: "2026-12-28", needsVerification: true, sources: ["https://example.com"], values: {} };
    expect(() => validatePolicyConfigs([{ ...base, sources: [] }])).toThrow();
    expect(() => validatePolicyConfigs([{ ...base, verifiedOn: undefined }])).toThrow();
  });
});
