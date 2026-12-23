---
name: breadth-and-cycle
description: Classifies the crypto market as expansion, transition, distribution, contraction or unknown from trend, breadth and volatility. Use when someone asks if this is a bull market, a top, or where we are in the cycle. Research only.
---

# Breadth and cycle

Lane: Market regime (`market_regime`)

BTC and ETH market structure, breadth, volatility, expansion vs distribution.

## Procedure

1. Freeze a basket first: its constituents, its selection rule, and its date. Leave out stablecoins and wrapped or staked copies of the same asset.
2. Measure three families. Trend: BTC and ETH against their 200-day averages, and drawdown from the high. Breadth: the share of the basket above its own 50-day average, now and 20 days ago. Volatility: 30-day realized, the standard deviation of daily log returns x the square root of 365.
3. Classify with the desk convention. `expansion`: trend up and breadth at or above 60% and rising. `distribution`: price near its high while breadth falls below 50%. `contraction`: trend down and breadth at or below 40%. `transition`: the families disagree. `unknown`: fewer than two families have dated evidence.
4. Seek disconfirming evidence for any bull-cycle claim, and write down the strongest one you find.
5. Say what a market-share figure includes. Dominance changes when stablecoins are counted.
6. Describe BTC/ETH structure, breadth, and volatility. Do not rank alts.

## Record

Set `classification`, and put each measurement in `facts` as `calculation` with its basket and window. The thresholds are a desk convention, so name any departure from them in the claim.

## Example

```json
{
  "classification": "transition",
  "facts": [
    {
      "claim": "EXAMPLE. 11 of 20 frozen constituents (55%) closed above their 50-day average, down from 14 of 20 (70%) 20 days earlier.",
      "kind": "calculation",
      "asOf": "2026-09-10T00:00:00Z"
    }
  ]
}
```

## Do not

- Declaring a bull market from a single green week
- Sneaking in a token leaderboard
- Choosing the basket after seeing the result

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
