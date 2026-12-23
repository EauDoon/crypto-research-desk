---
name: catalyst-hunt
description: Finds dated crypto events that could change a price for a reason someone can test. Use on find me opportunities, what is coming up, upcoming catalysts, or a watchlist request. Research only.
---

# Catalyst hunt

Lane: Opportunity scout (`opportunity_scout`)

Listings, unlocks, governance, regulation, incentives, relative-value gaps.

## Procedure

1. Search listings, unlocks, governance, regulation, incentives, relative-value gaps, and dislocations. Work from the pages that own the event: exchange notices, governance portals, vesting contracts, regulator dockets, and release repositories.
2. For each candidate: why now, dated catalyst, liquidity evidence, research horizon, mispricing hypothesis, one disconfirming fact, next diligence step.
3. Write the mispricing as a claim that can fail: who is wrong, about what, and what observation would show it.
4. Check whether the event already happened or was already known. Compare the first public date with the price history.
5. Separate investment-horizon ideas from tactical setups.
6. Return three to seven candidates. Record what was searched and rejected, so an empty result carries information.

## Record

One row in `candidates` for each: `asset`, `recommendedState`, `thesis`, `catalyst`, and `quarantineReason` when something is unverified. The search coverage goes in `summary`.

## Example

```json
{
  "summary": "EXAMPLE. Searched governance, unlocks and exchange notices for 40 liquid names. Three kept, 11 rejected, mostly undated.",
  "candidates": [
    {
      "asset": "DEMO",
      "recommendedState": "deep_dive",
      "thesis": "EXAMPLE. The market prices the September unlock as sellable, but 60% goes to a staking contract. Wrong if those tokens move to exchanges.",
      "catalyst": "Unlock on 20-09-2026, read from the vesting contract."
    }
  ]
}
```

## Do not

- A candidate with no dated catalyst
- A pure price-action setup
- Padding the list to look thorough

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
