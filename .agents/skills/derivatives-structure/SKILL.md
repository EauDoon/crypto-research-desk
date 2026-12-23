---
name: derivatives-structure
description: Reads crypto funding, basis, open interest and options volatility on one comparable scale. Use when a crypto question turns on leverage, positioning, perpetual funding, futures basis or implied volatility. Research only.
---

# Derivatives structure

Lane: Market regime (`market_regime`)

Funding, basis, open interest, options positioning, liquidations.

## Procedure

1. Read funding, basis, open interest, options positioning, and liquidations as regime evidence only.
2. Record the funding interval with every rate, because venues settle hourly, every 4 hours, or every 8 hours, and some change it under stress. Annualize as rate x (24 / interval hours) x 365.
3. Annualize dated futures basis as (future / spot - 1) x 365 / days to expiry, with both prices from the same minute.
4. Read open interest in coin units first. Dollar open interest rises with price even when no position is added.
5. Convert annualized implied volatility to a one-day move by dividing by the square root of 365. State the skew sign convention you use, for example 25-delta call minus put.
6. Weight venues by open interest. One small venue at an extreme is a venue fact.
7. Separate the print (fact) from crowding or squeeze inferences.
8. Freeze the response body or hash of any rolling derivatives endpoint before it governs a conclusion.

## Record

Prints go in `facts` as `fact`, annualized figures as `calculation` with the formula in the claim, crowding reads as `inference`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. Funding 0.01% for each 8-hour interval on one venue.",
      "kind": "fact",
      "source": "https://www.example.com/funding",
      "asOf": "2026-09-10T08:00:00Z"
    },
    {
      "claim": "EXAMPLE. 0.01% x 3 x 365 = 10.95% a year.",
      "kind": "calculation"
    }
  ]
}
```

## Do not

- Writing an entry from funding
- Calling a live widget a cutoff
- Comparing an hourly rate with an 8-hour rate

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
