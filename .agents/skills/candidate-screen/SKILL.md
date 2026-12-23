---
name: candidate-screen
description: Scores crypto candidates 0 to 5 on six fixed dimensions to decide which one to research first. Use when several ideas compete for research time. Research only.
---

# Candidate screen

Lane: Opportunity scout (`opportunity_scout`)

Score evidence, thesis, catalyst, liquidity, asymmetry, and risk clarity 0–5.

## Procedure

1. Score evidence, thesis, catalyst, liquidity, asymmetry, and risk clarity 0–5.
2. Use the same anchors for every name. 0: evidence against it. 1: assertion only. 2: one secondary source. 3: one opened primary source. 4: primary evidence plus a tested counterargument. 5: primary evidence, a tested counterargument, and an observable that would settle it.
3. Write the reason beside each score. A score with no reason is an unknown.
4. If any dimension is unknown, do not add the scores. Report the hole.
5. Score every candidate before comparing totals, and give each total with its lowest dimension.
6. The screen ranks research priority. It is not a size.

## Record

Each scored candidate gets one `facts` entry with `kind: "judgment"`. An unknown dimension becomes `quarantineReason` on the candidate.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. DEMO: evidence 3, thesis 4, catalyst 5, liquidity unknown, asymmetry 2, risk clarity 3. No total, because depth was not captured.",
      "kind": "judgment"
    }
  ],
  "candidates": [
    {
      "asset": "DEMO",
      "recommendedState": "monitor",
      "thesis": "EXAMPLE. The unlock is misread as sellable.",
      "catalyst": "Unlock on 20-09-2026.",
      "quarantineReason": "liquidity"
    }
  ]
}
```

## Do not

- Adding a 0 for unknown liquidity and still ranking
- Translating a 22/30 into a 3% book weight
- Raising a score because another candidate scored higher

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
