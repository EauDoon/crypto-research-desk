---
name: token-mechanics
description: Maps a crypto token's supply, issuance, burns, holders and rights into who gains and who is diluted. Use on tokenomics, inflation, a burn claim, or what holding a token entitles you to. Research only.
---

# Token mechanics

Lane: Fundamentals & on-chain (`fundamental_onchain`)

Supply, issuance, burns, unlocks, holder concentration, governance.

## Procedure

1. State the asset's economic claim in one sentence: what a holder can receive, redeem, vote on, or only hope for.
2. Map supply, issuance, burns, unlocks, holder concentration, and governance rights. Read supply from the contract or the chain's own node data before any aggregator.
3. Compute net issuance: (minted - burned) over a stated window, annualized, divided by circulating supply at the start of the window.
4. Measure concentration after removing contracts that hold for many people: exchange wallets, bridges, staking, and vesting. Report the top-10 share both ways, and name the label source.
5. List who can change the rules: mint authority, pause, freeze, upgrade, and fee switch. Give the holder of each power and any timelock.
6. Ask who is paid, in what token, and whether that path is observable.

## Record

Rights and powers are `fact` entries with the contract or document as `source`. Net issuance is a `calculation`. Dilution and control problems go in `risks`.

## Example

```json
{
  "facts": [
    {
      "claim": "EXAMPLE. Net issuance: (6.0m minted - 1.5m burned) in 90 days / 400m circulating x 365 / 90 = 4.6% a year.",
      "kind": "calculation",
      "asOf": "2026-09-10T00:00:00Z"
    }
  ],
  "risks": [
    "EXAMPLE. One 3-of-5 multisig can mint without a timelock."
  ]
}
```

## Do not

- Usage-up therefore buy
- Ignoring an unlock cliff inside the research horizon
- Calling a gross burn deflationary without subtracting issuance

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
