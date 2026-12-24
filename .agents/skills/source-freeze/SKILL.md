---
name: source-freeze
description: Captures a live crypto price, flow or aggregate so that another reader can check the same bytes. Use when a current print will support a conclusion. Research only.
---

# Source freeze

Lane: Market regime (`market_regime`)

Hash, captured-at, and canonical URL for every current print.

## Procedure

1. For each current price, flow, or aggregate: canonical URL, capture time, sha256, byte length.
2. Prefer the official or primary page. Record the API URL actually fetched.
3. Fetch the smallest response that holds the figure, with every query parameter written out: pair, interval, start, and end.
4. Read the time inside the response and compare it with the clock. A fetch tool can hand back a stored copy that is days or months old without an error. A fixed address such as a plain ticker page is the usual victim, and an address that carries the current start and end time is the cure. A reading with an old or a missing time is not a current print.
5. Hash the saved bytes. Do not hash a rendered page, a copy of the text, or a number you retyped.
6. If your host has no shell, return the URL and capture time and leave the hash UNKNOWN. The operator can then build the receipt from a saved file.
7. If the response cannot be frozen, mark the series unknown and do not govern with it.

## Record

One `sources` entry for each capture with `capturedAt` at or before the cutoff and an `excerpt` that shows the figure. The hash goes in a separate `freeze` receipt, which `npm run freeze:receipt` builds in a clone of this repository.

## Example

```json
{
  "sources": [
    {
      "title": "EXAMPLE. Fictional ticker response",
      "url": "https://api.example.com/v1/ticker?pair=DEMO-USD",
      "type": "primary",
      "publishedAt": "2026-09-10T11:58:10Z",
      "capturedAt": "2026-09-10T11:58:12Z",
      "claim": "DEMO/USD mid price 100.00.",
      "excerpt": "{\"bid\":\"99.99\",\"ask\":\"100.01\"}"
    }
  ]
}
```

## Do not

- Citing a live print with only a clock time
- Hashing a search snippet instead of the opened page
- Typing a hash by hand

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
