# Why a guide engine instead of an eligibility predictor

## Decision

`business-path-v1` and `student-guide-v1` output deterministic threshold checks, ordered formalisation steps, labelled cash-flow stats and Mudra/scheme ceilings with provenance references—never a loan eligibility score or approval probability.

## Rationale

Real underwriting depends on consented bank statements, lender-specific risk policies, local state rules and document checks that a synthetic prototype does not possess. A guide engine gives actionable, verifiable next steps using versioned policy configs while staying truthful about what cannot be predicted.
