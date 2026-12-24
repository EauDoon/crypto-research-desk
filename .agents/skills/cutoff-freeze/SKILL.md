---
name: cutoff-freeze
description: Locks one timestamp and one set of frozen inputs for every lane of a crypto research run. Use when a run depends on live prices, flows or on-chain readings. Research only.
---

# Cutoff freeze

Lane: Chief of Crypto (`chief`)

Lock one cutoff with a source-freeze receipt before any lane runs.

## Procedure

1. Before spawning anyone, lock the question and a cutoff timestamp, in ISO form with seconds and an offset.
2. Set the cutoff at the end of the collection window: a time shortly ahead by which every evidence lane will have finished reading, for example 30 minutes from now. The checks reject evidence captured after the cutoff, so a cutoff of right now rejects everything the lanes open next. Capture the reference price last, close to the cutoff. With one evidence lane, let that lane set the cutoff: the first whole minute after its last capture.
3. If a live print will govern, freeze the response: canonical URL, capturedAt, sha256, bytes.
4. Pass the same receipt to every lane. Do not let each worker pick its own now().
5. Set the reference price from one named venue or one named composite. Record which one, the pair, and whether it is a last trade, a mid, or an index.
6. If a lane overruns the window, set one new cutoff for every lane, and capture the reference price again.
7. If you cannot freeze, label current prints unknown and keep going on dated evidence only.

## Record

Keep captures under `captures/`, then build the receipt. In a clone of this repository, `npm run --silent freeze:receipt -- captures/<file> --url <URL> --captured-at <time>` computes the hash from the bytes. Elsewhere, run `sha256sum <file>` and `wc -c <file>`, or leave the hash UNKNOWN. The same cutoff goes into every lane's `cutoff` field.

## Example

```json freeze
{
  "url": "https://api.example.com/v1/ticker?pair=DEMO-USD",
  "canonicalUrl": "https://api.example.com/v1/ticker?pair=DEMO-USD",
  "capturedAt": "2026-09-10T11:58:12Z",
  "contentType": "application/json",
  "note": "EXAMPLE. Mid price on one fictional venue."
}
```

## Do not

- Using Date.now() as a cutoff receipt
- Different cutoffs per lane on the same question
- Moving the cutoff for one lane, or to admit one favourable print

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
