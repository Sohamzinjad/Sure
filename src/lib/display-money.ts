export function money(paise: string | null) {
  if (paise === null) return "Unknown";
  const value = BigInt(paise);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const fraction = abs % 100n;
  return (
    (negative ? "-₹" : "₹") +
    (abs / 100n).toLocaleString("en-IN") +
    (fraction ? "." + String(fraction).padStart(2, "0") : "")
  );
}
