---
name: assertion-ledger
description: Scores the five required risk assertions of a crypto research packet and derives one verdict and one disposition. Use when a risk review has to end in PASS, WARN, FAIL or UNKNOWN. Research only.
---

# Assertion ledger

Lane: Independent risk (`risk_officer`)

PASS, WARN, FAIL, or UNKNOWN on each required assertion.

## Procedure

1. Score each required assertion: authority, evidence, scenarios, liquidity, invalidation.
2. `authority` asks: is any order, size, or credential language present? `evidence`: are material claims dated, opened, and frozen? `scenarios`: do four horizons each total 100% from one cutoff? `liquidity`: is depth evidenced? `invalidation`: could an observer tell that the thesis failed?
3. PASS only if every required assertion passes.
4. WARN is nonblocking uncertainty only. FAIL is a material miss. UNKNOWN is insufficient evidence.
5. FAIL or material UNKNOWN blocks decision_candidate.
6. Derive the disposition: all PASS and no unknowns, `deliver`. Any WARN or an open unknown, `deliver_with_warning`. A fixable FAIL or UNKNOWN, `repair`. One that cannot be fixed now, `withhold`.
7. Write each repair as an instruction someone can finish: what to fetch, from where, and what result would clear it.

## Record

Exactly five rows in `assertions`, each with `evidence`, and `repair` text on every row that is not PASS. The checker rejects a disposition that contradicts its assertions.

## Example

```json
{
  "verdict": "UNKNOWN",
  "delivery": "repair",
  "assertions": [
    {
      "id": "liquidity",
      "result": "UNKNOWN",
      "severity": "high",
      "evidence": "EXAMPLE. The only depth reading is 31 hours older than the cutoff.",
      "repair": "Capture both sides of the DEMO/USD book on the reference venue at the cutoff. Clears if both sides have a dated reading."
    }
  ]
}
```

## Do not

- A PASS with a failed liquidity assertion
- Skipping an assertion id
- A repair that says 'do more research'

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
