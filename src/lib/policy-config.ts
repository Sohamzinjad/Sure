import education from "@/config/policies/education-loan.v1.json";
import gst from "@/config/policies/gst-threshold.v1.json";
import mudra from "@/config/policies/mudra.v1.json";
import msme from "@/config/policies/msme-credit.v1.json";
import { z } from "zod";

export const policyConfigSchema = z.strictObject({
  id: z.string().min(1),
  version: z.string().min(1),
  verifiedOn: z.iso.date(),
  needsVerification: z.boolean(),
  sources: z.array(z.url()).min(1),
  notes: z.array(z.string().min(1)).default([]),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});
export type PolicyConfig = z.infer<typeof policyConfigSchema>;

export const policyConfigs = [education, gst, mudra, msme].map((value) =>
  policyConfigSchema.parse(value),
);
export const policies = Object.fromEntries(policyConfigs.map((p) => [p.id, p])) as Record<string, PolicyConfig>;
export const policyRefs = policyConfigs.map(({ id, version, verifiedOn }) => ({ id, version, verifiedOn }));

export function validatePolicyConfigs(values: readonly unknown[]): PolicyConfig[] {
  return values.map((value) => policyConfigSchema.parse(value));
}
