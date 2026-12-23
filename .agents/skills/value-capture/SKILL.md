---
name: value-capture
description: Traces crypto protocol fees from the payer to the token holder and tests whether the holder really receives them. Use on protocol revenue, real yield, buybacks, a fee switch or a price-to-fees claim. Research only.
---

# Value capture

Lane: Fundamentals & on-chain (`fundamental_onchain`)

Fees, revenue where meaningful, treasury, and who captures it.

## Procedure

1. Split the flow into four numbers over one window: fees users paid, the part paid to suppliers such as liquidity providers or stakers, the part the protocol kept (revenue), and the part returned to token holders.
2. Subtract token incentives paid in the same window. Fees bought with emissions are a cost.
3. Identify the fee, burn, or claim that would put value in the token. Say whether it is live, voted but not live, or only proposed.
4. Name the observable facts that would support or break that path.
5. When you quote a multiple, state both sides: which supply is in the numerator, which of the four numbers is in the denominator, and the window that was annualized.
6. Treat issuer dashboards and social posts as evidence with limits, not conclusions.

## Record

The four numbers go in `facts` with one shared `asOf` window. `thesis` states the path in one sentence, and `invalidation` names the event that would break it.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. 30 days: fees 9.0m, paid to liquidity providers 7.2m, kept by the protocol 1.8m, returned to holders 0, incentives 2.4m USD.",
      "kind": "fact",
      "asOf": "2026-09-10T00:00:00Z"
    },
    {
      "claim": "EXAMPLE. Revenue less incentives = 1.8m - 2.4m = (0.6m) USD. Holders receive nothing until the fee switch is live.",
      "kind": "calculation"
    }
  ]
}
```

## Do not

- Taking a 'real yield' dashboard as audited revenue
- Calling staking rewards paid from new issuance a yield
- Mixing a fee multiple with a revenue multiple

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
