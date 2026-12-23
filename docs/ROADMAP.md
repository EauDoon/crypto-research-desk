# Roadmap

This repository stands up a research-only crypto agent team. Do not add a sixth specialist. Do not add execution.

## Done

- Five read-only specialists, a Chief, and an independent risk gate
- Named skills with procedures and fail-modes
- One stand-up file for every host: [STAND-UP.md](../STAND-UP.md)
- Frozen Codex core (`AGENTS.md`, `.codex/agents/*.toml`)
- Packet schemas, eval bars, worker spawn files
- Offline specialist schema, chronology, and arithmetic checker
- Documented manual second-model review procedure (not an automated harness)
- Source-freeze receipts (canonical URL, capturedAt, sha256, bytes)
- Worked ticker, hunt, and independent-risk examples
- Scenario labels that keep the exact interval and add percentage precision when a band is narrow
- Skills with triggers, record shapes and checked examples, and a [primary-source guide](SOURCES.md)
- A complete [example run](../examples/desk-run/README.md) from lane records to chart
- An installable plugin with the Chief skills and the five read-only specialists

## Now

- Run deterministic checks, then complete independent semantic review before delivery
- Freeze every current print or mark it unknown
- Spawn workers from [`.agents/workers/`](../.agents/workers/)
- Grow a skill only when a real FAIL repeats

## Never

- Orders, wallets, credentials, exchange connections, or a trading API
- A sixth specialist
- Averaging conflicts or inventing percentages
