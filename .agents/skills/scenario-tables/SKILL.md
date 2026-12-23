---
name: scenario-tables
description: Builds a table of mutually exclusive crypto market outcomes whose probabilities total 100%. Use when a regime or market outlook needs odds and no single ticker price is forecast. Research only.
---

# Regime scenarios

Lane: Market regime (`market_regime`)

Mutually exclusive outcomes totaling 100%.

## Procedure

1. Define each outcome by an observable test at one stated end time, so that exactly one row can be true.
2. Build mutually exclusive regime or price-path outcomes. Add a residual row when the named rows do not cover everything.
3. Start from a base rate: how often did this outcome follow in comparable past windows? State the count. Then move it for current evidence and say by how much and why.
4. Probabilities total 100% or the table is explicitly incomplete. Use whole numbers unless the method supports more.
5. Each row needs a driver, an observable trigger, and an invalidation.

## Record

One entry in `scenarios` for each row: `label`, `probability`, `driver`. The schema has no separate trigger field, so write trigger and invalidation inside `driver`. The base-rate count and window go in `facts` as a `calculation`.

## Example

```json
{
  "scenarios": [
    {
      "label": "Regime reads expansion on 10-10-2026",
      "probability": 30,
      "driver": "EXAMPLE. Breadth recovers. Trigger: 60% of the basket above its 50-day average. Invalidation: breadth under 50%."
    },
    {
      "label": "Regime reads transition on 10-10-2026",
      "probability": 50,
      "driver": "EXAMPLE. Signals keep disagreeing. Trigger: breadth stays between 40% and 60%. Invalidation: either side breaks."
    },
    {
      "label": "Any other reading on 10-10-2026",
      "probability": 20,
      "driver": "EXAMPLE. Residual row. Trigger: breadth at or under 40%. Invalidation: breadth over 50%."
    }
  ]
}
```

## Do not

- Rows that overlap
- A table that sums to 80% presented as complete
- A row with no test that could prove it wrong

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
