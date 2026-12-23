---
name: narrative-vs-evidence
description: Tests a crypto story, tip or viral claim against pages that could prove it wrong. Use when an idea comes from social media, an influencer, a group chat, a pitch or a headline. Research only.
---

# Narrative vs evidence

Lane: Opportunity scout (`opportunity_scout`)

Reject promotion, anonymous claims, and price action without a testable thesis.

## Procedure

1. Treat social, influencer, and anonymous posts as leads only.
2. Reduce the story to one claim with a subject, a number or event, and a date. If that cannot be done, there is nothing to test.
3. Find the page that would own the claim: the contract, the filing, the counterparty's own site. A partnership needs confirmation from both sides.
4. A catalyst is unverified until the canonical page is opened.
5. Ask who gains if the reader believes it: a holder, a paid promoter, the issuer. Record a disclosed or apparent interest as a fact about the source.
6. Reject promotion, manufactured engagement, and price action without a testable thesis.

## Record

Verified claims become `facts` with the canonical page as `source`. A story that fails is a candidate with `recommendedState: "reject"`, or one line in `summary`.

## Example

```json
{
  "candidates": [
    {
      "asset": "DEMO",
      "recommendedState": "reject",
      "thesis": "EXAMPLE. Claimed bank partnership. The bank's newsroom has no such notice, and the post links only to another post.",
      "catalyst": "None verified."
    }
  ]
}
```

## Do not

- Elevating a Telegram call to a catalyst
- Counting ten reposts as ten sources
- Repeating a rumor in the summary without its status

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
