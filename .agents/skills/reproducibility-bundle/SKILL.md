---
name: reproducibility-bundle
description: Packs the inputs, formula and settings behind a crypto calculation so that a second person gets the same number. Use when a computed figure such as volatility, a basket return or a ratio supports the conclusion. Research only.
---

# Reproducibility bundle

Lane: Quant & portfolio (`quant_portfolio`)

Freeze component inputs, constituents, query parameters, times, and hashes.

## Procedure

1. For every governing aggregate: component inputs, constituents, fixed query parameters, observation times, hash.
2. Show formula, units, assumptions, sample size, and limits.
3. State the choices that change the answer: close time and timezone, missing-day handling, log or simple returns, sample or population deviation, and the annualization factor. Crypto trades every day, so use 365.
4. Recompute once from the frozen file, by a second route when you can, and report the difference.
5. Exclude unreproduced aggregates from the governing conclusion.

## Record

Fill all nine `method` fields. The schema rejects a partial record, so write 'None' where nothing applies. Each result is a `calculation` with the formula in the claim.

## Example

```json
{
  "method": {
    "basis": "empirical",
    "description": "EXAMPLE. 30-day realized volatility of DEMO/USD.",
    "sourceWindow": "11-08-2026 to 09-09-2026, UTC daily closes, one fictional venue.",
    "observationFrequency": "Daily",
    "sampleSize": 30,
    "transformations": "Sample standard deviation of 30 daily log returns x sqrt(365).",
    "regimeAdjustment": "None.",
    "eventAssumptions": "None.",
    "limitations": "One venue. 30 observations give a wide error on the estimate."
  }
}
```

## Do not

- A volatility number with no window or frequency
- Annualizing crypto daily returns with 252
- Sharing a screenshot of a spreadsheet as the bundle

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
