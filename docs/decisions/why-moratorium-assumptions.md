# Why moratorium scenarios are assumptions, not predictions

## Decision

`moratorium-v1` computes student education-loan moratorium interest under three explicit, labelled scenarios (`SERVICED_DURING_MORATORIUM`, `ACCRUED_AND_CAPITALISED`, and conditional `SUBSIDISED_IF_ELIGIBLE`) using equal annual tranches and monthly half-up rounding in integer paise.

## Rationale

Actual disbursal timing, compounding conventions, interest-rate resets and subsidy sanctions are controlled by the lender and official scheme portals. Presenting one single repayment figure would imply false precision. Labelling every assumption and keeping `SUBSIDISED_IF_ELIGIBLE` strictly gated behind an income flag ("if approved") keeps the guide honest and auditable.
