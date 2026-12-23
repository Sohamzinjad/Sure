// Offline dry run for LTV v1 (RBI slabs). Run: node --import tsx scripts/ltv.ts
import { calculateLtv } from "../src/lib/ltv";
import { money } from "../src/lib/display-money";

console.log("=== LTV v1 Dry Run (RBI Housing Loan Slabs) ===\n");

for (const [label, input] of [
  [
    "₹35L property, ₹30L loan (90% slab)",
    { propertyValuePaise: "350000000", loanAmountPaise: "300000000" },
  ],
  [
    "₹37.5L property, ₹30,00,000.01 loan (80% slab edge)",
    { propertyValuePaise: "375000000", loanAmountPaise: "300000001" },
  ],
  [
    "₹93.75L property, ₹75L loan (80% slab upper edge)",
    { propertyValuePaise: "937500000", loanAmountPaise: "750000000" },
  ],
  [
    "₹1Cr property, ₹75,00,000.01 loan (75% slab edge)",
    { propertyValuePaise: "1000000000", loanAmountPaise: "750000001" },
  ],
  [
    "₹80L property, ₹20L down payment",
    { propertyValuePaise: "800000000", downPaymentPaise: "200000000" },
  ],
  [
    "₹50L property, ₹55L loan (exceeds value)",
    { propertyValuePaise: "500000000", loanAmountPaise: "550000000" },
  ],
  [
    "₹0 property, ₹10L loan",
    { propertyValuePaise: "0", loanAmountPaise: "100000000" },
  ],
] as const) {
  const res = calculateLtv(input);
  console.log(
    `  ${label}: LTV=${res.ltvPct ?? "unavailable"}% slab=${res.slab ?? "n/a"} cap=${res.maxLtvPct ?? "n/a"}% band=${res.band ?? res.unavailableReason} minDP=${money(res.minDownPaymentPaise)} shortfall=${money(res.shortfallPaise)}`,
  );
}
