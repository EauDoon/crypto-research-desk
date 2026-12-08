<p align="center"><img src=".github/assets/banner.svg" alt="Crypto Research Desk. Research-only crypto market intelligence: five specialist functions build one forecast packet and an independent risk gate reviews it. The browser workbench inspects, edits, reviews and exports packets, and starts on a synthetic DEMO packet. Shown as five pillars feeding one packet that rises through a gate ring." width="100%"></p>

# Crypto Research Desk

[![build](https://img.shields.io/github/actions/workflow/status/EauDoon/crypto-research-desk/ci.yml?branch=main)](https://github.com/EauDoon/crypto-research-desk/actions)
[![license](https://img.shields.io/github/license/EauDoon/crypto-research-desk)](https://github.com/EauDoon/crypto-research-desk/blob/main/LICENSE)
[![last commit](https://img.shields.io/github/last-commit/EauDoon/crypto-research-desk)](https://github.com/EauDoon/crypto-research-desk)
[![version](https://img.shields.io/github/package-json/v/EauDoon/crypto-research-desk?label=version)](https://github.com/EauDoon/crypto-research-desk/blob/main/CHANGELOG.md)

Prepare a crypto research brief, track what its forecast said, and compare it with later observations. The browser workbench opens with a **synthetic DEMO**, not live prices or a trading account. There is no trade execution.

## Quick start

**To set up the research team in your assistant, copy this:**

```text
Help me set up https://github.com/EauDoon/crypto-research-desk. Read
STAND-UP.md and the frozen AGENTS.md charter. Before saving, adapt the
setup to this workspace's instruction format and available tools, not the
charter itself. Use the desk for a requested crypto market scan, ticker
forecast or independent risk review. Skip simple definitions and unrelated
questions. If automatic selection isn't supported, I'll say “use Crypto
Research Desk.” Keep it research-only: no trading or account connections.
If independent review isn't available, disclose that; don't claim it ran.
```

**To try the workbench without an assistant:** use Node 24.x. From the repo root:

```sh
npm ci --ignore-scripts
npm run dev
```

Open the local URL printed by the server (usually `http://127.0.0.1:4173`). Inspect the DEMO, or choose **New packet** for a blank one. **Explore research routes** opens the [route atlas](web/atlas.html). For a built preview, run `npm run build`, then `npm run preview`.

## Who does what?

| Role | Job |
| --- | --- |
| Chief of Crypto | Define the question and cutoff, resolve disagreements, and deliver one brief. Not a sixth specialist. |
| Market Regime | Check liquidity, flows, derivatives and market breadth. |
| Fundamentals & On-chain | Check token mechanics, value capture and protocol evidence. |
| Opportunity Scout | Find candidates and suggest research states; the Chief accepts or rejects them. |
| Quant Portfolio | Recompute scenarios and comparisons from frozen inputs. |
| Independent Risk | Challenge the evidence without the producers' rationale. Return PASS, WARN, FAIL or UNKNOWN. |

Use only the roles the question needs. Material forecasts, opportunities and portfolio conclusions require independent risk review. A named-ticker forecast keeps separate probabilities for 12 hours, 24 hours, 3 days and 7 days. Missing data stays unknown. A recorded review is self-reported, not proof of the reviewer's independence.

## Check a packet

```sh
npm run check:packet -- examples/demo-packet.json
```

The result checks the packet's structure, not its forecast accuracy. Review the sources and cutoff before relying on a number. Export the packet to retain it. The [forecast register](docs/FORECAST-REGISTER.md) explains how to record outcomes and resolve disagreements without rewriting the original forecast.

[Frozen research charter](AGENTS.md) · [Host setup](STAND-UP.md) · [Workbench guide](docs/WORKBENCH.md) · [Skill catalog](docs/SKILLS.md) · [MIT License](LICENSE)
