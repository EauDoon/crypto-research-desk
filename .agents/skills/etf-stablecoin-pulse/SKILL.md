---
name: etf-stablecoin-pulse
description: Reads spot crypto ETF flows and stablecoin supply changes from dated sources. Use when a crypto question mentions ETF inflows, stablecoin minting, dry powder or fund flows. Research only.
---

# ETF and stablecoin pulse

Lane: Market regime (`market_regime`)

Spot ETF prints and stablecoin supply as liquidity thermometers, not as trade signals.

## Procedure

1. Know the source class. The issuer's own fund page (shares outstanding, holdings, NAV) is primary. A flow table compiled by a third party is secondary, however widely it is quoted.
2. Open the flow table and record the as-of date, net flow, and whether creations or redemptions dominate. Derive a missing fund as change in shares outstanding x NAV.
3. A dash or blank cell is a missing report. Only a printed zero is zero. Do not call a day's total final while any fund is blank.
4. Read major stablecoin market-cap or supply prints with timestamps. Report 7-day and 30-day changes in tokens, and leave out balances an issuer lists as authorized but not issued.
5. Separate new supply from movement between chains. A bridge transfer raises one chain and lowers another.
6. State what the pulse supports and what it does not (inflow ≠ instruction to buy).
7. If the official table is unavailable, mark the pulse unknown. Do not substitute a tweet.

## Record

Each print is a `fact` with `asOf` set to the trading day or snapshot time. The matching `sources` entry carries the honest `type`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. Fund DEMO-A shares outstanding rose 400,000 at NAV 52.10, about 20.84 million USD of net creations.",
      "kind": "calculation",
      "asOf": "2026-09-09T20:00:00Z"
    }
  ],
  "unknowns": [
    "EXAMPLE. Fund DEMO-B has not reported for 09-09-2026, so the market total is not final."
  ]
}
```

## Do not

- Using an aggregator tweet as the official ETF print
- Translating an inflow into a position
- Reading a blank cell as zero

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
