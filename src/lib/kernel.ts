/** Shared exact integer helpers for financial engines. */
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) throw Error("INVALID_RATIO");
  return (numerator + denominator / 2n) / denominator;
}

export function ratioBps(numerator: bigint, denominator: bigint): number | null {
  if (numerator < 0n || denominator < 0n) throw Error("INVALID_RATIO");
  if (denominator === 0n) return null;
  return Number(roundHalfUp(numerator * 10000n, denominator));
}

export function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) throw Error("INVALID_RATIO");
  return (numerator + denominator - 1n) / denominator;
}

export function formatPaise(paise: bigint): string {
  const negative = paise < 0n;
  const absolute = negative ? -paise : paise;
  const rupees = (absolute / 100n).toLocaleString("en-IN");
  const fraction = absolute % 100n;
  return `${negative ? "-" : ""}₹${rupees}${fraction ? `.${fraction.toString().padStart(2, "0")}` : ""}`;
}

/** Integer paise EMI with the same compounding and rounding as loan-savings v1. */
export function calculateEmiPaise(principalPaise: bigint, annualRatePct: number, months: number): bigint {
  if (principalPaise <= 0n || !Number.isFinite(annualRatePct) || annualRatePct < 0 || !Number.isInteger(months) || months <= 0) throw Error("INVALID_LOAN");
  if (annualRatePct === 0) return (principalPaise + BigInt(months) / 2n) / BigInt(months);
  const p = Number(principalPaise);
  const monthly = annualRatePct / 1200;
  const factor = Math.pow(1 + monthly, months);
  return BigInt(Math.round((p * monthly * factor) / (factor - 1)));
}
