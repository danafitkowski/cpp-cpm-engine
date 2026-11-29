# Publication review - `cpm-engine` v2.10.23

CLAUDE.md section 3, hard stop 6. Reviewed 2026-11-29, before the tag, by the Claude Code session that prepared the release, as Dana Fitkowski directed. Files changed since v2.10.22 under `release-evidence/`, `validation/`, `examples/`, `schemas/` and `tests/`:

| File | What changed | Safe to publish |
|---|---|---|
| `release-evidence/v2.10.22/*` (11 files) | the v2.10.22 evidence packet, already public on `main` since 2026-11-28 | yes, unchanged since published |
| `release-evidence/v2.10.21/PUBLICATION_REVIEW.md` | the reviewer line reworded on 2026-11-28, already public on `main` | yes |
| `tests/p6-heldout-loe.test.js` | runs through the new `getLevelOfEffort()` and `parseXER`'s own data date and project calendar instead of reading the TASK, TASKPRED and PROJECT tables itself; code only, reading files already public | yes |
| `validation/crossval-summary.json` | engine version and run time | yes |
| `validation/p6-comparison/cases/19-21/engine-output.json` | engine version only | yes |
| `validation/p6-comparison/comparison-matrix.md` | engine version | yes |

The Larchmere cases are CPP's fictional demonstration project. The new unit tests (LF-1 to LF-9, LE-30 to LE-36) use synthetic activity codes. The P6 probe projects of rounds 5 and 6 the release text describes are synthetic and are named only by their probe codes; the P6-database measurements are given as figures only, and no project, client or activity from that database is named. `tests/no-client-names.test.js` passed on the release commit.
