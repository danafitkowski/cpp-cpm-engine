# Validation summary - `cpm-engine` v2.10.25

| Field | Value |
|---|---|
| Tag | `v2.10.25` |
| Commit | `0828e60168c1b2b2b805c14b8da3785aa91e172e` |
| Release date | 2026-12-29 |
| Engine SHA-256 | `fc5ad9d3503b83dc28a9fc8beaedf5954eb49b363ad4163c99d9475ae23936d7` |
| Engine bytes | 861850 |
| Python reference SHA-256 | `35b35dbf3fb2f3e080bf0a5e730355a4643676e71bc0cb1a3129e700b200047c` |
| Python reference bytes | 374899 |
| Python reference modules | `cpm_minutes.py` `7e0619baa016225adaccd88c25b7e3b7df1ed12e862cf7b3d176249e303af03d`, `cpm_hours.py` `05f43718388bc51b7c906bde4c0119c9d57131639c1afa3022a3eadc3624e605`, recorded in the witness |
| Unit tests | 1630 / 1630 passing |
| Cross-validation | 22270 of 22270 defined comparisons executed and bit-identical, 0 failures, across 236 fixtures; 0 skipped |
| Held-out sets | No set drawn. H1 to H30, re-scored on these bytes through the public scorer in diagnosis mode: all 8,850 unfinished activities match P6 on all seven fields, as when last re-scored, measured on the v2.10.23 bytes. The held-out level of effort test gives 278 of 278 on status and actual dates and 271 of 271 unfinished on the four dates and total float (`tests/p6-heldout-loe.test.js`, fitted) ([`validation/held-out/`](../../validation/held-out/)) |
| Sigstore Rekor logIndex | 4636765929 (rekor.sigstore.dev) |
| CI run | https://github.com/danafitkowski/cpp-cpm-engine/actions/runs/52608977107 (attempt 5, see below) |

## Suites

Read from `npm run test:all` and `npm run verify` on the tagged bytes on 2026-12-29 and from the tag's CI run. Coverage was not re-measured for this release.

| Suite | Result |
|---|---|
| `node cpm-engine.test.js` | 1630 passed, 0 failed (thirteen new: FB-1 to FB-7, a calendar record P6 cannot bind read as P6's Standard day in the day pass, and the days a calendar lists; TO-1 to TO-4, a day's working periods read in time order; S15-1 and S15-2, work done ahead of an unfinished predecessor under retained logic, as the engine already scheduled it) |
| `node cpm-engine.crossval.js` | 236 fixtures passed, 0 failed; 22270 of 22270 defined comparisons executed, 0 failures, 0 skipped; alert parity on 234 of 236 (the other 2 must throw) |
| Citation regression | PASS |
| Client-name regression | PASS |
| Truncation regression | PASS |
| Version-drift regression | PASS, with `CHECK_RELEASE_EVIDENCE=1` and this folder complete |
| SOP validator | PASS |
| Re-issue procedure reference | PASS |
| Crypto sign-off | PASS |
| P6 comparison validator | PASS |
| P6 Larchmere capture (cases 19-21) | PASS: 3 P6 F9 exports, 4608 open-activity comparisons on 6 fields match P6; committed outputs current, changed only in the engine version |
| P6 probe replays (`npm run test:p6-comparison`) | PASS on every probe set (fitted, not held out); `tests/p6-heldout-loe.test.js`: 278 of 278 level of effort of the held-out sets H8 to H30 on status and actual dates, 271 of 271 unfinished on the four dates and total float (a replay, fitted) |
| Held-out sets H1 to H30 (diagnosis) | 8,850 of 8,850 unfinished activities on all seven fields: the public scorer `validation/held-out/score_held_out.js`, run unchanged on a copy of each set whose manifest names these bytes. A diagnosis, not a new score; the sets in this repository are untouched |
| Corpus DAG fixture | PASS |
| Coverage | Not re-measured for this release. `DAUBERT.md` §2.1 keeps the figures measured on the v2.10.24 bytes: 94.44% statements (15,192 / 16,085), 83.17% branches (4,300 / 5,170), 96.99% functions (258 / 266) |
| `npm run verify` verdict | PASS |
| CI verification matrix | 9 / 9 on the tag (Node 18 / 20 / 22 on ubuntu, macOS and Windows), witness signed, read from the run |

## What changed in this release

- **A calendar P6 cannot bind, and a day's periods in time order (Class A: computed values move, on those calendars and that input only; decided by Dana 29-Dec-2026).** P6 schedules a calendar record it cannot bind, which the parsers flag `p6_fallback` (its data blank, or corrupt), on its internal Standard day, 08:00 to 16:00 with no break. The hours pass already read it so, and the day pass now does too. Both passes read a day's working periods in time order, as P6 Professional 23.12 works them, whatever order the record writes them in. Both engines, paired. The JS engine's day-pass resolvers also read special workdays handed on in a Set.
- **What moved.** On a record P6 cannot bind, the shift close and the share of a day worked that the day pass reads, and with them the dates and float that depend on a time of day; on a day written out of time order, the order its periods are worked in; in the JS engine's day pass, special workdays handed on in a Set. On the 961 exports on the measuring machine outside its synced folder, none of the 6,211 calendar rows writes a day's periods out of time order, and the records the parsers flag are one six-day calendar, in 18 files.
- **Tests.** Unit suite 1,617 to 1,630; cross-validation 233 to 236 fixtures and 22189 to 22270 comparisons (F238 to F240, each also checking the figures it pins in both engines).
- **Hashes.** `cpm-engine.js` and `python_reference/cpm.py` changed (both rules, and the version string); `cpm_hours.py` and `cpm_minutes.py` did not change.

## Scope and limits

- The cross-validation compares two implementations by the same author. That catches transcription and refactor drift; it cannot catch a shared misreading of P6. It does not run `parseXER`.
- All 236 fixtures are small hand-built networks. No real schedule and no XER file is cross-validated in this repository.
- The time-order rule rests on one P6 run, a five-day calendar written afternoon first; S15 rests on one P6 run too. The fallback rule brings the day pass to what the hours pass already did, and no new P6 run was made for it.
- The thirty held-out sets and the held-out level of effort test are in this repository. The P6 measurements behind the probe replays are kept in the private oracle repository.
- `runCPM` is the ordinal Section D engine for Monte Carlo inner loops and is not P6-aligned; its results are not claimed to match P6.
- The cryptographic layer is present:
  - `witness-v2.10.25.json`, signed by the tag run above;
  - its Sigstore bundle, in `sigstore-attestation-output.txt`;
  - the transparency-log entry, in `rekor-entry.txt`.

  Layer 2 of `VERIFY_RELEASE.md` can be exercised against v2.10.25.

## Notes after the tag

- **The tag's verify run took 5 attempts, all on 2026-12-29.** On the first, GitHub gave the Node 20 and Node 22 macOS jobs no runner ("The job was not acquired by Runner of type hosted even after multiple attempts"); every job that ran passed, and the signing job waited. The repository's `retry-no-runner` workflow re-ran only those jobs, on the same tagged commit: neither got a machine on attempts 2 and 3, the Node 20 job ran and passed on attempt 4, and the Node 22 job on attempt 5. With all nine passed, the witness was signed and v2.10.25 was published as the latest release at 22:06 UTC.
- **`validation/crossval-summary.json` at the tag** carries engine version 2.10.25 with the time stamp of the version commit's run (2026-12-29 07:57 UTC); the two commits after it changed documents only. Run on the tagged bytes on 2026-12-29, the harness gives the same counts: 236 fixtures, 22270 of 22270.
