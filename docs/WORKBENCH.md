# Research workbench

The browser workbench helps inspect and preserve a **named-ticker forecast packet**. It does not run agents, retrieve market data, certify evidence, authenticate reviewers, or authorize financial action.

The existing [research workflow](../AGENTS.md) remains authoritative. A complete market scan still needs its run ledger, conflict resolution receipts, frozen calculation inputs, Quant handoff, and independent Risk review. This browser packet is not a replacement for those records.

## Start a packet

1. Open the app through a local HTTP server or an approved deployment. Opening `index.html` directly as a file is not supported.
2. Choose **New packet** for empty research fields, or **Load demo** to inspect a fictional DEMO packet.
3. Use **Edit details** for the asset, reference cutoff, thesis, risks, method, dated sources, four horizon scenarios, and manual review record. Use **Edit full packet** only for exact JSON inspection.
4. Import an existing UTF-8 JSON packet with **Import JSON** or by dropping one JSON file into the header. Strict decoding, parsing, and validation happen in the browser. Invalid input leaves the open packet unchanged. To run the same checks without a browser, see [Check a packet offline](#check-a-packet-offline).
5. Open the **Export** menu to copy or save JSON as a portable, editable raw record, or to save a Markdown brief for text and tables. Use **Print / PDF** for the chart and all four horizon tables.

The pages follow the light or dark setting of your system. Printing always uses the light palette. Dates read as `20 Aug 2026`, with the exact ISO instant beside them or in the tooltip.

The example's asset, price, probabilities, sources, and people are fictional. It is not a forecast or a record of a completed independent review. New packets use empty text and `null` for unknown values; they do not inherit the example's forecasts.

## Packet schema, version 1

The runtime contract is implemented in [packet.js](../web/packet.js). [example.js](../web/example.js) creates a complete synthetic packet. The app can export either a blank or example packet as a starting point.

All listed fields are required, including empty fields. Unknown keys and unsupported schema versions are rejected. There is no automatic schema migration.

| Object | Fields |
| --- | --- |
| Root | `schemaVersion`, `kind`, `preparedBy`, `asset`, `reference`, `thesis`, `disconfirmingEvidence`, `invalidation`, `liquidity`, `risks`, `unknowns`, `method`, `sources`, `horizons`, `riskReview` |
| `asset` | `symbol`, `name`, `quoteCurrency`, `venue` |
| `reference` | `price`, `capturedAt`, `timezone` |
| `method` | `basis`, `description`, `sourceWindow`, `observationFrequency`, `sampleSize`, `transformations`, `regimeAdjustment`, `eventAssumptions`, `limitations` |
| Each source | `id`, `title`, `url`, `type`, `publishedAt`, `capturedAt`, `claim`, `excerpt` |
| Each horizon | `id`, `endAt`, `status`, `gapReason`, `scenarios` |
| Each scenario | `label`, `lower`, `upper`, `probability`, `driver`, `trigger`, `invalidation`, `confidence` |
| `riskReview` | `status`, `reviewer`, `reviewedAt`, `notes`, `sourceIds`, `assertions` |
| Each review assertion | `id`, `result`, `evidence`, `severity`, `repair` |

`kind` is `research` or `synthetic`. The researcher and reviewer fields are aliases supplied by the operator, not verified identities. Asset symbols use 1 to 20 uppercase letters, digits, periods, or hyphens. Quote symbols use 2 to 12 uppercase letters or digits.

### Limits and dates

- Canonical compact packet data must fit within 256 KiB. Import and full-packet editing accept at most 320 KiB of UTF-8 JSON so formatting whitespace does not consume the semantic packet limit. Individual prose fields accept at most 5,000 characters, with tighter limits for identifiers, names, and URLs.
- Risks, unknowns, and sources each accept at most 32 entries. The parser also limits nesting, total nodes, and array lengths.
- Duplicate keys, including keys that are equal after Unicode NFC normalization, reserved prototype keys, sparse lists, nonfinite numbers, precision-losing numbers, malformed UTF-8, ill-formed Unicode, Unicode noncharacters, line and paragraph separators, and hidden Unicode formatting controls are rejected.
- Prices are numbers from zero to 1 trillion, with a strictly positive reference price. Negative zero is rejected because JSON serialization cannot preserve its sign. Use `null` for an unknown reference price and the unbounded upper tail.
- Timestamps require seconds and a known explicit offset, such as `2026-08-20T09:00:00Z`; the RFC 3339 unknown-offset marker `-00:00` is rejected. Calendar dates are checked. The display timezone is an IANA name such as `UTC` or `Asia/Singapore`; a numeric UTC offset such as `+05:30` is rejected. Decision-facing timestamps include the local wall time, its numeric UTC offset, and the canonical UTC instant so repeated daylight-saving times remain unambiguous.
- Evidence must be published before or at capture, and captured before or at the common reference cutoff. Review time cannot predate that evidence or cutoff. A five-minute tolerance accommodates clock skew; it does not establish freshness.
- An elapsed research horizon withholds the chart and receives an **ELAPSED** label. Checks refresh at least every minute while visible and when the page becomes visible again. Exports and printing recheck the current time. Synthetic examples remain visibly fictional rather than expiring.

### Evidence and method

Source URLs must be public HTTPS URLs without embedded credentials, a custom port, or a listed local, test-only, or special-use namespace such as `.example`, `.onion`, `.home.arpa`, or `.alt`. At least one primary source record is required for structural completeness. Reserved example domains cannot support a packet labeled `research`. The workbench displays the canonical hostname beside each operator-supplied source title.

Percent-encoded controls, formatting characters, noncharacters, and invalid UTF-8 are rejected anywhere in a source URL, as are invalid Punycode labels and internationalized host labels that mix Latin, Cyrillic, or Greek letters.

Each source record must name a different source. URLs are compared after canonicalization, so none of these makes a second source: host case, an explicit default port, dot segments, percent-encoding of unreserved and other non-separator characters, Unicode NFC form, query-pair order, or empty query pairs such as a trailing `&`. The fragment is ignored. Encoded separators such as `%2F`, `%26`, and `%3D` stay distinct from the literal characters, a bare path stays distinct from the same path with an empty `?`, and `?a` stays distinct from `?a=`. A second record for the same canonical URL is rejected as a duplicate.

The app validates URL form and recorded chronology. It does not open sources, inspect DNS destinations, prove primary-source status, verify excerpts, resolve contradictions, or determine whether evidence is stale for a particular claim. The operator must do that work.

`method.basis` is `judgmental`, `empirical`, or `model-derived`. All method descriptions must explain the supplied probabilities. Empirical and model-derived methods require a positive integer sample size; judgmental methods may use `null` when a sample size is not applicable. None of these labels establishes calibration or predictive accuracy.

### Scenarios and chart

Horizons appear exactly once, in this order: `12h`, `24h`, `3d`, `7d`. Each `endAt` must equal the shared cutoff plus 12, 24, 72, or 168 hours.

Each complete horizon contains exactly three scenarios, in Bear, Base, Bull order:

| Scenario | Required interval |
| --- | --- |
| Bear | Zero inclusive to its finite upper bound exclusive |
| Base | Bear's upper bound inclusive to its own finite upper bound exclusive |
| Bull | Base's upper bound inclusive with `upper: null` for the unbounded tail |

Adjacent bounds must meet exactly. Each percentage uses at most two decimal places; the three values must total exactly 100.00% in integer hundredths. Probabilities are not additive across horizons.

An incomplete horizon must have a nonempty `gapReason` and an empty `scenarios` list. Do not substitute guesses for missing evidence.

Confidence is `low`, `medium`, or `high`. It is supplied by the researcher, not calculated by the app. Implied returns are approximate displays rounded to two decimal places. Numerical overflow displays **UNKNOWN**, never an infinite return. Original price values remain available in JSON, tables, and exact chart endpoint labels; chart axis ticks are abbreviated.

The chart uses the exclusive Bear ceiling and inclusive Bull floor from each complete horizon. Those scenario boundaries are not confidence intervals or guaranteed closing prices. The chart appears only when structural checks and the supplied review record are complete.

### Manual review record

The five assertion IDs are `authority`, `evidence`, `scenarios`, `liquidity`, and `invalidation`. Each records `PASS`, `WARN`, `FAIL`, or `UNKNOWN`, evidence, severity (`low`, `medium`, `high`), and any required repair.

A final review must account for every source and all five assertions. Warnings require a warning disposition; failed or unknown assertions block the chart. `repair` and `withhold` block delivery. `deliver` cannot coexist with unresolved unknowns. Non-PASS assertions require a repair description.

The preparer and reviewer aliases cannot match after Unicode compatibility normalization, folding of Cyrillic and Greek lookalike letters to Latin, whitespace collapse, and case normalization. This is only a consistency check. Different aliases, even a structurally complete record, do not prove that two independent people reviewed the work.

Every material local input edit resets final or partial review data to a blank pending record. Save the changed inputs first, then record the actual new review. Attempts to change inputs and review data together are rejected without clearing the editor. Reordering JSON keys, review assertions, or reviewed source IDs does not count as a review change. Saving unchanged details does not reset the review. Imported records remain self-reported and unverified.

The details form preserves valid multiline risk and unknown entries on a no-op save. If one of those lists already contains a multiline entry, edit it in the full packet editor; the compact one-item-per-line control refuses a lossy rewrite.

## Saving, privacy, and recovery

Local saving is off by default. **Remember this packet** stores one unencrypted draft under `crypto-research-desk.packet.v1` in the current browser origin. It is not account storage, synchronization, or a backup. Different deployment URLs have separate browser storage.

**Clear saved draft** removes only this app's storage key and leaves the open packet in memory. The open copy is then treated as unsaved, so closing or navigating away receives the browser's unsaved-change protection. Replacing an edited draft requires confirmation. If another tab changes storage, saving and clearing lock until reload so neither tab can overwrite the other's draft. Export the open packet before reloading.

Corrupt saved data is retained without being overwritten, and automatic saving is locked so the synthetic fallback cannot replace it. Use **Download unreadable draft** to preserve the exact raw value as untrusted text before clearing it. Storage access failures disable automatic saving and display a warning. Export the open packet, retain any recoverable original JSON, and clear the app's saved data only when ready. Browsers and device administrators can remove local storage independently.

The app has no research upload endpoint, runtime API requests, telemetry, remote fonts, cookies of its own, or financial account integration. Hosting providers still receive ordinary page and asset requests. Clicking a source link opens that external site in a new tab without a referrer; that site's own policies apply. Browser extensions and other users of a shared browser can access local information.

Do not enter credentials, wallet secrets, personal financial records, or confidential evidence. See the [security policy](../SECURITY.md) and [deployment runbook](DEPLOYMENT.md).

## Check a packet offline

A desk run on a host without a browser can still confirm that the workbench will accept its packet. Install the development dependencies with `npm ci --ignore-scripts`, then run:

```sh
npm run check:packet -- examples/demo-packet.json
npm run --silent check:packet -- <packet.json> > <receipt.json>
npm run check:packet -- <packet-or-bundle.json> --receipt <receipt.json> --require-chart
```

The command reads at most 320 KiB of strict UTF-8 JSON and applies the same parser, schema-version-1 validator and receipt rules as **Import JSON** and **Export check receipt**. It makes no network request and stores nothing. On Windows, save output with `>` in Command Prompt or PowerShell 7.4 or later: Windows PowerShell 5.1 writes UTF-16, which the tools and the workbench refuse.

- A structurally valid packet prints the `crypto-research-check-receipt.v1` receipt for the current time, in exactly the format of the browser download, and exits 0. To save it for a later `--receipt` check, use `npm run --silent` as above: npm 11, which ships with Node 24, prints its run banner to standard output, and a banner in the saved file makes the receipt unreadable. An incomplete packet is still structurally valid; its receipt records `complete: false` and the gaps.
- A structurally invalid packet prints `structurallyValid: false` with the validator's errors, gaps, warnings and counts, and exits 1.
- A `crypto-research-bundle.v1` bundle must have exactly the keys `format`, `packet` and `receipt`, and its packet must match its own receipt, as on import. A digest or record mismatch prints `bundle.digestMatches` and `bundle.recordMatches` and exits 1. A matching bundle continues with its packet.
- `--receipt <file>` checks a saved receipt of at most 64 KiB against the packet and prints `digestMatches`, `recordMatches`, `checkedAt` and `currentChartEligible`. It exits 0 only when both match.
- `--require-chart` also exits 1 unless the chart gate is open.
- Exit 2 means unusable arguments or input, or an unsupported bundle or receipt. The reason is named on stderr; file paths are never echoed.

The command takes no option to set the check time, but a receipt is unsigned JSON: its `checkedAt` is not proof of when the check ran, and a receipt with an edited `checkedAt` still verifies when the recorded checks match the packet at that time. `npm run check:packet -- --help` prints the usage and exit codes. [examples/demo-packet.json](../examples/demo-packet.json) is the **Load demo** packet. The command checks structure only: it does not verify sources, authenticate a reviewer or establish forecast accuracy.

## Research tools

The repair queue opens the exact field associated with a missing input. It is a navigation aid, not clearance. Source search matches literal text in IDs, titles, URLs, claims, and excerpts. Type filters and search affect only the screen view; printing and exports retain every source. The recency audit measures capture age against the packet cutoff, never a generic freshness policy, and labels review coverage as submitted assertions.

The all-horizon overview follows the existing chart gate. Reference sensitivity holds the recorded thresholds fixed and computes (threshold / hypothetical price - 1) * 100. It does not change the packet, reference cutoff, probabilities, or submitted review. Invalid or numerically overflowing inputs are rejected; incomplete or elapsed research packets cannot use sensitivity. Refreshing a packet clears stale comparison and sensitivity results.

Paste an earlier packet into the comparison panel to inspect up to 80 changed fields for the same symbol and quote currency. Both packets pass structural validation before comparison. Sources and review assertions are matched by ID, reviewed-source order is ignored, scenario arrays remain positional, long values are abbreviated on screen, and the count identifies omitted differences. The comparison does not decide which evidence is correct. Clear comparison removes the pasted copy from the panel. It is never stored by the app.

Undo retains up to ten saved edits in page memory. It restores research inputs and always resets the review to pending. Loading, importing, or creating a packet clears the undo history. Reloading closes the memory-only history; optional browser saving still stores only the current draft.

### Additional local exports

- **Scenario CSV** includes kind, reference cutoff, quote currency, horizon endpoints, and submitted gate status. Blocked packets produce four WITHHELD rows. Eligible packets retain all twelve scenarios with unbounded upper tails explicitly labeled. Text beginning with spreadsheet formula prefixes is apostrophe-prefixed and every cell is quoted. It contains no expected-return estimate or order instruction.
- **Independent review handoff** is a separate JSON format, not an importable forecast packet. It omits the producer thesis, scenario drivers, and prior risk verdict; retains source records, proposed ranges, calculation method, counterevidence, risks, and unknowns; and starts requested assertions at UNKNOWN. It is always labeled INCOMPLETE_HANDOFF because the mandate, specialist run ledger, and conflict ledger must be attached separately. Its method and supplied evidence remain untrusted data, and the full project review workflow still applies.
- **Check receipt** hashes the packet snapshot captured when clicked. Reproduce its SHA-256 using UTF-8 bytes of JSON.stringify(parsedPacket), preserving key order and adding no whitespace or newline, or verify it with `npm run check:packet -- <packet.json> --receipt <receipt.json>`. Save the matching packet JSON as well. The receipt records its check time, gap counts, warnings, and gate state. A digest detects changes; it does not authenticate a reviewer, verify sources, or establish forecast accuracy. The browser must provide Web Crypto for this optional export.

Every downloaded file, including check receipts, pinned baselines, and packet bundles, is named `(YYYY-MM-DD)SYMBOL suffix` from the packet it contains. An unusable reference capture time gives `(Undated)`, and an unnamed asset omits the symbol. The one exception is the unreadable-draft recovery file, `Unparsed Saved Research Draft.json`, which has no packet to name it from.

All tools preserve the schema-version-1 packet, the five research functions, the independent risk gate, and the research-only authority boundary. They add no network requests or persistent storage keys.

Revision comparisons preserve source identity across reordering. A changed claim appears under its source ID; added or removed records retain their complete submitted values in the comparison result. Matching identifiers does not establish that evidence is correct.

**Pin current packet as baseline** preserves one immutable snapshot in page memory and compares subsequent same-asset edits automatically. Importing a different asset or quote currency clears it. Forget pinned baseline removes it; reloading also forgets it. This does not change the open packet or store another browser draft.

Use **Edit this source** beside a source record to open its exact claim field. Saving retains the current evidence filter, updates the record, resets any previous review, and returns keyboard focus to the rebuilt row action when that row remains visible.

The review editor includes **Select sources actually reviewed**. Its checkboxes update the existing comma-separated reviewed source IDs, including the ability to remove IDs whose source was deleted. Coverage is a self-reported assertion. Selecting records never authenticates a reviewer or verifies their contents, and material source edits still require a separate new review.

**Inspect source-origin concentration** counts exact hostnames and flags matching excerpts after whitespace normalization. Counts describe supplied records only. Subdomains are separate hosts, shared ownership is not detected, and neither multiple hosts nor primary labels establish independent or verified evidence.

**Export complete evidence CSV** includes all dated source records, raw URLs, claims, excerpts, packet kind and cutoff, and clearly self-reported review coverage. Screen filters never remove exported records. Standard CSV quoting preserves line breaks and quotations; formula-leading text is apostrophe-prefixed for spreadsheet safety. A blank packet exports column headers only.

**Check a saved receipt** accepts the bounded receipt JSON and separately compares the packet digest and the complete recorded check result at its original check time. The current chart gate is reevaluated independently. A matching hash with altered eligibility or gap counts is not a matching check record. Neither kind of match authenticates the receipt or verifies sources. Packet changes clear the result, and late asynchronous checks cannot overwrite a newer view.

**Export packet bundle** packages a frozen packet and its matching check receipt into one JSON file. The regular Import JSON picker accepts this format, checks its exact fields, packet digest and recorded local checks, then reapplies current packet validation. Changed or oversized bundles leave the open packet untouched. A bundle is portable integrity evidence, not a signature, authenticated approval, or proof of current source accuracy; old research horizons can remain elapsed after import. Raw packet import/export stays compatible.

**Plan manual research monitoring** groups matching submitted triggers while retaining every horizon, deadline, scenario and invalidation context. Export its spreadsheet-safe worksheet for manual follow-up. It runs no alerts or market checks. Both the display and export follow the existing chart gate; blocked packets export four WITHHELD rows without scenario triggers.

**Start renewal draft** carries forward source records, their original dates, asset identity, and research notes as unverified starting material. It clears the common reference price/cutoff, every forecast scenario, and the prior review. All four horizons remain incomplete until newly supported inputs are provided. The packet kind remains unchanged, so fictional examples never silently become research. Session undo can restore earlier research inputs, while keeping review pending.
# Research workflow worksheets

Export submitted risk worksheet preserves all submitted assertions, repair text, severity, review-source IDs, cutoff and unauthenticated reviewer alias. Non-PASS assertions appear before PASS, ordered by severity. Pending reviews remain pending and UNKNOWN remains UNKNOWN. CSV cells neutralize spreadsheet formulas. This worksheet contains the submitted review and is separate from the rationale-stripped independent review handoff.

Export pinned baseline downloads standard packet JSON. Import comparison baseline accepts packet JSON or a verified research bundle for the same named asset and quote currency, preserving the open packet and prior baseline on failure. Baselines stay memory-only until explicitly exported. Concurrent packet replacement or a newer pin/forget action cancels an in-flight baseline import. Startup restores control availability from current memory, including browsers that retain dynamic button states across reloads.

Export comparison worksheet captures the currently displayed valid same-asset comparison, full previous/current packets, both current-time gates, and unshortened values for up to 80 changes. Explicit omission counts and both full snapshots preserve larger comparisons. Editing the comparison input invalidates the export until compared again. This report is not a packet-import format or a conflict-resolution receipt.

Calculate probability bounds uses a half-open requested price interval. The minimum sums probability mass in fully contained scenarios; the maximum sums all intersecting scenarios. A partial overlap never assumes uniform probability density. A blank upper bound means unbounded. Results stay separate by horizon, respect the current chart gate, and never modify submitted probabilities or certify calibration.

Locate hypothetical price classifies one manually entered price across four eligible submitted horizons. Scenario ranges include their lower bound and exclude their upper bound. Reported probabilities belong to the entire matching interval, never an exact price. Empty input is rejected, 0 is accepted, and a changed packet or blocked gate clears results. Numeric controls use the packet's strict parser and reject values that would lose decimal precision, including a value that would round across a scenario boundary.

Copy source citation puts one complete plain-text source record on the clipboard, including asset, cutoff, URL, raw dates, type as recorded, claim, excerpt, and synthetic/unverified labeling. It does not open the source. If clipboard access is denied, use the complete evidence CSV export.

Evidence cards can be filtered by listed or unlisted submitted review coverage, together with source type and literal text search. Coverage is self-reported. Editing research clears review coverage through the existing reset path. CSV and print still contain all evidence records.

The capture-age limit flags sources older than a chosen number of hours at the packet cutoff, with equality inside the limit. Missing capture/cutoff stays UNKNOWN. The default 24 hours is an editable inspection aid, not a market-data freshness policy or review clearance; it resets on reload.

Evidence chronology separates publication from capture and sorts by actual instants, independent of source-card filters. Missing dates remain UNKNOWN at the end. The order is a record audit, not an event-verification claim.

Export repair worksheet downloads the current local check gaps with exact editable paths, cutoff, check time, gate and explicit omission counts. It works for incomplete drafts. It does not verify sources or reviewer identity, and does not change the packet.
