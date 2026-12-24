---
name: four-horizon-anchor
description: Fixes the one reference price, cutoff and set of end times that a crypto price forecast hangs on. Use when someone asks where a named ticker goes, over any horizon from hours to a week. Research only.
---

# Four-horizon anchor

Lane: Market regime (`market_regime`)

Named-ticker work uses one reference-price cutoff.

## Procedure

1. Lock one exact reference price, capture time, timezone, and venue or composite.
2. Take the price from a venue with evidenced depth in the quoted pair. Record the pair exactly: USD, USDT, and USDC quotes differ.
3. Cover 12 hours, 24 hours, 3 days, and 7 days. State each horizon-end timestamp: cutoff plus 12, 24, 72, and 168 hours.
4. List scheduled events inside each window with their dated sources, because an event can make one horizon wider than the square-root-of-time rule suggests. Agencies move releases around holidays, so check each date on the publisher's page or in a report of the result. A result that is already out is evidence, not an event.
5. Inside a horizon: nonoverlapping ranges, collectively exhaustive, probabilities 100%.
6. Never add probabilities across horizons. If a horizon cannot be supported, mark it incomplete.
7. In a ticker forecast the list below is the whole job. The other skills of this lane say how to read an item on it. They add no items: no basket of other tokens, no scenario table and no history study. Work in three rounds, with every fetch and search of a round sent in one message. Stop after round 3, at 35 fetches and 6 searches or fewer. An item that failed twice, or came back as an old stored copy twice, is UNKNOWN: do not hunt for it.
8. Do no arithmetic. `horizon:math` computes averages, realized volatility, one-sigma moves and odds from your closes, and an average added up by hand is not evidence. Leave ranges, odds and signs to Quant. Where the role asks for a scenario table, write 'Scenarios: left to Quant'.
9. Return Markdown, not JSON: one table of item, value, observed time and address, one table of dated events, the regime class, marked provisional, with the strongest evidence for and against it, unknowns, and the finished daily closes as plain `YYYY-MM-DD,price` lines that `horizon:math` can read. About 700 words besides the closes. Two other lanes read every word. Send a JSON record only when the Chief asks for one to import.

What a ticker forecast needs:

Put the real times where the pointed brackets are, because a fixed address often returns an old stored copy. Ask the fetch tool for named fields. It may refuse to copy a whole response.

| Round | Item | Address that answered on 24-12-2026, ETH shown |
| --- | --- | --- |
| 1 | 90 finished daily closes | `https://api.exchange.coinbase.com/products/ETH-USD/candles?granularity=86400&start=<90 days ago>&end=<now>` (time, low, high, open, close, volume); the newest row is unfinished |
| 1 | Last three days, hour by hour | the same address with `granularity=3600`: high, low and close of each day, the last full hour, and the hour of the largest move |
| 1 | BTC for context, when the asset is another one | the daily address for BTC-USD: latest close, 90-day high and low |
| 1 | 30-day implied volatility | `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=ETH&start_timestamp=<ms>&end_timestamp=<ms>&resolution=43200` |
| 1 | Funding, 8-hour | `https://www.okx.com/api/v5/public/funding-rate-history?instId=ETH-USDT-SWAP&after=<ms now>&limit=9` |
| 1 | Open interest in coins | `https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=ETH-USDT-SWAP&period=1H&begin=<ms>&end=<ms>&limit=25` |
| 1 | Macro, flows and stablecoins | one print each: 10-year real yield, spot ETF flow, stablecoin supply, from the pages in [docs/SOURCES.md](../../../docs/SOURCES.md) |
| 1 | Dated events before the last horizon ends | the calendars in docs/SOURCES.md, one search for the size of the options and futures expiries, and one for upgrades, unlocks and approved changes that still have no date |
| 1 | What came out in the last two days | [weekly claims](https://www.dol.gov/ui/data.pdf), [PCE](https://www.bea.gov/data/personal-consumption-expenditures-price-index), and one search with the date in words for the result against its forecast. A release that is out is never listed as an event |
| 1 | News on this asset, last 7 days | two searches with the date in words: the reported cause of its largest move of the last month and of the last week, and large holders, hacks, listings or votes. A cause that only the press reports is written as reported, not proven |
| 2 | Implied volatility at three expiries: the next day, the one closest to the 3-day end, and the first Friday past 7 days | `https://www.deribit.com/api/v2/public/get_order_book?instrument_name=ETH-25DEC26-1500-P&depth=5` (`mark_iv`, `bid_iv`, `ask_iv`, `open_interest`, `timestamp`); one put and one call nearest the last close; expiry is 08:00 UTC. BTC and ETH listed one on most days. Where the 3-day one does not answer, two expiries are enough: say that the 3-day figure lies between them |
| 2 | Option skew at the longest of these expiries | the same address for one put about 8% below and one call about 8% above the last close: strike and `mark_iv` |
| 2 | The pages behind the events and the news | open what you cite, and what each release of the last two days printed against its forecast |
| 2 | One second try | for each address that failed in round 1 |
| 3 | Depth, both sides | `https://api.kraken.com/0/public/Depth?pair=ETHUSD&count=<100 to 500>`; check the time of the best level |
| 3 | Reference price and a second venue | the Coinbase address with `granularity=60` and the last 5 minutes: the close of the last finished minute, on the venue of the daily closes. Then `https://api.kraken.com/0/public/Trades?pair=ETHUSD&since=<unix now - 60>&count=5` |

## Record

The price is one entry in `facts` with `asOf` at the cutoff or just before it. Quant fills `horizons`. The workbench requires each end time to equal the cutoff plus the exact hours.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. DEMO/USD reference 100.00, mid of the best bid and ask on one fictional venue.",
      "kind": "fact",
      "source": "https://www.example.com/ticker",
      "asOf": "2026-09-10T11:58:12Z"
    },
    {
      "claim": "EXAMPLE. Horizon ends: 11-09-2026 00:00, 11-09-2026 12:00, 13-09-2026 12:00, 17-09-2026 12:00 UTC.",
      "kind": "calculation"
    }
  ]
}
```

## Do not

- Different cutoffs per horizon
- Adding 12h and 7d probabilities
- Answering only the horizon the user named

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
