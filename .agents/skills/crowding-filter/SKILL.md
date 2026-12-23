---
name: crowding-filter
description: Tests whether a crypto idea is already priced in and widely held. Use on is this priced in, everyone is talking about it, or a hot narrative with a real catalyst behind it. Research only.
---

# Crowding filter

Lane: Opportunity scout (`opportunity_scout`)

Crowded narrative vs a still-testable dislocation.

## Procedure

1. Ask whether the catalyst is already fully in the quote: funding extreme, one-sided OI, ubiquitous narrative.
2. Measure the move since the news first became public, against the asset's own volatility and against BTC over the same window.
3. Compare positioning with its own history: the funding percentile and the coin open-interest change over 90 days. State the window.
4. Look for the seller. If the story is widely known and price has stopped rising, name who may be supplying.
5. If crowded, keep the candidate only with a sharper disconfirming fact and usually recommended_state = monitor.
6. Do not fade a crowd as a trade. Report crowding as evidence.

## Record

Each measurement is a `calculation`. The crowding read is an `inference`, and a crowded candidate gets `quarantineReason: "crowding"`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. DEMO rose 38% in 9 days since the forum post against 3% for BTC. Funding is at its 97th percentile over 90 days.",
      "kind": "calculation",
      "asOf": "2026-09-10T08:00:00Z"
    }
  ],
  "candidates": [
    {
      "asset": "DEMO",
      "recommendedState": "monitor",
      "thesis": "EXAMPLE. The fee switch may already be in the price. Keep only if revenue exceeds the figure in the proposal.",
      "catalyst": "Vote closes 14-09-2026.",
      "quarantineReason": "crowding"
    }
  ]
}
```

## Do not

- 'Fade the narrative' as an executable idea
- Calling an idea early because you just found it

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
