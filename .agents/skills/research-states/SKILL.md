---
name: research-states
description: Assigns the final research state of each crypto candidate after the risk verdict. Use when Independent Risk has finished and a candidate needs reject, monitor, deep_dive, decision_candidate or invalidated. Research only.
---

# Accepted research states

Lane: Chief of Crypto (`chief`)

Only the Chief assigns reject, monitor, deep_dive, decision_candidate, or invalidated.

## Procedure

1. Treat Scout output as recommended_state only.
2. Wait for Independent Risk before assigning accepted state.
3. Apply the first row that fits. Stated invalidation crossed: `invalidated`. Basic gate confirmed failed (no testable claim, no reachable venue, confirmed fraud): `reject`. Risk FAIL or a material UNKNOWN: `monitor`, or `deep_dive` when one named piece of work would settle it. Risk PASS, or WARN with only nonblocking uncertainty: `decision_candidate` is allowed.
4. A FAIL or material UNKNOWN blocks decision_candidate. Do not reword the verdict.
5. Give each subject one state, one reason, and the observation that would move it.
6. State changes are research-only. They never authorize a trade.

## Record

One row in the Chief record `states` for each subject, copying `riskVerdict` and `riskDelivery` exactly as Risk returned them.

## Example

```json
{
  "states": [
    {
      "subject": "DEMO",
      "state": "deep_dive",
      "riskVerdict": "UNKNOWN",
      "riskDelivery": "repair",
      "reason": "EXAMPLE. The unlock recipient is unidentified. The vesting contract would settle it."
    }
  ]
}
```

## Do not

- Promoting a Scout recommendation to accepted state before Risk
- Using FAIL + decision_candidate together
- Two states for one subject

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
