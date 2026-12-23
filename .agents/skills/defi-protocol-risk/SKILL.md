---
name: defi-protocol-risk
description: Reviews a DeFi protocol, vault, bridge or stablecoin for contract, oracle, custody, liquidity and depeg risk from public evidence. Use on is this vault safe, protocol due diligence, or a yield that looks too high. Research only.
---

# DeFi protocol risk

Lane: Fundamentals & on-chain (`fundamental_onchain`)

Contract, oracle, bridge, custody, liquidity, depeg, concentration.

## Procedure

1. List applicable risks only: contract, oracle, bridge, custody, liquidity, depeg, concentration, governance, operational.
2. Contract: is it upgradeable, who holds the key, what is the delay, and does the audited commit match the deployed code? An audit covers one commit and one scope.
3. Oracle: which source, how many venues feed it, how old may a price be, and what happens to the market when the feed stops or is wrong.
4. Bridge and rollup: who can sign or upgrade, and how long a user has to leave. A decentralization stage rating measures trust assumptions. It does not certify the code.
5. Exit: share of lent assets already borrowed, withdrawal queue length, and depth of the exit pair. At full utilization, lenders wait.
6. Depeg: what a holder can redeem, with whom, at what minimum, and how fast. Market price and redemption value are two facts.
7. Name the source of any unusual yield in one sentence. If you cannot, the yield source is unknown and that is the finding.
8. Never omit a material applicable risk. Mark unavailable data unknown.
9. Do not run exploits, request admin keys, or connect a wallet to 'check' a contract.

## Record

One entry in `risks` for each material risk, written as: mechanism, who controls it, what would show it failing. Holes go in `unknowns`.

## Example

```json
{
  "risks": [
    "EXAMPLE. Oracle: one feed prices the collateral and the market accepts a price up to 24 hours old. A stale price in a fast fall would let bad debt form. Watch the feed's last update time."
  ],
  "unknowns": [
    "EXAMPLE. The audit names commit 4f1c, and the deployed bytecode has not been matched to it."
  ]
}
```

## Do not

- Wallet connect to 'verify' a vault
- Skipping oracle risk on an isolated-lending name
- Treating 'audited' as a result without its scope and commit

## Authority

Research, monitoring, and written analysis only. No orders, wallets, credentials, or external financial action.
