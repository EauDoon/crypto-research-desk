---
name: competitive-set
description: Compares a crypto protocol with two to four real peers on the same metric, window and definition. Use on is X better than Y, relative value, or why one protocol should win. Research only.
---

# Competitive set

Lane: Fundamentals & on-chain (`fundamental_onchain`)

Two to four comparable protocols; relative value capture, not a beauty contest.

## Procedure

1. Name two to four comparables that a specialist would actually use. Give the shared job in one line: the same user, the same purchase.
2. Freeze the definitions before collecting: one metric set, one window, one source for each metric across all names.
3. For each: economic claim, value-capture path, and one dated activity print.
4. Compare ratios as well as totals: holder revenue / fees, incentives / fees, volume / liquidity. Size alone hides quality.
5. State what would make this asset strictly better or worse than the set.
6. Name the metric on which this asset is weakest. If none looks weak, the set was chosen badly.
7. Do not produce a ranked 'buy these' list.

## Record

One `calculation` entry for each metric with every name inside the same claim, so a reader sees one definition. The verdict goes in `thesis` and the weakest metric in `disconfirmingEvidence`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. Incentives / fees, 30 days to 10-09-2026: DEMO 0.27, PEER-A 0.05, PEER-B 0.61. One source, one definition.",
      "kind": "calculation",
      "source": "https://www.example.org/fees",
      "asOf": "2026-09-10T00:00:00Z"
    }
  ],
  "disconfirmingEvidence": "EXAMPLE. PEER-A earns more fees with about one fifth of the incentive cost."
}
```

## Do not

- A five-name roundup with no dated print
- Declaring a winner from branding
- Comparing one protocol's fees with another's revenue

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
