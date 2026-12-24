# Contributing

Contributions should preserve the research-only authority boundary and the independent risk gate.

## Growing the agent team

This repository is a stand-up kit. Prefer a new **skill** over a sixth specialist.

1. Read [docs/ADDING-SKILLS.md](docs/ADDING-SKILLS.md).
2. Add `.agents/skills/<skill-id>/SKILL.md` with procedure and fail-modes.
3. Attach the skill to exactly one lane.
4. Add a pass/fail line in [docs/EVAL.md](docs/EVAL.md), then run `npm run sync:skills` to update the spawn files and the catalogue.
5. Keep specialists read-only. Never teach orders, wallets, or credentials.
6. Do not add host-specific stand-up files. Host notes belong in [STAND-UP.md](STAND-UP.md).

## Local setup

Use Node 24.x and Python 3.11 or later. Install the pinned test dependencies without lifecycle scripts:

```sh
npm ci --ignore-scripts
```

Run the release-core and workbench checks before opening a pull request:

```sh
python3 -B tools/verify_release.py
python3 -B -m unittest discover -s tests -v
npm run check
npx playwright install chromium firefox
npm run test:browser
```

To check one record without the full suite, use `npm run check:specialist -- <lane> <file.json>` for a specialist record or `npm run check:packet -- <file.json>` for a workbench packet or bundle; both print `--help`.

On Windows, run the two Python commands as `py -B tools/verify_release.py` and `py -B -m unittest discover -s tests -v`. `npm run test:browser` rebuilds `dist/` first, then runs the Chromium and Firefox browser and accessibility suite that CI runs; the browser install is needed once per Playwright version.

### How much to test

This applies to coding agents too. It is here and not in `AGENTS.md`, because that file is part of the frozen research core.

- While you work, run only the tests for what you changed, for example `node --test tests/packet.test.mjs` or `python3 -B -m unittest discover -s tests -p test_release.py`.
- When the change is finished, run the full set above once. CI runs it again on the pull request.
- If a check fails, fix the cause and run only the failed check again.
- Do not run a passing check again when no file has changed since. Do not benchmark, or compare the old and new versions, unless the task asks for it.
- Check as much as you need to when a bug is hard to reproduce or a change is risky. Here that means output contracts, the forecast register, and the risk gate.
- Never skip, weaken or delete a test to get a pass.

Before opening a pull request:

1. Keep every specialist read-only.
2. Preserve source dates, capture times, unknown values, and conflict receipts.
3. Keep named-ticker forecasts on the four required horizons.
4. Do not add extra files under `.codex/agents/` — that set is the verified specialist list.
5. Do not silently rewrite the frozen research core (`AGENTS.md`, the five TOMLs, the umbrella skill).
6. State any change to authority, topology, output contracts, privacy, security, or compatibility.
7. Record user-visible changes under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md). `npm run check` runs `npm run check:version`, which keeps `package.json`, the lockfile, `.claude-plugin/plugin.json`, `VERSION` and the changelog in agreement.

Do not submit secrets, account details, wallet data, private datasets, copied research, paid-source content, or unlicensed assets.
