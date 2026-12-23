# Primary sources

Where a lane opens the page that owns a figure, and the trap that comes with each one. Every row was opened or searched on 23-12-2026. Providers rename pages and change schedules, so open the page again before you rely on a row, and correct the row when it is wrong.

**Primary** means the page belongs to whoever controls the fact: the chain, the contract, the issuer, the regulator, or a venue for its own market. A compiler of other people's figures is **secondary**, even when everyone quotes it.

## Macro and policy

| Figure | Page | Class | Trap |
| --- | --- | --- | --- |
| Broad dollar index | [FRED DTWEXBGS](https://fred.stlouisfed.org/series/DTWEXBGS), from the [Federal Reserve H.10](https://www.federalreserve.gov/Releases/h10/default.htm) | Primary data | Daily values, released once a week on Mondays for the previous business week. It is not the DXY futures index. |
| Fed balance sheet | [Federal Reserve H.4.1](https://federalreserve.gov/releases/h41) | Primary | Released on Thursdays, generally at 4:30 p.m. Eastern. FRED copies mix millions and billions. |
| Futures positioning | [CFTC Commitments of Traders](https://www.cftc.gov/MarketReports/CommitmentsOfTraders/index.htm) | Primary | Twice a week [since 16-12-2026](https://www.cftc.gov/PressRoom/PressReleases/9336-26): Monday positions on Wednesday, Wednesday positions on Friday, both at 3:30 p.m. Eastern. Older guides describe one weekly report. |

## Funds and stablecoins

| Figure | Page | Class | Trap |
| --- | --- | --- | --- |
| Spot Bitcoin ETF flows by day | [Farside Investors](https://farside.co.uk/btc) | Secondary | US$ millions, outflows in parentheses. A dash is not a zero, and the latest row can be partial. Use each issuer's own fund page for shares outstanding and NAV. |
| USDC reserves and supply | [Circle transparency](https://www.circle.com/transparency) | Primary | Reserve holdings weekly, third-party assurance monthly. |
| USDT circulation | [Tether transparency](https://tether.to/en/transparency/) | Primary | Separate circulating tokens from any authorized but not issued balance. |
| Stablecoin supply across issuers | [DefiLlama API](https://api-docs.defillama.com/llms-free.txt): `https://stablecoins.llama.fi/stablecoincharts/all` | Secondary | Free without a key, and it can return HTTP 429 when rate limited. Bridged copies move supply between chains. |

## Derivatives

| Figure | Page | Class | Trap |
| --- | --- | --- | --- |
| Perpetual funding, Binance | [Funding rate rules](https://www.binance.com/en/support/faq/introduction-to-binance-futures-funding-rates-360033525031), `GET /fapi/v1/fundingInfo` for the current interval | Primary for that venue | The default is every 8 hours, but a contract can be on 4 hours or 1 hour, and can switch to hourly after it hits a cap. |
| Perpetual funding, Hyperliquid | [Funding rules](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/funding) | Primary for that venue | Paid every hour. An hourly rate must be scaled before it is compared with an 8-hour rate. |
| Bitcoin implied volatility | [Deribit DVOL](https://medium.com/deribitofficial/dvol-deribit-implied-volatility-index-72bda8b22ce6) | Primary for that venue | A 30-day annualized figure. Divide by the square root of 365 for a one-day move. Using it for 12 hours assumes a flat term structure. |

## Protocols and tokens

| Figure | Page | Class | Trap |
| --- | --- | --- | --- |
| Fees, revenue, holder revenue | [DefiLlama definitions](https://defillama.com/data-definitions) | Secondary | Fees are what users pay. Revenue is what the protocol keeps. Holder revenue is the part that reaches token holders. Quote the one you mean. |
| Rollup and bridge trust | [ETHBEAT stages](https://ethbeat.org/stages), formerly L2BEAT | Secondary | A stage measures decentralization and trust assumptions. It assumes the code has no bugs. |
| Oracle feeds | [Chainlink: selecting data feeds](https://docs.chain.link/data-feeds/selecting-data-feeds) | Primary for that oracle | Check the feed's risk category, its market hours, the age of the last update, and how many venues trade the asset. |
| Order-book depth | [Kaiko market depth](https://docs.kaiko.com/rest-api/cefi-spot-market-data/order-book-aggregations/market-depth-snapshot) | Secondary | Kaiko counts volume within x% of the best bid and best ask. Other providers measure from the mid, so two "2% depth" figures can differ. |
| Supply, holders, admin keys | The token contract on the chain's own explorer | Primary | Labels on wallets are the explorer's opinion. |
| Votes and schedules | The project's governance portal, then the on-chain execution | Primary | An approved vote is not live until it executes. |

## Before a figure governs a conclusion

1. Open the page. A search snippet is a lead.
2. Save the response and build a receipt: see [the freeze example](../examples/freeze-receipt.md).
3. Record the observation time, the capture time, the unit, and the window.
4. If the page cannot be opened, the figure is UNKNOWN.
