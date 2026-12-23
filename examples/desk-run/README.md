# A complete run, from lane records to chart

FICTIONAL. Every name, price, source and date here is invented. The files show how one named-ticker run fits together, and they pass the same checks a real run has to pass.

| File | Written by | Holds |
| --- | --- | --- |
| [regime.json](regime.json) | `market_regime` | The captured price and the regime reading |
| [diligence.json](diligence.json) | `fundamental_onchain` | The dated release, the countercase and the liquidity note |
| [quant.json](quant.json) | `quant_portfolio` | The reference price, four horizons, the method and the inputs |
| [risk.json](risk.json) | `risk_officer` | Five assertions, one verdict, one disposition |
| [run-ledger.json](run-ledger.json) | Chief | Who ran, in what order, and how it ended |
| [header.json](header.json) | Operator | The asset, the display timezone and the reviewer |

Run it from the repository root after `npm ci --ignore-scripts`:

```sh
npm run horizon:math -- --price 100 --vol 60 --cutoff 2026-09-10T12:00:00Z --bounds 24h=97/104 --table
npm run check:specialist -- quant_portfolio examples/desk-run/quant.json
npm run check:specialist -- run_ledger examples/desk-run/run-ledger.json
npm run --silent assemble:packet -- --header examples/desk-run/header.json --regime examples/desk-run/regime.json --diligence examples/desk-run/diligence.json --quant examples/desk-run/quant.json --risk examples/desk-run/risk.json > captures/packet.json
```

The evidence lanes finish before the 12:00 cutoff, because a check rejects anything captured after it.

Create `captures/` first if it does not exist. Git ignores it. Then open the [workbench](https://crypto-research-desk.vercel.app), choose **Import JSON**, and pick `captures/packet.json`. The chart opens because the packet is complete and Risk returned a delivery disposition. Set `delivery` in `risk.json` to `withhold`, assemble again, and the chart stays closed.

For a real run, set `kind` to `research` in the header. Leave `review` out of the header until Independent Risk has finished, and set `reviewedEverySource` only when the reviewer opened every source.
