---
name: forecast-gate
description: Audits a crypto price forecast for coverage, arithmetic, method and hidden trade advice. Use when a forecast with probabilities is about to be shown to anyone. Research only.
---

# Forecast gate

Lane: Independent risk (`risk_officer`)

Four horizons from one cutoff, 100% within each, no invented precision.

## Procedure

1. Require 12h, 24h, 3d, 7d from one exact cutoff, each totaling 100% with nonoverlapping ranges.
2. Fail invented percentages, hidden gaps, or mixed cutoffs.
3. Compare each horizon with the volatility baseline. `npm run horizon:math` in a clone of this repository gives it from the frozen price and volatility. Without a shell, compute P(price < K) = N((ln(K / reference) + sigma^2 / 2) / sigma), where sigma is the annualized volatility x the square root of (hours / 8,760). Ask for a written reason wherever a probability is more than 10 points away.
4. Check that the horizons fit together. Ranges should widen with time unless a dated event explains otherwise.
5. Check precision against the method. A judgmental forecast with 37.42% claims more than it knows.
6. Fail any implied trade, entry, stop, allocation, or position size.

## Record

The result is the `scenarios` assertion, plus `authority` when trade language appears. Quote the row that failed.

## Example

```json
{
  "verdict": "FAIL",
  "delivery": "repair",
  "assertions": [
    {
      "id": "scenarios",
      "result": "FAIL",
      "severity": "high",
      "evidence": "EXAMPLE. 24-hour Bear is 45% below 97. At 60% volatility the baseline is 17%, and no reason is given for the 28-point gap.",
      "repair": "State the event or tail assumption behind 45%, or return to the baseline."
    }
  ]
}
```

## Do not

- Passing a three-horizon forecast
- Allowing 'buy the dip at X' as research color
- Replacing the producer's numbers with your own

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
