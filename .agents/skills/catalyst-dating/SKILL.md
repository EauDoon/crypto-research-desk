---
name: catalyst-dating
description: Confirms the date and status of a crypto upgrade, vote, listing, unlock or ruling on the page that owns it. Use when a thesis depends on something that is supposed to happen. Research only.
---

# Catalyst dating

Lane: Fundamentals & on-chain (`fundamental_onchain`)

Roadmaps and governance only after the canonical page is opened.

## Procedure

1. Treat search snippets as leads.
2. Direct-open the canonical page before admitting a current roadmap, vote, or unlock.
3. Record page-update or effective date, the date/window on the page, capture time, and a short excerpt or hash.
4. Grade the status: `proposed`, `approved`, `scheduled`, `live`, `delayed`, or `cancelled`. A passed off-chain vote is approved, and it is live only after the on-chain execution.
5. Grade the precision: exact time, day, window, or undated. Copy the precision the page gives. 'Q1' is a window that ends on the last day of March.
6. Say who can move the date, and how often this team has moved one before.
7. Give block-based events as a block height plus an estimated time, and say that the time is an estimate.

## Record

One `facts` entry for each catalyst, with status and precision in the claim, and one `sources` entry whose `excerpt` holds the sentence that carries the date.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. DEMO fee switch: approved off-chain on 02-09-2026, on-chain execution not yet queued. Precision: undated.",
      "kind": "fact",
      "source": "https://www.example.org/governance/42",
      "asOf": "2026-09-10T09:00:00Z"
    }
  ]
}
```

## Do not

- Dating a fork from a Google snippet
- Turning a quarter into a day
- Reporting an approved vote as a live change

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
