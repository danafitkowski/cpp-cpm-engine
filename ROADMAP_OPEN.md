# ROADMAP_OPEN.md — Accepted Limitations & Future Work

> **Internal status register.** Closes ChatGPT audit finding #19 — keep audit-flagged items categorized as either CLOSED (fixed in code/docs), ACCEPTED-LIMITATION (intentional disclosure with cross-exam prep), or OPEN (roadmap, not yet shipped). Do not mark an item CLOSED unless there is a concrete code/doc change that justifies it.
>
> This file lives in the repo root so any reader can see which items are intentionally open and which are silently outstanding. Each entry references the audit round it came from and the cross-exam-prep response (if any).

---

## Status legend

- **CLOSED v2.9.X** — fixed in the named release; commit reference available in `CHANGELOG.md`
- **ACCEPTED-LIMITATION** — engine ships this limitation deliberately; the disclosure is correct posture under FRE 702 / Daubert; cross-exam response is canned in [`docs/cross-exam-prep.md`](docs/cross-exam-prep.md)
- **OPEN — roadmap** — tracked enhancement, not yet shipped
- **OPEN — Dana's action** — requires analyst outreach / capture / decision that the engine maintainer cannot do alone

---

## Items from ChatGPT third-pass audit (v2.9.31, 2026-05-24)

| # | Item | Status | Cross-exam-prep | Notes |
|---|---|---|---|---|
| 1 | DAUBERT.md header stale | CLOSED v2.9.32 | — | Plus version-drift regression gate prevents recurrence |
| 2 | VERIFY_RELEASE.md test-count contradictions | CLOSED v2.9.33 | — | Surfaced again in v2.9.32; fully swept in v2.9.33 |
| 3 | SHA sidecar wording | CLOSED v2.9.33 | — | Reframed as "gitignored generated artifact" |
| 4 | `npm run verify` doesn't run new gates | CLOSED v2.9.33 | — | `scripts/attestation.js` now invokes truncation + version-drift |
| 5 | Version-refs gate silently skips missing release-evidence | CLOSED v2.9.33 | — | Now WARN-by-default + FATAL when `CHECK_RELEASE_EVIDENCE=1` |
| 6 | P6 comparison framework has no analyst captures | CLOSED 2026-10-13 (held-out H1) | Q3 | One P6 23.12 capture covering all 13 cases landed 2026-08-11 (commit `9b748cc`) and scored 6 PASS / 7 FAIL; five divergence families were fixed against it in commits `23ffeca`, `264de84`, `bf442d5`, `05dc8b4` and the regenerated matrix now reads 13 / 13, fitted to that one capture. The held-out capture landed 2026-10-13: set H1, 12 new synthetic projects seeded by a drand round named in advance, frozen before P6 saw them and scored once against v2.10.1, reads 195 of 206 unfinished activities on all seven fields ([`validation/held-out/H1/RESULT.md`](validation/held-out/H1/RESULT.md)). The 13 matrix cases themselves stay fitted. |
| 7 | Cases 14/15 in P6 matrix not P6-comparable | CLOSED v2.9.33 | Q11 | Moved to `validation/engine-limitations/` |
| 8 | Synthetic XER corpus — no real-world XERs | CLOSED v2.9.43 (superseded) | Q4, Q5 | Closed 2026-09-08 as superseded by the maintainer's private P6 oracle harness, which exercises real project exports under confidentiality and cannot be published. No owner consent will be sought for a public corpus; the public validation surface remains the synthetic corpus plus the P6 comparison matrix. |
| 9 | Clean baseline emits 23 alerts | **ACCEPTED-LIMITATION** | Q6 | Parser logs every event (INFO/WARN/ALERT) by forensic-discipline design; case READMEs explain breakdown. **v2.9.34** — full per-alert triage at `validation/xer-corpus/cases/01-small-clean-baseline/ALERT_TRIAGE.md` (single root cause: corpus harness does not pass `cal_map`; 9 forward + 14 backward variants of the same fallback). |
| 10 | 1k-activity scale stress is trivial FS chain | CLOSED v2.9.34 | Q7 | New case `13-large-1000-dag-branching` — 10-phase diamond cascade, 5-way fan-out + 5-way fan-in at every phase boundary, 1020 activities / 1059 relationships. Topology regression at `tests/corpus-dag-fixture.test.js`. |
| 11 | docs/jurisdictions.md bottom guarantee wrong | CLOSED v2.9.33 | — | Both top + bottom now describe ISO date strings correctly |
| 12 | "No silent wrong-answer paths exist" absolute | CLOSED v2.9.33 | — | Softened to "No known silent wrong-answer paths remain on the disclosed validation surface" |
| 13 | DAUBERT disclosure-format paragraph stale | CLOSED v2.9.33 | — | Refreshed for v2.9.33 |
| 14 | Strict-mode fatal-context test is weak | CLOSED v2.9.33 | — | New table-driven test maps every fatal context to documented emission-path intent + verifies source presence + checks set/docs symmetry |
| 15 | Override rationale accepts free-form garbage | CLOSED v2.9.33 | — | Structured override schema (rationale + authority_source + analyst + date + exhibit_reference); legacy string form still accepted with `legacy_string_form: true` audit flag |
| 16 | Analyst signoff not cryptographic | CLOSED v2.9.34 (stub) | Q2, Q9 | `scripts/crypto-signoff.js` ships real Ed25519 sign/verify (Node built-in `crypto`, zero deps) + `cpp-skill-manifest/v2` wire format docs (`docs/crypto-signoff-schema-v2.md`) + 7-sub-suite tamper-detection test. Real Sigstore Rekor / Fulcio / OIDC identity binding is the next layer — `transparency.rekor_uuid` field is the documented placeholder. |
| 17 | SOP unenforced | CLOSED v2.9.34 | Q8 | `schemas/sop-checklist.schema.json` (JSON Schema draft-07) + `scripts/validate-sop.js` (semantic binding to FORENSIC_USE_SOP.md per-step "Capture in manifest") + 4-fixture regression test. Validator gates pass/fail + n/a paths + tampering. `docs/sop-checklist-schema.md` documents v1 binding to downstream skill manifests and the v2 upgrade path. |
| 18 | README competitor table | CLOSED v2.9.33 | — | Vendor comparison removed; single-column capability list retained |
| 19 | Cross-exam prep is not a fix | CLOSED v2.9.33 | — | This file (`ROADMAP_OPEN.md`) makes the categorization machine-readable |

## Items from ChatGPT fourth-pass audit (v2.9.32, 2026-05-24)

| # | Item | Status | Notes |
|---|---|---|---|
| F1 | VERIFY_RELEASE.md test count drift (1,071 / 1,104 / 1,112) | CLOSED v2.9.33 | Swept all three to 1,128 in v2.9.33 |
| F2 | release-evidence/v2.9.32/ missing | CLOSED v2.9.33 | Backfilled retroactively from v2.9.32 CI run + committed as part of v2.9.33 |

## Schema-v2 roadmap

`cpp-skill-manifest/v2` shipped in v2.9.34 at the wire-format + stub-signing layer:

- **Cryptographic analyst signature scheme** — Ed25519 sign/verify shipped (#16 / Q2 / Q9). Real Sigstore Rekor transparency-log integration is the next layer; the `transparency.rekor_uuid` field is the documented placeholder for that population.
- **Machine-readable SOP checklist binding with required-fields enforcement** — shipped (#17 / Q8). See `schemas/sop-checklist.schema.json` + `scripts/validate-sop.js`.
- **Structured override fields as REQUIRED (not optional); v1 string-form deprecated** — partial; structured form is accepted and legacy is tagged `legacy_string_form: true`. Making structured REQUIRED (and rejecting legacy outright) is a v3-cycle decision that needs an analyst-side flag day.
- **Output-manifest hashing chain so the manifest itself is a tamper-evident binding of inputs → outputs → analyst signoff** — the crypto-signoff stub provides the leaf signing primitive; the full chain (inputs hashed by downstream skill manifest → engine output manifest → SOP checklist → crypto signoff over all of the above) needs each downstream skill to emit a hash of its inputs that the engine can pin. Tracked separately.

Remaining v2 work: real Sigstore + Fulcio + OIDC identity binding, full hashing-chain implementation, deprecation flag day for legacy override strings. No target release; will ship when the engine's external-review record (independent reproduction memo + AACE TCM Forum submission) makes v1 procedural signoff the limiting factor.

## Validation surface roadmap

- **P6 comparison matrix population** — Dana's action; cases 1-13 are populated from a single capture taken on 2026-08-11 against Primavera P6 Professional 23.12, and the matrix now stands 13 / 13 PASS. That result is fitted, not blind: the first capture scored 6/13 and five divergence families were then corrected against P6's pinned answers, so it is a calibration record. The held-out capture it lacked now exists: [`validation/held-out/`](validation/held-out/), set H1 (2026-10-13), 195 of 206 unfinished activities on all seven fields. (#6 / Q3) Engineering scaffolding shipped in v2.9.34 — `scripts/validate-p6-comparison.js` validates populated CSVs against schema + engine-column accuracy; `docs/p6-comparison-schema.md` documents the format.
- **Real-XER corpus** — closed 2026-09-08, superseded by the private oracle harness (see #8). No public corpus is planned.
- **1k-10k DAG fixtures** — first 1k DAG fixture shipped v2.9.34 (`13-large-1000-dag-branching`, 10-phase diamond cascade with branching + merging). Expansion toward 10k DAG with parametric topology is a future engineering item.
- **MPXJ Java-bridge crossval** — engineering roadmap; second-implementation external verification beyond JS↔Python parity. (DAUBERT §10)
- **AACE TCM Forum submission** — Dana's action; formal peer review path. (DAUBERT §3 / §10)

## How this file is used

1. **Before any "audit-closed" claim**, every item flagged by an audit must appear here with a CLOSED / ACCEPTED-LIMITATION / OPEN status. Items not here are silently outstanding.
2. **Cross-exam-prep responses** in [`docs/cross-exam-prep.md`](docs/cross-exam-prep.md) are keyed to the Q# column. ACCEPTED-LIMITATION items always have a Q#.
3. **OPEN items** make the engine's roadmap visible to opposing counsel and to the trier of fact. That visibility is the forensic-discipline posture — better than silently leaving items out.

## Status at v2.9.43 (reviewed 2026-09-07)

No audit item changed status between v2.9.39 and v2.9.43; the two releases since v2.9.39 moved the validation surface, not the register:

- **v2.9.42, v2.9.43 (retained-logic wave, 2026-09-02).** Progress-override and retained-logic scheduling aligned to P6 semantics on an empirical rule set (380 of 380 observed P6 outcomes reproduced in the private oracle harness). Cross-validation at v2.9.42 reads 1,009 of 1,015 field comparisons executed, 6 not compared, 0 failures, across 46 fixtures (`validation.html` on the practice site records the run). JS unit tests 1,273.
- **Reported-figures fix (2026-09-03).** Five defects in the figures that reach a deliverable face were fixed and deployed on the hosted server; no engine math changed.
- **Item 6 stays as recorded:** 13 / 13 is fitted to the one 2026-08-11 capture. The independent held-out capture (about one hour in P6) remains Dana's action and is the only thing that turns the matrix from fitted to blind.
- **Item 8 closed 2026-09-08** as superseded by the private oracle harness; no public corpus is planned.

## Status at v2.9.45 (reviewed 2026-09-21)

No audit item changed status. v2.9.45 is an engine-math release (finish-constraint instants, see CHANGELOG.md): the cross-validation surface is unchanged at 1,009 of 1,015 comparisons across 46 fixtures, the unit suite grew from 1,288 to 1,306, coverage was re-measured on the new bytes (93.87% statements / 83.09% branches / 94.92% functions), and the 13-case P6 comparison matrix was recomputed under the new engine against the same 2026-08-11 capture, every engine column identical to v2.9.44's. Item 6 stands: that matrix is still fitted to one capture, and the held-out capture remains Dana's action.

## Status at v2.9.46 (reviewed 2026-09-22)

No audit item changed status. v2.9.46 is an engine-math release (retained-logic pass-through, SS_U, PO_SNAP; see CHANGELOG.md): the cross-validation surface grew from 46 to 53 fixtures (7 new ones exercising the three changes directly) and from 1,009 of 1,015 to 1,167 of 1,183 comparisons, still 0 failures; the unit suite grew from 1,306 to 1,307 (RL-5/RL-6/RL-7 re-pinned to the SS_U-correct values rather than added as new tests); coverage was re-measured on the new bytes (93.81% statements / 82.63% branches / 94.96% functions); the 13-case P6 comparison matrix was recomputed under the new engine against the same 2026-08-11 capture and reads 13 / 13 with zero changed rows. Item 6 stands: that matrix is still fitted to one capture, and the held-out capture remains Dana's action.

## Status at v2.9.47 (reviewed 2026-09-23)

No audit item changed status. v2.9.47 is an engine-math release (the unexpired lag off started and completed work, "lag from Actual Start", no lag from started work into completed work; see CHANGELOG.md).
- The cross-validation surface grew from 53 to 82 fixtures (29 new ones exercising the changes directly) and from 1,167 of 1,183 to 1,957 of 2,011 comparisons, still 0 failures.
- The unit suite grew from 1,307 to 1,315.
- Coverage was re-measured on the new bytes: 93.95% statements / 83.08% branches / 95.20% functions.
- The 13-case P6 comparison matrix was recomputed under the new engine against the same 2026-08-11 capture. It reads 13 / 13 with zero changed rows.

Item 6 stands: that matrix is still fitted to one capture, and the held-out capture remains Dana's action. The new rules were measured in P6 itself, on probe projects scheduled and read back from its database. Those probes are not a held-out capture of the comparison matrix.

## Status at v2.9.48 (reviewed 2026-09-27)

No audit item changed status. v2.9.48 changes no scheduling arithmetic; it fixes two display fields and the Daubert disclosure text (see CHANGELOG.md).
- A completed activity's `ef_last_worked_date` / `lf_last_worked_date` print its actual finish date when that finish carries its closing time, as P6 prints it.
- `buildDaubertDisclosure` states the harness's current figures (82 fixtures, 1957 of 2011, 54 skipped), and its gate R-v298-B10 reads them from `validation/crossval-summary.json`.
- The cross-validation surface is unchanged at 1,957 of 2,011 comparisons across 82 fixtures, 0 failures.
- The unit suite grew from 1,315 to 1,325.
- Coverage was re-measured on the new bytes: 94.05% statements / 83.20% branches / 95.20% functions.
- The 13-case P6 comparison matrix was re-run on the new bytes against the same 2026-08-11 capture. It reads 13 / 13 with zero changed rows.

Item 6 stands: that matrix is still fitted to one capture, and the held-out capture remains Dana's action.

## Status at v2.9.49 (reviewed 2026-09-27)

No audit item changed status. v2.9.49 is an engine-math release measured on Primavera P6 Professional 23.12.1's own F9 of the website demo update at three data dates: the Must Finish By, the resume date, completed-to-completed links, free float to a completed successor, and what `parseXER` hands on (see CHANGELOG.md). Its change class is Dana's decision under the operator procedure.
- The cross-validation surface grew from 82 to 99 fixtures (17 new ones exercising the changes directly) and from 1,957 of 2,011 to 2,465 of 2,539 comparisons, still 0 failures. F75 moves to the measured value and is re-described.
- The unit suite grew from 1,325 to 1,345.
- Coverage was re-measured on the new bytes: 94.30% statements / 83.43% branches / 95.30% functions.
- The 13-case P6 comparison matrix was re-run on the new bytes against the same 2026-08-11 capture. It reads 13 / 13 with zero changed rows.
- Three demo-update capture cases (16-18) join it: all 291 open activities match P6 on early and late dates and total and free float at each of the three data dates.

Item 6 stands: the 13-case matrix is still fitted to one capture, and the held-out capture remains Dana's action. The demo-update cases are fitted too: the v2.9.49 rules were derived from them, so they are not the held-out capture either.

## Status at v2.9.50 (reviewed 2026-10-03)

No audit item changed status. v2.9.50 changes what `parseXER` hands on, not the scheduling arithmetic: it returns the Must Finish By whatever SCHEDOPTIONS `sched_use_project_end_date_for_float` says, because Primavera P6 Professional 23.12.1 applied it under `N` ("opened projects") with one project open on its own F9 of the synthetic Larchmere update at three data dates (see CHANGELOG.md). Its change class under the operator procedure is A (computational).
- The cross-validation surface grew from 99 to 101 fixtures (2 pinning the measured shape) and from 2,465 of 2,539 to 2,623 of 2,705 comparisons, still 0 failures.
- The unit suite grew from 1,345 to 1,346.
- Coverage was re-measured on the new bytes: 94.38% statements / 83.53% branches / 95.30% functions.
- The 13-case P6 comparison matrix was re-run on the new bytes against the same 2026-08-11 capture. It reads 13 / 13 with zero changed rows.
- Three Larchmere capture cases (19-21) join it: all 256 open activities match P6 on early and late dates and total and free float at each of the three data dates. The three demo-update capture cases v2.9.49 added (16-18) were withdrawn: the demo schedule they were built from is no longer published.

Item 6 stands: the 13-case matrix is still fitted to one capture, and the held-out capture remains Dana's action. The Larchmere cases are a second network the scheduling arithmetic was not fitted to, but the `parseXER` rule for "opened projects" was derived from them, and they are not a re-capture of the 13 cases.

## Status at v2.9.51 (reviewed 2026-10-04)

No audit item changed status. v2.9.51 changes what `parseXER` hands on, not the scheduling arithmetic: it keeps every completed activity, with its actual dates and no remaining duration, as P6 keeps it, where it used to drop each completed non-milestone with its relationships. It also prints the float burndown chart's text in ink at 12 px (the footer at 11 px), and the chart grows to hold its whole legend.
- The unit suite grew from 1,346 to 1,352.
- The cross-validation surface is unchanged: 101 fixtures, 2,623 of 2,705 comparisons, 0 failures.
- Coverage was re-measured on the new bytes: 94.38% statements / 83.61% branches / 95.30% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before on the new bytes.

Item 6 stands.

## Status at v2.9.52 (reviewed 2026-10-07)

No audit item changed status. v2.9.52 changes the scheduling arithmetic in two places, each measured on Primavera P6 Professional 23.12.1's own F9 of synthetic probe projects (see CHANGELOG.md): with "Use Expected Finish Dates" on it re-sizes the remaining work of each unfinished activity carrying an expected finish so it ends there, and on work already under way it drops the early side of Finish On or After, Finish On and Mandatory Finish. Its change class under the operator procedure is A (computational).
- The unit suite grew from 1,352 to 1,371.
- The cross-validation surface grew from 101 to 106 fixtures (5 pinning the measured shapes) and from 2,623 of 2,705 to 3,202 of 3,288 comparisons, still 0 failures.
- Coverage was re-measured on the new bytes: 94.39% statements / 83.41% branches / 95.48% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before on the new bytes.

Item 6 stands: the probe projects are fitted to the rules they measured, so they are not the held-out capture either.

## Status at v2.10.25 (reviewed 2026-12-29)

v2.10.25 reads a calendar record P6 cannot bind (flagged `p6_fallback`: its data blank, or corrupt) as P6's internal
Standard day in the day pass, as the hours pass already did, and reads a day's working periods in time order in both
passes, as P6 Professional 23.12 works them; the JS engine's day-pass resolvers also read special workdays handed on
in a Set. Both engines, paired. Proposed Class A under PROCEDURE.md §12.1 (computed values move, on those calendars
and that input only), for Dana's decision.
- The unit suite grew from 1,617 to 1,630 (FB-1 to FB-7, TO-1 to TO-4, S15-1 and S15-2); crossval grew from 233 to
  236 fixtures and from 22189 of 22189 to 22270 of 22270 (F238 to F240).
- On the 961 exports on the measuring machine outside its synced folder, none of the 6,211 calendar rows writes a
  day's periods out of time order.
- Coverage was not re-measured on these bytes; DAUBERT.md §2.1 keeps the v2.10.24 measurement.
- The P6 comparison gate and every other release gate pass on the new bytes.

## Status at v2.10.24 (reviewed 2026-12-22)

v2.10.24 fixes forensic strict mode on a level of effort the engine dates separately. Since v2.10.21 the network
leaves a level of effort out and the level of effort pass dates it, but strict mode still stopped the run on its
`task-dropped` ALERT and on each of its links' `dangling-rel`, as if the activity were lost. Once the pass has run, a
level of effort it dated, and a link of one it followed whose ends both resolve, now carry the INFO notice
`loe-separate`; a level of effort it could not date, a WBS summary, and a link with an end that does not resolve keep
the fatal ALERT. Both engines, paired. No computed value moves: the change sets the severity, context and message of
alerts already raised, and nothing else. Class B under PROCEDURE.md §12.1 (what a run says, not what it
computes), decided by Dana 22-Dec-2026.
- The unit suite grew from 1,611 to 1,617 (six strict-mode checks: dated separately with the same dates, network and
  three INFO notices; a missing end, an unrelated dangling link, a WBS exclusion, a duplicate level of effort code and
  a run with no hours pass each still stop); crossval stays at 233 fixtures and 22189 of 22189.
- Coverage on the v2.10.24 bytes: 94.44% statements / 83.17% branches / 96.99% functions.
- The P6 comparison gate, the held-out level of effort test (278 of 278 on status and actual dates, 271 of 271
  unfinished on all five fields) and every other release gate pass on the new bytes.
- The change was committed on 17-Dec-2026 (`cb099e1`) under the label 2.10.23, and from 21-Dec-2026 the hosted
  service's bundled engine carried it under that label; this release gives it its own number.

## Status at v2.10.23 (reviewed 2026-11-29)

v2.10.23 hands back the level of effort `parseXER` leaves out of the network (`getLevelOfEffort()`), dates a level of
effort through the links P6 probe rounds 5 and 6 measured (an SS or SF out of it, an SF into it, a link between two
of them), finishes one nothing follows at the data date as P6 does, and reads a network activity from its own row.
Class A under PROCEDURE.md §12.1 for the level of effort only; no network activity moves.
- The 44 probe projects: before the change 9 of 20 and 13 of 24 matched P6, after it 20 of 20 and 24 of 24 on every
  activity (a fit to them). No network activity differed in any probe.
- Census of 1,789 exports against v2.10.22, the level of effort not handed in: every field of all 344,150
  unfinished activities identical.
- The same exports with and without `getLevelOfEffort()`'s rows handed in (`successors_left_out` handed on): every
  field of all 344,150 unfinished network activities identical; 639 of 639 level of effort dated.
- Held-out sets H8 to H30 (`tests/p6-heldout-loe.test.js`, now through `getLevelOfEffort()`): 278 of 278 on status
  and actual dates, 271 of 271 unfinished on all five fields, as v2.10.22.
- The skills' corrected update on the P6 database: 887 of 892 on all five fields, as v2.10.22 on the
  projects it held then; 37 of 37 in the probe projects it now holds as well.
- The unit suite grew from 1,595 to 1,611 (LF-1 to LF-9, LE-30, LE-31 to LE-36); crossval stays at 233 fixtures
  and 22189 of 22189.
- Coverage on the v2.10.23 bytes: 94.44% statements / 83.11% branches / 96.98% functions.
- Held-out sets H1 to H30, re-scored in diagnosis mode: 8,850 of 8,850 rows, as on v2.10.22.
- **CLOSED:** `parseXER` and `getTasks()` leave a level of effort out, so it is dated only when a caller hands the
  rows in (v2.10.22's second OPEN): `getLevelOfEffort()` hands them back.
- **CLOSED:** a level of effort linked SF, or SS from itself, is not dated through that link (v2.10.22's third
  OPEN): P6 probe round 5 measured them, and both engines follow them.
- **CLOSED:** P6 progressed a level of effort nothing had progressed (probe round 5, LPN1 and LPL3): round 6 found
  the rule, and both engines follow it.
- **OPEN:** a level of effort handed to `computeCPM` still raises the `task-dropped` ALERT and each of its links a
  `dangling-rel` ALERT (v2.9.42), though `computeCPM` dates it from those links; both are fatal under forensic strict
  mode unless overridden.
- **OPEN:** a level of effort handed in finished keeps the dates it is handed; whether P6 revisits one it finished at an
  earlier F9 is not measured on any input file.
- **OPEN:** not measured on any probe: an SS or SF out of a level of effort to work already started, an SF into it
  from work already started, a link from another level of effort under way, a level of effort with no successor
  dated only by another one, and a data date at midnight.

## Status at v2.10.22 (reviewed 2026-11-28)

v2.10.22 gives a level of effort the status and actual dates P6 sets on it at the F9. Class A under PROCEDURE.md §12.1
for the level of effort only; the network, which leaves it out, does not move.
- Census of 1,789 exports against v2.10.21: every field of all 344,150 unfinished activities identical.
- Held-out sets H8 to H30 (`tests/p6-heldout-loe.test.js`): status and actual dates of 278 of 278 level of effort
  against P6's, and 271 of 271 unfinished on all five fields with nothing of P6's laid over (v2.10.21: 266 of 271).
  Fitted: the rule was measured on the P6 database and these sets together.
- The skills' corrected update on the P6 database: 887 of 892 on all five fields, as v2.10.21.
- The unit suite grew from 1,588 to 1,595 (LE-23 to LE-29); crossval stays at 233 fixtures and 22189 of 22189.
- Coverage on the v2.10.22 bytes: 94.28% statements / 82.90% branches / 96.92% functions.
- Held-out sets H1 to H30, re-scored in diagnosis mode: 8,850 of 8,850 rows, as on v2.10.21.
- **CLOSED:** P6 starts a level of effort itself at the F9 from its predecessors' progress (v2.10.21's first OPEN).
- **OPEN:** a level of effort handed in finished keeps the dates it is handed; whether P6 revisits one it finished at an
  earlier F9 is not measured on any input file (171 of the 453 finished in the P6 database carry dates the links
  would not give, which fits P6 leaving them alone).
- **OPEN:** `parseXER` and `getTasks()` leave a level of effort out, so it is dated only when a caller hands the rows in.
- **OPEN:** a level of effort linked SF, or SS from itself, is not dated through that link (no measured P6 rule).

## Status at v2.10.21 (reviewed 2026-11-27)

v2.10.21 dates the level of effort. Class A under PROCEDURE.md §12.1 for the level of effort only: each `TT_LOE`
activity handed to `computeCPM` is dated after the hours pass and returned in `result.level_of_effort`; the network,
which leaves it out, does not move.
- Census of 1,789 exports against v2.10.20: every field of all 344,150 unfinished activities identical (`parseXER`
  leaves a level of effort out, so none reaches `computeCPM` on that path).
- Measured on P6's stored dates in a private P6 database (390 projects, 892 unfinished level of effort): each rule
  fits all 892; the skills' corrected update dates 887 of 892 on all five fields, the five others being generated
  projects P6's F9 resized. The held-out replay (`tests/p6-heldout-loe.test.js`): 271 of 271, fitted.
- The unit suite grew from 1,566 to 1,588 (LE-1 to LE-22); crossval stays at 233 fixtures and 22189 of 22189 and does
  not compare `level_of_effort`.
- Coverage on the v2.10.21 bytes: 94.23% statements / 82.81% branches / 96.91% functions.
- Held-out sets H1 to H30, re-scored in diagnosis mode: 8,850 of 8,850 rows, as on v2.10.20.
- **OPEN:** P6 starts a level of effort itself at the F9 from its predecessors' progress; the engine dates it from
  the actual dates it is handed and does not model that start.
- **OPEN:** `parseXER` and `getTasks()` leave a level of effort out, so it is dated only when a caller hands the rows in.
- **OPEN:** a level of effort linked SF, or SS from itself, is not dated through that link (no measured P6 rule).

## Status at v2.10.20 (reviewed 2026-11-21)

v2.10.20 reads the computed MFP float path off the hours pass, closing the item v2.10.16 left open ("MFP is computed
on the whole-day float and is not checked against the hours pass"). Class A under PROCEDURE.md §12.1: one reported
result moves, the computed MFP path of `computeCPMWithStrategies` (and LPM where a blank calendar id or an empty
calendar entry had withheld it falsely). `computeCPM` does not move.
- Census of 864 exports against v2.10.19: `computeCPM` identical on 286,461 unfinished activities; LPM and TFM
  identical; MFP changed in 75 files. Against P6's stored float paths (56 exports): 7 agree better, 0 worse.
- The unit suite grew from 1,554 to 1,566 (MF-1 to MF-12); crossval stays at 233 fixtures and 22189 of 22189.
- Coverage on the v2.10.20 bytes: 94.12% statements / 83.21% branches / 96.76% functions.
- Held-out sets H1 to H30, re-scored in diagnosis mode: 8,850 of 8,850 rows, as on v2.10.19.
- **OPEN:** the computed MFP is the engine's total-float approximation of P6's multiple float path, not P6's
  algorithm; ranking completed predecessors after unfinished ones agreed better with P6 on the 6 November census but
  changes more schedules, and is not in this release.

## Status at v2.10.19 (reviewed 2026-11-21)

v2.10.19 discloses an as-built FS overlap: a successor whose actual start is earlier than its FS predecessor's
actual finish, or than a predecessor still in progress, raises a WARN with the stable code
`out-of-sequence-fs-overlap` (Cedarline Stress Test ISSUE-5, 21 November 2026). It is not fatal in strict mode,
because P6 schedules the overlap under retained logic. Nothing computed moves (Class B under PROCEDURE.md §12.1).
- The unit suite grew from 1,546 to 1,554 (OOS-FS-1 to 8); crossval stays at 233 fixtures and 22189 of 22189.
- Coverage on the v2.10.19 bytes: 94.08% statements / 82.63% branches / 97.10% functions.
- Held-out sets H1 to H30, re-scored in diagnosis mode: 8,850 of 8,850 rows, as on v2.10.18.
- Nothing else is opened or closed.

## Status at v2.10.18 (reviewed 2026-11-21)

v2.10.18 closes the forensic strict-mode findings of a third-party audit of v2.10.17 (20 November 2026): a missing or
unknown calendar, a missing or unreadable data date with only started work remaining, an impossible clock time in a
data date, and a malformed Must Finish By each now stop a strict-mode run (Class A on invalid input only; CHANGELOG.md
v2.10.18). The disclosure no longer claims compatibility with proposed FRE 707, and the release process now writes
VERIFY_RELEASE.md in the release commit and runs the client-name scanner in CI.
- The unit suite grew from 1,524 to 1,546 (V21018-1 to V21018-4 and the strict-mode fixtures' calendars); the
  cross-validation surface stays at 233 fixtures and 22189 of 22189 comparisons.
- Coverage on the v2.10.18 bytes: 94.05% statements / 82.60% branches / 97.09% functions.
- Held-out sets H1 to H30, re-scored in diagnosis mode: 8,850 of 8,850 rows, as on v2.10.17.
- Open, not engine code: npm `latest` serves v2.9.19; the verified Git release is the supported channel.
- Nothing else is opened or closed: the items open at v2.10.17, below, stand.

## Status at v2.10.17 (reviewed 2026-11-09)

v2.10.17 changes no code in this repository's engine (Class C, inert, under PROCEDURE.md §12.1): `cpm-engine.js` and
`python_reference/cpm.py` differ from v2.10.16 only in their version string. The release records the Python
engine that CPP's analysis skills and hosted tools run counting working days by whole weeks instead of day by
day, with every computed value identical; a DCMA-14 Critical Path Test in those skills that stopped at its time
limit can now finish (CHANGELOG.md v2.10.17).
- The unit suite stays at 1,524, and the cross-validation surface at 233 fixtures and 22189 of 22189
  comparisons.
- Coverage is unchanged on the v2.10.17 bytes: 93.98% statements / 82.41% branches / 97.07% functions.
- Held-out sets H1 to H30, re-scored in diagnosis mode: 8,850 of 8,850 rows, as on v2.10.16.
- Nothing is opened or closed: the items open at v2.10.16, below, stand.

## Status at v2.10.16 (reviewed 2026-11-06)

v2.10.16 closes a defect found on 5 November 2026 by an automated review: on part-day work the driving predecessor,
the longest path, the TFM set and the TIA impact were read off the whole-day pass and could disagree with the
minute-level dates. The driver, the longest path and the TIA impact are now checked against the hours pass and
withheld, with an ALERT, where the hours pass disagrees; TFM reads the printed float (Class A under PROCEDURE.md
§12.1). On the 1,502 exports that schedule on the measuring machine, per activity only
`driving_predecessor` moves, on 305 activities; LPM is withheld in 149 files, and
the TFM set changes in 339, where it now equals the critical flags.
- **CLOSED:** a whole-day driver, longest path or TIA impact reported where the hours pass contradicts it, and a TFM
  set read off the whole-day float (CHANGELOG.md v2.10.16).
- The unit suite grew from 1,515 to 1,524 (DG-1 to DG-9).
- The cross-validation surface stays at 233 fixtures and 22189 of 22189 comparisons.
- Coverage re-measured on the v2.10.16 source: 93.98% statements / 82.41% branches / 97.07%
  functions.
- **OPEN:** the engine withholds; it does not derive the driver at minute resolution. 130 drivers on
  P6-flagged activities still disagree with P6 and are not caught, nor is a longest path traced through one of them.
  Deriving the driver from a minute-level trace of the driving relationships is the fix; this release does not
  contain it.
- **OPEN:** not checked: a whole-day driver that is the data date, a constraint or an external date; resource
  dependent work with driving assignments, and work under an expected finish, when a finish link is among its
  drives.
- **CLOSED in v2.10.20:** MFP is computed on the whole-day float and is not checked against the hours pass.
- **OPEN (carried from v2.10.15):** that P6 schedules a blank lag as zero is not measured on the measuring machine's
  P6, and `parseXER` reads a lag such as `2abc` as its leading number without an alert.
- **OPEN (carried from v2.10.14):** `driving_predecessor` is not among the cross-validated fields. The Python
  reference now carries the same check, so the field could be compared; adding a field to the harness is its own
  change, with its own run over the 233 fixtures, and was not made in this release.
- **OPEN (carried from v2.10.13):** the whole-day pass does not model times of day or the resources' own calendars.

## Status at v2.10.15 (reviewed 2026-11-01)

v2.10.15 closes issue #17, reported by an outside user. From v2.9.12, `parseXER` dropped, with a `lag-non-finite`
ALERT, any relationship whose `lag_hr_cnt` was blank; a P6 6.0 export leaves zero lags blank. It now reads a blank or
missing lag as zero, as it did through v2.9.11. Only a file with a blank or missing `lag_hr_cnt` moves (change class A
under the operator procedure); none of the 1,477 exports in the measuring machine's working folders has one.
- **CLOSED:** issue #17, a blank lag (CHANGELOG.md v2.10.15).
- The unit suite grew from 1,510 to 1,515 (BL-1 to BL-5).
- The cross-validation surface stays at 233 fixtures and 22189 of 22189 comparisons; the harness does not run
  `parseXER`.
- Coverage re-measured on the new bytes: 93.89% statements / 82.25% branches / 96.98% functions.
- **OPEN:** that P6 schedules a blank lag as zero is not measured on the measuring machine's P6; it rests on the
  reporter's export. A hand-edited XER with a blank lag, imported into that P6, would measure it.
- **OPEN:** `parseXER` reads a lag with a leading number and trailing text (`2abc`) as that number without an alert,
  where `computeCPM`'s strict parse would reject it. No lag in the measuring machine's exports has one.
- **OPEN (carried from v2.10.14):** where the data date holds the remaining work of an activity under way, P6's
  driving-path flag goes on into the as-built history; the engine records the data date (see the v2.10.14 status).
- **OPEN (carried from v2.10.14):** `driving_predecessor` is not among the cross-validated fields.
- **OPEN (carried from v2.10.13):** other pairs of a constraint and a mandatory date on work under way have no probe.
- **OPEN (carried from v2.10.13):** the whole-day pass does not model times of day or the resources' own calendars,
  so the hours-pass rules on resource dependent work are not in it.

## Status at v2.10.14 (reviewed 2026-10-25)

v2.10.14 closes TD-1, found on a real delay claim: the recorded driver of work under way named what would have
driven its actual start, chosen in list order in the Python reference. It now names what holds the remaining
work, in both engines. No date, float or critical flag moved in any measurement; driving-path membership does
(change class A under the operator procedure).
- **CLOSED:** TD-1, the driver of work under way (CHANGELOG.md v2.10.14).
- The unit suite grew from 1,500 to 1,510 (T-TD1-1 to T-TD1-10).
- The cross-validation surface stays at 233 fixtures and 22189 of 22189 comparisons. `driving_predecessor` is not a
  compared field, so JS = Python on it was measured apart: the P6 database (949 projects, 193,868
  activities) and 7,000 generated schedules (363,876 activities), every record equal.
- Coverage re-measured on the new bytes: 93.88% statements / 82.25% branches / 96.98% functions.
- **OPEN:** where the data date holds the remaining work of an activity under way (284 of the 1,208 flagged
  activities under way on the measuring machine's database), the engine records the data date and its LPM strategy
  stops there; P6's driving-path flag goes on into one of the predecessors on 219 of them. CPP's path-explorer walks
  on (its as-built step) and reaches the predecessor P6 flags on 79 of the 219. What P6 reads to flag the rest is
  not measured.
- **OPEN:** `driving_predecessor` is not among the cross-validated fields.
- **OPEN (carried from v2.10.13):** other pairs of a constraint and a mandatory date on work under way have no probe.
- **OPEN (carried from v2.10.13):** the whole-day pass does not model times of day or the resources' own calendars,
  so the hours-pass rules on resource dependent work are not in it.

## Status at v2.10.13 (reviewed 2026-10-22)

Held-out set H27 scored the released v2.10.12 at 507 of 524; its five causes are **CLOSED** (rules MZ, UM, ZU, ZQ, and AW in place of the first reading, AR). Held-out sets H28 and H29, each drawn after the rules the set before it gave, found eight more causes, all **CLOSED** by the twelve rules of v2.10.13, each measured on synthetic P6 probe projects (179 probes, 937 rows) and so fitted (see CHANGELOG.md). v2.10.13 moves computed values (change class A under the operator procedure). It also reads the activity "Calculate multiple float paths" ends at (rule FK), which no earlier version read, and schedules P6's float-type codes `FT_SS` and `FT_Total` (rule FT), which earlier versions met with an ALERT. Held-out set H30, drawn after all twelve, scored the release bytes once: 675 of 675, all 12 cases clean.
- The unit suite grew from 1,498 to 1,500 (two FT checks); the rules are pinned by the P6 probe replays.
- The cross-validation surface grew from 207 to 233 fixtures and from 17926 of 17926 to 22189 of 22189 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 93.87% statements / 82.26% branches / 96.94% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open: H1 to H30 match P6 on all 8,850 unfinished activities on these bytes.
- **CLOSED:** v2.10.12's first OPEN item. H27 and H28 drew start milestones with an expected finish (17 and 24, all matching). A Finish On or Before beside a Mandatory Finish on work under way (UM), an assignment with no units and no units per hour on work under way (ZU) and float paths ending at an activity set in P6 (FK) are measured and held out; H28 drew 18 pairs of a constraint and a mandatory date on work under way, all matching.
- **OPEN:** other pairs of a constraint and a mandatory date on work under way have no probe.
- **OPEN:** the whole-day pass does not model times of day or the resources' own calendars, so the hours-pass rules on resource dependent work are not in it.

## Status at v2.10.12 (reviewed 2026-10-19)

Held-out set H22 scored v2.10.11 at 268 of 271; its one difference, a Mandatory Finish under an expected finish (H22-06 A1120), is **CLOSED** (rule XP). Held-out sets H23, H24 and H25, each drawn after the rules the set before it gave, found 14 more shapes, all **CLOSED** by the twenty-one rules of v2.10.12, each measured on synthetic P6 probe projects (49 probes, 1,254 rows) and so fitted (see CHANGELOG.md). v2.10.12 moves computed values (change class A under the operator procedure). It also reads "Calculate multiple float paths" (rule FP), which no earlier version read. Held-out set H26, drawn after all twenty-one, scored the release bytes once: 407 of 407, all 12 cases clean, through one deviation from its protocol committed before any value was compared (a defect of the test generator, `validation/held-out/H26/DEVIATION.md`).
- The unit suite stays at 1,498; the rules are pinned by the P6 probe replays.
- The cross-validation surface grew from 183 to 207 fixtures and from 12,887 of 12,887 to 17,926 of 17,926 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.16% statements / 82.70% branches / 96.94% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open: H1 to H26 match P6 on all 6,412 unfinished activities on these bytes.
- **CLOSED:** v2.10.11's two OPEN items. H22 drew XL (4 activities), XC (4) and OC's edges; the Python reference raises the JS engine's activity-level input alerts.
- **OPEN:** not measured: a start milestone with an expected finish in a held-out set, a second constraint on work under way beside a mandatory date, an assignment with no units per hour on work under way, and float paths ending at an activity chosen in P6.
- **OPEN:** the whole-day pass does not model times of day or the resources' own calendars, so the hours-pass rules on resource dependent work are not in it.

## Status at v2.10.11 (reviewed 2026-10-18)

Held-out set H20 scored v2.10.10 at 195 of 198; its one difference, an expected finish on As Late As Possible work (H20-11 A1130), is **CLOSED** (rule XL). v2.10.11 moves computed values (change class A under the operator procedure). It also reads "Make open-ended activities critical" (rule OC), which no earlier version read, and drops the early side of a finish constraint on work not yet started under an expected finish (rule XC). All three were measured on 13 synthetic P6 probe projects (328 rows) and so are fitted (see CHANGELOG.md). Held-out set H21, drawn after them and the first set to draw the open-ended option, scored the release bytes once: 205 of 205, all 12 cases clean.
- The unit suite stays at 1,498; XL, OC and XC are pinned by the P6 probe replays.
- The cross-validation surface grew from 174 to 183 fixtures and from 11,776 of 11,776 to 12,887 of 12,887 comparisons, 0 skipped, still 0 failures. The Python reference now raises the JS engine's four relationship alerts.
- Coverage was re-measured on the new bytes: 94.60% statements / 82.96% branches / 96.90% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open: H1 to H21 match P6 on all 4,776 unfinished activities on these bytes.
- **OPEN:** XL and XC have no held-out activity yet, and neither have OC's edges; H21 drew none of those shapes.
- **OPEN:** the Python reference does not raise the JS engine's activity-level input alerts (a missing, padded or duplicate activity code, an empty network).

## Status at v2.10.10 (reviewed 2026-10-18)

Held-out set H17 scored v2.10.9 at 207 of 208; its one difference, H17-10 A1070's early finish, is **CLOSED**. v2.10.10 moves computed values (change class A under the operator procedure). Rule ZP was measured on seven synthetic P6 probe projects (168 rows) and so is fitted (see CHANGELOG.md). The Python engine no longer runs RL where no bound was taken (held-out H18-08 A1120, fixture F178). Held-out set H18, drawn after ZP, scored 208 of 208. Held-out set H19, drawn after both, scored the release bytes once: 216 of 216, all 12 cases clean, on schedules dated before or across 1 January 2020.
- The unit suite stays at 1,498; ZP is pinned by the P6 probe replays.
- The cross-validation surface grew from 172 to 174 fixtures and from 11,612 of 11,612 to 11,776 of 11,776 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.64% statements / 83.22% branches / 96.90% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open: H1 to H19 match P6 on all 4,373 unfinished activities on these bytes.

## Status at v2.10.9 (reviewed 2026-10-18)

The lag off a suspended predecessor, one of the shapes DAUBERT.md listed as not measured, is **CLOSED**. v2.10.9 moves computed values (change class A under the operator procedure): rule SU, measured on five synthetic P6 probe projects (92 rows) and so fitted, with the backward count measured on held-out cases H13-03 and H13-10 (see CHANGELOG.md). An RB bound in a midday break, listed as not measured at v2.10.8, is measured and needs no change. No new held-out set was drawn; H1 to H16 still match P6 on all 3,741 unfinished activities.
- The unit suite stays at 1,498; the rule is pinned by the P6 probe replays.
- The cross-validation surface grew from 170 to 172 fixtures and from 11,390 of 11,390 to 11,612 of 11,612 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.64% statements / 83.23% branches / 96.90% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open.

## Status at v2.10.8 (reviewed 2026-10-18)

The situations held-out sets H8 to H15 found are **CLOSED**. v2.10.8 moves computed values (change class A under the operator procedure): seventeen rules for resource dependent work, suspended work under progress override, completed successors and mandatory constraints under a Must Finish By, each measured on synthetic P6 probe projects (949 rows) and so fitted (see CHANGELOG.md). Held-out set H16 then scored these bytes once at 217 of 217, all 12 cases clean, where v2.10.7 gives 136.
- The unit suite stays at 1,498; the new rules are pinned by the P6 probe replays.
- The cross-validation surface grew from 168 to 170 fixtures and from 11,149 of 11,149 to 11,390 of 11,390 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.63% statements / 83.35% branches / 96.87% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open.

## Status at v2.10.7 (reviewed 2026-10-16)

The day-number epoch limitation (audit HIGH R12) and H6's two differences are **CLOSED**. v2.10.7 moves computed values (change class A under the operator procedure): day numbers count from 1 January 1900, so the whole-day pass keeps the dates of a schedule dated before 2020 and an actual start on 1 January 2020; As Late As Possible work under way slides over a start-to-start or start-to-finish lag by only its unexpired part; and under "Calculate start-to-start lag from: Actual Start" a start-to-start link out of completed work carries no date from unfinished work (see CHANGELOG.md). The two rules were measured on eight P6 probes, so they are fitted. Held-out set H7 then scored these bytes once at 242 of 242, all 12 cases clean, deciding the start-to-start rule on eight activities; it drew no case for the As Late As Possible rule.
- The unit suite grew from 1,489 to 1,498.
- The cross-validation surface grew from 162 to 168 fixtures and from 10,350 of 10,350 to 11,149 of 11,149 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.71% statements / 83.74% branches / 96.88% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open.

## Status at v2.10.6 (reviewed 2026-10-14)

H4's two differences are **CLOSED**. v2.10.6 moves computed values (change class A under the operator procedure): under progress override, As Late As Possible work slides past an FS or SS link into a successor already under way, and a Mandatory Start or Mandatory Finish on work not started sets its own late date whatever its successors need, the earlier pin governing where an activity carries both (see CHANGELOG.md). The rules were measured on four P6 probes, so they are fitted; held-out set H5 then scored these bytes once at 205 of 205, all 12 cases clean, though its draw gave neither rule a value to decide.
- The unit suite grew from 1,485 to 1,489.
- The cross-validation surface grew from 159 to 162 fixtures and from 9,873 of 9,873 to 10,350 of 10,350 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.67% statements / 83.22% branches / 96.86% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- No held-out difference is open.

## Status at v2.10.5 (reviewed 2026-10-14)

No audit item changed status. v2.10.5 moves computed values (change class A under the operator procedure), only for relationships an integration adds with a lag in days: under the successor lag calendar such a lag now becomes hours on the predecessor's calendar, as P6 converts a lag entered in days (see CHANGELOG.md). The rule is in the P6 help and was measured on two P6 probes, so it is fitted; no held-out set was drawn, because no XER case can carry such a relationship, and no value read from an XER moved.
- The unit suite grew from 1,481 to 1,485.
- The cross-validation surface grew from 158 to 159 fixtures and from 9,836 of 9,836 to 9,873 of 9,873 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.62% statements / 82.73% branches / 96.84% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- H4's two differences remain **OPEN**.

## Status at v2.10.4 (reviewed 2026-10-14)

No audit item changed status. v2.10.4 moves computed values (change class A under the operator procedure): under progress override a start-to-start or start-to-finish link out of work under way is laid from the data date; a milestone applies no constraint of its other end; on timed work a lead that lands on a close stays there as the late start; and under "Use Expected Finish Dates" a milestone sits no earlier than its expected finish (see CHANGELOG.md). The rules came from held-out set H3 and the local P6 database and were measured on P6 probes, so the probes are fitted; held-out set H4 then scored these bytes once. The lag-calendar ALERT was reworded (class B, text only).
- The unit suite grew from 1,468 to 1,481.
- The cross-validation surface grew from 151 to 158 fixtures and from 8,745 of 8,745 to 9,836 of 9,836 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.62% statements / 82.71% branches / 96.84% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.

## Held-out set H4 (2026-10-14)

The held-out comparison of the v2.10.4 candidate ran in the order H1 to H3 set:

- The candidate engine and H4's protocol were pushed first (`e453720`), naming drand round 6551257.
- The 12 cases were generated from that round's randomness once it was published, and pushed before P6 saw any of them (`6cf70e3`).
- Each case was scheduled by Primavera P6 Professional 23.12.1 on its own.
- `cpm-engine.js` 2.10.4 (SHA-256 `c7301582…`, the bytes this release ships) was scored against P6 once (`f80ee71`).

The result is 233 of 237 unfinished activities matching P6 on all seven fields ([`H4/RESULT.md`](validation/held-out/H4/RESULT.md)). v2.10.3 gives the same 233: H4's draw gave none of the new rules a value to decide, so it neither confirms nor contradicts them. Two differences remain, both present in v2.10.3:

- **OPEN**: As Late As Possible work under way under progress override whose finish-to-start successor has started (P6 slides it to its late dates);
- **OPEN**: a Mandatory Start tied in working time with a start-to-start bound that falls on a weekend (P6 prints the mandatory date).

A release that changes either of them is scored on a new held-out set.

## Status at v2.10.3 (reviewed 2026-10-13)

No audit item changed status. v2.10.3 moves computed values (change class A under the operator procedure): on work not started, a Mandatory Start or Finish dated before the data date starts the work at the data date; free float out of work under way into a start-to-start successor runs from the restart; and under progress override a start-to-start or start-to-finish link out of work under way drives from the unexpired lag and holds no free float (see CHANGELOG.md). The rules came from held-out set H2 and were measured on P6 probes, so the probes are fitted; held-out set H3 then scored these bytes once.
- The unit suite grew from 1,461 to 1,468.
- The cross-validation surface grew from 143 to 151 fixtures and from 7,634 of 7,634 to 8,745 of 8,745 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.47% statements / 82.14% branches / 96.77% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- The version-drift gate (`npm run test:version-refs`) matched only 2.9.X versions, so from v2.10.0 it checked no current-version reference; it reads any 2.N.X now.

## Held-out set H3 (2026-10-13)

The held-out comparison of the v2.10.3 candidate ran in the order H1 and H2 set:

- The candidate engine and H3's protocol were pushed first (`1045fb1`), naming drand round 6549889.
- The 12 cases were generated from that round's randomness once it was published, and pushed before P6 saw any of them (`e9545f4`).
- Each case was scheduled by Primavera P6 Professional 23.12.1 on its own.
- `cpm-engine.js` 2.10.3 (SHA-256 `60927cd4…`, the bytes this release ships) was scored against P6 once (`cea208e`).

The result is 244 of 253 unfinished activities matching P6 on all seven fields ([`H3/RESULT.md`](validation/held-out/H3/RESULT.md)). Against v2.10.2 (226 of 253) the release moved 71 values onto P6's and none away; H3 confirmed the mandatory-date rule on one activity and the progress-override rule on two cases, and drew no value for the free-float rule. Three differences remain, all present in v2.10.2:

- **CLOSED in v2.10.4**: under progress override with lag counted from Early Start, a start-to-start link out of work under way where the data date falls at the end of the predecessor's working day (measured on P6 probes; no held-out case has decided it yet);
- **CLOSED in v2.10.4**: a Start On or Before on a finish milestone, which P6 keeps but does not apply (measured on P6 probes; no held-out case has decided it yet);
- **CLOSED in v2.10.4**: a late start set by a start-to-start successor with a negative lag, landing exactly at a lunch break (measured on P6 probes; no held-out case has decided it yet).

A release that changes any of them is scored on a new held-out set.

## Status at v2.10.2 (reviewed 2026-10-13)

No audit item changed status. v2.10.2 moves computed values (change class A under the operator procedure): on work under way, Start On or Before, Start On and Mandatory Start no longer hold the late dates; As Late As Possible slides by free float under way too and past its own late finish; and in the hours pass free float across a lag walks the lag back from the successor (see CHANGELOG.md). The rules came from held-out set H1 and were measured on P6 probes, so the probes are fitted; held-out set H2 then scored these bytes once.
- The unit suite grew from 1,456 to 1,461.
- The cross-validation surface grew from 136 to 143 fixtures and from 6,994 of 6,994 to 7,634 of 7,634 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.45% statements / 81.68% branches / 96.77% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.
- The re-issue gate (`npm run test:reissue`) had stopped reading CHANGELOG entries when their headings changed from an em dash to a hyphen at v2.9.50; it reads both now, and every entry from v2.9.38 forward declares whether engine math changed.

## Held-out set H2 (2026-10-13)

The held-out comparison of the v2.10.2 candidate ran in the order H1 set:

- The candidate engine and H2's protocol were pushed first (`13e699e`), naming drand round 6549541.
- The 12 cases were generated from that round's randomness once it was published, and pushed before P6 saw any of them (`f5e70b5`).
- Each case was scheduled by Primavera P6 Professional 23.12.1 on its own.
- `cpm-engine.js` 2.10.2 (SHA-256 `b0fb8089…`, the bytes this release ships) was scored against P6 once (`831afb4`).

The result is 169 of 171 unfinished activities matching P6 on all seven fields, on the 11 cases the frozen read-back kept, and 174 of 176 on all 12 with the read-back's one false alarm corrected ([`H2/RESULT.md`](validation/held-out/H2/RESULT.md)). Its draw tested only the free-float rule, which it confirmed on both rows the change moved. Two differences remain, both present in v2.10.1:

- **CLOSED in v2.10.3**: a Mandatory Start dated before the data date on work not started (held-out set H3 confirmed the rule on one activity);
- **CLOSED in v2.10.3**: free float to a start-to-start successor out of work under way, under "lag from Actual Start" (measured on P6 probes; no held-out case has exercised it yet).

The read-back fix (rows P6 writes in the second its F9 is stamped are the F9's own) goes into `readback_p6_sqlite.py` before the next set's protocol commit. A release that changes either open item is scored on a new held-out set.

## Held-out capture H1 (2026-10-13)

Item 6 closes. The held-out comparison in [`validation/held-out/`](validation/held-out/) ran in this order:

- The protocol, generator, scorer, read-back and freeze script were pushed first (`72895d3`), naming drand round 6549295.
- The 12 cases were generated from that round's randomness once it was published, and pushed before P6 saw any of them (`287e0b7`).
- Each case was scheduled by Primavera P6 Professional 23.12.1 on its own.
- `cpm-engine.js` v2.10.1 was scored against P6 once (`683f1ab`).

The result is 195 of 206 unfinished activities matching P6 on all seven fields (early and late start and finish to the minute, total and free float in hours, the critical flag), and 7 of the 12 projects on every field. The 11 that differ fall in four situations, all listed in [`H1/RESULT.md`](validation/held-out/H1/RESULT.md):

- a Start On or Before on work already started;
- As Late As Possible on work already started;
- an expected finish before the data date on started work carrying a Start On constraint;
- free float measured across a lag on another calendar.

The engine is not changed against H1. A later release that changes any of these is scored on a new held-out set.

## Status at v2.10.1 (reviewed 2026-10-13)

No audit item changed status. v2.10.1 moves computed values (change class A under the operator procedure): resource-dependent activities are scheduled on their resources' calendars (open at v2.10.0, now closed), an empty calendar record is P6's internal Standard whatever hours it declares, and where the hours pass runs the printed float and the critical codes follow it (see CHANGELOG.md). Measured on P6's own stored dates (319 projects, 95,006 unfinished activities), the engine differs from P6 on 2 activities, both P6 non-fixed points.
- The unit suite grew from 1,435 to 1,456.
- The cross-validation surface grew from 127 to 136 fixtures and from 5,133 of 5,233 to 6,994 of 6,994 comparisons, 0 skipped, still 0 failures.
- Coverage was re-measured on the new bytes: 94.43% statements / 81.72% branches / 96.77% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.

## Status at v2.10.0 (reviewed 2026-10-12)

No audit item changed status. v2.10.0 moves computed values (change class A under the operator procedure): where the caller hands on P6's own hours the engine also schedules in hours and minutes and prints the dates P6 prints (see CHANGELOG.md); resource-dependent activities stay on the activity's calendar (open).
- The unit suite grew from 1,416 to 1,435.
- The cross-validation surface grew from 121 to 127 fixtures and from 4,869 of 4,967 to 5,133 of 5,233 comparisons, still 0 failures.
- Coverage was re-measured on the new bytes: 94.31% statements / 81.45% branches / 96.19% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.

## Status at v2.9.59 (reviewed 2026-10-12)

No audit item changed status. v2.9.59 moves computed values (change class A under the operator procedure): on schedules whose every date sits at a working day's opening or close it closes the differences from Primavera P6 measured on P6's own stored dates (see CHANGELOG.md): a zero-length task's late close, progress override's links into a started activity's finish, and `parseXER` reading the remaining duration as P6 schedules it and keeping zero-length tasks. Schedules worked in part days, where P6 counts hours and the engine whole days, remain open.
- The unit suite grew from 1,409 to 1,416.
- The cross-validation surface grew from 119 to 121 fixtures and from 4,675 of 4,773 to 4,869 of 4,967 comparisons, still 0 failures.
- Coverage was re-measured on the new bytes: 94.33% statements / 82.98% branches / 96.02% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before.

## Status at v2.9.58 (reviewed 2026-10-12)

No audit item changed status. v2.9.58 changes what the engine prints for a milestone, not what it computes: a milestone prints the date of the instant it sits at (a day's opening or its close) for its start and its finish, early and late, as Primavera P6 prints it, measured on P6's own output (see CHANGELOG.md). Its change class under the operator procedure is B (disclosure), by the v2.9.48 precedent.
- The unit suite grew from 1,402 to 1,409.
- The cross-validation surface grew from 116 to 119 fixtures (the milestone shapes) and from 4,244 of 4,342 to 4,675 of 4,773 comparisons, still 0 failures; the dates check now carries the printed finish dates.
- Coverage was re-measured on the new bytes: 94.44% statements / 82.93% branches / 96.02% functions.
- The 13-case P6 comparison matrix reads as before; the Larchmere capture cases (19-21) read as before and gain a printed-dates check, 256 of 256 at each data date.

## Status at v2.9.57 (reviewed 2026-10-11)

No audit item changed status. v2.9.57 adds two inputs and one free-float rule, measured on Primavera P6 Professional 23.12.1's own F9 of a synthetic probe (see CHANGELOG.md): an activity's external early start is a floor on its early start and its external late finish a cap on its late finish, unless "Ignore relationships to and from other projects" is set, and an open end's free float runs to the project's early finish whatever caps its late finish. Its change class under the operator procedure is A (computational).
- The unit suite grew from 1,395 to 1,402.
- The cross-validation surface grew from 114 to 116 fixtures (the probe's shapes with the dates applied and ignored) and from 3,924 of 4,022 to 4,244 of 4,342 comparisons, still 0 failures.
- Coverage was re-measured on the new bytes: 94.53% statements / 83.15% branches / 95.67% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before on the new bytes.

## Status at v2.9.56 (reviewed 2026-10-11)

No audit item changed status. v2.9.56 changes what `parseXER` hands on, not the arithmetic: with no SCHEDOPTIONS table it now reports "Use Expected Finish Dates" on and the predecessor lag calendar, and with those fields blank, Use Expected Finish Dates on and the successor lag calendar, as Primavera P6 Professional 23.12.1 scheduled such files (see CHANGELOG.md). Its change class under the operator procedure is A (computational): a caller forwarding those options gets different dates.
- The unit suite grew from 1,391 to 1,395.
- The cross-validation surface is unchanged (114 fixtures, 3,924 of 4,022 comparisons, 0 failures): `parseXER` has no Python counterpart in the harness.
- Coverage was re-measured on the new bytes: 94.47% statements / 82.97% branches / 95.59% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before on the new bytes.

## Status at v2.9.55 (reviewed 2026-10-11)

No audit item changed status. v2.9.55 changes the float arithmetic in one place, measured on Primavera P6 Professional 23.12.1's own F9 of a synthetic probe under all three total float methods (see CHANGELOG.md): on work under way start float runs from the restart, not the actual start, and an open end's free float is the finish window whatever the float method. A value moves only under start float or the smallest float; under finish float every date, `tf` and free float are unchanged. Its change class under the operator procedure is A (computational).
- The unit suite grew from 1,387 to 1,391.
- The cross-validation surface grew from 112 to 114 fixtures (2 pinning the measured shapes, the first to hand the engines a float method) and from 3,814 of 3,912 to 3,924 of 4,022 comparisons, still 0 failures.
- Coverage was re-measured on the new bytes: 94.45% statements / 82.82% branches / 95.59% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before on the new bytes.

Item 6 stands: the probe projects are fitted to the rule they measured, so they are not the held-out capture either.

## Status at v2.9.54 (reviewed 2026-10-10)

No audit item changed status. v2.9.54 changes the scheduling arithmetic in four places, measured on Primavera P6 Professional 23.12.1's own F9 of a synthetic probe project (see CHANGELOG.md): constraints dated on time the calendar does not work resolve to the next working time; As Late As Possible slides by free float; a finish milestone held by a finish constraint sits at the constraint's instant; and `parseXER` converts hours on the hours a calendar's shifts work when `day_hr_cnt` says otherwise. Its change class under the operator procedure is A (computational).
- The unit suite grew from 1,377 to 1,387.
- The cross-validation surface grew from 108 to 112 fixtures (4 pinning the measured shapes) and from 3,482 of 3,580 to 3,814 of 3,912 comparisons, still 0 failures.
- Coverage was re-measured on the new bytes: 94.44% statements / 82.77% branches / 95.56% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before on the new bytes.

Item 6 stands: the probe project is fitted to the rules it measured, so it is not the held-out capture either.

## Status at v2.9.53 (reviewed 2026-10-09)

No audit item changed status. v2.9.53 changes the scheduling arithmetic in one place, measured on Primavera P6 Professional 23.12.1's own F9 of synthetic probe projects (see CHANGELOG.md): with "Use Expected Finish Dates" on, an expected finish that leaves an unfinished activity no working time takes its remaining work to none only when the activity has no resource assignment; an assigned one keeps its remaining duration. Its change class under the operator procedure is A (computational).
- The unit suite grew from 1,371 to 1,377.
- The cross-validation surface grew from 106 to 108 fixtures (2 pinning the measured shapes) and from 3,202 of 3,288 to 3,482 of 3,580 comparisons, still 0 failures.
- Coverage was re-measured on the new bytes: 94.40% statements / 83.25% branches / 95.54% functions.
- The 13-case P6 comparison matrix and the Larchmere capture cases (19-21) read as before on the new bytes.

Item 6 stands: the probe projects are fitted to the rule they measured, so they are not the held-out capture either.

## Document version

Aligned to `cpm-engine` v2.10.25. Update on every release that closes or opens an audit item.
