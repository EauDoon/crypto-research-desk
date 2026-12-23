---
name: source-quality
description: Grades the sources behind a crypto research claim for ownership, age, independence and match to the claim. Use on can we trust this source, check the citations, or a packet that cites one site many times. Research only.
---

# Source quality

Lane: Independent risk (`risk_officer`)

Primary vs secondary, age, and host concentration.

## Procedure

1. Classify each material source primary vs secondary, with published and captured times. Primary means the page owned by whoever controls the fact: the chain, the contract, the issuer, the regulator, or the venue for its own trades.
2. Current claims require an opened canonical page. Snippets cannot PASS evidence.
3. Open the excerpt and the claim side by side. Does the excerpt state the claim, with the same number, unit, and date?
4. Trace secondary sources to their origin. Three articles that repeat one press release are one source.
5. Judge age against the claim. A supply figure can stand for a day, a funding rate for hours, and an audited report for a quarter.
6. If sources concentrate on one host or are all stale, WARN or FAIL evidence. Do not PASS.

## Record

The result is the `evidence` assertion. Name the source ids that failed and why.

## Example

```json
{
  "verdict": "WARN",
  "delivery": "deliver_with_warning",
  "assertions": [
    {
      "id": "evidence",
      "result": "WARN",
      "severity": "medium",
      "evidence": "EXAMPLE. 5 of 7 sources sit on one aggregator host. The two that carry the thesis are primary and match their claims.",
      "repair": "Replace S3 and S4 with the issuer page and the vesting contract."
    }
  ]
}
```

## Do not

- PASSing a packet sourced entirely from one aggregator
- Counting links as independent evidence
- Accepting a source because its site is well known

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
