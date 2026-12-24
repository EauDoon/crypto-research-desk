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
5. Compute the baseline: P(price < K) = N((ln(K / reference) + sigma^2 / 2) / sigma). Bear uses the lower boundary, Bull is 1 minus the value at the upper boundary, and Base is the rest. In a clone of this repository, `npm run horizon:math -- --price <P> --vol <V> --cutoff <T> --table` does this offline. When the Chief hands you that output, read the baseline off its ladder, check one cell by hand, and spend the effort on the boundaries. It also prints realized volatility, past moves outside the bounds, and the odds at another volatility, so do no other arithmetic by hand: the Chief runs it again on your final boundaries. Without the output or a shell, compute the baseline from the formula and show the working.
6. The default is no adjustment. Option prices already hold the known events and the skew, and overlapping past windows from one regime are not evidence for a narrower range. Adjust the baseline only for a named reason that the volatility input cannot hold, and show the size. Keep the baseline beside the final figure. At 7 days, start from the row with the option skew when `horizon:math` prints one: it is what the options say about each side.
7. Write the triggers and invalidations, and put each through the sign test: a named source, its value now, a level, and a check time after the cutoff and before the horizon ends. Drop a sign that waits for a result that is already out, that is true already, that sits so close to the reference that noise trips it, that nobody can look up afterwards (a live option quote or an order book), or that needs a judgment such as 'hawkish'. A sign tilts the odds. The price at the end time decides the outcome, so a sign placed on a boundary only repeats it: use a level part of the way there. In a ticker forecast one row for each horizon holds them all: a Bear sign, a Bull sign and one check time near the middle of the horizon. The Bear sign is also what invalidates Bull, and the reverse. A sign half way to the boundary, read half way through the horizon, has about a one in four chance to appear. With the price exactly on it, its own case is about one in four; over all the times it appears, a little under one in two, and the opposite case under 1%. Base fails only when the price ends outside it, so never write that a sign invalidates Base, or that no sign proves it. Add one row at 7 days that does not rest on price, such as funding, ETF flow or the real yield, and call it supporting evidence: the model puts no number on it.
8. For each of 12h, 24h, 3d, 7d: nonoverlapping ranges, 100% inside the horizon, implied return range, method, limits.
9. Never add probabilities across horizons.
10. If a horizon is unsupported, return an incomplete data-gap table. Never return invented percentages.
11. In a ticker forecast, work from the inputs alone and open no pages. A sign needs a value that is in the packet. Reply in Markdown, about 600 words: one table with a row for each horizon (end time, boundaries, baseline, final odds, reason for the change), one table of drivers and signs, then method, limits, confidence and unknowns in a few lines. Do not repeat the evidence. Send the JSON record only when the Chief asks for one to import.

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
