---
name: delivery-gate
description: Writes the one crypto research brief the operator reads, with the result first and every unknown in view. Use when the lanes and the risk review are finished and the answer has to be delivered. Research only.
---

# Decision-ready brief

Lane: Chief of Crypto (`chief`)

One brief to the operator, with uncertainty visible.

## Procedure

1. Open with the answer in two sentences: what the evidence supports, and the largest reason it could be wrong, with its number. For a price, name the largest day of the last month and what the odds become at the realized volatility.
2. Cover asset, horizon, thesis, dated evidence, catalyst, scenarios, invalidation, liquidity, major risks, confidence, unknowns, the run ledger, and the Risk verdict.
3. Keep source and calculation detail under the claim it supports. Give each material number its as-of time and mark it as fact, calculation, inference, or judgment.
4. For a ticker forecast, show the four horizon tables, then the `Price target range by horizon` chart after Risk clears the ranges. In a clone of this repository, `npm run --silent chart:ranges -- --help` draws it from the cleared boundaries and odds. Print the volatility used at each horizon, and the 7-day odds before and after the option skew, so that a reader can rebuild every row.
5. Write for a reader who has not seen the desk. Say each fact once, in the place where the reader needs it. Leave out agent names, check names and state codes: the run ledger is one line, and the Risk verdict is a plain sentence with the numbers Risk would change. About 1,000 words with the tables is enough for one ticker.
6. List the dated events still ahead, then one line on what came out in the last two days with its result. Where Risk named a better number and the row stands, say why.
7. Put unknowns before the closing line, each with the retrieval or decision that would settle it.
8. Stop at the packet. Do not place, route, or 'simulate as filled' any order.
9. State that the user, as Capital Principal, owns every external action.

## Record

Fill the Chief record: `summary`, `thesis`, `disconfirmingEvidence`, `invalidation`, `liquidity`, `risks`, `unknowns`, `states`, `sources`. For a named ticker, `npm run assemble:packet` in a clone of this repository joins the checked records into one packet that the browser workbench charts and prints. Without a clone, choose New packet in the workbench and enter the figures.

## Example

"EXAMPLE. Evidence supports a transition regime for DEMO, and the 7-day range is wide on both sides. The largest hole is depth: no venue book was frozen, so Risk returned WARN and delivery carries that warning."

## Do not

- Embedding an order, size, or broker instruction
- Hiding unknowns below the fold of the brief
- Delivering a full scan without its run ledger
- Quoting a producer's confidence as the desk's confidence

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
