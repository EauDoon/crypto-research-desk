---
name: ledger-hygiene
description: Records which research lanes ran, on which model and effort, when, and how each one ended. Use when a multi-agent crypto research run starts, repairs or finishes. Research only.
---

# Run ledger

Lane: Chief of Crypto (`chief`)

Every worker appears with model, effort, task, and terminal state.

## Procedure

1. For each lane that ran, record: agent id, model, effort, task, start, end, terminal state.
2. Take start and end from the host's own record of the run. If the host does not report them, say so in `unknowns`. Never reconstruct a time.
3. Check the order. Quant starts after the producer lanes it reads have ended. Risk starts after the last producer it reviews.
4. A repair is a new row. Keep the failed row.
5. If a required lane did not run, stop and label the product incomplete.
6. Do not invent a completed worker. Skipped is a real state.

## Record

The `run_ledger` lane checks required lanes, order, and times. `failed`, `skipped`, or `cancelled` on a required lane needs `incomplete: true`.

## Example

```json run_ledger
{
  "mode": "focused_asset",
  "incomplete": false,
  "workers": [
    {
      "agent": "fundamental_onchain",
      "model": "example-model",
      "effort": "high",
      "task": "EXAMPLE. Underwrite DEMO value capture at the shared cutoff.",
      "state": "failed",
      "startedAt": "2026-09-10T12:00:00Z",
      "endedAt": "2026-09-10T12:04:00Z"
    },
    {
      "agent": "fundamental_onchain",
      "model": "example-model",
      "effort": "high",
      "task": "EXAMPLE. Rerun after the explorer timed out.",
      "state": "completed",
      "startedAt": "2026-09-10T12:05:00Z",
      "endedAt": "2026-09-10T12:19:00Z"
    }
  ]
}
```

## Do not

- Omitting Risk from a full-scan ledger
- Marking a skipped lane as done
- Deleting a failed row after the repair succeeds

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
