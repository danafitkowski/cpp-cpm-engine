# Validation summary - `cpm-engine` v2.10.23

| Field | Value |
|---|---|
| Tag | `v2.10.23` |
| Commit | `6e27aacde28858493b960def874eabb8bc16781b` |
| Release date | 2026-11-29 |
| Engine SHA-256 | `772062653eda399461f7013ee89cdb34fcd6197bb331c5509b753457a984a85b` |
| Engine bytes | 857856 |
| Python reference SHA-256 | `548a66625f6a5bb26ef151651490b4109e9e5e6b3f2c128f2efa7e0040ef1c8c` |
| Python reference bytes | 371879 |
| Python reference modules | `cpm_minutes.py` `7e0619baa016225adaccd88c25b7e3b7df1ed12e862cf7b3d176249e303af03d`, `cpm_hours.py` `05f43718388bc51b7c906bde4c0119c9d57131639c1afa3022a3eadc3624e605`, recorded in the witness |
| Unit tests | 1611 / 1611 passing |
| Cross-validation | 22189 of 22189 defined comparisons executed and bit-identical, 0 failures, across 233 fixtures; 0 skipped |
| Held-out sets | No set drawn: the network does not move. H1 to H30, re-scored on the v2.10.23 source through the public scorer in diagnosis mode: 8,850 of 8,850 unfinished activities match P6 on all seven fields, as on the previous release; their level of effort, 278 of 278 on status and actual dates and 271 of 271 unfinished on the four dates and total float with nothing of P6's laid over (`tests/p6-heldout-loe.test.js`, fitted) ([`validation/held-out/`](../../validation/held-out/)) |
| Sigstore Rekor logIndex | 4176138373 (rekor.sigstore.dev) |
| CI run | https://github.com/danafitkowski/cpp-cpm-engine/actions/runs/46255345019 |

## Suites

Read from `npm run test:all` on the tagged bytes and from the tag's CI run, except the coverage row, which is carried from the 2026-11-29 measurement on these bytes.

| Suite | Result |
|---|---|
| `node cpm-engine.test.js` | 1611 passed, 0 failed (LF-1 to LF-9, LE-30 and LE-31 to LE-36 new; LE-9 and LE-13 now follow the links they named) |
| `node cpm-engine.crossval.js` | 233 fixtures passed, 0 failed; 22189 of 22189 defined comparisons executed, 0 failures, 0 skipped; alert parity on 231 of 233 (the other 2 must throw) |
| Citation regression | PASS |
| Client-name regression | PASS |
| Truncation regression | PASS |
| Version-drift regression | PASS |
| SOP validator | PASS |
| Re-issue procedure reference | PASS |
| Crypto sign-off | PASS |
| P6 comparison validator | PASS |
| P6 Larchmere capture (cases 19-21) | PASS; committed outputs current, changed only in the engine version |
| P6 probe replays (`npm run test:p6-comparison`) | PASS: every set as on the previous release (fitted, not held out); `tests/p6-heldout-loe.test.js` now runs through `getLevelOfEffort()`: 278 of 278 level of effort of the held-out sets H8 to H30 on status and actual dates, 271 of 271 unfinished on the four dates and total float (a replay, fitted) |
| Corpus DAG fixture | PASS |
| Coverage (measured on these bytes 2026-11-29) | 94.44% statements (15,170 / 16,063), 83.11% branches (4,282 / 5,152), 96.98% functions (257 / 265); 94.28 / 82.90 / 96.92 on the previous release |
| `npm run verify` verdict | PASS |
| CI verification matrix | 9 / 9 on the tag (Node 18 / 20 / 22 on ubuntu, macOS and Windows), witness signed, read from the run |

## What changed in this release

- **The links P6 measured on a level of effort (Class A for the level of effort only).** A level of effort now follows an SS or SF link out of it, an SF link into it and a link between two levels of effort (in the order P6 dates them), and one with no successor whose links finish it by the data date is finished there at the F9, as P6 finishes it (`actual_from: 'no successor'`). On the 44 synthetic P6 probe projects of rounds 5 and 6 the engine matched P6 on 9 of 20 and 13 of 24 before the change and on every activity of all 44 after it, a fit to them; no network activity differed in any probe.
- **The level of effort from an XER.** `parseXER` keeps the level of effort it leaves out of the network, and `getLevelOfEffort()` hands back its rows and links in `computeCPM`'s input shape; the level of effort pass reads a network activity from its own row.
- **What did not move.** Every network activity. Census of 1,789 exports against the previous release: every field of all 344,150 unfinished activities identical; with the level of effort handed in, identical too, and no record of the 639 level of effort changes from the rules before. Held-out H8 to H30: 278 of 278 and 271 of 271, as before. The skills' corrected update on the private P6 database: 887 of 892 on all five fields, as before, and 37 of 37 in the probe projects it now holds. H1 to H30: 8,850 of 8,850, as before.
- **Tests.** Unit suite 1,595 to 1,611; cross-validation unchanged at 233 fixtures and 22189 comparisons (it does not compare `level_of_effort`).
- **Hashes.** `cpm-engine.js` and `python_reference/cpm.py` changed (the level of effort rules in both, and the version string); `cpm_hours.py` and `cpm_minutes.py` did not change. The pins in `python_reference/README.md` carry the three SHA-256s.

## Scope and limits

- The cross-validation compares two implementations by the same author. That catches transcription and refactor drift; it cannot catch a shared misreading of P6. It does not run `parseXER`.
- All 233 fixtures are small hand-built networks. No real schedule and no XER file is cross-validated in this repository.
- The P6-database measurements and the census were made outside this repository on data that is not in it (client projects), and are not reproducible from it; the thirty held-out sets and the held-out level-of-effort test are in it. The 44 probe projects of rounds 5 and 6 are synthetic but kept in the private oracle repository with the other P6 measurements.
- `runCPM` is the ordinal Section D engine for Monte Carlo inner loops and is not P6-aligned; its results are not claimed to match P6.
- The cryptographic layer is present:
  - `witness-v2.10.23.json`, signed by the tag run above;
  - its Sigstore bundle, in `sigstore-attestation-output.txt`;
  - the transparency-log entry, in `rekor-entry.txt`.

  Layer 2 of `VERIFY_RELEASE.md` can be exercised against v2.10.23.

## Corrections after the tag

- `VERIFY_RELEASE.md` at the tag gives the release date as 2026-11-28, the previous release's date, which the release script left in place; the tag is dated 2026-11-29. Corrected on `main` and in this folder's copy. No other line of it changed.
- `docs/api.md` named the previous release in one line without "since"; the version gate, which tightens once this folder exists, flagged it. Reworded on `main`; no rule or figure changes.
