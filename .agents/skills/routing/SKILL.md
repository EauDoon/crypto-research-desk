---
name: routing
description: Picks the run mode and the fewest research lanes that can answer a crypto question, and locks cutoff, universe and mandate gaps first. Use when a crypto research request arrives and nothing has been assigned yet. Research only.
---

# Smallest useful set

Lane: Chief of Crypto (`chief`)

Assign only the lanes that add a distinct result.

## Procedure

1. Write the question as one sentence that evidence could answer. Lock the data cutoff, universe, exclusions, and mandate gaps before spawning anyone.
2. Pick one mode: `full_scan` (whole market), `focused_asset` (one asset, no price odds), `ticker_forecast` (price odds for one ticker), `opportunity_hunt` (find candidates), `monitoring_update` (recheck stated triggers), or `risk_review` (challenge an existing packet). Do not default to a full five-lane scan. If a request matches none of them, or matches two, name the one mode that answers it and say why before spawning anyone.
3. Assign the lanes that mode requires. `full_scan` needs all five. `ticker_forecast` needs market_regime, quant_portfolio, risk_officer. `focused_asset` needs fundamental_onchain. `opportunity_hunt` needs opportunity_scout and risk_officer. `risk_review` needs risk_officer.
4. Add a lane only when you can name the claim it would change. Never omit Independent Risk from a material opportunity, forecast, or portfolio conclusion.
5. Give each worker a short contract, about 100 words: the question, the shared cutoff, the inputs by file path, anything this run adds or leaves out, and when to stop. Its spawn file already holds its procedure, its fields and its limits. Do not write them out again and do not ask for JSON unless the operator wants a packet to import. Every item you add to its list costs minutes, so add one at most, and only for something the question names.
6. Workers are read-only and may not spawn descendants. You are not a sixth specialist.

Ticker forecast, in order:

1. Spawn `market_regime` with the question and the clock, as UTC time and as Unix seconds: it has no shell to read one, and its addresses need both. It is the only evidence lane, so it reads the price last and returns the cutoff.
2. Save its packet to a file. In a clone of this repository, run `npm run --silent horizon:math -- --price <P> --cutoff <T> --iv <hours to expiry>=<vol> --iv <hours>=<vol> --iv <hours>=<vol> --wing <put strike>=<vol> --wing <call strike>=<vol> --closes <packet file> --ladder --table`. It interpolates the volatility, tests it against the daily closes, names the largest day, and prints the odds at round prices and with the option skew, so no script needs to be written. Use `--vol` in place of `--iv` when no options are listed.
3. Spawn `quant_portfolio` with the paths of the regime packet and that output. It picks the boundaries and the adjustments and writes the signs.
4. Run `horizon:math` again with the final `--bounds`. Its rows at the realized volatility are the sensitivity table. Read every sign against the sign test in the Quant record, and repair a miss now: a miss that reaches Risk costs a second review.
5. Spawn `risk_officer` with the numbers, signs, sources, unknowns and ledger, without the rationale. When the host can run a lane in the background, start it that way and use the wait: draw the chart and write the brief from the same numbers.
6. Apply Risk's repairs to the brief, add its verdict and its strongest objection, and deliver. Spawn it again only when the verdict is FAIL and a repair changed a number, a date or a sign.

You collect no evidence in this mode. Open a page only to settle a conflict between two lanes, or a finding of Risk that you doubt.

## Record

Open the run ledger now with `question`, `mode`, `cutoff` and `incomplete`, then add one row for each lane as it ends. The `run_ledger` check fails when a required lane is missing.

## Example

"Is ETH going to 10k this week, and what could go wrong with the restaking stuff?" matches two modes. It is a `ticker_forecast`, because the answer is price odds. Restaking risk becomes one question for `fundamental_onchain`, added because it could change the bear scenario.

## Do not

- Forcing all five lanes into a narrow ticker question
- Skipping Risk to save a turn
- Inventing a coordinator subagent
- Starting retrieval before the cutoff is written down

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
