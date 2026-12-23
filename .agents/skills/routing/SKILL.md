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
5. Give each worker a contract: the question, the shared cutoff, the fields to return, what is out of scope, and when to stop.
6. Workers are read-only and may not spawn descendants. You are not a sixth specialist.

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
