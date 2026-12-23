# MVP acceptance criteria

A prospective borrower selects a synthetic profile, reads a dated breakdown, understands the highest priority issue and can try an affordable card repayment when eligible. Someone with no eligible card still gets a useful explanation.

| ID | P0 release check |
|---|---|
| FR01 | Offer Rahul, Priya and Sneha. Show DEMO, fictional bureau and report date. Sneha has no score or accounts. Display unavailable where data is missing. |
| FR02 | Show individual and weighted utilisation. ₹80k/₹100k plus ₹10k/₹50k gives 60% overall. Keep over-limit values visible. |
| FR03 | Display historical days past due (DPD), observed coverage, current overdue amounts, account ages, security mix and recent hard enquiries separately. Rahul has one on-time month, one unknown and one late, so 1/2 observed were on time. Current overdue is zero. |
| FR04 | Priya’s unfamiliar loan prompts verification against records and contact with the lender or bureau. Avoid fraud claims and payment prompts for disputed entries. |
| FR05 | Show ordered recommendations with evidence, plain-language reason, action and rule version. Priya’s recognised overdue account and unfamiliar account take priority over utilisation. |
| FR06 | On Rahul’s single card, ₹80,000 outstanding against ₹1,00,000 becomes ₹50,000 after a simulated ₹30,000 repayment. Show 80% → 50%, a simulation label and the unchanged original. Reject zero, negative, fractional paise, excessive amounts and ineligible accounts. |
| FR07 | Count onboarding_started, credit_analysis_started/completed/failed (three separate outcomes/events), recommendation_viewed and simulator_used. Test that analytics failure leaves the flow usable. |

## Rule version v1

- Use reportDate as the clock. Show reportedOn per account. Reject fixture dates after the report and duplicate monthly records. Preserve older reporting dates visibly.
- Include active, recognised, individual cards with positive limits and known balances. Show exclusions and null per unavailable card. Divide summed eligible balances by summed eligible limits. With none, return null. Compare exact ratios before rounding half up to two display decimals. Illustrative bands start at 0, 30, 50 and 75 percent.
- For recognised individual accounts use known DPD periods across all statuses. Count null separately. On-time means zero. With no observations show null. For active accounts count security types and compute oldest, newest and mean age from known opening dates in completed calendar months. Count hard enquiries in (report date minus six calendar months, report date], clamping to month end.
- Rank recognised current overdue first, explicit unrecognised entries second, utilisation at least 50% third, then historical late payments and enquiry review. Break ties by stable account ID. Unknown recognition requires context. Avoid new borrowing prompts and score or approval promises.
- Track aggregate successful simulations and completed analyses separately. Their ratio measures usage intensity, as repeat runs are possible. A monthly count of people completing a self-reported action needs later action tracking and an identity decision. No measured results yet.

## Release gates

Test repeatability, rounding boundaries, empty history, zero limits, over-limit cards, full repayment, invalid input, cross-session reads, concurrent retries and unchanged snapshots. Require keyboard navigation, labelled errors and text alternatives for colour. Target analysis p95 below 500 ms across 100 warm local requests on the three fixtures with local PostgreSQL, measuring uncached analysis creation separately from retries. [Local measurements and limitations](verification.md) are recorded separately.

P1 covers the 90-day plan, FOIR, LTV and equal-tenure loan savings. P2 covers optional explanations with AI. Exclude report uploads, manual identity collection, live bureau access, actual payments, disputes, lending decisions and score prediction.
