import type { z } from "zod";
import type { report, analysis, profiles, simulation } from "@/lib/contracts";
export type Report = z.infer<typeof report>;
export type Analysis = z.infer<typeof analysis>;
export type Catalogue = z.infer<typeof profiles>;
export type Simulation = z.infer<typeof simulation>;
export type Story = {
  person: Catalogue["items"][number];
  report: Report;
  analysis: Analysis;
};
export const pct = (n: number | null) => (n === null ? "Unavailable" : n + "%");
export const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
export function money(paise: string | null) {
  if (paise === null) return "Unknown";
  const value = BigInt(paise),
    fraction = value % 100n;
  return (
    "₹" +
    (value / 100n).toLocaleString("en-IN") +
    (fraction ? "." + String(fraction).padStart(2, "0") : "")
  );
}
export class RequestError extends Error {
  constructor(public status: number) {
    super("Request failed");
  }
}
export function api(
  path: string,
  body: undefined,
  method: "DELETE",
): Promise<void>;
export function api<T>(path: string, body?: object): Promise<T>;
export async function api(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
): Promise<unknown> {
  const r = await fetch("/api/v1/" + path, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new RequestError(r.status);
  return r.status === 204 ? undefined : await r.json();
}
