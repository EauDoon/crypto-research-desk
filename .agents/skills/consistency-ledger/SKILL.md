---
name: consistency-ledger
description: Checks that crypto research packets agree on cutoff, units and shared figures before any calculation. Use when numbers from two or more lanes are about to go into one formula or table. Research only.
---

# Cross-packet consistency

Lane: Quant & portfolio (`quant_portfolio`)

Same-claim mismatches are blocking until the source resolves them.

## Procedure

1. Before any governing calc, ledger repeated claims, dates, units, windows, and canonical sources.
2. Confirm that every packet has the same cutoff, to the second.
3. Check the usual traps: percent against decimal, millions against billions, USD against USDT, coin units against dollars, UTC day against venue day, simple against log return.
4. A same-claim mismatch is blocking until the opened source resolves it or the value is unknown.
5. Do not pass an aggregate as reproduced from a formula plus a final value only.
6. Send each block back to the Chief with both values and both URLs. Quant does not choose between lanes.

## Record

Confirmed inputs become `facts`. A block becomes one entry in `unknowns`, and the affected horizon is returned as `incomplete`.

## Example

```json
{
  "unknowns": [
    "EXAMPLE. Blocked: Regime prints open interest of 21,000 BTC and Scout prints 21.0 billion USD. The units differ, and at the 100,000 USD reference 21,000 BTC is 2.1 billion USD. Returned to the Chief."
  ]
}
```

## Do not

- Recomputing on mixed cutoffs
- Quietly picking the print that fits the thesis

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
