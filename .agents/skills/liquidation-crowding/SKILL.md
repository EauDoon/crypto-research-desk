---
name: liquidation-crowding
description: Measures how one-sided crypto leverage is and what a forced unwind already cleared. Use when a question mentions liquidations, a squeeze, a cascade, crowded longs or shorts, or an open-interest flush. Research only.
---

# Liquidation and crowding

Lane: Market regime (`market_regime`)

Clustered liquidations and one-sided positioning as regime fragility.

## Procedure

1. Note clustered liquidations: side, notional if known, and time.
2. Treat liquidation totals as lower bounds. Some venue feeds publish only a sample of orders, so aggregator totals differ by method. Name the feed.
3. Compare with size: liquidated notional as a share of open interest before the event says more than the dollar headline.
4. Note one-sided open interest or extreme funding as crowding, with the print date. Call funding extreme only against its own history: give the percentile and the window.
5. Check whether the crowding is still there. Coin-denominated open interest that has fallen and funding near its baseline mean the event already cleared it.
6. Ask what would invalidate the crowding read (OI flushed, funding mean-reverted, spot absorbed).
7. Do not produce an entry, stop, or 'short the crowd' instruction.

## Record

The event is a `fact`, the share of open interest is a `calculation`, the fragility read is an `inference` with its invalidation in the same claim.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. 84 million USD of long liquidations in one hour against 2.1 billion USD of prior open interest = 4.0%. One feed, lower bound.",
      "kind": "calculation",
      "asOf": "2026-09-10T06:00:00Z"
    },
    {
      "claim": "EXAMPLE. Long crowding is mostly cleared: coin open interest fell 9% and funding returned to baseline. Invalid if open interest rebuilds within 24 hours.",
      "kind": "inference"
    }
  ]
}
```

## Do not

- A squeeze-setup dressed as research
- Liquidation figures without a time
- Quoting a liquidation heatmap as a forecast of where price must go

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
