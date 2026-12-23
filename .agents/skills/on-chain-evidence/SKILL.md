---
name: on-chain-evidence
description: Collects crypto users, fees, flows, staking and exchange balances at a stated block and says what each can prove. Use when a thesis leans on on-chain data, active users, TVL, whale moves or exchange outflows. Research only.
---

# On-chain evidence

Lane: Fundamentals & on-chain (`fundamental_onchain`)

Users, fees, flows, staking, exchange movement, with observation times.

## Procedure

1. Pull users, fees, flows, staking, and exchange movement with observation times. Use a block height or a UTC day that has closed.
2. State what is being counted. Addresses are not people, transactions can be automated, and TVL in dollars moves with price. Report TVL in native units next to dollars.
3. Compare equal windows, and give the previous window beside the current one.
4. Test for manufactured activity: activity that starts with an incentive, clusters of wallets funded by one source, and many transfers of the same size.
5. Treat exchange flows as label-dependent. An unlabelled or newly labelled wallet can create or hide a flow. Name the label provider.
6. Freeze any dynamic input that governs a calculation: values, times, query parameters, hash.
7. If the freeze is unavailable, exclude the figure from the governing conclusion.

## Record

Each reading is a `fact` with `asOf` at the block or day close and the query URL as `source`. What it suggests is a separate `inference`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. TVL 1.20m ETH on 09-09-2026 against 1.31m ETH 30 days earlier (8.4% lower). In dollars it rose 6%, from price alone.",
      "kind": "calculation",
      "source": "https://www.example.org/tvl",
      "asOf": "2026-09-10T00:00:00Z"
    }
  ]
}
```

## Do not

- A 30-day active-user chart with no capture time
- Reading an exchange outflow as proof of buying
- Quoting dollar TVL growth without the price effect

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
