# Publication review - `cpm-engine` v2.10.25

CLAUDE.md section 3, hard stop 6. Files changed since v2.10.24 under `release-evidence/`, `validation/`, `examples/`,
`schemas/` and `tests/`, read by the Claude Code session that prepared the release on 2026-12-29. The person's review
below is what the hard stop requires.

| File | What changed | Safe to publish (Claude's reading) |
|---|---|---|
| `release-evidence/v2.10.24/*` (10 files) | the v2.10.24 evidence packet, already public on `main` since 2026-12-28 | yes, unchanged since published |
| `release-evidence/v2.10.25/PUBLICATION_REVIEW.md` | this file | yes |
| `validation/crossval-summary.json` | written by the harness's own run: engine version, 236 fixtures, 22270 checks, a row for each of F238 to F240 | yes |
| `validation/p6-comparison/cases/19-21/engine-output.json` (3 files) | engine version only | yes |
| `validation/p6-comparison/comparison-matrix.md` | engine version | yes |

No file under `examples/`, `schemas/` or `tests/` changed. The thirteen new unit checks in `cpm-engine.test.js` and
the three new fixtures in `cpm-engine.crossval.js` use made-up activity codes and calendars of one or two letters; the
two P6 runs they cite are synthetic probe projects. The Larchmere cases are CPP's fictional demonstration project.
`tests/no-client-names.test.js` passed on the release branch.

**Reviewer:** _to be filled by the person who reads every file above_

**Date:** _to be filled_

**Confirmed safe to publish (no client, employer or engagement name or data):** _yes / no_
