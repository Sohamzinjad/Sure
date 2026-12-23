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
