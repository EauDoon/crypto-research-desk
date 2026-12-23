---
name: scenario-math
description: Computes Bear, Base and Bull price ranges and probabilities for a ticker at 12 hours, 24 hours, 3 days and 7 days. Use for any crypto price forecast, price odds or expected range. Research only.
---

# Scenario math

Lane: Quant & portfolio (`quant_portfolio`)

Four horizons, nonoverlapping ranges, 100% within each horizon.

## Procedure

1. Verify the exact reference price and cutoff against the regime packet.
2. Choose one volatility input and freeze it: option-implied for assets with listed options, else 30-day to 90-day realized. State which, and the number of observations.
3. Compute one sigma for each horizon: annualized volatility x the square root of (hours / 8,760).
4. Set the two boundaries at levels that mean something, for example a prior high or the edge of a one-sigma move. State the reason.
5. Compute the baseline: P(price < K) = N((ln(K / reference) + sigma^2 / 2) / sigma). Bear uses the lower boundary, Bull is 1 minus the value at the upper boundary, and Base is the rest. In a clone of this repository, `npm run horizon:math -- --price <P> --vol <V> --cutoff <T> --table` does this offline. Without a shell, compute it from the formula and show the working.
6. Adjust the baseline only for a named reason, and show the size: fatter tails, a scheduled event inside the window, or a volatility that is about to change. Keep the baseline beside the final figure.
7. For each of 12h, 24h, 3d, 7d: nonoverlapping ranges, 100% inside the horizon, implied return range, method, limits.
8. Never add probabilities across horizons.
9. If a horizon is unsupported, return an incomplete data-gap table. Never return invented percentages.

## Record

`referencePrice` is the price every horizon was computed from. The assembled packet takes its reference price from here. Each complete horizon needs `bearUpper`, `bullLower`, `probabilities` (Bear, Base, Bull, two decimals at most), and three each of `drivers`, `triggers`, `invalidations`, plus `confidence`. `method.basis` is `model-derived` only with a `sampleSize`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. Reference 100, volatility 60%. 24-hour sigma = 60% x sqrt(24 / 8,760) = 3.14%. With boundaries 97 and 104 the baseline is 17.00 / 72.70 / 10.30. Moved to 19 / 69 / 12 for fatter tails.",
      "kind": "calculation"
    }
  ],
  "referencePrice": 100,
  "horizons": [
    {
      "id": "12h",
      "incomplete": true,
      "gapReason": "EXAMPLE. Shown for 24h only."
    },
    {
      "id": "24h",
      "incomplete": false,
      "gapReason": "",
      "bearUpper": 97,
      "bullLower": 104,
      "probabilities": [
        19,
        69,
        12
      ],
      "drivers": [
        "Upgrade slips.",
        "No new information.",
        "Upgrade ships and use rises."
      ],
      "triggers": [
        "A delay notice on the release page.",
        "Price holds inside the range.",
        "The release is tagged and activated."
      ],
      "invalidations": [
        "The release is tagged on time.",
        "A move beyond either boundary.",
        "Activation fails."
      ],
      "confidence": "low"
    },
    {
      "id": "3d",
      "incomplete": true,
      "gapReason": "EXAMPLE. Shown for 24h only."
    },
    {
      "id": "7d",
      "incomplete": true,
      "gapReason": "EXAMPLE. Shown for 24h only."
    }
  ]
}
```

## Do not

- Point targets dressed as ranges
- A 7d table that borrows 12h probabilities
- An adjustment with no stated reason
- Reporting two decimals as if the method were that precise

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
