---
name: input-freeze
description: Refuses to calculate a crypto forecast on live numbers that nobody saved. Use when a price, volatility or flow is about to enter a calculation without a stored copy. Research only.
---

# Input freeze

Lane: Quant & portfolio (`quant_portfolio`)

Refuse to calculate on unfrozen current prints.

## Procedure

1. Check that every current input used in a governing calc has a freeze receipt.
2. Match each receipt to its number: the URL is the one that was fetched, the capture time is at or before the cutoff, and the saved response contains the figure.
3. Ask the Chief to compare the receipt with the saved file. In a clone of this repository, `npm run check:specialist -- freeze <receipt.json> --bytes <file>` does it. Elsewhere, `sha256sum <file>` must print the hash in the receipt. A MISMATCH removes the input. If nobody can run the comparison, say so under `unknowns`.
4. If a required freeze is missing, return an incomplete data-gap table. The one exception is a host that can only fetch pages and cannot save bytes. Then compute from inputs whose address and capture time are both recorded, name the missing receipts under `unknowns`, and leave the score to Risk.
5. Do not backfill a hash after the number is already in the brief.

## Record

The affected horizons become `incomplete: true`, and `gapReason` names the input and the missing receipt.

## Example

```json
{
  "horizons": [
    {
      "id": "12h",
      "incomplete": true,
      "gapReason": "EXAMPLE. The reference price has no freeze receipt."
    },
    {
      "id": "24h",
      "incomplete": true,
      "gapReason": "EXAMPLE. The reference price has no freeze receipt."
    },
    {
      "id": "3d",
      "incomplete": true,
      "gapReason": "EXAMPLE. The reference price has no freeze receipt."
    },
    {
      "id": "7d",
      "incomplete": true,
      "gapReason": "EXAMPLE. The reference price has no freeze receipt."
    }
  ]
}
```

## Do not

- Computing 12h percentages from an unfrozen ticker
- Inventing a hash to complete the bundle

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
