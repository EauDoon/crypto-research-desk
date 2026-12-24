---
name: freeze-or-unknown
description: Refuses to pass a crypto packet whose live prices or flows have no stored proof. Use when a review meets current numbers with only a time or a screenshot behind them. Research only.
---

# Freeze or unknown

Lane: Independent risk (`risk_officer`)

A current print without a freeze receipt cannot PASS evidence.

## Procedure

1. For each current price or flow used as evidence, require url, capturedAt, and sha256.
2. If the freeze is missing, score evidence WARN, UNKNOWN or FAIL. Never PASS.
3. Use FAIL when the print governs the conclusion, and UNKNOWN when the conclusion might stand without it. Use WARN only when the host has no way to save bytes, the packet says so, and you replayed the governing print yourself: its address fixes the time window, and it returned the same figure. Option quotes and order books cannot be replayed, so they stay in `unknowns`.
4. Check that the receipt came first: `capturedAt` is at or before the cutoff, and the run ledger shows Quant starting later.
5. Do not accept a producer-invented hash after the fact. A hash of repeated or patterned characters is a placeholder.
6. A matching hash proves that the file is unchanged. It does not prove where the file came from, so the source check is still open.

## Record

The result is the `evidence` assertion, with the unfrozen print named in `evidence` and the exact capture asked for in `repair`.

## Example

```json
{
  "verdict": "UNKNOWN",
  "delivery": "repair",
  "assertions": [
    {
      "id": "evidence",
      "result": "UNKNOWN",
      "severity": "high",
      "evidence": "EXAMPLE. The reference price 100.00 cites a live page and a clock time. No receipt exists.",
      "repair": "Lock a new cutoff, save the ticker response, and build a freeze receipt."
    }
  ]
}
```

## Do not

- PASSing a live BTC print with only 'as of just now'
- Trusting a screenshot with no URL

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
