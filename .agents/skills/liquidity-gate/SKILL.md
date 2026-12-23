---
name: liquidity-gate
description: Checks whether a crypto asset has real venues, spread and order-book depth before it takes research time. Use on small caps, new listings, thin tokens, or can this even be traded. Research only.
---

# Liquidity gate

Lane: Opportunity scout (`opportunity_scout`)

Depth, spread, venue, and whether the idea is even researchable at book scale.

## Procedure

1. For each candidate, note venue, quoted spread if known, and whether 2% depth is evidenced.
2. Compute the spread as (ask - bid) / mid x 10,000 basis points from one captured book.
3. State what the depth is measured from. Some providers count orders within 2% of the best price and others within 2% of the mid. Give both sides: depth to sell into is the bid side.
4. For an on-chain pool, quote the price impact of one stated trade size from the pool itself. Total pool value is not depth.
5. Capture the book at two times at least 12 hours apart. One snapshot can catch the best or the worst minute.
6. If those are unknown, recommended_state = monitor and set quarantine_reason = liquidity.
7. Do not infer tradability from market cap or Twitter volume.

## Record

Spread and depth are `facts` with venue, pair, side, and `asOf`. A missing reading sets `quarantineReason: "liquidity"`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. DEMO/USD on one fictional venue: bid 0.998, ask 1.002, spread 40 basis points. Bid depth within 2% of the best bid 310,000 USD, ask depth 275,000 USD.",
      "kind": "fact",
      "source": "https://api.example.com/v1/book?pair=DEMO-USD",
      "asOf": "2026-09-10T11:40:00Z"
    }
  ]
}
```

## Do not

- Assuming a mid-cap is liquid because it is listed somewhere
- Quoting reported volume as depth
- Turning depth into a suggested trade size

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
