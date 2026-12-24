<p align="center"><img src=".github/assets/banner.svg" alt="Crypto Research Desk. Research-only crypto market intelligence: five specialist functions build one forecast packet and an independent risk gate reviews it. The browser workbench inspects, edits, reviews and exports packets, and starts on a synthetic DEMO packet. Shown as five pillars feeding one packet that rises through a gate ring." width="100%"></p>

# Crypto Research Desk

[![build](https://img.shields.io/github/actions/workflow/status/EauDoon/crypto-research-desk/ci.yml?branch=main)](https://github.com/EauDoon/crypto-research-desk/actions)
[![license](https://img.shields.io/github/license/EauDoon/crypto-research-desk)](https://github.com/EauDoon/crypto-research-desk/blob/main/LICENSE)
[![last commit](https://img.shields.io/github/last-commit/EauDoon/crypto-research-desk)](https://github.com/EauDoon/crypto-research-desk)
[![version](https://img.shields.io/github/package-json/v/EauDoon/crypto-research-desk?label=version)](https://github.com/EauDoon/crypto-research-desk/blob/main/CHANGELOG.md)

Prepare a crypto research brief, track what its forecast said, and compare it with later observations. The browser workbench opens with a **synthetic DEMO**, not live prices or a trading account. There is no trade execution.

## Quick start

**In Claude Code, install the plugin.** It adds the Chief's skills and the five read-only specialists:

```text
/plugin install crypto-research-desk --marketplace EauDoon/crypto-research-desk
```

Then ask in plain words: "Give me a four-horizon forecast for ETH as of now, and have Risk challenge it."

**In any other assistant, copy this:**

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

**To see the workbench now,** open [crypto-research-desk.vercel.app](https://crypto-research-desk.vercel.app). It starts on the DEMO and keeps your packets in your browser.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/workbench-dark.png">
  <img src=".github/assets/workbench-light.png" width="100%" alt="The research workspace with the fictional DEMO packet: the reference price, a chart of bear ceilings and bull floors for four horizons, and the packet structure checks.">
</picture>

To run it yourself, use Node 24.x. From the repo root:

```sh
npm ci --ignore-scripts
npm run dev
```

Open the local URL printed by the server (usually `http://127.0.0.1:4173`). Inspect the DEMO, or choose **New packet** for a blank one. **Routes** opens the [route map](web/atlas.html) and **Register** opens the forecast register. A [sample register](https://crypto-research-desk.vercel.app/registry.html?sample) shows scored, disputed and unobserved forecasts, all fictional. For a built preview, run `npm run build`, then `npm run preview`.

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

## From lane records to a chart

Every specialist returns a small JSON record. These commands check the records, join them and open the result. They run offline once `npm ci --ignore-scripts` has installed the checker.

| Command | What it does |
| --- | --- |
| `npm run horizon:math -- --price 100 --vol 60 --cutoff 2026-09-10T12:00:00Z --table` | Gives a neutral baseline for 12 hours, 24 hours, 3 days and 7 days from a price and a volatility |
| `npm run horizon:math -- --help` | Lists the inputs for a live forecast: option volatility at several expiries, option skew, daily closes and a ladder of round prices |
| `npm run chart:ranges -- --help` | Draws the `Price target range by horizon` chart as one SVG file for light and dark pages |
| `npm run check:specialist -- quant_portfolio examples/desk-run/quant.json` | Checks one lane record: schema, dates, sums and sources |
| `npm run assemble:packet -- --help` | Joins checked records into one packet, and refuses a failed lane or a second cutoff |
| `npm run check:packet -- examples/demo-packet.json` | Checks a finished packet and lists every gap |

[examples/desk-run](examples/desk-run/README.md) is a complete invented run you can assemble and import into the workbench.

A check covers the structure of a packet. It says nothing about forecast accuracy, so review the sources and the cutoff before you rely on a number. The [forecast register](docs/FORECAST-REGISTER.md) records what happened afterwards without rewriting the original forecast.

[Frozen research charter](AGENTS.md) · [Host setup](STAND-UP.md) · [Workbench guide](docs/WORKBENCH.md) · [Skill catalog](docs/SKILLS.md) · [Source guide](docs/SOURCES.md) · [MIT License](LICENSE)
