---
name: four-horizon-anchor
description: Fixes the one reference price, cutoff and set of end times that a crypto price forecast hangs on. Use when someone asks where a named ticker goes, over any horizon from hours to a week. Research only.
---

# Four-horizon anchor

Lane: Market regime (`market_regime`)

Named-ticker work uses one reference-price cutoff.

## Procedure

1. Lock one exact reference price, capture time, timezone, and venue or composite.
2. Take the price from a venue with evidenced depth in the quoted pair. Record the pair exactly: USD, USDT, and USDC quotes differ.
3. Cover 12 hours, 24 hours, 3 days, and 7 days. State each horizon-end timestamp: cutoff plus 12, 24, 72, and 168 hours.
4. List scheduled events inside each window with their dated sources, because an event can make one horizon wider than the square-root-of-time rule suggests.
5. Inside a horizon: nonoverlapping ranges, collectively exhaustive, probabilities 100%.
6. Never add probabilities across horizons. If a horizon cannot be supported, mark it incomplete.

## Record

The price is one entry in `facts` with `asOf` at the cutoff or just before it. Quant fills `horizons`. The workbench requires each end time to equal the cutoff plus the exact hours.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. DEMO/USD reference 100.00, mid of the best bid and ask on one fictional venue.",
      "kind": "fact",
      "source": "https://www.example.com/ticker",
      "asOf": "2026-09-10T11:58:12Z"
    },
    {
      "claim": "EXAMPLE. Horizon ends: 11-09-2026 00:00, 11-09-2026 12:00, 13-09-2026 12:00, 17-09-2026 12:00 UTC.",
      "kind": "calculation"
    }
  ]
}
```

## Do not

- Different cutoffs per horizon
- Adding 12h and 7d probabilities
- Answering only the horizon the user named

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
