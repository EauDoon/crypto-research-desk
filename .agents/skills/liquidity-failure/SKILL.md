---
name: liquidity-failure
description: Blocks a crypto candidate whose exit cannot be evidenced. Use when an idea is about to be promoted and depth, venue access or redemption has not been shown. Research only.
---

# Liquidity failure

Lane: Independent risk (`risk_officer`)

If the idea cannot be investigated at a realistic book scale, it cannot be a decision candidate.

## Procedure

1. Check that liquidity and access evidence exists for any promoted candidate.
2. If liquidity or access evidence is absent for a promoted candidate, score liquidity FAIL. Use UNKNOWN only when the evidence exists but is stale, partial, or cannot be resolved at source.
3. Look at the bid side, at more than one time, on venues the operator could use. Depth on a venue the operator cannot reach does not count.
4. Ask what depth does under stress. Compare with the last sharp fall in this asset when a dated reading exists.
5. For wrapped, staked, or bridged tokens, check the redemption route as well as the market: queue, minimum, and who can pause it.
6. Delivery becomes repair or withhold. Do not invent a research size.

## Record

The result is the `liquidity` assertion. A FAIL or UNKNOWN cannot sit beside `deliver` or `deliver_with_warning`.

## Example

```json
{
  "verdict": "FAIL",
  "delivery": "withhold",
  "assertions": [
    {
      "id": "liquidity",
      "result": "FAIL",
      "severity": "high",
      "evidence": "EXAMPLE. DEMO is proposed as a decision candidate. No venue, spread or depth reading is in the packet.",
      "repair": "Return the candidate to monitor until both sides of a reachable venue have two dated depth readings."
    }
  ]
}
```

## Do not

- PASSing a micro-cap with no venue note
- Accepting reported volume in place of depth

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
