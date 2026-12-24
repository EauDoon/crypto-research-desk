---
name: sensitivity-table
description: Moves one input of a crypto forecast at a time and shows which conclusions change. Use when a result rests on an uncertain volatility, price, window or assumption. Research only.
---

# Sensitivity table

Lane: Quant & portfolio (`quant_portfolio`)

Move one frozen input and show what breaks.

## Procedure

1. Pick one frozen input (cutoff, flow, window, component). Start with the one you trust least.
2. Move it a declared amount and recompute the affected horizon or ranking. Use a move the input has actually made, such as its own recent range.
3. Show at least one move each way, with everything else held fixed. In a ticker forecast the rows that `horizon:math` prints at the realized volatility are this table. Name what flips and stop.
4. Report what flips and what does not. If you cannot perturb, label the math brittle.
5. Give the break point when one exists: the input value at which the conclusion changes.

## Record

The table goes in `facts` as one `calculation` for each input. A conclusion that flips inside a normal move goes in `method.limitations` and lowers `confidence`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. 24-hour Bear probability (price under 97 from 100) by annualized volatility: 45% gives 10.00%, 60% gives 17.00%, 75% gives 22.47%. Base stays the largest outcome in all three.",
      "kind": "calculation"
    }
  ]
}
```

## Do not

- A sensitivity paragraph with no declared delta
- Moving two inputs at once and crediting one

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
