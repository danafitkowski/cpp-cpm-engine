# Validation summary - `cpm-engine` v2.10.24

| Field | Value |
|---|---|
| Tag | `v2.10.24` |
| Commit | `36463698a18fe704accac5ed31e98611ce58269d` |
| Release date | 2026-12-22 |
| Engine SHA-256 | `d2ae1a0533e6382801571383c4b523359d5e775b369d67e1b48c5169b0e8b8c5` |
| Engine bytes | 859029 |
| Python reference SHA-256 | `0c6011b748a82a8f830ee78fa5e1ef6be883761615b362c79437d633da7814dc` |
| Python reference bytes | 372947 |
| Python reference modules | `cpm_minutes.py` `7e0619baa016225adaccd88c25b7e3b7df1ed12e862cf7b3d176249e303af03d`, `cpm_hours.py` `05f43718388bc51b7c906bde4c0119c9d57131639c1afa3022a3eadc3624e605`, recorded in the witness |
| Unit tests | 1617 / 1617 passing |
| Cross-validation | 22189 of 22189 defined comparisons executed and bit-identical, 0 failures, across 233 fixtures; 0 skipped |
| Held-out sets | No set drawn and H1 to H30 not re-scored: no computed value moves (Class B). The held-out level of effort test gives 278 of 278 on status and actual dates and 271 of 271 unfinished on the four dates and total float, as on the previous release (`tests/p6-heldout-loe.test.js`, fitted) ([`validation/held-out/`](../../validation/held-out/)) |
| Sigstore Rekor logIndex | 4614307290 (rekor.sigstore.dev) |
| CI run | https://github.com/danafitkowski/cpp-cpm-engine/actions/runs/51124728570 (attempt 6, see below) |

## Suites

Read from `npm run test:all` and `npm run verify` on the tagged bytes on 2026-12-28 and from the tag's CI run, except the coverage row, which is carried from the 2026-12-22 measurement on these bytes recorded in `CHANGELOG.md`.

| Suite | Result |
|---|---|
| `node cpm-engine.test.js` | 1617 passed, 0 failed (six `LE strict` checks new: a level of effort dated separately gives the same dates and network with three INFO notices; a missing end, an unrelated dangling link, a WBS exclusion, a duplicate level of effort code and a run with no hours pass each still stop the run) |
| `node cpm-engine.crossval.js` | 233 fixtures passed, 0 failed; 22189 of 22189 defined comparisons executed, 0 failures, 0 skipped; alert parity on 231 of 233 (the other 2 must throw) |
| Citation regression | PASS |
| Client-name regression | PASS |
| Truncation regression | PASS |
| Version-drift regression | PASS, with `CHECK_RELEASE_EVIDENCE=1` and this folder complete |
| SOP validator | PASS |
| Re-issue procedure reference | PASS |
| Crypto sign-off | PASS |
| P6 comparison validator | PASS |
| P6 Larchmere capture (cases 19-21) | PASS: 3 P6 F9 exports, 4608 open-activity comparisons on 6 fields match P6; committed outputs current, changed only in the engine version |
| P6 probe replays (`npm run test:p6-comparison`) | PASS: every set as on the previous release (fitted, not held out); `tests/p6-heldout-loe.test.js`: 278 of 278 level of effort of the held-out sets H8 to H30 on status and actual dates, 271 of 271 unfinished on the four dates and total float (a replay, fitted) |
| Corpus DAG fixture | PASS |
| Coverage (measured on these bytes 2026-12-22) | 94.44% statements (15,192 / 16,085), 83.17% branches (4,300 / 5,170), 96.99% functions (258 / 266) |
| `npm run verify` verdict | PASS |
| CI verification matrix | 9 / 9 on the tag (Node 18 / 20 / 22 on ubuntu, macOS and Windows), witness signed, read from the run |

## What changed in this release

- **Forensic strict mode and a level of effort dated separately (Class B: what a run says moves; no computed value moves; decided by Dana 22-Dec-2026).** Since v2.10.21 the network leaves a level of effort out and the level of effort pass dates it after the hours pass. Strict mode still treated the `task-dropped` ALERT raised for it, and the `dangling-rel` ALERT raised for each of its links, as fatal. Once the pass has run, a level of effort it gave both early dates, and a link of one whose ends both resolve and that the pass did not name in `links_not_followed`, now carry the INFO notice `loe-separate` in place of the ALERT. A level of effort the pass could not date, a WBS summary, a duplicate level of effort code, a link with an end that does not resolve, and a run where the pass did not run keep the fatal ALERT. Both engines, paired.
- **What did not move.** Every computed field: the change sets the severity, context and message of alerts already raised, and nothing else. Cross-validation 22189 of 22189 across 233 fixtures; the P6 comparison gate and the held-out level of effort test pass, unchanged from v2.10.23.
- **Tests.** Unit suite 1,611 to 1,617; cross-validation unchanged at 233 fixtures and 22189 comparisons.
- **Hashes.** `cpm-engine.js` and `python_reference/cpm.py` changed (the severity rule in both, and the version string); `cpm_hours.py` and `cpm_minutes.py` did not change.

## Scope and limits

- The cross-validation compares two implementations by the same author. That catches transcription and refactor drift; it cannot catch a shared misreading of P6. It does not run `parseXER`.
- All 233 fixtures are small hand-built networks. No real schedule and no XER file is cross-validated in this repository.
- The thirty held-out sets and the held-out level of effort test are in this repository. The P6 measurements behind the probe replays are kept in the private oracle repository.
- `runCPM` is the ordinal Section D engine for Monte Carlo inner loops and is not P6-aligned; its results are not claimed to match P6.
- The cryptographic layer is present:
  - `witness-v2.10.24.json`, signed by the tag run above;
  - its Sigstore bundle, in `sigstore-attestation-output.txt`;
  - the transparency-log entry, in `rekor-entry.txt`.

  Layer 2 of `VERIFY_RELEASE.md` can be exercised against v2.10.24.

## Notes after the tag

- **The witness was signed on 2026-12-28, six days after the tag.** The verify run on the tag push signs the witness only once all nine matrix jobs pass. On 2026-12-22, in five attempts of run 51124728570, GitHub never gave the Node 18 macOS job a runner (in the first attempt the Node 20 macOS job too); every job that ran passed, but the signing job was skipped and no release was published. Attempt 6, on 2026-12-28, re-ran that one job on the same tagged commit; it passed, and the signing job generated the witness on Linux / Node 20 from the tagged bytes (`git.commit_sha` `36463698a18fe704accac5ed31e98611ce58269d`, `ref` `refs/tags/v2.10.24`), signed it and attached it to the v2.10.24 release.
- **`validation/crossval-summary.json` at the tag** carries engine version 2.10.24 with the 2026-11-29 run's time stamp: the release commit changed only its version, as `PUBLICATION_REVIEW.md` records. Run on the tagged bytes on 2026-12-28, the harness gives the same counts: 233 fixtures, 22189 of 22189.
- **Two lines of `VERIFY_RELEASE.md` reworded on `main` and in this folder's copy.** The version gate, which tightens once this folder exists, flagged two lines of history that named v2.10.23 without a historic marker: the gates "pass as on v2.10.23" now "pass, unchanged from v2.10.23", and the change committed "with the engine still reading 2.10.23" now "before the engine's version moved from v2.10.23 to v2.10.24". No rule or figure changes.
