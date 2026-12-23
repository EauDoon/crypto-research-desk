---
name: conflict-ledger
description: Lists every claim that two lanes reported differently and closes it at the opened source. Use when crypto research packets come back with different prices, supplies, flows or dates for the same thing. Research only.
---

# Same-claim conflict ledger

Lane: Chief of Crypto (`chief`)

Resolve mismatches at the canonical source before Quant.

## Procedure

1. List each claim that appears in two or more packets with its value, unit, window, capture time, and canonical URL.
2. Normalize before you call it a conflict: the same unit, the same window, the same asset scope (one chain or all chains), the same definition (circulating or total). If the difference disappears, record it as `consistent` with the normalized value.
3. Direct-open the canonical page for any remaining mismatch. Search snippets cannot close a conflict.
4. Choose one resolution: `resolved` when the opened source settles it, `both_presented` when two sound definitions differ and the reader needs both, `unknown` when no source can settle it.
5. Never average two conflicting figures to manufacture agreement.
6. Hand Quant only `consistent` and `resolved` values. Every `unknown` that could change the answer goes into the brief.

## Record

One row in `conflicts` for each claim. A `resolved` row needs `opened` and a `resolvedValue` equal to `opened.value`. Check it with the `conflict_ledger` lane.

## Example

```json conflict_ledger
{
  "conflicts": [
    {
      "claim": "EXAMPLE. Circulating supply of DEMO.",
      "unit": "DEMO",
      "observations": [
        {
          "lane": "fundamental_onchain",
          "value": "412000000",
          "url": "https://www.example.org/explorer/supply",
          "capturedAt": "2026-09-10T10:30:00Z"
        },
        {
          "lane": "opportunity_scout",
          "value": "500000000",
          "url": "https://www.example.com/aggregator/demo",
          "capturedAt": "2026-09-10T10:00:00Z"
        }
      ],
      "resolution": "resolved",
      "opened": {
        "url": "https://www.example.org/explorer/supply",
        "capturedAt": "2026-09-10T11:10:00Z",
        "value": "412000000"
      },
      "resolvedValue": "412000000",
      "reason": "The aggregator printed total supply under a circulating label."
    }
  ]
}
```

## Do not

- Averaging conflicting prints
- Letting Quant proceed on an unresolved same-claim fight
- Calling two different windows or definitions a conflict before normalizing them

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
