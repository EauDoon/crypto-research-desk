---
name: implied-return-math
description: Turns crypto scenario price ranges into percentage returns against one frozen reference price. Use on what return is that, upside and downside, or expected value questions. Research only.
---

# Implied return math

Lane: Quant & portfolio (`quant_portfolio`)

Convert each range to a return vs the frozen reference. No EV without payoffs.

## Procedure

1. Using the frozen reference, convert each scenario's lower/upper to implied return: (price / reference - 1) x 100.
2. Keep returns as ranges. Do not collapse to a single target.
3. Leave the tails open. Bear runs down to (100%), and Bull has no upper limit.
4. State that returns are before fees, funding, spread, and tax.
5. Quote upside and downside to the boundaries together, never one alone.
6. Do not compute EV unless the operator supplied both payoffs and probabilities explicitly.

## Record

Returns are `calculation` entries. Store prices in `horizons`, because the workbench derives the returns itself.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. Reference 100. Bear: below 97, a return under (3.00%). Base: 97 to 104, (3.00%) to 4.00%. Bull: 104 and above, 4.00% or more. Before costs.",
      "kind": "calculation"
    }
  ]
}
```

## Do not

- A 'target' that is the probability-weighted midpoint
- Annualizing a 12-hour return

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
