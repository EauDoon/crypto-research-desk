# Changelog

All notable changes to this repository are recorded here. The format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and versions follow the [release policy](RELEASE_POLICY.md).

Record user-visible changes under `[Unreleased]` as they merge. A release moves them into a `## [X.Y.Z] - YYYY-MM-DD` section with Added, Changed, Fixed and Security subsections. That version is the `package.json` repository release; the research core in `VERSION` is versioned separately. Releases up to 1.10.0 keep their original headings unchanged. The tags v1.0.0, v1.0.1 and v1.1.0 predate `package.json`, and releases 1.2.0 to 1.10.0 were not tagged. `npm run check:version` checks these rules.

## [Unreleased]

### Added

- `npm run chart:ranges` draws the `Price target range by horizon` chart as one SVG file, with the odds in each zone.
- `npm run horizon:math` takes option volatility at several expiries (`--iv`), option skew (`--wing`), a second volatility (`--versus`) and daily closes (`--closes`). It prints the odds of a touch, realized volatility with and without the largest day, averages, and how often past moves ended outside the same bounds. `--ladder` lists the odds at round prices.
- `docs/SOURCES.md` lists sources for real yields, release dates, releases that are already out and Ether ETF flows, and explains which addresses return an old stored copy to a fetch tool.
- `docs/EVAL.md` records the measured time, tool calls and tokens of a ticker forecast.

### Changed

- A ticker forecast has a fixed order: one evidence lane with three rounds of fetches, one calculation, one risk review. In test runs it took 14% to 66% less time and 24% to 62% fewer tool calls than the version before it. See `docs/EVAL.md`.
- Forecast briefs open with the answer and its largest risk, show the volatility behind each row, separate releases that are already out from events still ahead, and use one sign for each side of each horizon.
- The Chief reads its own spawn file and `AGENTS.md` at the start. It no longer opens the skill files as well, which hold the same text.

### Fixed

- The command line tools, the workbench and the forecast register now say why they refuse a file saved with `>` in Windows PowerShell 5.1 (it is UTF-16) and how to make one they can read. The documented commands save files this way.

## [2.10.0] - 2026-12-23

### Added

- Install the desk as a plugin: `.claude-plugin/` holds the manifest and marketplace entry for all 45 LLM skills.
- `npm run horizon:math` gives a neutral baseline for the four horizons from a price and a volatility.
- `npm run assemble:packet` joins checked lane records into one packet. It refuses a failed lane, a second cutoff, or a review of another cutoff.
- `examples/desk-run/` is a complete invented run, from lane records to an importable packet.
- `docs/SOURCES.md` lists public sources for each lane, with what each one can and cannot show.
- A sample register at `/registry.html?sample` shows scored, disputed and unobserved forecasts, a study, a trial and a follow-up. It keeps its own database, away from your register.
- An empty register now explains its first three steps.
- The route map has a fifth route, asset diligence.
- All pages have a dark theme that follows the system setting.

### Changed

- All 44 lane skills now carry the method, formulas, checks, a worked example and the exact record to return.
- The workbench, register, route map and missing page share one design. Exports sit in one menu, the section links follow your position, and the chart gridlines sit on round prices.
- Dates in the workbench, printed packets and exported briefs read as `20 Aug 2026`. The exact ISO instant stays beside them. Packet, receipt and register file formats are unchanged.
- Browser tests use Playwright 1.66.1, which includes the fix for Firefox pages that crashed under 1.65.1.

- Sealed study scorecards compare each forecast probability with its observed frequency at the selected cutoff. Missing outcomes or conflicting prices for the same close withhold the frequencies.

- Inspect the worksheet and retained source named in a retrospective closure at a chosen cutoff. The register and SQLite CLI flag discrepancies, missing evidence and withdrawals, and let the operator reopen the exact closure they reviewed.

## [2.9.0] - 2026-12-01

- Seal a paired forecast trial before any target closes. The browser and CLI retain reference and challenger roles, flag incompatible closing prices and report the average difference in Brier loss when every pair has comparable evidence.

## [2.8.0] - 2026-12-01

- Set a case's price definition, primary source, optional reserve and evidence deadline while the horizon is open. Dated resolution records show which worksheet supplied the score, what other receipts were considered and whether the retained source file agrees.

## [2.7.0] - 2026-12-01

- Seal a research question, horizon and roster of original forecasts before their targets close. Study scorecards retain that denominator through later registrations and evidence changes. The mean appears only when every member has a score at the selected cutoff.

## [2.6.0] - 2026-12-01

- Read back the prices in retained local quote tapes at a chosen cutoff. The forecast register and CLI list matching source rows, discrepancies and unavailable evidence, and identify the worksheets actually used in scores. Historical views preserve the evidence before and after a correction.

## [2.5.0] - 2026-12-01

- Compare a returned offline backup with an active register. Inspect the common history and the observations or decisions unique to each copy. Apply a reviewed continuation atomically in the browser or SQLite. Older copies and diverging histories remain available for inspection.

## [2.4.0] - 2026-11-30

- The forecast register and CLI now show the mean losses attainable when several cases share one closing price. Each target lists its cases, settled prices and endpoint witnesses. A disagreement between settled prices withholds the shared result. Historical exports from the 2.3 workbench still verify.

## [2.3.0] - 2026-11-30

- The offline register now shows how missing or disputed observations affect the arithmetic of a cohort's mean Brier score. Inspect every included or excluded original horizon, compare the bounds with a fixed uniform forecast, export an audit at a chosen cutoff and replay it against the register to verify its contents.

## [2.2.0] - 2026-11-30

- Register checked successor forecasts from a case's current chain tip. Compare versions at shared absolute targets with matching scenario ranges and independent outcome evidence. Historical views and portable backups retain original cases, reviews and tasks.
- New registrations require every known input and the recorded risk review to be available by the receipt timestamp. Existing archives with a receipt inside the editor's former clock-skew allowance remain inspectable. Comparisons with those inputs withhold deltas.

## [2.1.0] - 2026-11-30

- Reviews now create trackable follow-ups in the offline register. Assign an owner and deadline, record evidence-backed or procedural closure, reopen with a reason, and replay the queue at earlier cutoffs in both the browser and CLI. A later withdrawal flags its affected closure for review.
- Original review sequences identify follow-ups in 2.0 workspaces without rewriting old events. The browser now describes retrospective scorecard changes accurately when a horizon matures without a new observation.

## [2.0.0] - 2026-11-30

- The offline forecast register adds pre-outcome custody, retained observation and source bytes, conflict adjudication, retrospective snapshots, cohort coverage and point-in-time reports. The browser and SQLite CLI can exchange verified backups. See the [workflow and migration notes](docs/FORECAST-REGISTER.md).
- The new register requires custody before a horizon ends and holds conflicting observations until resolved. Existing packet, check receipt and direct scorecard formats retain their original semantics. The exact-byte research core remains at 1.1.0.

- Added offline, receipt-bound horizon resolution and proper scoring of supplied observations. Capture hashing now verifies and reads one file descriptor.

### Changed

- The research route map highlights the selected stage’s handoffs and frames each route for its stage count. Rotated labels stay inside the map and avoid neighboring labels. The desktop inspector sits beside the map, and phone users can jump directly to the selected stage details.

### Added

- Explore four documented research workflows in a local 3D route map. Inspect incoming and outgoing handoffs, open the governing source, share a stage link and export the chosen route as JSON. The printable route reference also works without JavaScript.

### Fixed

- A numeric UTC offset such as `+05:30` was accepted as the packet display timezone, although the schema requires an IANA name. Newer runtimes accept an offset there and older ones reject it, so the same packet could pass one check and fail another. The validator, the browser import and `npm run check:packet` now reject it in every runtime with the existing timezone message, also when the sign is the Unicode minus sign (U+2212). A saved packet that used an offset needs an IANA name such as `Asia/Kolkata` before it imports.

- The unsupported Node message from the server, the build and the tests now says how to switch: `nvm use` reads the pinned `.nvmrc`.

- The first tap on a route-map camera button after a quick horizontal swipe now activates the control, including when Chromium withholds the native click. A vertical swipe still scrolls the page.

- The packet checks hid their pass and warning icons from the accessibility tree without providing an equivalent status. Each check now includes its outcome as screen-reader text.

- Next workbench patch: preserve narrow nonzero return ranges in scenario tables and Markdown exports. Percentages display extra decimal places when two-decimal rounding would flatten the result; if the bounds still cannot be distinguished, use the exact price interval alongside them.

- The dated-source check now shows how many source records pass the publication and capture time checks. It warns when any record lacks valid dates or the packet has no sources.

- Evidence search matches composed and decomposed Unicode equally while retaining accents, literal matching, type filters and original evidence bytes.

- Reject named-pipe JSON inputs without blocking on open. Packet, specialist and freeze tools keep their existing regular-file diagnostics and input limits.

## [1.12.0] - 2026-10-30

This release adds offline checks for workbench packets, freeze receipts against their retained bytes, run and conflict ledgers, and the Chief's accepted research states, and makes `check:specialist` name what is wrong. Packet schema 1, the five read-only specialists, the four forecast horizons, the independent risk gate, the browser storage key and research core 1.1.0 are unchanged. Every new record field is optional, and specialist records, packets, check receipts and packet bundles saved by 1.11.0 still pass, import and verify.

### Added

- Chief records can now carry their accepted research states. The Chief's documented product is one brief and accepted research states, but the chief schema had no field for states, so the named fail mode of a FAIL verdict with `decision_candidate` could only be caught by reading. An optional `states` array records each subject's state with the Risk verdict and delivery disposition it follows, and `check:specialist -- chief` fails a `decision_candidate` under a FAIL or UNKNOWN verdict or a repair or withhold disposition, a blank subject or reason, and a subject given two states, ignoring case, spacing and look-alike letters. Chief records without `states` pass exactly as before.
- `run_ledger` and `conflict_ledger` lanes in `check:specialist`, with schemas and the examples [run-ledger.json](examples/run-ledger.json) and [conflict-ledger.json](examples/conflict-ledger.json). The charter, the Chief and Risk workers and the delivery gate all require both ledgers, but neither had a contract or a check. A run ledger now fails when a mode's required lane is absent (a full scan without Risk, for example), when a required lane never completed and the product is not labelled incomplete, when a row ends before it starts, or, in the staged modes, when Quant started before its inputs finished or Risk started before the lanes it reviews. Repairs and re-runs after Risk still pass. A conflict ledger fails when a resolution contradicts its observations, when a resolved value is not the recorded opened-source value, or when a capture follows the cutoff. Whether that value was really read from the opened page stays manual review.
- Freeze receipts can now be built from, and checked against, the bytes the desk retained. `npm run freeze:receipt -- <capture> --url <URL> --captured-at <time>` computes the sha256 and byte count from the capture file, checks the receipt with the freeze lane and prints it, and refuses an http URL or a time without an offset. Save the receipt with `npm run --silent freeze:receipt -- ... > <file>`, because npm 11, which ships with Node 24, prints its run banner to standard output. `npm run check:specialist -- freeze <receipt> --bytes <capture>` adds a `retained` result of MATCH or MISMATCH for both values once the receipt passes its schema, and a mismatch is a mechanical FAIL. A mistyped or invented hash used to pass the freeze lane, because only the receipt's shape was checked. `source-freeze` stays UNKNOWN: matching bytes do not prove where or when they were captured.
- `npm run check:packet`, an offline checker for the schema-version-1 packets the workbench imports. It applies the browser's own parser, validator and receipt rules without a page: a valid packet prints its `crypto-research-check-receipt.v1` receipt in exactly the format of the browser download (save it with `npm run --silent`), an invalid packet prints the validator's errors and exits 1, a packet bundle must match its own receipt as on import, `--receipt` verifies a saved receipt, and `--require-chart` fails unless the chart gate is open. A desk run on a host without a browser can now confirm its packet before handing it over. [examples/demo-packet.json](examples/demo-packet.json) is the **Load demo** packet as a file.
- Tests that require each validation rule to report its own issue at its own path, in the browser packet validator and in `check:specialist`. Disabling one rule at a time used to leave the suite green for 26 of the validator's 76 checks and 6 of the checker's 13 semantic rules, including the rule that keeps a `deliver` disposition with unresolved unknowns off the chart. Four validator checks still survive because another check rejects the same input first.

### Changed

- The expiry refresh now calls the shared `validationSignature` helper in `web/app-utils.js` instead of rebuilding the same ten-field signature inline, so the helper is the only place that defines what a refresh compares against.
- Ten exports in `web/app-state.js` that nothing reads are now module-private: `setUndoHistory`, `pushUndo`, `canonical`, `reviewSignature`, `clearInvalidMarker` and the five render hooks. The dead imports of `setUndoHistory` and `clearInvalidMarker` are gone from `web/app-render.js` and `web/app-editor.js`. No packet, output or review behaviour changes.

### Fixed

- The worked named-ticker example told readers to use an Example control and an inspector that the workbench does not have. It now points to its run ledger and incomplete Quant packet and the commands that check them.
- `check:specialist` now says what is wrong with a record. A schema error keeps its `path` and `rule` and gains a `detail` object naming the missing or unexpected field, the allowed values, the expected type or format, the pattern or the limit, so a freeze receipt without `bytes` reports `missingProperty: bytes` instead of a bare `required`. An unusable input names its cause on stderr (a file that cannot be opened, a path that is not a regular file, a file over 320 KiB, invalid UTF-8, or the parser's message such as a duplicate key with its character position) instead of one generic line for all of them. Exit codes, the output shape, semantic-rule errors and the rule that local paths are never echoed are unchanged.
- A missing source publication time or review time is reported as `Publication time is UNKNOWN.` or `Review time is UNKNOWN.` in the repair queue, the brief and the repair worksheet. Both used to read `Capture time is UNKNOWN.`, naming a different field from the one to fill. Missing capture times keep their message, and no validity, completeness or chart decision changes. Check receipts and packet bundles saved by 1.11.0 record the old wording, so receipt verification, bundle import and `check:packet` accept exactly that wording at those two fields, and a 1.11.0 draft's receipt or bundle still verifies.
- The live production smoke no longer fails in Firefox when its second page reopens `/` in the same browser context. Production serves `/` with `must-revalidate`, and Firefox reports that revalidation as 304 where Chromium reports the cached 200. Only that navigation accepts a 304; every other navigation still requires 200. The 1.11.0 deployment itself was healthy: Chromium passed the same smoke.

### Security

- The lockfile moves fast-uri, a development-only dependency of Ajv, from 3.1.8 to 3.1.9, which clears the four moderate advisories `npm audit` reported against 3.0.0 to 3.1.8. `npm audit` now reports no vulnerabilities. The browser build never included it.

## [1.11.0] - 2026-10-09

This release records everything merged since 1.10.0 plus its own changes. Packet schema 1, the five read-only specialists, the four forecast horizons, the independent risk gate, the browser storage key and research core 1.1.0 are unchanged.

One stricter rule affects saved data: a packet whose sources differ only by empty query pairs, such as `?a=1` and `?a=1&`, now records one source twice and fails validation. A saved browser draft like that is kept byte for byte as an unreadable draft with download-and-clear recovery; it is never deleted or overwritten. A single URL with an empty pair still validates and keeps its spelling.

### Added

- A portable skill kit around the frozen core: 44 per-lane skills with the [skill catalogue](docs/SKILLS.md), six worker spawn files, one cross-host [STAND-UP.md](STAND-UP.md), the [eval bar](docs/EVAL.md), the [roadmap](docs/ROADMAP.md), the [skill-adding guide](docs/ADDING-SKILLS.md) and worked examples (#19 and the commits before it).
- Seven specialist JSON Schemas, including source freeze receipts.
- `npm run check:specialist`, an offline checker for specialist records built on Ajv, a development-only dependency (#60).
- Tests that keep the skill pack, its catalogue, the worker spawn files and every relative Markdown link consistent (#35, #36, #45, #46), and that fail when a rendered button has no listener (#44).
- `--help` and `--version` on `check:specialist` and the preview server, which print the lanes and exit codes or both release versions.
- `npm run check:version`, run inside `npm run check`, which keeps `package.json`, both lockfile version fields, `VERSION` and this changelog in agreement.
- A release-check workflow that verifies `vX.Y.Z` and `core-vX.Y.Z` tags, and a production-smoke workflow that runs the live Chromium and Firefox smoke after each Vercel Production deployment.
- Dependabot proposals for npm and GitHub Actions updates, merged only after review.
- [examples/freeze-receipt.json](examples/freeze-receipt.json), a freeze receipt the checker accepts. Every JSON example and packet-shape snippet is now validated in `npm test`.
- Issue and pull request templates with a private vulnerability contact link (#30), CODEOWNERS for the frozen charter (#25), and a README quick start and badges (#22, #27, #33).

### Changed

- The workbench is split into focused modules behind the `app.js` and `packet.js` entry points (#26). One dependency-ordered list now drives the build order, the manifest checks and the syntax check, which covers every shipped and test module, including the live smoke. Deriving the build order from that list left the built artifact byte-identical.
- Skill procedures were tightened: delivery is graded against all eight desk checks (#34), routing covers every charter mode (#37), the delivery gate requires the run ledger (#38), and a confirmed liquidity absence scores FAIL (#39).
- Hashed split assets are served with immutable caching (#60).
- Every browser spec shares one harness that fails on runtime errors, console warnings or errors and external requests, and applies one accessibility bar: WCAG 2.0, 2.1 and 2.2 A and AA, plus Label in Name. `BROWSER_TEST_PORT` runs the suite while another server holds port 4173.
- CI keeps an uncancelled verdict for every main commit, keeps Playwright traces when a browser check fails, and can be started by hand. Action pins name exact versions (#23).
- The changelog follows Keep a Changelog from this release; earlier headings are unchanged.
- The packet guide and security policy describe the validation rules from #48 to #59; the contributor guide and pull request template list the real gates, including the browser suite; the security policy lists supported versions; the release policy defines the tag scheme.

### Fixed

- Parsing a wide object no longer freezes the page for seconds: duplicate keys that are equal under NFC (#56) are now found in linear time.
- One source can no longer be recorded twice through NFC-equivalent Unicode (#55), reordered query parameters (#48), raw versus percent-encoded non-separators (#59), or empty query pairs.
- Text and source URLs reject Unicode noncharacters (#57) and line separators (#50), source URLs reject percent-encoded controls (#51), and source hosts that mix Latin, Cyrillic or Greek letters are rejected (#58).
- Self-review aliases are compared after Cyrillic and Greek lookalike folding (#52), recorded timestamps are compared by instant (#54), and reorder-insensitive lists are compared as multisets (#20, #49).
- Every download handler reports its own failure (#47), the monitoring worksheet button reaches its exporter (#42), the saved-draft recovery button follows the state it controls (#43), closing the editor restores focus (#40), the sequence helpers return the value their staleness guards compare (#41), and partial reviews clear on every research renewal (#18).
- Startup reports unreadable browser storage and an unreadable saved draft as different failures, and no longer logs two false console warnings.
- The source edit and citation buttons, source links and the brand link include their visible label in the accessible name (WCAG 2.5.3), and source excerpt toggles keep a 24 px target (WCAG 2.5.8).
- Check receipts, pinned baselines and packet bundles are named `(YYYY-MM-DD)SYMBOL suffix` from the packet they contain, like every other export.
- The Firefox navigation race (microsoft/playwright#42183) is contained in isolated-context tests and in the live smoke, and its recovery now requires every hashed asset of the build. The startup probe of a loaded page retries for up to three seconds on a busy machine instead of failing on one slow read.

### Security

- Spreadsheet exports neutralize formula prefixes written with compatibility lookalike characters (#53).

## Workbench 1.10.0 (10-09-2026)

- Compare sources and review assertions by identity and retain a pinned session baseline.
- Edit evidence directly, select submitted review coverage, inspect host concentration and export full evidence CSV.
- Verify saved receipt claims and round-trip integrity-checked packet bundles.
- Prepare gated manual monitoring worksheets and renew research without carrying old probabilities or clearance.
- Preserve packet schema 1, five specialist functions, independent review, local-only storage scope, and research core 1.1.0.


## Workbench 1.9.0 (09-09-2026)

- Add actionable repairs, literal evidence search, cutoff-age and submitted-review coverage audit.
- Add gated horizon comparisons, spreadsheet-safe scenario CSV, and isolated reference sensitivity.
- Add validated revision comparison and ten-step memory-only undo that resets review.
- Add rationale-separated incomplete risk handoffs and reproducible SHA-256 check receipts.
- Preserve schema version 1 and research core 1.1.0, including all five specialists and independent risk requirements.


## 1.8.1, 30-08-2026

- Accepted safely normalized internationalized top-level domains in public HTTPS evidence links.

## 1.8.0, 30-08-2026

- Added drag-and-drop JSON import through the existing strict local packet-validation path.

## 1.7.0, 30-08-2026

- Added a local raw-JSON copy action while retaining the portable JSON download.
- Aligned release, deployment, and security guidance with authorized Vercel Git builds and automatic production promotion.

## 1.6.6, 29-08-2026

- Rejected negative zero before JSON serialization can erase its sign from scenario records.
- Kept packet acceptance, rendering, and import feedback on one decision-time cutoff.
- Preserved keyboard focus when expiry withdraws a focused forecast chart.

## 1.6.5, 29-08-2026

- Kept decision-time validation, charts, and horizon labels on one cutoff instant, including expiry detected during horizon navigation.
- Prevented delayed file reads and open editors from replacing one another's in-memory packet.
- Rejected invisible Unicode formatting, carriage returns, and line breaks that editor controls cannot preserve exactly.
- Kept export filename dates aligned with the packet's recorded cutoff across UTC boundaries.
- Made the live deployment gate compare the manifest bytes and verify cache and MIME headers for every public artifact.

## 1.6.4, 29-08-2026

- Kept formatted near-limit JSON exports re-importable with a separate 320 KiB input envelope while retaining the 256 KiB semantic packet and browser-storage cap.

## 1.6.3, 29-08-2026

- Restored the visible browser-retention state when saved-draft deletion fails, and covered complete storage denial at startup.

## 1.6.2, 29-08-2026

- Prevented the fail-closed startup shell from shifting visible content when the application module arrives, with a measured Chromium regression gate.
- Kept ignored drafts, test output, dependencies, and private local files out of Vercel CLI deployment uploads.

## 1.6.1, 29-08-2026

- Kept nested scenario controls comfortably wide on 320-pixel phone layouts without changing the desktop editor.
- Made the live deployment gate enforce the complete shared security-header contract plus manifest, asset, and 404 cache and MIME behavior.

## 1.6.0, 29-08-2026

- Locked saving and clearing after cross-tab draft changes so one tab cannot overwrite another tab's newer browser value.

## 1.5.0, 29-08-2026

- Locked browser saving when an unreadable draft is detected and added a raw-download recovery action before confirmed deletion.

## 1.4.0, 29-08-2026

- Added structured four-horizon scenario editing with derived contiguous intervals, so routine packet creation no longer requires raw JSON.

## 1.3.0, 29-08-2026

- Added structured method and dated-source editing so routine packet preparation no longer requires manipulating those fields as raw JSON.

## 1.2.1, 29-08-2026

- Added a separate Chromium/Firefox production smoke that compares the live canonical manifest with the reviewed build and verifies deployment headers, public-file boundaries, accessibility, and the local-only packet workflow.

## 1.2.0, 29-08-2026

- Separated the workbench release identity from the unchanged 1.1.0 research core and added both versions to exact canonical build manifests.
- Enforced Node 24, fatal UTF-8 build inputs, raw-byte artifact digests, and immutable verified preview snapshots.
- Made publication recovery-safe with an exclusive build lock, staged verification, rollback coverage, and fail-closed preservation of interrupted-build evidence.
- Added a CI build using the exact production dependency boundary and made whitespace validation cover the complete final tree.
- Made decision-facing timestamps unambiguous across daylight-saving folds, rejected unknown offsets and special-use source namespaces, and strengthened the preparer/reviewer consistency check.
- Kept short-height navigation reachable, tied horizontal-scroll cues to measured overflow, and exposed evidence records as named heading sections.

- Hardened packet ingestion against malformed UTF-8, ill-formed Unicode, reserved example and listed local/test-only source hosts, and Markdown block injection.
- Enforced separate research and review saves for pending as well as final reviews, including safe reset of partial review data.
- Kept editor actions reachable on small screens, opened full JSON at the beginning, clarified chart boundaries, and exposed source hostnames and horizontal-scroll cues.
- Added production Vercel configuration parity checks and made the browser-test command build its own verified artifact.
- Added a static browser workbench for named-ticker research packets, with JSON import/edit/export, Markdown briefs, and printable forecast charts.
- Added strict packet validation, exact percentage totals, timestamp and evidence checks, explicit unknowns, and manual review assertions.
- Added opt-in local drafts, safe errors, keyboard navigation, mobile layouts, and automated browser/accessibility checks.
- Added deterministic hashed builds, a restricted local preview server, Vercel configuration, and a GitHub quality workflow.
- Added packet, privacy, deployment, and recovery documentation. Preserved the version 1.1.0 research core and original assets.
- Production publication and deployment remain separate release actions.

## 1.1.0, 27-08-2026

- Added local SVG hero and research-flow graphics.
- Reworked the README for faster scanning, clearer roles, and tighter navigation.
- Added exact presentation-asset verification.
- Kept the research core and execution boundary unchanged.

## 1.0.1, 27-08-2026

- Added an LF checkout policy so exact-byte verification passes on Windows when `core.autocrlf=true`.

## 1.0.0, 27-08-2026

- Published the accepted Revision Three research core.
- Defined one Chief of Crypto and five read-only specialist functions.
- Required independent risk review for actionable and portfolio-level conclusions.
- Added fixed 12-hour, 24-hour, 3-day, and 7-day named-ticker forecast horizons.
- Added fail-closed authority, evidence, conflict, source, and state controls.
- Added an exact core-file verifier and local regression tests.

[Unreleased]: https://github.com/EauDoon/crypto-research-desk/compare/v1.12.0...HEAD
[1.12.0]: https://github.com/EauDoon/crypto-research-desk/compare/v1.11.0...v1.12.0
[1.11.0]: https://github.com/EauDoon/crypto-research-desk/compare/v1.1.0...v1.11.0
