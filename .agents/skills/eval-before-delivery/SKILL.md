---
name: eval-before-delivery
description: Grades a finished crypto research packet with machine checks and an independent read before anyone relies on it. Use when a brief or packet is about to be delivered. Research only.
---

# Eval before delivery

Lane: Chief of Crypto (`chief`)

Grade the packet before the operator sees a brief.

## Procedure

1. Run the machine checks on every record. In a clone of this repository, use `npm run check:specialist -- <lane> <file.json>`. Without a clone or a shell, apply the same rules by hand from [docs/EVAL.md](../../../docs/EVAL.md) and say that you did.
2. Walk the manual checks in the same file: authority, allocation, fact-kind, scenario-sum and horizons, scout-state, risk-isolation, fail-intact, and source-freeze. A mechanical PASS leaves these open.
3. Pick the three claims the answer depends on most. Reopen each source and compare the figure, the unit, and the date.
4. Optionally send the packet (rationale stripped for Risk) to a second model with EVAL.md.
5. If a check fails, repair once with targeted evidence, or withhold. Do not deliver a buy over FAIL.

## Record

Exit code 0 is a mechanical PASS, 1 is a FAIL with a path and a rule, 2 is unusable input. Delivery stays `UNVERIFIED` in every result.

## Example

"EXAMPLE. `/horizons/2` failed with `probabilities-total-100-with-two-decimals`: 30 + 45 + 24 is 99. The lane recomputed the row. The figure was never nudged to fit."

## Do not

- Skipping the grader because the thesis felt strong
- Letting the producer model grade its own packet as Risk
- Grading against a subset of the desk machine checks
- Reading a mechanical PASS as proof that the sources are true

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
