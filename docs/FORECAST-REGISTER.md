# Forecast register and retrospective audit

The packet editor remains the place to prepare and check research. Open **Register** from the workbench to log a checked packet. A register owns a collection of forecasts and their retained observations. The browser stores it in IndexedDB on that browser origin. The Node 24 CLI uses a local SQLite file. Both read the same portable backup and apply the same rules.

## Look at a filled register first

Open `/registry.html?sample`, or follow the link in an empty register. The sample holds three fictional forecasts with scored, disputed and unobserved horizons, a sealed study, a paired trial and a retrospective with one follow-up. Its dates are set relative to the current time, so some horizons are always closed and others are still open.

The sample has its own browser database and is rebuilt each time you open it. Nothing you try there reaches your own register.

## Try a complete offline case

Use the synthetic handoff in [examples/synthetic-register.json](../examples/synthetic-register.json). It contains one fictional packet, its local check receipt, and two conflicting observations for the 12-hour horizon, each with its original source fixture.

1. Open the register in a fresh browser profile and restore the example backup. The queue shows four horizon rows. The 12-hour row reads *disputed*. The three remaining rows lack observations.
2. Apply the cutoff `2026-08-20T21:02:00Z`. Only the first observation had entered custody. The lower boundary of 94 belongs to Base. Show latest to return to both recorded prices. Each source and the exact submitted observation bytes can be downloaded.
3. Select an observation from the evidence decision form, choose adjudication, explain the resolution and record it. The selected observation now supplies the retrospective score. A subsequent observation opens the dispute again when the active prices differ.
4. File a retrospective with an alias, a lesson and a follow-up. Withdraw the selected observation with a reason. The first review retains its original score snapshot while the current outcome follows the remaining evidence. File a second review to document the correction.
5. Inspect coverage for each horizon and packet kind. Export a dated report for a read-only handoff or the full backup for recovery. Restore the backup into a fresh CLI database or empty browser register. Reloading a browser tab or restarting the CLI preserves committed events.

A compact CLI walkthrough of the same case follows. Replace the sample digest placeholder with the full observation ID from the report. Run the commands from the repository root in a writable directory, with the database under the ignored `work/` directory.

```sh
mkdir -p work
node tools/forecast-register.mjs work/study.sqlite restore examples/synthetic-register.json
node tools/forecast-register.mjs work/study.sqlite report 2026-08-20T21:02:00Z
node tools/forecast-register.mjs work/study.sqlite report
node tools/forecast-register.mjs work/study.sqlite adjudicate demo-aug20 12h OBSERVATION_SHA256 "Checked the fictional venue record."
node tools/forecast-register.mjs work/study.sqlite review demo-aug20 "Local reviewer" "Sources differed at the close." "Retain a venue-native boundary record."
node tools/forecast-register.mjs work/study.sqlite verify
node tools/forecast-register.mjs work/study.sqlite backup > work/handoff.json
node tools/forecast-register.mjs work/recovered.sqlite restore work/handoff.json
```

On Windows, run the commands with `>` in Command Prompt or PowerShell 7.4 or later. Windows PowerShell 5.1 saves UTF-16, which the register refuses.

## Start with an existing packet

Export the packet and its matching check receipt from the packet editor. The browser also accepts the editor's packet bundle. Register early enough for each desired horizon. The register dates an event from the local clock when it starts validating the write. An event appears in the workspace only after the storage transaction commits. Importing a historical packet retains its original definition and receipt while marking horizons already ended at registration as late. The original `score-outcomes.mjs` workflow keeps its receipt-only rules for existing worksheets.

```sh
node tools/forecast-register.mjs work/new.sqlite init
node tools/forecast-register.mjs work/new.sqlite register case-001 packet.json receipt.json
node tools/forecast-register.mjs work/new.sqlite observe case-001 12h observation.json retained-public-source.txt
node tools/forecast-register.mjs work/new.sqlite report
```

An observation is a UTF-8 JSON file of at most 16 KiB. The seven fields below come from the named packet and the researcher's retained record. Preserve exact timestamp, price, venue, denomination and source. Prices at a shared interval boundary fall into the upper interval. One optional source artifact, up to 64 KiB, can accompany an observation. The register hashes both the exact worksheet bytes and the optional source artifact separately. A matching hash verifies retained bytes. Assessing whether those bytes substantiate the price belongs to the reviewer. Include only public research records or synthetic fixtures.

```json
{
  "symbol": "DEMO",
  "quoteCurrency": "USD",
  "venue": "Fictional reference venue",
  "observedAt": "2026-08-20T21:00:00Z",
  "capturedAt": "2026-08-20T21:01:00Z",
  "price": 94,
  "sourceUrl": "https://example.com/fictional-capture-1"
}
```

## Choose the closing source before the outcome

Select an open case in the register, expand **Set an outcome resolution plan**, and choose a horizon. Record the definition of the closing price, a primary worksheet source URL, an optional reserve URL and an evidence deadline. Seal the plan strictly before the target closes. The deadline must fall strictly after that target. The plan applies only to this case and horizon. A successor forecast can have its own plan.

In the CLI, put exactly these four fields in a JSON file. Use `null` for an unused reserve. The example dates and sources below belong to the historical fixture. For an open case, use the intended sources and a deadline after its registered target.

```json
{
  "definition": "Use the fictional venue closing print at the registered instant.",
  "primaryUrl": "https://example.com/fictional-capture-1",
  "reserveUrl": "https://example.com/fictional-capture-2",
  "deadline": "2026-08-20T21:10:00.000Z"
}
```

```sh
node tools/forecast-register.mjs work/new.sqlite plan-resolution case-001 12h plan.json
node tools/forecast-register.mjs work/new.sqlite resolution-report case-001 12h
```

Retain worksheets and optional source files as usual. The report withholds the score while collecting evidence. Starting at the deadline, it evaluates active worksheets whose register receipt time is strictly earlier than the deadline. An early claimed capture time cannot admit a receipt recorded at or after the deadline. Offsets are compared as instants. The target close itself is eligible as a receipt time when the worksheet also meets the existing capture rules.

1. Inspect timely primary receipts first. If their prices agree, the earliest receipt in event order supplies the score. Differing primary prices leave the outcome disputed even when the reserve is unanimous.
2. With no active timely primary receipts, apply the same rule to the reserve. With neither source eligible, the outcome remains unavailable. Prices are compared using their parsed JavaScript Number values.
3. The exact source string distinguishes editions. Matching uses the full worksheet URL including case, path, query and fragment after validation. There is no canonicalization, substring matching, redirect lookup or network fetch. Two URLs can refer to the same publisher.
4. **Check selected source file** compares the scored worksheet with retained local quote-tape rows. Definitions are instructions for the operator. The register cannot establish whether the source used the same price definition or whether a claimed URL or time is authentic. The dedicated export includes the selected readback and any exception.
5. A recorded withdrawal removes that worksheet from selection from then on. It can expose a timely reserve, reopen a disagreement or leave the outcome unresolved. A later cutoff cannot admit a worksheet that missed the original deadline. Manual adjudication is available only on horizons without a plan. The operator still controls the evidence they submit and withdraw.

### Replay a late primary receipt and a withdrawal

```sh
mkdir -p work
node examples/synthetic-resolution.mjs > work/resolution.json
node tools/forecast-register.mjs work/resolution.sqlite restore work/resolution.json
node tools/forecast-register.mjs work/resolution.sqlite resolution-report demo-aug20 12h 2026-08-20T21:09:59Z
node tools/forecast-register.mjs work/resolution.sqlite resolution-report demo-aug20 12h 2026-08-20T21:10:00Z
node tools/forecast-register.mjs work/resolution.sqlite resolution-report demo-aug20 12h 2026-08-20T22:00:00Z
node tools/forecast-register.mjs work/resolution.sqlite backup > work/resolution-handoff.json
node tools/forecast-register.mjs work/recovered-resolution.sqlite restore work/resolution-handoff.json
```

The reserve worksheet at 106 arrives first. At 21:09:59 the outcome is pending. At 21:10:00 the earlier primary receipt at 94 supplies the score. A receipt at 110 entered custody exactly at the deadline and is marked late. The primary's retained tape says 95, so its readback requires review. At 22:00 withdrawal of that worksheet selects the earlier reserve at 106. The reserve's retained plaintext file is available for inspection. The automated reader supports the structured quote-tape format.

The ordinary cohort, sealed study and retrospective screens use this same decision at each cutoff. The plan receipt, candidate dispositions and chosen worksheet digest can be exported from the case. Replaying before the plan was recorded shows the original horizon. Workbench 2.8 reads existing v2 backups without changing their history or unplanned scores. Earlier readers reject a backup containing the new event. Keep a pre-plan copy if an older installation needs to inspect the previous history. The frozen research core remains at 1.1.0.

Run `node --test tests/forecast-resolution.test.mjs` to exercise disagreement within the preferred tier, exact URL differences, two competing plan writers, custody at the deadline and a clean SQLite restore.

## Work a retrospective follow-up to closure

Every filed review creates an open follow-up. Select one from the cross-case follow-up queue. The case ID and review event sequence identify it even if several reviewers use identical text. Open the original review to see its lesson and the scorecard captured when it was filed.

Assign an owner alias, future deadline with a UTC offset, and handoff note. Reassign with a new note when ownership or timing changes. The queue prioritizes closed tasks with withdrawn supporting evidence and then overdue tasks. Overdue means an open or assigned task has reached its deadline at the report cutoff.

Close with an actor alias and completion note. For evidence-backed work, select an active observation from that forecast and horizon. For a procedure change, record the work in the note and leave the observation blank. Closure records are declarations by the local operator. Withdrawal of a linked observation later marks the closure for review. Reopening records why and returns the task to its previous owner, where one exists. The original outcome, research score and review snapshot survive every task action.

The following commands operate on the earlier walkthrough database. Get the review sequence from the queue. Replace `REVIEW_SEQ`, `FUTURE_ISO_TIME` and `OBSERVATION_SHA256` with the values for that case.

```sh
node tools/forecast-register.mjs work/study.sqlite follow-ups
node tools/forecast-register.mjs work/study.sqlite assign demo-aug20 REVIEW_SEQ "Desk reviewer" "Source reviewer" FUTURE_ISO_TIME "Check the venue record."
node tools/forecast-register.mjs work/study.sqlite close demo-aug20 REVIEW_SEQ "Source reviewer" "Checked the source capture." 12h OBSERVATION_SHA256
node tools/forecast-register.mjs work/study.sqlite reopen demo-aug20 REVIEW_SEQ "Desk reviewer" "A source correction needs review."
node tools/forecast-register.mjs work/study.sqlite follow-ups 2026-08-20T21:02:00Z
```

**Migration from 2.0.** Existing browser storage, SQLite files and valid 2.0 JSON backups open directly. A 2.0 review's original event sequence identifies its new open task. Reading it does not rewrite any stored bytes. Keep a 2.0 backup if another operator still uses 2.0 software. Registers containing assignment, closure or reopening events require 2.1 or later. New queue fields are additive in the JSON report.

**Round-two acceptance.** Replaying the shipped synthetic register reproduced the earlier Base outcome, later dispute, resolution and original review after backup and restart. Version 2.0 retained the follow-up as prose. It also labeled a changed retrospective scorecard as “Evidence changed” when a horizon could simply have matured. The updated browser reports scorecard changes and shows task state and closure evidence independently. Tests exercise duplicate review text, cross-case and inactive evidence, impossible rehashed histories, exact due-time boundaries, reopening after withdrawal and read-only historical queues. All actions stay in the local event store. User identities and independent completion of procedures remain self-reported.

### Inspect the evidence that closed a follow-up

Choose **Review closure evidence** in the follow-up queue. The register lists currently closed tasks whose linked worksheet was withdrawn or whose retained source cannot corroborate its price. Clear **Only closures needing review** to include matching records. Procedure-only closures appear in the count. Open a row to see its follow-up, closing note, case, horizon, closure event digest and the original worksheet and file digests. Its tape rows show the exact retained values at the registered venue and target instant. Use the case-and-horizon button to focus the original capture and download the retained bytes. The dated JSON export includes every evidence-linked closure at that cutoff.

A matching tape establishes agreement between supplied local records. Source authenticity, operator identity and procedure completion are self-reported. A missing or unsupported file warrants inspection. A later score can use a different worksheet while the task still cites the original. Applying a historical cutoff includes events recorded exactly at that instant. Only the latest view offers the explicit **Reopen reviewed closure** action. It requires an operator alias and reason. The CLI also requires the closure event digest shown by the report. If another operator reopens and closes the task again, inspect the new closure before acting.

Replay this case in an empty database:

```sh
mkdir -p work
node examples/synthetic-closure.mjs > work/closure.json
node tools/forecast-register.mjs work/closure.sqlite restore work/closure.json
node tools/forecast-register.mjs work/closure.sqlite closure-evidence 2026-08-20T22:00:00Z
node tools/forecast-register.mjs work/closure.sqlite closure-evidence 2026-08-20T23:00:00Z
node tools/forecast-register.mjs work/closure.sqlite reopen-closure demo-bear 3 7d6bf3af08f1c853760eb2df63e96b517f9f539603a7213a39136dd9a04f52fe "Desk reviewer" "Recheck the retained venue rows."
node tools/forecast-register.mjs work/closure.sqlite follow-ups
```

At 22:00 the closure still cites the active worksheet at 90. The retained tape gives 110 on rows 2 and 3. Its 90 belongs to a different venue. At 23:00 the original worksheet is withdrawn and a correction at 110 supplies the forecast score. The earlier closure still shows its original evidence until the operator records a reopening. Repeating the reopening with the old digest is rejected. Existing register backups and previous reopen events retain their format. Reports are derived on demand and can be reproduced from a full backup.

## Supersede a registered forecast

Use a successor when the same research case needs an updated checked forecast. Select the current chain tip in the registration form, supply a new case ID, a checked packet and receipt (or bundle), and explain the revision. The original case still holds its own evidence, scores, reviews and open tasks. The successor starts with empty evidence and review records. Open the case lineage to inspect each version or download its comparison at the selected cutoff.

A successor must use the same symbol, venue, quote currency and packet kind. Its reference cutoff can stay the same or move forward. Its local custody must come after the predecessor's custody and its receipt must be dated at or after the predecessor entered custody. At least one successor horizon must still be open. A chain tip accepts one successor, including when two writers compete. A later update supersedes the newest tip. These dates and reasons remain local research declarations.

```sh
node tools/forecast-register.mjs work/study.sqlite supersede ORIGINAL_ID NEW_ID revised-packet.json revised-receipt.json "Document what changed."
node tools/forecast-register.mjs work/study.sqlite revisions
```

### Replay the synthetic comparison

The example generator writes a fictional historical archive. Its clock values belong to that fixture. Normal registration commands date events with the local clock.

```sh
mkdir -p work
node examples/synthetic-revisions.mjs > work/synthetic-revisions.json
node tools/forecast-register.mjs work/revisions.sqlite restore work/synthetic-revisions.json
node tools/forecast-register.mjs work/revisions.sqlite revisions 2026-08-20T21:59:59Z
node tools/forecast-register.mjs work/revisions.sqlite revisions 2026-08-21T10:00:00Z
node tools/forecast-register.mjs work/revisions.sqlite revisions 2026-08-21T11:00:00Z
```

At the first cutoff only the original forecast is in custody. Its follow-up remains attached to the original review. At the second cutoff only the original 24-hour horizon has received its capture. At the last cutoff a separate observation has entered custody for the successor's 12-hour horizon. Both target the same instant, 09:00 UTC on August 21, use the same ranges and resolve against a supplied price of 100. Their Bear, Base and Bull probability changes are −5, +5 and 0 percentage points. Successor Brier minus predecessor Brier is approximately −0.08 for that single synthetic outcome.

Comparisons first match **absolute horizon end times**, including different horizon labels. Matching event ranges permit prospective probability differences only when both registrations were timely and their known dated inputs were available by the receipts. A numeric Brier difference additionally requires both cases to score independently at the same observed price. A missing or disputed observation, different price, different bins or different target withholds the affected comparison. For a target mismatch the table displays the two equal-label end times so the difference is visible. Raw per-case evidence and scores remain available in their own record. The cohort denominator counts original registrations once. Related revisions appear separately. These descriptive comparisons do not establish forecasting skill.

**Migration from 2.0 or 2.1.** Opening an older archive preserves the event head, original scores and tasks. New registrations enforce the receipt cutoff even inside the packet editor's five-minute clock tolerance. Earlier software could register a 09:13 receipt containing a review dated 09:15. Existing archives with that discrepancy remain readable, and their matched comparisons show `input_time_mismatch` with no comparative delta. Archives containing a supersession event require 2.2 or later. Original-only workspaces with no supersession retain the existing event format.

## Could the missing outcomes change the result?

The 2.2 cohort table averages the Brier scores of cases with an available outcome. Before interpreting that mean, assess which original forecasts had a mature horizon and how their unresolved outcomes could change the arithmetic. Open **Missing-outcome audit**, choose the desired register cutoff and run the audit. Inspect any cohort to see its individual contributions and exclusions.

The audit groups original registrations by packet kind and horizon. Each mature original with timely custody and inputs dated by the receipt enters the denominator once. Successors remain in the separate revision comparison. Immature horizons, late registrations and legacy input-time discrepancies are counted separately. Scored cases contribute the same known Brier loss to both endpoints. For a disputed or unavailable case, evaluate each of its three registered categories as the possible outcome, including any category assigned zero probability. Add the lowest loss from each eligible case for the lower mean and the highest for the upper mean, then divide by the eligible count.

Brier loss is the sum of squared errors across the three category probabilities. The equal-probability forecast has loss 2/3 for every outcome. A lower score is better for that observed case. The audit compares the unrounded range to this fixed reference. When there are no eligible cases, the means are null. The exact-equality label requires both endpoints to equal 2/3. A range with only one endpoint at the benchmark includes it. The observed-only mean is null if no case scored.

Per-case extrema form a conservative envelope. If cases share an underlying target, their extreme outcomes might not all occur together. The range describes missingness in the registered cases. It is not a confidence interval, a general calibration estimate or a claim of forecasting skill.

### Reproduce a reversal and verify its audit

```sh
mkdir -p work
node examples/synthetic-coverage.mjs > work/synthetic-coverage.json
node tools/forecast-register.mjs work/coverage.sqlite restore work/synthetic-coverage.json
node tools/forecast-register.mjs work/coverage.sqlite coverage 2026-08-20T22:00:00Z > work/early-coverage.json
node tools/forecast-register.mjs work/coverage.sqlite coverage 2026-08-20T23:00:00Z
node tools/forecast-register.mjs work/coverage.sqlite verify-coverage work/early-coverage.json
```

At 22:00 UTC both synthetic 12-hour forecasts have matured. Each assigned 100% to Bear. Case A records Bear and scores zero, while case B's capture has yet to enter custody. The conditional mean is zero. The two-case mean can range from zero to one, crossing the uniform reference. At 23:00 the register receives B's Bull observation, whose Brier loss is two. The two-case mean becomes one. B's earlier capture timestamp never inserts that observation into the 22:00 report.

Export the audit from the browser or CLI to retain its exact event count, event-chain head, cutoff, cases and summary. Verification replays the complete register history through that cutoff and compares every field. A later event beyond the cutoff leaves verification intact. A changed history at or before the cutoff (including another event with the exact same timestamp) or an edited score invalidates the result. The audit file is a derived report and cannot restore the workspace. Keep the register backup for recovery. Local hashes establish consistency with the supplied register; its authorship and timestamps remain self-reported.

**Round-four acceptance.** The test suite exercises the reversal above and independently enumerates nine complete assignments for an asymmetric cohort with one missing and one disputed case. Additional cases check exact ties, zero eligible cases, late entries, legacy input dates, original-only lineage, restart and recovery, falsified arithmetic and mismatched history. The new report is additive. Version 2.3 keeps the 2.2 event format and reads existing databases and backups without migration.

## Audit multiple forecasts for one closing price

Two original forecasts can describe the same close. Their separate best-case scores may require different prices. In the browser, restore a backup, select the UTC cutoff and run the missing-outcome audit. Read the per-case range alongside the shared-price range. Select a cohort and horizon to find the member case IDs, settled prices and the prices that attain the lowest and highest mean losses.

Within each packet kind and horizon, the audit groups eligible originals by exact symbol, venue, quote currency and absolute target instant. Equivalent UTC offsets identify the same instant. Spelling differences stay separate. When no case has a settled price, the calculation considers each registered interval's lower endpoint, including zero. Intervals include the lower endpoint and exclude the upper one. Each distinct interval combination has a representative among these prices. On ties the report shows the lowest qualifying price. Each case carries equal weight in its cohort, including cases sharing a target.

When the settled cases agree on a price, that price constrains the hypothetical outcomes for their target. Cases without usable evidence still count as missing. Individually disputed or withdrawn observations supply no settled price. If two settled cases disagree, inspect the two prices and their evidence in the register. The report withholds the conditional bounds for that target and its cohort. Other target details and the independent-case range remain available. Event custody at the selected cutoff determines which prices enter the calculation.

### Reproduce the opposing forecasts

```sh
mkdir -p work
node examples/synthetic-shared-target.mjs > work/shared-target.json
node tools/forecast-register.mjs work/shared-target.sqlite restore work/shared-target.json
node tools/forecast-register.mjs work/shared-target.sqlite coverage 2026-08-20T22:00:00Z > work/shared-early.json
node tools/forecast-register.mjs work/shared-target.sqlite coverage 2026-08-20T23:00:00Z
node tools/forecast-register.mjs work/shared-target.sqlite coverage 2026-08-20T23:30:00Z
node tools/forecast-register.mjs work/shared-target.sqlite verify-coverage work/shared-early.json
```

| Synthetic 12-hour cases at the cutoff | Independent mean Brier range | Shared-price mean Brier range |
| --- | --- | --- |
| 22:00 UTC, one certain Bear and one certain Bull, both missing | 0 to 2 | 1 to 2. Prices 0 and 94 attain the two endpoints. |
| 23:00 UTC, one case settles at 90 | 0 to 1 | 1 at price 90. One case still has no observation. |
| 23:30 UTC, the second case settles at 110 | 0 to 0 | Withheld. The two settled prices disagree. |

The shared-price assumption applies only when the cases truly refer to one comparable close. Exact metadata alone cannot establish a source's price definition or authenticate a capture. These figures describe arithmetic on the registered cases. The examples use fictional evidence; they do not estimate returns, predictive skill or confidence.

**Compatibility.** The 2.4 workbench exports `crypto-research-coverage.v2` reports and verifies both versions against the historical register. Use 2.4 or later to verify an export with shared-price witnesses. Existing SQLite databases, browser registers and backups require no migration. The research core remains version 1.1.0.

## Compare a challenger against a reference forecast

A cohort average can hide a difference in what two forecasts scored. In the opposing-forecast fixture, both original cases earned zero Brier loss. One worksheet reported 90, and the other reported 110 for the same closing instant. A paired trial records the intended comparisons while every enrolled target is still open.

Choose a question, trial ID and horizon. For each distinct target, assign an original forecast to the **reference** role and another to the **challenger** role. Both cases must have been checked with all known inputs by their receipts. Within a pair, the instrument, venue, quote currency, packet kind, absolute closing time and ordered scenario labels and price bounds must match exactly. Target timestamps with different UTC offsets may name the same close. A trial accepts 1 to 64 pairs. Reusing a forecast or closing target, enrolling a successor, editing the sealed roster or sealing at the close is refused.

Run a prospective rehearsal in Node 24 with a new SQLite file. Both the example register and the question use fictional data.

```sh
mkdir -p work
node examples/synthetic-trial.mjs open-register > work/paired-open.json
node examples/synthetic-trial.mjs plan > work/paired-plan.json
node tools/forecast-register.mjs work/paired-open.sqlite restore work/paired-open.json
node tools/forecast-register.mjs work/paired-open.sqlite seal-trial work/paired-plan.json
node tools/forecast-register.mjs work/paired-open.sqlite list-trials
node tools/forecast-register.mjs work/paired-open.sqlite trial-report closing-trial
```

A plan file has exactly `id`, `question`, `horizon` and `pairs`. Each pair has exactly `reference` and `challenger` case IDs. The named cases keep their own evidence, source-resolution rules and withdrawals. To work in the browser, restore the prospective backup into a fresh register, fill or import the trial plan, inspect the role assignments and seal. After observations arrive, inspect both prices, realized scenario labels, losses and observation receipts. The export captures the selected custody cutoff and the trial seal.

The difference is **challenger Brier loss minus reference Brier loss**. Negative favors the challenger on that pair, positive favors the reference, and zero denotes equal loss. A pair needs two scored worksheets with equal numerical prices. Different prices remain an exception even when both fall into the same bucket. Mean difference gives each sealed pair one equal vote. All pairs must be comparable for the mean and direction to appear. The implementation compares integer loss units at the precision of the registered probabilities. Price equality uses parsed JavaScript Number values.

### Reproduce a disagreement, correction and withdrawal

```sh
node examples/synthetic-trial.mjs > work/paired-history.json
node tools/forecast-register.mjs work/paired-history.sqlite restore work/paired-history.json
node tools/forecast-register.mjs work/paired-history.sqlite trial-report closing-trial 2026-08-20T21:15:00Z
node tools/forecast-register.mjs work/paired-history.sqlite trial-report closing-trial 2026-08-20T22:00:00Z
node tools/forecast-register.mjs work/paired-history.sqlite trial-report closing-trial 2026-08-20T23:00:00Z
```

At 21:15 each self-scored forecast has zero loss and their prices disagree. The trial withholds the comparison. At 22:00 both worksheets report 90. The reference has loss 0 and the challenger has loss 2, giving a difference of +2. At 23:00 withdrawal of the challenger's correction withholds the comparison again. Earlier exports reproduce from the event history.

Worksheet agreement and these arithmetic differences describe this sealed roster. An operator can supply a mistaken price to both cases. The source readback audit inspects retained bytes for either worksheet. A trial does not authenticate a close, establish source independence, account for correlation across targets or support inference about future performance. Older v2 backups retain their hashes and scores. A backup containing a trial event requires workbench 2.9 or newer. The research core retains version 1.1.0.

## Seal a study before outcomes are known

Use a fixed-cohort study when you want to record which forecasts will count before their selected horizons close. In **Set up a study**, choose an ID, a research question, one horizon and 1 to 128 distinct original case IDs from one packet kind. An original registration with a successor still refers to its own packet and observations. Successors cannot be enrolled as separate cases. The seal requires the date of each known input and risk review to be at or before its packet receipt. The local seal time must be strictly earlier than every selected target end.

The register records the question, roster order, horizon and local custody time in one immutable event. To inspect the result, choose the study and **Inspect study scorecard**. The seal sequence and hash identify the plan. The report also identifies the event prefix at the selected cutoff. Each member keeps its packet hash, target end and outcome state. A scored row includes the selected observation hash, price, category and loss. Subsequent registrations cannot enter the roster. Later evidence can change the status and scores of enrolled cases.

### Seal a fresh fictional study

These commands use Node 24 and a fresh directory. The open-register example creates two synthetic registrations dated relative to the current clock, so their 12-hour targets are still open when the seal command runs. The plan is plain JSON with exactly four fields: `id`, `question`, `horizon` and `members` (an ordered array of case IDs).

```sh
mkdir -p work/studies
node examples/synthetic-study.mjs open-register > work/studies/open.json
node examples/synthetic-study.mjs plan > work/studies/plan.json
node tools/forecast-register.mjs work/studies/open.sqlite restore work/studies/open.json
node tools/forecast-register.mjs work/studies/open.sqlite seal-study work/studies/plan.json
node tools/forecast-register.mjs work/studies/open.sqlite list-studies
node tools/forecast-register.mjs work/studies/open.sqlite study-report closing-pair
```

Both members initially appear as pending. Applying the same plan again refuses the duplicate study ID and preserves the original seal.

### Replay completion and withdrawal

```sh
node examples/synthetic-study.mjs > work/studies/finished.json
node tools/forecast-register.mjs work/studies/history.sqlite restore work/studies/finished.json
node tools/forecast-register.mjs work/studies/history.sqlite list-studies 2026-08-20T09:59:00Z
node tools/forecast-register.mjs work/studies/history.sqlite study-report closing-pair 2026-08-20T21:15:00Z
node tools/forecast-register.mjs work/studies/history.sqlite study-report closing-pair 2026-08-20T22:00:00Z
node tools/forecast-register.mjs work/studies/history.sqlite study-report closing-pair 2026-08-20T23:00:00Z
```

The study first appears at 10:00 UTC. At 21:15, one of two cases has a score and the mean is withheld. At 22:00 the two Brier losses are zero and two, giving mean one. A subsequently registered third forecast also scored zero. Including it would give a mean of 2/3 across the register, while the two-member study stays at one. At 23:00 a withdrawal leaves one member unresolved, and the study mean becomes null again. Replaying 22:00 still returns the earlier complete scorecard. Restore the full backup in an empty workspace to reproduce the same historical export.

**Score rule.** Every enrolled case carries equal weight. Pending horizons have yet to close. Unresolved horizons have closed and lack a settled score, including when active prices are disputed. The report publishes a mean only when all members are scored. It sums multiclass Brier losses in integer units of 10⁻⁸, then divides by the fixed count. It compares the unrounded total against the three-category uniform reference of 2/3, including exact equality.

### Check calibration against withheld outcomes

Restore the fictional study above and run `node tools/forecast-register.mjs work/studies/history.sqlite study-report closing-pair 2026-08-20T22:00:00Z`. In the browser, apply that **View as of** time, choose the sealed study and click **Inspect study scorecard**. Both the table and the downloaded JSON compare each exact forecast probability with the frequency of occurrences. The seal fixes the forecast side of the split. The explicit evaluation time fixes which closing observations and withdrawals are visible. The JSON records both instants and both journal hashes.

At 22:00 the two cases forecast six scenario events. One of four events assigned 0% occurred (25%); one of two events assigned 100% occurred (50%). A later nonmember never joins the denominator. At 21:15 the second observation is still withheld, and at 23:00 it has been withdrawn: the predicted counts remain four and two but `occurrences` and `observedPercent` are null at both cutoffs. Disagreeing prices for an identical instrument, venue, currency and closing instant also suppress the rates. An earlier cutoff can be replayed after later changes. Existing backups need no conversion.

Each forecast contributes its three mutually exclusive scenarios, and each scenario counts once. Frequencies describe this roster; scenarios within a forecast and forecasts on the same close are dependent. Small groups do not establish predictive skill.

Complete means every member has a register score. A selected worksheet can still disagree with its retained source. Use **Run source audit** at the same cutoff to check the evidence. The fixed roster records the operator’s selection locally; it cannot establish that the sample is representative, that all proposed studies were reported, or that the seal time was independently authenticated. A study can share members with other studies.

**Compatibility.** The 2.7 workbench reads existing databases and backups. Older histories show no sealed studies. A backup carrying a study seal requires 2.7 or later for replay. Existing coverage exports from earlier history still verify against their matching prefixes. The research core remains at 1.1.0.

## Check a worksheet price against its source

A worksheet supplies the observation used to score a forecast. A retained file can have a valid checksum even when someone copied the wrong price. Choose **Run source audit** in the register or use the SQLite command below to check that transcription at a chosen cutoff. The audit covers every retained observation in the visible register, including successor forecasts and withdrawn observations. The summary counts only the specific worksheets actually supplying a score. Multiple agreeing observations may exist for the same horizon. To triage exceptions, show only scored sources needing review. The exported audit includes every observed worksheet at the cutoff, including rows hidden by the filter.

For a machine-readable check, retain the original local file as the source artifact when recording an observation. The supported interchange format is a UTF-8 JSON object with exactly two fields, `format` and `observations`. Its format identifier is `crypto-research-quote-tape.v1`. Each row uses these five fields:

```json
{
  "format": "crypto-research-quote-tape.v1",
  "observations": [
    {"symbol":"DEMO","venue":"Fictional reference venue","quoteCurrency":"USD","observedAt":"2026-08-20T17:00:00-04:00","price":110}
  ]
}
```

The register retains up to 64 KiB per source file. A tape can contain zero to 128 rows. Supply nonblank identity strings of up to 120 characters, a real timestamp with an explicit offset and a numeric price between zero and one trillion inclusive. Every row must validate. Prices use the register's JavaScript Number representation. The JSON reader rejects a literal when converting it to a Number and back would change its decimal value. Equivalent decimal spellings, such as 90 and 9e1, compare equally. Precision lost before the tape was written cannot be recovered. Match the symbol, venue and quote currency exactly, and compare the observation time to the registered close as an absolute instant. The audit lists **one-based source row numbers** and all matching prices. Repeated equal prices agree. Different matching prices withhold a verdict on the transcription, even if one equals the worksheet.

| Result | What the operator can inspect |
| --- | --- |
| Matched or mismatch | Compare the recorded price with the retained rows and their numbers. |
| Conflicting rows | The tape gives multiple prices for the same target. Inspect the source before recording a decision. |
| No target | The tape is valid, but no row matches the complete instrument, venue, quote and instant. |
| Missing or unsupported artifact | Review the worksheet or original file manually. Unstructured notes, images and unrelated JSON formats remain available for download. |
| Invalid tape | An object-shaped JSON input could not be read safely or a declared tape failed validation. A malformed row invalidates the whole tape. |

The audit includes the original worksheet and source SHA-256 values. Open the case to inspect and download the retained files. If a correction is warranted, withdraw the incorrect observation with a reason, then record a corrected worksheet with its source artifact. The audit itself makes no changes. Its cutoff uses the time events entered local custody, including withdrawals and adjudications.

### Reproduce a transcription correction

```sh
mkdir -p work/readback
node examples/synthetic-source-audit.mjs tape > work/readback/source.json
node examples/synthetic-source-audit.mjs > work/readback/register.json
node tools/forecast-register.mjs work/readback/desk.sqlite restore work/readback/register.json
node tools/forecast-register.mjs work/readback/desk.sqlite source-audit 2026-08-20T22:00:00Z
node tools/forecast-register.mjs work/readback/desk.sqlite source-audit 2026-08-20T22:30:00Z
node tools/forecast-register.mjs work/readback/desk.sqlite source-audit 2026-08-20T23:00:00Z
```

At 22:00 UTC the worksheet used for scoring says 90. On the source tape, the 90 belongs to another fictional venue. Rows 2 and 3 identify the registered close and both say 110. At 22:30 the withdrawal removes the worksheet from scoring. By 23:00 the corrected worksheet agrees with 110. The withdrawn discrepancy remains visible. Export the audit at any cutoff and reproduce its JSON by restoring the same backup in an empty workspace and running the same cutoff.

**Compatibility and limits.** Version 2.6 adds a derived report, `crypto-research-source-audit.v1`. Existing SQLite databases, register backups and coverage reports retain their formats. Missing source files on older observations appear explicitly. Quote tapes are local evidence supplied by the operator. A match establishes consistency between those supplied bytes and a worksheet. Authorship, source capture time, market accuracy and price definitions require separate evidence. Converting a source to a tape introduces a transcription step of its own.

## Receive a returned register

A researcher may hand a copy to a colleague and later receive new observations or decisions. In the latest view of the Forecast register, choose the incoming backup and compare it with the current register. Inspect the last common event, both heads and the entries unique to each side. Observation entries show the horizon, price, currency, venue and source. Both copies must pass full event, receipt and chronology validation before these results appear.

| Comparison | What to do |
| --- | --- |
| Extension | The incoming file includes every local event in sequence and adds a suffix. Inspect the new entries, then apply the reviewed extension. |
| Identical | The register already contains the entire handoff. A retry against the same incoming head makes no write. |
| Incoming behind | Keep the local copy. The comparison lists the local entries missing from the older backup. |
| Diverged | Keep both copies. Inspect the entries on each side after the common head. Restore either into a separate empty workspace for a full audit. |

### Reproduce the handoff

These commands use Node 24, a fresh directory and `jq`. The synthetic continuation has two observations after two original registrations. The fork uses the same IDs, command types and custody times, with different prices.

```sh
mkdir -p work/handoff
node examples/synthetic-handoff.mjs prefix > work/handoff/prefix.json
node examples/synthetic-handoff.mjs continuation > work/handoff/incoming.json
node examples/synthetic-handoff.mjs fork > work/handoff/fork.json
node tools/forecast-register.mjs work/handoff/desk.sqlite restore work/handoff/prefix.json
node tools/forecast-register.mjs work/handoff/desk.sqlite compare-handoff work/handoff/incoming.json > work/handoff/preview.json
cat work/handoff/preview.json
```

After reviewing the two new events, supply both hashes from that comparison. An empty head uses the literal `empty`.

```sh
local_head=$(jq -r '.localHead // "empty"' work/handoff/preview.json)
incoming_head=$(jq -r '.incomingHead // "empty"' work/handoff/preview.json)
node tools/forecast-register.mjs work/handoff/desk.sqlite advance-handoff work/handoff/incoming.json "$local_head" "$incoming_head"
node tools/forecast-register.mjs work/handoff/desk.sqlite compare-handoff work/handoff/fork.json
node tools/forecast-register.mjs work/handoff/desk.sqlite verify-coverage tests/fixtures/shared-target-coverage-v1.json
```

The advance returns two added events. Repeating the same command returns zero. The fork comparison identifies two common registrations and shows prices 90 and 110 on the local side, 91 and 111 on the incoming side. Neither branch can overwrite the other. A change to the local or incoming head requires a fresh comparison before a write. SQLite serializes the check and update. Browser tabs also check the storage revision in the write transaction.

**History and compatibility.** The 2.5 workbench reads existing databases and v2 register backups. It retains original custody timestamps, event hashes, source bytes and the existing research core 1.1.0. A verified extension can introduce previously unseen events at or before a saved report's cutoff, including the same instant as the prior last event. In that case the old report correctly fails verification against the extended register. Retain the original backup to reproduce that earlier view. Reports whose historical prefix stays intact still verify, including v1 coverage exports.

The comparison establishes consistency between the supplied histories. A holder can rewrite a whole register and its hashes. This workflow cannot establish who produced a backup, authenticate the supplied observations or combine independent edits. It runs locally. Only the existing latest-view restore into an empty workspace initializes a separate copy without first comparing its history.

## Acceptance ledger

In 1.12 the operator collected individual packet, receipt and worksheet files and ran a one-shot score. The register adds the following workflow. Existing validation and scoring formulas are reused.

| Capability | Operator-visible result |
| --- | --- |
| Immutable registration | Unique case ID and packet digest bind the checked definition and record custody separately from receipt creation. |
| Maturity queue | One due-date list across registered forecasts distinguishes pending horizons, late registrations, gaps, disputes and scored outcomes. |
| Evidence custody | Recover original submitted input and optional source bytes with separate digests. |
| Dispute detection | Conflicting active prices withhold a score and retain both sources. |
| Adjudication | A reasoned choice selects the source and records the decision lifecycle. |
| Withdrawal | Retract a flawed observation and recompute the result without deleting history. |
| Point-in-time audit | Reconstruct the register from events recorded by the chosen cutoff, including earlier dispute states. |
| Retrospective reviews | Record an alias, lesson, follow-up and exact evidence/score snapshot. Later changes visibly flag outdated reviews. |
| Cohort evaluation | View scored count, population, exclusions and conditional mean Brier separately by horizon and packet kind. |
| Handoff and recovery | Restore a bounded, verified archive into an empty workspace; browser and CLI exchange identical events. |
| Custody trail | Inspect sequence, registration digest, observations, decisions and reasons. Verification checks all event links and replays rules. |

Backups support 512 events and 4 MiB per workspace. Keep a copy before clearing site data or changing origins. Competing CLI writers serialize. Browser writes detect a stale tab and ask the operator to reload. An interrupted write has no partial event.

Times, source assertions and reviewer names are local declarations. Anyone who controls the workspace can reproduce the hash chain or replay an earlier valid backup. Independent timestamping and authenticated reviewer identity require external evidence. Scores cover the supplied observations and describe no trading performance.

Run `node --test tests/forecast-register.test.mjs` for custody, horizon, integrity, cohort, concurrency and restart acceptance. The Playwright registry suite exercises the linked browser workflow and cross-tab conflicts.
