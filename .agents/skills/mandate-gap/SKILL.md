---
name: mandate-gap
description: Refuses crypto position sizing while risk tolerance, base currency or exposure is unknown, and lists what is missing. Use on how much should I buy, what allocation, or how to weight a portfolio. Research only.
---

# Mandate gap

Lane: Quant & portfolio (`quant_portfolio`)

Refuse allocation sizing while risk tolerance or capital context is missing.

## Procedure

1. If risk tolerance, base currency, or exposure context is missing, refuse allocation sizing.
2. Say exactly which mandate fields are missing and why each one matters. The template is in [the mandate reference](../../../.agents/skills/crypto-fund-research/references/mandate.md).
3. Give what the evidence does support without them: the scenario ranges, the depth, the correlation, and the invalidation.
4. Rank research priority only. Do not invent a book weight.
5. Do not calculate expected value without explicit payoff and probability assumptions.
6. Leave the decision with the Capital Principal, even when the mandate is complete.

## Record

Each missing field is one entry in `unknowns`. No schema has an allocation field, and unknown fields are rejected.

## Example

```json
{
  "unknowns": [
    "EXAMPLE. Sizing refused: maximum tolerated loss, existing exposure and base currency were not given. The 7-day range and depth are still reported."
  ]
}
```

## Do not

- A 2% NAV suggestion 'for illustration'
- EV from vibes
- Reading an earlier answer as consent to size

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
