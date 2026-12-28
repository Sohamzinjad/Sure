# Why policy lives in config, not code

Policy thresholds change on a different schedule from calculation logic. Keeping values in versioned JSON makes the threshold, provenance, verification date and status visible in one reviewable record. Engines consume parsed values and return policy references so a screen can explain which policy snapshot informed its guidance.

Each config must have an ID, version, ISO verification date, at least one URL source, and typed values. Tests reject missing provenance. `needsVerification: true` means the values are not suitable for a factual demo claim until reviewed against the official source. A date records when the project says it checked the source; it does not make the value current automatically.

This keeps calculations pure and deterministic. The trade-off is that config edits still need review and tests: JSON is not a live policy feed, and different lenders or jurisdictions may apply different rules.
