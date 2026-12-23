---
name: recommended-state
description: Labels each crypto candidate reject, monitor, deep_dive or invalidated for the Chief to consider. Use when a scouting pass is finished and each idea needs a proposed next step. Research only.
---

# Recommended state

Lane: Opportunity scout (`opportunity_scout`)

Emit recommended_state only: reject, monitor, deep_dive, or invalidated.

## Procedure

1. Emit recommended_state only: reject, monitor, deep_dive, or invalidated.
2. Use monitor plus quarantine_reason when liquidity, access, or mandate fit is unknown.
3. Use reject when a basic-gate failure is confirmed. Use invalidated only when a prior candidate crosses its stated observable invalidation.
4. Use deep_dive when the thesis is testable, the catalyst is dated on an opened page, and liquidity is evidenced. Name the first diligence question.
5. For monitor, name the observation that would change the state and when to look again.
6. Never write accepted state. That is the Chief after Risk.

## Record

The schema field is `recommendedState`, and the reason for a quarantine is `quarantineReason`. The schema rejects `decision_candidate`.

## Example

```json
{
  "candidates": [
    {
      "asset": "DEMO",
      "recommendedState": "monitor",
      "thesis": "EXAMPLE. Fee switch vote passed off-chain. Look again when the execution transaction is queued.",
      "catalyst": "On-chain execution, undated.",
      "quarantineReason": "catalyst not scheduled"
    }
  ]
}
```

## Do not

- Writing decision_candidate as a Scout
- Skipping quarantine_reason on thin liquidity
- Using invalidated for an idea that was never tracked

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
