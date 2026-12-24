---
name: macro-liquidity
description: Reads rates, the dollar, central bank liquidity and cross-asset risk as evidence for a crypto market regime. Use when a crypto regime, cycle or risk-on question depends on macro conditions. Research only.
---

# Macro liquidity

Lane: Market regime (`market_regime`)

Rates, the dollar, cross-asset risk, spot and fund flows, stablecoin liquidity.

## Procedure

1. Collect one dated print for each: the 10-year nominal and real yields, the broad dollar index, the policy rate, one equity risk gauge, spot and fund flows, and stablecoin supply. Use the primary pages listed in [docs/SOURCES.md](../../../docs/SOURCES.md). For a ticker forecast of seven days or less, stop at one print each: they decide a tilt of a few points, never the width of a range.
2. Record two dates for each series: the observation date and the release date. The broad dollar index is a daily series released weekly, so its newest point can be a week old.
3. Report the change as well as the level: 5 and 20 observations for daily series, 4 and 13 weeks for weekly series.
4. Check units before adding balance-sheet series. FRED mixes millions and billions.
5. Say which way each print leans for crypto liquidity, and name any print that disagrees with the majority.
6. Timestamp every price-sensitive print. If stale, conflicting, or methodologically unclear, mark unknown.
7. Before using an aggregate, freeze comparison values, basket constituents, query parameters, observation times, and a payload or artifact hash.

## Record

One entry in `facts` for each print with `kind: "fact"` and `asOf` set to the observation time. The lean is a separate entry with `kind: "inference"`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. 10-year real yield 1.90%, down 0.15 points over 20 observations.",
      "kind": "fact",
      "source": "https://www.example.org/real-yield",
      "asOf": "2026-09-09T20:15:00Z"
    },
    {
      "claim": "EXAMPLE. Falling real yields lean supportive. The broad dollar rose over the same window and disagrees.",
      "kind": "inference"
    }
  ]
}
```

## Do not

- Treating a dashboard screenshot as a cutoff receipt
- Mixing prints from different days without saying so
- Explaining one day's crypto move with one macro print

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
