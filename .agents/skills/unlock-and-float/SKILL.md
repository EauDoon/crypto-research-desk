---
name: unlock-and-float
description: Sizes token unlocks against float and trading volume and says who receives them. Use on vesting, a cliff, FDV against market cap, or low-float token questions. Research only.
---

# Unlock and float

Lane: Fundamentals & on-chain (`fundamental_onchain`)

Circulating supply vs unlock calendar vs what can actually trade.

## Procedure

1. Record circulating, total, and any claimed fully-diluted figures with source dates.
2. Read the schedule from the vesting contract or the project's own documentation. Calendar sites are leads, and they often disagree on what counts as circulating.
3. List unlocks inside the research horizon with dates and recipient class if known.
4. Size each unlock two ways: as a share of circulating supply, and as days of average real volume (unlock value / average daily volume). Leave out venues whose volume you would not trust.
5. State whether the unlock is likely to be sellable float or locked/staked. Tokens already staked, already delegated, or already circulating on paper change the answer.
6. Separate a cliff from a daily stream. The stream is a steady rate and the cliff is an event.
7. If the calendar cannot be opened, mark unlock risk unknown rather than 'immaterial'.

## Record

The schedule is a `fact`, both ratios are `calculation` entries, and the sale assumption is an `assumption`. A material cliff also goes in `risks`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. 18m DEMO unlock on 20-09-2026 / 400m circulating = 4.5%. At 1.00 USD and 6m USD average daily volume, that is 3.0 days of volume.",
      "kind": "calculation",
      "source": "https://www.example.org/vesting",
      "asOf": "2026-09-10T00:00:00Z"
    },
    {
      "claim": "EXAMPLE. Investors receive 70%. How much they sell is unknown.",
      "kind": "assumption"
    }
  ]
}
```

## Do not

- Calling FDV a price target
- Ignoring a known cliff because price is up
- Assuming every unlocked token is sold

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
