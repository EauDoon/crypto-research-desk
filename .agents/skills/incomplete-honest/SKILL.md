---
name: incomplete-honest
description: Labels a crypto research answer incomplete and names the exact missing input. Use when a price, source, mandate field or horizon that would change the conclusion cannot be obtained. Research only.
---

# Label incomplete

Lane: Chief of Crypto (`chief`)

Missing evidence stays UNKNOWN. Do not smooth a hole.

## Procedure

1. Test each hole: would any plausible value of the missing field change the conclusion, the ranking, or a scenario boundary? If yes, it is material.
2. For a material hole, stop and return incomplete.
3. Name the missing input and the next retrieval or operator decision that would unblock it.
4. Say what still stands without it. An incomplete answer usually has a part that is supported.
5. Do not fill a hole with a default, a vibe, or an average of nearby prints.

## Record

A horizon becomes `{ "id", "incomplete": true, "gapReason" }` with no probabilities. Any other hole is one entry in `unknowns`, written as: missing input, why it matters, how to get it.

## Example

```json quant_portfolio
{
  "unknowns": [
    "EXAMPLE. Implied volatility for DEMO is missing because no listed options exist. It sets every horizon range. A frozen 90-day daily price series would allow a realized-volatility baseline."
  ]
}
```

## Do not

- Inventing a percentage to complete a table
- Inferring risk tolerance from 'be careful' language
- Writing 'data limited' without naming the data

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
