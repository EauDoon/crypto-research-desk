---
name: independent-gate
description: Reviews a crypto research packet without the author's thesis, confidence or framing. Use when a brief, forecast or candidate needs an independent risk review. Research only.
---

# Independent gate

Lane: Independent risk (`risk_officer`)

Do not inherit producer confidence or persuasive framing.

## Procedure

1. Review mandate, proposed brief, evidence, calculations, source dates, and observable final state.
2. Ignore thesis spin, drivers-as-advocacy, and producer confidence labels.
3. If rationale leaked into the packet, discard it and score from facts, numbers, sources, and tables only. Record that it leaked.
4. Rebuild the conclusion yourself from the facts before you read the brief's conclusion. A difference between the two is a finding.
5. Recompute at least one governing number, and reopen at least the source that matters most. When a number comes from `horizon:math` output, one matching cell is enough. Spend the time on dates, signs and sources, where arithmetic cannot show the error: is each event still ahead, and could each sign be read by a stranger?
6. For a ticker forecast, 10 fetches and searches cover the review, sent in one message and at most one more: replay the reference price, check each dated event in the window, look for one that is missing, and open the source behind the largest claim.
7. Reply in about 500 words: the verdict and disposition, the five assertions, one line for each horizon (accept, or which side is too low and by how many points), the failure chain in four sentences, and only the findings that change a number, a date, a sign or a sentence, each with its exact repair.
8. Prefer a different model or a fresh session from the one that produced the packet. If it is the same, say so in `notes`.

## Record

`cutoff` is the shared cutoff of the packet you reviewed. It ties the review to one run. `notes` states what you were given, what you recomputed, what you reopened, and what you could not check. The verdict comes from the assertions alone.

## Example

```json
{
  "notes": "EXAMPLE. Received facts, sources, ranges and the run ledger. Recomputed the 24-hour baseline: 17.00 / 72.70 / 10.30, matches. Reopened S1 and S3. S2 returned an error and is unchecked. Same model as the producer."
}
```

## Do not

- Quoting the Chief's confidence as a PASS reason
- Softening a finding because the thesis is well written

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
