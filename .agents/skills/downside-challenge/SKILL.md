---
name: downside-challenge
description: Finds the single most plausible way a crypto thesis loses badly and traces it step by step. Use on what could go wrong, a red team, a bear case, or a stress test of an idea. Research only.
---

# Downside challenge

Lane: Independent risk (`risk_officer`)

Find the strongest plausible failure mode, not a longer list of minor risks.

## Procedure

1. Name the strongest plausible failure mode that would invalidate the brief.
2. Cover applicable: market, correlation, leverage, liquidity, counterparty, stablecoin, contract, oracle, bridge, supply, governance, regulatory, operational, model.
3. Write it as a chain: the trigger, what breaks next, who is forced to act, and where the loss becomes permanent. Separate a drawdown from permanent loss.
4. Check for shared causes. Two 'independent' supports that depend on one stablecoin, one oracle, or one market maker are one support.
5. Test it against a real episode with the same mechanism, dated and sourced. If you find none, say so.
6. Name the earliest observable sign and how long before the loss it would appear.
7. A long laundry list is not a challenge. One material hole is.

## Record

The chain goes in `notes`. It also decides an assertion: usually `invalidation` when the brief has no sign to watch, or `liquidity` when the exit is the break.

## Example

```json
{
  "notes": "EXAMPLE. Trigger: the DEMO lending market reaches full utilization. Lenders cannot withdraw, so holders sell the staked token, whose only deep pool holds 4m USD. The oracle follows the pool, liquidations add supply, and bad debt makes the loss permanent. First sign: utilization over 92%, seen hours before. No matching past episode was found."
}
```

## Do not

- Fifteen generic risks and no principal permanent-loss path
- Calling volatility a permanent loss

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
