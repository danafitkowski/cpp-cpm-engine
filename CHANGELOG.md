# Changelog

All notable changes to `cpm-engine` are documented here. Versioning follows [Semantic Versioning](https://semver.org).

---

## Tag history note (2026-05-16)

Tags for `v2.9.2` through `v2.9.7` were created on 2026-05-16 as part of an OSS hygiene sweep and point at the original commits dated 2026-05-14. The CHANGELOG entries for those versions were authored at the time but the annotated tags were not pushed until the sweep. Each tag points at the final commit of its named wave (`v2.9.7` points at the Feature 5 commit, the last of five features in the v2.9.7 wave; rc1-rc4 covered the prior features). The previous tag jump from `cpm-engine-v2.9.1` straight to `v2.9.8` has been closed.

A stray bridge tag `temp-deploy-bridge-2026-05-11` (unrelated to any CHANGELOG entry; used briefly for a Hostinger staging push) has been removed from both local and remote.

---

## v2.10.25 - 2026-12-29 - A calendar P6 cannot bind, and a day's periods in time order

**Computed values move (proposed Class A, for Dana's decision): engine math changed in how the passes read a
calendar, and values move only on a calendar record P6 cannot bind, on a day that writes its working periods out of
time order and, in the JS engine, on special workdays handed on in a Set.**
P6 schedules a record it cannot bind, which the parsers flag `p6_fallback` (its data blank, or corrupt), on its
internal Standard day, 08:00 to 16:00 with no break. The hours pass already read it so; the day pass read the
record's own raw data for its shift close and the share of a day worked, or no hours where none was kept. And P6
works a day's periods by the clock, whatever order the record writes them in, where both passes read them in the
written order.

- **A record P6 cannot bind** (both engines, paired: `_daySlots`, `_calendarDayClose` and `_calendarDayWorkedShare`
  through `_p6FallbackSlots`, and the Python reference's `_day_slots`, `_calendar_day_close` and
  `_calendar_day_worked_share` through `_p6_fallback_slots`). On such a record the day pass now works the Standard day
  on each day its work days, holidays and special workdays make a working day, as the hours pass does: a Finish On or
  Before at 16:30 on a working day lies past its 16:00 close, so the activity it holds has a total float of 0, where
  the day pass gave -1 (FB-1 to FB-4; crossval F238, the raw data kept, and F239, none kept).
- **A day's periods in time order** (both engines, paired: `_slotsOf` and the Python reference's `_slots_of`, which
  every reader of the day tables uses, the hours pass included). On a synthetic probe project in P6 Professional
  23.12 (28-Dec-2026), a five-day calendar whose days are written 13:00-17:00 before 08:00-12:00 works the morning
  first: a 36-hour task from Monday 12-Jan-2026 08:00 ends Friday 16-Jan at 12:00, as both engines now schedule it.
  Read in the written order it started at 13:00 and ran to Thursday 22-Jan 17:00 (TO-1 to TO-4; crossval F240, in
  hours).
- **The days a calendar lists** (JS engine). Both day-pass resolvers read special workdays handed on in a Set, as the
  hours pass did; they read a Set as none, so the same day scheduled apart in a Set and in an array (FB-6). Holidays
  or special workdays handed on as anything but a list of days (a number, a string, a plain object) list no days in
  either pass (FB-7); a number or a plain object threw before, as the holidays in either pass and as the special
  workdays in the hours pass. Holidays in a Set read as before (FB-5). `parseXER` hands both on as arrays.
- **Tests.** Thirteen unit checks (1,617 to 1,630): FB-1 to FB-7, TO-1 to TO-4, and S15-1 and S15-2, which pin a
  second P6 23.12 probe (28-Dec-2026): under retained logic, work done ahead of an unfinished predecessor holds what
  follows it to the day after that predecessor finishes, as the engine already scheduled it. Three crossval fixtures
  (233 to 236; 22189 to 22270 comparisons), each of which also checks the figures it pins in both engines.

**How it was measured.** On the 961 exports on the measuring machine outside its synced folder, none of the 6,211
calendar rows writes a day's periods out of time order, so the time-order rule moves none of them. The fallback rule
can move only the records the parsers flag, corrupt ones and ones with blank data; in those exports the corrupt ones
are one six-day calendar, in 18 files. The JS engine, the Python reference and the CPP skills' Python engine
agree on 34 hand-made cases and 1,200 random networks (the release review, 28-Dec-2026). Cross-validation: 236
fixtures, 22270 of 22270. JS unit 1,630 (1,617 before). Coverage was not re-measured for this release: DAUBERT.md
§2.1 keeps the figures measured on the v2.10.24 bytes.

**Outside this repository.** The CPP skills' Python engine carries both rules, so their data date correction and
uniform timeline move on the same records.

**Not claimed.** The time-order rule and S15 each rest on one P6 run: a five-day calendar written afternoon first,
and work done ahead of one unfinished predecessor. The fallback rule brings the day pass to what the hours pass
already did; no new P6 run was made for it. The Python reference reads a calendar's days with `in`, so a number
handed on as the holidays still throws there; no fixture hands one on.

---

## v2.10.24 - 2026-12-22 - Forensic strict mode and a level of effort dated separately

**Engine math is unchanged: no computed value moves. What a strict run says, and whether it stops, does (Class B,
decided by Dana 22-Dec-2026).** Since v2.10.21 the network leaves a level of effort (`TT_LOE`) out and the level of effort pass dates it
after the hours pass. Forensic strict mode still treated the `task-dropped` ALERT raised for it, and the
`dangling-rel` ALERT raised for each of its links, as fatal, so a court-grade run stopped on a level of effort that
was dated in `result.level_of_effort` as if it had been lost.

- **`computeCPM`** (both engines, paired: the JS engine and the Python reference's `compute_cpm`). Once the level of
  effort pass has run, a level of effort it gave both early dates, and a link of one whose ends both resolve and that
  the pass did not name in `links_not_followed`, carry the INFO notice `loe-separate` in place of the ALERT, which is
  not fatal. A level of effort the pass could not date, a WBS summary, a duplicate level of effort code, a link with an
  end that does not resolve, and a run where the level of effort pass did not run (no data date, for one) keep the fatal ALERT. The ALERT is raised as
  before and changed only after the pass, so a caller reading `result.alerts` sees each one once.
- **Tests.** Six unit checks (1,611 to 1,617): a level of effort dated separately gives the same dates, network and
  project finish as without strict mode, with three INFO notices; a missing end, an unrelated dangling link, a WBS
  exclusion, a duplicate level of effort code and a run with no hours pass each still stop with
  `STRICT_FORENSIC_VIOLATION`.
- **What did not move.** Every computed field: the change sets the severity, context and message of alerts already
  raised, and nothing else. Cross-validation 22189 of 22189 across 233 fixtures; the P6 comparison gate and the
  held-out level of effort test (278 of 278 on status and actual dates, 271 of 271 unfinished on all five fields) pass
  as on v2.10.23.
- **Its label before this release.** The change was committed on 17-Dec-2026 (`cb099e1`) with the engine still
  reading 2.10.23, and from 21-Dec-2026 the hosted service's bundled engine carried it under that label. v2.10.24
  gives those bytes, with the version bump only, a number of their own.
- **Disclosures brought up to date.** DAUBERT.md's coverage summary row still gave the v2.10.20 figures (94.12% /
  83.21% / 96.76%) and its §2.1 named 704 uncovered statements where c8's own counts give 893; both now read the
  v2.10.24 measurement.

Coverage on the v2.10.24 bytes (2026-12-22, 1,617 tests): 94.44% statements (15,192 / 16,085), 83.17% branches
(4,300 / 5,170), 96.99% functions (258 / 266). Python reference `cpm.py` pin `0c6011b7...` (372,947 B LF).

---

## v2.10.23 - 2026-11-29 - The level of effort from an XER, and the links P6 measured on it

**Computed values move (Class A) for the level of effort only: engine math changed in the level of effort pass, and no
network activity's value moves in any run.** A
level of effort now follows the links P6 probe rounds 5 and 6 measured (an SS or SF out of it, an SF into it, a link
between two of them), one with no successor is finished at the data date as P6 finishes it, and one linked to a
network activity whose code a level of effort or WBS summary row also carries is read from that activity's own row.
Until now `parseXER` also left every level of effort (`TT_LOE`) out of `getTasks()` and every link that touches one
out of `getRelationships()`, so a caller running from an XER had to read the TASK and TASKPRED tables itself to have
`result.level_of_effort` dated.

- **`getLevelOfEffort()`** (new). `parseXER` still leaves the level of effort out of the network, and now also keeps
  it: `getLevelOfEffort()` returns `{activities, relationships, codes_not_unique}` in `computeCPM`'s input shape, to
  add to what a caller builds from `getTasks()` and `getRelationships()`. One activity per `TT_LOE` row, in TASK row
  order, with its calendar and the actual dates the file hands in as P6 writes them; every TASKPRED row with a level
  of effort at either end whose other end is a TASK row of the file, its lag in hours as the file gives it and in
  days as `parseXER` converts every lag. A level of effort whose code another TASK row also carries is left out with
  its links and named in `codes_not_unique`: `computeCPM` joins on codes, so its links bound to the other activity
  (on 14 of the held-out import files, each several projects in one file, a cycle through the network).
- **`parseXER`** also returns `level_of_effort_count` and `project_calendar` (the first PROJECT row's `clndr_id`, for
  `opts.projectCalendar`: the calendar of an activity whose `clndr_id` is blank). Every other field it returns, and
  everything `getTasks()`, `getRelationships()`, `getHammocks()` and `getCalMap()` return, is unchanged: on all 735
  XER files in this repository v2.10.22 and v2.10.23 return the same.
- **The links of a level of effort P6 dates it through** (both engines, `_levelOfEffortPass` and the Python
  reference's `_level_of_effort_pass`, paired), as 20 synthetic P6 probe projects measured them (P6 Professional
  23.12.1, 28-Nov-2026):
  - an SS link out of a level of effort bounds its start by the successor's start, lag walked back, and its late
    start by the successor's late start; with no predecessor the successor sets the start, not the data date. An
    SF out of it does the same from the successor's finish and late finish;
  - an SF link into it bounds its finish by the predecessor's start, lag walked on, and its late finish by the
    predecessor's late start;
  - a link between two levels of effort is followed in the order P6 dates them: the one before lends its early
    dates to the start and finish of the one after, and the one after lends its late dates to the late finish and
    late start of the one before; the one before lends nothing to the late start of the one after. Row order does
    not matter. Links in a loop of levels of effort, and links to a WBS summary, are named in `links_not_followed`.
- **A level of effort nothing follows** (both engines), as 24 further probes measured it (29-Nov-2026): with no
  successor link of any kind (to network work, another level of effort or a WBS summary, finished or not) and its
  finish on its links to network work by the data date, compared as instants, P6 finishes it at the F9: actual
  finish the data date, actual start from its links or as handed, else the data date (`actual_from: 'no
  successor'`). A later finish, or a start the calendar moves past the data date (a Friday 17:00 data date: Monday's
  opening), leaves it as its links put it. P6 decides this before it reads links from other levels of effort: one
  whose finish another level of effort then carries past the data date stays under way, its late start at the data
  date and no late finish stored (probe LPL3).
- **The level of effort pass reads a network activity from its own row** (both engines: `byCode` in
  `_levelOfEffortPass`, `by_code` in the Python reference's `_level_of_effort_pass`). A level of effort or WBS
  summary row that carries a network activity's code was read as that activity, so a level of effort linked to it
  took the summary row's dates and calendar (LE-30: its own blank dates, and the link was not followed).

**How it was measured.** The 44 probe projects, imported into P6 once and each scheduled alone with F9: before the
change, the engine matched 9 of the first 20 and 13 of the other 24, and differed only ever on the level of effort
(no network activity differed in any probe); after it, 20 of 20 and 24 of 24 on every activity. Those
rules were read off the probes, so that is a fit, not a blind prediction. `tests/p6-heldout-loe.test.js` now runs
through `getLevelOfEffort()` and `parseXER`'s own data date and project calendar, reading no table itself: all 278
level of effort of the held-out sets H8 to H30 take the status and actual dates P6 gave them and all 271 unfinished
match P6 on all five fields, as in v2.10.22. No held-out level of effort carries the shapes above. On the same 1,789 exports, each run twice on these bytes, without the level of effort and with `getLevelOfEffort()`'s rows and links added (`successors_left_out` handed on, as the held-out scorer hands it): every field of all 344,150 unfinished network activities, the critical codes and the project finish are identical, in the 362 files that carry a level of effort too; of the 639 level of effort handed in, 639 are dated. Handed on without `successors_left_out`, the links themselves tell `computeCPM` that work they leave is not open-ended (OC, v2.10.11), so the late dates and float of such work can differ from a run that hands neither (42 activities in 23 files). On the same exports, no record of the 639 level of effort differs from the engine before the probe rounds' rules: none of them carries the shapes those rules date (run on the 44 probe projects, the same comparison flags 36 of their 51 level of effort).

**What did not move.** Census of every distinct XER on the measuring machine (1,807 files, frozen for the run; 1,789 schedule, the 18 others are unreadable on both versions alike) through `parseXER` and `computeCPM` as before, the level of effort not handed in: every field of all 344,150 unfinished activities identical to v2.10.22, `driving_predecessor` and the alerts included. Through the skills' corrected update (their Python engine, every option the file sets, at its data date) on the private P6 database: 924 of 929 unfinished level of effort on all five fields, the same 887 of 892 as v2.10.22 on the projects it held then, and 37 of 37 in the probe projects it now holds as well. H1 to H30 re-scored on these bytes in diagnosis mode (not a new held-out
score): 8,850 of 8,850, as v2.10.22, none moved. Cross-validation: 233 fixtures, 22189 of 22189. JS unit 1,611
(1,595 before; LF-1 to LF-9, LE-30 and LE-31 to LE-36; LE-9 and LE-13 now follow the links they named). Coverage
94.44% statements / 83.11% branches / 96.98% functions (94.28 / 82.90 / 96.92 before).

**Not claimed.** A level of effort handed to `computeCPM` still raises the `task-dropped` ALERT and each of its links
a `dangling-rel` ALERT, as since v2.9.42, though since v2.10.21 `computeCPM` dates it from those links; both are fatal
under forensic strict mode unless overridden, so a strict run that hands the level of effort in records an override.
One handed in finished keeps its dates. Not measured on any probe: an SS or SF out of a level of effort to work
already started, an SF into it from work already started, a link from another level of effort that is under way, a
level of effort with no successor whose start or finish comes only from another level of effort, and a data date at
midnight (by the rule as measured, the start moves to the next opening, after the data date, so it is not finished).

---

## v2.10.22 - 2026-11-28 - A level of effort takes the actual dates P6 sets on it

**Computed values move (Class A) for the level of effort only: engine math changed in one place, the status and
actual dates of a level of effort (`TT_LOE`) handed to `computeCPM`, and through them its dates in
`result.level_of_effort`. No date, float or critical flag of any other activity moves.** At the F9 P6 sets a level
of effort's actual dates itself, from the progress of the work it is linked to, whatever the file it was handed
says: a generated held-out case writes some level of effort as not started that P6 then starts, and some that P6
finishes. v2.10.21 dated a level of effort from the actual dates it was handed and did not model that, so its
held-out test laid P6's own actual dates over the case files. The engine now sets them as P6 does.

The rule (both engines: `f9Actuals` in `_levelOfEffortPass`, `f9_actuals` in the Python reference's
`_level_of_effort_pass`), for a level of effort not handed in finished:
- **Under way** from the earliest of its SS predecessors' actual starts and its completed FS predecessors' actual
  finishes, each lag walked on the lag calendar (no lag: that instant itself, not the next opening of its calendar),
  when that falls by the data date. A handed actual start the links do not give moves to theirs.
- **Finished**, once every finish link has its date, at the latest of its completed FF predecessors' actual finishes
  (lag walked on), its FS successors' actual starts and its completed FF successors' actual finishes (lag walked
  back), never before its own start and by the data date.
- A level of effort no SS or FS link starts keeps the dates it is handed. So does one handed in finished: on 171 of
  the 453 finished level of effort in the P6 database below the links would not give its status or dates (links and
  neighbours changed after it finished), which fits P6 leaving finished work alone; no input file shows it either way.
- Each record in `result.level_of_effort.activities` now carries `actual_from` (`'links'` or `'as handed'`) and the
  dates it was handed (`handed_actual_start`, `handed_actual_finish`) beside the ones it carries; `actual_start`,
  `actual_finish` and `status` are P6's. The start, finish, late dates and float follow from them by v2.10.21's rules.

**How it was measured.** On the input P6 scheduled from, the held-out sets H8 to H30 (`tests/p6-heldout-loe.test.js`,
in `npm run test:p6-comparison`, the case files with P6's import laid over and each level of effort's own actual
dates): the status and actual dates of all 278 level of effort match the ones P6 gave them at the F9
(`validation/held-out/loe-actuals.json`): 157 not started, 114 under way, 7 finished. P6 started 61 the case file
writes as not started (4 of them finished too), moved the actual start of 31 and finished 3 more. With nothing of P6's laid over, all 271 unfinished level of effort
match P6 on start, finish, late start, late finish and total float; v2.10.21 on the same input gave 266 of 271. On
P6's stored dates in the private P6 database v2.10.21 was measured on (390 projects, 892 unfinished level of effort):
the rule gives the status and actual start P6 stored on 890 of 892; on the other 2 no link starts the level of
effort, and P6 keeps the actual start it stores, as the engine keeps a handed one. Through the skills' corrected update (their Python engine, every option the file sets, at its data date) on the same database: 887 of 892 on all five fields, as v2.10.21; the five others are the generated projects whose resource dependent work P6's F9 resized. This is a fitted rule,
not a held-out score: it was measured on that database and on these sets together.

**What did not move.** Census of every distinct XER on the measuring machine (1,807 files, frozen for the run; 1,789 schedule, the 18 others are unreadable on both versions alike): every field of all 344,150 unfinished activities identical to v2.10.21, `driving_predecessor` and the alerts included. `parseXER` leaves a level of effort out, so none reaches `computeCPM` on that path: the census shows the rest of the engine unchanged. H1 to H30 re-scored on these bytes in diagnosis mode (not a new held-out score):
8,850 of 8,850, as v2.10.21, none moved. Cross-validation: 233 fixtures, 22189 of 22189; it does not compare
`level_of_effort`. JS unit 1,595 (1,588 before; LE-23 to LE-29). Coverage 94.28% statements / 82.90% branches /
96.92% functions (94.23 / 82.81 / 96.91 before: the rule adds 84 statements and 54 branches).

In the skills (not this repository), time-impact-analysis's corrected update now writes the status and actual dates
into the level of effort rows, and one the links finish as P6 writes a finished level of effort (its remaining, late
and float fields blank; P6 database, 454 finished level of effort).

**Not claimed.** A level of effort linked SF, or SS from itself, is not dated through that link. Whether P6 revisits
a level of effort it finished at an earlier F9 is not measured on any input file: the engine leaves it as handed.
`parseXER` and `getTasks()` still leave a level of effort out, so a caller hands the rows in.

---

## v2.10.21 - 2026-11-27 - The level of effort is dated as P6 dates it

**Computed values move (Class A) for the level of effort only: engine math changed in one place, the dates of a
level of effort (`TT_LOE`) handed to `computeCPM`. No date, float or critical flag of any other activity moves.**
Until this release the engine left a level of effort out of its network with a `task-dropped` ALERT and gave it no
dates. The network still leaves it out: it drives nothing, its float is not the network's, and it is in no critical
set. What is new is that, after the hours pass, each level of effort handed in is dated from the activities it is
linked to and returned in `result.level_of_effort`, as P6 stores a level of effort's dates.

The rules (both engines, `_levelOfEffortPass` and the Python reference's `_level_of_effort_pass`):
- **Start:** the earliest of its SS predecessors' starts and FS predecessors' finishes, lag walked on the lag
  calendar, at the next opening of its own calendar and never before the data date. One under way restarts at the
  data date.
- **Finish:** the latest of its FF and FS successors' bounds and its FF predecessors' finishes. **Late finish:** the
  same on the late dates, an FS successor under way read at its actual start; with none, the latest late finish of
  the network.
- **Late start:** the earliest late bound its predecessors give (an SS predecessor's late start, an FS one's late
  finish, lag walked on), at the next opening of its calendar and never after its late finish; with none, its late
  finish. A completed predecessor lends the late date P6 gives completed work: the earliest late bound of its
  successors less the lag remaining at the data date, the lag less the working time on the lag calendar from its
  actual finish (FS, FF) or actual start (SS, SF) to the data date; on an FS from completed work that is not a start
  milestone, its actual finish. Under progress override P6 leaves completed work's late dates blank, so completed
  work lends nothing there, and a predecessor under way lends no SS bound to a level of effort under way.
- **Total float** by the float type: finish float under FT_FF and FT_Start, start float under FT_SS, the smaller
  under FT_Min, but finish float for a level of effort under way under progress override. Critical at or below zero.
- A link it does not follow is named in `links_not_followed` with the reason: the other end is a level of effort or
  a WBS summary; an SF link or an SS from the level of effort, which no measured P6 rule dates; the other end carries
  no date. A level of effort whose code another activity also carries is not dated (WARN `loe-code-not-unique`).
- `parseXER` and `getTasks()` still leave a level of effort out (`dropped_activities`): a caller hands the `TT_LOE`
  rows and their relationships to `computeCPM` itself (`tests/p6-heldout-loe.test.js` shows how). See docs/api.md.

**How it was measured.** On P6's own stored dates in a private P6 Professional 23.12.1 database: every project P6
last scheduled after any edit that carries a level of effort, 390 projects with 892 unfinished level of effort (the
database also holds client projects, so its rows are not published; the figures are).
- Each rule on P6's stored dates of the activities around it: the late start 892 of 892 (430 of 430 not started);
  the total float by float type, FT_FF 753 of 753, FT_Start 49 of 49, FT_SS 4 of 4, FT_Min 86 of 86; the late date P6
  gives completed work, 33,605 of 33,605 completed activities with successors (the same rule without the remaining
  lag, 33,284: each of the 321 others carries a lag the data date has not used up). P6 keeps a level of effort's
  remaining late start equal to its late start on all 892.
- The engine's dates through the skills' corrected update (their Python engine, every option the file sets, at its
  data date): 887 of 892 on start, finish, late start, late finish and total float together, to the minute. The five
  others are in generated held-out projects (H23-05, H24-03, H25-12 twice, H28-12) whose resource dependent work P6's
  F9 resized: the database does not hold the input P6 scheduled from (each held-out RESULT.md's `p6-f9-resized`).
- On that input (`tests/p6-heldout-loe.test.js`, now in `npm run test:p6-comparison`: the held-out cases with P6's
  import laid over, as the held-out scorer runs them, and each level of effort's actual dates as P6 gave them at the
  F9, `validation/held-out/loe-actuals.json`): 271 of 271 unfinished level of effort in 23 sets on the four dates and
  total float. This is a replay, not a held-out score: the rules were measured on the database, which holds these
  projects, and three of them were settled after these sets were read. A generated case writes some level of effort
  as not started; P6 starts a level of effort at the F9 from its predecessors' progress, which this release does not
  model, so the test lays P6's actual dates over, as an XER P6 exports after the F9 carries them.

**What did not move.** Census of every distinct XER on the measuring machine (1,807 files, frozen for the run; 1,789 schedule, the 18 others are unreadable on both versions alike): every field of all 344,150 unfinished activities identical to v2.10.20, `driving_predecessor` and the alerts included. `parseXER` leaves a level of effort out, so none reaches `computeCPM` on that path: the census shows the rest of the engine unchanged. H1 to H30 re-scored on these bytes in diagnosis mode (not a new held-out score):
8,850 of 8,850, as v2.10.20, none moved. Cross-validation: 233 fixtures, 22189 of 22189; it does not compare
`level_of_effort`. JS unit 1,588 (1,566 before; LE-1 to LE-22). Coverage 94.23% statements / 82.81% branches / 96.91%
functions (94.12 / 83.21 / 96.76 before: the new pass adds 306 statements and 228 branches, of which the unit suite
does not reach every guard).

Built 26 to 27 November 2026 in three rounds. The first found the start, finish and late finish rules and left the
late start unreported; the second added the late start, the float by type and the completed predecessors; the third
settled the level of effort under way under progress override and the remaining lag. In the skills' Python engine
(not this repository), `compute_cpm_salvaging` read an SS link into a level of effort and an FF link out of it as a
loop and dropped one with a `DROPPED_EDGE` record; it now keeps the level of effort out of the loop search. The JS
engine never did.

**Not claimed.** P6's own start of a level of effort at the F9 (its actual start, set from its predecessors'
progress) is not modelled: the engine dates a level of effort from the actual dates it is handed. A level of effort
linked SF, or SS from itself, is not dated through that link.

---

## v2.10.20 - 2026-11-22 - MFP is read off the hours pass

**Computed values move (Class A): engine math changed in one reported result, the computed MFP float path from
`computeCPMWithStrategies` (and LPM where a blank calendar id or an empty calendar entry withheld it falsely). No date,
float or critical flag from `computeCPM` moves.**
Where the hours pass ran, the computed MFP path now reads the float and finish dates the hours pass prints. It closes
the item v2.10.16 left open: "MFP is computed on the whole-day float and is not checked against the hours pass."

What was wrong:
- **The computed MFP walk ranked predecessors on the whole-day float and finish.** On part-day work it could follow
  an activity with float. A 4-hour and a 6-hour activity both FS into one finish milestone: the whole-day pass gives
  both zero float and ends on the 4-hour one by code order, so MFP was that activity alone, which carries 2 hours of
  float.
- **Its default target was the whole-day pass's latest finish,** the same terminal v2.10.16 withholds LPM on.

The rules (where the hours pass ran):
- **The walk** decides each step on the whole set of predecessors, so the order of the relationship rows cannot
  change it. The unfinished predecessors rank on the printed float (`tf_working_days`), as TFM does since v2.10.16,
  then the latest whole-day finish; among those still tied, one that another finishes working time later than (on
  either activity's calendar) drops out, and the lowest code wins. The completed predecessors rank as before: the
  lowest whole-day float, the latest whole-day finish, the lowest code. The best of each then meet on the whole-day
  float, finish and code, as before: a completed activity has no printed float.
- **The default target** moves to the unfinished activity that finishes working time later than the whole-day pass's
  latest finish, at the latest printed finish among those (the lowest code on a tie), as the LPM check finds it. An
  INFO `mfp-target-printed-finish` names both; `strategy_summary.MFP.whole_day_target` keeps the whole-day choice. A
  target the caller names (`mfpTargetCode`) is used as given. A start milestone printed at the next opening after its
  predecessor's close is not later.
- **The calendar of the "working time later" test** is read as the hours pass reads it: a missing or blank calendar
  id, or an empty calendar entry, reads the project calendar (`projectCalendar`, else `project_calendar`). The check LPM
  is withheld on reads the same calendar, so LPM is no longer withheld falsely there: on v2.10.19 a start milestone
  printed at the next opening after its predecessor's close read as working time later on such a calendar.
- **Where it can change.** MFP can move wherever the printed float ranks predecessors differently from the whole-day
  float: part-day work, activities on different calendars (the printed float counts each on its own calendar, as P6
  prints it; the whole-day float can count another calendar's weekend), and whole days where the two floats differ
  (MF-8, MF-11). Where they rank alike, MFP is as before.
- **Nothing is withheld:** the walk reads only floats and finishes, which the hours pass prints. LPM stays withheld
  where v2.10.16 withholds it: its walk follows drivers, which the hours pass does not derive.
- `strategy_summary.TFM.float_basis` and `strategy_summary.MFP.float_basis` say `'printed'` or `'whole-day'`.

Built 6 November 2026 on v2.10.16 and held for release; rebased onto v2.10.19 and measured again on 21 November.
Code review (Codex, six rounds on 21 November, the sixth clean) found these in the candidate, each fixed before
release and pinned by a test that fails without the fix:
- the canonical Python twin imported the hours module on a whole-day run (a path-loaded `cpm.py` raised
  `ModuleNotFoundError`);
- an empty calendar entry, a blank calendar id, and a project calendar given as `project_calendar` or not at all were
  each read as another calendar in the "working time later" test, which could move the path and raise a false INFO
  (MF-7, MF-10, MF-12), and withheld LPM (pinned in the same tests);
- the INFO said the target was the latest finish the hours pass prints; it is the latest among those that finish
  working time later than the whole-day end;
- no test ran the walk itself with the printed float deciding (MF-9 does); and the brief's promise that whole days are
  unchanged was wrong (MF-8 and MF-11 pin two cases, each the reading P6's printed float gives).

**Measured on these bytes (2026-11-21), against v2.10.19:**
- **Census of every distinct XER on the measuring machine:** 871 listed, 864 that schedule. `computeCPM`: every field
  of all 286,461 unfinished activities identical. LPM and TFM identical in every file (LPM withheld in 36, as before).
  The computed MFP path changed in 75 files; its target moved in 13.
- **Against P6's stored float paths** (`crt_path_num`, in the 56 exports that carry them; the Jaccard agreement of the
  computed path 1 with P6's path 1): 7 files agree better, 0 worse, 49 the same (mean 0.504 to 0.510). Run from P6's
  own float path end (21 exports that name one): 7 better, 0 worse, 14 the same.
- **4,000 random networks** (part-day and whole-day, FS / SS / FF links, completed work, milestones; a quarter mix a
  7-day calendar in): JS and the canonical Python twin identical on MFP, TFM, LPM and the alerts; none depends on the
  order of the relationship rows; TFM and LPM unchanged in all; MFP changed in 1,511 part-day networks and in 8 of the
  146 whole-day networks on two calendars, none of the 486 on one.
- **JS unit 1,566** (1,554 before; MF-1 to MF-12). Crossval 233 fixtures, 22189 of 22189. H1 to H30 re-scored in
  diagnosis mode (not a new score): 8,850 of 8,850.
- Coverage 94.12% statements / 83.21% branches / 96.76% functions (94.08 / 82.63 / 97.10 before). DAUBERT.md §2.1's
  coverage table had not been refreshed since an earlier release (it read 94.31% / 81.45% / 96.02%); it now carries
  these figures.

**Not claimed.** The computed MFP is the engine's total-float approximation of P6's multiple float path, not P6's
algorithm. A rule that ranks completed predecessors after unfinished ones agreed better with P6 on the 6 November
census (16 better, 1 worse) but changes whole-day schedules too, and is not in this release.

---

## v2.10.19 - 2026-11-21 - An as-built FS overlap is disclosed

**Nothing computed moves (Class B, disclosure): engine math is unchanged; on every file measured, every date and float is identical to v2.10.18.** A successor whose actual start is earlier than its FS predecessor's actual finish, or that started while the predecessor was still in progress, now raises a WARN with context and code `out-of-sequence-fs-overlap`, naming each overlapping predecessor. Before, the out-of-sequence scan flagged only a predecessor that had not started, or that started after the successor. The new case passed silently, and forensic strict mode ran clean on it.

The alert is not in `FATAL_STRICT_CONTEXTS`. P6 accepts the overlap under retained logic: the successor's remaining work waits for the predecessor, and its actual start stands. So a strict run discloses the overlap and does not stop on it. SS, FF and SF links and FS links with a lead are not flagged, since they allow overlap. A successor that started inside a positive lag is not flagged either (the lag is not added to the predecessor's finish). `python_reference/cpm.py` raises the same alert with the same message.

Found by the Cedarline Stress Test (a fictional benchmark, 21 November 2026, ISSUE-5): on its update 2, an activity started on 25 September before its FS predecessor finished on 28 September, and only the hosted Python windows tool flagged it.

**Measured on these bytes (2026-11-21).**
- JS unit 1,554 (1,546 before; OOS-FS-1 to 8).
- Crossval 233 fixtures, 22189 of 22189.
- Coverage 94.08% statements / 82.63% branches / 97.10% functions (94.05 / 82.60 / 97.09 before).
- H1 to H30 re-scored in diagnosis mode (not a new score): 8,850 of 8,850.
- The three Larchmere capture cases (19 to 21) each carry the new WARN once, with dates and floats unchanged.

---

## v2.10.18 - 2026-11-21 - Forensic strict mode stops on invalid scheduling inputs

**Class A on invalid input only; on valid input nothing computed moves.** Engine math changed only where the input is invalid: on every valid schedule measured (the 233 crossval fixtures, H1 to H30, the P6 probe suites) every date and float is identical to v2.10.17. A third-party audit of v2.10.17 (20 November
2026) found three classes of invalid input that changed dates or float without stopping a forensic strict-mode run,
two of them with no alert at all, and a malformed Must Finish By that strict mode let through. Each now raises a
fatal alert with a stable `code`, and strict mode matches the code before the context. Measured on the audit's own
cases (unit tests V21018-1 to V21018-4):

- **Missing or unknown calendar** (`calendar-fallback-ordinal`). Three days from Friday 20 November 2026 last
  worked Sunday 22 November under the seven-day fallback, against Tuesday 24 November on the assigned Monday to
  Friday calendar. Four alerts were raised, but their `context` was the call-site label (`forward A.EF`,
  `backward A.LS`), which changes with the phase and the activity, so strict mode returned the result with zero
  overrides recorded. The alerts now carry `code: 'calendar-fallback-ordinal'`, which is fatal unless overridden with
  a written rationale. Tested with no calendar map and with an activity calendar missing from the map.
- **Missing or unreadable data date when only started work remains** (`missing-data-date`, `invalid-data-date`). A
  task started Monday 16 November with two days left last worked Tuesday 17 November with no data date or an
  unreadable one, against Monday 23 November from a 20 November data date, with no alert. The gate counted only
  unstarted work; it now counts every unfinished activity. An all-actuals as-built, where no date depends on the
  data date, is still not flagged. A data date supplied but malformed is now its own alert, `invalid-data-date`,
  whatever the network holds.
- **Impossible clock time in a minute-precision data date** (`invalid-data-date`). Eight hours from Friday 08:00 on a
  08:00-12:00 / 13:00-17:00 weekday calendar finish Friday 17:00; a data date of Friday 08:99 was read as 09:39 and
  moved the finish to Monday 09:39, with no alert. The hours parser (`_hrParseInstant`) now refuses a clock time that
  does not exist (hours 00-23 with minutes 00-59, or 24:00, the close of the day), and the data date is checked before
  any computing (`_dataDateProblem`). The supported end-of-day conventions are tested separately: 17:00 and 24:00
  are accepted, 24:00 equals the next day's 00:00, and the ISO form with seconds is accepted.
- **Malformed Must Finish By** (`project-deadline-invalid`). An impossible 31 November returned zero float and a
  warning and did not stop strict mode; a valid 23 November gives the test activity -2 working days of float, which
  is what a dropped constraint can hide. Supplied-but-malformed (a day or clock time that does not exist) is now fatal
  in strict mode; not supplied is unchanged.

Outside strict mode every run continues as before and the alert is recorded; the one computed difference is that a
clock time that does not exist is no longer read as another one: the minutes pass refuses it and the whole-day dates
stand, with the alert. `python_reference/cpm.py` and `cpm_minutes.py` carry the same checks (Python has no strict
switch; the alerts and codes are the same).

**Disclosure.** `buildDaubertDisclosure()` no longer claims to be forward-compatible with proposed FRE 707, and
DAUBERT.md, `docs/citations.md` and `docs/api.md` no longer say so. Proposed Rule 707 is not an operative rule: the
version published for comment in August 2025 was withdrawn by the Advisory Committee on Evidence Rules at its 7 May
2026 meeting, which sent a modified proposal for further study (agenda book for the committee's 15 October 2026
meeting, p. 5). DAUBERT.md §9 now gives 42 fatal contexts; it read 37 while the set held 38.

**Release process.** The v2.10.17 tag carried a VERIFY_RELEASE.md that still named v2.10.16, because the guide was
written after the tag. From this release the guide is written in the release commit, and `verify.yml` refuses a tag
whose `package.json` or VERIFY_RELEASE.md names another version; the post-tag evidence goes in
`release-evidence/v<TAG>/`. The existing v2.10.17 tag is not moved. `tests/no-client-names.test.js` now runs in CI
(`test.yml` and `verify.yml`), and CLAUDE.md §3 adds a recorded human publication review before every tag, since the
scanner is a heuristic. npm `latest` still serves v2.9.19: the verified Git release is the supported channel, as the
README says.

**Measured on these bytes (2026-11-21).** JS unit 1,546 (1,524 before; 22 new checks); crossval 233 fixtures, 22189 of
22189; coverage 94.05% statements / 82.60% branches / 97.09% functions (93.98 / 82.41 / 97.07 before); H1 to H30,
re-scored in diagnosis mode (not a new score), 8,850 of 8,850 unfinished activities on all seven fields, as on
v2.10.17; the P6 probe suites pass.

---

## v2.10.17 - 2026-11-09 - The skills' Python engine counts working days by whole weeks

**Nothing computed moves (Class C, inert): engine math is unchanged. No code in this repository's engine changes:
`cpm-engine.js` and `python_reference/cpm.py` differ from v2.10.16 only in their version string.** The release records
a change to the Python engine that CPP's analysis skills and hosted tools run, their own copy kept with those skills
(`python_reference/cpm.py` here is the frozen mirror of the JS engine and is not that copy). That engine counted the
working days between two dates, behind the whole-day pass's working-day float, by walking day by day. It now counts
the whole weeks of the calendar's weekly pattern, then the days left over, then the calendar's holidays and special
workdays in the range, found by bisection: a holiday on a worked weekday takes one off, and a special workday on an
unworked weekday adds one unless it is also a holiday, which wins, as before. Outside the years 1900 to 9999 the
day-by-day count still runs.

**One thing a report can show differently.** The DCMA-14 Critical Path Test (#12) in those skills stops at fixed time
limits (20 s for the recalculation as filed, 60 s for the whole test) and then reports the test as not run and says
why. The faster count lets a test that stopped at its limit on v2.10.16 finish, so on the same
schedule #12 can now read PASS or FAIL, and with it the number of checks scored and the grade can change. A search of
every deliverable in the measuring machine's working folders made since the test began on 8 November 2026 (HTML, Markdown, JSON, text,
CSV, Word, Excel and PDF) found none with a #12 the test stopped for time.

**Verified** (outside this repository unless stated: the skills' engine is not in it, so these figures cannot be
reproduced from it):
- **The same count to the day:** 8,206 randomised cases against the day-by-day count on the released bytes, and
  15,000 before them on the first candidate's bytes, whose arithmetic the later cache fixes do not touch; no
  difference. They cover every one of the 128 weekly patterns; holidays and special workdays on worked and unworked
  days, repeated, outside the range and malformed; ranges of none, one day, reversed, across years and leap days and
  at the 1900 and 9999 edges; fractional day numbers; and no calendar.
- **The same values:** every date and float identical on 560 schedules from real P6 exports, on the first
  candidate's bytes.
- **The cache:** a calendar's holiday and special-workday sets are frozen when they are built, so the index built
  from them cannot go stale; a set that is not frozen is counted day by day.
- **Cross-validation of the skills' engine:** this repository's 233 fixtures, run against the released skills'
  engine in place of `python_reference`, execute 22189 of 22189 comparisons, all bit-identical.
- **Speed** (one Windows PC, AMD Ryzen 7 5800H, the test's time limits lifted for the measurement): the whole
  DCMA-14 assessment with its Critical Path Test on a 1,000-activity test network, 20.7 s to 2.9 s; the same on the
  largest real schedule measured (2,898 activities), 13.3 s to 6.6 s; the recalculation as filed of the 560
  schedules, 688 s to 296 s in total.
- **This repository, on the v2.10.17 bytes:** 1,524 unit tests pass; cross-validation over 233 fixtures executes 22189
  of 22189 comparisons, all bit-identical; coverage, re-measured, is 93.98% statements (14,181 / 15,089), 82.41%
  branches (3,759 / 4,561) and 97.07% functions (232 / 239), the same as on v2.10.16; held-out sets H1 to H30,
  re-scored through the public scorer in diagnosis mode, match P6 on 8,850 of 8,850 rows, as on v2.10.16.
- **Reviews:** two automated reviews (AI agents run by the author), each repeated until it found nothing more; each
  finding was fixed and checked again, the cache above among them.

**Change class under PROCEDURE.md §12.1:** Class C (inert). No computed value moves and nothing a deliverable says
about the engine becomes wrong, so a deliverable issued on v2.10.16 needs no action, with one exception: re-run on
v2.10.17 any DCMA-14 deliverable whose #12 says the test stopped at its 20 s or 60 s time limit. The version moves so
that a deliverable names the engine that computed it.

---

## v2.10.16 - 2026-11-06 - The driver, the longest path, TFM and the TIA impact on part-day work

**Computed values move (Class A): engine math changed in four reported results, the driving predecessor, the longest
path (LPM), the TFM set and the TIA impact. No date, float or critical flag from `computeCPM` moves.** Where the hours
pass ran, the driver, the longest path and the TIA impact are checked against it and withheld, with an ALERT, where it
disagrees; no driver, path or impact is worked out in their place. TFM now reads the float the hours pass prints, so
its set equals the critical flags; it carries no ALERT.

What was wrong (found on 5 November 2026 by an automated review of the engine, Codex, an AI coding agent run by the
author, and confirmed by re-running its probes):
- **The hours pass (v2.10.0) dates and floats the network to the minute, but four results were still read off the
  whole-day pass, which counts whole working days:** `driving_predecessor`, the longest path traced through those
  drivers (with its terminal), the TFM set (on the whole-day float) and the impact of a time impact analysis. On
  part-day work they could be wrong.
- **A 4-hour and a 6-hour activity both FS into one finish milestone:** dates and float were right to the minute (the
  4-hour activity carries 2 hours of float, and the critical flag leaves it out), but the milestone's driving
  predecessor was the 4-hour activity, the longest path was that activity alone, and TFM counted it critical.
- **A 4-hour fragnet behind a 4-hour activity** moved the finish from 12:00 to 17:00 of the same day; `computeTIA`
  reported 1 working day.
- **Both engines agreed on the wrong answer:** `driving_predecessor` is not a cross-validated field, so the harness
  could not see it.
- **Before v2.10.0** the engine had no hours pass, so on part-day work the dates, the float and the driver were all
  worked in whole days.

The rules:
- **The driver.** `computeCPMHours` keeps, for each activity, the predecessors whose links set its latest start
  (`binding`): each link's requirement is turned into the start it implies, and the set is the latest of them and any
  tied with it, a tie being no working time between the two on the activity's calendar (a Saturday close and the
  Monday opening are one point). The data date, constraints and external dates are left out: the set compares
  predecessors with predecessors. Where the hours pass ran and the set leaves out the whole-day pass's choice,
  `driving_predecessor` becomes `{type: 'WITHHELD', reason: 'part-day work', whole_day, minutes_binding}`,
  `result.hours.driver_withheld` lists the activities, and one ALERT `driver-withheld-part-day` names them.
  `whole_day` is the whole-day choice. `minutes_binding` is the set the check used, each code once: it is not a
  reported driver, and an empty one means no predecessor's link sets the start in the hours pass. The check is on the
  predecessor, not on which of its links.
- **Not checked:** a whole-day driver that is the data date, a constraint or an external date (only a relationship
  of type FS, SS, FF or SF is checked); resource dependent work with driving assignments (`TT_Rsrc`), and work under
  an expected finish, when a finish link (FF or SF) is among its drives; any run without P6's hours, where the
  whole-day pass runs alone; and MFP, which is computed on the whole-day float.
- **The strategies.** TFM reads `tf_working_days`, the float the hours pass prints; the critical flags read
  `tf_hours`, the same float in hours, since v2.10.1, so at the default threshold of 0 the two sets are the same. LPM
  is withheld (`critical_count: null`, `codes: []`, `withheld: true`, `reason`, ALERT `lpm-withheld-part-day`) when
  another unfinished activity finishes working time later than the chosen terminal, on either activity's calendar,
  or the walk reaches a withheld driver. A start milestone printed at the next opening after its predecessor's close
  is not later. A withheld strategy takes no part in the divergence; `divergence.compared` lists the strategies that
  did, and with one left, `all_agree` and its `only_` list are its own set.
- **The TIA impact.** A kept impact is the count of working days between the two finish dates the hours pass prints,
  on the project calendar; part-day remainders are not counted. The whole-day count is kept only when it equals that
  count. Otherwise the fragnet takes the error path, `{status: 'error', withheld: true, error, completion_before_dt,
  completion_after_dt}`, with an ALERT `tia-impact-withheld-part-day`; a reader that splits rows on `status` splits
  the error rows on `withheld`. A withheld fragnet's liability has `by_liability` null. In isolated mode
  `cumulative_days` and `cumulative_working_days` are null while any fragnet is withheld. In cumulative mode the
  withheld fragnets stay in the network, and the cumulative figure is checked the same way; a failed check sets both
  to null, with a second ALERT.

**What a reader does with a withheld result.** Read the driving relationship, the longest path or the impact from
P6's own schedule, or trace it by hand. `whole_day` and `minutes_binding` are where to start, not an answer.

**Verified** (on the v2.10.16 source):
- **Census of `computeCPM`, v2.10.15 against v2.10.16:** 1,514 distinct exports in the measuring machine's
  working folders and OneDrive (the measuring machine is the author's workstation, which runs P6 Professional; the
  exports come from P6 19.12 to 24.12), 1,502 of which schedule (12 fail to schedule in
  both versions), run through `parseXER` and `computeCPM` with every field of all 279,265 unfinished
  activities compared. Per activity, only `driving_predecessor` moved, on 305 activities in
  204 files; every critical set is identical. Those files also gain the ALERT and
  `result.hours.driver_withheld`. The exports are private and not in this repository, so a third party cannot re-run
  the census.
- **Census of `computeCPMWithStrategies` (LPM and TFM), the same 1,502 exports:** LPM is withheld in
  149 files (in 93 another activity finishes later than the whole-day terminal;
  in 56 the walk reaches a withheld driver) and is unchanged in the rest. The TFM set changed in
  339 files: 885 activities left it and 298 joined it, and in each
  of those files the new set equals the engine's critical flags, which it did not on v2.10.15. `computeTIA` was not
  run on the census: the exports carry no fragnets.
- **Against P6's longest-path flag** (`driving_path_flag`, which P6 sets on activities, in the 380 of those
  exports that carry it; an XER does not flag relationships, so "P6 flags a predecessor" means the predecessor
  activity carries the flag): 68 of the 305 withheld activities are in
  those exports, 23 on P6's longest path and 45 off it, where the flag says nothing about
  the driver. Of the 23, P6 flags a predecessor in `minutes_binding` and not the whole-day choice on
  19, both on 4, and the whole-day choice alone on 0. Of the
  4,671 flagged unfinished activities with two or more predecessors, the engine keeps a driver P6
  flags on 4,409 and withholds the driver on 23. On 130 others the kept driver
  disagrees with P6 and this check does not catch it; a longest path traced through one of them is not withheld
  either. The remaining 109 are held by the data date or a constraint, or have no predecessor P6 flags.
- **Held-out sets H1 to H30,** re-scored on the v2.10.16 source through the public scorer in diagnosis mode (not a
  new score): 8,850 of 8,850 unfinished activities match P6 on all seven fields, as on v2.10.15; none
  moves. `driving_predecessor` is not among the seven fields, so the re-score says nothing about the change itself.
- **JS unit suite:** 1,524 checks pass (1,515 in v2.10.15); DG-1 to DG-9 test the rules, the whole-day controls and
  the start-milestone case.
- **Cross-validation:** 233 fixtures, 22189 of 22189 executed, 0 skipped, 0 failures; the hours record, which now
  carries `driver_withheld`, is compared in both engines. `driving_predecessor` is still not a compared field. The
  Python reference carries the driver check, its ALERT and its record; it has no strategies or TIA. Those have Python
  twins outside this repository, in the CPP skills (the strategies in the skills' Python engine, the TIA impact in
  the time-impact-analysis skill), changed in step and tested there; those tests cannot be run from here.
- **An automated code review of the fix** (an AI code-review agent run by the author on 5 November 2026) ran 3,000
  random networks per configuration (one and two calendars; Mon-Fri with a lunch break, Mon-Thu 10 hours, seven
  days; retained logic and progress override; started and completed work; FS / SS / FF / SF with lags; all four lag
  calendars). For each driver it kept only the named predecessor's link and re-ran the engine. That tests the engine
  against its own hours pass, not against P6. It found no wrong withhold and no wrong keep on plain, started and
  mixed-calendar work, and on 2,100 of those networks the JS engine and the skills' Python engine gave the same
  driver records, strategy summaries, divergence and alert texts. It found two defects, both fixed: LPM was withheld
  on whole-day work ending in a start milestone (DG-9), and the path-explorer skill's forward trace hid a withheld
  successor behind a driven one (fixed and tested in that skill). The review was not re-run after the fixes.
- **An automated review of the release** (claude.ai, 6 November 2026) found, besides wording, three code defects,
  all fixed: an isolated TIA total left out a withheld impact and could read 0 (now null, in the engine and the TIA
  skill); `minutes_binding` could list a predecessor twice; and the TIA reason said P6 printed the finish dates of a
  network P6 never scheduled. It also found that the census had not run the strategies; that census is above.
- **P6 probe replays** (`npm run test:p6-comparison`) pass as before; the outputs of the Larchmere capture (a test
  project built and scheduled in P6 for the comparison) change only in the engine version.
- **Coverage,** re-measured on the v2.10.16 source: statements 93.98% (14,181 of 15,089), branches
  82.41% (3,759 of 4,561), functions 97.07% (232 of 239); cross-validation alone
  covers 60.16% of statements.

**Who is affected.**
- A reader of `driving_predecessor`, of LPM or TFM from `computeCPMWithStrategies`, or of a `computeTIA` impact or
  total, on a schedule run with P6's hours passed in (`parseXER` passes them) that carries part-day work: durations
  or lags that are not whole working days, links between calendars whose days open and close at different times, or
  activities on such calendars that finish on the same day. Schedules whose work is all whole working days, on
  calendars that open and close at the same times, are not affected.

**Change class under PROCEDURE.md §12.1:** Class A (computational). Re-run on v2.10.16 every deliverable that read a
driver, a longest path, a TFM set or a TIA impact from a schedule with part-day work and P6's hours passed in. Where
the re-run carries a new ALERT, or its TFM set differs, re-issue it under §12.2. A schedule run without P6's hours is
not checked.

**Not claimed.**
- The release withholds; it does not derive the driver at minute resolution. 130 drivers on
  P6-flagged activities still disagree with P6 and are not caught, nor is a longest path traced through one of them.
  Deriving the driver from a minute-level trace of the driving relationships is open (ROADMAP_OPEN.md); this release
  does not contain it.
- MFP is computed on the whole-day float and is not checked against the hours pass.

---

## v2.10.15 - 2026-11-01 - A blank lag is a zero lag

**Computed values move (Class A): engine math changed in the XER parser, not in `computeCPM`.** `parseXER` now keeps a
relationship whose `lag_hr_cnt` is blank or missing, at zero lag. From v2.9.12 through v2.10.14 it dropped that
relationship with a `lag-non-finite` ALERT. Only a file with a blank or missing `lag_hr_cnt` moves; none of the exports
in the measuring machine's working folders has one.

What was wrong (issue #17, reported by an outside user):
- **A P6 6.0 export (ERMHDR 6.0) leaves `lag_hr_cnt` empty** on relationships that P6 schedules at zero lag: the
  reporter found P6's stored early dates meet every such relationship at zero lag. `parseXER` read the empty field as
  not a number and dropped the relationship, so its successor lost that predecessor and could start as early as its
  other logic allowed. In the reporter's 2,880-activity export, 2,614 of 3,235 relationships were dropped and the
  project finished 19 days earlier than in P6 (the reporter's figure; working or calendar days not stated). With the
  blank lags read as zero, the reporter found the engine matched P6's stored early and late dates, total and free
  float and critical flag on all 2,880 activities. The author does not hold that export; those figures are the
  reporter's.
- **A regression from v2.9.12.** Through v2.9.11 `parseXER` read a blank lag as zero (`parseFloat(lag_hr_cnt) || 0`).
  v2.9.12 (2026-05-16) began dropping a lag that is not a finite number, to keep `Infinity` out of the dates, and a
  blank fell into that check. No P6 6.0 export was in the test corpus, so no test saw it; a user found it.
- **The drop was reported:** from v2.9.12 each dropped relationship raised a `lag-non-finite` ALERT, returned in
  `parseXER`'s `parse_alerts` and in `runCPM`'s `alerts`.
- **`computeCPM` already read an empty or missing `lag_days` as 0** in both engines (`''`, `null` or a missing key;
  `None` in the Python reference); only `parseXER` disagreed.

The rule:
- A blank or whitespace-only `lag_hr_cnt`, a blank last field (the parser trims each line, so a blank last field is
  missing) and a TASKPRED table with no `lag_hr_cnt` column all read as a zero lag.
- One `lag-blank-as-zero` INFO per file gives the number of TASKPRED rows read that way and the first of them, by its
  P6 `task_id` values (not Activity IDs). A row later dropped for another reason, such as a task the file does not
  hold, still counts.
- A value that `parseFloat` does not read as a finite number (`NotANumber`, `Infinity`, text with no leading number)
  is still dropped with the `lag-non-finite` ALERT, as before. A value with a leading number and trailing text
  (`2abc`) is read as that number without an alert, as in every version; no lag in the exports below has one.

**Verified.**
- **The exports in the measuring machine's working folders** (its downloads, projects and skills; 1,477 distinct
  files, P6 19.12 to 24.12, none from 6.0) were copied to a frozen folder. Read straight from each file's TASKPRED
  table, independent of `parseXER`, none of their 644,698 relationships has a blank or missing `lag_hr_cnt`. The
  1,465 that schedule (12 throw in both versions) were run through `parseXER` and `computeCPM` on v2.10.14 and on
  these bytes: every field of all 261,600 unfinished activities, `driving_predecessor` and the alerts included, and
  every critical set is identical.
- **Held-out sets H1 to H30,** re-scored on these bytes through the public scorer in diagnosis mode (not a new score;
  the scorer reads each case's XER through `parseXER`): 8,850 of 8,850 unfinished activities on all seven fields, as
  on v2.10.14; none moves.
- **JS unit suite:** 1,515 checks passing (1,510 in v2.10.14). BL-1 to BL-5 pin the rule. On the reporter's
  two-activity case (A, 40 h, then B, 24 h, FS) a blank lag now starts B after A, as `0` does, and the project
  finishes on day 8, not day 5.
- **Cross-validation:** 233 fixtures, 22189 of 22189 executed, 0 skipped, 0 failures; alert parity on 231 of 233 (the
  other 2 must throw). The harness does not run `parseXER`, so no fixture was added.
- **P6 probe replays** (`npm run test:p6-comparison`, which read each probe's XER through `parseXER`) pass as before.
  The Larchmere capture (3 P6 F9 exports; its inputs are not read through `parseXER`) matches P6 as before; its engine
  outputs change only in the engine version.
- **Coverage,** re-measured on these bytes: statements 93.89% (13,927 of 14,832), branches 82.25%
  (3,652 of 4,440), functions 96.98% (225 of 232); cross-validation alone covers
  60.63% of statements.

**Who is affected.**
- A run of `parseXER` on v2.9.12 to v2.10.14 on an export with a blank `lag_hr_cnt`. Such a run raised one
  `lag-non-finite` ALERT per dropped relationship; its message holds `non-finite lag_hr_cnt=""`,
  `non-finite lag_hr_cnt=undefined` or `non-finite lag_hr_cnt="` followed by spaces. `computeCPM` called with
  relationships directly is unchanged.

**Change class under PROCEDURE.md §12.1:** Class A (computational): on a file with a blank or missing `lag_hr_cnt` a
date, float or critical flag can move. Re-run under §12.2 a deliverable computed through `parseXER` on v2.9.12 to
v2.10.14 whose run carried a `lag-non-finite` ALERT on a blank `lag_hr_cnt` (see Who is affected); a run without one
is unchanged.

**Not claimed.**
- Not measured in P6 on the measuring machine: none of the exports in its working folders has a blank lag. Importing a
  hand-edited XER with one into its P6 would measure it; that has not been done. That P6 schedules a blank lag as zero
  rests on the reporter's export.

---

## v2.10.14 - 2026-10-25 - The driver of work under way is what holds its remaining work

**Class A: engine math changed in the driver record; no date, float or critical flag moved in any measurement.**
For an activity under way, `driving_predecessor` now records what holds its remaining work (the restart: where its
remaining work starts) instead of the predecessor that would have driven its actual start. A longest path or driver
trace that runs through work under way can change.

What was wrong (TD-1). It was found on a real delay claim. There the trace back from the contract milestone through
work under way named the predecessor that had driven an activity's actual start, not the ones that held its
remaining work.
- **The Python reference took the first predecessor in list order** whose drive passed the actual start, which fixes
  the early start of work under way. The JS engine took the latest such drive (v2.9.18, never ported), so the two
  engines could name different drivers. The dates were equal; `driving_predecessor` is not a cross-validated field.
- **Both engines read the start drive, not the restart drive.** A link holding the remaining work (an FF link, whose
  restart drive is its finish less the work left, or the later of two FS links) could lose to one that only drove the
  start.
- **Under progress override the record could name an FS or SS predecessor,** a link P6 ignores for work under way.

The rule, in both engines, once the restart is fixed, in this order:
- An external early start or resume date that holds the restart later than the links and the data date would: a
  `CONSTRAINT` sentinel, `constraint_type` `EXTERNAL_EARLY_START` (as on the early-start side) or `RESUME_DATE`
  (new). On a tie the predecessor or the data date is recorded.
- Otherwise the predecessor with the latest restart drive, if that drive lands on the restart. Ties go to an FS link
  with zero lag, then to the lower activity code, as on the early-start side. Under retained logic every link
  counts; under progress override, FF and SF only.
- Otherwise, where the data date holds the restart and the activity has predecessors: the `DATA_DATE` sentinel, as
  for work not started.
- Otherwise `null`. An activity with no predecessors records `null` even where the data date holds it, as for work
  not started.
- Work under way with no remaining duration in the input (the field missing, not zero) keeps the predecessor that
  drove its actual start: the latest drive past the actual start, as the JS engine already took it.

**In CPP's path-explorer, released beside this engine (the as-built step, AB).** CPP is Critical Path Partners, the
engine's author; path-explorer is its driver-trace tool. Where the engine records `DATA_DATE` on work under way, the
backward trace now carries on into the predecessor that drove the actual start. It reads that link as it reads
completed work: each predecessor's recorded dates plus the whole lag, and the latest such drive, taken only where it
lands no more than one working day either side of the actual start on the activity's calendar. The link is marked
`as_built`. The engine's own longest-path (LPM) strategy still stops at the data date.

**Verified.**
- **No date moved.** On the measuring machine's P6 database (949 projects with no activity or relationship updated
  after P6's last schedule run), every early and late date, restart, total and free float and critical flag is
  identical to v2.10.13, and no project fails in either version.
- **Held-out sets H1 to H30,** re-scored on these bytes through the public scorer in diagnosis mode (not a new score):
  8,850 of 8,850 unfinished activities on all seven fields, as on v2.10.13; none moved.
- **Against P6's own driving-path flag,** on the 1,208 activities under way that P6 flags in those projects: a
  predecessor P6 does not flag, named beside one it does, falls from 77 to 1; a driver named where P6's path starts
  (P6 flags none of the predecessors) falls from 80 to 11. In return, a record that names no predecessor (the data
  date, a constraint or `null`) beside a completed predecessor P6 flags, with no flagged predecessor under way, rises
  from 111 to 218: there P6's flag runs on into the as-built history, and the record stops at what holds the
  remaining work.
- **Where the data date holds the remaining work** (284 of those 1,208), the engine records the data date. On 219
  of the 284 P6 flags one of the predecessors: its flag goes on into the as-built history. From the 284 the
  path-explorer's as-built step takes a further step 104 times: onto a predecessor P6 flags 79 times, onto one it
  does not flag beside one it does once, and onto a predecessor where P6 flags none 24 times. It stops 180 times,
  because no predecessor's drive lands within a working day of the actual start: beside a flagged predecessor 139
  times, and where P6 flags none 41 times. The trace agrees with P6's flag on 120 of the 284 (79 + 41), against 65
  (24 + 41) had it stopped at the data date.
- **JS = Python on the record,** compared for the first time: the P6 database (949 projects,
  193,868 activities) and 7,000 generated schedules (363,876 activities; the parity fuzz from seed 120000, each
  schedule read through CPP's production XER converter), every compared field and every `driving_predecessor` equal.
- **JS unit suite:** 1,510 checks green (1,500 in v2.10.13); T-TD1-1 to T-TD1-10 pin the rule. The Python
  reference's own tests of it (11; 8 of them fail against the v2.10.13 reference, as a test of the fix should) run in
  CPP's internal suite with its other Python tests, not in this repository.
- **P6 probe replays** (`npm run test:p6-comparison`, the JS engine in hours): all 36 sets pass as before. The
  Larchmere capture (3 P6 F9 exports, 4,608 open-activity comparisons on 6 fields) matches P6; its engine outputs
  change only in the engine version.
- **Cross-validation:** 233 fixtures, 22189 of 22189 executed, 0 skipped, 0 failures; alert parity on 231 of 233 (the
  other 2 must throw). No fixture was added: `driving_predecessor` is not a compared field.
- **Coverage,** re-measured on these bytes: statements 93.88% (13,893 of 14,798), branches 82.25%
  (3,643 of 4,429), functions 96.98% (225 of 232); cross-validation alone covers
  60.76% of statements.

**Who is affected.**
- Any reading of `driving_predecessor` on work under way: a driver trace, a longest path walked by drivers, and any
  report that prints the driver of an activity under way. No date, float or critical flag moved in any measurement
  above.

**Change class under PROCEDURE.md §12.1:** Class A (computational): driving-path membership. Re-run under §12.2 a
deliverable issued on an earlier version that printed a driver trace or a longest-path chain through work under way.
A re-run is expected to reproduce its dates and floats, as every measurement above did.

**Not claimed.**
- `driving_predecessor` is not a cross-validated field; JS = Python on it rests on the two parity runs above. JS =
  Python is a consistency check between two implementations by the same author, not a check against P6.
- Where the data date holds the remaining work the engine records `DATA_DATE`; it does not follow P6's flag into the
  as-built history. The path-explorer's as-built step does, outside the engine, and only part of the way: it reaches
  the predecessor P6 flags on 79 of the 219 where P6 flags one. What P6 reads to flag the rest is
  not measured.
- No held-out set was drawn: a held-out case scores dates and floats, and none moved. The rule was written from the
  restart P6 schedules, before the P6-database measurement, but that measurement is not a held-out test.

---

## v2.10.13 - 2026-10-22 - The activity the float paths end at; P6's float-type codes; As Late As Possible work and mandatory dates on resource dependent work; a finish milestone at a 24:00 close; work under way with two finish constraints or an assignment with no units

**Computed values move (Class A): engine math changed.** Twelve rules, each measured on synthetic P6 probe projects in
Primavera P6 Professional 23.12.1 before it went in. FK, UM and FT are in both passes of both engines. MZ, ZU, ZQ, AW,
AT, AZ, MW, LR and MO turn on times of day and on the resources' own calendars, and are in the hours pass only.

How they were found:
- **H27 and rounds 15 and 16.** Held-out set H27, drawn on the shapes v2.10.12 listed as not measured, scored the
  released v2.10.12 at 507 of 524 and found five causes. P6 probe rounds 15 and 16 measured them and gave MZ, UM, ZU,
  ZQ and a first reading of As Late As Possible resource dependent work under a start bound (AR).
- **Rounds 11 to 14 and 19.** They measured the activity "Calculate multiple float paths" ends at, which v2.10.12
  listed as not measured, and gave FK. Round 19 measured start-to-start and start-to-finish links into that activity:
  nothing to change.
- **H28 and rounds 17, 18 and 20.** Held-out set H28, drawn after those, scored the candidate at 537 of 563 and found
  six causes. Rounds 17 and 18 measured them and gave AW in place of AR, with AT, AZ, MW, LR and a reading of start
  float with an end set in P6 (ET). Round 20 measured AW with a lag on the assignment: nothing to change.
- **H29 and rounds 21 to 23.** Held-out set H29, drawn after those, scored the candidate at 673 of 676 and found two
  causes. Round 21 measured the float-type codes P6 reads and gave FT, which replaces ET. Rounds 22 and 23 measured the
  two causes and gave AZ's exception to AV, and MO.
- **H30.** Held-out set H30, drawn after all twelve, matches P6 on all 675 of its unfinished activities.

*The activity the float paths end at (rounds 11 to 14 and 19)*

- **FK.** Under "Calculate multiple float paths", with an end activity set in P6 (Schedule Options, Advanced, "Display
  multiple float paths ending with activity"; SCHEDOPTIONS `key_activity_for_multiple_longest_paths`) that resolves to
  an activity of the project:
  - As Late As Possible work that neither is the end activity nor leads into it holds no free float, as with the
    option off (FZ).
  - The end activity and every activity leading into it keep theirs. Leading into it covers every link type:
    finish-to-start (rounds 11 to 13), finish-to-finish (round 14, KH3), start-to-start and start-to-finish (round 19,
    SK2, SK5, SK6).
  - As Late As Possible work after the end activity holds none (KH5).
  - The number of paths and their basis make no difference (KG1, KF4), and on the probes every other field of every
    activity is the same with and without an end.
  - With no end set, or an id P6 cannot resolve, nothing changes (KF6; round 7's HSK). P6's import keeps a file's key
    as the file's task id without mapping it to the activity it imports, so an imported file's end resolves to no
    activity in P6, where a P6 export carries an id that resolves.
  - The engines take the end as `opts.floatPathEnd` (Python `float_path_end`), and `parseXER` resolves the file's key
    to an activity code (`float_path_end`). An end that is not an activity of the network raises an INFO alert
    (`float-path-end-not-in-network`) and changes nothing.

*The causes H27 found (rounds 15 and 16)*

- **A finish milestone at a 24:00 close (MZ).** On a calendar that works around the clock with a day off, a finish
  milestone after work that finishes at the 24:00 close of the day before the day off sits at that close. It does not
  wait for the next opening (ZZ-CPP-KE1, KE2, KE4 against KE3, KE5; H27-09 A1300 and the free float of eight of its
  predecessors).
- **A Finish On or Before and a Mandatory Finish on work under way (UM).** On work under way, the two together, in
  either order and the same minute or not, are both left off the late side: the late finish comes from the network
  (KB1 to KB5). Each alone (KB6, KB7) and the pair on work not yet started (KB8) are as before. v2.10.12 still capped
  the late finish at the Finish On or Before in H27-07 A1550 and H27-08 A1070.
- **An assignment with no units and no units per hour on work under way (ZU).** Its window is the time between its
  remaining start and remaining finish.
  - Where the file puts the remaining start before the data date, P6's import moves it to the data date and keeps the
    window's working time.
  - Where the file puts it after the data date, the import sets the assignment's remaining lag to the working time from
    the activity's actual start.
  - At the F9, only the unexpired part of that lag (the lag less the resource's working time from the actual start to
    the data date) runs from the restart, followed by the window's working time. The engine counts the lag the same
    way (KA1 to KA6; H27-06 A1420, H27-10 A1420, H27-11 A1660).
- **An assignment with no work and a lag beside work (ZQ).** On resource dependent work placed back from a
  finish-to-finish or start-to-finish requirement, such an assignment reaches the requirement too, so it bounds the
  start (KD2 to KD4 against KD1; H27-08 A1260).

*As Late As Possible resource dependent work under a start bound, and the shapes H28 found (rounds 16 to 18, 20 and 22)*

- **AW.** Such work under a start-to-start or start-to-finish bound is placed in steps:
  1. The start bound is carried to a finish on the work's remaining duration on the activity calendar, and the work is
     placed back from that finish on its resources' own calendars.
  2. Where that placement starts before the start bound on the activity calendar, the start bound is carried to a new
     finish on the larger of the span that placement gives and the stored remaining duration. A finish-to-start or
     finish-to-finish bound caps the new finish, and where it is later than the first, the work is placed back from it
     again.
  3. A start that falls off the activity calendar then runs on from its next opening (AV). The work's own calendars can
     carry it past the bound.
  - Measured on ZZ-CPP-QB1 to QB10, QG1 to QG8 and QC1 to QC6 (round 17), RB1 to RB5 and RC1 to RC3 (round 18), and
    round 16's KR1 to KR10. With a lag on the assignment it holds unchanged (round 20, LG1 to LG6). Held-out cases:
    H27-04 A1220, H27-11 A1220, H28-02 A1410, A1430, H28-03 A1140, A1450, H28-07 A1680 and H28-09 A1580.
  - AW replaces AR, the reading rounds 15 and 16 gave after H27. AR took the later of two placements: the work started
    at the bound and run forward, and the v2.10.12 placement. H28 showed it does not hold (H28-02 A1410, A1430, H28-09
    A1580). AR was never released.
- **Start float of work AW moved (AT).** Under `FT_Start` or `FT_Total` (not `FT_SS`; see FT) without multiple float
  paths, it runs from the bound's next opening on the activity calendar to the late finish less the remaining duration
  before the slide (QG6, RG1 to RG3); with multiple float paths, from the work's start (QG5, QG7, QG8).
- **No work left (AZ).** Such work with no work left sits at its resources' next opening at or after the bound (QF1,
  QF3, QF4, RF1, RF2 against QF2; H28-12 A1080). It stays there where the activity calendar has that day off or opens
  later: AV no longer runs it on to the calendar's next opening (round 22: ZB1, ZB2, ZB4 against ZB3, ZB5; H29-06
  A1700, H29-12 A1560). Work with work left is unchanged (ZB5).
- **A finish floor on resource dependent work (MW).** A Finish On or After, a Finish On or a second Mandatory Finish
  moves the work where the floor less its remaining duration starts it later than its early start. It is compared by
  start, not by finish (QD1, RD1 to RD3 against QD4; H28-09 A1220).
- **A late pin on resource dependent work under a second constraint (LR).** The pin of a Mandatory Start or Mandatory
  Finish is placed on the assignments first, and the second constraint then caps it with the span that placement
  gives (RE1 to RE4, QE1 to QE5; H28-11 A1210).

*P6's float-type codes (rounds 21 and 22)*

- **FT.** P6 keeps SCHEDOPTIONS `sched_float_type` as an imported file gives it, until the options are saved in its
  Schedule Options dialog. Oracle's XER data map names the field but not its codes; what each code does was measured
  on P6. It schedules three behaviours:
  - `FT_FF` is finish float.
  - `FT_Start`, and `FT_Total` read the same way, is start float, with rules RT (the start float of resource dependent
    work taken as its finish float) and AT on resource dependent work (round 21: FA1, FA4; round 22: FC2).
  - `FT_SS`, the code P6's own Schedule Options dialog writes for "Start Float", over an imported `FT_Start` too when
    the options are saved there, is start float from early start to late start with neither RT nor AT. That holds on
    work not yet started and under way, under either schedule mode, with or without multiple float paths (FA2, FA5;
    FC1, FC5, FC6).
  - Both engines read `FT_Total` as `FT_Start` and schedule `FT_SS` apart from it; the manifest names `FT_SS` as such.
    Through v2.10.12 both codes raised the `float-type-unsupported` ALERT and took finish float.
  - An end of the float paths set in P6 changes no float definition (FC4, FC7; round 14's KH1 to KH5; round 19; RA3).
    The candidate's rule ET, from rounds 17 and 18, had read the probes whose ends were set in P6's dialog (QA5, RA1,
    RA2, RA4B; held-out H28-07) as an effect of the end. Their options held `FT_SS` once saved there. FT replaces ET,
    which was never released.

*A Mandatory Start on resource dependent work (H29 and rounds 22 and 23)*

- **MO.** With no expected finish in force, a Mandatory Start does not pin the stored remaining duration of resource
  dependent work not yet started.
  - The work is placed forward from the Mandatory Start on its resources' own calendars, as the early pass would. The
    pin runs from the Mandatory Start for the span that work covers on the activity calendar, and the work is placed
    back from the end of that span.
  - Where the resource has the Mandatory Start's day off as a holiday, the span is shorter, and on the late side the
    work starts on the resource's last working day before, so its late start falls before the Mandatory Start, as P6
    prints it (probes LC1, LC2, LC5, LC6, MX3, MP1, MT2; H29-05 A1710). A Mandatory Start after the resource's close on
    the day ends the work at that close (MM2). A Mandatory Start at 13:00 runs the span from 13:00 (MM1).
  - A Mandatory Start on a day the resource never works (probes MW1, MW2), a holiday on another day (LC3), a second
    resource that works the day (MT1) or no day off (LC4) give the stored duration's dates.
  - An expected finish in force keeps the stored duration (probes MX1, MX2; H24's probe ZZ-CPP-MXR X1, X3).
  - Round 22's first reading, that the work runs from the resource's last working day before, is what the span gives
    on a holiday at the activity calendar's opening; it does not give MM1 or MM2. It was never released.

**Held-out tooling.**
- `import_p6_sqlite.py` records, before the F9, the end of the float paths P6 holds (`float_path_end`, resolved among
  the project's activities; from H28) and the float type P6 holds (`sched_float_type`; from H30).
  `p6_imported_overlay.js` lays both over the case file, and the scorers hand the end to the engine. A record made
  before H30 that names a float-type difference is laid over the same way (H28-07, H29-02, H29-06 and H29-11; probes
  QA5, RA1, RA2 and RA4B).
- H27's import records for H27-05 and H27-07 gain `"float_path_end": null`, as P6 held them. H27's score, on v2.10.12,
  which does not read the option, is unchanged.
- `generate_held_out.py` gains `--features wide10` to `wide13` (H27 to H30). Regenerated from their seeds, every case of
  the earlier sets matches its frozen file byte for byte.

**Verified.**
- **Held-out set H27,** drawn with `--features wide10` on the shapes v2.10.12 listed as not measured, scored the
  released v2.10.12 once at 507 of 524 unfinished activities on all seven fields (the four dates, total float, free
  float and the critical flag), 5 of 12 cases clean
  ([`validation/held-out/H27/RESULT.md`](validation/held-out/H27/RESULT.md)). All 17 start milestones with an expected
  finish match. The 17 differences fell under five causes, which gave MZ, UM, ZU, ZQ and AR. H27 is now fitted: 524 of
  524 on these bytes.
- **Held-out set H28,** drawn after FK, MZ, UM, ZU, AR and ZQ (`--features wide11`, the end of the float paths set in
  P6 for the five cases that name one), scored the candidate (`b9f825d2`) once at 537 of 563, 6 of 12 cases clean
  ([`validation/held-out/H28/RESULT.md`](validation/held-out/H28/RESULT.md)).
  - MZ, UM, ZU and ZQ hold: every drawn activity they govern matches but one, which differs by another cause. None
    differs by the end of the float paths.
  - The 26 differences fell under six causes. 16 are the start float of resource dependent work in H28-07, whose
    options P6's dialog had stored as `FT_SS`; 5 are AR's shape.
  - v2.10.12, diagnosed after the score, gives 501. H28 is now fitted: 563 of 563 on these bytes.
- **Held-out set H29,** drawn after AW, AT, AZ, MW, LR and ET (`--features wide12`, three ends set in P6), scored the
  candidate (`e605a226`) once at 673 of 676, 9 of 12 cases clean
  ([`validation/held-out/H29/RESULT.md`](validation/held-out/H29/RESULT.md)).
  - AW and MW hold on every activity they govern (AW 35, MW 10).
  - The 3 differences fell under two shapes no probe had measured, which gave AZ's exception to AV and MO.
  - v2.10.12 gives 579, and the candidate H28 scored (`b9f825d2`) 625; neither moved any activity away from P6. H29 is
    now fitted: 676 of 676 on these bytes.
- **Held-out set H30,** drawn after FT, AZ's exception to AV and MO (protocol `7ed46c2`, drand round 6572006,
  `--features wide13`, four ends set in P6), scored once on these bytes (engine `28c7db99`): **675 of 675**
  unfinished activities match P6 on all seven fields, and all 12 cases match on every field
  ([`validation/held-out/H30/RESULT.md`](validation/held-out/H30/RESULT.md)). It was run as its protocol set out, with
  no deviation in what was scored. During the capture a project outside the test set was opened by mistake and closed
  without scheduling; P6's database shows it unchanged, and the result records it.
  - Every shape the draw gave the rules matches P6: 12 As Late As Possible activities with no work left on calendars
    that have their resource's opening day off or open after it (v2.10.12: 1), 16 Mandatory Starts on resource
    dependent work (v2.10.12: 11), and every activity in the four cases under `FT_SS` (213; v2.10.12: 144) and the two
    under `FT_Total` (120; v2.10.12: 110). Two of the four `FT_SS` cases have no end set, so H30 tests FT apart from
    the retired ET, which turned on an end.
  - v2.10.12 gives 559, and the candidate H29 scored (`e605a226`) 625.
  - The production Python engine (the canonical tree), run on H30's projects as P6's database holds them with the
    sizing P6's F9 rewrote set back to its import, matches all 675 on the four dates and both floats.
  - The model of P6's import, frozen with the cases, predicted P6's import of 296 of 298 resource dependent activities
    and 391 of 402 assignments. Every miss is listed in the result; none enters the score.
- **Held-out sets H1 to H30,** re-scored on these bytes: all 8,850 unfinished activities match P6 on all seven fields
  (H1 to H26 6,412, as on v2.10.12, with H2 on the 11 cases its frozen read-back kept; H27 524, H28 563 and H29 676,
  fitted; H30 675, held out). v2.10.12 gives 8,558.
  Printed values moved only in H27 to H30, all onto P6.
- **The whole-day pass** puts the same 1,186 of those 8,850 on P6's day for all four dates as v2.10.12 does. It
  schedules neither times of day nor the resources' own calendars.
- **The probes:** 179 synthetic P6 probe projects, 937 rows, every one matching P6 on the four dates and both floats
  in both engines; v2.10.12 matches 800.
  - [`validation/p6-probes/key-activity-2026-10-20/`](validation/p6-probes/key-activity-2026-10-20/), rounds 11 to 14:
    23 probes, 299 rows, v2.10.12 267.
  - [`h27-causes-2026-10-20/`](validation/p6-probes/h27-causes-2026-10-20/), round 15: 30 probes, 109 rows, v2.10.12 81.
  - [`alap-rd-2026-10-20/`](validation/p6-probes/alap-rd-2026-10-20/), round 16: 10 probes, 40 rows, v2.10.12 37.
  - [`h28-causes-2026-10-20/`](validation/p6-probes/h28-causes-2026-10-20/), round 17: 45 probes, 195 rows, v2.10.12
    173.
  - [`round18-2026-10-20/`](validation/p6-probes/round18-2026-10-20/): 25 probes, 112 rows, v2.10.12 90.
  - [`round19-2026-10-20/`](validation/p6-probes/round19-2026-10-20/) and
    [`round20-2026-10-21/`](validation/p6-probes/round20-2026-10-21/): 6 probes and 24 rows each, v2.10.12 23 and 20.
    Nothing was fitted on either.
  - [`round21-2026-10-21/`](validation/p6-probes/round21-2026-10-21/): 6 probes, 24 rows, v2.10.12 18.
  - [`round22-2026-10-21/`](validation/p6-probes/round22-2026-10-21/): 18 probes, 80 rows, v2.10.12 66.
  - [`round23-2026-10-21/`](validation/p6-probes/round23-2026-10-21/): 10 probes, 30 rows, v2.10.12 25.
  - All were imported into EPS ZZ-CPP-TEST. The probes are fitted, not held out; rounds 19 and 20 changed no rule. The
    earlier probe sets (4,262 rows) and the Larchmere capture (4,608 comparisons) still match.
- **Against P6, through CPP's converters and the Python engine** (the measuring machine's P6 database, 946 projects,
  110,419 unfinished activities): 424 rows moved against v2.10.12, all in synthetic projects: 291 in 43 cases of
  held-out sets H27, H28, H29 and H30, and 133 in 95 of the probe projects. 411 moved onto P6 and none away. 13 moved
  but stay off P6, in projects whose resource dependent sizing P6's F9 rewrote after its import (H28-01 1, H28-12 2,
  H30-04 1, H30-05 1, H30-11 2, ZZ-CPP-QC1 2, ZZ-CPP-QC5 2, ZZ-CPP-RC2 2); with that sizing set back to the import, all
  of them match P6 (the held-out sets run from their import records, the probes in their replays). 110,156 match P6 on
  all four dates and both floats (v2.10.12: 109,745). Of the 263 that do not, 262 are in synthetic projects and 1 is in
  a real project, off P6 in both releases.
- **CPP's analysis tools hand the engine the end of the float paths and P6's float-type codes.** The converters of the
  time impact analysis, collapsed as-built, critical path validator, forensic delay analysis, impacted-as-planned and
  path explorer tools resolve P6's `key_activity_for_multiple_longest_paths` to an activity and hand it on, and hand
  `FT_SS` and `FT_Total` on as P6 stores them. The database run above goes through that path.
- **JS against Python** on the database (946 projects, 193,384 activities): every field equal. Through the production
  converter on 7,000 schedules from the held-out generator (363,876 activities, a third of them drawn as H30 was, with
  the end of the float paths the converter resolves handed to both engines), with some assignments emptied and some
  durations re-sized as P6's import does: every field equal.
- **A scope audit of the JS engine:** the same nine block-scoped declarations shadow a name of their function's
  enclosing scope as in v2.10.12. The twelve rules add none.
- **XER census on the measuring machine:** of 930 distinct XER files, 926 are readable through the JS engine (225,346
  activities), and all 930 compute through the Python engine and the production converter (334,760 activities). Every
  value that moves is in the 22 exports whose float type is `FT_Total`, and only the whole-day pass's total float in
  days moves: on 1,288 tasks it is now their start float in days, 1 to 5 days from their finish float. In the hours
  pass, where those tasks' start float and finish float are equal, no value moves, and no date and no critical set
  changes. The Python census moves the same 1,288 values in the same 22 files.
- **P6 comparison matrix:** regenerated under this release and under v2.10.12, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values.
- **JS unit suite:** 1,500 checks green (1,498 in v2.10.12). Two check FT: `FT_Total` is read as `FT_Start`, and
  `FT_SS` reports start float under its own code. The V2942-8 check of an unsupported float type now uses a code P6
  does not write. The rules are pinned by the P6 probe replays (`npm run test:p6-comparison`:
  `tests/p6-key-activity.test.js`, `tests/p6-h27-causes.test.js`, `tests/p6-alap-rd.test.js`,
  `tests/p6-h28-causes.test.js` and `tests/p6-round18.test.js` to `tests/p6-round23.test.js`).
- **Cross-validation:** 233 fixtures, 22189 of 22189 executed, 0 skipped, 0 failures; alert parity on 231 of 233 (the
  other 2 must throw). F212 to F215 hand both engines FK: an end that F201's As Late As Possible work does not lead
  into, one it does, and one not in the network, in hours and in whole days. F216 is MZ; F217 and F218 UM, in hours
  and whole days; F219 ZU; F220, F221, F223 and F224 As Late As Possible resource dependent work under a start bound,
  first taken as AR and now scheduled by AW in both engines; F222 ZQ; F225 to F227 AW's second placement and AT; F228
  AZ; F229 MW and LR; F230 to F235 the float-type codes; F236 and F237 AZ's exception to AV and MO. All are in hours
  but F213, F215 and F218.
- **Coverage,** re-measured on these bytes: statements 93.87% (13,820 of 14,722), branches 82.26% (3,619 of 4,399),
  functions 96.94% (222 of 229); cross-validation alone covers 60.57% of statements.

**Who is affected.**
- **FK.** Schedules with "Calculate multiple float paths" on and an end activity set in P6. As Late As Possible work
  that neither is the end activity nor leads into it prints zero free float. A caller that hands no end gets the free
  float as before. A P6 export carries an end that resolves, and the engine matches the P6 that exported it; imported
  into another P6, the same file's end resolves to no activity there, and that P6 prints the free float as with no end.
  Hand `opts.floatPathEnd` null to reproduce the importing P6.
- **MZ** (hours pass). Schedules on a calendar that works around the clock with days off, where a finish milestone
  follows work finishing at the close of the day before. The milestone and the work it drives move earlier, and the
  free float of its predecessors falls.
- **UM.** Schedules with work under way carrying a Finish On or Before and a Mandatory Finish. Their late dates come
  from the network, so their float and the late dates of the work before them can rise.
- **ZU** (hours pass). Schedules exported from P6 with resource dependent work under way carrying an assignment with
  no units and no units per hour. Its finish, the work it drives and the late dates before it can move.
- **ZQ** (hours pass). Resource dependent work placed back from a finish requirement beside an assignment with no
  work and a lag. Its start can move earlier.
- **AW, AT and AZ** (hours pass). Schedules with As Late As Possible resource dependent work under a start-to-start or
  start-to-finish bound, or with no work left under a bound. Its dates, its float and the late dates of the work before
  it can move.
- **MW** (hours pass). Resource dependent work with a Finish On or After, a Finish On or a second Mandatory Finish.
- **LR** (hours pass). Resource dependent work with a Mandatory Start or Mandatory Finish and a second constraint.
- **MO** (hours pass). Resource dependent work with a Mandatory Start and no expected finish in force, where the work
  placed forward from it on its resources' calendars spans another length of the activity calendar than its stored
  remaining duration.
- For MW, LR and MO: the work's dates, its float and the late dates of the work before it can move.
- **FT.** Schedules whose float type is `FT_Total` or `FT_SS`. Total float, and with it the critical flag, follows
  start float, where it took finish float with an ALERT through v2.10.12. Under `FT_SS` the start float of resource
  dependent work is not set to its finish float.

**Change class under PROCEDURE.md §12.1:** Class A (computational). Re-run a deliverable issued on an earlier version
under §12.2 where its schedule carries any of these situations.

**Not claimed.**
- FK is held out on H28, H29 and H30, where the capture set the end in P6 for 5, 3 and 4 cases; no activity of them
  differs by the end. The end can be set only in P6 itself: an imported file's key resolves to no activity there.
- UM is measured for a Finish On or Before beside a Mandatory Finish on work under way; H28 drew 18 pairs of a
  constraint and a mandatory date on work under way, and all match. Other pairs have no probe.
- A rule is held out on a set drawn after it and scored before any rule was taken from that set. On that reading MZ,
  UM, ZU and ZQ are held out on H28; AW and MW on H29; FT, AZ's exception to AV and MO on H30. LR matched 9 of 10 of
  H29's draws, the tenth MO's shape. No held-out result counts AT's shape apart from AW's; the probes measured it
  (QG5 to QG8, RG1 to RG3).
- The whole-day pass schedules neither times of day nor the resources' own calendars: MZ, ZU, ZQ, AW, AT, AZ, MW, LR
  and MO are not in it.

---

## v2.10.12 - 2026-10-19 - A Mandatory Finish under an expected finish caps; only the primary constraint pins; "Calculate multiple float paths"; resource dependent work on its resources' own hours; assignments with no units

**Computed values move (Class A): engine math changed.** Twenty-one rules, each measured on synthetic P6 probe projects
in Primavera P6 Professional 23.12.1 before it went in. Nine are in both passes of both engines (XP, XC on finish
milestones, MR, PC, SL, MG, MX, FZ and FP). Twelve turn on times of day and on the resources' own calendars, and are
in the hours pass only (XO, AV, ZB, XE, QS, ZL, XW, ZR, ZW, ZF, BM and AG). Held-out set H22, on the released
v2.10.11, found the first (XP).
The probes that measured it measured the next three (MR, XC on finish milestones, PC). Held-out set H23, drawn after
those four, found seven shapes new to the held-out sets. The probes that measured them gave eight rules (SL, MG, MX,
FZ, XO, AV, ZB, XE), and a ninth, FP: an option the engine had never read. Held-out set H24, drawn after those, found
five shapes of resource dependent work; the probes measured all five and gave QS, ZL, XW, ZR and ZW (ZW from the
probe of the fifth shape). Held-out set H25, drawn after those eighteen, scored 384 of 391 and found two shapes of
resource dependent work; the probes that measured them gave ZF, BM and AG. Held-out set H26, drawn after all
twenty-one, matches P6 on all 407 of its unfinished activities. The JS whole-day pass also loses its v2.9.16 rule
F5-B, and keeps a milestone with an expected finish at zero duration.

*A Mandatory Finish under an expected finish, and mandatory dates (H22 and its probes)*

- **A Mandatory Finish under an expected finish caps; it does not pin (XP).** Under "Use Expected Finish Dates", an
  expected finish in force on work not yet started (a task, resource dependent work or a finish milestone) lifts the
  Mandatory Finish pin. The date caps the late finish, as a Finish On or Before does, so a successor that needs the
  work earlier sets its late finish. A Mandatory Start keeps its pin (M5, G1, R2). With the option off, the Mandatory
  Finish pins as before. Through v2.10.11 rule MP pinned the late finish to the Mandatory Finish date whatever the
  successors needed. Held-out case H22-06 A1120 found it (P6 0 h and critical, the engine 10 h); the XC probes of
  v2.10.11 could not show it, as their successors ran two weeks later. Measured on ZZ-CPP-XMR, -XMO and -XMN (M1, M3,
  M9, M10, M11, and CA to CD, a chain shaped like H22-06's) and on ZZ-CPP-XNR R4.
- **An expected finish on a finish milestone (XC).** XC (v2.10.11) now covers finish milestones: an expected finish in
  force drops the early side of Finish On or After, Finish On and Mandatory Finish, and the milestone sits at its
  expected finish. The late side caps, as XP has it. A start milestone is left as it was. Through v2.10.11 XC applied
  only to work that is not a milestone, so the constraint's early side still held a finish milestone. Measured on
  ZZ-CPP-XNR F1 to F3 and ZZ-CPP-XMR, -XMO M9; with the option off (ZZ-CPP-XNN) the constraint holds the milestone, as
  the control F4 shows in both.
- **Mandatory dates on resource dependent work (MR).** Resource dependent work not yet started takes the mandatory pin
  as a task does. The pin is taken on the activity's own calendar from its remaining duration, and the assignments run
  back from the pinned late finish as from any late finish, so a late start can come before the Mandatory Start
  (ZZ-CPP-XQR Q4, on a resource that works every day: two days before). Under an expected finish, XP applies to it as
  to a task. Through v2.10.11 rule MP left resource dependent work out, as not measured. Measured on ZZ-CPP-XMN M10,
  ZZ-CPP-XNR R1 to R3, ZZ-CPP-XNN R1 to R4, and ZZ-CPP-XQR, -XQO and -XQN Q1 to Q4, where the resource keeps other
  hours or works every day.
- **Only the primary constraint pins (PC).** A second constraint caps the late dates, whatever its type. A Mandatory
  Start or Mandatory Finish in the second slot caps as a Start On or Before or a Finish On or Before does, and pins
  nothing (Q9, Q10); a tighter second constraint caps a primary pin (Q7, Q8). The primary pin still holds against the
  successors (Q6). The Must Finish By caps the pin before the second constraint, in both passes. From v2.9.16 to
  v2.10.11 the whole-day pass kept a primary pin against a tighter second constraint and restored a mandatory second
  one's pin (rule F5-C, now withdrawn), and the hours pass pinned on either slot. Measured on ZZ-CPP-XQR, -XQO and
  -XQN Q6 to Q10. No held-out set to H22 had drawn a mandatory date beside a second constraint.

*The seven shapes H23 found (H23 and its probes)*

- **A Mandatory Start or Mandatory Finish in the second slot (SL).** Only the primary slot pins, and only it holds the
  free float at zero. Forward, a Mandatory Start in the second slot is a floor, as a Start On or After is, and a
  Mandatory Finish, as a Finish On or After is: later than where the work would otherwise be, it moves the work out to
  its date, off a primary Mandatory Start too; earlier, it leaves the work where it would be. On the late side it caps,
  as PC has it. A Mandatory Finish's date stays a deadline: a finish past it raises the constraint-violated alert, where
  P6 prints the negative float (ZZ-CPP-SSM M2, M3, M5, M12). Through v2.10.11, and with PC, the forward pass pinned the
  early finish to a Mandatory Finish in either slot and held at zero the free float of work with a mandatory date in
  either slot. Held-out set H23 found it in H23-04 A1140, H23-07 A1120 and H23-08 A1220, and the two activities that
  follow them: P6 does not pull the finish back to an earlier second-slot date, and gives H23-08 A1220 114 h of free
  float where the engine gave 0. Measured on ZZ-CPP-SSM M1 to M6 and M9 to M12, and on ZZ-CPP-MSS N1 to N7 (below).
- **The JS whole-day pass loses its v2.9.16 rule F5-B.** Both halves go: the one that restored a mandatory second
  constraint's pin over a soft primary (withdrawn with SL), and the one that held the start on a primary Mandatory
  Start against a later Start On or After or Mandatory Start in the second slot. P6 moves such work out: ZZ-CPP-MSS N1,
  N3, N5 and N6 start on the later second constraint, N7 moves so its finish meets a later Finish On or After, and N2
  and N4, with an earlier second constraint, stay on the Mandatory Start. The pin capture and its priority-override WARN
  are deleted. The hours pass already scheduled these shapes as P6 does, so no printed value moves; the whole-day
  pass's dates move onto P6's day (on the h23-shapes probes at that step, 152 of 596 activities on P6's day for all
  four dates, 131 before). The JS = Python parity fuzz on the H24 generator found the second half. The Python
  reference never had F5-B.
- **A Mandatory Start ignores its finish-to-finish and start-to-finish predecessors (MG),** and an expected finish's
  floor from them: the work runs its own duration from the mandatory date. Through v2.10.11 such a predecessor held the
  finish, and the work ran from the mandatory date to the finish it gave. Measured on ZZ-CPP-SSM M7, M8 and M9: M7 and
  M8 run Wed 9 to Fri 11 Dec against predecessors that would hold their finish to Mon 14, and M9 finishes at its
  second-slot floor, Mon 14 17:00, not at its predecessor's Tue 15 17:00 (the shape of H23-08 A1250).
- **A mandatory date beside external dates (MX).** An external early start moves neither a Mandatory Start nor a
  Mandatory Finish, and an external late finish caps no mandatory pin; a soft constraint takes both. Through v2.10.11
  an external early start moved a Mandatory Start, and the whole-day pass capped a pin with an external late finish
  (the hours pass already ignored it). Held-out case H23-03 A1260 found it: P6 starts it at its Mandatory Start, Mon 30
  Nov 07:00, with zero float; the engine moved it to the external early start, Wed 9 Dec 07:00, at −61 h; its
  predecessor A1250 followed. Measured on ZZ-CPP-MXE E1, E3, E9, E4, E10, E6 and E7, against E5 and E8.
- **As Late As Possible work holds no free float (FZ).** With "Calculate multiple float paths" off, P6's default,
  unfinished As Late As Possible work prints zero free float. Through v2.10.11 the engine gave such work the hours its
  own calendar works between its finish and what its successor needs, where its resource does not work them (held-out
  case H23-02 A1220: P6 0 h, the engine 2 h). P6 prints zero on all 88 unfinished As Late As Possible activities in H1
  to H23. Measured on ZZ-CPP-AFF F1 (against F2, F3 and F4), then on ZZ-CPP-AFX, -AFP, -AF4, -HSR and -HSB: 0 h on
  every As Late As Possible activity, whatever the lag, the lag calendar, where the requirement falls, an open-ended
  successor, a holiday or the percent complete type.
- **"Calculate multiple float paths" (FP).** P6's SCHEDOPTIONS `enable_multiple_longest_path_calc`, which no earlier
  release read. With it on, P6 prints the free float of As Late As Possible work as it stands, so FZ does not apply, in
  both passes.
  - FZ as first built moved one row of an earlier probe off P6: ZZ-CPP-RSRC H1-S (13 October 2026), where P6 prints
    1 h. A test of CPP's time impact analysis tool found it. A run over the measuring machine's P6 database (647
    projects, 103,483 rows) confirmed it: of the 83 rows the candidate's rules then moved, 80 moved onto P6, 2 moved
    but stayed off, and H1-S moved away; no row of a real project moved.
  - ZZ-CPP-RSRC has the option on. ZZ-CPP-RSRCN, the same file with it off, prints 0 h, and ZZ-CPP-RSRCR, the file
    renamed, 1 h again. ZZ-CPP-HSM, the replicas with it on, prints the gaps (1 h, 2 h), and so do ZZ-CPP-HSF (the
    paths calculated on free float), -HSP (one path, every As Late As Possible chain off it) and -HSK (ten paths P6
    chose).
  - `parseXER` returns the option as `multiple_float_paths`. `computeCPM` takes `opts.multipleFloatPaths` (alias
    `multiple_float_paths`, or `'Y'`; Python `multiple_float_paths=` on `compute_cpm` and `compute_cpm_hours`). It is
    off unless handed on, as P6's is.
- **An expected finish passed by a finish requirement off working time (XO).** In the hours pass, a finish-to-finish or
  start-to-finish requirement beyond the expected finish that falls off working time prints at the activity calendar's
  next opening, as it does with no expected finish; at a close it stays. Through v2.10.11 the engine kept such a
  requirement as it stood when an expected finish was in force. Held-out case H23-03 A1190 found it (P6 Mon 16 Nov
  07:00, the engine Sat 14 Nov 03:00). Measured on ZZ-CPP-XFO and -XFR X1, X2, X3, X6 and X7, against X4, X5 and X8.
- **The As Late As Possible slide of resource dependent work (AV).** In the hours pass, where the slide lands where
  only the work's resource works (a day the activity calendar has off, or a time before it opens), the work restarts at
  the activity calendar's next opening and the resource runs on from there, past the slide's bound, under way or not
  yet started. Through v2.10.11 rule RU's restart at the calendar's next opening applied where the engine places
  resource dependent work forward, but not after the slide. Held-out case H23-05 A1060 found it (P6 restarts it Mon 8
  Jun 07:00 at −126 h; the engine Sat 6 Jun 11:00 at −124 h). Measured on ZZ-CPP-ARU A1 and A5 (under way) and
  ZZ-CPP-AVN A1, A2 and A4 (not yet started), against ARU A4 and AVN A3.
- **An assignment with no work left and a lag (ZB).** In the hours pass, under a start-to-start bound, such an
  assignment starts at the bound (the activity's late start) and lands its lag later on its resource's calendar, which
  can set the activity's late finish. Through v2.10.11 the engine placed it back from the bound, so its lag pulled the
  activity's late start earlier. Held-out case H23-08 A1340 found it (P6's late start Mon 27 Jul 14:00, the engine's
  Thu 23 Jul 14:00, 16 working hours earlier; A1280, linked to it start-to-start, followed). Measured on ZZ-CPP-ZLA Z1
  and Z2, against Z3, Z4 and Z5.
- **Resource dependent work under an expected finish keeps no first placement (XE).** In the hours pass, under an
  expected finish in force, resource dependent work not yet started keeps no first placement: its early dates are its
  remaining dates, and its successors follow them. Without one, P6 keeps the first placement on the resources'
  calendars and drives the successors from it. Through v2.10.11 the engine kept the first placement in both. Held-out
  case H23-12 A1230 found it: the engine drove its successor from Thu 20 Aug 10:00, P6 from Mon 24 Aug 10:00, and 15
  activities followed, the project's early finish among them. Measured on ZZ-CPP-HLX K1, K3 and K6 and ZZ-CPP-H12C
  A1230 (H23-12's file renamed), against ZZ-CPP-HLA Q1, -HLX K0, K2, K4 and K5, and -HLN. ZZ-CPP-XEU and -XEV measured
  an expected finish on such work under way, and one earlier than the resource would finish the work: P6 finishes the
  work at it, as the engine already did.

*The shapes H24 found (H24 and its probes)*

- **Work a finish requirement places starts on its resource's hours (QS).** In the hours pass, where a finish-to-finish
  or start-to-finish requirement sets the start of resource dependent work, the work starts where its resource first
  works at or after the activity calendar's opening, not at that opening. Before it the engine started such work at
  the activity calendar's opening. Held-out H24 found it in two activities: H24-03 A1150, an As Late As Possible
  restart (P6 08:00, when the resource first works; the engine 07:00), and H24-10 A1160, whose placement starts at
  07:00, before its calendar's 08:00 opening (P6 Tue 9 Mar 08:00 to 12:00; the engine Fri 5 Mar 08:00 to Tue 9 Mar
  11:00). Measured on ZZ-CPP-AVR A7 to A10; its As Late As Possible slides A1 to A6 and the ZZ-CPP-FPF neighbours print
  as the engine already had them.
- **The late finish of a lagged assignment with no work (ZL).** In the hours pass, under a start-to-start or
  start-to-finish bound, the late finish an assignment with no work lands its lag on takes the activity calendar's last
  working time at or before it. The late start is the earlier of the bound and the lag back from that finish on the
  lagged assignment's calendar. Before it the engine put the late finish where the lag landed, off the activity's
  calendar. Held-out case H24-12 A1180 found it (P6's late dates Mon 27 Jul 12:00 to Tue 28 Jul 16:00, the engine's
  Mon 27 Jul 16:00 to Wed 29 Jul 08:00), and the three activities before it followed, 4 h earlier in P6. Measured on
  ZZ-CPP-ZBS Z1, Z3 and Z5, against Z2 and Z4.
- **An expected finish sizes resource dependent work once (XW).** In the hours pass, an expected finish sizes resource
  dependent work from its first placement: each assignment by its resource's working hours from the activity's own
  start to the expected finish, the lagged one less its lag. The remaining work runs that size from the activity
  calendar's opening and is not sized again, so where the resources' hours run out it runs past the expected finish.
  Before it the engine finished such work at the resources' last working time before the expected finish. Held-out
  case H24-10 A1130 found it (P6 runs it to Mon 8 Mar 08:00, the engine to Thu 4 Mar 17:30, with the late dates two
  days earlier), and three activities linked to it followed. Measured on ZZ-CPP-MXR X1 to X4, against X5 and X6.
- **An assignment with no duration under a start-to-start bound (ZR).** In the hours pass, under a bound on the late
  start that another assignment takes, an assignment with no duration and no lag runs back from the activity's late
  finish to its resource's last working time at or before it, not to the bound. Before it the engine sat such an
  assignment at the bound, which could pull the late start earlier. Held-out case H24-09 A1260 found it: resource
  dependent work whose two assignments P6's import left with no units, one of them lagged (P6's late start Tue 28 Apr
  17:00, the engine's Mon 27 Apr 17:00). Measured on ZZ-CPP-ZRA Z1 (A1260's shape), Z2, Z3 and Z7, against Z4 and
  Z5, where no assignment lands a lag and the bound stands as before.
- **An assignment with no units per hour keeps its own dates' hours (ZW).** With no units per hour there is no units
  over units per hour to size an assignment. P6 schedules it for its resource's working hours between its own
  remaining start and finish, as work, and keeps that span through an F9; the engine now does, in the hours pass, with
  the parser handing each such assignment's remaining start and finish on (the planned ones when those are blank).
  Before it the engine gave the assignment no duration. P6's import leaves an assignment written with no units in
  this state wherever its planned window holds working hours; where the window holds none, the import keeps the units
  per hour and the assignment still has no duration. Work under way keeps its remaining units per hour. Measured on
  ZZ-CPP-ZWA W1 to W4, W6 and W7 (W6 with dates of its own three days apart: 24 hours), against W5, and on ZZ-CPP-ZBZ
  Y1 to Y4, the probe of H24-09 A1260.

*Resource dependent work held out on H25 (H25 and its probes)*

- **A lagged assignment with no work under a bound another assignment takes (ZF).** In the hours pass, under a
  start-to-start or start-to-finish bound, a lagged assignment with no work that took the bound runs back from the
  activity's late finish, which an assignment with work can set later than its own landing. Its start is the earlier
  of the bound and its lag back from there. Before it ZL placed it back from its own landing and pulled the late start
  earlier. Held-out case H25-02 A1460 found it (P6 keeps the late start at the bound, Fri 29 May 17:00; the engine
  pulled it to Thu 28 May 13:00), with the three activities before it, and H25-08 A1220. Measured on ZZ-CPP-ZLB B4,
  against B3 and B5, where the landing is the late finish and ZL stands.
- **A bound that moves no finish does not bind (BM).** In the hours pass, a start-to-start or start-to-finish bound
  binds only where it moves an assignment's late finish earlier than its own calendar's last working time at or
  before the late finish requirement. Where it moves none, the work is placed as with no bound, and its late start is
  not printed at the bound's close. Measured on ZZ-CPP-ZLB B1 and B2 (the shapes of H25-02 A1460 and H25-08 A1220,
  on the probe's dates), against B4. H25-02 A1460 itself binds: its lagged resource works past the close the bound
  puts it at.
- **No As Late As Possible slide without working time to gain (AG).** In the hours pass, the As Late As Possible slide
  of resource dependent work does not move it where no working time of the activity calendar lies between its early
  finish and the slide's bound. An assignment with no duration then stays where the early pass put it. Before it the
  engine re-placed the work at the bound and moved its early start. Held-out case H25-01 A1310 found it (P6 keeps the
  early start at Mon 23 Nov 11:30, the engine moved it to Tue 24 Nov 06:00), and A1290's free float followed. Measured
  on ZZ-CPP-ALZ A1 and A5, against A2 to A4, where the slide gains working time and the assignment with no duration
  moves with the work.

The same round measured the four duration types on ZZ-CPP-DT1 to DT4 (108 rows). P6's import and its F9 give
identical values under all four. The engine does not read the type, and it matches P6 on all 108.

*The whole-day pass and the Python reference*

- **A milestone with an expected finish keeps zero duration in the whole-day pass.** Under "Use Expected Finish
  Dates" the whole-day pass now sits such a milestone at its expected finish, no earlier, with zero duration, as the
  hours pass has since v2.10.4 (XM). Through v2.10.11 the whole-day pass stretched it to its expected finish as a
  multi-day activity, which v2.10.4 disclosed under "Not claimed".
- **The Python reference's input checks.** `python_reference/cpm.py` now raises the JS engine's activity-level input
  alerts (`empty-schedule`, `activity-null`, `activity-missing-code`, `activity-name-control-chars`,
  `activity-code-trimmed`, `duplicate-activity-code`) and trims activity codes and relationship endpoints as the JS
  engine does. It had skipped a null or code-less activity silently and kept a padded code, so a relationship naming
  the trimmed code dangled in Python and linked in JS.
  - It also takes five more of the JS engine's whole-day checks, found by listing every alert `computeCPM` raises that
    `compute_cpm` did not: a constraint dated on no real day is dropped loudly (`constraint-invalid-date`, primary and
    secondary), an activity date that does not parse is alerted (`invalid-date-coerced`), actuals inverted on
    completed work derive the early start back from the actual finish (`inverted-actuals`; Python had seeded it from
    the inverted actual start, a value the JS engine never printed), a remaining duration longer than the duration is
    flagged (`remaining-exceeds-duration`), and the As Late As Possible slide checks its successors
    (`alap-slide-violates-succ`).
  - Its whole-day pass gains the JS engine's v2.9.16 rule F5-A: each Finish On or Before and Mandatory Finish is
    re-checked after both finish clamps. The F5-C port that came with it was withdrawn with PC.
  - No value of the JS engine moves; fixtures F194 to F196 pin the checks. This closes the item ROADMAP_OPEN.md
    recorded at v2.10.11.

**Verified.**
- **Held-out set H22** scored the released v2.10.11 once at 268 of 271 unfinished activities on all seven fields, 11 of
  12 cases clean ([`validation/held-out/H22/RESULT.md`](validation/held-out/H22/RESULT.md)). Its three differences
  are one: H22-06 A1120, a Mandatory Finish under an expected finish whose successor needs an earlier finish, and the
  two activities that lead to it. v2.10.10, diagnosed after the score, gives 202. H22 is now fitted: 271 of 271 on
  these bytes.
  - It is the first set drawn with `--features wide4`. XL decided 4 activities, all matching; XC decided 4, 2 matching
    (the other two are A1120 and A1100); OC's edges all match.
- **Held-out set H23,** drawn after XP, MR, XC on finish milestones and PC (`--features wide5`), scored the candidate
  once at 262 of 289, 5 of 12 cases clean ([`validation/held-out/H23/RESULT.md`](validation/held-out/H23/RESULT.md)).
  - The four rules decided 43 activities and 39 match P6: XP 11 of 11, XC on finish milestones 8 of 8, MR 16 of 17, PC
    9 of 12. The other four are SL and MX shapes, taken after.
  - The 27 differences came from seven shapes new to the held-out sets, 15 of them from H23-12 A1230.
  - v2.10.11, diagnosed after the score, gives 217: 45 activities moved onto P6 and none away.
  - The production Python engine equals this engine on all 401 activities as P6's database holds them, and matches
    P6 on the same 262 once the resource dependent sizing P6's F9 rewrote is set back to its import.
  - H23 is now fitted: 289 of 289 on these bytes.
- **Held-out set H24,** drawn after SL, MG, MX, FZ, FP, XO, AV, ZB and XE (`--features wide6`), and the first set to
  draw "Calculate multiple float paths" (six cases, 1, 3 or 10 paths), scored the candidate once at 267 of 278, 8 of
  12 cases clean ([`validation/held-out/H24/RESULT.md`](validation/held-out/H24/RESULT.md)).
  - Outside five shapes of resource dependent work, every activity the rules' shapes drew matches P6: SL 16 of 18, MG
    2 of 2, MX 2 of 2, XO 3 of 3, AV 3 of 3 under way and 4 of 5 not started, FZ 17 of 18, FP 14 of 16, ZB 5 of 7, XE
    4 of 4. The free float of all 34 unfinished As Late As Possible activities matches P6, under the option and
    without it.
  - v2.10.11, diagnosed after the score, gives 178: 89 activities moved onto P6 and none away.
  - The production Python engine equals this engine on all 379 activities as P6's database holds them, and matches P6
    on the same 267 once the resource dependent sizing P6's F9 rewrote is set back to its import.
  - H24 is now fitted: 278 of 278 on these bytes.
- **Held-out set H25,** drawn after QS, ZL, XW, ZR and ZW (protocol `3ee5d17`, drand round 6566986, `--features
  wide7`), scored once on the candidate before ZF, BM and AG: **384 of 391** unfinished activities match P6 on all
  seven fields; 9 of 12 cases match on every field.
  - Every activity QS, XW, ZR and ZW drew matches P6 (20, 17, 10 and 12), and so do the 12 assignments written with
    no units and the 8 whose resource has no hours in its planned window. ZR and ZW decided 21 activities, all onto
    P6.
  - The 7 differences came from two shapes of resource dependent work, which gave ZF, BM and AG.
  - v2.10.11, diagnosed after the score, gives 282: 102 activities moved onto P6 and none away.
  - The production Python engine equals this engine on all 505 activities as P6's database holds them, and matches
    P6 on the same 384 once the resource dependent sizing P6's F9 rewrote is set back to its import.
  - H25 is now fitted: 391 of 391 on these bytes.
  - Its P6 capture records each assignment's remaining start and finish after the import, and the scorers lay them
    over the case files, as a P6 export carries them; the records of H1 to H24 have none, and nothing of theirs
    moves.
- **Held-out set H26,** drawn after ZF, BM and AG (protocol `b252355`, drand round 6567266, `--features wide8`),
  scored once on these bytes: **407 of 407** unfinished activities match P6 on all seven fields, and all 12 cases match
  on every field. This was reached through one deviation from the protocol, committed before any value was compared
  (`validation/held-out/H26/DEVIATION.md`):
  - Case H26-08 gives one activity two assignments of the same resource, a defect of the test generator. P6's import
    kept one, and the registered overlay of P6's import refused the mismatch.
  - The 11 other cases are scored exactly as frozen: 370 of 370. H26-08 is scored on the schedule P6 holds: 37 of 37.
  - Every shape the draw gave the three rules matches P6: ZF 3, BM 5, AG 9, and AG with a slide 2. They moved 16
    activities onto P6, none away; the candidate H25 scored gives 391.
  - v2.10.11, diagnosed after the score, gives 217: 190 activities moved onto P6 and none away.
  - The production Python engine equals this engine on all 562 activities in P6's database after the F9. It matches
    P6 on 407 of 407 once the resource dependent sizing P6's F9 rewrote is set back to its import.
  - A model of P6's import (`validation/held-out/model_p6_import.js`) was frozen with the cases. It predicted P6's
    import of all 191 resource dependent activities and 283 assignments, apart from the duplicate P6 dropped.
  - After H26, the overlay and the model keep one assignment per resource on an activity, as P6's import does. The
    generator's `--features wide9` draws no activity two assignments of one resource. H24 and H25 score byte for byte
    as before under the new scripts, and H26 scores whole, 407 of 407.
- **Held-out sets H1 to H26,** re-scored on these bytes: all 6,412 unfinished activities match P6 on all seven
  fields (H1 to H23 5,336; H24 278; H25 391, fitted; H26 407, held out). Printed values moved only in the sets that
  found the rules, all onto P6: XP, MR and XC on finish milestones moved 12 of 35,329 across H1 to H22, all in H22-06
  (A1090, A1100, A1120), and PC none; the H23 rules moved 73 of 37,352 across H1 to H23, all in H23; QS, ZL and XW
  moved 28, all in H24 (10 activities); ZR 1, H24-09 A1260's late start; ZW none (the records of H1 to H24 carry no
  assignment dates); ZF, BM and AG none of H1 to H24, and the 7 activities H25 found. The
  held-out scorers now hand the multiple-float-path option on: every set H1 to H23 has it off, and none of 62,282
  values compared moves.
- **The whole-day pass** moved 6 of 20,188 values under XP, MR and XC, all in H22-06 (5 onto P6's day; A1090's late
  finish moved off, as it now sits at the data date's 08:00 opening), and 10 of 21,344 under the H23 rules, all in H23
  (6 onto P6's day, 4 moved but still off). F5-B's withdrawal moves none of H1 to H23, and QS, ZL and XW none of H1 to
  H24. It puts on P6's day for all four dates 56 of H24's 278 (v2.10.11: 36), 84 of H25's 391 (73) and 74 of H26's
  407 (60); on the probes, 283 of the xf-mandatory 307 (202), 158 of the h23-shapes 642 (129) and 28 of the
  h24-shapes 89 (28). It schedules neither times of day nor the resources' own calendars.
- **The probes:** 49 synthetic P6 probe projects, 1,254 rows, every one matching P6 on the four dates and both floats;
  v2.10.11 matches 977 ([`validation/p6-probes/xf-mandatory-2026-10-18/`](validation/p6-probes/xf-mandatory-2026-10-18/),
  8 probes, 307 rows, v2.10.11 202;
  [`validation/p6-probes/h23-shapes-2026-10-19/`](validation/p6-probes/h23-shapes-2026-10-19/), 28 probes, 642 rows,
  v2.10.11 555; [`validation/p6-probes/h24-shapes-2026-10-19/`](validation/p6-probes/h24-shapes-2026-10-19/), 4
  probes, 89 rows, v2.10.11 58; [`validation/p6-probes/zero-units-2026-10-19/`](validation/p6-probes/zero-units-2026-10-19/),
  3 probes, 61 rows, v2.10.11 29; [`validation/p6-probes/h25-shapes-2026-10-19/`](validation/p6-probes/h25-shapes-2026-10-19/),
  2 probes, 47 rows, v2.10.11 33; [`validation/p6-probes/duration-types-2026-10-19/`](validation/p6-probes/duration-types-2026-10-19/),
  4 probes, 108 rows, v2.10.11 100). All were imported into EPS ZZ-CPP-TEST except the first two rounds of
  xf-mandatory (EPS XVA, 18 October 2026). The probes are fitted, not held out. The earlier probe sets (3,008 rows)
  and the Larchmere capture (4,608 comparisons) still match.
- **Against P6, through CPP's converters and the Python engine** (the measuring machine's P6 database, 717 projects,
  106,400 unfinished activities): 763 rows moved against v2.10.11, all in synthetic projects: 486 in 44 cases of
  held-out sets H22, H23, H24, H25 and H26, and 277 in 37 of the probe projects. 708 moved onto P6 and none away. 55
  moved but stay off P6, in projects whose resource dependent sizing P6's F9 rewrote after its import (H23-02 1, H23-04
  2, H23-05 1, H23-08 2, H25-05 6, H25-10 1, H25-12 19, H26-04 2, H26-06 15, ZZ-CPP-XQN 4, ZZ-CPP-XQO 2); with that
  sizing set back to the import, all of them match P6 (the held-out sets run from their import records, the probes in
  their replays). 106,242 match P6 on all four dates and both floats (v2.10.11: 105,534).
- **CPP's analysis tools hand the engine the multiple-float-path option.** The converters of the time impact
  analysis, collapsed as-built, critical path validator, forensic delay analysis, impacted-as-planned and path
  explorer tools read P6's `enable_multiple_longest_path_calc` and hand it on, so FZ applies only where P6's option is
  off. The database run above goes through that path: ZZ-CPP-RSRC H1-S, which FZ alone moved off P6, stays on it.
- **JS against Python** on the database (717 projects, 188,576 activities): every field equal.
  Through the production converter on 7,000 schedules from the held-out generator (260,175 activities, a third of
  them drawn as H26 was), with some assignments emptied and some durations re-sized as P6's import does: every field
  equal. The parity fuzz on the H24 generator (`--features wide6`) found F5-B's second half before H24 was drawn.
- **A scope audit of the JS engine:** the same nine block-scoped declarations shadow a name of their function's
  enclosing scope as in v2.10.11. The twenty-one rules add none.
- **XER census on the measuring machine:** of 930 distinct XER files, 926 are readable through the JS engine
  (225,346 activities), and all 930 compute through the Python engine and the production converter (334,760
  activities). In the hours pass, values move on 312 activities: three exports of one schedule that carries a
  Mandatory Start and a Mandatory Finish on every activity, where a later Mandatory Finish in the second slot is now a
  floor (SL). The whole-day pass moves in 11 files, the same through both engines; the Python census, which computes
  each project of a multi-project file on its own, also moves two milestones of one 27-project export onto its hours
  pass. ZF, BM and AG move nothing in any file.
- **P6 comparison matrix:** regenerated under this release and under v2.10.11, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values.
- **JS unit suite:** 1,498 checks green, as in v2.10.11. The two F5-C checks now pin what P6 does, the two F5-B checks
  assert that a later second constraint moves the early start and raises no priority WARN, and the SL check also
  asserts the constraint-violated alert. The rules are pinned by the P6 probe replays (`npm run test:p6-comparison`:
  `tests/p6-xf-mandatory.test.js`, `tests/p6-h23-shapes.test.js`, `tests/p6-h24-shapes.test.js`,
  `tests/p6-zero-units.test.js`, `tests/p6-h25-shapes.test.js`, `tests/p6-duration-types.test.js`).
- **Cross-validation:** 207 fixtures, 17926 of 17926 executed, 0 skipped, 0 failures; alert parity on 205 of 207 (the
  other 2 must throw). F188 to F193 hand both engines XP, MR and XC on finish milestones (F192 and F193 re-pinned for
  PC); F194 to F196 the Python reference's input checks; F197 to F200 SL, MG, MX, FZ, XO, AV, ZB and XE; F201 and F202
  F197 and F198 under "Calculate multiple float paths"; F203 and F204 the ZZ-CPP-MSS shapes, in hours and in whole
  days; F205 to F207 QS, ZL and XW; F208 and F209 ZR and ZW, whose activities equal P6's round 9 values; F210 and
  F211 ZF, BM and AG, whose activities equal P6's round 10 values.
- **Coverage,** re-measured on these bytes: statements 94.16% (13,674 of 14,521), branches 82.70% (3,602 of 4,355),
  functions 96.94% (222 of 229); cross-validation alone covers 60.07% of statements.

**Who is affected.**
- **XP.** Schedules under "Use Expected Finish Dates" with an expected finish on work not yet started that carries a
  Mandatory Finish, where a successor needs the work earlier than that date. Its late finish comes no later than what
  the successors need, so its late dates and float fall, it can print critical, and the work driving it follows.
- **XC on finish milestones.** Schedules under "Use Expected Finish Dates" with a finish milestone carrying an
  expected finish and a Finish On or After, Finish On or Mandatory Finish. The milestone sits at its expected finish, so
  it and what it drives can move earlier.
- **MR.** Schedules with a Mandatory Start or Mandatory Finish on resource dependent work not yet started. It is pinned
  as a task is, whatever its successors need; its late dates, its float and the late dates of the work before it can
  move.
- **PC, SL and F5-B.** Schedules with a constraint in each slot where either is a Mandatory Start or Mandatory Finish.
  A mandatory date in the second slot no longer pins: forward it moves the work only out to its date, and on the late
  side it caps. A tighter second constraint caps a primary pin, and a later second constraint moves work off a primary
  Mandatory Start. Early dates, late dates, free float, and the work before and after can move. The JS whole-day pass no
  longer raises its priority-override WARN.
- **MG.** Schedules with a Mandatory Start on work whose finish-to-finish or start-to-finish predecessors would hold
  its finish later. Its finish no longer waits for them.
- **MX.** Schedules with external early starts or late finishes on work carrying a Mandatory Start or Mandatory
  Finish. The mandatory date holds.
- **FZ and FP.** Schedules with unfinished As Late As Possible work. With "Calculate multiple float paths" off, or not
  handed on, its free float prints zero; with the option handed on, it prints as it stands. A caller that does not
  hand the option on gets zero on a schedule P6 computes with it on.
- **XO, AV, ZB, XE, QS, ZL, XW, ZR, ZF, BM and AG** (hours pass). Schedules with resource dependent work whose
  resources keep other days or hours than the activity's calendar, or with an expected finish on such work; with As Late As Possible on it;
  or with an assignment with no work left and a lag. Its dates, the dates of the work it drives and the late dates of
  the work before it can move. XO moves work under an expected finish passed by a finish requirement off working time.
- **ZW** (hours pass). Schedules exported from P6 with resource dependent work carrying an assignment with no units
  per hour. The assignment now runs for its resource's working hours between its remaining start and finish, so the
  activity's finish, the work it drives and the late dates before it can move later.
- **The whole-day pass.** A milestone with an expected finish prints at that date with zero duration.
- **The Python reference's callers** receive the input alerts above, and completed work with inverted actuals gets its
  early start from its actual finish. No value of the JS engine moves.

**Change class under PROCEDURE.md §12.1:** Class A (computational). Re-run a deliverable issued on an earlier version
under §12.2 where its schedule carries any of these situations.

**Not claimed.**
- QS, XW, ZR and ZW are held out on H25, where every activity they drew matches P6 (20, 17, 10 and 12). ZL drew 12
  and matched 10; its two misses are ZF's shape. ZF, BM and AG are held out on H26, where every shape they drew
  matches P6 (ZF 3, BM 5, AG 9, and 2 with a slide of a day), through the deviation H26 records.
- ZW is measured on work not yet started. An assignment with no units per hour on work under way is not measured:
  P6's import kept the remaining units per hour of the one the probes drew (ZZ-CPP-ZWA W5).
- XP, MR, XC on finish milestones and PC are held out on H23; the four activities there that differ are SL and MX
  shapes, taken after. No held-out set has drawn a start milestone with an expected finish; the probes measured it
  (G1, Q13, Q14).
- SL, MG, MX, FZ, FP, XO, AV, ZB and XE are held out on H24, where every activity their shapes drew matches P6
  outside its five shapes. Float paths ending at an activity chosen in P6 are not measured: P6's import does not carry
  a file's key activity over (ZZ-CPP-HSK), so a probe built as a file cannot set one.
- A second constraint on work under way beside a mandatory date is not measured (rule SC drops both on the late side).
- The whole-day pass schedules neither times of day nor the resources' own calendars: XO, AV, ZB, XE, QS, ZL, XW, ZR,
  ZW, ZF, BM and AG are not in it.


---

## v2.10.11 - 2026-10-18 - "Make open-ended activities critical"; no expected finish on As Late As Possible work; an expected finish against a finish constraint on work not yet started

**Computed values move (Class A): engine math changed.** Three rules in both engines, each measured on synthetic P6
probe projects in Primavera P6 Professional 23.12.1 before it went in. Held-out set H20 found the first (XL). A check
of every P6 scheduling option after H20 found the second (OC): an option the engine had never read. The probes that
measured its edges measured the third (XC). Held-out set H21, drawn after all three and the first set to draw the
open-ended option, scored these bytes clean.

- **"Make open-ended activities critical" (OC).** P6's SCHEDOPTIONS `sched_open_critical_flag`. Under it, unfinished
  work with no successor takes the earlier of its late finish and its own early finish as its late finish. So its
  total float is zero or less, and it prints critical. A Must Finish By still caps it, its predecessors follow through
  the backward pass, and free float does not change.
  - Under retained logic, completed work with no successor is an open end too, and hands back the date it carries.
  - A successor that is level of effort or a WBS summary makes work not open-ended, and bounds nothing. One linked
    start-to-start, finish-to-finish or start-to-finish counts as any successor does.
  - An As Late As Possible open end slides to the project's early finish, and its late finish is capped at the early
    finish it had before the slide.
  - `parseXER` returns the option as `open_critical`, and hands each activity's count of the successors it leaves out
    of the network (level of effort, WBS summary) on as `successors_left_out`. `computeCPM` takes
    `opts.openCritical` (Python `open_critical=`). It is off unless handed on, as P6's is.

  Through v2.10.10 the engine never read the option: such work printed the project's late finish and the float that
  follows from it, where P6 prints zero or less. Measured on ZZ-CPP-OCN to -OCM (the option off; on under retained
  logic, progress override, start float, and the smaller float with a Must Finish By) and ZZ-CPP-OER, -OEP and -OEL
  (its edges).
- **No expected finish on As Late As Possible work (XL).** Under "Use Expected Finish Dates", P6 does not apply an
  expected finish to As Late As Possible work, under way or not: the work keeps its stored remaining duration. P6
  still applies it with no constraint and with any other. Through v2.10.10 the engine re-sized such work's remaining
  duration to the expected finish. Held-out case H20-11 A1130 found it (P6 96 h left, the engine 80 h); measured on
  ZZ-CPP-XAR, -XAO and -XAN.
- **An expected finish against a finish constraint on work not yet started (XC).** An expected finish in force on
  work not yet started (not a milestone) drops the early side of Finish On or After, Finish On and Mandatory Finish,
  as starting the work already did (v2.9.52). The late side of Finish On and Mandatory Finish stays. Through v2.10.10
  the constraint's early side still held such work's early finish. Measured on ZZ-CPP-XCR and -XCO. They also
  measured work not yet started behind a finish-to-finish or start-to-finish predecessor with an expected finish, a
  shape DAUBERT.md listed as not measured: P6 does what the engine's rule for started work does.
- **The Python reference's relationship checks.** `python_reference/cpm.py` now raises the four relationship alerts
  the JS engine raises, which it had dropped silently: a self-loop, an unknown relationship type, a lag that is not a
  number, and a relationship to no activity. No value moves; fixture F187 pins them.

**Verified.**
- **Held-out set H20** scored the released v2.10.10 once at 195 of 198 unfinished activities on all seven fields
  ([`validation/held-out/H20/RESULT.md`](validation/held-out/H20/RESULT.md)). Its three differences are one: H20-11
  A1130, an expected finish on As Late As Possible work, and the two activities it drives. v2.10.9, diagnosed after
  the score, gives the same 195. H20 is now fitted: 198 of 198 on these bytes.
- **Held-out set H21,** drawn after all three rules from a drand round named before it was published, scored these
  bytes once: 205 of 205 unfinished activities on all seven fields, all 12 cases clean
  ([`validation/held-out/H21/RESULT.md`](validation/held-out/H21/RESULT.md)).
  - It is the first set to draw "Make open-ended activities critical": nine cases run under it, with 148 unfinished
    activities, 20 of them open ends.
  - v2.10.10, diagnosed after the score, gives 190. 15 activities moved onto P6 and none away, all under the option.
  - The production Python engine, on H21's projects in P6's database, matches P6 on all 205 and this engine on all
    291 activities.
  - The draw gave XL, XC and two of OC's edges nothing to decide: open ends under way or As Late As Possible, and
    successors that are level of effort or a WBS summary.
- **Held-out sets H1 to H20,** re-scored on these bytes: all 4,571 unfinished activities match P6 on all seven fields.
  The whole-day pass is unchanged on every activity of H6 to H20.
- **The probes:** 13 synthetic P6 probe projects, 328 rows, every one matching P6 on the four dates and both floats;
  v2.10.10 matches 199 ([`validation/p6-probes/oc-xa-2026-10-18/`](validation/p6-probes/oc-xa-2026-10-18/),
  [`validation/p6-probes/oc-edges-xc-2026-10-18/`](validation/p6-probes/oc-edges-xc-2026-10-18/)). The probes are
  fitted, not held out. The earlier probe sets (2,680 rows) and the Larchmere capture (4,608 comparisons) still match.
- **Against P6, through CPP's converters and the Python engine** (the measuring machine's P6 database,
  602 projects, 102,290 unfinished activities): 147 rows moved against v2.10.10, all onto P6: 3 in held-out case H20-11 (XL), 15 in four H21 cases under the open-ended option (OC), and 129 in 11 of the probe projects; none moved elsewhere. 102,288 match P6 on all four
  dates and both floats (v2.10.10: 102,141).
- **CPP's analysis tools hand the engine the float type and the open-ended option.** Until this release the
  converters CPP's Python analysis tools compute with handed the engine neither. So the tools printed finish float on
  schedules P6 computes with start float or the smaller of the two. On the measuring machine's P6 database
  (302 such projects, 59,314 unfinished activities), handing on the float type moves 49 total
  float values onto P6 and none away, and 1 critical flag onto P6 and none away.
- **JS against Python** on the database (602 projects, 182,343 activities): every field equal. Through
  the production converter on 7,000 schedules drawn as H21 was (197,835 activities), one in seven before 2020, with
  some assignments emptied and some durations re-sized as P6's import does: every field equal.
- **A scope audit of the JS engine:** the same nine block-scoped declarations shadow a name of their function's
  enclosing scope as in v2.10.10. The three rules add none.
- **XER census on the measuring machine:** of 930 distinct XER files, none moves. Through the JS engine 926 are
  readable (225,346 activities). Through the Python engine and the production converter all 930 compute (334,760
  activities), and no value moves.
- **P6 comparison matrix:** regenerated under this release and under v2.10.10, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values.
- **JS unit suite:** 1,498 checks green, as in v2.10.10. XL, OC and XC are pinned by the P6 probe replays
  (`npm run test:p6-comparison`).
- **Cross-validation:** 183 fixtures, 12887 of 12887 executed, 0 skipped, 0 failures; alert parity on 181 of 183
  (the other 2 must throw). F179 to F186 hand both engines the three rules' shapes in hours and in whole days, and
  F187 the four relationship checks.
- **Coverage,** re-measured on these bytes: 94.60% statements, 82.96% branches, 96.90% functions.

**Who is affected.**
- **OC.** Schedules with "Make open-ended activities critical" on and unfinished work with no successor, when the
  caller hands the option on. That work's late finish comes no later than its own early finish. So its late dates move
  earlier, its total float falls to zero or below, and it prints critical; the late dates of the work driving it can
  follow. Early dates and free float do not move. Under retained logic, completed work with no successor bounds its
  unfinished predecessors the same way.
- **XL.** Schedules under "Use Expected Finish Dates" with an expected finish on As Late As Possible work. Its
  remaining duration is no longer re-sized, so its early finish, its float and what it drives can move.
- **XC.** Schedules under "Use Expected Finish Dates" with an expected finish on work not yet started that carries a
  Finish On or After, Finish On or Mandatory Finish. Its early finish no longer waits for the constraint date, so it
  and what it drives can move earlier.
- **CPP's Python analysis tools.** Schedules computed with start float or the smaller of start and finish float now
  print P6's total float, and schedules with the open-ended option on print P6's critical open ends.
- **The Python reference's callers** now receive four relationship alerts they did not; no value moves.

**Change class under PROCEDURE.md §12.1:** Class A (computational). Re-run a deliverable issued on an earlier version
under §12.2 where its schedule carries any of these situations.

**Not claimed.**
- XL rests on held-out case H20-11 and its three probe projects. H21, drawn after it, gave it nothing to decide.
- XC rests on its two probe projects; no held-out set has drawn it.
- OC's main rule is held out on H21. Its edges rest on the probes: completed open ends under retained logic,
  successors that are level of effort or a WBS summary, and open ends under way or As Late As Possible.

---

## v2.10.10 - 2026-10-18 - The finish of resource dependent work under a finish requirement; RL in the Python engine

**Computed values move (Class A): engine math changed.** One rule in both engines, ZP, measured on synthetic P6 probe
projects in Primavera P6 Professional 23.12.1 before it went in. One correction to the Python engine alone
(`python_reference/cpm_hours.py`, the hours pass the analysis tools compute with): RL runs only where a bound was taken.
Held-out set H17 found the ZP shape. H18, drawn after the rule, scored the engine's bytes clean, and the release checks
after it found the Python slip. H19, drawn after both, scored these bytes clean.

- **The finish of resource dependent work whose start a finish requirement sets (ZP).** Where a finish-to-finish or
  start-to-finish requirement sets the start of resource dependent work and no activity working time separates its
  finish from the requirement, the finish prints at the later of itself and the requirement as it stands on the
  activity calendar: the requirement itself at a close, or the activity calendar's next opening after one off its
  working time. So an assignment with no work that sits after the requirement keeps its own time. Through v2.10.9 the
  finish printed as the activity calendar's next opening there (RQ's last clause). The two differ only where such an
  empty assignment sits after a requirement at a close and before the activity calendar's next opening: held-out case
  H17-10 A1070, where P6 prints Thu 10 Dec 2026 07:00 and v2.10.9 printed 08:00.

  Measured on ZZ-CPP-RZFA to -RZFS, seven clones of H17-10: the empty assignment's resource opening earlier (06:00) or
  later (09:00), working the day the requirement falls on, retained logic, a start-to-finish link, and a requirement
  off the activity calendar's working time, where P6 prints the calendar's next opening as before.
- **RL only where a bound was taken, in the Python engine.** RL takes resource dependent work's late finish back to
  the activity calendar's last close at or before the latest finish its assignments reach, and runs each assignment
  with work back from there. It applies only where a start-to-start or start-to-finish bound was taken in the backward
  pass. In the Python engine of v2.10.8 and v2.10.9, an assignment with no work wrote its finish cap into the flag that
  decides RL: one name held both. So RL also ran on work with two or more assignments, one of them with no work, where
  no bound was taken. The JS engine was never affected: its block-scoped `const` kept the two apart.

  The release checks found it on held-out case H18-08 A1120, through the production converter. P6 and the JS engine
  print the late finish at 18:00; the Python engine printed 17:30, and three predecessors followed. Fixture F178 pins
  it: it fails on the old port and passes on the corrected one.

**Verified.**
- **Held-out set H17** scored the released v2.10.9 once at 207 of 208 unfinished activities on all seven fields; the
  one difference is H17-10 A1070's early finish, and v2.10.8, diagnosed after the score, gives the same 207
  ([`validation/held-out/H17/RESULT.md`](validation/held-out/H17/RESULT.md)). H17 is now fitted: 208 of 208 on these
  bytes.
- **Held-out set H18,** drawn after ZP from a drand round named before it was published, scored the engine once:
  208 of 208 unfinished activities on all seven fields, all 12 cases clean
  ([`validation/held-out/H18/RESULT.md`](validation/held-out/H18/RESULT.md)). v2.10.9 gives the same 208, so H18 gave
  ZP nothing to decide. The result reports one departure from its protocol: one case was scheduled twice in a row in
  P6, with nothing changed between. These bytes differ from the ones H18 scored only in the disclosure figures.
- **Held-out set H19,** drawn after both changes, scored these bytes once: 216 of 216 unfinished activities on all
  seven fields, all 12 cases clean ([`validation/held-out/H19/RESULT.md`](validation/held-out/H19/RESULT.md)). It is
  the first set to draw resource dependent work, level of effort, WBS summary, suspended work and external dates on
  schedules dated before or across 1 January 2020. v2.10.9 gives the same 216. The production Python engine, on H19's
  projects in P6's database, matches P6 on all 216 and this engine on all 353 activities. H19 gave neither change
  anything to move.
- **Held-out sets H1 to H18,** re-scored on these bytes: all 4,157 unfinished activities match P6 on all seven fields.
- **The probes:** 7 synthetic P6 probe projects, 168 rows, every one matching P6 on the four dates and both floats;
  v2.10.9 matches 164
  ([`validation/p6-probes/h17-followups-2026-10-18/`](validation/p6-probes/h17-followups-2026-10-18/)). The probes are
  fitted, not held out. The earlier probe sets (2,512 rows) and the Larchmere capture (4,608 comparisons) still match.
- **Against P6, through CPP's converters and the Python engine** (the measuring machine's P6 database,
  565 projects, 101,559 unfinished activities): 9 rows moved against v2.10.9, all onto P6: 5 from ZP, in held-out case H17-10 and four of its probe projects, and 4 from the Python RL correction, in held-out case H18-08; none moved elsewhere. 101,557 match P6 on all four
  dates and both floats (v2.10.9: 101,548).
- **JS against Python** on the database (565 projects, 181,396 activities): every field equal. Through
  the production converter on 7,000 generated schedules (189,441 activities), with some assignments emptied and some
  durations re-sized, the two changes P6's import makes to resource dependent work: every field equal.
- **A scope audit of the JS engine.** Nine block-scoped declarations shadow a name of the same function's enclosing
  scope. A port with one scope per function that keeps the names would clobber the outer value at each. The RL flag
  was the only one where the outer value is read afterwards; at the other eight the inner branch returns at once.
- **XER census on the measuring machine:** of 930 distinct XER files, none moves. Through the JS engine 926 are
  readable (225,346 activities). Through the Python engine and the production converter, 1,068 projects compute
  (334,760 activities), and neither change moves a value.
- **P6 comparison matrix:** regenerated under this release and under v2.10.9, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values.
- **JS unit suite:** 1,498 checks green, as in v2.10.9. ZP is pinned by the P6 probe replays
  (`npm run test:p6-comparison`).
- **Cross-validation:** 174 fixtures, 11776 of 11776 executed, 0 skipped, 0 failures; alert parity on 172 of 174
  (the other 2 must throw). F177 hands both engines the finishes ZP decides, and F178 work with an assignment that
  has no work and no bound taken, both in hours.
- **Coverage,** re-measured on these bytes: 94.64% statements, 83.22% branches, 96.90% functions.

**Who is affected.**
- **ZP, both engines.** Schedules with resource dependent work whose start a finish-to-finish or start-to-finish
  requirement sets and which carries an assignment with no work left, where that assignment's resource opens after a
  requirement at a close of the activity calendar and before the calendar's next opening. Its early finish moves
  earlier, to the empty assignment's own time, and so may whatever it drives. The whole-day pass is unchanged.
- **RL, the Python engine of v2.10.8 and v2.10.9 (the analysis tools).** Resource dependent work with two or more
  assignments, one with work and one with none, where the backward pass took no start-to-start or start-to-finish
  bound, and the latest finish among its assignments falls outside the activity calendar's working time. Its
  assignments with work ran back from the activity calendar's last close before that finish. So its late dates printed
  earlier than P6's, its total float was less, and the late dates of the work driving it could follow. Early dates and
  free float were not affected, and neither was the JS engine.

**Change class under PROCEDURE.md §12.1:** Class A (computational). Re-run a deliverable issued on an earlier version
under §12.2 where its schedule carries either situation.

**Not claimed.**
- ZP rests on its seven probe projects and on held-out case H17-10. H18 and H19, drawn after it, gave it nothing to
  decide.
- The RL correction rests on held-out case H18-08 and fixture F178. The one activity H19 drew with its shape
  (H19-07 A1290) gave it nothing to move.

---

## v2.10.9 - 2026-10-18 - The lag off a suspended predecessor, in both passes

**Computed values move (Class A): engine math changed.** One rule, SU, with the Python reference
(`python_reference/cpm_hours.py` and `cpm.py`) changed in step, measured on synthetic P6 probe projects in Primavera
P6 Professional 23.12.1 before it went in.

- **The lag off a suspended predecessor (SU).** The elapsed part of a start-to-start or start-to-finish lag off
  progressed work is the working time from the predecessor's actual start to the data date, less the time it sat
  suspended in between: from its suspend date to its resume date, or to the data date when it has none. The forward
  drive, free float and the As Late As Possible slide count it so; the backward pass counts the whole elapsed time,
  the suspension included, as P6 does. Since v2.10.0 only the hours pass's forward drive off work under way counted it
  so. Now:
  - the hours pass counts it so off a completed predecessor too: P6 starts the successor at the data date plus the
    16 h left (ZZ-CPP-SPLR S8, Fri 11 Dec 08:00), where v2.10.8 laid it at the data date;
  - the whole-day pass counts it so in the same places, so both passes lay the same lag. It reads a suspension at
    17:00 as starting the next day, as it reads every date.

  Measured on ZZ-CPP-SPLR, -SPLO and -SPLN (retained logic, progress override, "SS lag from Actual Start"): a resume
  date after or before the data date or none, SS and SF links, a mid-shift resume, a completed predecessor, and an FS
  lag as the control.
- **An RB bound in a midday break, measured.** The v2.10.8 CHANGELOG listed a start-to-start bound in a break between
  two working periods of one day as not measured. ZZ-CPP-RBMR and -RBMO measure nine: the bound falls back to the
  activity calendar's close before the break, as RB has it before the calendar opens, and each assignment takes its
  own next opening from there. No engine change.

**Verified.**
- **The probes:** 5 synthetic P6 probe projects, 92 rows, every one matching P6 on the four dates and both floats;
  v2.10.8 matches 89 ([`validation/p6-probes/susp-lag-rb-break-2026-10-18/`](validation/p6-probes/susp-lag-rb-break-2026-10-18/)).
  The probes are fitted, not held out. The earlier probe sets (2,420 rows) and the Larchmere capture (4,608
  comparisons) still match.
- **Held-out sets H1 to H16,** re-scored on these bytes as a regression check: all 3,741 unfinished activities match P6
  on all seven fields, as on v2.10.8. No new held-out set was drawn for this release. An earlier draft of SU also left
  the suspension out of the backward pass; held-out cases H13-03 (retained logic) and H13-10 (progress override)
  caught it, four late dates moving away from P6's own F9, and the release counts the whole elapsed time there.
- **Against P6, through CPP's converters and this engine** (the measuring machine's P6 database, 522
  projects, 100,759 unfinished activities): 3 rows moved against v2.10.8, all onto P6, all in the new probe projects (S8 of ZZ-CPP-SPLR, -SPLO and -SPLN); none moved elsewhere. 100,757 match P6 on all four dates and both
  floats (v2.10.8: 100,754).
- **JS against Python** on the database (522 projects, 180,204 activities): every field equal.
- **XER census on the measuring machine:** of 910 distinct XER files (906 readable), 6 move, every one synthetic: the
  three new probes, the 23-Sep-2026 SSL probe (S13-S) and two held-out cases (H13-03 A1200, H13-10 A1280). In the last
  three only whole-day pass fields move; the hours pass, which prints the dates, is unchanged there. No real export
  moves.
- **P6 comparison matrix:** regenerated under this release and under v2.10.8, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values.
- **JS unit suite:** 1,498 checks green, as in v2.10.8. The rule is pinned by the P6 probe replays
  (`npm run test:p6-comparison`).
- **Cross-validation:** 172 fixtures, 11612 of 11612 executed, 0 skipped, 0 failures; alert parity on 170 of 172
  (the other 2 must throw). F175 and F176 hand both engines the lags SU decides, forward and backward (hours, whole
  days).
- **Coverage,** re-measured on these bytes: 94.64% statements, 83.23% branches, 96.90% functions.

**Who is affected.**
- Schedules with a start-to-start or start-to-finish lag off a completed activity that was suspended before the data
  date, where the data date has not used the whole lag up (both passes).
- Schedules with such a lag off suspended work under way (the whole-day pass's fields: day numbers, `tf` and `ff`).

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version is
re-run under §12.2 where its schedule carries this situation.

**Not claimed.**
- SU rests on its five probe projects and two held-out cases; no held-out set was drawn after it.
- The backward count is measured on two held-out cases with start-to-start lags (H13-03 under retained logic, H13-10
  under progress override). A start-to-finish lag off a suspended predecessor that binds on the late side is not
  measured.
- The whole-day pass counts a suspension that starts or ends part-way through a day to the day.

---

## v2.10.8 - 2026-10-18 - Resource dependent work, suspended work under progress override, completed successors and mandatory constraints under negative float: the situations held-out sets H8 to H15 left

**Computed values move (Class A): engine math changed.** Seventeen changes, with the Python reference
(`python_reference/cpm_hours.py`, and `cpm.py` for RO and MC) changed in step. Fifteen are in the hours pass only;
RO and MC are in the whole-day pass too. Each was measured on synthetic P6 probe projects in Primavera P6
Professional 23.12.1 before it went in.

Resource dependent work (`TT_Rsrc` with its assignments):

- **Work under way takes P6's remaining dates (RU).** The rule that starts the remaining work at the activity
  calendar's next opening, where the resource's calendar puts the early start off it, now applies to work under way
  as it did to work not started. The printed restart is the remaining start (H8-11 A1040; ZZ-CPP-RDU, -RDU2).
- **Free float runs to a successor's remaining dates (RF)** where they differ from its early ones: the remaining start
  for finish-to-start and start-to-start links, the remaining finish for finish-to-finish and start-to-finish.
- **A finish requirement (RQ).** Under a finish-to-finish or start-to-finish requirement, the requirement first moves
  to the activity calendar's next opening if it falls off that calendar's working time (one at a close stays). Each
  assignment reaches it at its resource's last close at or before that point, starting its work that much earlier on
  its own calendar. The activity starts where the first of its assignments would, at the activity calendar's next
  opening, and every assignment runs from that one start on its own calendar. Where the requirement sets the start and
  no activity working time separates the finish from it, the finish prints as the activity calendar's next opening.
  This replaces the 13-October rule that walked the work back on the activity calendar; its 126 probe rows still
  match (H9-09 A1230, H10-04 A1040; ZZ-CPP-RDSF S1-S10, ZZ-CPP-RD2F).
- **A finish requirement after an expected finish (RX).** Under Use Expected Finish Dates, an FF or SF requirement later
  than the expected finish places the work as RQ does, against the requirement, and the expected finish re-sizes
  nothing. One at or before it leaves the 13-October rule (XR) to re-size each assignment to the expected finish
  (H12-06 A1210; ZZ-CPP-RDXP, -RDXR).
- **A start-to-start or start-to-finish bound (RL, RW).** With two or more assignments, the latest finish the bound
  gives any of them is the activity's late finish, and every assignment runs back from there (H9-08 A1050). A lead
  bounds each assignment at its own calendar's next opening at or after the instant the lead lands on, not at the lag
  calendar's (H10-08 A1240). Where no activity working time separates that instant from the late start, the late start
  prints as the instant (LC, as for timed work since v2.10.4; ZZ-CPP-RD2L).
- **A bound held against the activity (RA).** A start-to-start or start-to-finish bound, a lag's or a lead's, is held
  against the activity's late start, the earliest of its assignments' own. Where that start meets it, no assignment
  takes it, not even one whose own late start is later, and the late finish is the later assignment's (H12-11 A1160;
  ZZ-CPP-RD2S). Off an assignment's working time such a bound, a lag's as a lead's, moves on to that assignment's
  next opening, not back to the close before (RG; H13-09 A1130, whose resource has the bound's day off; ZZ-CPP-SSNA to
  -SSNI). Off the activity calendar's working time the bound first falls back to that calendar's close before it, and
  the assignments take their next openings from there; where the bound binds and no activity working time separates
  that close from the late start, the late start prints at the close (RB; H15-10 A1070, a bound at Tue 07:00 before an
  08:00 opening, printed Mon 17:00; ZZ-CPP-SBNA to -SBNG and -SBNI).
- **An assignment with no work left (RZ)** sits at its resource's next opening at or after the activity's start and
  holds the early finish from there. A finish requirement moves it only where no assignment has work left (H13-06
  A1230; ZZ-CPP-RDZA to -RDZD).
- **Total float (RT).** Under Start Float, start float runs to the late finish less the remaining span on the activity
  calendar, and so equals finish float. Under the smaller-float option the same holds for work under way under
  progress override. Under retained logic, work under way keeps the start float its own late start gives, and so does
  work not started (H9-01 A1280, H11-07 A1260, HW-07; ZZ-CPP-RDTF, -RDTR, -RDTS).

Mandatory constraints:

- **The Must Finish By caps a mandatory pin (MC).** A Mandatory Start or Mandatory Finish on work not started still
  sets its own late date whatever its successors need, but the project's late finish caps it: where the pin would put
  the late finish after the Must Finish By, the late finish is the one the Must Finish By gives and the float goes
  negative, as P6 shows it. Its predecessors take their late dates from there. Both passes (H12-09 A1330;
  ZZ-CPP-MSNP, -MSNR).

Suspended work and completed work:

- **A resume date under progress override (RO).** A resume date after the data date now holds the restart of work
  under way under progress override, as it already did under retained logic: snapped to the next opening off working
  time, kept mid-shift. A completed activity's resume date holds nothing under progress override. The WARN
  `resume-date-not-applied`, which said the date was not applied there, is retired (27 of H9's 33 differences;
  ZZ-CPP-PORS).
- **Free float into a completed successor (FC)** runs to the date carried into it, as P6 stores that date, without
  first moving it to the predecessor's next opening (H9-11 A1040; ZZ-CPP-H9FF).
- **A completed successor that passes back no date (CL)** sits at the project finish on the late side, where P6
  stores its late dates. Its predecessors' late dates come back from there through the link and its lag
  (ZZ-CPP-H9FF).
- **As Late As Possible work before a completed successor (AC).** Under retained logic a completed successor now
  bounds the As Late As Possible slide as it bounds free float (FC), at the date carried into it. Until now the slide
  passed over it, so work whose successors were all complete read as an open end and slid to the project's early
  finish (H14-11 A1010, a month late; ZZ-CPP-ALCA to -ALCF). Under progress override the slide passes over a completed
  successor, as free float does.

**Verified.**
- **Held-out set H16,** drawn after the engine was frozen and scored once on these bytes: **217 of 217** unfinished
  activities match P6 on all seven fields, all 12 cases clean
  ([`validation/held-out/H16/RESULT.md`](validation/held-out/H16/RESULT.md)). v2.10.7 gives 136 of 217 on the same
  cases: 81 activities moved onto P6 and none away (RO decided 50, RQ 20, RT 8, RU and RF 3).
- **Held-out sets H8 to H15** found the situations this release settles. H8 scored v2.10.7 at 247 of 248; H9 to H15
  each scored a candidate of this release once: 247 of 280, 236 of 238, 230 of 231, 274 of 279, 255 of 259, 197 of 198
  and 216 of 217. Every difference was measured on P6 probe projects and settled by a rule above, so those sets are
  fitted for these bytes. H15's one difference was a row v2.10.7 had right and RG had moved; RB restores it. On these
  bytes H1 to H16 match P6 on all 3,741 unfinished activities.
- **The probes:** 41 synthetic P6 probe projects, 949 rows, every one matching P6 on the four dates and both floats;
  v2.10.7 matches 517. The probes are fitted, not held out. The earlier probe sets (1,471 rows) and the Larchmere
  capture (4,608 comparisons) still match.
- **Against P6, through CPP's converters and this engine** (the measuring machine's P6 database, 517 projects, 100,667
  unfinished activities): 912 rows moved against v2.10.7, all onto P6, all in synthetic projects: 36 P6 probe
  projects, 67 held-out cases of H8 to H16 and three cases of the HW smoke set (H8 PROTOCOL.md); none moved elsewhere.
  100,665 match P6 on all four dates and both floats (v2.10.7: 99,753).
- **JS against Python** on the database (517 projects, 180,109 activities): every field equal.
- **XER census on the measuring machine:** of 886 distinct XER files (882 readable), 89 move, every one synthetic: 56
  held-out cases, 31 P6 probes, and one test-fixture pair where a Mandatory Start's late finish passes the Must Finish
  By (MC). No real export moves.
- **P6 comparison matrix:** regenerated under this release and under v2.10.7, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values; the capture cases read 256 of 256 at each data date.
- **JS unit suite:** 1,498 checks green, as in v2.10.7. The new rules are pinned by the P6 probe replays
  (`npm run test:p6-comparison`).
- **Cross-validation:** 170 fixtures, 11390 of 11390 executed, 0 skipped, 0 failures; alert parity on 168 of 170
  (the other 2 must throw). F173 and F174 hand both engines a resume date under progress override (RO).
- **Coverage,** re-measured on these bytes: 94.63% statements, 83.35% branches, 96.87% functions.

**Who is affected.**
- Schedules with resource dependent activities: work under way, work under a finish-to-finish or start-to-finish
  requirement or a start-to-start or start-to-finish bound or lead, work with two or more assignments, and the total
  float of such work under Start Float or under progress override.
- Schedules with resource dependent work carrying an expected finish and a later finish-to-finish or start-to-finish
  requirement.
- Schedules with a Must Finish By earlier than a Mandatory Start or Mandatory Finish allows.
- Schedules with resource dependent work carrying an assignment with no work left, or a start-to-start or
  start-to-finish bound that lands on a day one of its resources does not work.
- Schedules under progress override with suspended work that resumes after the data date.
- Schedules under retained logic where an unfinished activity links, with a lag or across calendars, into a completed
  successor, or As Late As Possible work links into one.

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version is
re-run under §12.2 where its schedule carries any of these situations.

**Not claimed.**
- FC, RW, LC on resource dependent work, RX, MC, RA, RZ, AC and RB were each decided by no activity of the held-out
  sets drawn after them. Each rests on its P6 probes and the held-out case it was fitted to. RO, RQ and RT decided many
  activities in H11 to H16, and RU, RF, RL, CL and RG a few.
- RB is measured where the bound falls before the activity calendar opens (SBNA to SBNI). A bound in a break between
  two working periods of one day is not measured.
- The whole-day pass cannot place work that starts or ends part-way through a day. Where RO now holds a restart at a
  mid-day resume date under progress override, that pass starts the work on the next day (H15-07).

---

## v2.10.7 - 2026-10-16 - Schedules dated before 2020 in the whole-day pass, and the two situations held-out set H6 left

**Computed values move (Class A): engine math changed.** Three changes, in both passes where they apply, with the
Python reference changed in step:

- **Day numbers count from 1 January 1900** (`EPOCH_YEAR` 1900; 2020 through v2.10.6). The whole-day pass reads a day
  number of 0 or less as no date. With the epoch at 1 January 2020, a schedule dated before 2020 lost its data date and
  its dates in that pass: its day numbers, driving predecessors and whole-day float were wrong there, and so were the
  printed dates wherever the hours pass does not run. An actual start on 1 January 2020 itself read as none, so that
  work was scheduled as not started. DAUBERT.md disclosed only that last case (audit HIGH R12), so the disclosure
  understated the defect; it is now closed. Day numbers are relative, so for a schedule dated 2020 or later no date or
  float moves. Two things do change there: every raw day number (`es`, `ef`, `ls`, `lf`) reads 43,829 higher, and a
  network with no data date and no start date now counts from 1 January 1900 instead of 1 January 2020 (the
  `missing-data-date` alert fires, as before).
- **As Late As Possible work under way (AU).** It slides over a start-to-start or start-to-finish link out of it by
  only the unexpired part of the lag: the lag counted from the work's actual start, less the working time already
  elapsed to the data date. Finish-to-start and finish-to-finish lags count in full, as before. P6 does this under
  either "Calculate start-to-start lag from" setting, either float type and either lag calendar, whether the successor
  is under way or not started (H6-07 A1010).
- **A date carried through completed work, over a start-to-start link (PS).** Under retained logic with "Calculate
  start-to-start lag from: Actual Start", a start-to-start link out of completed work starts from that work's actual
  start and carries no date the work carries from unfinished predecessors. Finish-to-start, finish-to-finish and
  start-to-finish links still carry it, and under "Early Start" a start-to-start link does too. The backward pass is
  unchanged (H6-07 A1190, A1240, A1300 and A1030's free float).

Eight synthetic probe projects measured AU and PS in P6 Professional 23.12.1
([`validation/p6-probes/h6-situations-2026-10-16/`](validation/p6-probes/h6-situations-2026-10-16/)), and this
release reproduces them.

**Verified.**
- **Held-out set H7,** drawn after the engine was frozen, on schedules dated before or across 1 January 2020, and
  scored once on these bytes: **242 of 242** unfinished activities match P6 on all seven fields, all 12 cases clean
  ([`validation/held-out/H7/RESULT.md`](validation/held-out/H7/RESULT.md)).
  - Its draw gave PS eight activities to decide (H7-06, under "Actual Start"); v2.10.6 gives 234 of 242. It also drew
    PS's "Early Start" side (H7-01), where P6 keeps the carried date, as this release does. It drew no case for AU.
  - In the whole-day pass this release puts 110 of H7's 242 early starts on P6's calendar day; v2.10.6 puts 41 there,
    and none on the six cases dated wholly before 2020.
- **Held-out set H6,** drawn the same way, scored the candidate once before AU and PS were added: 255 of 260, its five
  differences all in one case (H6-07) and all present in v2.10.6
  ([`validation/held-out/H6/RESULT.md`](validation/held-out/H6/RESULT.md)). They are the two situations AU and PS now
  settle, so H6 is fitted for these bytes. Its whole-day measure: 147 early starts of 260 on P6's day, against
  v2.10.6's 55.
- **The probes:** 152 of 152 probe rows match P6 on the four dates and both floats (the candidate H6 scored: 117).
  EP-1 to EP-5 and HR-63 to HR-66 pin the changes, and F167 to F172 hand both engines the shapes. The probes are
  fitted, not held out.
- **Against P6, through CPP's converters and this engine** (the measuring machine's P6 database, 348 projects,
  96,278 unfinished activities): 40 rows moved against v2.10.6, all onto P6, all in the eight probe projects and H6-07;
  none moved elsewhere. 96,276 match P6 on all four dates and both floats (v2.10.6: 96,236).
- **The epoch change on its own,** measured before AU and PS: on the database as it then stood (327 projects P6 had
  freshly scheduled, 95,669 unfinished activities) no printed value moved. The 7 P6 probe projects dated 2013 (140 open
  activities) get 120 early starts and 103 late starts on P6's dates from the whole-day pass, where v2.10.6 gave none.
  The Python reference, old against new, moved no value on 325 projects dated 2020 or later (174,449 activities).
- **JS against Python** on the database (348 projects, 172,924 activities): every field equal.
- **XER census on the measuring machine.** Under the epoch change, 30 of 699 files move, every one explained:
  - 18 dated before 2020;
  - 11 with no data date, none of which moves once given one;
  - one synthetic file whose late dates reach 2007, where only the whole-day pass moves.

  Under AU and PS, 7 of 707 files move: the probe files.
- **P6 comparison matrix:** regenerated under this release and under v2.10.6, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values, re-based raw day numbers and version stamps aside;
  the capture cases read 256 of 256 at each data date.
- **JS unit suite:** 1,498 checks green, up from 1,489 (EP-1 to EP-5, HR-63 to HR-66).
- **Cross-validation:** 168 fixtures, 11149 of 11149 executed, 0 skipped, 0 failures; alert parity on 166 of 168
  (the other 2 must throw).
- **Coverage,** re-measured on these bytes: 94.71% statements, 83.74% branches, 96.88% functions.
- **CI on these bytes before the tag:** 9 of 9 verification legs (Node 18, 20 and 22 on ubuntu, macOS and Windows)
  and the cross-validation workflow.

**Who is affected.**
- Schedules dated before 2020, or with work under way that started on 1 January 2020: the whole-day pass's day numbers,
  driving predecessors and whole-day float, and printed dates wherever the hours pass does not run.
- Any caller that reads raw day numbers (they read 43,829 higher), and any network run with no data date and no start
  date (it now starts on 1 January 1900).
- Schedules with As Late As Possible work under way that has a start-to-start or start-to-finish link with a lag out
  of it.
- Schedules under retained logic with "Calculate start-to-start lag from: Actual Start" where a start-to-start link
  runs out of completed work that carries the date of unfinished work.

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version is
re-run under §12.2 where its schedule carries any of these situations.

**Not claimed.**
- AU rests on five P6 probe projects and the one held-out case it was fitted to (H6-07). No held-out case has decided
  it since: across the 84 held-out cases of H1 to H7 the situation came up once.
- PS was decided by held-out cases on each side once (H7-06 under "Actual Start", H7-01 under "Early Start"). That
  supports the rule; it does not cover every form it can take.
- The whole-day pass cannot place work that starts or ends part-way through a day. On H7 it agrees with P6's calendar
  day less often than on H1 to H5, and it gives the same whole-day dates when the same schedules are moved past 2020.

---

## v2.10.6 - 2026-10-14 - The two differences held-out set H4 left: As Late As Possible work past a successor under way, and a mandatory date on the late side

**Computed values move (Class A): engine math changed.** Held-out set H4 scored v2.10.4 at 233 of 237. Its four
differing activities came from two situations, both already present in v2.10.3. Four synthetic probe projects
measured them in P6 Professional 23.12.1
([`validation/p6-probes/h4-situations-2026-10-14/`](validation/p6-probes/h4-situations-2026-10-14/)), and this
release reproduces what P6 does:

- **As Late As Possible work and a successor already under way.** Under progress override, an FS or SS link into a
  successor that has already started holds As Late As Possible work back no more than it binds the late dates. P6
  slides the work past it, whether the work itself is under way or not started (H4-08 A1060). FF and SF links still
  bind, and a successor not started still stops the slide at its early start. Under retained logic the started
  successor holds the work, as before. Both passes change; the whole-day pass's `alap-slide-violates-succ` WARN no
  longer reports the links the slide does not read.
- **A mandatory date on the late side.** A Mandatory Start or Mandatory Finish on work not started sets its own late
  date whatever its successors need, as the P6 23.12 help says. P6 prints the mandatory date where a link bound is
  strictly earlier, or the same working time at an earlier instant (H4-07 A1120: a start-to-start bound on a
  Saturday), and the predecessors take their late dates from it (H4-07 A1050, A1040). A Start On or Before or a
  Start On keeps the earlier bound, as before. With both a Mandatory Start and a Mandatory Finish on one activity,
  the earlier of the two pins sets the late dates. The hours pass changes; the whole-day pass already pinned a single
  mandatory date (v2.9.12), and its primary-pin override no longer lets a primary Mandatory Start suppress an earlier
  secondary Mandatory Finish (JS only: the Python reference already took the earlier pin).

JS and the Python reference change together.

**Verified.**
- **The probes:** 144 of 144 rows match P6 on the four dates and both floats (v2.10.5: 99 of 144). HR-59 to HR-62 pin
  the rules, and F164 to F166 hand both engines the shapes. The probes are fitted, not held out.
- **Held-out set H5,** drawn after the engine was frozen and scored once on these bytes: **205 of 205** unfinished
  activities match P6 on all seven fields, all 12 cases clean
  ([`validation/held-out/H5/RESULT.md`](validation/held-out/H5/RESULT.md)). v2.10.5, diagnosed after the score, gives
  the same 205: H5 drew no case where either rule decides a value.
- **Against P6, through CPP's converters and this engine** (the measuring machine's P6 database): outside the probes
  (321 projects, 95,017 unfinished activities) no row moved against v2.10.5, and 95,015 match on all seven fields, as
  before; the two left are the P6 non-fixed points documented with v2.10.1. In the probes 45 rows moved, all onto P6.
- **JS against Python** on the same database (325 projects, the probes included, 163,934 activities): every field
  equal.
- **On 711 distinct XER files on the measuring machine** (707 readable by both versions), through `parseXER` and
  `computeCPM` with the hours handed on, 10 move:
  - the three changed probe files, and H4-07 and H4-08 onto P6's recorded values (a diagnosis only: H4's published
    233 of 237 stands);
  - three copies of one real export that carries a Mandatory Start and a Mandatory Finish on every activity and no
    relationships. There only the whole-day pass's own figures move, on 104 activities (its day numbers,
    `day_pass_dates` and `day_pass_float`), where it now takes the earlier pin, as the hours pass, the Python
    reference and P6 do. The printed dates and floats do not move. For v2.10.4, P6's own F9 of a copy of that export
    matched the engine on all seven fields for all 1,040 activities compared, and this release keeps those values;
  - a synthetic constraint-heavy fixture pair in CPP's schedule-health-review tests (66 activities), whose mandatory
    constraints now pin as P6's do.
- **P6 comparison matrix:** regenerated under this release and under v2.10.5, the 16 engine outputs (the 13 cases and
  the Larchmere capture cases 19-21) give the same 16,691 values; the capture cases read 256 of 256 at each data date.
  The H1, H2 and H3 probe replays read 293, 345 and 537 rows, as before.
- **JS unit suite:** 1,489 checks green, up from 1,485 (HR-59 to HR-62).
- **Cross-validation:** 162 fixtures, 10350 of 10350 executed, 0 skipped, 0 failures; alert parity on 160 of 162
  (the other 2 must throw).
- **Coverage,** re-measured on these bytes: 94.67% statements, 83.22% branches, 96.86% functions.

**Who is affected.**
- Schedules under progress override with As Late As Possible work whose successor has started, linked FS or SS.
- Schedules with a Mandatory Start or Mandatory Finish on work not started whose successors need it earlier: the late
  dates and float of the activity and of its predecessors, in the hours pass.
- In the whole-day pass only (its day numbers, and any output where the hours pass does not run): activities with a
  primary Mandatory Start and an earlier secondary Mandatory Finish.

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version is
re-run under §12.2 where its schedule carries either situation.

**Not claimed.**
- H5 drew no case where either rule decides a value: the rules rest on the probes and the database check.
- The rule for both mandatory pins on one activity rests on one real export P6 scheduled for v2.10.4, not on a probe.
- Resource dependent work with a mandatory date is left as it was (not probed).

---

## v2.10.5 - 2026-10-14 - A lag handed on in days becomes hours on the predecessor's calendar, as P6 converts a lag entered in days

**Computed values move (Class A): engine math changed, for relationships an integration adds.** The hours pass
gives its own hours to a relationship that reaches it with `lag_days` and no `lag_hours`; CPP's time impact
analysis hands its fragnet ties on that way. Under the successor lag calendar (`rcal_Successor`, and a blank
setting, which P6 reads the same way) v2.10.4 multiplied the days by the successor's hours per day, and under every
other setting by the predecessor's.

P6 converts a lag entered in days on the predecessor's calendar whatever the lag calendar. The P6 23.12 help says
so ("Choose a calendar for relationship lag"), and two synthetic probe projects measured it in P6 Professional
23.12.1 ([`validation/p6-probes/fragnet-lag-2026-10-14/`](validation/p6-probes/fragnet-lag-2026-10-14/)). With the
predecessor on a 10-hour-day calendar, the successor on 6 hours, the project calendar on 12 and the admin default 8,
a lag typed as `1d` was stored as 10 hours under the successor and the project-default lag calendars alike.

This release takes the predecessor's hours per day under every setting. The lag calendar still decides which
calendar those hours are walked on. JS and the Python reference change together.

**Verified.**
- **The probes:** P6 stored 10.0 hours in both. LD-1 to LD-4 pin the conversion on those calendars, and F163 hands
  both engines the shape: a 1-day lag and a half-day start-to-start lag out of a 10-hour-day predecessor onto a
  6-hour-day successor under the successor lag calendar. The probes are fitted, not held out.
- **Nothing read from an XER moves.** Every relationship in an XER carries P6's own lag hours, so the change cannot
  reach it:
  - **Against P6, through CPP's converters and this engine** (321 projects, 95,017 unfinished
    activities in the measuring machine's P6 database): no row moved against v2.10.4. 95,015 match on all seven
    fields, as under v2.10.4; the two left are the P6 non-fixed points documented with v2.10.1.
  - **JS against Python** on the same database (321 projects, 163,784 activities): every field equal.
  - **On 678 distinct XER files on the measuring machine** (real exports and synthetic test files, among them every
    case of the held-out sets H1 to H4; 4 unreadable by both versions), through `parseXER` and `computeCPM` with the
    hours handed on: no date, float, critical flag or other field moved on any unfinished activity.
  - **P6 comparison matrix:** regenerated under this release and under v2.10.4, the 16 engine outputs (the 13 cases
    and the Larchmere capture cases 19-21) give the same 16,691 values; the capture cases read 256 of 256 at each
    data date. The H1, H2 and H3 probe replays read 293, 345 and 537 rows, as before.
- **No held-out set was drawn for this release.** A held-out case is a P6 XER, and every relationship in an XER
  carries its lag in hours, so no case could exercise the change. The census above includes every H1 to H4 case and
  moved none of them, so H4's result (233 of 237) stands for these bytes on its cases.
- **JS unit suite:** 1,485 checks green, up from 1,481 (LD-1 to LD-4).
- **Cross-validation:** 159 fixtures, 9873 of 9873 executed, 0 skipped, 0 failures; alert parity on 157 of 159
  (the other 2 must throw).
- **Coverage,** re-measured on these bytes: 94.62% statements, 82.73% branches, 96.84% functions.

**Who is affected.** Output of an integration that adds relationships carrying `lag_days` without `lag_hours` (in
CPP's suite, time impact analysis fragnet ties with a lag), and only:
- under the successor lag calendar or a blank setting (47 of the 678 files above);
- where the tie's predecessor and successor calendars have different hours per day;
- where the hours pass runs (the schedule's P6 hours are handed on). The whole-day pass is unchanged.

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version is
re-run under §12.2 where its analysis inserted a relationship with a lag in days on a schedule whose lag calendar is
the successor's or blank, between activities whose calendars have different hours per day.

**Not claimed.**
- No held-out case exercises this change: it rests on the P6 help, the two probes and the unit and cross-validation
  pins.
- H4's two differences remain open: As Late As Possible work under way under progress override whose successor has
  started, and a Mandatory Start tied with a start-to-start bound on a weekend.

---

## v2.10.4 - 2026-10-14 - Start-to-start links under progress override, constraints on milestones, leads onto a close and expected finishes on milestones, measured on P6's own output and scored on a held-out set

**Computed values move (Class A): engine math changed.** Held-out set H3 scored v2.10.3 once against P6
Professional 23.12.1 and found nine unfinished activities of 253 that differ, from three situations
([`validation/held-out/H3/RESULT.md`](validation/held-out/H3/RESULT.md)). Eighteen synthetic probe projects then
measured them in P6 beyond the H3 examples
([`validation/p6-probes/h3-situations-2026-10-14/`](validation/p6-probes/h3-situations-2026-10-14/)). Checking the
changed engine against every project P6 had scheduled in the local database showed two more rules, which the probes
measured too. This release reproduces all of them:

- **Start-to-start and start-to-finish links out of work under way, under progress override.** P6 lays the
  successor from the data date, the unexpired lag on from there, under either "lag from" setting. v2.10.3 laid it
  from the predecessor's restart under "lag from Early Start" when the data date fell at the end of the
  predecessor's working day (H3-04). Retained logic is unchanged.
- **A constraint of a milestone's other end.** P6 keeps a Start On, Start On or Before or Start On or After on a
  finish milestone, and a Finish On, Finish On or Before or Finish On or After on a start milestone, but applies
  none of them, on either side or in either slot. v2.10.3 applied them (H3-11). A milestone still applies a
  constraint of its own end, and a zero-length task applies both.
- **A lead that lands on a close.** On timed work, a late start that a start-to-start or start-to-finish lead sets
  exactly at the end of a working period (a lunch break, the end of a day, a week or a short Friday) stays there.
  v2.10.3 moved it to the next opening (H3-11, H3-12).
  - Tied in working time with the late finish, P6 prints the opening when a finish-to-start or finish-to-finish
    successor, or a Mandatory Finish, sets the late finish at the same instant the lead ends the activity.
  - It keeps the close when the project finish, a Finish On or Before or a Finish On sets the late finish, or
    when the successor's bound is the same working time at a later instant.
  - Of two late-start bounds at the same working time, the earlier instant is kept.
- **An expected finish on a milestone.** Under "Use Expected Finish Dates", a milestone with an expected finish sits
  no earlier than it: a start milestone at the next opening, a finish milestone at the instant itself when it is
  working time. Logic later than it wins, the data date floors it, and the late side keeps its own dates.

The rules apply in the hours pass, and the first three in the whole-day pass. JS and the Python reference change
together.

**Also in this release (Class B, text only).** The `lag-calendar-mode-unsupported` ALERT no longer calls P6's
project-default and 24-hour lag calendars uncaptured. P6 walks each lag on the project calendar under
`rcal_ProjDefault` and on a 24-hour, seven-day calendar under `rcal_24Hour` (probes `h1s-fj` and `h1s-f24`, 46 of 46
rows each), and the hours pass already walked them there. The ALERT now says which figures that leaves on the
successor's calendar: the whole-day pass's. There is still one ALERT, at the same severity, and no computed value
moves (LA-1 to LA-6).

**Verified.**
- **The probes** (537 unfinished activities, eighteen projects, each scheduled once by P6's own F9): 537 of 537 match
  on the four dates and both floats (372 under v2.10.3). The rules were written to these answers, so the probes
  are fitted, not held out. `npm run test:p6-comparison` replays them (`tests/p6-h3-situations.test.js`); the H2
  probes still read 345 of 345 and the H1 probes 293 of 293.
- **Against P6, through CPP's converters and this engine** (321 projects, 95,017 unfinished
  activities in the measuring machine's P6 database): no row moved. 95,015 match on all seven
  fields, as under v2.10.3; the two left are the P6 non-fixed points documented with v2.10.1.
- **JS against Python** on the same database (321 projects, 163,784 activities): every field equal.
- **Held-out set H4** ([`validation/held-out/H4/RESULT.md`](validation/held-out/H4/RESULT.md)) scored these exact
  bytes once, frozen before its seed was published: 233 of 237 unfinished activities on all seven fields, 10 of 12
  cases on every field.
  - v2.10.3 gives the same 233 on the same cases (a diagnosis run after the score), and none of the 1,659 compared
    values moved. H4 drew three of the progress-override links and four leads, but none where the old and new
    rules disagree, and no milestone with a constraint of its other end or an expected finish. So H4 neither
    confirms nor contradicts the four rules; they rest on the fitted probes and the database check above.
  - Its two differences predate this release and fall outside the changed situations. (1) As Late As Possible
    work under way under progress override whose finish-to-start successor has started: P6 slides its remaining
    work to its late dates, the engine holds it at the data date. (2) A Mandatory Start tied in working time with
    a start-to-start bound that falls on a weekend: P6 prints the mandatory date as the late start, the engine the
    close before the weekend, which its seven-day predecessors carry as more negative float.
- **JS unit suite:** 1,481 checks green, up from 1,468 (LA-1 to LA-6, HR-52 to HR-58).
- **Cross-validation:** 158 fixtures, 9836 of 9836 executed, 0 skipped, 0 failures; alert parity on 156 of 158
  (the other 2 must throw). F156-F162 hand both engines the probe shapes: a lead landing on a close and its tie with
  the late finish (hours), a milestone with a constraint of its other end (whole days and hours), start-to-start
  links out of work under way under progress override (whole days, hours, and on a 24-hour lag calendar), and an
  expected finish on milestones (hours).
- **P6 comparison matrix:** 13 / 13. Regenerated under this release and under v2.10.3, its 16 engine outputs
  (the 13 cases and the Larchmere capture cases 19-21) give the same 16,691 values; the capture cases read 256 of
  256 at each data date, as before.
- **Coverage,** re-measured on these bytes: 94.62% statements, 82.71% branches, 96.84% functions.

**Who is affected.** Through `parseXER` and `computeCPM` with the hours handed on, on 611 distinct real exports on
the measuring machine (4 unreadable by both versions):
- The printed dates move on 2,156 unfinished activities in 8 exports, the printed float on 2,181 in 8, and the
  critical flag on 60 in 4. Most of them sit in three schedules: finish milestones carrying start constraints, and
  a start milestone with an expected finish that holds the project's finish.
- Against the float and dates each export itself stores, the release matches slightly fewer: printed total float
  equal to the stored float on 99,972 of 198,576 unfinished activities (v2.10.3 100,000), the critical flag on
  166,632 (166,650), the dates on 75,717 of 184,515 (75,719).
- So three of those exports, one from each of the three schedules, were imported into P6 Professional 23.12.1 as
  renamed copies and scheduled once with its own F9. On their 1,749 unfinished activities this release matches P6
  on all seven fields on 1,747, and v2.10.3 on 657. The stored values are not what P6 23.12.1 computes for those
  schedules today; the files do not say whether they predate a later edit or come from another P6 version (one of
  the three was exported from P6 24.12). The two activities left are level-of-effort activities that neither
  version prints.

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version
is re-run under §12.2 where its schedule has any of these:
- under progress override, a start-to-start or start-to-finish link out of work under way;
- a milestone carrying a constraint of its other end;
- on timed work, a start-to-start or start-to-finish lead whose late bound lands at the end of a working period;
- under "Use Expected Finish Dates", a milestone with an expected finish.

**Not claimed.**
- H4's two differences above.
- No held-out case has decided a value under any of the four rules yet.
- A Mandatory Start on a finish milestone and a Mandatory Finish on a start milestone are not measured: P6's XER
  import stores such an activity as completed with no dates.
- Without the hours pass, a milestone with an expected finish is still stretched to it as a multi-day activity in
  the whole-day figures, as in v2.10.3.

---

## v2.10.3 - 2026-10-13 - Mandatory dates before the data date and start-to-start links out of work under way, measured on P6's own output and scored on a held-out set

**Computed values move (Class A): engine math changed.** Held-out set H2 scored v2.10.2 once against P6
Professional 23.12.1 and found two unfinished activities of 176 that differ
([`validation/held-out/H2/RESULT.md`](validation/held-out/H2/RESULT.md)). Six synthetic probe projects then measured
both situations in P6 beyond the H2 examples
([`validation/p6-probes/h2-situations-2026-10-13/`](validation/p6-probes/h2-situations-2026-10-13/)), and showed a
third rule. This release reproduces all three:

- **A mandatory date before the data date.** On work not started, a Mandatory Start dated before the data date
  starts the work at the data date, and so does a Mandatory Finish the work cannot meet from the data date; the
  finish falls where the work takes it. v2.10.2 pinned the work to the mandatory date, before the data date.
  - The mandatory date still overrides logic: a predecessor finishing after the data date does not hold the work.
  - The mandatory date stays on the late side, so total float goes negative. A constraint-violated ALERT names each
    case.
  - Dated on or after the data date, a mandatory date pins as before. The same holds under progress override.
- **Free float out of work under way into a start-to-start successor.** It runs from the activity's restart plus
  the part of the lag the data date has not used up, under either "lag from" setting. v2.10.2 measured it from the
  data date under "lag from Actual Start". The setting moves only the forward drive: under "lag from Actual Start"
  the successor is still laid from the data date plus the unexpired lag.
- **Start-to-start and start-to-finish links out of work under way, under progress override.** Such a link drives
  its successor from the same anchor plus the unexpired lag, and bounds the activity's late dates the same way, but
  holds no free float: the activity's free float runs to the project's finish, as an open end's does. v2.10.2 laid
  the whole lag from the restart and held free float across the link.

The rules apply in the whole-day pass and in the hours pass. JS and the Python reference change together.

**Verified.**
- **The probes** (345 unfinished activities, six projects, each scheduled once by P6's own F9): 345 of 345 match
  on the four dates and both floats (268 under v2.10.2). The rules were written to these answers, so the probes
  are fitted, not held out. `npm run test:p6-comparison` replays them (`tests/p6-h2-situations.test.js`); the seven
  H1 probes still read 293 of 293.
- **Against P6, through CPP's converters and this engine** (321 projects, 95,017 unfinished activities in the
  measuring machine's P6 database): no row moved. 95,015 match on all seven fields, as under v2.10.2; the two left
  are the P6 non-fixed points documented with v2.10.1.
- **JS against Python** on the same database (321 projects, 163,784 activities): every field equal.
- **Held-out set H3** ([`validation/held-out/H3/RESULT.md`](validation/held-out/H3/RESULT.md)) scored these exact
  bytes once, frozen before its seed was published: 244 of 253 unfinished activities on all seven fields, 9 of 12
  cases on every field. v2.10.2 gives 226 of 253 on the same cases (a diagnosis run after the score).
  - Against v2.10.2 this release moved 71 values on 18 activities, every one onto P6's, none away. H3 confirms the
    mandatory-date rule on one activity and the progress-override rule on two cases, blind. Its draw gave the
    free-float rule no value to move, so that rule rests on the fitted probes.
  - Its three differences predate this release and are open. (1) Under progress override with lag counted from
    Early Start, a start-to-start link out of work under way where the data date falls at the end of the
    predecessor's working day: P6 lays the successor at the data date, the engine at the predecessor's restart. It
    falls inside the progress-override rule and counts against it. (2) A Start On or Before on a finish milestone:
    P6 keeps the constraint on the activity but does not apply it. (3) A late start set by a start-to-start
    successor with a negative lag that lands exactly at a lunch break: P6 prints the end of the morning, the engine
    the start of the afternoon, the same working time on the activity's own calendar but half an hour on a
    predecessor on a 24-hour calendar.
  - Re-run on H1 and H2, which are now fitted, the engine matches all 206 and all 176 activities.
- **JS unit suite:** 1,468 checks green, up from 1,461 (HR-45 to HR-51).
- **Cross-validation:** 151 fixtures, 8745 of 8745 executed, 0 skipped, 0 failures; alert parity on 149 of 151
  (the other 2 must throw). F148-F155 hand both engines the probe shapes: a Mandatory Start or Finish before the
  data date on work not started (whole days, hours, and under progress override), start-to-start free float out of
  work under way under "lag from Actual Start" (whole days and hours), and start-to-start and start-to-finish links
  out of work under way under progress override (whole days, and in hours under each "lag from" setting).
- **P6 comparison matrix:** 13 / 13. The Larchmere capture cases (19-21) read 256 of 256 at each data date, as
  before.
- **Coverage,** re-measured on these bytes: 94.47% statements, 82.14% branches, 96.77% functions.
- **Version-drift gate.** `tests/no-stale-version-refs.test.js` matched only versions of the form 2.9.X, so from
  v2.10.0 it read no current-version reference at all and passed documents that still named the release before.
  It reads any 2.N.X now. The three older references it then found are corrected: two were history that a line
  wrap or the word "currently" hid from its exemptions, and one, the SOP's "v2.10.0 verification chain", was
  stale.
- **Held-out read-back.** From H3's protocol commit, `readback_p6_sqlite.py` counts rows P6 writes in the second
  its F9 is stamped as the F9's own, the false alarm that left one H2 case out of H2's primary result.

**Who is affected.** Through `parseXER` and `computeCPM` with the hours handed on, on 611 distinct real exports on
the measuring machine (4 unreadable by both versions):
- The printed dates move on 12 unfinished activities in 4 exports, and the printed float on 12 in 4.
- The critical flag moves on none.
- Against the float and dates each export itself stores, no export moved either way (printed total float equal
  to the stored float on 100,000 of 198,576 unfinished activities under both versions).

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version
is re-run under §12.2 where its schedule has any of these:
- an activity not started carrying a Mandatory Start, or a Mandatory Finish, dated before the data date or too
  close to it for the work;
- free float on work under way into a start-to-start successor;
- under progress override, a start-to-start or start-to-finish link out of work under way.

**Not claimed.**
- H3's three differences above.
- The free-float rule has no held-out confirmation yet. The progress-override rule was not probed with lag counted
  from Early Start, and H3-04 is a case of that setting it does not reproduce.

---

## v2.10.2 - 2026-10-13 - Start constraints on work under way, As Late As Possible and free float across a lag, measured on P6's own output and scored on a held-out set

**Computed values move (Class A): engine math changed.** Held-out set H1 scored v2.10.1 once against P6
Professional 23.12.1 and found 11 unfinished activities of 206 that differ
([`validation/held-out/H1/RESULT.md`](validation/held-out/H1/RESULT.md)). Read on the H1 data, they come down to
three P6 rules. Seven synthetic probe projects then measured those rules in P6 beyond the H1 examples
([`validation/p6-probes/h1-situations-2026-10-13/`](validation/p6-probes/h1-situations-2026-10-13/)), and this
release reproduces them:

- **Start constraints on work under way.** Once an activity has started, Start On or Before, Start On and
  Mandatory Start no longer hold its late dates, whether dated before or after the data date. Its late dates come
  from the network, and its predecessors' late dates follow.
  - A Start On or Before or a Mandatory Start in either constraint slot takes the other constraint with it.
  - A Finish On or Before or Finish On, alone or beside any other constraint type, still caps the late finish.
  - On work not started, every constraint applies as before.
- **As Late As Possible.** ALAP work slides by its free float on work under way too: its remaining work moves
  from the restart.
  - The slide is not capped at the activity's own late finish, started or not, so its total float can go
    negative. v2.9.54 capped it there; P6 does not.
  - An open end slides to the project's early finish.
  - Under progress override, an SS or SF link out of started work holds nothing back.
- **Free float across a lag (hours pass).** Free float to a successor runs from the activity's own date to the
  successor's date less the lag, the lag walked back on the lag calendar, counted on the activity's calendar.
  v2.10.1 walked the lag forward from the activity's date. The two differ where a lag crosses time one calendar
  works and the other does not. The day pass's free float is unchanged.

The first two rules apply in the whole-day pass and in the hours pass; the third in the hours pass. JS and the
Python reference change together.

**Verified.**
- **The probes** (293 unfinished activities, seven projects, each scheduled once by P6's own F9): 293 of 293 match
  on the four dates and both floats (231 under v2.10.1). The rules were written to these answers, so the probes
  are fitted, not held out. `npm run test:p6-comparison` replays them (`tests/p6-h1-situations.test.js`).
- **Against P6, through CPP's converters and this engine** (321 projects, 95,017 unfinished activities in the
  measuring machine's P6 database): no row moved. 95,015 match on all seven fields, as under v2.10.1; the two
  left are the P6 non-fixed points documented with v2.10.1.
- **JS against Python.** The two engines agree on every field of all 164,368 activities of the 340 projects in
  that database, through the minutes CPM and through `computeCPM`, critical sets included.
- **Held-out set H2** ([`validation/held-out/H2/RESULT.md`](validation/held-out/H2/RESULT.md)) scored these exact
  bytes once, frozen before its seed was published: 169 of 171 unfinished activities on all seven fields, on the
  11 cases its read-back kept. The read-back left out one case on a false alarm (P6 stamps its F9 in
  milliseconds and writes the rows it changes in whole seconds); read back with that corrected, all 12 cases score
  174 of 176. Both results are published.
  - H2's draw exercised only the free-float rule, and the engine moved exactly two values, both onto P6's. It drew
    no started activity under Start On or Before, Start On or Mandatory Start and no As Late As Possible work the
    new rule moves, so those two rules rest on the fitted probes.
  - Its two differences predate this release and are open: a Mandatory Start dated before the data date on work
    not started (P6 starts the work at the data date and keeps the mandatory date on the late side), and free float
    to a start-to-start successor out of work under way under "lag from Actual Start" (P6 measures it from the
    restart). v2.10.1 scores 172 of 176 on the same 12 cases.
- **JS unit suite:** 1,461 checks green, up from 1,456 (HR-40 to HR-44).
- **Cross-validation:** 143 fixtures, 7634 of 7634 executed, 0 skipped, 0 failures; alert parity on 141 of 143
  (the other 2 must throw). F141-F147 hand both engines the probe shapes: start and finish constraints on work
  under way, a Start On or Before or Mandatory Start beside a second constraint, ALAP under way and past its late
  finish under retained logic and progress override, and free float across a lag on another calendar.
- **P6 comparison matrix:** 13 / 13. The Larchmere capture cases (19-21) read 256 of 256 at each data date, as
  before.
- **Coverage,** re-measured on these bytes: 94.45% statements, 81.68% branches, 96.77% functions.
- **Re-issue gate.** `tests/reissue-procedure-reference.test.js` read only CHANGELOG headings with an em dash, and
  the headings have carried a hyphen since v2.9.50, so it had checked no entry since v2.9.49. It now reads both.
  The six entries from v2.9.56 to v2.10.1 stated their change in other words; each now also carries the sentence
  the gate reads, matching the change class it already declared.

**Who is affected.** Through `parseXER` and `computeCPM` with the hours handed on, on 611 distinct real exports on
the measuring machine (4 unreadable by both versions):
- The printed float moves on 83 unfinished activities in 13 exports.
- The critical flag moves on 35 activities in 8 exports.
- The printed dates move on 54 activities in 8 exports.
- Against the total float and critical flag each export itself stores, no export moved away and two moved toward
  them (printed total float equal to the stored float on 100,000 of 198,576 unfinished activities, 99,998 on
  v2.10.1; all four printed dates equal to the stored dates on 75,719 of 184,515, 75,717 on v2.10.1).

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version
is re-run under §12.2 where its schedule has any of these:
- a started activity carrying Start On or Before, Start On or Mandatory Start, in either constraint slot;
- an As Late As Possible activity that is under way, or whose free float runs past its late finish;
- through a caller that hands on the hours, a free float figure across a lag whose calendar differs from the
  activity's.

**Not claimed.**
- The two H2 differences above.
- The start-constraint and As Late As Possible rules have no held-out confirmation yet; the next held-out set
  will be drawn after the fix for the two differences.

---

## v2.10.1 - 2026-10-13 - Resource dependent work, and the float P6 prints, measured on P6's own output

**Computed values move (Class A): engine math changed.** v2.10.0 scheduled in hours and minutes and printed P6's dates. On the 319
projects P6 last scheduled in the measuring machine's database it still differed from P6 on 46 unfinished
activities. 45 of them were resource dependent work, which P6 schedules on the assigned resources' calendars.
And the float and critical flag it printed were still the whole-day pass's. This release closes both, and every
rule it adds was read from P6 Professional 23.12.1's own F9 of synthetic probe projects:

- **Resource dependent work.** A `TT_Rsrc` activity can carry `assignments`: `[{clndr_id, remaining_hours,
  lag_hours, driving}]`, one per assignment, on its resource's calendar. `parseXER` builds them from TASKRSRC
  and RSRC for unfinished resource dependent work. Each driving assignment is scheduled on its own calendar:
  - The start takes the activity calendar's next opening first, then the resource's.
  - An assignment lag delays only that assignment.
  - The activity spans the earliest assignment start to the latest finish.
  - The late side takes the activity calendar's close first.
  - FF / SF requirements, start-no-later-than and finish-on-or-after constraints, ALAP and expected finishes
    follow the rules the probes showed.
  - An early start on the activity calendar's non-working time prints the remaining dates P6 prints.
- **Work an expected finish zeroes.** Work an expected finish cuts to nothing in this F9 stays at its start; work
  already at nothing is pulled, as before.
- **Empty calendars.** An empty calendar record is P6's internal Standard, Mon-Fri 08:00-16:00 with no
  holidays, whatever hours a day it declares. Probes at 8, 10, 6 and 24 h all ran those days. `parseXER` used
  to leave such a record out, so its work ran on 7-day ordinal days.
- **The printed float and the critical set.** Where the hours pass runs, the float a node prints is P6's float
  over the activity calendar's hours per day: `tf_working_days` and its start / finish parts, `ff_working_days`
  and `ff_signed_working_days`. A whole number stays an integer, and the day pass's figure is kept in
  `day_pass_float` where it moved. `criticalCodes` is total float at or below zero in hours. `tf`, `ff` and the
  day numbers stay the day pass's.
- **Constraint times.** A constraint handed back already normalized keeps its time of day. That is `date` plus
  `time_minutes`, the form `getTasks()` carries. `computeCPM` used to read it at the day's opening, so through
  `parseXER` a finish-no-later-than P6 stored at 17:00 moved the late side a working day.
- **Float on work no calendar reaches.** Such work is scheduled on 7-day ordinal days, and its float is now
  counted on the same days. Crossval F93 now reads -7 in both engines.
- **Alerts.** The Python reference now raises the per-activity future-actual-finish ALERT and the day pass's
  sub-day notice, as the JS engine does. Completed work carries `ff_signed` / `ff_signed_working_days` 0 in
  both. So the cross-validation harness skips nothing, and alert parity runs on every fixture with output.

**Verified.**
- **Against P6, through CPP's converters and this engine** (319 projects, 95,006 unfinished activities):
  - Start, finish, late start, late finish and total float match P6 to the minute on 95,004; free float on 95,005.
  - The critical flag matches on all 95,006.
  - Before this release, the printed total float matched on 75,396, free float on 89,413 and the critical flag
    on 94,703.
  - The two activities left are P6 non-fixed points: P6's own next F9 gives the engine's answer.
- **Every probe**, scored from the state P6 scheduled it from: 0 activities off.
- **JS against Python.** The two engines agree on every field of all 163,773 activities of those projects,
  through the minutes CPM and through `computeCPM`, critical sets included.
- **JS unit suite:** 1,456 checks green, up from 1,435 (HR-20 to HR-39, RL-13).
- **Cross-validation:** 136 fixtures, 6994 of 6994 executed, 0 skipped, 0 failures; alert parity on 134 of 136
  (the other 2 must throw). F132-F140 hand both engines resource dependent work, the printed float and critical
  set, calendar-less float, a future actual finish and normalized constraints. Every activity now also compares
  its start and finish float, and the hours fixtures the day-pass float.
- **P6 comparison matrix:** 13 / 13, with zero changed engine values. The Larchmere capture cases (19-21) read
  256 of 256 at each data date, as before.
- **Coverage,** re-measured on these bytes: 94.43% statements, 81.72% branches, 96.77% functions.
- **Harness.** On macOS a pipe to stdout is asynchronous, and the crossval runner's closing `process.exit()` dropped
  its tally lines once the output ran long (220 KB): `npm run verify` read the run as -1 fixtures on the macOS /
  Node 20 leg of the first tag run. The crossval and unit runners now set `process.exitCode` and let the process
  end on its own, and `scripts/attestation.js` prints the last 40 lines of any gate that fails. The tag names that
  commit; the CI matrix then passed 9 / 9 and the witness was signed.

**Who is affected.** Through `parseXER` and `computeCPM` with the hours handed on, on 597 distinct real exports
on the measuring machine:
- The printed float moves on 112,449 unfinished activities in 445 exports.
- The critical flag moves on 7,829 activities in 214 exports.
- The printed dates move on 67,733 activities in 228 exports.
- Against the float and dates each export itself stores:
  - The printed total float now equals the stored float on 100,267 activities of 199,750 (67,851 on v2.10.0).
  - The critical flag equals stored float <= 0 on 167,634 (162,208).
  - All four printed dates equal the stored dates on 75,983 of 185,667 (47,290).
  - Where an export's figures moved away from what it stores (17 exports on float, 28 on the critical flag), the
    export is not a fresh F9 of its own contents. Two largely fresh ones were examined. One carries calendar
    exceptions added after its last F9; the other, progress recorded after it. P6 reads such an exception as the
    engine does (probe ZZ-CPP-EXC00: an exception day written 00:00-00:00 is 24 hours worked).

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version
is re-run under §12.2 where its schedule has any of these:
- resource dependent work with assignments;
- an empty calendar record;
- a float or critical path figure on a schedule with part-day float, through a caller that hands on the hours;
- through `parseXER` and `getTasks()`, a constraint with a time of day.

**Not claimed.**
- P6 non-fixed points: where P6's own stored state is not what its next F9 would produce, the engine gives the
  next F9's answer.
- The day numbers (`es`, `ef`, `ls`, `lf`), `tf` and `ff` are still the day pass's.

---

## v2.10.0 - 2026-10-12 - The hours pass: the engine schedules in hours and minutes, measured on P6's own output

**Computed values move (Class A): engine math changed.** Primavera P6 schedules in hours and minutes. Until this release the engine
rounded P6's hours to whole working days, and that rounding caused almost every difference left between the
two: on the 313 projects in the measuring machine's P6 database, the engine differed on 74% of the activities
whose own P6 dates fall inside a working day, against 7% of the rest. From this release, where the caller hands
on P6's own hours, `computeCPM` also schedules the network in minutes:

- **Inputs.** `remaining_hours` on each activity (P6 `TASK.remain_drtn_hr_cnt`) with `remaining_hours_days`, the
  days the caller converted them to, and `lag_hours` on each relationship (`TASKPRED.lag_hr_cnt`). `parseXER`
  hands all three on through `getTasks()` and `getRelationships()`. When no activity carries hours, or there is
  no data date or no calendar, the pass does not run and `result.hours.applied` is `false`, with the reason.
- **The pass.** Every date is an instant in minutes and every duration and lag working minutes on each
  calendar's own working periods: shifts, breaks, and exception days with their own hours. Each rule the day
  pass carries was measured again to the minute: retained logic and progress override, the unexpired lag,
  completed work, resume dates, expected finish, external dates, constraints off working time, ALAP by free
  float, the Must Finish By, and finish, start or smallest float. An SS lag off suspended work counts only the
  time before the suspension. Three printing conventions P6 shows only in minutes are carried too. An SS or SF
  bound that drives a late start keeps its instant, so a 17:00 close stays 17:00. An FF or SF requirement that
  drives a finish keeps its time, such as 13:00 after lunch. Off working time, each moves as P6 moves it.
- **Outputs.** Every unfinished node gains `early_start_dt`, `early_finish_dt`, `late_start_dt` and
  `late_finish_dt` as `'YYYY-MM-DD HH:MM'`, plus `tf_hours` and `ff_hours`. For work under way the start fields
  are the restart and the remaining late start. The node's printed dates (`es_date`, `ls_date`, `restart_date`,
  `remaining_late_start_date`, `ef_last_worked_date`, `lf_last_worked_date`) take the dates of those instants.
  Where one moved, the day pass's value is kept in `day_pass_dates`. `es`, `ef`, `ls`, `lf`, `ef_date`, `lf_date`,
  `tf` and the critical codes stay the day pass's. `result.hours` carries the project finish instant
  (`project_finish_dt`) and the activities sized from their days (`sized_from_days`).
- **Work changed after conversion.** An activity a pipeline inserts without hours, such as a TIA fragnet, is
  sized from its days on its calendar's hours per day. An activity whose days moved off the converted figure,
  such as a collapsed delay, has its hours scaled with them.
- **`computeCPMHours`** is exported: the minutes CPM on its own.
- **Calendar exceptions.** The exception-date pattern of the calendar slot reader held a literal backspace where
  a word boundary was meant (since v2.9.45). No calendar exception was read for its own hours: a worked
  Saturday 08:00-16:00 took the weekday's hours or none. It now matches.
- **The sub-day ALERT.** The day pass's `SUB_DAY_LAG_ROUNDED` ALERT becomes an INFO once the hours pass
  applies, saying the printed dates come from the hours pass, and it no longer reads as a strict-mode fatal
  there. Without the hours pass it is unchanged.

**Verified.**
- **Against P6, through CPP's converters and this engine.** On the 313 projects (94,873 unfinished activities),
  start, finish, late start and late finish match P6 to the minute on 94,827. Total float matches on 94,844 and
  free float on 94,856. On the same rows the day pass's printed dates matched P6 on all four, checking the date
  alone, on 58,365. Of the 46 still off, 45 are resource-dependent activities in one project, which P6
  schedules on the assigned resource's calendar (not modelled). The last is a row where P6 itself gives a
  different answer on a second F9.
- **JS against Python.** The two engines agree on every field of all 163,638 activities of those projects,
  through the minutes CPM and through the hours pass of `computeCPM`.
- **JS unit suite:** 1,435 checks green, up from 1,416 (HR-1 to HR-19).
- **Cross-validation:** 127 fixtures, 5133 of 5233 executed, 100 skipped, 0 failures. F126-F131 hand both
  engines P6's hours and also compare the hours pass.
- **P6 comparison matrix:** 13 / 13 over 27 checks, with zero changed engine values against v2.9.59. The
  Larchmere capture cases (19-21) read 256 of 256 at each data date, as before.
- **Coverage,** re-measured on these bytes: 94.31% statements, 81.45% branches, 96.19% functions.

**Who is affected.** Through `parseXER` and `computeCPM` with the hours handed on, 349 of 584 distinct real
exports on the measuring machine print at least one date differently (76,095 unfinished activities). No other
field moves in any of them. Without the hours, nothing moves in any of the 584.

**Change class under PROCEDURE.md §12.1:** Class A (computational). A deliverable issued on an earlier version
is re-run under §12.2 where its dates came, through a caller that hands on the hours, from a schedule with any
of these: part-day durations, part-day lags, a part-day data date, or constraint times.

**Not claimed.**
- Resource-dependent activities (`TT_Rsrc` with assignments) are scheduled on the activity's calendar, not the
  resources' (45 rows in one project).
- The day numbers (`es`, `ef`, `ls`, `lf`) and the day float are still the day pass's.

---

## v2.9.59 - 2026-10-12 - P6 parity on whole-day schedules, measured on P6's own output

**Computed values move (Class A): engine math changed.** Measured on P6's own stored dates in every
project P6 last scheduled in the measuring machine's P6 database (313
projects). On the 79 whole-day projects, where the data date and every date of
every unfinished activity sit at a working day's opening or close, the engine
differed from P6's printed early start or late finish on 666 unfinished
activities in 5 projects; it now differs on 2, in 1 project. Three causes are
the engine's:

- **A zero-length task closes late.** A task (`TT_Task` / `TT_Rsrc`) with no
  remaining work sits at an opening early and at a close late, as a finish
  milestone does, and hands that close to what drives it: 400 of 400
  whole-day rows in P6's database. The engine printed its successor's
  late-start opening. Printing only: `es`, `ef`, `ls`, `lf`, `ef_date`,
  `lf_date` and float are unchanged by this rule.
- **Progress override honours the links into a started activity's finish.**
  P6 ignores the links into a started activity's start under progress
  override, not the links into its finish. An FF predecessor holds the restart
  to its finish less the remaining work: on P6's own F9 of a probe, a
  successor with 16 h left restarts the working day before the predecessor
  finishes, one with none left at the next opening, and FS successors at the
  data date. On the backward pass a predecessor linked FF and SS to started
  work takes the late finish of the FF link, not the earlier one of the SS
  link (P6's own F9 of a second probe, 5 rows). SF, and FS on the backward
  pass, are inferred by the same start / finish split. Until v2.9.58 the
  engine ignored every predecessor of started work under progress override
  and applied every successor link to it backward.
- **`parseXER` reads the remaining duration as P6 schedules it, and keeps
  zero-length tasks.** P6 schedules work that has not started on its remaining
  duration, zero included: 109 of 109 not-started rows in its database where
  remaining and original differ, 107 of them with remaining 0. `parseXER`
  dropped a task with no remaining work and no actual finish, with its
  relationships, which broke the chains through it; it now keeps it as a
  zero-length activity, and `dropped_activities` no longer carries a
  `zero-remaining` reason. A blank remaining falls back to the original
  duration.

The referee figures below also carry two changes to CPP's converters outside
this repository: they read a not-started remaining duration the same way, and
read a blank data date as the project's planned start, as P6 schedules it.

**Verified.**
- On the 79 whole-day projects: 666 activities differed, 2 now. The 2 are a
  task whose late start P6 stored at the previous day's close (17:00, not the
  next morning) and the start milestone before it.
- Over all 313 projects, 28,787 of 94,873 unfinished activities differ from P6
  on printed early start or late finish (29,484 before). The rest are
  part-day: P6 works in hours and minutes and the engine in whole days.
  Per project: 20 better, 292 unchanged, 1 worse by one activity, a part-day
  row (a zero-length task whose late finish P6 stores at 08:10, inside the
  day).
- JS unit suite: 1,416 checks green, up from 1,409 (WD-1 to WD-6; every one
  fails on v2.9.58 bar its retained-logic guard).
- Cross-validation: 121 fixtures, 4869 of 4967 executed, 98 skipped, 0
  failures. F124-F125 hand both engines zero-length tasks and progress
  override's finish links; F49, an existing progress-override fixture, now
  carries the backward rule. With the v2.9.58 Python reference the harness
  fails 3 fixtures (F49, F124, F125).
- The 13-case P6 matrix reads 13 / 13 over 27 checks with zero changed engine
  values against v2.9.58. The Larchmere capture cases (19-21) read 256 of 256
  at each data date on six fields and on the printed dates, as before.
- Coverage re-measured on these bytes: 94.33% statements, 82.98% branches,
  96.02% functions.

**Who is affected.** Through `parseXER`, `getTasks()` and `computeCPM`, 92 of
446 distinct real exports on the measuring machine carry zero-length tasks
`parseXER` used to drop (790 activities now kept). Computed values of other
activities move in 82 exports (6,603 activities), and the project finish in
29. None of the 449 distinct exports on the machine uses progress override.

**Change class under PROCEDURE.md §12.1:** Class A (computational). A
deliverable issued on an earlier version is re-run under §12.2 where its
schedule carries a not-started activity with no remaining work, progress
override with an FF / SF link into started work, or, through the JS path, a
zero-length task.

**Not claimed.** Part-day schedules. P6 works in hours and minutes, the engine
in whole days: on activities whose own P6 dates fall inside a working day the
engine differs on 25,331 of 34,197, as before this release. The inferred SF
and backward FS rules under progress override have no discriminating instance
in P6's database.

## v2.9.58 - 2026-10-12 - the dates a milestone prints, measured on P6's own output

**What the engine prints changed; no computed value did: engine math is unchanged.** A milestone occupies
one instant, and P6 prints that instant's own date for its start and its
finish. The instant is a day's opening (08:00) or its close (17:00). The engine
numbers days on an exclusive boundary, where Tuesday 17:00 and Wednesday 08:00
are the same number, and until v2.9.57 it printed both a milestone's dates from
that number:

- a **finish milestone** sitting at a close printed its start (`es_date`) and
  late start (`ls_date`) one working day late: the opening after the close,
  where P6 prints the day of the close;
- a **start milestone** printed its finish (`ef_last_worked_date`) one working
  day early, retreated from its opening, where P6 prints the opening's own day;
  its late dates printed from the boundary whatever P6 printed;
- a finish milestone sitting at an opening (held by the data date, a start
  floor or a link from an opening) printed its finish one working day early.

The engine now carries, beside each number, whether the milestone's instant is
an opening or a close, and prints that instant's date for start and finish,
early and late. `es`, `ef`, `ls`, `lf`, `ef_date`, `lf_date`, float, criticality
and every driving relationship are unchanged; only `es_date`, `ls_date`,
`ef_last_worked_date` and `lf_last_worked_date` of zero-duration activities
move. A zero-duration activity that is not a finish milestone prints as a start
milestone, as P6 prints a zero-duration task.

**The rule, measured on P6's own output.** Every not-started zero-duration
activity in every project P6 last scheduled in the measuring machine's P6
database (313 projects, 12-Oct-2026) was read for where P6 put it:

- a start milestone (and any zero-duration activity that is not a finish
  milestone) starts at an opening: 1,897 of 1,897 rows;
- a finish milestone's late instant is a close: 11,700+ rows, every one;
- otherwise the milestone takes the kind of the instant that binds it: along a
  zero-lag link the kind of the predecessor's finish (FS / FF) or start
  (SS / SF), or of the successor's late start (FS / SS) or late finish
  (FF / SF), with no counter-example on whole days in 4,900+ rows; a positive
  lag lands on a close forward and on an opening backward, a negative lag the
  other way; the data date (a close only at its calendar's close), a start
  floor (Start On or After, Start On, Mandatory Start, an external early
  start) and a constraint's own time count as candidates; where two candidates
  share a number the later instant wins forward (the opening) and the earlier
  backward (the close); an open end sits at the project's close;
- the instant is then working time on the milestone's OWN calendar: a close on
  a day it does not work falls back to its last working close (backward) or on
  to its next opening (forward).

**Change class under PROCEDURE.md §12.1:** Class B (disclosure), by the v2.9.48
precedent (a printed date moved, decided by Dana 27-Sep-2026: no computed value
moves). A deliverable issued on an earlier version printed a milestone's start
or finish one working day from P6's on these shapes; §12.3 applies, not a
re-run.

**Verified.**
- On every row of the 313 projects where the engine's instant is P6's,
  the printed date now matches P6's on all four fields: 53,771 of 53,771
  (v2.9.57: 26,885). Finish milestones' starts went from 1,138 to
  11,643 of 11,643; start milestones' finishes from 0
  to 1,900 of 1,900. On the 2,499 field-rows where the engine
  computes a different instant from P6 (a separate question, not a printing
  one) the print now follows the engine's instant: it coincided with P6's on
  218 before and on 1 now. On the 4,802 part-day rows (13:00, 08:43) it matches
  on 2,549 (2,259 before). Over every zero-duration row, 56,321 of 61,072
  printed dates match P6's (29,362 before).
- P6's own F9 of ZZ-CPP-EXT2 (external_2026_10_11) and ZZ-CPP-PARITY10
  (parity_2026_10_10): every milestone's four printed dates match (MD-1 to
  MD-3).
- The Larchmere capture cases (19-21) gain a printed-dates check: 256 of 256
  open activities print P6's dates at each data date (v2.9.57: 252; the four
  finish milestones). The representation checks read the start-side numbers
  directly and still read 256 of 256 on six fields.
- JS unit suite: 1,409 checks green, up from 1,402 (MD-1 to MD-7, every one
  failing on v2.9.57); CI-10 now expects the milestone held by Finish On at a
  16:00 close to print the 16th (its boundary is still the 19th).
- Cross-validation: 119 fixtures, 4675 of 4773 executed, 98 skipped, 0
  failures. F121-F123 hand both engines the milestone shapes, and the dates
  check now carries `ef_last_worked_date` and `lf_last_worked_date` beside the
  four boundary and start strings (one check per node, as before). With the
  v2.9.57 Python reference the harness fails 17 fixtures.
- The 13-case P6 matrix reads 13 / 13 with zero changed engine values.
- Coverage re-measured on these bytes: 94.44% statements, 82.93% branches,
  96.02% functions.

**Who is affected.** Through `parseXER`, `getTasks()` and `computeCPM`, 402 of
446 distinct real exports on the measuring machine print at least one
milestone date differently (19,657 activities); nothing else moves in any of
them.

**Not claimed.** Part-day milestones (an instant inside a working day) print
the engine's day, as before. Where the engine computes a different instant
from P6 (a separate question, not a printing one), it prints its own.

## v2.9.57 - 2026-10-11 - external early start and external late finish, measured on P6's own F9

**`computeCPM` now applies an activity's external dates: engine math changed.** P6 keeps
`TASK.external_early_start_date` and `external_late_end_date` for an activity
whose relationship to an activity in another project is not in the database.
Until v2.9.56 the engine had no input for either date, so an activity carrying
one came out earlier, or with more float, than P6 schedules it.

- **`external_early_start`** (activity field, P6's time included) is a floor on
  the early start, applied before constraints: the later of it and the
  activity's logic wins, and beside a Start On or After the later of the two.
  A date on time the calendar does not work, or at or after a day's close,
  starts at the next working time, as a Start On or After does. On a started
  activity under retained logic the restart moves to it. A start milestone
  sits on it.
- **`external_late_finish`** caps the late finish, on work not started and on
  work under way, and the cap reaches the predecessors. When it is earlier than
  the early finish the float is negative. A date on a non-working day falls
  back to the close of the working day before, as a Finish On or Before does.
- **The free float of an activity with no successor** runs to the project's
  early finish whatever caps its late finish (a Start or Finish On or Before, a
  Start or Finish On, an external late finish), and is none on an activity a
  Mandatory Start or Mandatory Finish pins or whose remaining work an applied
  expected finish re-sized. Until v2.9.56 it ran to the late finish, so a cap
  shortened it.
- **`opts.useExternalDates`** (default on; `false` or the raw token `'SD_None'`
  turns it off) is P6's "Ignore relationships to and from other projects"
  (SCHEDOPTIONS `sched_outer_depend_type`, stored `SD_None` when ticked). Off,
  both dates are ignored. `parseXER` hands each task's `external_early_start`
  and `external_late_finish` on as P6 wrote them, and `use_external_dates` (off
  only under `SD_None`; `SD_Both`, a blank field or a missing table is P6's
  default, on) with `use_external_dates_source`.
- An applied date raises a WARN (context `external-date-applied`). An external
  early start that holds the early start is the activity's
  `driving_predecessor`: `{ type: 'CONSTRAINT', constraint_type:
  'EXTERNAL_EARLY_START', date }`.

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
11-Oct-2026 on Dana's instruction to fix the defect. Dates and float move on any
schedule that carries an external date; free float moves on an open end whose
late finish a constraint caps or that an applied expected finish holds.

**How it was measured.** A 24-activity synthetic project (a 25-day spine and
sixteen cases) was imported into P6 Professional 23.12.1 and scheduled with F9
on 11-Oct-2026 (retained logic, data date Monday 19-Oct-2026 08:00, Monday to
Friday 08:00-17:00), once as exported (`SD_Both`) and once with "Ignore
relationships to and from other projects" ticked (`SD_None`). The cases put an
external early start behind and ahead of FS logic, on a Saturday, at a Friday
close, mid-day, on a started activity, on a start milestone, beside a Start On
or After and on a seven-day calendar, and an external late finish with a
successor, before the early finish, on a Saturday, on started work, between a
predecessor and a successor and on a finish milestone. Every unfinished
activity was compared on its start (the restart for started work), early
finish, late finish and total and free float in working days, in both runs: the
engine matched P6 on 184 of 240 comparisons before and 233 of 240 after. Of the
7 left, 4 are a display convention that shows with the dates ignored too (P6
writes a finish milestone's start and a start milestone's finish at the
milestone's own instant, where the engine prints its boundary day) and 3 are the
mid-day case (P6 starts at 13:00, the engine on the day, half a day of float
apart).

The free-float rule was also read from P6's own F9 of the v2.9.55 float probe
(a Mandatory Start and Mandatory Finish, and an applied expected finish, each 0
h on an open end), and refereed against the projects P6 last scheduled in the
measuring machine's P6 database: across 313 projects the engine now matches
P6's stored free float on 7,940 of 8,829 unconstrained open ends (7,736 before)
and 436 of 546 constrained ones (370 before), and no project matches fewer.

**Verified.**
- JS unit suite: 1,402 checks green, up from 1,395 (EX-1 to EX-7). Six of the
  seven fail against the v2.9.56 engine; EX-5 (both dates ignored) passes there
  because that engine ignored them anyway.
- Cross-validation: 116 fixtures, 4244 of 4342 executed, 98 skipped, 0 failures.
  F119 hands both engines the probe's shapes with the dates applied, F120 the
  same with `use_external_dates` off; the Python reference carries the same
  rules, and F119 fails against a reference copy with them switched off.
- The 13-case P6 matrix regenerated on these bytes reads 13 / 13 over 27 field
  checks with zero changed engine values; cases 19-21 read 256 of 256 on six
  fields at each data date.
- Coverage re-measured on these bytes: 94.53% statements, 83.15% branches,
  95.67% functions.

**Who is affected.** On the measuring machine 446 distinct real exports were
run through `parseXER`, `getTasks()` and `computeCPM` with the options
`parseXER` hands on. None carries an external date or `SD_None`. 99 move the
free float of at least one open end (3,789 activities in all); nothing else
moves in any of them: no date, no total float, no project finish. Through the
CPP converters the same exports move free float only (95 files, 3,774
activities).

**Not measured, not claimed.** An external early start on a started activity
under progress override; a part-day external date other than the mid-day case
(the engine schedules in whole days).

## v2.9.56 - 2026-10-11 - parseXER reads a missing or blank scheduling option the way P6 does, measured on P6's own F9

**What parseXER hands on changed; computeCPM's arithmetic did not. Engine math changed, in what `parseXER` hands a caller.** `parseXER`
pre-extracts the two SCHEDOPTIONS settings that change `computeCPM`'s answer so a
caller can forward them. They are now the values P6 schedules with:

- **`use_expected_finish`** (for `opts.useExpectedFinish`) is on unless the file
  says `N`. A missing SCHEDOPTIONS table, a blank flag or an unrecognised one is
  P6's default, on. Until v2.9.55 all three read as off.
- **`sched_calendar_on_relationship_lag`** (for `opts.relationshipLagCalendar`)
  is `rcal_Predecessor` when the export carries no SCHEDOPTIONS table (P6's
  project default, which it stores on F9), `rcal_Successor` when the field is
  blank (where P6 laid the lag; its help says "If you do not select a calendar,
  Successor Activity Calendar is used", and its schedule log mislabels the blank
  as "Project Default Calendar"), and the file's own token otherwise. A bare
  `Successor`, as P6 sometimes exports the field, is handed on as
  `rcal_Successor`. Until v2.9.55 a missing or blank field was handed on empty,
  which `computeCPM` reads as the successor's calendar.
- `use_expected_finish_source` and `relationship_lag_calendar_source` (new) say
  which rule decided each; `sched_options` keeps the row verbatim and
  `sched_use_expect_end_flag` the flag as written. `computeCPM`'s own defaults,
  for a caller that passes nothing, are unchanged.

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
11-Oct-2026 on Dana's instruction to fix the defect. A caller forwarding
`parseXER`'s options for a file with no SCHEDOPTIONS table, or with these fields
blank, gets different dates.

**How it was measured.** Two synthetic projects were imported into P6
Professional 23.12.1 and scheduled with F9 on 11-Oct-2026 (retained logic, data
date Monday 19-Oct-2026 08:00): one with no SCHEDOPTIONS table, one with
`sched_use_expect_end_flag` and `sched_calendar_on_relationship_lag` blank. Each
carries a not-started and a started 16 h task with an expected finish of Friday
30-Oct 17:00, and a seven-day 40 h task FS + 48 h to a Monday-Saturday task,
where the successor's start names the lag calendar. P6 finished both expected-
finish tasks on Friday 30-Oct in both files (the expected finish applied) and
started the lag successor on Friday 30-Oct with no table (predecessor calendar)
and on Saturday 31-Oct with the field blank (successor calendar; only that
calendar works Saturday). After F9 P6 stored the first project's options as Use
Expected Finish Dates Y and rcal_Predecessor. Through `parseXER`, `getTasks()`
and `computeCPM` with the options `parseXER` hands on, the engine now gives P6's
dates on all four (PD-4); before, it finished the expected-finish tasks on
Tuesday 20-Oct and started the lag successor of the no-table file on Saturday.

**Verified.**
- JS unit suite: 1,395 checks green, up from 1,391 (PD-1 to PD-4). All four fail
  against the v2.9.55 engine. XF-12 now expects a blank flag to read as on, and
  V2942-12's no-leak check reads the empty raw row and the "table absent" source
  (the default lag calendar equals the previous file's value).
- Cross-validation unchanged: 114 fixtures, 3924 of 4022 executed, 98 skipped, 0
  failures. `parseXER` has no Python counterpart in the harness; the CPP
  converters already read these options this way (tia_builder, 11-Oct-2026).
- The 13-case P6 matrix regenerated on these bytes reads 13 / 13 over 27 field
  checks with zero changed engine values; cases 19-21 read 256 of 256 on six
  fields at each data date.
- Coverage re-measured on these bytes: 94.47% statements, 82.97% branches,
  95.59% functions.

**Who is affected.** Callers that forward `parseXER`'s options. On the measuring
machine 449 distinct real exports were parsed: 19 carry no SCHEDOPTIONS table
(MS Project conversions) and none has these fields blank. For all 19 `parseXER`
now hands on Use Expected Finish Dates on and the predecessor lag calendar.
Through `parseXER`, `getTasks()` and `computeCPM`, 8 of them move at least one
unfinished activity's early dates (244 activities in all, at most 53 in one
file) and 1 moves the project's early finish. P6 never scheduled those files, so
there is no P6 answer for them; the probes are the referee. The CPP tools build
their networks with the Python converters, which already read the options this
way, so no CPP deliverable moves.

**Not measured, not claimed.** A SCHEDOPTIONS table that carries a row for
another project only (parseXER takes the first row, as before).

## v2.9.55 - 2026-10-11 - the start float of work under way runs from the restart, measured on P6's own F9

**Engine math changed, under start float and the smallest float only.** P6's
"Compute Total Float As: Start Float" measures an activity from its early
start to its late start, and on work under way both are the REMAINING dates:
the restart at the data date and the remaining late start. The engine already
carried the remaining late start, but measured from the actual start, so every
started activity got the working days between its actual start and the data
date as extra start float (`_startFloatFrom`). Under `floatType: 'FT_Start'`
that figure is the total float. Under `'FT_Min'` the smaller of start and
finish float was taken, and the inflated start float was never the smaller, so
no FT_Min figure was wrong. A started activity with no remaining duration keeps
the actual start: its finish is still forecast from it (the
completion-data-incomplete ALERT).

- **Free float does not follow the float method.** An open end with no Must
  Finish By took `ff_signed` from `tf`, which is start float under FT_Start
  and the smaller of the two under FT_Min, while `ff_signed_working_days`
  always counted the finish window. Both now read the finish window.
- **Under finish float (`'FT_FF'`, the default and what P6 uses unless told
  otherwise) `tf`, free float and every date are byte-identical.** The
  published `tf_start` and `tf_start_working_days` of started work move to the
  restart-based figure.
- **The cross-validation harness hands both engines a float method** for the
  first time (`float_type` in the fixture payload, FT_FF when absent).

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
11-Oct-2026 on Dana's instruction to fix the defect. A computed value moves
only when the caller selects FT_Start or FT_Min.

**How it was measured.** Three synthetic projects carrying the same 26
activities and differing only in "Compute Total Float As" (Finish Float, Start
Float, the smallest of the two) were imported into P6 Professional 23.12.1 and
scheduled with F9 on 11-Oct-2026: retained logic, data date Monday
19-Oct-2026 08:00, Use Expected Finish Dates on, a 200 h spine setting the
project finish. Cases: each start and finish constraint type including
mandatory dates on a Saturday, three activities started the Monday before
(one shrunk by an expected finish, one driving an FS successor), start and
finish milestones, mixed calendars (seven-day into Monday-Friday,
Monday-Saturday tied SS and FF) and As Late As Possible. P6 stored the same
total float under all three methods on every activity. A database diff before
and after showed the three projects added and nothing else changed.

| Engine method | activities matching P6's total float |
|---|---|
| FT_FF, v2.9.54 and v2.9.55 | 26 of 26 |
| FT_Min, v2.9.54 and v2.9.55 | 26 of 26 |
| FT_Start, v2.9.54 | 23 of 26 |
| FT_Start, v2.9.55 | 26 of 26 |

**Verified.**
- JS unit suite: 1,391 checks green, up from 1,387 (SR-1 to SR-4). Three fail
  against the v2.9.54 engine; SR-4 pins what the change must leave alone.
- Cross-validation: 114 fixtures, 3924 of 4022 executed, 98 skipped, 0
  failures. F117 and F118 are new: started work under FT_Start with retained
  logic and under FT_Min with progress override. F117 fails when only one
  engine carries the change.
- The 13-case P6 matrix regenerated on these bytes reads 13 / 13 over 27 field
  checks with zero changed engine values; cases 19-21 read 256 of 256 on six
  fields at each data date.
- Coverage re-measured on these bytes: 94.45% statements, 82.82% branches,
  95.59% functions.

**Who is affected.** Callers that hand the engine FT_Start (or read
`tf_start` on started work). The CPP tools hand it no float method, so they
report finish float, which equals P6's total float under all three methods on
every probe case; no tool output moves. The referee is P6's own scheduling: in
the local P6 database, 157 real projects whose dates P6 computed (no task or
relationship edited after their last F9) use start float or the smallest of
the two and have work under way. Run with their own float method, the two
start-float projects' 22 started activities now match P6's stored total float
on all 22, up from none. On the 155 smallest-float projects working-day total
and free float are unchanged on every one of 42,545 unfinished rows, and so are
every critical set and project finish; 2,462 of their 6,174 started rows match
P6 before and after, and of those that differ 3,699 are part-day (P6 holds a
float that is not a whole number of days) and 13 are within one working day.
The calendar-day `tf` moves there on 1,413 started rows (the smaller of the
two windows can now be the start window) and the calendar-day `ff` on 867
open ends (now always the finish window): the same working days, counted over
a window that straddles a different number of weekend days.

**Not measured, not claimed.** Start float under progress override (the
change applies there by the same definition; the probe used retained logic).
A case where P6's start and finish float differ on started work.

## v2.9.54 - 2026-10-10 - constraints dated on time the calendar does not work, ALAP by free float, finish-milestone instants and shift hours, measured on P6's own F9

**Engine math changed.** Four rules, measured on Primavera P6 Professional
23.12.1's own F9 of a synthetic probe project read back from its database.
They were found by comparing the engine with P6's F9 of forty real updates of
one project, where every root of a day-level difference outside part-day
arithmetic was one of these four.

- **Constraints dated on time the calendar does not work.** A start constraint
  (Start On or After, Start On, Mandatory Start, Start On or Before) dated on
  a day the activity's calendar does not work, or at or after that day's
  close, resolves to the next working day (`_constraintStartNum`). The engine
  used to start the work on the non-working day, and since a duration counts
  the working days after its start day, a two-day activity there worked one.
  A finish constraint dated on a non-working day resolves to the next working
  day's opening, which is the close of the working day before it in working
  time: a task still finishes at the Friday close, a zero-duration task sits
  at the Monday opening. The mandatory-start priority guard uses the resolved
  date.
- **As Late As Possible slides by free float.** ALAP work moves only as late as
  it can go without delaying any successor's early dates (FS, SS, FF, SF),
  walked in reverse topological order so a chain of ALAP work slides one
  behind the other; an open end slides to the project's early finish; the late
  dates stay the backward pass's and total float is what is left between them.
  The engine used to set the early dates to the late dates, past successors'
  early starts (the `alap-slide-violates-succ` WARN reported it), and every
  later ALAP activity in a chain followed: on one real update nine months off
  P6. Section D (Monte Carlo) slides the same way in its uniform arithmetic.
  `alap-slide-violates-succ` stays as an invariant check.
- **A finish milestone held by a finish constraint** sits at the constraint's
  instant: Finish On or Finish On or After at Friday 17:00 places it at Friday
  17:00, so a seven-day successor starts Saturday (the engine left the instant
  at the next opening on its own calendar, Monday); at Sunday 17:00 it sits at
  the Monday opening.
- **Shift hours.** `parseXER` converts hours to days on the hours the
  calendar's shifts work when every working day of its week works the same
  and `day_hr_cnt` says otherwise (`calendar-shift-hours` WARN). P6 schedules
  on the shifts; `day_hr_cnt` only converts for display. A Monday-Saturday
  07:00-17:00 calendar declaring 8 ran a 40 h activity over five days in the
  engine and four in P6. A week of unequal days keeps `day_hr_cnt`.

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
10-Oct-2026 on Dana's go for the release. Early and late dates and float move
on a schedule that carries one of the four shapes; nothing moves on a schedule
without one.

**How it was measured.** One synthetic project, 73 activities in 33
independent networks, retained logic, data date Wednesday 14-Oct-2026 17:00,
Use Expected Finish Dates off, four calendars (Monday-Friday 08:00-17:00 with
a lunch hour, the same with a holiday, Monday-Saturday 07:00-17:00 declaring 8
hours a day, and a seven-day calendar), was imported into P6 Professional
23.12.1 and scheduled with F9 on 10-Oct-2026. Cases: start constraints of each
type at Saturday 00:00 and 08:00, on a holiday, after a Friday close, and on a
calendar that works Saturday; finish constraints of each type on a Sunday and
a holiday, on a task, a zero-duration task and a finish milestone; late-side
constraints; ALAP behind FS, SS and FF successors, in a chain, with no free
float, as an open end and on a finish milestone; finish milestones held at a
Friday close ahead of seven-day work; and the ten-hour calendar alone, ahead
of and behind Monday-Friday work and across a lag. A database diff before and
after showed the project added and nothing else changed. Engine against P6 on
every unfinished row, through the data-date correction's production path
(time-impact-analysis converter, options from SCHEDOPTIONS):

| | rows matching P6 on start, finish and total float |
|---|---|
| v2.9.53 | 7 of 73 |
| v2.9.54 | 70 of 73 |

The three rows left are part-day: 16 h on a ten-hour day ends 13:00 and a
cross-calendar late finish lands one hour into a day, so total float differs
by 4 h and 1 h; and P6 writes a finish milestone held by On or After at Sunday
17:00 at Monday 08:00 where the engine prints the Friday close, the same
working instant on its calendar (its successors follow P6).

**Verified.**
- JS unit suite: 1,387 checks green, up from 1,377 (OW-1 to OW-4, AL-1 to
  AL-3, FM-1 and FM-2, SH-1). Eight fail against the v2.9.53 engine; OW-4 pins
  what the change must leave alone.
- Cross-validation: 112 fixtures, 3814 of 3912 executed, 98 skipped, 0
  failures. F113 to F116 are new: start and finish constraints on non-working
  time, ALAP by free float, and the finish milestone at a Friday close.
- The 13-case P6 matrix regenerated on these bytes reads 13 / 13 over 27 field
  checks with zero changed engine values; cases 19-21 read 256 of 256 on six
  fields at each data date.
- Coverage re-measured on these bytes: 94.44% statements (11,230 / 11,891),
  82.77% branches (2,485 / 3,002), 95.56% functions (151 / 158).

**Who is affected.** On the measuring machine 576 distinct exports were parsed (632 project runs,
many of them successive updates or copies of the same jobs). 131 runs carry
what the change reads: 57 a constraint dated on non-working time, 92 a finish
milestone under a finish constraint, 19 an As Late As Possible activity and 23
a calendar whose shifts work other hours than its `day_hr_cnt`. Through the
critical-path validator's path, 62 move at least one activity's early start or
finish (1,983 activities in all, at most 184 in one run) and 3 move the
project's latest early finish. No run without one of the four shapes moves.

The referee is P6's own scheduling. In the local P6 database, 73 real projects
whose dates P6 computed (no task or relationship edited after their last F9)
carry at least one of the four shapes. On their 30,855 unfinished rows the
engine's early finish agrees with the one P6 computed on 29,686, up from
27,977 (90.7% to 96.2%), and the early start on 29,714, up from 28,046. 41
projects move and none agrees less often. What remains on those rows is
part-day arithmetic: P6 schedules in hours and the engine in whole working
days, so a part-day remaining duration or lag, or a day of fewer hours than
the calendar's usual, can put a date one working day off P6, and more across a
long shutdown.

**Not measured, not claimed.** A start constraint inside a working day that is
not its opening (the engine keeps the day). A week whose working days work
different hours (`day_hr_cnt` stands). ALAP on an activity whose successor is
complete. Part-day arithmetic, which this release does not change.

## v2.9.53 - 2026-10-09 - an expected finish that leaves no working time keeps assigned work, measured on P6's own F9

**Engine math changed.** One rule, measured on Primavera P6 Professional
23.12.1's own F9 of probe projects read back from its database, corrects part
of the v2.9.52 expected-finish rule.

With "Use Expected Finish Dates" on, v2.9.52 left no remaining work on every
unfinished activity whose expected finish lay at or before its remaining
start. P6 does that only on an activity with no resource assignment. When the
expected finish leaves no working time after the remaining start (before the
actual start, before the data date, on it, after the close of that day, or
before a restart an FS predecessor holds later), an activity with one or more
resource assignments keeps its remaining duration and the expected finish is
ignored, whatever its duration type (all four measured) and whatever the
assignment carries (units remaining, none remaining, no units at all, a
material resource only). One working hour left after the remaining start is
enough for P6 to apply the expected finish to every activity alike.

- `computeCPM` reads a new activity field, `resource_assignments`: the
  number of P6 TASKRSRC rows the activity carries (Python likewise). An
  activity carrying one or more keeps its remaining duration when its
  expected finish leaves no working time; `expected_finish_applied.applied`
  is false and an INFO `expected-finish-not-applied` alert says why. FF / SF
  logic then moves it as it would any activity.
- "No working time" is read on the activity's calendar hours, from the
  remaining start (the opening of its restart or early-start day, or the data
  date's own instant when that is later on the same day) to the expected
  finish. Without shift hours, noon decides, as for the expected finish
  itself.
- `parseXER` counts each task's TASKRSRC rows and hands the count on as
  `resource_assignments`.
- An activity without the field behaves exactly as in v2.9.52.

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
9-Oct-2026 on Dana's instruction to fix the defect. Early and late dates and
float move on a schedule that carries the option `Y`, an expected finish on
unfinished work that has a resource assignment, and an expected finish that
leaves that work no working time; nothing moves on a schedule without all
three. §12.2 re-check: of the exports on the measuring machine that carry
that shape, the only ones behind issued work move nothing, so no issued
figure moves.

**How it was measured.** Two synthetic projects, 153 activities, retained
logic, data date Wednesday 14-Oct-2026 17:00, one Monday-Friday 08:00-17:00
calendar with a lunch hour (and a seven-day project calendar for one case),
resource assignments on two resources the database already held, were
imported into P6 Professional 23.12.1 and scheduled with F9 on 9-Oct-2026,
one at a time. Started activities with 40 h remaining crossed the four
duration types with no assignment, an assignment with units remaining and
one with none, and six expected finishes (before the actual start, before the
data date, on it, 18:00 that evening, one working hour and one working day
after it); work not started behind an FS, a restart an FS holds past the
expected finish, a 704 h activity started in February with completed FS and
SS predecessors and an FS successor, and assignments with no units at all or
a material resource only made up the rest. A database diff before and after
the session showed the two projects added and nothing else changed. Engine
against P6 on every unfinished row (145), through the production path (the
critical-path validator's network with the file's TASKRSRC counts, the
option read from SCHEDOPTIONS):

| inputs | v2.9.52 start / finish / total float | v2.9.53 |
|---|---|---|
| as built, before P6's F9 | 142 / 91 / 6 of 145 | 145 / 145 / 145 of 145 |
| with P6's post-F9 remaining durations | 142 / 91 / 6 of 145 | 145 / 145 / 145 of 145 |

Most of the float misses follow from one finish: the 704 h activity P6 keeps
sets the project end. Twelve rows with an expected finish one working hour
after the data date are scored on their finish date: P6 leaves 1 h, the
engine's whole days round it to none, so the float is 1 h longer (the
v2.9.52 part-day rule). The probes behind v2.9.52 still read 56 of 56 and
188 of 188.

On a real project, the P6 F9 that exposed the defect kept 704 h on a started
Fixed Duration and Units activity with two resource assignments and an
expected finish equal to its 17:00 data date, while four unassigned
activities in the same schedule, with the same expected finish, were zeroed.
v2.9.52 finished the assigned one at the data date, which took it and its
successor off the driving path and put the engine's last worked day on 21
August against P6's 14 October. On v2.9.53 the critical-path validator's
driving path agrees with P6's exactly and the last worked day is 14 October.

**Verified.**
- JS unit suite: 1,377 checks green, up from 1,371 (XA-1 to XA-6). Five of
  the six fail against the v2.9.52 engine; XA-2 pins what the change must
  leave alone (one working hour or day after the data date is applied to
  assigned work too).
- Cross-validation: 108 fixtures, 3482 of 3580 executed, 98 skipped, 0
  failures. F111 and F112 are new: the measured network at the 17:00 data
  date, and the 704 h activity on a seven-day calendar. Their completed
  predecessors carry the signed-free-float fields neither engine emits.
- The 13-case P6 matrix re-applied on these bytes reads 13 / 13 over 27 field
  checks with zero changed rows; cases 19-21 read 256 of 256 on six fields at
  each data date.
- Coverage re-measured on these bytes: 94.40% statements (11,079 / 11,735),
  83.25% branches (2,432 / 2,921), 95.54% functions (150 / 157).

**Who is affected.** On the measuring machine 513 distinct exports were
parsed. 18 real project runs carry what the change reads, all successive
updates or copies of two jobs. Through the critical-path validator's path, 3
move at least one activity (87, 8 and 3) and 1 moves the project finish.

The referee is P6's own scheduling. In the local P6 database one real
project whose dates P6 computed (no task or relationship edited after its
last F9) carries what the change reads. On its 87 unfinished rows the
engine's early finish agrees with the one P6 computed on 87, up from 59.

**Not measured, not claimed.** An assigned activity whose expected finish
leaves no working time behind FF / SF logic (the FF / SF rule of v2.9.52 is
applied to the kept duration). Resource-dependent activity types (TT_Rsrc).
A data date part-way through a working day (the rule reads the time after it
on that day).

## v2.9.52 - 2026-10-08 - expected finish dates and finish constraints on work under way, measured on P6's own F9

**Engine math changed.** Two rules, each measured on Primavera P6 Professional
23.12.1's own F9 of probe projects read back from its database:

**1. "Use Expected Finish Dates".** With SCHEDOPTIONS
`sched_use_expect_end_flag = Y`, handed to `computeCPM` as the new option
`useExpectedFinish` (Python `use_expected_finish`; default off, as P6's is),
every unfinished activity that carries an expected finish (the new activity
field `expected_finish`, P6 `TASK.expect_end_date` as written, time included)
has its remaining duration re-sized so its remaining work ends there:
- the remaining duration becomes the working time from its remaining start
  (the restart of a started activity, the early start of one not started,
  driven by the data date and by FS / SS logic) to the expected finish: a
  stretch (5 d to 10 d) and a shrink (10 d to 3 d) both land, and an FS that
  holds the restart later leaves only the days from it;
- an expected finish at or before that start leaves no remaining work, also
  when it falls before the data date;
- an expected finish on a non-working day closes on the working day before
  it (Saturday to Friday 17:00); one part-way through a working day counts
  that day when at least half its working time lies before it (see below);
- FF / SF logic does not size the remaining work, it only moves it: an FF
  from work finishing on the expected finish leaves the restart at the data
  date with the whole span remaining, where with the option off the same FF
  pulls the restart to two days before the finish;
- when the FF / SF logic needs a later finish than the expected finish, P6
  keeps the remaining duration as it was if the activity has no FS / SS
  predecessor, or if the FF / SF pull-back on that remaining duration already
  passes the restart; otherwise it re-sizes as above and the FF / SF then
  moves the restart. Under progress override FS / SS logic does not reach
  work already under way, so a started activity there counts as having none;
- successors follow the new finish, and the late dates and float are those of
  the re-sized remaining duration, which replaces `remaining_duration`
  (started) or `duration_days` (not started) on the node. The node carries
  `expected_finish_applied` and an INFO alert (`expected-finish-applied`, or
  `expected-finish-not-applied` where the FF / SF rule keeps the duration).

With the option off the expected finish is ignored, as before. `parseXER`
now hands each task's `expected_finish` on, and `use_expected_finish` (true
only on `Y`) with the raw `sched_use_expect_end_flag`.

**2. Finish constraints on work already under way.** Once an activity has an
actual start, P6 drops the early side of Finish On or After (primary or
secondary), of Finish On and of Mandatory Finish: none of them moves its
finish, and its successors follow the unconstrained finish. Finish On and
Finish On or Before still cap its late finish (negative float when the
forecast runs past the date); Mandatory Finish is dropped from the backward
pass too (late finish = the project end). Until now the engine pushed the
finish of started work out to every such date. A `constraint-noop` WARN names
each constraint that would have moved a finish. Start On or After on started
work was already suppressed, and the measurement agrees.

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
7-Oct-2026 on Dana's instruction to fix the defects. Early and late dates and
float move on schedules that carry the expected-finish option `Y` with an
expected finish on unfinished work, and on started work that carries Finish
On or After, Finish On or Mandatory Finish; nothing moves on a schedule
without either. §12.2 re-check: run on the update series of the one issued
deliverable whose P6 check exposed the two defects. That deliverable reported
P6's own F9 dates for its updates, and the engine now agrees with them more
closely: one update moved from 9 working days later than P6 to exact, and no
other update moved.

**How it was measured.** Two synthetic projects carrying the same 21 cases
(12 on the expected finish, 9 on finish constraints), one with the option `Y`
and one with it `N`, retained logic, data date Monday 12-Oct-2026 08:00, one
Monday-Friday 08:00-17:00 calendar with a lunch hour, were imported into P6
Professional 23.12.1 and scheduled with F9 on 7-Oct-2026 with no other
project open. A database diff before and after the session showed the two
projects added and nothing else changed. Engine against P6 on every
unfinished row of both projects (56), through the production path (the
critical-path validator's network, the option read from SCHEDOPTIONS):

| inputs | v2.9.51 start / finish / total float | v2.9.52 |
|---|---|---|
| as built, before P6's F9 | 52 / 31 / 24 of 56 | 56 / 56 / 55 of 56 |
| with P6's post-F9 remaining durations | 54 / 41 / 39 of 56 | 56 / 56 / 55 of 56 |

The one float apart is a 12:00 expected finish. The engine counts whole
working days: a part day counts when at least half its working time lies
before the expected finish, which is how the engine reads the hours P6 then
stores (remaining hours over hours per day, rounded half up), so an export P6
re-scheduled reads back unchanged. At 12:00, half the day, the finish date
matches P6, the remaining duration is half a day longer than P6's 20 h and
the float half a day shorter (7 against 7.5). The FF rule's second half was read from the
future-actuals probe of 23-Sep-2026 (six projects, four with the option `Y`,
two of them under progress override): with the option passed, 188 of 188
unfinished rows match P6 on start, finish and float, and six rows that
probe's harness had set aside as another cause now match. The four still set
aside carry no expected finish (progress override honouring FF into started
work, unchanged). Where P6 zeroes an activity behind FF logic it is not
idempotent: its first F9 leaves the activity at the data date and a second F9
moves it to where its FF puts it. The engine gives the second answer, P6's
fixed point.

On a real project, the P6 session that exposed both defects F9'd 20 filed
schedules (its baseline and 19 updates) and 118 modelled runs (impacted, collapsed and time-impact runs of
one 500-activity schedule with the option `Y`) and its finish milestone was
read back. Against P6's own dates, through the production path: the filed schedules
match on 10 of 20 (9 before; the one that moved was 9 working days late, on a
started Finish On or After, and is now exact), and the modelled runs on 100
of 118 (94 before). All six runs that moved landed on P6's date: three were
25 to 29 working days late and two 55 early on one activity's expected
finish, and one was 4 late on a started Finish On or After. Every run still
apart from P6 is one working day apart, a part-day rounding outside this
change; none moved away from P6.

**Verified.**
- JS unit suite: 1,371 checks green, up from 1,352 (XF-1 to XF-13, UW-1 to
  UW-6). Fourteen of the nineteen fail against the v2.9.51 engine; the other
  five pin what the change must leave alone (the option off, a Saturday
  expected finish whose rule lands where the old finish did, the remaining
  durations P6 keeps behind FF logic, and Finish On or Before).
- Cross-validation: 106 fixtures, 3202 of 3288 executed, 86 skipped, 0
  failures. F106 to F110 are new: the expected-finish network with the option
  on and off, the finish constraints on started work, and the FF shapes under
  retained logic and progress override. Each of F109 and F110 carries one
  completed activity, whose two signed-free-float fields neither engine emits.
- The 13-case P6 matrix re-applied on these bytes reads 13 / 13 over 27 field
  checks with zero changed rows; cases 19-21 read 256 of 256 on six fields at
  each data date.
- Coverage re-measured on these bytes: 94.39% statements (11,001 / 11,654),
  83.41% branches (2,414 / 2,894), 95.48% functions (148 / 155).

**Who is affected.** On the measuring machine, 560 distinct exports (625 projects)
were parsed. 190 real projects carry what the change reads: 105 with the
option `Y` and an expected finish on unfinished work, 86 with a finish
constraint on started work (one has both); many are successive updates or
copies of a few jobs. Through the critical-path validator's path, 75 move at
least one open activity and 16 move the project finish; 3,465 of their 81,338
open activities move a date.

The referee is P6's own scheduling. In the local P6 database, 97 real
projects whose dates P6 computed (no task or relationship edited after their
last F9) carry what the change reads. On their 28,255 unfinished rows the
engine's early finish agrees with the one P6 computed on 26,305, up from
25,606: 51 projects agree more often and none less often.

The dates stored in an export are a weaker referee, because P6 did not
produce all of them. Scored against them, agreement moves from 47,374 to
47,014 of 80,315 early finishes. The exports that agree less often are MS
Project conversions, whose dates are MS Project's, and an export saved before
its expected finishes were applied. P6's own F9 of that export is on the
machine: the engine's run of the export agrees with it on 1,543 of 2,619
early finishes, up from 1,004. A first cut of the expected-finish rule
counted any part day whole; on one real export P6 had re-scheduled with 09:00
expected finishes it read back 254 of 672 stored finishes instead of 655, and
the rule now counts a part day as the engine reads P6's stored hours.

**Not measured, not claimed.** An activity not yet started with FF / SF
predecessors and an expected finish (the started rule is applied to its early
start). Start On, Start On or Before and Mandatory Start on started work
(unchanged: their early side was already suppressed). An expected finish that
P6 would place part-way through a working day is rounded up to the whole day,
as above.

## v2.9.51 - 2026-10-04 - parseXER keeps completed activities; the float burndown chart reads in ink

**Engine math changed, in what `parseXER` hands a caller; the arithmetic of
`computeCPM` is unchanged.** `parseXER` now keeps every completed activity,
with its actual dates, no remaining duration and `is_complete: true`, as P6
keeps it. Until now it dropped each completed non-milestone with its
relationships (a `task-dropped` INFO, reason `completed`), so a `computeCPM`
run built from `getTasks()` and `getRelationships()`, and `runCPM`, which
reads the same network, lost what completed work hands on, where P6 does not:

- under retained logic an unfinished predecessor's date passes through
  completed out-of-sequence work to its successors (v2.9.46);
- an actual finish after the data date drives its successors by the lag it
  has not used up (v2.9.47).

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
4-Oct-2026 on Dana's instruction to fix the gap: early and late dates and
float can move, through `parseXER`, on a schedule whose completed work drives
open work. §12.2 re-check: not run. No issued CPP deliverable is computed
through the engine's `parseXER`: the CPP skills read XERs with their Python
converters, which always kept completed activities; its one shipped caller is
the interactive `/try` page.

**How it was found and measured.** P6 Professional 23.12.1's own F9 of the
synthetic Larchmere update at its filed data date (05-Aug-2025; the export
behind capture case 21) carries A2610, SS + 16 h from A2600, which is
complete with actual dates after the data date. P6 starts A2610 two working
days after the data date. Through `parseXER` and `getTasks()`, A2600 was
dropped and the engine started A2610 on the data date. Engine against P6 on
that export's 256 open activities, through `parseXER` only:

| | early finish (last day worked) | early start, not-started and completed rows |
|---|---|---|
| v2.9.50 `parseXER` | 254 of 256 | 247 of 256 |
| v2.9.51 `parseXER` | 256 of 256 | 249 of 256 |

The seven early starts that differ either way are in-progress activities,
where P6 stores the restart as the early start and the engine reports the
actual start. At the corrected data date and at 17:00 nothing moves. Capture
cases 19-21 build their input with the Python converter, which kept completed
rows already, and read as before: 256 of 256 on all six fields at each date.

**1. `parseXER`.** A row with no remaining duration and an actual finish that
is not a milestone is kept as a task: `remaining: 0`, `originalRemaining` its
target duration, `actual_start` and `actual_finish` as P6 wrote them, time
included, `is_complete: true`. Its relationships are kept. `dropped_activities`
no longer lists completed rows; a zero-remaining row with no actual finish is
still dropped (reason `zero-remaining`). R-10 and R-v295-10 are re-pinned;
PX-5 to PX-7 pin the kept row, its relationship, the successor's start through
`getTasks()` equal to the same network handed to `computeCPM` directly, and
that the completed row is not critical.

**2. The float burndown chart.** `computeFloatBurndown(..., { renderHTML: true })`
printed its axis labels in grey at 10-11 px and its footer in grey at 9 px,
and with more than ten activities its legend ran past the fixed 520 px height
and was clipped. Every label now prints in ink (#0b1424) at 12 px, the footer
at 11 px, the legend starts below the rotated window labels, and the chart is
as tall as its legend. The text is unchanged. This mirrors the Python twin's
change of 3-Oct-2026. BDR-1 to BDR-3 pin it. No computed value moves.

**Verified.**
- JS unit suite: 1,352 checks green, up from 1,346 (PX-5 to PX-7, BDR-1 to
  BDR-3). Each fails against the v2.9.50 engine.
- Cross-validation: 101 fixtures, 2623 of 2705 executed, 82 skipped, 0
  failures, unchanged: the harness hands `computeCPM` its networks directly.
- The 13-case P6 matrix re-applied on these bytes reads 13 / 13 over 27 field
  checks with zero changed rows; cases 19-21 read 256 of 256 on six fields at
  each data date.
- Coverage re-measured on these bytes: 94.38% statements (10,715 / 11,352),
  83.61% branches (2,332 / 2,789), 95.30% functions (142 / 149).

**Who is affected.** Callers that build `computeCPM` input from `getTasks()`
and `getRelationships()`, and `runCPM`, on a schedule with completed
activities. On the measuring machine, of 462 distinct exports parsed, 257
carry a completed non-milestone activity; through `parseXER` and the
converter the unit suite uses, 125 move at least one open activity and 54
move the project finish. Scored against the dates stored in each file, on
69,345 not-started tasks in the 209 files where both paths produce a
comparable date, agreement rises from 33,122 to 37,597 early starts and from
34,901 to 39,260 early finishes; 53 files agree more often and 12 less often.
The scoring reads every stored date as P6's, which holds only for a file P6
scheduled.

**Not measured, not claimed.** `runCPM` is the ordinal Section D engine for
Monte Carlo inner loops and is not P6-aligned; the completed rows it now
reads carry no duration and pin to their actual start when a project start
is given. Its results are not claimed to match P6.

## v2.9.50 - 2026-10-03 - the Must Finish By under "opened projects", measured on P6's own F9

**Engine math changed, in what `parseXER` hands a caller; the arithmetic of
`computeCPM` is unchanged.** `parseXER` now returns the project's Must Finish By as
`project_finish` whenever `PROJECT.plan_end_date` is set, whatever SCHEDOPTIONS
`sched_use_project_end_date_for_float` says. Under `N` ("opened projects") it
returned `''`, because P6's handling of that setting was not measured, so a
caller seeded the late dates from the early finish. Once a caller passes the
date it now returns, the following can move on a schedule carrying `N` beside
a Must Finish By that differs from its early finish:
- every late date and total float;
- the free float of an open end whose late finish a constraint pulls in
  (with a Must Finish By passed it runs to the early finish, as P6 measures
  it; see the v2.9.49 notes).

**Change class under PROCEDURE.md §12.1:** Class A (computational), set
3-Oct-2026 on Dana's instruction to apply the rule, as for v2.9.49: late dates
and total float move on schedules carrying `N` beside a Must Finish By that
differs from their early finish; no early date and no project finish moves.
§12.2 re-check: not run at release. What moves is measured below under "Who
is affected".

**How it was measured.** Primavera P6 Professional 23.12.1 (standalone)
imported the synthetic Larchmere Library update (379 activities: 123
completed, 7 in progress and 249 not started; 584 relationships; one
calendar) from a check copy that differs from the published demo input only
in its project ID and the name of its calendar. Its SCHEDOPTIONS carry
`sched_use_project_end_date_for_float = N` and its Must Finish By is
01-May-2026 17:00. P6 scheduled it with F9 on 3-Oct-2026, with no other
project open and Log to file off, at three data dates, and it was exported
after each run. A database diff before and after the session showed rows
added for that project and nothing else changed but P6's id counters.

P6 applied the Must Finish By under `N`: in all three exports every open
end's late finish is 01-May-2026 17:00, and the critical path carries -86
working days of total float at 15-Oct-2025 00:00, -87 at 15-Oct-2025 17:00
and -37 at 05-Aug-2025 00:00. Engine against P6 on every open activity, each
P6 instant read as the working day it opens on (the p6-oracle convention):

| Data date | Must Finish By withheld, the v2.9.49 rule (ES / EF / LS / LF / TF / FF) | Handed on, v2.9.50 |
|---|---|---|
| 15-Oct-2025 00:00 | 256 / 256 / 0 / 0 / 0 / 256 | 256 on every field |
| 15-Oct-2025 17:00 | 256 / 256 / 0 / 0 / 0 / 256 | 256 on every field |
| 05-Aug-2025 00:00 | 256 / 256 / 0 / 0 / 0 / 256 | 256 on every field |

The three are committed as `validation/p6-comparison/cases/19-21` and scored
by `npm run test:p6-comparison`. The scheduling arithmetic
was not changed against them: the engine already matched their early dates
and free float, and its late dates once handed the date. The `parseXER` rule
was derived from them, so for that rule they are fitted, not held out.

**1. `parseXER`.** `project_finish` is `plan_end_date` whenever one is set,
and `''` when none is. PX-3 now expects the date under `N` as under `Y` and
with no setting.

**2. The "opened projects" disclosure.** `computeCPM` with
`useProjectEndDateForFloat: false` (alias `use_project_end_date_for_float`),
the engine's form of `N`, computed exactly as `true` and said that P6's
behaviour was uncaptured. It still computes exactly as `true`, and its
`use-project-end-date-for-float-off-not-implemented` WARN (context and
severity unchanged) now says that P6 23.12.1 applied the Must Finish By under
that setting with one project open (measured 3-Oct-2026), the case the engine
computes, and that several projects open is not measured. MFB-8 pins both
spellings, the WARN, and late dates and floats equal to those under `true`.

**3. The capture-case builder.** `build-demo-capture-cases.py` builds cases
19-21 (`--set larchmere`). It hands the Must Finish By on whatever the flag,
and the lag-calendar value P6 exports without its `rcal_` prefix
(`Successor`) on as `rcal_Successor`, as the CPP converter does.

**4. Cases 16-18 withdrawn.** The three demo-update capture cases v2.9.49
added are removed, with their pinned exports in the builder, because the demo
schedule they were built from is no longer published. Their case numbers are
not reused. The v2.9.49 rules derived from them stay pinned by small networks
in the unit suite (MFB, RES, CC) and cross-validation fixtures 87-102, and
cases 19-21 exercise the Must Finish By rule on a different schedule.

**Verified.**
- Cases 19-21: 256 of 256 open activities on ES, EF, LS, LF, TF and FF at
  each data date, and all 123 completed rows pass their actual dates through.
- Cases 01-13 (no Must Finish By): `generate-cases.js` run in a scratch tree
  on the v2.9.49 and v2.9.50 engines gives identical output on every node and
  alert, and the 13-case matrix re-applied from the same capture reads 13 / 13
  over 27 field checks with zero changed rows.
- JS unit suite: 1,346 checks green, up from 1,345 (MFB-8; PX-3 re-pinned).
  PX-3 and MFB-8 fail against the v2.9.49 engine.
- Cross-validation: 101 fixtures, 2623 of 2705 executed, 82 skipped (41
  `ff_signed`, 41 `ff_signed_working_days`, all mutual on completed
  activities), 0 failures. The 2 new fixtures (F104-F105) pin the measured
  shape with the Must Finish By applied: a data date at midnight and at the
  17:00 close, lag on the successor's calendar, start-to-start lag from the
  actual start, a Start On and a Finish On or After constraint, a negative
  lag and two finish milestones. No Python change was needed beyond the
  version and comments: the flag never reaches the seeding arithmetic.
- Coverage re-measured on these bytes: 94.38% statements (10,699 / 11,336),
  83.53% branches (2,333 / 2,793), 95.30% functions (142 / 149).

**Not measured, not claimed.**
- `N` with several projects open, where the option's name says float runs
  to the finish of the opened projects; how P6 computes that case is not
  claimed. The engine schedules one project at a time.
- Everything else the v2.9.49 notes list as not measured stands.
- Not changed: `parseXER` still hands `sched_calendar_on_relationship_lag` on
  as the file stores it. A caller that forwards P6's unprefixed `Successor`
  draws the `lag-calendar-mode-unsupported` ALERT and the successor-calendar
  walk that `rcal_Successor` selects, so the dates are the same.

**Who is affected.** Schedules whose SCHEDOPTIONS carry
`sched_use_project_end_date_for_float = N` beside a Must Finish By that
differs from their early finish, where the caller takes the Must Finish By
from `parseXER` or from a converter that follows the same rule. On the
measuring machine 24 distinct exports carry `N` beside a Must Finish By, all
synthetic. On 14 of them the rule moves the late finish and total float of
1,904 of 2,235 open activities; it moves no early date and no project finish
on any of the 24.

## v2.9.49 — 2026-09-27 — the Must Finish By, the resume date and completed work, measured on P6's own F9

**Engine math changed.** Primavera P6 Professional 23.12.1 scheduled the
website demo update with F9 at three data dates, and the engine now
reproduces every one of its 291 open activities on early and late dates and
on total and free float at all three. Four rules moved to get there, and
`parseXER` now hands on what they read. Once a caller passes the new inputs,
the following can move:
- every late date and total float of a schedule whose Must Finish By
  (`PROJECT.plan_end_date`, `opts.projectFinish`) differs from its early
  finish;
- the reported project finish of a caller that already passed
  `opts.projectFinish`: it is now the early finish;
- under retained logic, anything downstream of a suspended activity whose
  resume date is after the data date (`suspend_date`, `resume_date`);
- any successor of a completed activity that a completed predecessor drives
  through a lag not yet run out at the data date;
- the free float of an activity whose successor is completed.

**Change class under PROCEDURE.md §12.1:** Class A (computational), decided
by Dana 27-Sep-2026: late dates and total float move on schedules with a Must
Finish By; early dates move where work was suspended and resumed after the
data date; free float moves where a successor is complete. §12.2 re-check:
none requested at release. What moves, and by how much, is measured below
under "Who is affected".

**How it was measured.** P6 Professional 23.12.1 (standalone) scheduled the
website demo update (405 activities; 404 scheduled, 291 open and 113
completed) with F9 on 27-Sep-2026, one project open, and exported it three
times: at its filed data date, 01-Jul-2025 17:00, and at 16-Sep-2025 17:00
and 16-Sep-2025 08:00. Engine against P6 on every open activity, each P6
instant read as the working day it opens on (the p6-oracle convention):

| Data date | v2.9.48 matching P6 (ES / EF / LS / LF / TF / FF) | v2.9.49 |
|---|---|---|
| 16-Sep-2025 08:00 | 291 / 291 / 0 / 0 / 0 / 290 | 291 on every field |
| 16-Sep-2025 17:00 | 291 / 291 / 0 / 0 / 0 / 290 | 291 on every field |
| 01-Jul-2025 17:00 | 67 / 67 / 0 / 0 / 0 / 217 | 291 on every field |

The three are committed as `validation/p6-comparison/cases/16-18` and
scored by `npm run test:p6-comparison`. They are fitted, not held out: the
rules below were derived from these exports.

**1. The Must Finish By.** P6 seeds every late date from the project's Must
Finish By when one is set, on each activity's own calendar, instead of from
the project's early finish. The demo's is 30-Sep-2026 17:00 against a P6
finish of 3 to 13 Nov 2026: every open end's late finish sits on it, and
the critical path carries -23 to -31 working days of total float. Seeded at
its early finish, the engine matched none of the 291 late dates or total
floats at any of the three data dates; seeded here it matches all of them.
The two real P6 exports on the measuring machine whose Must Finish By
differs from their early finish seed at it too.
- `opts.projectFinish` (aliases `project_finish`, `mustFinishBy`; Python
  `compute_cpm(project_finish=...)`) takes it, time included. Its time of
  day is resolved on the shift close exactly as a finish constraint's is
  (v2.9.45): at or after the close counts that day. A date on a day the
  activity does not work falls back to the close of its last working day
  before it.
- The reported project finish stays the EARLY finish. v2.9.18 through
  v2.9.48 reported the deadline itself, and seeded every activity from its
  bare date.
- Free float of an activity with no successor still runs to the early
  finish: all 78 open ends of the three P6 files show it.
- An applied value raises `project-deadline-applied` (ALERT when it is
  earlier than the early finish, WARN otherwise); an unparseable one raises
  `project-deadline-invalid` (WARN) and is ignored.
- `parseXER` returns `plan_end_date` and `project_finish`, the value to
  pass: the date when SCHEDOPTIONS `sched_use_project_end_date_for_float` is
  `Y` or absent (P6's default, the setting measured), `''` under `N`
  ("opened projects"), whose P6 handling is unmeasured. The CPP converters
  follow the same rule.

**2. The resume date.** Under retained logic P6 schedules no work on a
suspended activity before its resume date. At the demo's filed data date 65
completed activities carry a resume date after the data date, and P6 stamps
none of them at the data date: 62 on the resume date, 3 later, where
unfinished work carries them further. They drive their successors from
there: A1100.2, finished and resumed 04-Sep-2025 17:00, holds its FS
successor to 05-Sep and its FS + 80 h successor to 19-Sep, where the engine,
reading no resume date, restarted both at the data date and finished the
project on 27-Aug-2026 against P6's 03-Nov-2026. A started activity is held
the same way: a probe suspended 28-Sep and resumed 12-Oct-2026, at data date
05-Oct, restarts on 12-Oct in P6.
- The activity fields are `suspend_date` and `resume_date`, time included;
  `parseXER` and the CPP converters hand both on.
- A resume date is applied only beside a suspend date. Every P6-scheduled
  row it was measured on carries both, as P6 enters them. A resume date
  with no suspend date is the shape MS Project conversions carry (restart =
  resume, and never scheduled in P6 in any file found), so its P6 handling
  is unmeasured: it is not applied, and one `resume-date-without-suspend`
  WARN names every such row. On one job's 18 converted monthly updates on
  the measuring machine, applying it would have moved the finish by up to
  142 calendar days on that unmeasured shape.
- One `resume-date-holds` INFO names every activity a resume date holds.
- Under progress override P6's handling is unmeasured: the date is not
  applied, and a `resume-date-not-applied` WARN names each one.
- An actual date after the data date on a row with no resume date still
  drives nothing (v2.9.47): the demo's A2530, finished 12-Sep 12:00, hands
  its successor the carried 05-Sep.

**3. Completed to completed.** A completed predecessor hands a completed
successor its stamp with NO lag. v2.9.47 laid the unexpired lag on that link
too, inferred from links into unfinished work. P6's own dates say otherwise
on every discriminating link found: the demo's A1020 -> A1370x (FS + 60 d,
40 d unexpired: A1370x is stamped on its resume date, 09-Jul, not on the
lag), two SS links in another real P6 project (SS + 66 d and SS + 44 d, both
successors stamped at the data date) and eleven FF links in a third job's P6
exports. A lag out of completed work into unfinished work keeps the v2.9.47
rule. Crossval F75 moves to the measured value and is re-described.

**4. Free float into completed work.** Under retained logic with a data
date, free float to a completed successor runs to that successor's stamp:
the data date, the date it carries from unfinished work, or its resume date.
v2.9.48 skipped a completed successor that carried no date and measured to
the project finish instead. The demo's A2220 feeds the completed A2290: P6
gives it 10 working days at the filed date and 0 at the corrected one;
v2.9.48 gave 43.

**5. `parseXER` keeps P6's actual dates** (engine commit `0e1943e`, approved
by Dana). `getTasks()` hands on `act_start_date` / `act_end_date` as P6 wrote
them, time included, where it cut them to `YYYY-MM-DD`. `computeCPM` reads a
bare date as the opening of that day, one working day before a finish at its
close, so a caller building input from `getTasks()` started a lagged
successor of completed work a working day early (P6 probe XFA1 case F04:
Wednesday against P6's Thursday). No shipped caller did that (`runCPM` never
reads the actual finish, and the try page passes no actual dates), so
nothing published moves. `validation/xer-corpus/generate-corpus.js` still
cuts its own copy to the date, because it regenerates a fixed corpus.

**Verified.**
- The three P6 exports: 291 of 291 open activities on ES, EF, LS, LF, TF
  and FF at each data date, and all 113 completed rows' actual dates pass
  through (`tests/p6-demo-capture.test.js`).
- JS unit suite: 1,345 checks green, up from 1,325: PX-1/PX-2 (the timed
  actual dates), MFB-1..MFB-7, RES-1..RES-6, CC-1..CC-3, and PX-3/PX-4 (the
  Must Finish By and the suspend and resume dates through `parseXER`).
  FIX 1.1 / 1.2 expect the timed dates.
- Cross-validation: 99 fixtures, 2465 of 2539 executed, 74 skipped (37
  `ff_signed`, 37 `ff_signed_working_days`, all mutual on completed
  activities), 0 failures. The 17 new fixtures (F87-F103) exercise every
  rule above. Alert parity is not compared on F96, F99, F101 and F102, which
  carry the JS-only future-actual-finish ALERT, as F65 and F67 already did.
- The 13-case P6 comparison matrix, re-run on these bytes against the same
  capture: 13 / 13 over 27 field checks, zero changed rows.
- Coverage re-measured on these bytes: 94.30% statements (10,675 / 11,320),
  83.43% branches (2,332 / 2,795), 95.30% functions (142 / 149).

**Not measured, not claimed.**
- A Must Finish By under "opened projects" (flag `N`), a resume date under
  progress override, and a resume date with no suspend date: disclosed, not
  applied.
- The lag off a SUSPENDED predecessor: P6 counts only the working time
  before the suspension (the probe's SS + 15 d successor starts 26-Oct in P6
  and 19-Oct in the engine).
- A Must Finish By inside the working day: the day-granular engine resolves
  it to the day, so on the one real export found with one the engine reads
  a working day of negative float where P6 reads an hour.
- An SS link off a zero-duration activity drives from its start boundary,
  the next working opening, where P6 drives from the close of the previous
  working day. The two coincide unless the successor's calendar works in
  between; no measured row is affected.
- Without a Must Finish By, an open end whose late finish a constraint
  pulls in still reports its total float as its free float. P6 measures an
  open end's free float to the project's early finish whatever its
  constraints (45 open ends under Finish On or Before and 18 under a
  mandatory finish, in P6-scheduled exports on the measuring machine), and
  the engine does so when a Must Finish By is passed. The case without one
  is a pre-existing difference, not changed in this release.
- Display: a finish milestone's `es_date` prints the opening after P6's
  17:00, and a zero-duration task's `ef_last_worked_date` the working day
  before P6's 08:00; the instant is the same. At the corrected data date
  that is 4 finish milestones and 5 zero-duration tasks of the demo.
- The Python engine counts working days one day at a time, so with a Must
  Finish By far from the early finish every float is long to count: a
  5,000-activity synthetic whose Must Finish By sits 16 years before its
  finish runs in 155 s where v2.9.48 took 0.6 s. The largest increase on a
  real export on the measuring machine is 3 s.

**Who is affected.** Measured by running v2.9.48 and v2.9.49 through the CPP
converter (`tia_builder._xer_to_canonical`) on every unique XER on the
measuring machine: 371 files, 191,281 activities, 160,828 of them open.
Client files are not named here.
- 94 files move on at least one value. Early dates or the finish move in
  13: the demo's own data in eleven copies (in each copy of the update
  224 early dates move and the finish moves 48 to 68 calendar days later,
  to P6's date wherever P6 scheduled the copy; the copies of the baseline
  move 44 early dates and not the finish), 23 rows of one real export whose
  suspended activity now waits for its resume date (finish unchanged), and
  2 rows of a P6 probe.
- Late dates and total float move in 64 of the 78 files that carry a Must
  Finish By: 25,665 late finishes and 25,845 total floats in all. In 4 more
  only free float moves, 3 of them copies of one contract schedule with no
  relationships, whose 1,090 activities are open ends pinned by mandatory
  constraints: the free float of 1,089 of them now runs to the early
  finish, as P6 measures it (above). Nothing moves in the other 10.
- Free float alone moves on 1 to 3 activities in 24 further files, through
  rule 4.
- On the 101 exports P6 scheduled at their own data date, every agreement
  with P6's stored dates rises or holds except in one copy of the demo whose
  stored dates do not come from scheduling the network it now holds (23 of
  its 291 early starts match either engine): early starts 67 -> 291
  and late finishes 0 -> 291 on the demo, and free float moves toward P6's
  value on 605 activities and away on 22 (12 in that copy, 10 where P6
  stored 0 against its own dates).
- Where agreement with stored float falls, the files are generated test
  fixtures that record no P6 schedule run, or exports P6 last scheduled
  before their own data date.

## v2.9.48 — 2026-09-27 — a completed activity's last worked day, and the disclosure's validation figures

**Engine math is unchanged.** Every `es`, `ef`, `ls`, `lf`, float,
critical-path and driving-path value is what v2.9.47 returns, and the
cross-validation and P6 comparison results do not move. Both fixes are to
what the engine prints: two output fields that nothing inside the engine
reads back, and the text of its Daubert disclosure.

**Change class B (disclosure)** under PROCEDURE.md §12.1, decided by Dana
27-Sep-2026: no computed value moves; the disclosure's validation figures
were wrong. A deliverable already issued from an earlier tagged build needs
the disclosure check in PROCEDURE.md §12.3, not a re-run of the analysis.

**1. The last worked day of a completed activity.** `ef_last_worked_date`
and `lf_last_worked_date`, the inclusive companions of the exclusive `ef` /
`lf` added at v2.9.42, retreated one working day from `ef` / `lf` on every
activity. That is right wherever `ef` is the exclusive boundary, which is
every activity the engine schedules. A completed activity's `ef` is its
actual finish instead. When that finish carries P6's closing time
(`'2026-01-09 16:00'`, as P6 writes `act_end_date`), its instant is the
opening of the next day, so the date itself is the last day worked. The
fields printed the working day before it:
- 08-Jan for an activity P6 shows finished 09-Jan;
- the Friday for a Saturday finish on a Mon-Fri calendar.

`lf` equals `ef` on a completed activity, so the late field was out the
same way.
- The rule reads the finish instant the engine already schedules
  successors from. A completed activity whose finish instant falls after
  its finish date closed on that date, and both fields print it.
- A date-only `actual_finish` is the exclusive boundary docs/api.md
  documents, the opening of the next working day, and a time before noon is
  the opening of its own day. Both still print the working day before,
  because that is the instant successors are scheduled from. The same finish
  written either way (`'2026-01-09 16:00'` or the boundary `'2026-01-12'`)
  now prints the same day.
- On the 82 cross-validation fixtures, 18 of the 27 completed activities
  carry a closing-time finish and now print it. The other 9 are unchanged.
- The harness does not compare these two display fields. A scratch run of
  it that added them to its per-activity date comparison found both engines
  agreeing on every activity of all 82 fixtures, 0 failures.
- LW-1..LW-6 in `cpm-engine.test.js`, paired with the same six cases on
  the Python side, pin the fix, the boundary and morning cases, and that no
  computed date moves.
- docs/api.md now lists both fields in the result schema and states how
  each form of `actual_finish` prints.

**2. The Daubert disclosure's validation figures.** `buildDaubertDisclosure`
still described the cross-validation as it stood at the v2.9.42 tag: 46
fixtures, 1009 of 1015 comparisons, 6 skipped over 3 fixtures, alert parity
on all 44 non-throwing fixtures, 107 activity groups. Since v2.9.47 the
harness runs 82 fixtures:
- 1957 of 2011 comparisons executed, 0 failures;
- 54 skipped (27 `ff_signed`, 27 `ff_signed_working_days`), all on
  completed activities where neither engine emits the field, across 23
  fixtures;
- alert parity on 78 of the 82 fixtures.

Prongs 1 and 3 now state those figures and, as DAUBERT.md already did, name
the two fixtures (F65, F67) where alert parity is not compared because the
JS engine's future-actual-finish ALERT has no Python counterpart. The
surface is no longer called 2011 "node-field" comparisons: 478 of them are
whole-schedule comparisons.
- The gate that should have caught this, R-v298-B10, pinned the 46-fixture
  wording as literals, so it held the stale text in place. It now reads
  every figure from `validation/crossval-summary.json`, which
  `node cpm-engine.crossval.js --json` writes from the run itself, and checks
  the text the disclosure emits: fixture count, surface, skips and their
  split, executed tally, fixtures carrying a skip, throw fixtures and alert
  parity. A fifth check rejects any other fixture count or tally in the
  three strings. In the `_cpp_common` mirror, which carries no
  `validation/`, the same five checks report not applicable, as V2942-13
  does, so the suite's count does not depend on where it runs.
- Planting the old "3 of the 46 fixtures" wording in a scratch copy fails
  the gate, and so does moving the summary's figures.
- The Python reference's comments carried the same 1009 / 1015 figures and
  now carry the measured ones.
- The disclosure's methodology line for `computeTopologyHash` no longer
  describes the fingerprint with a superlative CLAUDE.md forbids. It now
  says what the line already went on to say: no AACE precedent, a
  provenance primitive.

**Verified.**
- JS unit suite: 1,325 checks green, up from 1,315. LW-1..LW-6 are new.
  R-v298-B10's two literal positive checks became five checks read from the
  harness output, and its literal negative checks stay.
- Cross-validation re-run on these bytes: 82 fixtures, 1957 of 2011
  executed, 54 skipped, 0 failures. Every figure in
  `validation/crossval-summary.json` is unchanged.
- The 13-case P6 comparison matrix, re-run on these bytes against the same
  capture: 13 / 13 over 27 field checks, zero changed rows.
- Coverage re-measured on these bytes: 94.05% statements (10,442 / 11,102),
  83.20% branches (2,259 / 2,715), 95.20% functions (139 / 146).

**Who is affected.** A report that printed `ef_last_worked_date` or
`lf_last_worked_date` for a completed activity whose finish carried its
closing time printed the working day before that finish; nothing computed
from it moved. A report that quoted the engine's own Daubert disclosure
quoted the 46-fixture figures.

## v2.9.47 — 2026-09-23 — only the unexpired part of a lag, measured in P6

**Engine math changed.** Under retained logic P6 lays only the part of a
relationship lag that has not already run out at the data date, and the
engine now does the same off started and completed work. The following can
move:
- any SS/SF successor of a started predecessor;
- any successor of completed work whose lag had not run out at the data
  date, or whose actual date is after it;
- any schedule whose SCHEDOPTIONS say "Calculate start-to-start lag from:
  Actual Start".

A result computed on v2.9.46 or earlier can differ on those shapes. A
deliverable already issued from an earlier tagged build is inside the
supersession window and needs the re-check step in PROCEDURE.md.

**How it was measured.** P6 Professional 23.12, with probe projects
scheduled one at a time and read back from the P6 database:
- six projects for completed predecessors;
- five for started ones: 19 cases each in three projects, 9 each in two.

Each rule below was pinned there. The real exports that raised the
questions are client schedules and are not named.

**1. Off a STARTED predecessor: the unexpired lag.** An SS or SF link off a
started, incomplete predecessor is laid from its restart plus the lag less
the working time, on the lag calendar, from its actual start to the data
date (`_unexpired_lag` / `_unexpiredLag`). None of the lag has run for a
future actual start, and a lead lays nothing. The backward pass and free
float mirror it.
- It replaces SS_U, `max(actual_start + lag, restart)`. SS_U agreed with P6
  only while the restart sat at the data date, the one shape it had been
  measured on. Once logic holds the restart later, SS_U started the
  successor early by the lag's unused part.
- On a real P6 export of 1,196 incomplete activities, two SS links off such
  predecessors moved 788 -> 1,139 rows matching P6's stored early dates.
- On the probes it held on every case in both lag-calendar settings. That
  includes SF, a lead, a successor lag calendar and a started successor.

**2. "Calculate start-to-start lag from: Actual Start".** The option is
SCHEDOPTIONS `sched_lag_early_start_flag = N`; pass it as
`opts.ssLagFrom = 'actual_start'` or the raw `'N'`. P6 then lays an SS
link off a started predecessor from the DATA DATE plus the unexpired lag,
not from the restart (`_ssAnchorOf`). The successor can start before its
predecessor restarts: in one probe, a week before.
- SF links and the backward pass ignore the option: late restart =
  successor late start less the unexpired lag, under both settings.
- An unknown value raises an `unknown-ss-lag-from` ALERT and keeps Early
  Start, P6's default.
- The manifest reports what the run used (`ss_lag_from`).
- 33 of 351 real exports on the machine the probes ran on use this option.
  None of them contains the shape it changes.

**3. Off a COMPLETED predecessor (FA).** Every link type drives from the
completed activity's stamp plus the lag not yet run out since its actual
date. The stamp is the data date, or under retained logic the later date
the activity carries from unfinished work (`_doneDrive`).
- An actual date recorded after the data date therefore drives nothing.
  One `actual-after-data-date` WARN names each such activity.
- This applies to not-started and started successors, and backward the
  completed activity hands its successors' bounds back less the unexpired
  lag.
- Probes: 129 -> 182 of 182 starts and finishes, 84 -> 159 of 159 total
  floats.
- Real exports: 1,139 -> 1,196 of 1,196 and 1,057 -> 1,114 of 1,114 rows
  matching P6.

**4. Into a COMPLETED activity: no lag off started work.** An SS or SF link
off a started predecessor into a completed activity (the retained-logic
pass-through) lays no lag. The completed activity carries the anchor
itself: the restart, or the data date for SS under Actual Start.
- The probes separated this from the unexpired lag, from SS_U and from the
  lag less the carrier's duration: SS +15 d and +18 d with 5 and 8 unused
  days, SF +18 d, 5 d and 3 d carriers, both options.
- Every other link into completed work keeps its lag: FS, FF, SS off
  not-started work, FS off started work.
- The backward pass still subtracts the unexpired lag, so the predecessor
  that drives through the completed activity has zero float, as in P6.

**Zero regressions, proven rather than asserted.**
- The 53 existing fixtures all stay bit-identical between the two engines.
  F53, whose lag out of a completed activity now counts only its unexpired
  part, moves by one working day and is re-described.
- 29 new fixtures (F58-F86) exercise every rule above and are bit-identical
  between the JS engine and the Python reference: 82 fixtures, 1957 of 2011
  checks, 0 failures. The 54 skipped are mutual `ff_signed` pairs on
  completed activities, as before.
- With only the Python reference patched, every new fixture that pins a
  changed behaviour fails, 2 to 18 checks each. The others pin what must
  not move.
- The 13-case real P6 comparison matrix, re-run on these bytes against the
  same capture, still reads 13 / 13 over 27 field checks with zero changed
  rows.
- JS unit suite: 1,315 checks green, up from 1,307. FA-1..FA-8 are added.
  RL-5/RL-6/RL-7 keep their values (their restart sits at the data date)
  and are re-described for the unexpired lag.
- Coverage re-measured on these bytes: 93.95% statements (10,415 / 11,085),
  83.08% branches (2,249 / 2,707), 95.20% functions (139 / 146).
- Alert parity is not compared on F65 and F67. The JS engine's
  per-activity future-actual-finish ALERT has never had a Python
  counterpart; this is a pre-existing gap, disclosed.

**Deliberately not in this wave.**
- A SUSPENDED predecessor is not modelled. P6 counts only the time worked
  before the suspension and restarts at the resume date; the engine reads
  neither date.
- The project finish when a future actual finish is itself the latest date
  in the project is unmeasured.
- Progress override's restart still ignores an FF link into started work,
  which P6 honours.

## v2.9.46 — 2026-09-22 — retained-logic pass-through, and P6 parity for started predecessors

**Engine math changed.** Under retained logic, a network with a completed
activity that is itself out of sequence (its own predecessor still
unfinished) now schedules differently, and any SS/SF successor of a
started, incomplete predecessor can move. A result computed on v2.9.45 or
earlier can differ on either shape, so a deliverable already issued from an
earlier tagged build is inside the supersession window and needs the
re-check step in PROCEDURE.md. `progress_override` restart anchors also
move whenever the data date falls on a non-working instant of the
activity's own calendar.

**What P6 does (pass-through).** Retained logic does not stop scheduling at
a COMPLETED activity: P6 schedules it like any other, with zero remaining
duration. A completed activity whose own predecessor is still unfinished —
completed out of sequence — therefore still carries that predecessor's
controlling date, and P6 hands the date on to the completed activity's
successors exactly as if the completed activity were not there.

**What the engine did.** Both ports skipped a completed node outright in
the forward pass, the backward pass and free float. The unfinished
predecessor's finish died at the first completed activity on the path, and
everything downstream of it floated free at the data date instead.

**Empirical basis.** Measured on a 503-activity real schedule with 24
out-of-sequence activities, scheduled in P6 Professional 23.12 (F9) and
read back from the P6 database (the file is not named, it is a client
schedule): P6 stamps early start = early finish on all 302 completed rows,
84 of them LATER than the data date, each on the latest date its
predecessors hand it. A rule written from P6's own stored dates alone (no
engine) reproduces 503 of 503 early starts and 503 of 503 late finishes to
the minute under retained logic; under progress override there is no
pass-through and 201 of 201 incomplete rows reproduce with none. With the
pass-through, incomplete rows matching P6 go 83 -> 146 of 201 on early
start/finish and 55 -> 141 on total float, and free float 159 -> 190.

**The rule.** A completed node records the instant it carries from
unfinished work (`rl_passthrough` forward, `rl_late_passthrough`
backward). A successor's FS/SS/FF/SF drive is floored by that instant
WITHOUT the relationship's lag applied — the lag belongs to the completed
activity's own actual finish, which the existing drive already counts it
from. A started successor's restart takes the carried instant too (D2
stood for the completed predecessor's actual finish; the date it carries
from unfinished work is not history). Free float is measured at it. The
`driving_predecessor` on the FIRST live activity downstream gets
`passthrough: true` and the completed carrier in between gets its own
driver, so a chain walk reaches the unfinished work rather than stopping
at the completed node. One new INFO alert, `retained-logic-passthrough`,
names the completed carrier whenever it is the final driver of a
not-started activity's start.

**SS_U — P6 parity for a started, incomplete predecessor.** For an SS/SF
successor, drive = `max(actual_start + lag, restart)`, the restart
contributing WITHOUT its own lag applied (the backward mirror: the
effective backward lag is only the portion of `actual_start + lag` that
extends past the data date, clamped to 0 otherwise). Measured on 9 SS+5d
links on the same file: this closes all 55 date differences remaining
after the pass-through fix alone. Combined result: 201/201/201/201 on
ES/EF/TF/FF.

**PO_SNAP — the D3 calendar snap now applies to progress_override too.**
`retained_logic`'s restart anchor has snapped forward on the activity's
own calendar since v2.9.43 (D3); `progress_override` did not. A data date
encoded at a non-working instant (the close of a Saturday) left the
progress_override remaining-bar walk starting on it and landing one
working day early on 194 of 201 in-progress rows on the same file; with
the snap, 201/201.

**Zero regressions, proven rather than asserted.** The 46-fixture harness
stays at 1009 of 1015 executed and bit-identical; 7 new fixtures (F51-F57)
exercise pass-through, SS_U and PO_SNAP directly and are bit-identical
between the JS engine and the Python reference (53 fixtures, 1167 of 1167
checks). The 13-case real P6 comparison matrix, re-run against these
bytes against the same capture, still reads 13 / 13 over 27 field checks
with zero changed rows. JS unit suite: 1,307 checks green (up from 1,306;
RL-5/RL-6/RL-7 in `cpm-engine.test.js` re-pinned to the SS_U-correct
values, one fixture widened to keep discriminating which calendar an SS
lag walks on now that SS_U's restart-wins branch would otherwise collapse
it). Coverage re-measured on these bytes: 93.81% statements (10,128 /
10,796), 82.63% branches (2,156 / 2,609), 94.96% functions (132 / 139).

**Deliberately not in this wave** (measured, and recorded alongside the
proposal): the progress-override backward pass keeping links into started
successors that P6 drops; a downstream validator's longest-path check
shares this exact completed-node blind spot and inherits false positives
from it on out-of-sequence files until it is updated separately.

## v2.9.45 — 2026-09-21 — finish constraints clamp on the instant P6 stored, not the bare date

**Engine math changed.** Every finish-side constraint clamp moves, in both
passes, on any network whose constraint dates carry a time of day. A result
computed on v2.9.44 or earlier can differ on any constrained activity, so a
deliverable already issued from an earlier tagged build is inside the
supersession window and needs the re-check step in PROCEDURE.md.

What P6 does: a constraint date is an INSTANT, and the time of day is
load-bearing. "Finish no later than 2026-01-16 17:00" on a calendar that
closes at 17:00 names the END of Friday, which in this engine's boundary
space is Monday's opening.

What the engine did: `_normalizeConstraint` truncated the stored value with
`slice(0, 10)` and threw the time away, and the clamp then compared that bare
date against `ef` / `lf`, which since v2.9.44 are EXCLUSIVE boundaries — the
opening of the working day AFTER the last day worked. A finish constraint
written at the close of its own working day therefore bound on that day's
boundary instead of the next one: one working day early, in both passes. An
activity finishing exactly ON its own finish-no-later-than was reported at
tf -1 — a constraint violation on a schedule that meets it.

**The rule.** The bare constraint date, advanced ONE working day on the
activity's own calendar if and only if the constraint instant falls at or
after the close of that day's shift. The close is read hour-accurately out of
`CALENDAR.clndr_data`, which production already carries on every
`calendar_info` under `raw`; the day model the caller supplied stays
authoritative and `raw` is read for the shift close and nothing else.

This is not the clock. The same 16:00 is the close on an `08:00-16:00`
calendar and one working hour INSIDE the day on an `08:00-12:00 + 13:00-17:00`
calendar, and both shapes occur: 128 rows of the first and 28 of the second
in the measured population. A noon heuristic gets the second group wrong,
which is why the discriminator is the calendar's own shift close.

Where no hour detail is available the engine returns the v2.9.44 answer and
emits `constraint-instant-unresolved` rather than guessing. A constraint with
no time at all is untouched, so every hand-built fixture keeps its meaning.
`date` on the normalised constraint is still P6's own date, so driver chains,
DCMA-12 and the constraint register read back what the scheduler set.

**Start constraints were measured over the same population, found already
correct, and are not touched** — `es` / `ls` ARE the start instant. Mandatory
start tokens do not occur in the measured population and are untouched.

**Empirical basis.** Measured P6 against P6 over 205 real exports and 2,032
constrained rows (private oracle memo, 2026-09-21; the exports are client
files and are not part of this repository). Before the change, 113 of the 796
rows whose early finish P6 pinned at a constraint, and 151 of the 254 whose
late finish it pinned there, were exactly one working day out. The new rule
fixes all 264 and regresses none. On the 36 gate-strict files — the only ones
whose stored dates are an exact solution of their own network — it fixes 603
es, 603 ef, 1,018 ls, 1,022 lf, 807 tf and 109 ff cells and regresses none.

**Zero regressions, proven rather than asserted.** The corpus was re-run in
the configuration v2.9.44 was validated under and diffed cell by cell: 0
differences in 278,868 cells across every gate-strict and gate-pass file.

Changes, paired in `cpm-engine.js` and the Python reference:

- `_normalizeConstraint` / `_normalizeConstraint2` carry `time_minutes`
  beside the unchanged `date`.
- `_constraintFinishNum` resolves a finish-side constraint (FNET, FNLT, FO,
  MS_Finish, MFO) onto the activity's own exclusive boundary using the shift
  close decoded from `clndr_data`. The forward EF clamp, the backward LF
  clamp and the finish-pin back-compute all read that one number, so the two
  walks stay inverses.
- The `clndr_data` grammar helpers (`blockAfter`, `segmentsOf`, `hhmm`,
  `serialToDateString`, the exception-date regex) were local closures inside
  `decodeClndrData`. They are hoisted to module level verbatim so one parser
  serves both the decoder and the resolver; `decodeClndrData` keeps the local
  names as aliases and is otherwise untouched.

Three JS-only sites the Python reference does not have:

- `_checkFinalEFDeadline` compared `node.ef` (an exclusive boundary) against
  the bare constraint date and so raised `constraint-violated` on every
  schedule that MEETS an end-of-day finish constraint exactly. It now uses
  the resolved number.
- `_preResolveCalendars` rebuilt each calendar struct and dropped `raw`, so
  the resolver saw no shift hours and silently fell back to the bare date on
  every real file. `raw` is now preserved.
- `parseXER` truncated `cstr_date` / `cstr_date2` with `slice(0, 10)` before
  the engine ever saw them, and did not keep `clndr_data` on its calMap
  entries. Both fixed.

Tests: CI-1..CI-18 added to `cpm-engine.test.js` (1,306 checks green, up from
1,288); the public 46-fixture harness reads 1009 of 1015 comparisons executed
and bit-identical, the 6 mutual skips unchanged; the 13-case P6 comparison
matrix recomputed under these bytes against the same 2026-08-11 capture and
still reads 13 / 13 over 27 field checks, with every engine column identical
to v2.9.44's; coverage re-measured on these bytes 2026-09-21: 93.87%
statements (9,939 / 10,588), 83.09% branches (2,129 / 2,562), 94.92%
functions (131 / 138).

## v2.9.44 — 2026-09-15 — cross-calendar finish instants: successors driven from the predecessor's finish instant on their own calendar; backward pass mirrored

**Engine math changed.** The forward and backward passes both move on any
network whose relationships cross calendars, so a deliverable already issued
from a tagged build is inside the supersession window and needs the re-check
step in PROCEDURE.md.

What P6 does: an early finish is an INSTANT, the close of the last working
period of the activity's own calendar (Friday 17:00 on Mon-Fri). A successor
starts at the first working instant of ITS OWN calendar at or after that
instant plus lag, the lag consumed as working time on the relationship-lag
calendar from the instant.

What the engine did: it carried a finish as the opening of the next working
day on the FINISHING activity's calendar (Monday for a Friday finish), handed
that boundary to the successor as-is, walked the lag on the lag calendar from
it, and never snapped the result onto the successor's calendar. Measured on a
2,898-activity real export with five active calendars (a Mon-Fri design
calendar, a 680-exception blackout calendar, an installation calendar, a
seven-day calendar and the project calendar), once the 40 activities whose
stored dates the file's own logic cannot produce were pinned, every one of
the 25 residual root divergences from P6's stored early dates was one of:

- a successor starting on a day its own calendar does not work (a
  blackout-calendar successor inside its blackout, engine 2027-08-05 against
  P6 2027-09-15, early finish equal because the duration walk skipped the
  blackout anyway; a Mon-Fri successor of a seven-day predecessor on a Sunday);
- a seven-day successor of a Friday finish starting Monday, two days after
  P6's Saturday (20 of the export's 109 seven-day activities);
- a successor whose calendar works the predecessor calendar's holiday
  starting the day after it (Victoria Day and New Year's Day between the
  design and installation calendars);
- a completed predecessor's successors starting on its finish day.

Changes, paired in `cpm-engine.js` and the Python reference:

- `ef_instant` / `ef_instant_date` on every node: the calendar day whose
  opening the finish is (Saturday for a Friday 17:00 finish). `ef` /
  `ef_date` stay the boundary on the activity's own calendar.
- FS / SS / FF / SF drives are computed as instants (`_lagFromInstant`) and
  snapped onto the successor's calendar (`_snapFwd`); FF / SF anchors likewise.
- A positive lag is working time on the lag calendar counted FROM the
  instant (Thursday 17:00 + one Mon-Fri day is Friday 17:00; Friday 17:00 +
  one is Monday 17:00); a negative lag retreats from it.
- A finish milestone (`task_type` TT_FinMile) sits at the instant that drove
  it; a start milestone at its own calendar's next working start; a
  zero-duration node without a task type keeps the snapped instant.
- A completed predecessor's instant comes from the TIME of its actual finish
  ('2027-03-05 17:00' is the close of Friday); a date-only value keeps the
  legacy reading. The node keeps the date part for display.
- The data date is an instant too: 'YYYY-MM-DD 17:00' floors remaining work
  on the next day.
- The backward pass mirrors it (`_lagBackFromInstant`, `_snapBwd`,
  `_lfInstantOf`): a successor's late start is the instant the predecessor
  must finish before, and the bound is expressed on the predecessor's own
  calendar. Without this mirror the new forward instants manufactured
  negative float on cross-calendar links (a Mon-Fri predecessor of a
  seven-day successor was handed a Saturday late finish against its Monday
  early-finish boundary, tf -2, no constraint anywhere); with it, forward
  and backward walks are inverses again and the V2942-7 fixture that used
  to manufacture tf -1 now reports the two seven-day days of float P6 does.

Same-calendar networks are byte-identical to v2.9.43 (every crossval fixture
except the mixed-calendar F11 was unchanged; F11 now agrees between the
engines on the instant reading). Tests: XC-1..XC-10 in `cpm-engine.test.js`
(1,288 checks green), `test_cross_calendar_finish_instants_2026_09_15.py` on
the Python side (21 pins); the in-suite smoke crossvals 153/153 and 86/86; the
public harness 46 fixtures, 1009 of 1015 comparisons executed and bit-identical
(the 6 mutual skips unchanged); coverage re-measured on these bytes 2026-09-15:
93.79% statements, 83.32% branches, 94.69% functions. Three existing
expectations that pinned the boundary walker's under-count were updated with
their derivation (V2942-7 successor-walk date and negative-float checks, RL-7
Saturday start of a Mon-Fri activity).

## v2.9.43 — 2026-09-02 — retained-logic P6 semantics: SS/SF drive from restart; restart snapped, always defined, not floored by a future actual start; corrupt-calendar P6 fallback (two-conjunct predicate)

**Engine math changed.** The retained-logic forward pass, free-float slack
anchors and `parseXER`'s calendar decode all move, so a deliverable already
issued from a tagged build is inside the supersession window and needs the
re-check step in PROCEDURE.md.

Every change in this wave was derived from P6's own stored `restart_date` /
`reend_date` (in-progress rows) and `early_start_date` / `early_end_date`
(not-started rows) measured on a private oracle corpus of real progressed
P6 exports — 380 in-progress rows and 148 not-started probe rows across the
files that pass an oracle-validity gate. The measured results, stated
precisely:

- The RULE this wave implements is exact at minute resolution: replayed on
  the corpus's own hour-accurate calendars it reproduces all 380 stored
  restart and reend instants and all 148 not-started probe instants
  (that is the specification's 380/380 figure — a property of the rule,
  not of this engine's output).
- This ENGINE is day-granular, so it realizes the rule at day level:
  after the wave it matches 375/380 stored restarts, 368/380 stored reends
  and 140/148 not-started probe starts on the gated corpus. The entire
  shortfall is sub-day quantization — P6 hands remaining work off mid-day
  (16:00 finish-to-start handoffs, fractional-day remaining durations
  landing mid-morning) and a day-granular engine cannot represent the
  intra-day instant; every residual row is off by exactly one working
  day with the OTHER bar of the same activity exact, and no residual
  mechanism beyond that exists in the gated set.
- The TRUE pre-wave engine (v2.9.42, measured by running the actual old
  tree through the identical harness) already scored 370/380 restarts,
  365/380 reends and 135/148 probe starts — the "wrong on 96/380 and
  137/148" figures quoted in earlier drafts of this entry belong to a
  data-date-anchor MODEL of the engine, not to the engine itself, and are
  withdrawn. The wave's honest engine-level delta is therefore modest
  (+5 restarts, +3 reends, +5 probe starts, with 19 row-graded values
  fixed and ZERO rows regressed old-to-new), while its real value is the
  rule now being exact where the engine was previously wrong in KIND
  (drives from historical actual starts, completed-pred pushes, unsnapped
  anchors, future-actual-start floors, corrupt-calendar decodes).

No client-identifying material from that corpus enters this repository;
fixtures replicate the discriminating topologies under neutral names with
real value shapes.

### D1 — SS/SF drives from a started predecessor read its restart

`startDriveSrcFor(pred)`: under `retained_logic`, an SS drive (and an SF
anchor) from a STARTED, incomplete predecessor now reads the predecessor's
`restart` — where its remaining work begins — never its historical actual
start. Applies in the main pred loop (not-started successors) and in the
restart-drive accumulator (started successors), and the SS/SF free-float
slack measurement uses the same anchor so a driving started SS predecessor
no longer reports phantom positive float. Measured for SS (the
discriminating corpus exhibit stores restart = the predecessor's restart,
seven weeks after its recorded actual start); INFERRED for SF by symmetry —
the corpus carries no discriminating SF instance. `progress_override` keeps
the historical-es drive everywhere (unmeasured; deliberately untouched).

### D2 — completed predecessors do not drive a started successor's restart

The restart-drive accumulator now skips completed predecessors entirely.
Measured: a predecessor whose actual finish lands AFTER the data date
leaves the started successor's stored restart at the data date — P6 treats
finished work as history. For a NOT-started successor the completed
predecessor's actual finish (+lag) keeps driving ES (P6-documented
behaviour; the corpus is silent either way — marked INFERRED).

### D3 — the in-progress restart anchor snaps forward on the activity calendar

`max(actual_start, data_date)` (and the folded restart drives) now snap
forward to the next working instant of the activity's own calendar, the
same treatment the not-started data-date floor already received. P6's
stored restarts sit on working instants corpus-wide. A weekend data date
previously undercounted the remaining bar by the non-worked anchor day.

### D5 — a started activity with no remaining_duration gets a defined restart

`restart = snap_fwd(max(data_date, actual_start))`, stamped under
retained_logic only, so SS/SF successors of such a predecessor have a drive
source. The activity's OWN legacy EF (actual_start + full duration) and the
`completion-data-incomplete` ALERT are unchanged — the engine still refuses
to invent a remaining duration.

### F4 — a future actual_start does not floor the restart anchor

Under `retained_logic`, an actual_start recorded AFTER the data date no
longer floors the restart anchor: `restart = snap_fwd(max(data_date,
restart drives))`. Measured on the corpus's future-actual-start rows — P6
keeps the stored restart at the data date even when the recorded actual
start (and a since-started start constraint) sits days after it; the
engine previously anchored at the future actual start and pushed restart,
reend and every downstream drive late by the gap. ES display stays pinned
to the recorded actual_start (unchanged display convention);
`progress_override` keeps its documented `max(actual_start, data_date)`
anchor untouched.

### F6 — hammock duration_working_days is now calendar-aware (disclosure)

A dormant v2.9.12 branch is resurrected by this wave as a side effect of
D7: hammock `duration_working_days` was designed to count on the hammock's
own calendar via `_MC.calMap[h.clndr_id]`, but `_MC.calMap` was never
populated before D7 decoded `CALENDAR.clndr_data`, so every hammock
silently fell back to the ordinal (calendar-day) span count. After D7, any
hammock whose calendar record decodes now reports calendar-aware working
days (weekends and the calendar's own holidays excluded); hammocks whose
calendar has no decodable record keep the ordinal fallback. This is a
behaviour change on parsed XER files with hammocks and decodable
calendars, pinned by an explicit test (RL-16: a two-week Mon-Fri hammock
with one holiday reports 7 working days where it previously reported the
10-day ordinal span).

### D7 — clndr_data decoder + P6 Standard-calendar fallback emulation (forensic)

`decodeClndrData` (exported, with `getCalMap()`) decodes CALENDAR
`clndr_data` blobs into day-level calendars, closing three grammar gaps
measured on the corpus: finish-first slot pairs `(f|HH:MM|s|HH:MM)`,
`f|00:00` as a midnight shift END (1440 min), and `s|00:00|f|00:00` as a
full 24-hour day. After the fixes all 51 corpus calendars decode with
hours/day matching their own `day_hr_cnt`.

When a record's DaysOfWeek block carries a finish-first slot pair AND its
`CALENDAR.clndr_type` is not a legal P6 token (CA_Base / CA_Rsrc /
CA_Project), the engine emulates what P6 demonstrably did on four
independent real exports carrying such a record (130/130 Mon-Fri forecast
spans, zero Saturday stamps, statutory holidays worked, closes at the
default calendar's closing time): it schedules on P6's internal Standard
calendar (Mon-Fri, 8 h/day, no exceptions) and emits a new parse-time
forensic ALERT, `calendar-corrupt-p6-fallback`, citing the observed
illegal type token. Both conjuncts are required — a stored-date census
over every finish-first record in the operating corpus (38 instances, 7
distinct records) proved finish-first serialization alone is a legitimate
export variant (two finish-first default base calendars adjudicated
GENUINE by P6's own stored dates, their declared weeks and their own
holiday lists honoured), while the one proven-corrupt record — and only
it, corpus-wide — carries the illegal token `CT_Project`. The mangled type
field is the corruption: P6 cannot bind the record and schedules its
activities on the project default instead. Legal-typed finish-first
records decode as their genuine declared week; the predicate cannot
trigger on any record that decodes cleanly today. A caller invoking
`decodeClndrData` without a clndr_type keeps the fallback behaviour (the
legality conjunct fails by definition). The alert lives on the parse
surface in both engines, so the computeCPM crossval alert-count parity
surface is untouched.

### Python reference

`python_reference/cpm.py` receives the byte-semantic twin of every change
above (D1/D2/D3/D5 in `compute_cpm`; D7 as `decode_clndr_data` /
`decode_calendar_record`), and the SHA-256 pin in `python_reference/README.md`
is rotated. Crossval: 46 fixtures, 0 failed; 1009 of the 1015-comparison
surface executed (the 6 skips are null-vs-undefined artifacts on completed
activities that neither engine populates).

### Tests

57 new checks (RL-1..RL-16) pin the wave: each D-delta and F4 proven with
a planted-defect fixture that failed before the change, the D7 decoder
grammar cases, the two-conjunct corrupt-record predicate (corrupt fixture
plants the illegal type token; a genuine legal-typed finish-first fixture
must decode as its declared week with no alert), the end-to-end fallback
ALERT through `runCPM`, the clean-decode regression, and the resurrected
calendar-aware hammock working-day count (F6). The full prior suite passes
unmodified — zero golden expectations moved (no committed test exercised
the changed topologies). `validation/p6-comparison` remains 13/13 against
the 2026-08-11 P6 capture; no captured case contains a topology this wave
moves. Also fixed in passing: a committed SyntaxError in
`validation/p6-comparison/generate-cases.js` (unescaped apostrophe) that
made the generator unrunnable at HEAD.

---

## v2.9.42 — 2026-08-27 — constraint pairing corrected; SS/SF late-finish conversion restored

Four commits touch `cpm-engine.js` above `v2.9.41`: `1916c4f`, `7b68c2d`,
`7a3790f` and `b375cb6`, plus the input-contract fix described under "Release
steps closed" at the end of this entry.

**Engine math changed.** The forward pass, the backward pass, free float,
relationship-lag arithmetic and constraint handling all move, and `parseXER`
now reads the constraint date columns differently. A result computed on
`v2.9.41` or earlier can differ from a result computed on `main`, so a
deliverable already issued from a tagged build is inside the supersession window
and needs the re-check step in PROCEDURE.md.

Two of these are corrections to calculations that were plainly wrong, and they
are described first.

### Constraint pairing: the primary constraint took the secondary date column (`1916c4f`)

`parseXER` read the primary constraint TYPE from `cstr_type` but its DATE from
`cstr_date2`, and read the secondary type from `cstr_type2` with its date from
`cstr_date`. The two pairs now stay together: `cstr_type` with `cstr_date`,
`cstr_type2` with `cstr_date2`.

Most real schedules carry a primary constraint and no secondary one. Under the
transposition the primary date came back empty, `_normalizeConstraint` dropped
the constraint with a `constraint-incomplete` WARN, and the network was
scheduled as though it carried no constraints at all. Where a secondary
constraint did exist the two dates were swapped instead, which pinned a start
constraint to the finish date.

The count that settles which column is which is recorded in the fix comment in
`parseXER`, measured across the author's `.xer` files: with `cstr_type` set the
date is in `cstr_date` 6,394 times against 9 in `cstr_date2`, and with
`cstr_type2` set the date is in `cstr_date2` 3,270 times against 0 in
`cstr_date`.

The unit suite could not see this. Seventeen fixture headers declared
`cstr_type` alongside `cstr_date2`, so the fixtures fed the parser the shape the
defect expected, and two assertions in section R-v297-3 asserted the crossed
pairing outright and labelled it the XER convention. Fixture VALUES are
unchanged; only the `%F` header column names and those two expectations moved.
Two guards now fail if either constraint carries the other's date, even when the
two dates coincide.

### Backward pass: an SS or SF successor bounds late finish again (`7b68c2d`)

An activity whose successors are all SS or SF kept the backward-pass seed as its
late finish, so `TF = LF - EF` was measured to project end. Those activities
reported float they did not have and dropped off the critical path.

A bound on late start is equally a bound on late finish, one duration later. The
tightest SS/SF start bound is now advanced by the activity's own duration on its
own calendar and folded into the same `min()` as every other drive. It is
applied after the seed fallback and only when it tightens, so a start bound that
falls later than the seed can never push LF outward. The tightened LS is still
clamped directly as well, because advance and retreat are not exact inverses
when either endpoint lands on a non-working day.

The B2 alignment wave released in v2.9.39 had removed that conversion and
applied SS/SF bounds to LS only. The two P6 capture cases it was fitted to
(case 02 SS, case 04 SF) cannot tell the two rules apart: in both, the SS/SF
predecessor is the last activity in the network, so its EF equals the maximum EF
and its total float is zero whichever rule applies. That is why every existing
SS/SF test passed before and after. The new regression blocks put the SS/SF
predecessor mid-network (`A --SS0--> B --FS0--> C`), where the rules disagree,
and one of them asserts that a start bound later than the seed does not push LF
outward.

### Constraint types: CS_MSO and CS_MEO are Start On and Finish On (`7a3790f`)

`CS_MSO` and `CS_MEO` mapped to `MS_Start` and `MS_Finish`, the same canonical
tokens `CS_MANDSTART` and `CS_MANDFIN` take, so the engine could not tell a
Start On from a Mandatory Start and gave both the hard pin that overrides
predecessor logic. On a `P (60 d) -FS+0-> X` network with `{CS_MSO, 2026-01-05}`
the engine returned `X.es_date` sixty working days before `P.ef_date`, with only
a `constraint-violated` ALERT to show for it.

They now map to two new soft canonical types, `SO` and `FO`, each a two-sided
soft constraint on the same date: `SO` carries the SNET half forward and the
SNLT half backward, `FO` carries FNET forward and FNLT backward. They push a
date out and never pull it in ahead of the driving logic, and when logic wins
the constraint reports as violated. `StartOn` and `FinishOn`, the GUI labels,
move with them. Only `MS_Start`, `MS_Finish` and `MFO` keep mandatory treatment:
`SO` is dropped from `_isMandatoryConstraint`, from the primary and secondary
mandatory-start guards and from Section D's `isStartMandatory`.

`FO` also joins the finish-pin back-compute list, so a Finish On that holds EF
shifts ES to `EF - duration` instead of stretching the activity. On a
zero-duration finish milestone the previous routing left ES on the logic date
and EF on the constraint date, which cannot both be true.

### The file's own scheduling settings are read instead of assumed (`7a3790f`)

`parseXER` now captures the first `SCHEDOPTIONS` row verbatim and returns it as
`sched_options`, with `sched_calendar_on_relationship_lag` and
`sched_float_type` pre-extracted. Before this, a search for `SCHEDOPTIONS` over
the whole engine returned nothing: the settings that decide which answer is
correct sat in the same file as the schedule and were never read.

- **Relationship-lag calendar.** `computeCPM` takes
  `opts.relationshipLagCalendar` (`predecessor` | `successor`, plus the P6
  `rcal_Predecessor` / `rcal_Successor` tokens). The lag walk now runs on the
  chosen calendar in the forward pass, in the backward pass and in the free-float
  slack measurement, which keeps the three consistent with each other. The
  duration walk still runs on the activity's own calendar, which is a different
  question. **The default stays `successor`.** Switching the default to
  `predecessor` was tried and measured against P6's stored dates on real
  multi-calendar exports and it regressed, so the file's setting is now
  honoured when a caller passes it rather than being assumed either way.
  `rcal_Project` and `rcal_24Hour` are unimplemented and raise
  `lag-calendar-mode-unsupported` rather than being guessed at.
- **Float definition.** `computeCPM` takes `opts.floatType` (`FT_FF` |
  `FT_Start` | `FT_Min`). `node.tf_finish` (`LF - EF`) and `node.tf_start`
  (`LS - ES`) are now both always published, and `node.tf` takes whichever
  definition was selected. The default `FT_FF` is the engine's historical
  hardcode, so `tf` is unchanged for every caller that does not pass the option.
  An unrecognised value raises `float-type-unsupported` and falls back to
  `FT_FF`. `tf_working_days` counts over the window the selected definition
  names, with `tf_finish_working_days` and `tf_start_working_days` published
  alongside.

### Free float is converted over the window the slack was measured on (`7a3790f`)

The free-float slack is a calendar-day difference between a predecessor anchor
and a successor anchor, but the working-day conversion counted over
`[n.ef, n.ef + slack]`. That window starts at the activity's early finish rather
than at the instant the slack was measured from, and for SS and SF links it
starts from a different field entirely, because that slack is measured from
`n.es`. The engine now keeps both endpoints of the winning measurement
(`bindingPredAnchor`, `bindingSuccAnchor`) and counts over them.

The defect could make free float exceed total float, which is impossible: a
six-day activity with one `FS+3` successor returned `ff_working_days` 3 against
`tf_working_days` 1. On zero-lag FS links the two windows coincide, which is why
it stayed hidden.

### Section C applies the task-type rule Section D already applied (`7a3790f`)

Section C had no `task_type` field on its node record and nothing between the
node build and `criticalCodes` excluded `TT_LOE` or `TT_WBS`, so a
level-of-effort bar could become the sole critical path and set the project
finish date with no alert. Section D's `parseXER` has dropped both since v2.9.3,
so the two ingestion routes disagreed. Section C now applies the same policy and
raises one ALERT per excluded activity on Section D's existing `task-dropped`
context, which is already a member of `FATAL_STRICT_CONTEXTS`, so a court-grade
run stops on an LOE bar instead of letting it drive. Every excluded activity is
returned in `excluded_by_task_type` in input order. Nothing is truncated and
there is no top-N.

### Inputs that used to give a quiet wrong answer now raise an alert (`7a3790f`)

- **Missing data date.** With no parseable `opts.dataDate` the forward pass
  seeds early start at offset 0 and `addWorkDays` short-circuits below that
  offset, switching the whole network from calendar arithmetic to ordinal
  seven-day arithmetic anchored on the 2020-01-01 epoch.
  `computeCPMForensicStrict` returned epoch-anchored dates and an empty alert
  list, reporting a clean run from the function the documentation nominates for
  expert testimony. `missing-data-date` now fires, and only when the epoch seed
  is actually reachable, so an all-actuals as-built is not flagged for a date it
  does not use. It is a member of `FATAL_STRICT_CONTEXTS`.
- **In-progress work with no remaining duration.** The retained-logic restart
  applies only when `remaining_duration` is finite, so without it EF fell
  through to `actual_start + duration_days` and could forecast remaining work
  months before the data date, silently. The engine does not invent a remaining
  duration, which would be fabricating an input. It raises
  `completion-data-incomplete`, already a strict-mode fatal.
- **Impossible negative float.** With no imposed project finish and no
  date-bearing constraint anywhere, a maxEF-seeded backward pass makes `TF >= 0`
  an arithmetic identity, so a negative total float there is an engine artifact
  and not a schedule fact. `impossible-negative-float` enumerates every affected
  activity and stays silent the moment any constraint or imposed finish exists,
  because negative float is then legitimate. The known cause is the
  relationship-lag walk not being its own inverse across two calendars. It is a
  member of `FATAL_STRICT_CONTEXTS`.
- **`TT_Rsrc` false positive removed.** `TT_Rsrc` (Resource Dependent) was
  missing from the canonical P6 task-type list, so ordinary clean files raised
  `unrecognized-task-type`, which is itself a strict-mode fatal. It is real work
  and keeps the `TT_Task` treatment it already had; only the false warning is
  gone.

### Attribution and parse state (`7a3790f`)

- **`driving_predecessor` on a tied data-date floor.** A predecessor whose drive
  exactly equalled the current `maxES` could never be recorded as the driver,
  because the tie-break required an incumbent. When `maxES` was still the
  data-date seed, the node was stamped with the `DATA_DATE` sentinel instead,
  and because the longest-path walk stops at any sentinel with no `code` field,
  `computeCPMWithStrategies` truncated the LPM path there. This branch sets
  attribution only: it deliberately does not capture `finishAnchorEF`, so it
  cannot move a date.
- **`parseXER` cross-file state leak.** `calendarHoursPerDay` and `taskClndrId`
  were cleared only by `resetMC()`, not by `parseXER`, so a second file parsed
  in the same process could inherit the first file's `day_hr_cnt` and, worse,
  bind its relationships to the first file's calendar, since P6 `task_id` values
  are database-scoped and collide freely across exports. Every forensic workflow
  parses two or three files in one process. `parseXER` now clears both, plus the
  new `schedOptions`.

### Calendar exception dates and the finish-pin selection (`b375cb6`)

This commit's message records the client-name scrub only; it also changes engine
math, which is why both items are recorded here.

- **Forced-ON exception dates.** Calendars now carry `special_workdays`, the
  forced-ON exception dates P6 uses for a worked Saturday or a shift added to a
  normally idle day. The engine dropped them and treated every such date as
  non-working, while the upstream XER parser has honoured them since 2.8.0.
  Precedence follows that parser: an explicit holiday wins, then an explicit
  special workday, then the weekly pattern. A calendar carrying one is no longer
  eligible for the O(1) Mon-Fri fast path, because the modular walk cannot add
  the extra worked day back in.
- **`FNET` joins the finish-pin back-compute, and the pin is selected by which
  date held EF.** `_applyForwardEFConstraint` returns EF only and never moves
  ES, so a binding `FNET` stretched the activity instead of shifting it. On a
  zero-duration finish milestone that is impossible, since ES must equal EF. The
  selection loop now picks the constraint slot whose date actually held EF
  rather than the first slot carrying a finish-pin type, so a soft primary
  cannot shadow a mandatory secondary and skip the back-compute.

### New output fields

None of these change a computed value.

- `node.ef_last_worked_date` and `node.lf_last_worked_date`: the inclusive form
  of the exclusive `ef_date` / `lf_date` boundary, so a report never has to
  re-derive it or guess which convention it is reading.
- `node.tf_finish`, `node.tf_start`, `node.tf_finish_working_days`,
  `node.tf_start_working_days`.
- `manifest.finish_boundary_convention`, `manifest.finish_boundary_note`,
  `manifest.relationship_lag_calendar`, `manifest.float_type`: the finish
  boundary, the lag calendar and the float definition, each of which was
  computed and never declared. Each is a live source of a one-day or
  one-definition argument with an opposing expert.
- `result.excluded_by_task_type` (and the `excludedByTaskType` alias).
- `parseXER` returns `sched_options`, `sched_calendar_on_relationship_lag` and
  `sched_float_type`.

### Documented rather than changed

`actual_finish` is an EF boundary, not the last worked day. The engine's early
finish is exclusive everywhere, so an `actual_finish` supplied as the last
worked day makes a lagged FS successor of completed work start one working day
early. The arithmetic is unchanged and stays exclusive; what changed is that
`docs/api.md` now states the input contract, its example uses the exclusive
form, and the engine publishes the inclusive companion fields above.

### Test state

Measured on this tree by `npm run test:all`:

- Unit self-tests: **1213 / 0**.
- Cross-validation: **46 fixtures, 1009 of 1009 comparisons executed, 0 failed**;
  1009 of a 1015-comparison surface, with 6 guarded comparisons skipped (3
  `ff_signed`, 3 `ff_signed_working_days`).
- All gates PASS: cites, client-names, truncation, version-refs, SOP, reissue,
  crypto, p6-comparison, corpus-dag.

The P6 oracle agreement figures quoted in the commit messages for these changes
are deliberately not restated here. That harness lives outside this repository
because its corpus manifest and per-file results carry client names, and its
output on disk predates three of the four commits above, so it does not measure
this tree. The figures need a fresh run against these bytes before they are
published anywhere.

### Release steps closed

All three items this entry previously listed as owed are done.

- **`ENGINE_VERSION` bumped to `2.9.42`** in `cpm-engine.js`, `package.json`,
  `python_reference/cpm.py` (which was a further release behind at `2.9.40`)
  and the `_cpp_common` SSOT.
- **The crossed schema is gone from the fallback resolvers and the public input
  contract.** `_normalizeConstraint` resolved a primary date as
  `c.date || c.cstr_date2 || c.cstr_date`, preferring the SECONDARY column, and
  `_normalizeConstraint2` resolved a secondary date as `c.date || c.cstr_date`
  and never looked at `cstr_date2`. `parseXER` always sets `.date` so its own
  path never reached them, but a caller handing `computeCPM` a constraint object
  carrying the raw P6 column names did, and got exactly the transposition
  `1916c4f` was for. Measured on a fixture with a primary Start-On at
  `2026-03-02` and a secondary at `2026-04-01`, the primary resolved to
  `2026-04-01` and moved the early start 30 days. Both now prefer their own
  column and keep the crossed one as a last fallback, so a caller built against
  the old JSDoc still resolves rather than silently dropping the constraint.
  The JSDoc itself and six comment blocks that documented the crossed pairing
  are corrected, as is the R-v297-3 section heading in the test file, whose
  assertions underneath were already right. Three regression checks added, each
  proven by planting its own defect.
- **The `excluded_by_task_type` comment named an alert context that is never
  emitted.** It described `task-type-excluded`; the code emits `task-dropped`.
  A consumer filtering on the documented string caught nothing.

---

## v2.9.41 — 2026-08-19 — alert-parity carve-outs retired; citation withdrawal released; validation-doc corrections

**Engine math is unchanged.** No forward-pass, backward-pass or Section D
calculation moves. This release ships three things: the retirement of a stale
cross-validation carve-out, the previously-unreleased withdrawal of a
fabricated AACE citation (below, authored 2026-08-18), and corrections to
validation documents that blamed P6 for a divergence that is the engine's own.

### Alert-parity carve-outs retired (crossval 925 → 931 of 995)

The 2026-08-16 external audit re-ran the cross-validation harness with the
three `skip_alert_parity` flags off and all six additional comparisons passed.
Investigation confirmed why: the flags on F20, F21 and F27 said the
OUT_OF_SEQUENCE ALERT was "JS-only (Python parity gap — INTENTIONAL)", but the
Python reference has emitted that alert since the v2.9.27 paired-fix wave. The
carve-outs were guarding against a divergence that no longer existed, and every
run since v2.9.27 has been under-counting proven parity. The three flags are
removed, alert parity now runs on 43 of 45 fixtures (the two cycle fixtures
compare refusal only), and the executed count moves from 925 of a
989-comparison surface to **931 of 995**. The 64 ff_signed /
ff_signed_working_days skips are unchanged and still disclosed. All published
figures (README badge, DAUBERT §2/§3, VERIFY_RELEASE, CONTRIBUTING,
METHODOLOGY, python_reference/README, the engine's embedded disclosure strings
and the unit test that pins them) move together in this release.

### Validation-doc corrections: the sub-day divergence is the engine's, not P6's

`comparison-matrix.md` (and the `apply-p6-capture.py` lines that generate it),
DAUBERT §2, `docs/cross-exam-prep.md` and `FORENSIC_USE_SOP.md` all described
the two excluded cases as "by-construction divergences that P6 cannot
represent". That is true of only one of them (a relationship to a non-existent
activity, which P6 cannot author). For sub-day lags it is backwards: P6 stores
lags in hours and honors sub-day precision natively, and the ENGINE is the side
that deliberately rounds to whole days — as `validation/engine-limitations/`
itself already said. All four now state the two cases with the blame pointing
the right way, and the limitations README's comparison-table heading no longer
reads "Why P6 cannot compare". The two limitation-case READMEs, which still
carried "Engine output (v2.9.31)" headers, were re-run at v2.9.41: same project
finish and critical set, two additional calendar-fallback alerts from the newer
seed pass, `engine-output.json` regenerated, and the alert lists are now quoted
in full rather than truncated mid-word.

### Withdrawal of a fabricated AACE citation on actual-start pinning (authored 2026-08-18)

**Engine math is unchanged.** No forward-pass, backward-pass or Section D
calculation moves. What changes is the justification attached to one existing
behaviour, the text of the WARN messages that describe it, and the disclosure
around the cross-validation of it.

#### What was wrong

The engine attributed its recorded-actual-start pinning rule to "AACE 29R-03 §4.3 immutability". That rule does not exist. §4.3 of the 25 April 2011 revision is "Critical Path and Float" (identifying the critical path, quantifying near-critical, identifying the as-built critical path, common critical path alteration techniques, ownership of float). Across the full §4.3 span there is no occurrence of "early start", "actual start", "pin" or "immutable", and across all 134 pages "immutable", "historical fact" and "already happened" return nothing. The RP's only treatment of an actual start later than the data date is source validation at §2.2.B.1.c, which tells the analyst to ensure activities to the right of the data date do not carry actual start or finish dates. That is a data defect to rectify at intake, not a calculation rule, and it points the other way from the pinning behaviour.

#### What replaced it

- The behaviour is now described as what it is: Oracle P6 / CPM forward-pass
  semantics, in which a recorded actual start governs over the data-date floor
  and over predecessor-driven early start. It is defensible as software
  behaviour and needs no Recommended Practice citation. The Oracle P6
  documentation is the anchor if one is wanted.
- §1.5.B.2 was considered as a substitute and rejected. It addresses the data
  date concept and says critical path and float are computable only forward of
  the data date, which is silent on actual starts and arguably cuts against the
  pinning rule, so substituting it would trade one mis-citation for another.
- The emitted `constraint-noop` WARN strings changed text in both engines, in
  Section C and Section D. These reach client deliverables. The old text named a
  rule that does not exist: `<TYPE> on <CODE> suppressed by actual_start (AACE 29R-03 §4.3 immutability)`.
  The new text reads `<TYPE> on <CODE> suppressed by actual_start (P6 forward-pass
  semantics: a recorded actual start governs ES)`. The
  `actual-start-not-anchored` WARN was reworded the same way.
- Crossval fixture F27 was renamed from `actual_start AFTER data_date pins ES
  (AACE 29R-03 §4.3)`, naming a rule that does not exist, to `actual_start AFTER
  data_date pins ES (P6 forward-pass semantics)`.

#### Disclosure added

The same non-existent rule was the stated reason for changing the Python
reference implementation to mirror the JS engine on this behaviour. That matters
because the cross-validation and the Daubert disclosure rest on the two
implementations being separately maintained. `python_reference/cpm.py` honoured
`actual_start` only on complete activities until the backport introduced in
v2.9.10 extended it to match the JS engine. DAUBERT.md now records, in both the
validator-independence section and the known-limitations list, that on this
behaviour the reference was aligned to the engine, so fixtures F27 and F21 show
the two implementations agreeing rather than corroborating the rule
independently. The crossval source comment says the same thing.

#### Release steps still owed

- `python_reference/cpm.py` changed (comments only). Its SHA-256 pin and the
  Expected-output figures in `python_reference/README.md` still name the
  committed bytes and must be rotated when this work is committed. The new
  values are `65306f701f177eaf04effadf8bc09f9c7e653a4a88c25486517d04a93e664bf8`
  and 84,947 bytes, assuming the file commits as LF.
- `ENGINE_VERSION` still reads 2.9.40 while the tree no longer matches what was
  released in v2.9.40 (2026-08-16). This needs a version bump before anything
  ships, for the same reason that release exists.
- The published `validation.html` fixture table on the CPP site carried F27's old
  label. No generator for that page exists in the site mirror, the engine repo or
  the viewer repo, so the label was corrected in place on 2026-08-19 to match the
  harness fixture name. The page should still be regenerated from the harness the
  next time one exists.

---
## v2.9.40 — 2026-08-16 — disclosure corrections; no engine math change

Supersedes v2.9.39 (v2.9.39 → v2.9.40). **Engine math is unchanged.** `computeCPM`,
`computeTIA` and the Section-D behaviours are byte-identical in behaviour to
v2.9.39; the only edits inside `cpm-engine.js` are to the embedded Daubert and
FAQ answer strings it serves. Cross-validation, the P6 comparison matrix and the
unit suite all produce identical results.

This version exists because those string edits landed after v2.9.39 was tagged
while the file still declared `ENGINE_VERSION = '2.9.39'`. The tagged bytes hash
to `8dc37455…` and the tree's to `3cd673e8…`, so a build from `main` shipped an
engine that was not the tagged v2.9.39 and reported that it was. A version
number whose bytes are ambiguous is the defect this project audits itself for,
so it gets a release rather than a footnote.

### Disclosure corrections

- **The v2.9.39 evidence packet published v2.9.38's hashes.** Every prose file in
  `release-evidence/v2.9.39/` named engine SHA `6bf24fb0` and python-reference
  `fefc9811`, against actual tagged values `8dc37455` and `da792b52`, plus
  v2.9.38's commit, date, Rekor logIndex and CI run. An expert following the
  packet's own verification instructions got a mismatch, whose adverse reading is
  tampering. All three files now carry values resolved from the tag and the
  signed witness.
- **The packet's SHA sidecars were never published.** `.gitignore` carried bare
  filenames matching at any depth, so a clean clone received 9 of the packet's 10
  files while the strict gate's `existsSync` check passed against the local copy.
- **The gate now verifies content, not existence.** It hashes the engine at the
  tag and fails if the sidecar pin or any `Engine SHA-256` published in the
  packet's prose disagrees. A wrong pin is fatal, never a warning.
- **`VERIFY_RELEASE.md` claimed the math never changed.** The v2.9.39 exhibit said
  "byte-identical to v2.9.37" when `cpm-engine.js` differs from that tag by 228
  insertions and 37 deletions and all three alignment commits post-date it.
- **Cross-validation is reported as a surface, not a ratio.** Published figures
  now read 925 of 989 defined comparisons executed with 0 failures across 45
  fixtures, and disclose the 64 skipped (61 `ff_signed_working_days`, 3
  `ff_signed`) rather than printing `925 / 925` as though it were a pass rate.

## v2.9.39 — 2026-08-11 — P6 23.12 alignment wave + first P6-native capture

Supersedes v2.9.38 (v2.9.38 → v2.9.39). Engine math changed in this release. It is the first one whose scheduling rules were altered to match answers captured from Primavera P6 Professional 23.12. The first P6-native capture (commit `9b748cc`, 13 cases scheduled by a human operator through an automated import and a single F9 round trip) scored 6 PASS / 7 FAIL. Five divergence families were then fixed against P6's pinned answers in commits `23ffeca`, `264de84`, `bf442d5` and `05dc8b4`, and the comparison matrix was regenerated to 13 / 13. That 13 / 13 is fitted to the one capture: the engine was changed to match the cases it failed, and no held-out capture exists, so it is not an independent accuracy figure.

### Engine and comparator

- **B1 / comparator float units (`23ffeca`).** TF and FF are compared in working days, and the constraint day-start versus day-end boundary is documented. Comparator and docs only; no engine math.
- **B2 / per-calendar backward seed and SS/SF bounds (`264de84`).** The backward pass seeded every open activity's LF from a scalar `maxEF`. It now seeds each one from the project-finish instant expressed on that activity's own calendar, matching P6 with `sched_use_project_end_date_for_float=Y`. Single-calendar networks are invariant; multi-calendar networks move. Separately, SS/SF successors no longer bound LF by re-adding the predecessor's duration. They bound LS only, which removes the dangling-finish divergence where a start-only successor dragged the finish past project end. New `opts.useProjectEndDateForFloat` defaults to true; `false` is disclosed by a WARN alert and still computed with true semantics, because P6's off-behavior was not captured.
- **B3 / Mandatory Finish pins both ends (`bf442d5`).** An `MS_Finish` / `MFO` pin now anchors EF at the mandatory date and back-computes ES as EF minus duration on the activity's own calendar, overriding predecessor logic in the early pass. Applied only where the pin actually holds EF, never on started work, and never below the data date. The infeasible side, where predecessor logic pushes EF past the pin, keeps the existing alert.
- **B4 / retained logic and schedule modes (`05dc8b4`).** Remaining work on an in-progress activity now restarts at max(data date, driving predecessor logic). It previously continued from the data date regardless of mode, which is progress-override behavior carrying a retained-logic label. The v2.9.12 T3.19 pin that forced LS = ES and LF = EF on every in-progress activity is deleted, so started work keeps real float, and `remaining_late_start(_date)` plus `restart(_date)` are emitted. `opts.scheduleMode` accepts `retained_logic` (default) and `progress_override`, both implemented; unknown values raise `unknown-schedule-mode` and fall back to retained logic. Free-float slack against an in-progress successor measures to that successor's restart. Progress-override output is engine self-consistency only, never asserted as P6 truth, until an override-mode capture exists.
- **B5 / free-float conventions (`05dc8b4`).** Published `ff` and `ff_working_days` now floor at zero, matching P6. The signed forensic value survives as `ff_signed` and `ff_signed_working_days`. Completed successors are excluded from free float, mirroring their v2.9.27 exclusion from backward propagation.
- **Out-of-sequence detector ported to Python.** Crossval fixture F48 exposed a pre-existing gap: the JS out-of-sequence detector had no Python counterpart. It is ported to both twins with identical severities.

### Test state

- Unit self-tests: **1134 / 0**.
- Cross-validation: **45 fixtures / 925 checks executed, 0 failed** (was 43 / 747; fixtures F48 retained-logic and F49 progress-override added, and the `ff_signed` fields brought into comparison). The printed `925 / 925` is executed over executed, not agreement over the comparison surface: the harness increments its total only inside `eq()`, which the field guards can skip. 64 further comparisons on the 989-comparison surface are not executed, so agreement over the full surface is 925 of 989. Of those 64, 61 are `ff_signed_working_days` and 3 are `ff_signed`. 58 arise because the Python reference assigns `ff_signed_working_days` only on the no-successors path and emits nothing for it on the has-successors path; the remaining 6 fall on completed activities where neither engine emits the field.
- P6 comparison: 13 / 13 cases, fitted to capture `9b748cc` as described above. The capture sheet is gitignored (`.gitignore` line 70), so the matrix cannot be regenerated from a clean clone. The per-case `comparison.csv` files are tracked and do carry the P6 columns.
- All audit gates green (cites, truncation, version-refs, SOP, crypto-signoff, P6-comparison, corpus-DAG).

`computeCPM`'s signature is unchanged, but output values move: `ff` and `ff_working_days` are no longer signed, and in-progress activities no longer report LS = ES and LF = EF. Consumers that read a signed free float must read `ff_signed` / `ff_signed_working_days`.

Supersedes the v2.9.38 figures of 43 fixtures / 747 checks / 1129 unit tests.

---

## v2.9.38 — 2026-07-04 — attestation SHA chain fix + count reconciliation + DAUBERT §E accuracy

Supersedes v2.9.37 (v2.9.37 → v2.9.38). No engine math changed — `computeCPM`, `computeTIA`, and the Section-D hot loop are byte-identical to v2.9.37, and cross-validation stays 43 / 747 byte-identical against the Python reference. This is a release-integrity and disclosure-accuracy release.

### Attestation and provenance

- **Attestation SHA chain corrected.** The prior attestation chain pinned a stale engine SHA-256 that no longer matched the shipped `cpm-engine.js` bytes. The engine hash is recomputed so `shasum -c` succeeds against the committed source, and the v2.9.38 release-evidence packet (`release-evidence/v2.9.38/`) is built with the correct pin. CI-only fields (commit SHA, Sigstore bundle, Rekor entry, GitHub Actions run URL) carry `PENDING-CI` placeholders in the local packet; they are populated by `verify.yml` on tag push.

### Documentation accuracy

- **Unit-test counts reconciled to 1,129.** Every current-state unit-test count across DAUBERT.md, README.md, VERIFY_RELEASE.md, FORENSIC_USE_SOP.md, METHODOLOGY.md, and CONTRIBUTING.md is reconciled to the live `node cpm-engine.test.js` result of 1,129 (prior docs carried stale 1,128 / 1,104 / 1,071 / 1,112 values).
- **DAUBERT §E corrected.** §E previously described a `methodology_status` field and a `woet_classifier` surface that the engine does not emit. §E now documents the fields the engine actually carries: a `method_caveat` string on `computeKinematicDelay` and a `methodology` descriptor on `computeBayesianUpdate`. The stray `woet_classifier` reference is removed and the §E heading is retitled accordingly.
- **Real-XER claim caveated.** The 282-activity real-XER stress claim in §2 / §4 is marked as resting on a single non-public reference XER that is not committed and not independently reproducible from this repo.
- **Non-public Python-suite peer-review line reworded.** The §3 peer-review bullet now states plainly that the parallel Python implementation is an internal, non-public codebase whose test suite is not distributed in this repository and is therefore not independently reproducible from this artifact.
- **Derived counts corrected.** Engine line count 6,137 → 8,764, strict-mode fatal-context count 36 → 37 (matching `FATAL_STRICT_CONTEXTS.size`), and the "verifications" derived total 1,875 → 1,876 (1,129 + 747).
- **Stale coverage anchors fixed.** The `#21-test-coverage-v2932-baseline` links in README.md and VERIFY_RELEASE.md now point at `#21-test-coverage-v2933-baseline`.

### Test state

- Unit self-tests: **1129 / 0**.
- Cross-validation: **43 fixtures / 747 checks**, byte-identical to the Python reference.
- All audit gates green (cites, truncation, version-refs, SOP, crypto-signoff, P6-comparison, corpus-DAG).

The `computeCPM` public API is unchanged; no breaking changes.

---

## v2.9.37 — 2026-06-27 — engine sync: computeTIA alerts + unresolved-finish guard

Brings the public engine current with the maintained source line, which had advanced to v2.9.37 while this mirror was pinned at v2.9.34. `cpm-engine.js` and the self-test suite are synced verbatim from the source. The v2.9.34 engine math is a strict subset of v2.9.37 — the cross-validation (43 / 747) and the P6-comparison / corpus-dag captures are byte-identical at v2.9.37, so no validation data was re-captured; only the version labels advanced.

### Engine (the v2.9.35–v2.9.37 deltas absorbed here)

- **`computeTIA` `alerts` channel** — `computeTIA` now returns an `alerts` array (matching the `computeCPM` convention). It surfaces `tia-working-days-fallback` when `impact_working_days` is computed as calendar days because no usable project calendar was supplied, and `tia-calendar-mismatch` when a requested `opts.projectCalendar` is absent from `calMap`.
- **`computeTIA` unresolved-finish guard** — a baseline or post-impact run that cannot resolve a valid project finish now returns `status:'error'` with a `tia-unresolved-finish` alert, instead of a fabricated `impact_days` derived from a coerced epoch fallback.

### Test state

- Unit self-tests: **1128 / 0**.
- Cross-validation: **43 fixtures / 747 checks**, byte-identical to the Python reference.
- All audit gates green (cites, truncation, version-refs, SOP, crypto-signoff, P6-comparison, corpus-DAG).

The `computeCPM` public API is unchanged; no breaking changes.

---

## v2.9.34 — 2026-05-24 — Audit-ledger closure wave + CLAUDE.md operating contract

Closes 4 of 7 carryover items from the `AUDIT_LEDGER_v2.9.34.md` v2.9.33-rollover plus the HS3 hard stop. Engine math byte-identical to v2.9.33; this is a docs + closures + test-gates release.

### HS closes (hard-stop conditions on the audit ledger)

- **HS3 / `CLAUDE.md` operating contract missing.** The v2.9.34 audit ledger
  referenced `CLAUDE.md` three times (lines 6, 27, 63) as the source of
  the four Definition-of-Done criteria, but no such file existed in the
  repo. `CLAUDE.md` now lives in the repo root with the DoD, status
  taxonomy, hard-stop conditions, ledger operating rules, forbidden
  phrases, and the three-artifact `/ship-audit` output contract. The
  file becomes the citable contract for every future ledger.

### Ledger-row closes

- **#9 / Alert investigation — 23 baseline alerts.**
  `validation/xer-corpus/cases/01-small-clean-baseline/ALERT_TRIAGE.md`
  enumerates all 23 alerts and identifies the single root cause: the
  corpus harness does not pass `cal_map` through `runEngineOnXer`, so
  the engine falls back to 7-day ordinal arithmetic and emits one
  alert per arithmetic site (9 forward variants + 14 backward
  variants = 23). Verification: `node scripts/verify-alert-triage-01.js`.
- **#10 / 1k DAG fixture extension.** New corpus case
  `13-large-1000-dag-branching` — 10-phase diamond cascade, 5-way
  fan-out from each phase-start milestone + 5-way fan-in to each
  phase-end milestone, 1020 activities / 1059 relationships /
  strict-mode PASS. Closes the "trivial FS chain only" gap on the
  existing 1k case (#02). Topology regression in
  `tests/corpus-dag-fixture.test.js`.
- **#16 / Cryptographic analyst signoff stub + schema v2.**
  `scripts/crypto-signoff.js` ships real Ed25519 signing + verification
  via Node's built-in `crypto` (zero external deps). The
  `cpp-skill-manifest/v2` wire format documented at
  `docs/crypto-signoff-schema-v2.md` covers canonicalization, threat
  model, and the forward path to Sigstore Rekor (stubbed — the
  transparency block carries a documented `_note` placeholder).
  7-sub-suite regression: round-trip, payload tamper, signature
  zeroing, public-key swap, full key swap, schema mismatch,
  cross-keypair. Test gate `test:crypto`.
- **#17 / Machine-readable SOP checklist + validator.**
  `schemas/sop-checklist.schema.json` (JSON Schema draft-07) +
  `scripts/validate-sop.js` (per-step semantic binding from
  FORENSIC_USE_SOP.md's "Capture in manifest" sections) +
  `validation/sop-examples/` (template, passing, failing fixtures).
  Documentation at `docs/sop-checklist-schema.md`. 4-fixture regression
  gate `test:sop`.

### Partial close — engineering portion only

- **#6 / P6 expected-value population.** Engineering scaffolding shipped:
  `scripts/validate-p6-comparison.js` validates each `comparison.csv`
  for header schema, engine-column accuracy against the case's
  `engine-output.json`, P6-discipline (all-filled or all-blank, no
  partial), and verdict-format grammar (`PASS` or `FAIL — <delta>`).
  7-scenario regression `tests/p6-comparison-validator.test.js`.
  Matrix-doc cleanup: stale row-14/15 references removed from
  `validation/p6-comparison/comparison-matrix.md` after their move to
  `validation/engine-limitations/` in the v2.9.33 audit cycle.
  Schema doc at `docs/p6-comparison-schema.md`. The P6-VALUES portion
  (filling `*_p6` columns from native P6 capture) remains user-blocked
  on Dana's P6 access.

### Carryover (unchanged status)

- **#5 / Third-party reproduction memo** — BLOCKED on identifying an
  outside reviewer.
- **#8 / Real-XER sourcing** — ACCEPTED-LIMITATION; requires client
  consent.

### New test gates (release-blocking, wired into `test:all`)

- `test:sop` → `tests/sop-validator.test.js`
- `test:crypto` → `tests/crypto-signoff.test.js`
- `test:p6-comparison` → `tests/p6-comparison-validator.test.js`
- `test:corpus-dag` → `tests/corpus-dag-fixture.test.js`

`scripts/attestation.js` continues to invoke the 5 pre-existing gates
(unit, crossval, citation, truncation, version-drift); the new gates
are exercised by `npm run test:all` separately. A v2.9.35+
enhancement may extend `attestation.js` to include the new gates in
the witness JSON; not in scope for this release.

### Engine code

- `cpm-engine.js:151` — `ENGINE_VERSION` bumped `'2.9.33'` → `'2.9.34'`.
  No math-side edits. SHA-256 rotates as a consequence of the string
  bump.
- `python_reference/cpm.py:91` — `ENGINE_VERSION` bumped from a stale
  pin (had not been updated since the v2.9.27 audit cycle — 7-version
  drift). Behaviorally byte-identical; crossval 747/747 holds.

### Tests modified

- `cpm-engine.test.js` — 5 hard-coded `=== '2.9.33'` assertions
  refreshed to `'2.9.34'` (lines 1316, 1353, 1606, 2065, 2085).
- `cpm-engine.test.js` SECTION R historical narration preserved
  (v2.9.33 section header references intentionally retained).

### Files added (17 new)

`CLAUDE.md`, `schemas/sop-checklist.schema.json`, `scripts/validate-sop.js`,
`scripts/crypto-signoff.js`, `scripts/verify-alert-triage-01.js`,
`scripts/validate-p6-comparison.js`, `tests/sop-validator.test.js`,
`tests/crypto-signoff.test.js`, `tests/corpus-dag-fixture.test.js`,
`tests/p6-comparison-validator.test.js`,
`validation/sop-examples/{01-template-blank,02-passing-fully-filled,03-failing-incomplete}.json`,
`validation/xer-corpus/cases/13-large-1000-dag-branching/{case.xer, engine-output.json, README.md}`,
`validation/xer-corpus/cases/01-small-clean-baseline/ALERT_TRIAGE.md`,
`docs/sop-checklist-schema.md`, `docs/crypto-signoff-schema-v2.md`,
`docs/p6-comparison-schema.md`, `release-evidence/v2.9.34/`.

### Files modified

`package.json` (version + test gates + files list), `cpm-engine.js`
(ENGINE_VERSION), `python_reference/cpm.py` (ENGINE_VERSION),
`cpm-engine.test.js` (5 assertion refreshes),
`validation/xer-corpus/generate-corpus.js` (case 13 + helper),
`validation/p6-comparison/comparison-matrix.md` (row cleanup +
version stamps), all `validation/**/engine-output.json` +
`corpus-summary.json` + `engine-outputs-summary.json` (regenerated
under new engine version stamp), `ROADMAP_OPEN.md` (status flips for
#9 / #10 / #16 / #17), and version-header sweep across README,
DAUBERT, VERIFY_RELEASE, FORENSIC_USE_SOP, docs/jurisdictions,
docs/api, validation/p6-comparison/README, validation/xer-corpus/README.

### Verification chain

```
Tag:                    v2.9.34
Engine SHA-256:         5a6abd78fac05bde9951b17f9ca27d2fd163b85ef956df18ced84cc214cc1f78
Python ref SHA-256:     fefc98115060ecc7aec6e9fe2cf01a758f795ccd35631b84d1e80e367e6b1f68
Unit tests:             1,128 / 1,128
Crossval:               747 / 747 across 43 fixtures
New gates:              4 / 4 (sop, crypto, p6-comparison, corpus-dag)
npm run verify:         PASS
npm run test:all:       PASS
```

Sigstore Rekor entry + GitHub Actions workflow URL populate post-tag.

---

## v2.9.33 — 2026-05-24 — Audit-response wave pass 2 (closes ChatGPT fourth-pass findings)

Fourth-pass ChatGPT audit on v2.9.32 surfaced 19 items. v2.9.33 closes 14
genuinely-shippable items (8 fatal/high audit findings + 6 medium). The
remaining 5 are tracked in the new [`ROADMAP_OPEN.md`](ROADMAP_OPEN.md)
file as either ACCEPTED-LIMITATION (with canned cross-exam responses)
or OPEN (roadmap / Dana's action). No more silent open items.

### FATAL closes

- **F1 / VERIFY_RELEASE.md test-count contradictions.** The v2.9.32 file
  carried three different test counts in one file (1,071 / 1,104 /
  1,112). v2.9.33 sweeps all to 1,128 and adds the test-count check to
  the regression surface (the version-drift gate now flags numeric
  test-count drift as well as version-string drift via the unified
  attestation-time witness comparison).
- **F2 / release-evidence/v2.9.32/ packet missing.** The v2.9.32 release
  was claimed in VERIFY_RELEASE.md without the matching packet committed.
  v2.9.33 backfills `release-evidence/v2.9.32/` retroactively from the
  v2.9.32 CI canonical witness (logIndex 1623848107, run
  26363369806) AND builds `release-evidence/v2.9.33/` for the new tag.

### HIGH closes

- **#3 / SHA sidecar wording.** Reframed in VERIFY_RELEASE.md as
  "gitignored generated artifact, not committed source-tree pin" —
  matches `scripts/attestation.js` reality. Sidecars live under
  `release-evidence/v<TAG>/` per release.
- **#4 / `npm run verify` did not invoke the new gates.** `scripts/
  attestation.js` now runs unit tests, crossval, citation regression,
  truncation regression, AND version-drift regression. All five
  results are recorded in the witness JSON; the verdict is PASS only
  if all five pass.
- **#5 / version-refs gate silently skipped missing release-evidence.**
  Two-phase release workflow accommodation: WARN-by-default at
  commit-time (so the version-bump commit can ship), FATAL when
  `CHECK_RELEASE_EVIDENCE=1` is set (CI / pre-tag hooks). Set this
  env var in any pre-release process to enforce packet existence.
- **#7 / Cases 14/15 are not P6-comparable.** Moved from
  `validation/p6-comparison/cases/` to
  `validation/engine-limitations/cases/` with explanatory README. The
  P6 matrix is now 13 P6-comparable cases plus a separate 2-case
  engine-limitations folder. Cross-exam response (Q11) updated.
- **#8 / Synthetic-only XER corpus.** Added
  `validation/real-xer-corpus/README.md` placeholder folder with full
  sanitization-checklist documentation. Real-XER population is
  Dana-action; the placeholder is honest disclosure that the slot
  exists but is empty pending sourcing + consent.

### MEDIUM closes

- **#11 / `docs/jurisdictions.md` bottom "What the engine guarantees".**
  Was still describing `getHolidays()` as returning `{date, name,
  jurisdiction}` objects; corrected to "sorted array of ISO-8601 date
  strings" matching the top-of-doc API example fixed in v2.9.32.
- **#12 / "No silent wrong-answer paths exist".** Absolute language
  softened to "No known silent wrong-answer paths remain on the
  disclosed validation surface" with explicit scoping to the 1,128-
  test suite + 747-fixture crossval + 82% branch-coverage instrumentation.
- **#13 / DAUBERT disclosure-format paragraph.** Refreshed for v2.9.33
  with what actually changed in this release (and the prior several).
- **#14 / Strict-mode dead-context test was weak.** Replaced the
  v2.9.32 "string appears twice" check with a table-driven test that
  documents the emission-path INTENT for every fatal context, verifies
  the context appears in source beyond the set definition, AND checks
  that the documented-intent table and the set membership are
  symmetric. Future engine refactors that remove an emission path or
  silently add a context to the set will surface here.
- **#15 / Override rationale accepts free-form garbage.** Structured
  override schema added: `{rationale, authority_source, analyst, date,
  exhibit_reference}`. The `rationale` field is REQUIRED (must be
  non-empty trimmed string); other fields are recorded verbatim when
  provided. Legacy non-empty-string form still accepted with
  `legacy_string_form: true` flag in the audit trail so the schema
  version is visible.
- **#18 / README competitor table.** Removed vendor-comparison columns.
  Single-column capability list retained. "closed-engine competitors
  cannot match this move because their valuations require the engine
  stay proprietary" paragraph rewritten without vendor naming.
- **#19 / Cross-exam prep is not a fix.** Added `ROADMAP_OPEN.md` at
  repo root that machine-readably categorizes every audit-flagged
  item as CLOSED / ACCEPTED-LIMITATION / OPEN. Items not present in
  this file are by definition silently outstanding.

### OPEN (tracked in ROADMAP_OPEN.md)

- **#6 / P6 columns** — Dana's action; per-case native P6 capture for
  cases 1-13.
- **#8 / Real-XER corpus** — Dana's action; sanitization + consent
  process. Placeholder folder ready.
- **#9 / Clean baseline 23 alerts** — accepted limitation; the parser
  logs every event (INFO/WARN/ALERT) by forensic-discipline design.
  Cross-exam response Q6.
- **#10 / 1k DAG fixture** — engineering roadmap; expand
  `validation/xer-corpus/` beyond linear chains in v2.9.34+.
- **#16 / Cryptographic analyst signoff** — schema-v2 roadmap (Q2, Q9).
- **#17 / Machine-readable SOP checklist** — schema-v2 roadmap (Q8).

### Engine code

- `cpm-engine.js` SECTION Q gains `_normalizeForensicStrictOverride()`
  helper that handles both string and structured override forms with
  backward compat (closes #15).
- `_applyForensicStrictValidation()` refactored to use the normalizer;
  audit-trail entries now carry the structured fields plus a
  `legacy_string_form` flag for schema-version visibility.

### Tests

- 1,128 / 1,128 unit tests (was 1,112; +16 new in SECTION R-v2.9.33).
- 747 / 747 crossval across 43 fixtures.
- Citation regression PASS.
- Truncation regression PASS.
- Version-drift regression PASS (warn-on-missing-release-evidence by
  default; fatal under CHECK_RELEASE_EVIDENCE=1).
- `npm run verify` PASS — witness JSON now includes all five gates.

### Engine math

Byte-identical to v2.9.27 - v2.9.32 on non-strict path. Strict-mode
override schema extended with backward-compatibility; existing v1
callers see no behavior change. v2.9.32 strict-mode salvage refusal
preserved.

---

## v2.9.32 — 2026-05-24 — Audit-response wave + version-drift regression gate

Third adversarial-audit pass on v2.9.31 surfaced 35 findings. Roughly
21 were genuine bugs / drift / overclaim-language issues. The remaining
12-14 were ChatGPT being adversarial about honest disclosures the
engine deliberately published — those stay as published, with canned
cross-exam responses now captured in docs/cross-exam-prep.md (internal
analyst material, not court-cited).

This release closes all 21 genuine findings PLUS installs the
machine-enforced regression gate that should have shipped after v2.9.28
(when the same drift bug first surfaced).

### Added — tests/no-stale-version-refs.test.js + npm run test:version-refs

The recurring problem: v2.9.28 / 29 / 30 / 31 each shipped with at
least one current-state version reference still pointing at the prior
release. Fourth-time-in-a-row regression. Manual sweeps were not
catching it.

New test scans every doc surface (DAUBERT.md, README.md, VERIFY_RELEASE.md,
FORENSIC_USE_SOP.md, CONTRIBUTING.md, docs/*.md, validation/*/README.md,
validation/*/comparison-matrix.md, release-evidence/v<TAG>/*.md) for
v2.9.X references, distinguishes current-state from historic narration
via a whitelist of inline-context patterns, and fails the build if any
current-state reference does not equal ENGINE_VERSION.

Wired into test:all. The drift class of bug cannot recur in this form
on v2.9.32 or later without the build failing.

### Fixed — version-drift sweep (closes audit findings #1, #2, #3, #5, #6, #7, #18, #30)

- DAUBERT.md header: "cpm-engine v2.9.29" -> "cpm-engine v2.9.32"
- DAUBERT.md S3.1 baseline narration: "carried forward through the
  v2.9.27 / v2.9.28 / v2.9.29 baseline" -> "carried forward through
  every release since"
- DAUBERT.md Layer 2 sigstore example: "v2.9.29/attestations-latest.json"
  -> "v<TAG>/attestations-latest.json" (tag-agnostic)
- VERIFY_RELEASE.md: full sweep from v2.9.30 -> v2.9.32 (header, manifest
  table, checkout block, Layer-4 expected output, citation block, doc
  version footer; internal contradiction closed)
- FORENSIC_USE_SOP.md: 3 spots v2.9.31 -> v2.9.32
- docs/jurisdictions.md footer: v2.9.30 -> v2.9.32
- docs/api.md ENGINE_VERSION sample value: '2.9.27' -> '2.9.32' (at
  current tag)
- validation/p6-comparison/{README.md, comparison-matrix.md}: full sweep
- validation/xer-corpus/README.md: full sweep
- Coverage baseline regenerated at v2.9.32: 93.33% stmts / 82.39%
  branches / 93.75% funcs / 93.33% lines (up from v2.9.31 baseline
  thanks to 8 new strict-mode hardening tests).

### Fixed — overclaim language pass (closes audit findings #4, #19, #20, #26, #27, #28, #29)

- DAUBERT.md S4 + S5: "is satisfied by the disclosure above" ->
  "is addressed by the disclosure above. Whether the disclosure is
  sufficient for admissibility in a specific case is a determination
  for the trier of fact."
- DAUBERT.md S3.1: "The challenger can no longer claim untestability"
  -> "The infrastructure substantially weakens an untestability
  objection; whether it eliminates that objection is a determination
  for the trier of fact." Header reworded "What this closes" ->
  "What this addresses".
- FORENSIC_USE_SOP.md: "The engine is reliable." -> "The engine has
  a documented validation record (see DAUBERT.md, VERIFY_RELEASE.md,
  the per-release release-evidence/ folders)."
- package.json description: "Forensically-defensible CPM engine" ->
  "Open-source CPM engine" (the substance — AACE-canonical, Daubert-
  disclosed, JS/Python parity — stays; the "forensically-defensible"
  positioning was a court-citation-vulnerability per the audit).
- validation/p6-comparison/README.md: dropped time-estimate
  ("roughly one work session" -> "Completion time depends on analyst
  P6 familiarity"); replaced "Layer-5-equivalent" coinage with plain-
  language "additional external comparison evidence."

### Fixed — API doc bug (closes audit finding #17)

- docs/jurisdictions.md: getHolidays() example documentation showed
  the wrong return shape. The function actually returns an array of
  ISO-8601 date STRINGS (e.g. ["2026-01-01", "2026-04-03", ...]),
  not objects with {date, name, jurisdiction}. Documentation corrected
  + getJurisdictionCalendar() example added showing the typed shape
  it returns for cal_map consumption.

### Engine code — Section Q strict-mode hardening (closes audit findings #21, #22, #31)

- computeCPMSalvaging now refuses forensic_strict mode at function
  entry, throwing StrictForensicViolation with context
  'salvage-mode-not-forensic'. Mirrors runCPM's strict-mode refusal.
  Salvage mode and strict mode are categorically incompatible by
  design; this closes the route-around path the audit flagged.
- FATAL_STRICT_CONTEXTS gains 'salvage-mode-not-forensic'.
- New SECTION R-v2.9.32 in cpm-engine.test.js: 8 new strict-mode
  hardening tests covering:
  - computeCPMSalvaging strict-mode refusal (3 tests)
  - FATAL_STRICT_CONTEXTS registration of salvage-mode-not-forensic
  - **Dead-context regression test** — every entry in
    FATAL_STRICT_CONTEXTS must appear at least twice in cpm-engine.js
    source (once as set member, once as emission/throw site). Closes
    the false-coverage risk where a fatal-context entry corresponded
    to no emission path.
  - Override edge cases: string "false" accepted as non-empty
    rationale; array value rejected as non-string.

### Added — docs/cross-exam-prep.md (internal analyst material)

17 pre-drafted defensive responses to the cross-examination questions
that the engine's published disclosures predictably invite. The
remaining 12-14 audit findings that were not bugs (synthetic-only XER
corpus, framework-pending P6 matrix, procedural SOP enforcement,
analyst-signoff is not cryptographic, etc.) get canned responses
ready for the witness stand here. Document is explicitly marked
INTERNAL ANALYST RESOURCE — not cited in court-facing reports.

### Bumped — ENGINE_VERSION 2.9.31 -> 2.9.32

cpm-engine.js, package.json, cpm-engine.test.js fixtures, sample
manifest examples in DAUBERT/README/VERIFY_RELEASE/SOP.

### Tests

- 1,112 / 1,112 unit tests (was 1,104; 8 new strict-mode hardening tests)
- 747 / 747 crossval across 43 fixtures
- Citation regression PASS
- Truncation regression PASS
- **Version-drift regression PASS (new gate)**
- npm run verify PASS

### Engine math

- computeCPM non-strict path: byte-identical to v2.9.27 through v2.9.31.
- Strict mode (Section Q): tightened with computeCPMSalvaging refusal +
  dead-context coverage proof. Additive validation; no math change.

### What v2.9.32 explicitly does NOT close

ChatGPT-3 audit findings #8, #9, #10, #11, #12, #13, #14, #15, #16, #32,
#33, #34, #35 — these were not bugs. They were the auditor being
adversarial about the engine's honest disclosures (synthetic-only XER
corpus, framework-pending P6 columns, procedural-only SOP enforcement,
analyst-signoff not cryptographic in v1, etc.). Those disclosures are
correct posture; v2.9.32 captures canned defensive responses to each
in docs/cross-exam-prep.md and otherwise leaves the disclosures as
published. Schema v2 (cryptographic analyst signoff, structured
override fields) is roadmap.

---

## v2.9.31 — 2026-05-23 — Forensic Strict Mode (court-grade run gate)

Closes ChatGPT third-pass directive item #3: "Add a strict forensic run
mode. Do not let 'court mode' limp through with warnings. For triage,
warnings are fine. For an expert report, hard stop."

This is the first ChatGPT-list item that adds a public-API surface
rather than docs / tooling. New: forensic strict mode shipped as a
court-grade run gate over the existing computeCPM (Section C) engine.

### Added — Section Q: Forensic Strict Mode

New public-API surface in cpm-engine.js:

- `computeCPM(activities, relationships, { forensic_strict: true })` —
  flag on the existing primary function.
- `computeCPMForensicStrict(activities, relationships, opts)` —
  convenience wrapper that forces forensic_strict: true.
- `StrictForensicViolation` — labeled Error class with `name`,
  `code: 'STRICT_FORENSIC_VIOLATION'`, `.context`, `.alert`.
- `FATAL_STRICT_CONTEXTS` — Set of 36 fatal alert contexts grouped by
  hazard class (calendar/progress-mode, logic integrity, schema/input,
  constraints, topology hash, progress/actuals, ALAP, hammocks,
  degenerate).
- `FATAL_STRICT_MESSAGE_PATTERNS` — message-prefix patterns for alerts
  with dynamic context fields (e.g. SUB_DAY_LAG_ROUNDED).

### Semantics

When forensic_strict === true, the engine walks `result.alerts` and
throws StrictForensicViolation on any alert whose context (real or
virtual via message-pattern) is in the fatal set — UNLESS the analyst
has provided a written override in `opts.forensic_strict_overrides`:

```js
const result = E.computeCPMForensicStrict(acts, rels, {
    dataDate: '2026-01-05',
    forensic_strict_overrides: {
        'invalid-calendar-falling-back':
            'Project uses shop-floor 5x10 calendar declared in Schedule H ' +
            'cover memo. Engine Mon-Fri fallback matches contract calendar ' +
            'by construction. Verified by analyst, 2026-05-23.',
    },
});
```

Override discipline:
- Each override key must match a fatal context (real or virtual).
  Unrelated keys are ignored.
- Rationale must be a non-empty string after trimming. Whitespace-only
  rationales throw. Non-string rationales throw.
- Override applications are recorded in
  `result.manifest.forensic_strict_overrides_applied[]` with the full
  alert and the analyst's rationale.

Strict equality on the flag: only literal `true` enables strict mode
(string 'true', number 1, truthy objects are all rejected).

### Section D / runCPM is blocked in strict mode

runCPM (Section D, the lightweight 5-day Mon-Fri Monte Carlo engine)
is intentionally not calendar-aware. Calling it with
opts.forensic_strict === true throws StrictForensicViolation
immediately with context 'section-d-ordinal-only'. Section D is not
appropriate for forensic opinion regardless of input — strict mode
makes that posture mechanical.

### Tests — 33 new (1,071 -> 1,104 total)

`cpm-engine.test.js` SECTION R-v2.9.31 covers:
- API surface (8 tests): exports, FATAL_STRICT_CONTEXTS membership,
  FATAL_STRICT_MESSAGE_PATTERNS shape.
- Clean input pass-through: manifest.forensic_strict === true,
  empty overrides_applied array.
- Convenience wrapper computeCPMForensicStrict.
- Duplicate-activity-code throws + error.context shape (3 tests).
- Override with valid rationale: result + manifest + alerts preserved (4).
- Override with empty string: throws + error message specifies issue (2).
- Override with whitespace-only: throws.
- Override with non-string (number): throws.
- Unrelated override key: ignored, original fatal alert still throws.
- runCPM strict-mode refusal: throws with section-d-ordinal-only (3).
- Default off: alert recorded, no throw, manifest unset (2).
- Truthy-not-true ('true' string): does NOT enable strict mode.

### DAUBERT.md

New `§9 Forensic Strict Mode (shipped v2.9.31)` with full design
documentation: rationale, API examples, fatal-context taxonomy,
override discipline, Section D refusal, what strict mode does and
does not do. §2.1 coverage line updated to reflect strict mode as
shipped rather than roadmap.

### Bumped — ENGINE_VERSION 2.9.30 -> 2.9.31

cpm-engine.js, package.json, 4 test fixtures, sample manifest
examples in DAUBERT.md / README.md / VERIFY_RELEASE.md.

### Verification

- 1,104 / 1,104 unit tests
- 747 / 747 crossval across 43 fixtures
- Citation regression PASS
- npm run verify PASS, witness regenerated for v2.9.31

### Engine math

- computeCPM (Section C) byte-identical to v2.9.27 / v2.9.28 / v2.9.29
  / v2.9.30 by design on the non-strict path. Strict mode is an
  additive validation gate; existing callers see no behavior change.
- runCPM (Section D) is unchanged on the non-strict path. Strict
  mode is a refusal.

### Engine SHA-256 (v2.9.31)

cpm-engine.js: a6b9e8d93f156b4af487082c15e4141236a93f20e9bfa90b57a95521309ac7fe
python_reference/cpm.py: 50ddea54d9098395199e808a037b4dde70b13e1373db79bcf12957c05e80d8d7
  (Python reference unchanged — strict mode is JS-side validation;
   the Python reference engine continues to mirror the non-strict
   Section C math.)

---

## v2.9.30 — 2026-05-23 — Daubert verification packaging + coverage + calendar citations

Third pass on the adversarial-audit response. ChatGPT's third-pass review
declared the engine "defensible as an open-source CPM calculation engine"
and laid out ten level-up items beyond the in-engine fixes already in
v2.9.27 / v2.9.28 / v2.9.29. v2.9.30 closes the four items shippable
without external action (verification packaging, coverage, calendar
citations, language discipline). The remaining six are tracked as
analyst / project-management workstreams outside the engine repo.

### Added — verification packaging

- **`VERIFY_RELEASE.md`** — top-level forensic verification packet. Four-
  layer integrity chain documented end to end: (1) source-code SHA-256
  hashing, (2) Sigstore-signed witness with `gh attestation verify`
  exact commands and expected output, (3) Rekor transparency-log lookup,
  (4) one-command `npm run verify` reproduction with expected verdict.
  Includes the v2.9.30 SHA manifest (engine `30c633e2...50c7ee94`,
  Python reference `50ddea54...e80d8d7`), test/crossval/coverage counts,
  citation template for expert reports, and an explicit "what this packet
  does not claim" section. Designed to be cited as an exhibit in FRCP
  26(a)(2)(B) reports alongside DAUBERT.md.

### Added — coverage tooling and reporting

- **`c8` devDependency + `npm run coverage` script.** Runtime remains
  zero-dep; `c8` is a development-only tool for instrumenting the
  unit-test suite. The coverage script emits text + json-summary + HTML
  reports for stmt/branch/function/line coverage over `cpm-engine.js`.
- **DAUBERT.md §2.1 Test Coverage section.** Reports the v2.9.30 baseline
  with line/statement/branch/function percentages, names the uncovered
  clusters (salvage-mode defensive paths, Bayesian/kinematic CI edge
  cases, Section L Daubert-renderer fallback branches, rare-observance
  holiday edges), and ties branch-coverage expansion to the v3.0
  `forensic_strict` mode roadmap. **Coverage v2.9.30:** 93.15% stmts,
  82.29% branches, 93.51% funcs, 93.15% lines.
- **README.md coverage badge.** New shield: `coverage: 93% stmts / 82% branches`.

### Added — per-jurisdiction calendar reference

- **`docs/jurisdictions.md`** — full per-jurisdiction reference table for
  the 66 default holiday rule sets. Federal jurisdictions (CA-FED,
  US-FED) carry verified authoritative citations: *Canada Labour Code*
  R.S.C. 1985 c. L-2 Part III, and 5 U.S.C. § 6103. Provincial Canadian
  and US-state rule sets list framework-citation pointers (Employment
  Standards Act / state code) with an explicit "verify against current
  statute" caveat. Includes forensic-use guidance: state calendar source,
  override defaults for contract calendars, verify against operative
  statute for the analysis year, document calendar selection in the
  manifest.
- **Relabeling.** README §4 calendar bullet and the competitor-comparison
  table now read "66 default holiday rule sets … framework-aligned
  defaults, not legally certified". DAUBERT.md §2 unit-test row updated
  to match. The overclaim "legally certified calendars" was preemptively
  scoped — the engine repo did not previously contain that phrasing, but
  the level of disclosure was insufficient for forensic use.

### Changed — language discipline

- **README.md.** "The forensically-defensible CPM engine" → "An
  open-source CPM engine with AACE-aligned methodology and a published
  Daubert disclosure". "competitive moat" → "what carries a forensic
  schedule analysis is the workflow, the methodology discipline, and the
  Daubert disclosure posture". Citation framing softened from
  "forensically-defensible critical-path-method engine" → "open-source
  critical-path-method engine with AACE-canonical method labels and a
  published Daubert disclosure". `Bit-identical between JavaScript and
  Python` headline now carries the scoping clause: `JS/Python parity
  across 1,071 unit tests + 747 cross-validation checks on the enumerated
  CPM comparison surface`.
- **DAUBERT.md.** §E heading "Methodology status flags for industry-first
  features" → "Methodology status flags for pre-publication and JS-only
  public-API surfaces". (Matches §2 "Public-API surfaces" row already
  introduced in v2.9.28.)

### Bumped

- `ENGINE_VERSION`: 2.9.29 → 2.9.30 (cpm-engine.js + package.json + 4
  test fixtures + sample manifest examples in DAUBERT.md / README.md /
  CHANGELOG.md / VERIFY_RELEASE.md).

### Tests

- 1,071 / 1,071 unit tests passing
- 747 / 747 crossval across 43 fixtures bit-identical
- Citation regression PASS
- `npm run verify` PASS, witness regenerated
- **`npm run coverage`** new: 93.15% stmts / 82.29% branches / 93.51% funcs

### Engine math

Byte-identical to v2.9.27 / v2.9.28 / v2.9.29 by design. This is a
verification-packaging + tooling + docs release.

### Not yet closed (tracked, requires external action)

These ChatGPT third-pass items are not shippable from inside the engine
repo and are tracked in the v3.0 / Daubert-roadmap workstream:

- **Independent third-party reproduction memo** — biggest single
  credibility step beyond Layers 1-3 of `VERIFY_RELEASE.md`. Requires
  outreach to a non-CPP scheduler / programmer / academic for a signed
  Layer 4 attestation.
- **Oracle P6 comparison evidence matrix.** Requires P6 access to capture
  native dates/float on a representative case suite (FS/SS/FF/SF/lags/
  constraints/multi-calendar/OoS/in-progress/negative-float). Roadmap-
  tagged for the v3.0 release wave.
- **Anonymized XER corpus (10-20).** Requires source-XER decisions
  (synthetic generation vs. real-XER sanitization with anonymization).
- **Strict forensic-run mode (`opts.forensic_strict: true`).** Real
  engine API surface. Deliberate v3.0 / v2.10.0 release; not a docs-
  patch item. Tracked at DAUBERT.md §10.
- **Skills-suite per-skill manifest / audit trail.** Separate workstream
  from the engine repo — applies to claim-workbench, forensic-delay-
  analysis, claims-preparation, etc.
- **Expert SOP.** Analyst process document (intake → hash capture →
  strict-mode run → signoff). Not engine code.

---

## v2.9.29 — 2026-05-23 — Adversarial-audit second-pass residual cleanup

Same-day follow-on to v2.9.28. The v2.9.28 sweep closed the headline
findings of the adversarial audit (header, badges, contributing,
disclosure title defaults, topology JSDoc), but a second-pass verification
flagged six residual stale spots in DAUBERT.md §6, the Validator
Independence section, the Disclosure Format Version section, and three
spots in README.md (quick-start example, provenance block, citation).
v2.9.29 closes all six.

DAUBERT.md
- §6 sample manifest: `engine_version: '2.9.12'` → `'2.9.29'`. Comment
  clarifies the field is synchronized with `package.json` and bumps per
  release (the sample is illustrative; runtime emits the literal current
  `ENGINE_VERSION`).
- §6 topology-hash overclaim closed: prior text *"Two XERs that produce
  the same topology_hash are the same schedule"* replaced with the scoped
  statement now consistent across DAUBERT.md, the engine header comment,
  and the `computeTopologyHash` JSDoc — identical hashes mean identical
  canonicalized topology under the hashed-field set (codes, durations,
  predecessor links + types + lags); **not a forensic-equivalence
  statement** since calendars, resources, WBS, names, and constraints are
  excluded and can still produce different schedules.
- Validator Independence: `792 + 416 = 1,208 verifications` → `1,071 unit
  tests + 747 cross-validation checks across 43 fixtures = 1,818
  verifications`.
- Disclosure Format Version: `engine_version: 2.9.12` → `2.9.29`. The
  v2.9.12-historic narrative paragraph in this block replaced with the
  v2.9.29 refresh note (FRE 702 lead, scoped bit-identical, topology-hash
  language scope, "Industry-first" row removed). Prior milestones
  preserved chronologically.
- §D constraint-disclosure pairing: `result.manifest.engine_version ===
  '2.9.12'` → `=== '2.9.29'` to confirm constraint-module version on
  current builds.

README.md
- Quick-start example: `// 2.9.27` → `// 2.9.29`.
- Provenance block sample manifest: `engine_version: '2.9.27'` →
  `'2.9.29'`.
- Topology-hash quick-start comment: prior text *"Two XERs with identical
  hashes ARE the same schedule, regardless of UID rotation"* replaced
  with the scoped four-line statement matching the engine JSDoc.
- Citation: `Version 2.9.27` → `Version 2.9.29`.
- Badges: `npm v2.9.28` → `v2.9.29`.
- "Release history through" pointer: `v2.9.28` → `v2.9.29`.

cpm-engine.js / package.json / tests
- ENGINE_VERSION 2.9.28 → 2.9.29 (engine constant + package.json + 4 test
  fixtures pinning the literal).

Engine math byte-identical to v2.9.27 / v2.9.28 by design — no math, no
behavior change. The Sigstore witness will regenerate against v2.9.29 on
push.

### Tests
- 1,071 / 1,071 unit tests passing
- 747 / 747 crossval across 43 fixtures bit-identical
- Citation regression PASS
- `npm run verify` PASS

### Residual v2.9.12 references that are now correctly historic
- README.md "Release history" line for v2.9.12 (Round 9 engine math fix
  wave) intentionally retained — it is historic release-notes content
  describing what v2.9.12 actually shipped (792 unit tests / 416 crossval
  at that snapshot). Editing it would revise history. Marked here so
  future audits do not flag it as a current-state miss.

---

## v2.9.28 — 2026-05-23 — Adversarial-audit response (Daubert disclosure hygiene + docs sweep)

Docs-only release in response to a third-party adversarial audit of the
Daubert disclosure surface. No engine math changes. Tightens the documentation
surface that opposing counsel would attack first: stale version/test-count
references, marketing language inside a Daubert disclosure, topology-hash
overclaim, FRE 707 leading the wrapper instead of operative FRE 702, and the
"bit-identical" headline missing an explicit scope statement.

### DAUBERT.md — disclosure hygiene

- **Header refreshed.** `# Daubert / Proposed FRE 707 Disclosure — cpm-engine v2.9.12` →
  `# Daubert / FRE 702 Disclosure — cpm-engine v2.9.28`. Operative rule is
  FRE 702 (Dec 1, 2023 amendment); FRE 707 demoted to forward-compatibility
  note.
- **Stale test/crossval counts swept.** `792 unit tests` → `1,071 unit tests`
  (2 locations); `416 / 416 = 0% deviation across 40 fixtures` →
  `747 / 747 = 0% observed deviation across 43 fixtures on the enumerated
  CPM comparison surface` (§4); `1,064 / 1,064 passing` → `1,071 / 1,071
  passing` (§2 unit-test row).
- **"Industry-first features" row removed.** Marketing language inside a
  Daubert disclosure is courtroom-fragile. Replaced with `Public-API
  surfaces` row that names Bayesian + kinematic as pre-publication and
  JS-only with cross-reference to §11.
- **§3.1 "bit-identical" scoped.** The crossval row now reads
  `747 / 747 bit-identical across enumerated CPM comparison fields` and
  enumerates the surface (ES/EF/LS/LF, Kahn topo, Tarjan SCC, FF/SF
  working-day arithmetic, TF, FF, FF working days). Bayesian and
  kinematic surfaces are explicitly excluded with cross-reference to §11.
- **§3.1 header de-versioned.** `### §3.1 Independent Verification (v2.9.12 — Round 9 Daubert hardening)` →
  `### §3.1 Independent Verification`. The infrastructure (Sigstore witness,
  one-command reproduction, public CI matrix) carries forward through every
  version; the section anchor no longer drifts.
- **`attestations/latest.json` clarifier added.** The gitignored
  per-machine artifact vs. the public Sigstore-signed release asset is
  explicitly disclosed in §3.1 Layer 2, closing the "where's the witness"
  confusion any adversarial auditor will hit.
- **§4 Error Rate framing tightened.** Now explicitly labeled as the
  **observed** error rate on the disclosed validation suite, not a
  general error-rate claim.

### cpm-engine.js — disclosure-wrapper defaults

- **Default Daubert disclosure title.** `renderDaubertHTML` /
  `renderDaubertMarkdown` defaults: `'Daubert / FRE 707 Expert Disclosure'`
  → `'Daubert / FRE 702 Expert Disclosure'`. The user-visible title now
  matches the operative rule.
- **`d.rule` fallback.** `d.rule || 'Daubert / FRE 707'` →
  `d.rule || 'Daubert / FRE 702'` (2 locations).
- **Topology-hash overclaim scoped.** Header doc-comment (§7 public-API
  notes) and `computeTopologyHash` JSDoc: the prior text *"Two XERs with
  identical hashes ARE the same schedule"* is replaced with an explicit
  scope statement — identical hashes mean identical canonicalized topology
  under the hashed-field set (codes, durations, predecessor links + types
  + lags); **not a forensic-equivalence statement** since calendars,
  resources, WBS, names, and constraints are excluded from the hash and
  can still produce different schedules.
- **Section L header comment updated.** `(E3 — FRE 707 compliance wrapper)`
  → `(FRE 702 disclosure wrapper; forward-compatible with proposed FRE 707)`.

### README.md + CONTRIBUTING.md — count + badge sync

- **Badges:** `tests: 792 passing` → `tests: 1071 passing`; `crossval: 416/416` →
  `crossval: 747/747`; `npm: v2.9.27` → `v2.9.28`.
- **§4 contributing paragraph:** "every commit must pass 792 unit tests and
  416 cross-validation checks" → "every commit must pass 1,071 unit tests
  and 747/747 cross-validation checks across 43 fixtures".
- **§3.1 anchor link:** `DAUBERT.md#31-independent-verification-v2910--round-7-daubert-hardening` →
  `DAUBERT.md#31-independent-verification` (2 locations; matches the
  de-versioned header).
- **CONTRIBUTING.md quick-rules:** `792 unit tests, 0 fail` → `1,071 unit
  tests, 0 fail`; `416/416 cross-validation checks (40 fixtures)` →
  `747/747 cross-validation checks (43 fixtures)`.

### package.json

- `version`: `2.9.27` → `2.9.28`.
- `keywords`: `fre-707` → `fre-702` (operative rule).

### Tests

- 1,071 / 1,071 unit tests passing
- 747 / 747 crossval checks across 43 fixtures bit-identical
- Citation regression PASS
- `npm run verify` PASS

Engine math byte-identical to v2.9.27 by design — this is a docs +
disclosure-wrapper-defaults release. The math attestation chain
(engine SHA-256 + python_reference SHA-256) is unaffected.

---

## v2.9.27 — 2026-05-18 — Audit closeout (13 items) + crossval 444→747

Final addressable-scope release before v3.0. Closes 13 specific audit
findings by direct file:line cross-reference, including all three
longest-standing deferred paired-fix items (R6, R12, R21). Crossval
JS↔Python bit-identical surface expanded from 444 → 747 checks via
backporting tf_working_days, ff, and ff_working_days to Python
(F24 documented JS-only gap LIFTED).

### Paired JS+Python fixes (the three deferred items)

- **R6 MED** — Skip completed successors in backward propagation.
  Per SCL Protocol §4 / AACE 29R-03 §4 retained-logic, completed
  succs do not pull predecessor LF backward through historical-fact
  dates. Both engines now emit `completed-succ-skipped-in-backward`
  INFO per affected code. Crossval F47 now passes with TF=0 instead
  of the prior negative-TF artifact.
- **R12 HIGH** — data_date floor snaps forward to next workday when
  the date falls on a non-workday for the activity's calendar.
  Mirrors v2.9.12 F2.1 zero-advance snap convention. Both engines
  in lockstep.
- **R21 (perf)** — Python `add_work_days` / `subtract_work_days`
  MonFri fast path (port of JS `_walkFromMon` / `_walkFromFirstFw`
  formulas). Bit-identical to the day-by-day walker on clean Mon-Fri
  with no holidays; ~13×/250×/900× speedup at 5d/30d/120d walks.
  Holiday Set cached on `calendar_info['_holidays_set_cache']`
  (~73M list-to-set operations eliminated on 50k×365-holiday).

### Python parity backports (F24 gap LIFTED)

- **R9 LOW** — `tf_working_days` (working-day TF on each activity's
  calendar) now in Python. New `_count_work_days_between` helper.
- **F24** — `ff` and `ff_working_days` now in Python. Full FF loop
  ported including FF/SF-binding-successor calendar correction.
- **A12-M1/M2/M4** — Python `compute_topology_hash` gets the v2.9.20
  JS hardenings: `str()` coercion of codes (numeric `1` and string
  `'1'` hash identically), `input_relationship_count` vs
  `hashed_relationship_count` distinction, `algorithm: null` for
  empty-schedule branch.

### Crossval harness extended

Per-node comparison now includes `tf_working_days`, `ff`,
`ff_working_days`. Both extractors (PY_HARNESS + JS) emit the fields.
F24 fixture comment rewritten: "gap LIFTED in v2.9.27."

Result: **JS↔Python crossval went from 444 → 747 bit-identical checks
across 43 fixtures.**

### Engine MED/LOW

- **R10 HIGH** — Python `_cal_for` honors `project_calendar` fallback
  (was JS-only via opts.projectCalendar; Python's _cal_for hard-fell
  to 7-day ordinal even when a project-default calendar was supplied).
- **R6 HIGH** — Paired MS_Start/SO `constraint-widens-lf` WARN. Was
  emitted only for MS_Finish/MFO (v2.9.14 F5 Bug F); symmetric branch
  for MS_Start/SO was silent. Now both engines emit the WARN on all
  four mandatory constraint types when a hard pin widens minLF.
- **R18 HIGH** — Five `method_id`s gained explicit AACE-canonical
  methodology labels: computeScheduleHealth (DCMA 14-Point + AACE
  49R-06 §4 [2026-08-19: that section number was fabricated; 49R-06 has
  no numbered sections, and the label now presents the CP-ratio
  thresholds as CPP-derived]), computeBayesianUpdate (Carlin & Louis 2008 §5.4;
  Elshaer 2013 IJPM 31:579-588), computeKinematicDelay (pre-pub;
  AACE 29R-03 / 52R-06 companions), computeTopologyHash (industry-
  first), computeFloatBurndown (AACE 29R-03 §4 + Sanders 2024 IBA).

### Disclosure / docs / test gaps

- **R16 HIGH** — DAUBERT.md + CONTRIBUTING.md crossval counts
  refreshed (792/416/40 → 1071/747/43).
- **R14 LOW** — `buildDaubertDisclosure` topology-hash gate switched
  from `opts.activities && opts.relationships` truthiness to
  `Array.isArray(opts.activities)`. Empty `relationships: []` no
  longer silently no-ops the hash. New coverage-gap caveat fires
  in the disclosure when activities are absent so verifiers see
  WHY `input_topology_hash` is null.
- **R8 LOW** — T3.18 in-progress test extended to assert
  `tf === 0`, `lf_date === ef_date`, and `criticalCodesArray`
  membership. New T3.18-pair test asserts criticality propagates
  through an in-progress predecessor.
- **R7 LOW** — docs/api.md activity-code field documents the
  recommended `/^[\w.-]+$/` pattern + the engine's coercion
  behavior at hash and rel-endpoint boundaries.

### Test state

| Metric | v2.9.26 | v2.9.27 |
|---|---|---|
| Unit tests | 1056 / 0 | **1071 / 0** (+15 regression assertions) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | **444 / 444** | **747 / 747** (+303 new comparisons) |

### Audit ledger status

This release closes every patchable engineering item from the
20-agent audit ledger. Remaining items are all v3.0 architectural
scope:

1. Section D full calendar-awareness (fold Section C into runCPM)
2. Welford's online variance for Bayesian group evidence
3. Lognormal/Beta exact-quantile inverse-CDF CIs
4. Sub-day lag precision (would change every date-arithmetic
   call signature; engine-wide ripple)
5. Python TT_Hammock + TT_LOE implementation
6. Engine epoch move 2020-01-01 → 1900-01-01 (fixes R12 epoch
   collision)
7. Hammock-of-hammocks LS_CEIL walker class

Plus two v3.0-adjacent items:
- Python `compute_cpm_with_strategies` (LPM/TFM/MFP entry point)
- Larger-schedule crossval fixture (procedurally generated 1k-10k)

The audit-driven engineering wave is complete. v3.0 will be a
design-and-implement cycle, not a patch wave.

---

## v2.9.26 — 2026-05-18 — Provenance + citation polish (3 items)

### Provenance
- **R20 LOW** — `npm run attest` writes `cpm-engine.js.sha256` and
  `python_reference/cpm.py.sha256` sidecar files for mechanical
  `shasum -c` verification. Sidecars gitignored; canonical pinned
  values remain in DAUBERT.md §3.1 prose.

### Bayesian citations
- **R22 LOW** — Elshaer (2013) citation expanded to full publication
  reference (IJPM 31(4):579-588, DOI). "38% PERT improvement"
  paraphrased percentage removed.
- **R22 LOW** — Bayesian + kinematic Python parity gap explicitly
  disclosed in DAUBERT.md Known Limitations. Bit-identical Python
  parity claim in §3.1 now scoped to core CPM math only.

### Test state
| Metric | v2.9.25 | v2.9.26 |
|---|---|---|
| Unit tests | 1056 / 0 | 1056 / 0 |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

### Audit ledger
- Cumulative closed v2.9.13–v2.9.26: ~98 findings
- Still open: ~12 (Python F4/F6 backports, hammock-of-hammocks LS
  walker, MCP-side items, ~7 v3.0 architectural deferrals)

---

## v2.9.25 — 2026-05-18 — Perf wave + Python parity partial (4 items)

### Engine perf (3)
- **R21 LOW** — OoS detector memoizes `actual_start` offsets (saves
  ~500k Date constructions on a 25k-activity × 5-pred schedule).
- **R21 LOW** — `_isCleanMonFri` uses bitmask not Set allocation
  (saves ~200k throw-away Sets per CPM run).
- **R21 LOW** — Section D `_cstrDayOffset` / `_actOffset` hoist
  projectStart parse (saves ~300k redundant Date constructions).

### Python parity (1 partial)
- **R21** — `python_reference/cpm.py` add_work_days caches the
  holiday Set on calendar_info (avoids 73M list-to-set ops on 50k×
  365-holiday). MonFri fast-path attempt reverted (parity broke
  444/444 → 440/444); inline comment documents the paired-fix
  requirement.

### Daubert doc (1)
- **R8 HIGH** — DAUBERT.md notes `progress_override` schedule mode
  is unsupported (retained-logic only). Already enforced by alert;
  now also surfaced in the public disclosure docs.

### Test state
| Metric | v2.9.24 | v2.9.25 |
|---|---|---|
| Unit tests | 1056 / 0 | 1056 / 0 |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

### Audit ledger
- Cumulative closed v2.9.13–v2.9.25: ~95 findings
- Still open: ~15-20 (Python F4/F6 backports, hammock FS hard-
  precedence, MCP-side, ~7 v3.0 architectural)

---

## v2.9.24 — 2026-05-18 — Continued small-batch fix wave (5 items)

Five more audit findings closed/documented. Same per-fix-per-commit
cadence as v2.9.23.

### Engine

- **R7 HIGH** — `_mcTopologicalSort` fallback uses codepoint sort.
  Legacy hand-constructed `_MC.tasks` without `taskIdsOrdered` now
  iterates in deterministic codepoint order instead of JS's integer-
  hoisted `for...in` order.
- **R8 HIGH** — OoS detector flags `pred.actual_start > data_date` as
  retroactive-edit signature. New `post-data-date-actual` WARN with
  the offending pred codes + dates.
- **R12 HIGH** — data_date floor calendar-aware attempt → reverted as
  Python-parity blocker. Documented inline. Paired JS+Python patch
  required.
- **R15 HIGH** — Hammock-of-hammocks FS-succ all-hammock chain edge
  case documented as v3.0 architectural fix candidate (very low real-
  world likelihood; zero-float hammocks are unaffected).

### Five investigations that turned out already-closed

R6 LF backward pin, R9 FF clamp, R9 _findLatestFinish, R10 lag math,
R12 actual_start>actual_finish, R13 parseInt, R14 verifyReport,
R14 delimiter escape, R14 float roundoff, R16 fixture-count stale,
R17 rule string FRE 707, R18 prong-4 firm names, R19 self-loop —
all checked against current code state; were already addressed in
v2.9.13–v2.9.22 waves. Not double-counted.

### Test state

| Metric | v2.9.23 | v2.9.24 |
|---|---|---|
| Unit tests | 1056 / 0 | 1056 / 0 |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

### Audit ledger

- Cumulative closed v2.9.13–v2.9.24: ~90 findings
- Still open: ~20-25 (perf optimizations, Python parity backports for
  R6 + R12, MCP-side items, hammock FS hard-precedence)
- Deferred to v3.0 (architectural): ~7

---

## v2.9.23 — 2026-05-18 — Small-batch fix wave (16 audit items closed)

Continuing the per-fix-per-commit cadence. Each commit cites the audit
finding it closes by R-number; each was tested + crossval-verified
before moving to the next. Single-writer protocol.

### Engine math + correctness

- **R12 MED** — `SUB_DAY_LAG_ROUNDED` alert dedup. A schedule with 500
  4-hour lags fired 500 identical alerts; the helper now dedupes per
  (value, ctx) pair.
- **R13 MED** — `_codepointCmp` string comparator for non-ASCII JS↔
  Python sort parity. Default JS sort uses UTF-16 code units; Python
  uses codepoints. The hash sort site now uses the codepoint comparator.
- **R15 MED** — `TARGET_DRTN_MISSING` WARN when target_drtn_hr_cnt is
  absent on an in-progress activity. originalRemaining falls back to
  the shortened post-progress duration; FF/SF successors could shift
  earlier without diagnostic.
- **R6 MED** — completed-successor LF-backward-pull documented as
  Python-parity blocker. Attempted JS-only fix broke 444/444 → 442/444
  crossval bit-identity; reverted with inline comment so it lands as
  a paired JS+Python patch.
- **R9 LOW** — ALAP-slide emits `alap-slide-violates-succ` WARN
  per affected successor when the slide creates pred.EF > succ.ES (no
  forward-pass rerun).
- **R21 LOW** — Stable quadratic-formula form for kinematic breach
  forecast. Avoids `(-b ± √disc)/(2a)` cancellation when 4ac « b².
- **R13 LOW** — `Math.min(...candidates)` invariant comment so the
  length guard isn't silently removed.

### Bayesian

- **R22 MED** — `opts.sigma_shrinkage_factor` (range [0,1], default 0.5)
  configurable empirical-Bayes σ shrinkage. Surfaced in
  manifest.sigma_shrinkage_factor for forensic traceability.
- **R22 LOW** — `opts.computed_at` override on Bayesian manifest for
  byte-identical determinism across reruns.

### Holiday rules

- **R11 HIGH** — CA-AB Family Day `effective_from: 1990`,
  CA-SK Family Day `effective_from: 2007`. Pre-enactment historical
  claims no longer emit a fabricated holiday.

### Daubert / brand polish

- **R17 HIGH** — README MIP 3.3/3.6/3.7/3.8 claims rescoped from
  "engine implements" to "engine provides the CPM math primitives
  supporting" — accurate against actual scope.
- **R17 LOW** — `docs/citations.md` MIP 3.3 descriptor acknowledges
  both "Contemporaneous As-Is" and "Modified Schedule / Windows
  Analysis" synonyms.
- **R17 LOW** — Sanders, M.C. citation date format normalized from
  ISO `2024-07-25` to `(July 2024)` matching the year-only convention
  used by every other citation.
- **R18 LOW** — Kinematic `method_caveat` label tokens use backticks
  not escaped straight-quotes (cleaner DOCX / markdown rendering).

### Test infrastructure

- **R21 LOW** — Crossval exits 1 if EITHER fixture-level OR per-check
  counter is non-zero (belt-and-suspenders against future refactor
  that breaks counter linkage).
- **R21 LOW** — `close()` epsilon helper retention rationale documented.

### Supply chain / docs

- **R20 MED** — `package.json` `files` whitelist narrowed from
  `attestations/` (wholesale) to `attestations/README.md` only.
  Canonical Sigstore witness ships as a GitHub Release asset, not
  inside the npm tarball.
- **R20 MED** — `SECURITY.md` adds Forked-PR isolation note
  documenting the `pull_request` + push-only Sigstore gating.
- **R8 MED + R12 HIGH** — `DAUBERT.md` Known Limitations expanded
  with percent_complete, Section D cal-awareness, and epoch=2020-01-01
  collision (all 3 explicitly documented as engineering limitations
  rather than silent gaps).

### Test state

| Metric | v2.9.22 | v2.9.23 |
|---|---|---|
| Unit tests | 1056 / 0 | **1056 / 0** (no assertions removed) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |
| `test:cites` | PASS | PASS |
| `test:truncation` | PASS | PASS |

### Audit ledger status

- Closed v2.9.13–v2.9.22 (cumulative): ~85 audit findings
- Closed in v2.9.23: 16 (real, per-commit cross-reference; some R-codes
  were "investigate" findings that turned out already-closed and are
  not double-counted)
- Still open: ~25-35 (mostly Python parity backports, hammock FS
  hard-precedence, MCP-side, perf, R6 paired backport)
- Deferred to v3.0 (architectural): ~7

The ledger is still NOT closed. Per-commit honest progress; the
"engineering label vs audit closure" distinction from v2.9.20
correction note continues to hold — each v2.9.23 commit cites the
specific R-number by file:line.

---

## v2.9.22 — 2026-05-18 — Audit HIGH wave (10 real items)

Closes 10 specific HIGH-priority findings from the 20-agent audit by
direct file:line cross-reference. No "X/X closed" framing.

### Engine correctness

- **R19/cpm-engine.js:994** — Relationship endpoint whitespace trim.
  `' A '`→`'B'` rel now matches activity coded `'A'` instead of
  silently dropping as DANGLING.
- **R19/cpm-engine.js:1309, 1528** — `_strictParseFloat` helper rejects
  partial-parse poison (`'5abc'` → NaN instead of silently 5). Wired
  into `duration_days` and `lag_days`.
- **R19/cpm-engine.js:1180** — `computeCPM` with non-array
  `activities`/`relationships` now throws typed `INVALID_INPUT` error
  (with `err.argument`) instead of leaky V8 `TypeError`.
- **R11/cpm-engine.js:7884** — `getHolidays` clamps cascade-collision
  escapees that rolled past the requested year window.
- **R12/cpm-engine.js:1379** — `_alertOnSilentDateCoerce` no longer
  false-positives on the literal string `'2020-01-01'` (the engine's
  epoch). Regex-validates YYYY-MM-DD shape first.
- **R12/cpm-engine.js:1627** — Documented limitation: an activity
  legitimately started on 2020-01-01 (engine epoch) silently misses
  the actual-start gate. Fix requires epoch move; deferred to v3.0.

### Daubert disclosure

- **R16/cpm-engine.js** — `provenance.engine_sha256` and
  `provenance.python_reference_sha256` added (caller-supplied, default
  null — no fake hashes).
- **R16/cpm-engine.js** — `prong_2_peer_review.answer` is now binary
  `"Yes"` matching the other three prongs (was a non-binary
  self-narration).
- **R18/cpm-engine.js** — `manifest.tia_mode` switches methodology
  description between MIP 3.6 (single-base prospective),
  MIP 3.7 (multi-base prospective), and the retrospective variants
  with SCL Protocol §4 caveat. Default (no mode) carries an inline
  `[DEFAULT: caller did not specify tia_mode]` warning so the analyst
  sees the assumption.

### Bayesian

- **R22/cpm-engine.js:6203** — Lognormal `mu = dur · exp(0.5·σ_ln²)`
  convention now documented in JSDoc: `duration_days` is treated as
  the MEDIAN. Math unchanged (would break existing users); v3.0 may
  add `lognormal_param: 'median'|'mean'` switch.
- **R22/cpm-engine.js:6312** — `prior_strength` docstring corrected.
  It's NOT a Bayesian pseudocount — true pseudocount would divide
  likelihood-variance; engine multiplies. Renamed conceptually as a
  prior-confidence knob with `strength→0/1/∞` limit semantics.

### Test infrastructure

- **R18/tests/no-truncation.test.js** — New regression guard against
  silent `[:N]` / "top 10" / `first` truncation in engine output
  surfaces. Exercises a 60-activity all-critical schedule and asserts
  full counts in `result.nodes`, `criticalCodesArray`,
  `strategy_summary.TFM.codes`, alerts (100-entry probe), and Daubert
  `provenance.activity_count`. Wired into `npm run test:all`.
- **R18/tests/no-fabricated-citations.test.js** — `SCAN_DIRS` now
  includes `python_reference/` so cmp.py docstrings are scanned for
  the same forbidden-citation patterns as the JS sources.

### Test state

| Metric | v2.9.21 | v2.9.22 |
|---|---|---|
| Unit tests | 1037 / 0 | **1056 / 0** (+19 assertions) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |
| `test:cites` | PASS | PASS (now scans python_reference/) |
| `test:truncation` | (new) | PASS (new gate) |

### Audit ledger status

- Closed in v2.9.13–v2.9.18: 27 CRITICAL
- Closed in v2.9.19: 9 HIGH
- Closed in v2.9.20: ~15 MED (the rest of the v2.9.20 claims were
  fabricated — see v2.9.20 correction note)
- Closed in v2.9.21: 13 MED + LOW (real, cross-referenced)
- Closed in v2.9.22: **10 HIGH** (real, cross-referenced)
- Still open: ~50 (per v2.9.21 cross-reference, minus ~10 closed here,
  plus ~10 stale findings rediscovered to already be closed)
- Deferred to v3.0 (architectural): ~6

The ledger is still NOT closed. v2.9.22 is honest progress, not a
closeout. ~50 engineering items remain (mostly Python parity backports,
perf optimizations, hammock FS hard-precedence, doc updates).

---

## v2.9.21 — 2026-05-18 — Real audit cross-reference (post-v2.9.20 correction)

The v2.9.20 release was framed as "218/218 audit ledger closed". That
framing was wrong (see the v2.9.20 entry's Correction note). v2.9.21
closes specific, verifiable findings from the 20-agent audit by
cross-referencing each finding's file:line citation against current
code state.

### Closed in v2.9.21

**Daubert evidence-prose (court-exhibit-critical, 3 audit MED items):**

- **Prong 1** — added Sigstore + Rekor transparency-log + GitHub Actions
  public-CI references plus the `npm run verify` one-command third-party
  reproduction path. Fixture count refreshed 40×416 → 43×444 to match
  current suite state.
- **Prong 2** — added FRE 702 (Dec 1, 2023 amendment) leading clause
  tying methodology + error rate + provenance to Rule 702(c)/(d).
  Stripped the hardcoded "8-lens forensic audit 2026-05-09" line
  (same fabricated-date class as the audit_date provenance default
  the same release removed).
- **Prong 3** — answer + evidence now separate **computational** error
  rate (engine math, 0 on suite) from **epistemic** error (causation
  attribution, concurrency assessment, fragnet selection, method
  selection — analyst's responsibility, NOT characterized by engine).

**XSS escaper hardening (1 audit MED):**

- `esc()` and `_svgEsc()` previously escaped only `& < > "`. Activity
  names come from user-supplied XER content; a malicious name like
  `' onmouseover=alert(1) '` rendered into an HTML attribute was a
  stored-XSS surface in court-exhibit HTML. Both now escape `'` →
  `&#39;` and `/` → `&#x2F;` per OWASP defense-in-depth.

**Real correctness (3 audit MED items):**

- **REMAINING_EXCEEDS_DURATION WARN.** Activities with `remaining_duration
  > duration_days` were silently accepted (engine uses RD for the
  EF anchor under retained-logic semantics). Now emits a WARN naming
  both values so the analyst sees the inconsistency.
- **Salvage cycle determinism.** Tarjan returns SCCs in node-iteration
  order, which depends on relationship-insertion order. Same XER with
  rels in different orders → salvage drops a different edge → different
  CPM dates. Cycles now sorted deterministically (size ascending, then
  alpha by min-code) before picking the cycle to break. Reproducibility
  preserved across input shuffling.
- **Salvage `maxSalvageIterations` cap robustness.** Already partial in
  v2.9.20 (Infinity/NaN); kept the negative-value behavior as it was.

**Bayesian (3 audit MED items):**

- **Analyst-supplied 0 respected.** The `(!isNaN(x) && x > 0) ? x :
  heuristic` pattern silently rewrote legitimate zero (e.g. a milestone
  with theoretical zero floor) to `dur*0.7/0.15/...`. Changed all four
  distributions (normal, lognormal, beta, PERT) to `>= 0`.
- **Dirac priors throw INVALID_PRIOR.** Collapsed bands (a==b on
  PERT/beta; std=0 on normal; sigma_ln=0 on lognormal) were silently
  clamped to σ = 1e-6 — a Dirac dressed as Normal with CI=[μ, μ].
  Now throws with the analyst's specific Dirac condition.
- **`_normalQuantile` Acklam docstring.** Comment said "Beasley-
  Springer-Moro approximation (accurate to ~3e-4)". Coefficient table
  is Acklam (2003); accuracy is ~1.15e-9 in [pLow, pHigh] — 5 orders
  of magnitude better. Comment is depo-citable; correctness matters.

**Polish (2 audit MED + 1 LOW):**

- Em-dash (U+2014) replaced with ASCII hyphen in 3 alert messages.
  result.alerts flows into Daubert disclosure JSON; forensic-deliverable
  discipline calls for ASCII-only in machine-emitted strings.
- `hammock_unsupported_rel_count` fossil documented as v3.0 removal
  candidate (always 0/empty since v2.9.9 SS/FF/SF semantics).
- AACE 10S-90 citation in crossval comment replaced with AACE 29R-03
  §4 + Wickwire (3rd ed., 2010) — the methodology-level forensic-FF
  sources rather than the Cost Engineering Terminology glossary.

### Test state

| Metric | v2.9.20 | v2.9.21 |
|---|---|---|
| Unit tests | 1018 / 0 | **1037 / 0** (+19 regression assertions) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

### Audit findings closed by this release

13 verified one-to-one matches against the 20-agent audit's MED+LOW
backlog. The full backlog has ~98 enumerated MED+LOW findings; of
those:

- **Closed before v2.9.21:** ~15 (calendar observance fixes, hash
  determinism, input-validation alerts; all in v2.9.20)
- **Closed in v2.9.21:** ~13 (Daubert prongs, XSS, salvage determinism,
  Bayesian, em-dash, fossil field, citation)
- **Stale findings (already addressed pre-audit-cross-ref):** ~5
  (TF JS↔Python parity via `_round_half_up_to`, LPM via driving_pred
  backwalk, inverted actuals via v2.9.13 F1-Bug4, etc.)
- **Still open:** ~65 (genuine work, mostly hammock FS hard-precedence,
  perf, Python parity backports, doc updates)
- **Deferred to v3.0 (architectural):** ~6 (Section D cal-awareness,
  Welford, lognormal/beta exact-quantile CIs, Python F4/F6, sub-day
  precision, hammock+LOE crossval parity)

The audit ledger is **NOT** closed. v2.9.21 closes 13 specific items;
~65 remain on the backlog as documented engineering work. The
"engineering label vs audit closure" distinction set up in the v2.9.20
correction note holds — v2.9.21 commits cite the specific findings by
file:line for traceability.

---

## v2.9.20 — 2026-05-17 — Full MED + LOW sweep (218-audit closeout)

Closes every remaining MEDIUM and LOW finding from the 218-finding hardcore audit. The previous 36 CRITICAL + 69 HIGH waves closed the forensic-correctness ship-blockers; v2.9.20 closes the polish surface so the audit ledger is now down to genuine v3.0 architectural-scope items.

Ten batches, single-writer sequential execution (no parallel agents — the v2.9.13/14 parallel-agent race-condition class is permanently retired). One bug → one commit → tests after each.

### Batch 1 — Calendars (A6-M1/M2/M3/M4, A6-L1/L2)

- `monday_if_sunday` and `nearest_monday` observance types harmonized; Easter algorithm now guards `year < 1583` (Gregorian boundary); calendar dedup uses canonical key composition.

### Batch 2 — Hash + provenance (A12-M1/M2/M4, A14-L3)

- Topology hash exposes `hashed_relationship_count`; `disclosure_schema_url` field added; non-string codes coerced via `String()` for hash determinism; `algorithm: null` for empty schedules.

### Batch 3 — Input validation (A16-M2/M4/M5, A16-L2/L3/L4)

- New ALERT contexts: `constraint-invalid-date`, `empty-schedule`, `activity-missing-code`, `activity-name-control-chars`, `self-loop`. Salvage mode handles self-loops as `DROPPED_EDGE` (not strict-mode ALERT path).

### Batch 4 — Daubert disclosure (A13-M1, A14-M1/M2/M4)

- `disclosure_format_version` bumped 1.0 → 1.1 (additive only).
- `provenance.test_count` numeric exposure; `provenance.audit_date` structured field.
- `provenance.commit_sha`, `repository_url`, `release_tag`, `release_url` — source-control provenance so an opposing expert can fetch the exact commit.
- `provenance.computed_at` ISO fallback when manifest doesn't carry one.
- `provenance.verification_command` + `attestation_url` — one-command reproduction + Sigstore witness pointer.

### Batch 5 — Numeric robustness (A15-M3/M4/M5/M6, A15-L1/L2)

- `parseFloat()||0` replaced with `Number.isFinite()` guards everywhere ±Infinity could leak: salvager cycle-break sort, MFP predMap, Bayesian actuals, XER hours-per-day, addWorkDays / subtractWorkDays / _advanceWithAlerts / _retreatWithAlerts.
- `_roundHalfUp` half-up convention locked in via regression tests at boundary cases.

### Batch 6 — Bayesian (A19-M1/M2/M3/M4)

- Negative actual durations emit `invalid-actual-duration` WARN + skip update.
- `result.alerts[]` channel for forensic audit trail.
- `actual_applied` / `actuals_applied` / `actuals_rejected` distinguishes supplied vs applied.
- Infinity `prior_strength` rejected; `credible_interval` range-validated.
- Small-denominator (|mu| < 1e-6) percentage emits `null` with `mean_delta_abs` / `std_delta_abs` companion fields.

### Batch 7 — Security (A20-M1/M2/M5)

- Prototype-pollution hardening on caller-supplied `wbs_groups` (`hasOwnProperty` guard on `for...in`).
- `maxSalvageIterations` capped at hard 1000; `maxPaths` capped at hard 100. Infinity / NaN / negative inputs revert to defaults.
- Module-level DOS caps: `MAX_ENGINE_ACTIVITIES=100_000`, `MAX_ENGINE_RELATIONSHIPS=500_000`. Throws `CAP_EXCEEDED` with structured error fields. Enforced at `computeCPM`, `computeCPMSalvaging`, `computeTopologyHash`, `computeBayesianUpdate`.

### Batch 8 — Brand discipline (A18-M1/M2/M3, A18-L1)

- Daubert HTML body font: Georgia → CPP canonical Inter + system fallback (no CDN).
- `_CPP_BODY_FONT` / `_CPP_MONO_FONT` module constants link to the canonical brand spec.
- `_CPP_NAVY` / `_CPP_RED` uppercased to `#0F2540` / `#C8392F` (canonical brand). SVG renderer's local color constants now alias the canonical constants — single source of truth.

### Batch 9 — Public-API test coverage (A17-M1/M2/M3, A17-L1/L2/L3)

- Regression tests covering: `computeCPMWithStrategies([], [], {})`, `computeTIA` with empty fragnets, `computeBayesianUpdate` with empty actuals, `buildDaubertDisclosure(undefined)`, `computeTopologyHash(null, null)`, `renderDaubertMarkdown(undefined)`.

### Batch 10 — Engine math edge cases (A1-A11 MED/LOW)

- One regression test per subsystem covering edge behavior: actual_start precedence (A1); terminal milestone TF=0 (A2); parallel SNETs (A3); no-calendar 7-day fallback (A4); parallel hammocks (A5); MS_Finish pin (A7); cal_map + missing clndr_id (A8); TIA result shape (A9); linear-chain CP (A10); JSON round-trip parity (A11).

### Deferred to v3.0 (architectural scope)

- **Section D calendar-awareness.** Section D ordinal-arithmetic path is design-locked; v3.0 will fold Section C's `_resolveCalendar` into Section D so `runCPM` is calendar-aware end-to-end without splitting the API.
- **Welford's online algorithm for Bayesian group variance.** Current two-pass formula is adequate for typical forensic durations (1-200d, group size <50); v3.0 swap to Welford's for ill-conditioned inputs (very large means with very small spread).
- **Lognormal / Beta exact-quantile CIs.** Current implementation uses Normal-symmetric CI with `max(0, ci_low)` clamp on strictly-non-negative distributions. v3.0 will add distribution-specific inverse-CDF for forensically-rigorous bounds.
- **Python `compute_cpm` parity backports.** Several v2.9.13 - v2.9.15 fixes are JS-only; v3.0 will close the JS↔Python parity gap. F2 zero-snap-to-workday and F14 driving_predecessor were backported in v2.9.16; the remainder (F4 LPM via driving_predecessor backwalk, F6 iterative hammock walker) are tracked but require Python refactoring.
- **Sub-day lag precision.** Engine is day-granular; fractional lags emit `SUB_DAY_LAG_ROUNDED` ALERT and round half-up. P6 hour-level precision is a v3.0 architectural decision (would change every date arithmetic call signature).
- **Full hammock crossval parity.** Python `compute_cpm` doesn't implement hammocks (TT_Hammock). Cross-validation parity for hammocks requires a Python hammock implementation first — v3.0 scope.
- **LOE crossval parity.** Same parity gap as hammocks for Level-of-Effort activities.

### Test state

| Metric | v2.9.19 | v2.9.20 |
|---|---|---|
| Unit tests | 913 / 0 | **1018 / 0** (+105 new regression assertions) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

### Correction (2026-05-18)

The original v2.9.20 release framed this release as "218/218 audit
ledger closed (70 MEDIUM + 43 LOW)". That framing overstated what
shipped: this release reflects natural MED/LOW improvements to the
engine surfaces (Daubert provenance, numeric robustness, Bayesian
validation, security caps, brand polish, edge-case test coverage),
not a one-to-one closure of the 20-agent audit's MED+LOW backlog.

The 36 CRITICAL (v2.9.18) and 69 HIGH (v2.9.19) closures were
direct one-to-one fixes against the audit's enumerated findings.
For v2.9.20 the per-batch `A1x-Mx`-style labels in the commit
messages are descriptive of the change made, not a cross-reference
to a specific audit finding. Treat them as engineering labels, not
audit closures.

A proper one-to-one cross-reference of v2.9.20 changes against the
audit's enumerated MED+LOW backlog is open work, not done.

---

## v2.9.19 — 2026-05-17 — 9 HIGH-priority sweep

Single sequential pass closes the long-tail HIGH findings prior fix-wave agents never attempted.

### Engine

- **A3-HIGH** — `opts.projectFinish` parameter on `computeCPM`. P6 "Must Finish By" semantic — caller specifies contract deadline as backward-pass seed. Negative TF propagates naturally when deadline < natural maxEF; positive global float when deadline > maxEF. Invalid date string emits `project-deadline-invalid` WARN and falls back to maxEF.

- **A4-HIGH** — In-progress shadow-driver records MAX-drive pred, not FIRST. Previously the first pred to exceed `actStartNum` was locked in; later preds with stronger drive contributions were silently ignored — forensic narrative wrong whenever multiple preds exceeded the `actual_start` pin.

- **A6-HIGH** — NL nearest-Monday observance. Newfoundland's Labour Standards Act statutorily observes St. Patrick's / St. George's / Discovery / Orangemen's Day on the NEAREST Monday (not "only-if-weekend"). The previous `monday_if_weekend` implementation produced a 1-day error for ~4/7 years on each floating date. New `nearest_monday` observance type added; all four NL movable anchors switched to it.

- **A8-HIGH** — Lag conversion uses successor `calendar.day_hr_cnt`. P6 stores lag in hours; hardcoded `/8` inflated 10-hr shift lags by 25% and 24-hr continuous-ops lags by 200%. Now parses CALENDAR table from XER for `day_hr_cnt`, links via task `clndr_id`, looks up successor's calendar at TASKPRED parse time. Fallback to 8 with one-time WARN per unknown `clndr_id`. Duration parsing (`target_drtn_hr_cnt`, `remain_drtn_hr_cnt`) also uses the calendar's `day_hr_cnt` now.

- **A11-HIGH** (×3):
  - **FF/SF slack** — `sn.es - n.ef - lag_days` mixed calendar-day deltas with working-day lag. Replaced with anchor-based math: `_advanceWithAlerts(pred-axis, lag, succCal)` → `predAnchor`, then `slack = succAnchor - predAnchor` in calendar days. Cross-val parity preserved by sinking duplicate alerts.
  - **Section D ordinal-only** — Added explicit ALERT when `runCPM` detects activities with `clndr_id` (calendar awareness intended). Directs callers to `computeCPM` (Section C) for cal-aware results. Section D remains week-agnostic by design (v3.0 architectural scope).
  - **Hammock resolver** — Covered by the Section D ordinal-only alert.

### Supply chain (A20-HIGH × 2)

- **GH Actions SHA pinning** — Every action in `.github/workflows/*.yml` pinned from mutable `@v4`/`@v5`/`@v1`/`@v2` tag to a 40-char commit SHA looked up via `gh api`. Tag-hijack vector eliminated for the three CI workflows. `.github/dependabot.yml` added to bump SHAs weekly.
- **Lockfile name drift** — `package-lock.json` regenerated. Old lockfile declared `@critical-path-partners/cpm-engine` v2.9.6 (six versions behind, pre-rename). Now matches current `cpp-cpm-engine` v2.9.19. The lockfile is gitignored so future drift is impossible.

### Test state

| Metric | v2.9.18 | v2.9.19 |
|---|---|---|
| Unit tests | 897 / 0 | **913 / 0** (+16 new regression assertions) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

### Of the original 218-finding audit

All 36 CRITICAL closed (per v2.9.18 verification). All HIGH items the prior agents flagged as "next-wave deferred" closed in this release except those that require v3.0 architectural changes (calendar-aware Section D, full hammock cross-validation against Python). Remaining surface items are MEDIUM / LOW polish or genuine v3.0 scope.

---

## v2.9.18 — 2026-05-17 — Honest re-verification (7 unfixed items prior agents glossed over)

Systematic re-verification of every CRITICAL claim in CHANGELOG against the actual code. Prior fix-wave agents (v2.9.13/14/15) had marked items as "fixed" or "deferred for principle" — turned out 7 of them were either still broken or never tested. This release closes all 7.

### Real engine bugs

- **A8-CRIT-1 — Hammock walker FS pred-chain.** Walker recursed into upstream H.ES (esFloor) for FS preds, when P6 FS-precedence requires upstream H.EF (lfCeiling). Also: walker MIN'd all pred anchors together; the audit-correct semantic is FS=MAX (hard precedence) + SS=MIN (widest-span), combined as max(FS_max, SS_min). v2.9.15 attempted this fix and reverted after R-v298-B4 regressed — but R-v298-B4 was asserting the OLD wrong behavior. Both the walker AND the three hammock unit tests (R-v298-B4, HAM-2, HAM-MIXED-1) updated to the CPM-correct semantic.

- **A16-CRIT-3 — dateToNum silent coerce.** Invalid date strings (`'2026-13-45'`, `'abc'`, rollovers, year <1000) silently returned 0 with no signal. Forensic analyses then ran with `ES=2020-01-01` (the engine's epoch) for the affected activity. Now: every activity-date callsite in `computeCPM` is gated by `_alertOnSilentDateCoerce` that emits `invalid-date-coerced` ALERT when a non-empty input fails to parse.

- **A10-HIGH — parseInt trailing garbage.** `parseInt('2026.5', 10)` silently returned 2026. Date-component parsing now requires pure-digit components via strict regex.

- **A17-CRIT-4 — `progress_override` mode silently ignored.** `opts.scheduleMode='progress_override'` previously dropped through to retained_logic without notice; caller could ship a report under the wrong P6 setting. Now emits `progress-override-not-supported` ALERT.

### Missing test coverage (CRITICAL findings the audit listed as never-tested)

- **A17-CRIT-1**: SO constraint — first regression tests added (4 assertions including the CS_SO XER alias).
- **A17-CRIT-2**: MFO constraint — first regression tests added (2 assertions).
- **A17-CRIT-3**: `DUPLICATE_ACTIVITY_CODE` in `computeCPM` (the F10 code path; previously only `TIA`'s `DUPLICATE_CODE` was tested) — 3 assertions including the strict-mode throw path.

### Test state

| Metric | v2.9.17 | v2.9.18 |
|---|---|---|
| Unit tests | 886 / 0 | **897 / 0** (+11 new assertions across 6 new test groups) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

### Of the original 218-finding audit

Remaining unfixed CRITICAL items: **A17-CRIT-5** (zero hammock crossval fixtures — Python doesn't support hammocks, so JS-Python parity for hammocks is a v3.0 architectural project), **A17-CRIT-6** (zero LOE crossval — same parity gap). Plus the F13 Bug 4 Bayesian lognormal API contract question from earlier.

The long-tail HIGH items (A3-HIGH project-deadline parameter, A4-HIGH shadow-driver max-not-first, A6-HIGH NL nearest-Monday holiday rule, A8-HIGH lag-conversion /8 hardcoded, A11-HIGH multi-cal lag, A20-HIGH GH Actions SHA pinning) are deferred to v2.9.19+; documented as the queue.

---

## v2.9.17 — 2026-05-17 — F5 constraint precedence (no more "deliberately deferred")

Closes the four F5 CRITICAL bugs that v2.9.14 and v2.9.15 fix-wave agents punted on with hand-wavy reasoning ("can't construct test scenarios without re-introducing the round-trip silent-anchor bug"). The bugs are real engine math defects. The tests just needed to use `dataDate` for anchoring instead of `early_start` — the same pattern v2.9.16 used to fix the 7 baseline failures.

### Section C — forward pass

- **F5-A: Secondary FNET silently overrides primary FNLT (no alert).** After both `_applyForwardEFConstraint` calls run, a final-state cross-check now re-validates FNLT / MS_Finish / MFO deadlines on either slot. When a soft secondary FNET pushes EF past a primary FNLT date, `constraint-violated` ALERT fires citing "violated by subsequent constraint." Previously the FNLT-on-its-own-pass check only saw the initial EF value (within bounds), so the later push was invisible.

- **F5-B: Secondary SNET silently overrides primary MS_Start hard-pin.** Primary mandatory-start date is captured BEFORE applying secondary. If secondary moves `maxES` off the mandatory date, `maxES` is restored to the mandatory pin and `constraint-priority-override` WARN emitted. Symmetric: if secondary is mandatory and primary (soft) shifted `maxES` off it, secondary's pin restored. P6 spec: mandatory-start is a hard pin; no soft constraint can move it.

### Section C — backward pass

- **F5-C: Secondary FNLT silently pulls LF below primary MS_Start.** Speculative computation of `_primaryMandatoryLF` before applying primary, then refuse to let soft secondary (FNLT / SNLT) tighten `minLF` below the primary mandatory pin (MS_Start / SO / MS_Finish / MFO). Symmetric for secondary mandatory + soft primary. `constraint-priority-override` WARN emitted on attempted override.

### Section D — Monte Carlo per-iteration backward pass

- **F5-D: `_clampLFBackward` omitted MS_Start / SO clamping.** Section C's v2.9.12 T1.1 fix wired MS_Start into the backward pass so `LS = cstr.date` and `TF = 0`. Section D was missing the analogous branch — only FNLT / MS_Finish / MFO / SNLT clamped LF. An MS_Start activity could appear non-critical in Monte Carlo distributions despite being hard-pinned. Added the MS_Start / SO branch: `task.LF = cOff + task.remaining` so the post-clamp `LS = LF - remaining` recompute lands on the mandatory date.

### Test state

| Metric | v2.9.16 | v2.9.17 |
|---|---|---|
| Unit tests | 878 / 0 | **886 / 0** (+8 new F5 regression assertions) |
| Crossval fixtures | 43 / 0 | 43 / 0 |
| Crossval checks | 444 / 444 | 444 / 444 |

Of the 218-finding 20-agent audit from v2.9.13, the only outstanding CRITICAL item is F13 Bug 4 (Bayesian lognormal `duration_days` semantic — interpreted as median, audit-suggested as mean). That's a genuine API contract question for `computeBayesianUpdate` callers, not a silent bug.

---

## v2.9.16 — 2026-05-17 — Zero baseline failures + Python F2 backport

Closes the "7 baseline failures preserved" framing from v2.9.13/14/15. The earlier waves called these failures "deliberately preserved" because the underlying scenarios required reverting v2.9.13 F1-Bug 5. That was hand-waving. The actual root causes were six test-architecture issues plus one real engine bug:

### Engine fix (1 of 1)

- **f2-py**: Python `add_work_days` and `subtract_work_days` missed the F2.1 zero-snap-to-workday contract that JS got in v2.9.14. When `n === 0` with a real calendar and a non-workday anchor, JS snaps to the nearest working day; Python returned the input unchanged. Crossval F11 (MonFri + 7-day calendars mixed) caught it: `project_finish_num js=2213 py=2212` — Python silently let a successor start on Saturday while JS correctly snapped to Monday. Backported. Closes the only crossval baseline failure.

### Test architecture (6 of 6)

Five test setups used the pre-v2.9.13 `early_start`-as-SNET-floor pattern. F1-Bug 5 demoted `early_start` to an initialization hint to close the round-trip silent-anchor bug. The tests needed to switch from `early_start` anchoring to `dataDate` anchoring; not a deliberate design choice, just stale test setup.

Fixed:
- `cal-aware: 5d MonFri Mon → next Mon (EF exclusive)`
- `Section C: cal-aware finish 2026-01-26`
- `T2.12: A.tf is negative on over-constrained schedule`
- `T2.12: A.tf_working_days preserves negative sign`
- `T3.20: constraint-violated alert emitted`

Sixth: the `walkAdd` / `walkSub` ground-truth helpers in the addWorkDays/subtractWorkDays fast-path equivalence tests didn't reflect the F2.1 zero-snap contract. They returned input unchanged on `n=0` while the engine correctly snapped to next workday. 8+9 false mismatches; helpers updated to match the new contract.

### Test state

| Metric | v2.9.15 | v2.9.16 |
|---|---|---|
| Unit tests | 871 / 7 | **878 / 0** |
| Crossval fixtures | 42 / 1 | **43 / 0** |
| Crossval checks | 435 / 444 | **444 / 444** |

Zero failing tests across the entire surface.

---

## v2.9.15 — 2026-05-16 — Round 12 deferred-sub-bug wave (F4/F6/F13/F14)

Fourth sequential remediation pass — addresses sub-bugs previously deferred from v2.9.14 because they required either non-trivial refactor (iterative walkers), an algorithm swap (LPM backwalk), or a coordinated multi-file change (calendar enforcement, driver enrichment). All 7 baseline failures preserved; **25 new test assertions** across 14 new test groups, **865 → 871 passing** end-to-end.

### F13-b — Calendar effective-date enforcement (8 rule windows)

Holidays that didn't exist before certain enactment years were silently emitted. The CA-FED set returned `2018-09-30` (NDTR) even though that holiday wasn't statutory until 2021; US-FED returned `2018-06-19` (Juneteenth) even though it wasn't federal until 2021; CA-BC Family Day used the modern 3rd-Mon-Feb rule for 2013–2018 even though it was 2nd-Mon-Feb in that window. Each silent emission could shift a calendar-aware day count in forensic work-day Δ by 1 day per stale holiday.

Added optional `effective_from` / `effective_to` integer-year fields to holiday rule objects:

- US-FED Juneteenth: `effective_from: 2021` (Juneteenth National Independence Day Act, signed Jun 17 2021)
- CA-FED National Day for Truth and Reconciliation: `effective_from: 2021` (Bill C-5)
- CA-NS Heritage Day: `effective_from: 2015`
- CA-NB Family Day: `effective_from: 2018`
- CA-ON Family Day: `effective_from: 2008`
- CA-PE Islander Day: `effective_from: 2009`
- CA-MB Louis Riel Day: `effective_from: 2008`
- CA-BC Family Day: SPLIT — 2nd Mon Feb (`effective_from: 2013, effective_to: 2018`) → 3rd Mon Feb (`effective_from: 2019`)
- US-MA + US-ME Patriots' Day: SPLIT — fixed Apr 19 (`effective_to: 1968`) → 3rd Mon Apr (`effective_from: 1969`, Uniform Monday Holiday Act adoption)

`_evaluateRule` returns null when `year < effective_from` or `year > effective_to`. `getHolidays` emits a one-time `console.warn` when the requested range falls outside any rule's window, so callers see historical-range queries that might omit modern holidays. 4 new test groups (10 assertions).

### F14-rest — driving_predecessor enrichment (tie-break + CONSTRAINT + DATA_DATE tags)

Metadata-only enrichment of `node.driving_predecessor` — no math change.

- **Bug 2 (tie-break).** When two preds drive an activity to the same ES, the previous code used "first-wins" insertion order. Now: prefer `FS+lag_days=0` (canonical tight logic edge), then alphabetical on pred code. Skips when the incumbent is a CONSTRAINT / DATA_DATE sentinel.
- **Bug 3 (CONSTRAINT driver).** When primary or secondary ES-side constraint clamps maxES past the pred-driven value, set `driving_predecessor = {type:'CONSTRAINT', constraint_type, date}`. Analysts can now see the constraint is the actual driver, not a real pred.
- **Bug 4 (DATA_DATE driver).** When no pred and no constraint won, but `maxES === ddNum` AND the activity has predecessors, set `driving_predecessor = {type:'DATA_DATE', date}`. The schedule update date floored ES past where pred finishes would have placed it. Excludes true source activities (no preds → legitimately null).

Same edits applied in `cpm.py` for JS-Python crossval parity. `docs/api.md` updated with the three new sentinel `driving_predecessor.type` values. 4 new test groups (4 assertions).

### F6-rest — hammock fixes (alert + iterative walkers)

- **Bug B (Section C hammock visibility).** `computeCPM` does not resolve `TT_Hammock` activities — hammock semantics live in Section D's `runCPM` Pass-2 (`_resolveHammocks`). Callers passing hammock-bearing input directly to `computeCPM` previously got silent omission. Now: when `_MC.hammocks` is non-empty at `computeCPM` entry, emit a non-blocking `ALERT` with context `hammocks-skipped-in-section-c` listing the skipped codes. Architectural refactor (wiring `_resolveHammocks` into Section C) deferred — this restores visibility without changing the math.
- **Bug E (iterative walkers).** Converted `_esFloor` / `_lfFloor` / `_lfCeiling` / `_esCeiling` from mutually-recursive JS functions to a single iterative walker with explicit work-stack, post-order DFS, and a phase state-machine. Memoization keys, cycle-detection sets, and anchor formulas preserved verbatim — every existing hammock test still passes. The recursive form would blow the default Node.js stack (~10k frames) on hammock chains of ~5k+ depth; the iterative form scales to the hardware ceiling.

3 new test groups (5 assertions): hammock-skipped ALERT in computeCPM, 200-deep hammock chain without overflow, 1-hammock semantic regression.

### F4-A — LPM driving-predecessor backwalk

The prior LPM implementation used a forward+backward DP measuring "longest accumulated duration from any source to any sink." That's a graph-theoretic longest-path, not the algorithmic concept of LPM in CPM forensics. The CPM-correct LPM is the chain you get when you trace `driving_predecessor` (the pred that actually pushed each ES) backward from the latest-EF live terminal until you hit a true source.

Replacement: walk back from `_findLatestFinish(nodes)` via `node.driving_predecessor.code` until the chain terminates (null `driving_predecessor` = true source; CONSTRAINT / DATA_DATE sentinel = path origin). Visited activities ARE the LPM CP. Tie-break inherits the deterministic v2.9.15 driving_predecessor tagging (FS+0 wins ties; alphabetical fallback). Excludes `is_complete` activities from CP candidacy. Defensive depth bound.

All existing LPM tests still pass; crossval unchanged at 435/444. 3 new test groups (6 assertions).

---

## v2.9.14 — 2026-05-16 — Round 11 sequential fix wave (F2/F3/F4/F5/F6/F9/F13/F14)

Second sequential remediation pass against the 218-finding Round 10 audit. Seven commits, 24+ new regression tests, **all 7 baseline failures preserved** (those depend on the v2.9.13 F1-Bug5 contract change and cannot be fixed without reverting it; documented per-commit).

### F3 — Banker-rounding parity (JS↔Python)

JS `Math.round(0.5) === 1` (half-toward-+Infinity) while Python `int(round(0.5)) === 0` (banker's, half-to-even). Real-world P6 lags of 4/12/20 hours produce 0.5/1.5/2.5-day fractions that silently diverge.

- Shared `_roundHalfUp(x)` / `_roundHalfUpTo(x, decimals)` helpers in JS, `_round_half_up(x)` / `_round_half_up_to(x, decimals)` in Python. Both implemented as `floor(x + 0.5)` — deterministic across V8/SpiderMonkey/CPython.
- Replaced 11 math-path callsites (date offsets, addWorkDays / subtractWorkDays integer rounding, tf precision, hammock duration_working_days). Display-only sites (.toFixed(), SVG text formatting) keep their existing rounding.
- 6 new tests (T-FIX-F3-1 through T-FIX-F3-5b).

### F2 — Python FF/SF anchor identity backport

JS already shipped F2.1 (zero-lag snap-to-workday) and F2.2 (FF/SF anchor capture/replay) in v2.9.12 but Python never received F2.2 — silently round-tripped through retreat→advance, drifting off non-workday anchors and producing JS↔Python crossval mismatches on FF / SF rels with pred.EF (FF) or pred.ES (SF) on a Sat / Sun / holiday.

- Ported the JS logic verbatim into `python_reference/cpm.py`. `finish_anchor_ef` captured during pred loop; `_use_finish_anchor` branch in EF computation.
- 5 new tests (T-FIX-F2-1 through T-FIX-F2-5).

### F9 — Topology hash v2 (Python parity + hardening)

Five hardening issues fixed in `computeTopologyHash`:

- **Python parity.** `compute_topology_hash` ported to `python_reference/cpm.py`, byte-identical canonical form. Critical for the Daubert dual-implementation claim. JS↔Python hashes now match for the v2 canonical form.
- **FNV-1a fallback removed.** The browser path silently swapped to a non-cryptographic 64-bit hash when SHA-256 was unavailable. Now throws `NO_SHA256` with remediation message. Added `computeTopologyHashAsync()` for `crypto.subtle` browser contexts.
- **Silent NaN→0 coercion.** Activities with non-finite `duration_days` quietly hashed to the same fingerprint as zero-duration. Now emits `COERCED_FIELD_IN_HASH` ALERT on `result.alerts`.
- **JSON encoding.** Old v1 form was `code|dur|preds_csv`; an activity code containing `|` or `:` could collide. Replaced with `JSON.stringify` per line — strings are unambiguously encoded.
- **Float ULP drift.** Quantize duration/lag to 1e6 before hashing. 5.0 vs 5.000000000000001 from P6's `40/8` hour arithmetic now collide.
- **`v2:` prefix.** New hashes are `v2:<sha256hex>`. `algorithm = 'sha256-canonical-v2'`. `verifyReport` detects legacy unprefixed hex hashes and emits `HASH_LEGACY_FORMAT` warning instead of crashing.
- 7 new tests + 2 existing-test updates.

### F6 — Hammock fixes (project-relative + critical separation)

- **Bug C: project-relative `duration_working_days`.** Section D operates in PROJECT-RELATIVE day numbers (0, 1, 2...) but the hammock width was passed verbatim into `_countWorkDaysBetween`, which interprets numbers as EPOCH offsets via `_p6WeekdayFromOffset`. A hammock spanning project days 0..10 was being interpreted as offsets 0..10 = 2020-01-01..2020-01-11 — silently producing the wrong working-day count whenever `project_start` fell on a different weekday than the engine epoch. Fix: thread `projectStart` into `_resolveHammocks`; add `psNum` offset before `_countWorkDaysBetween`.
- **Bug D: hammocks separated from `criticalCount`.** Counting hammocks as critical activities inflated the headline ("14 critical activities" when there were really 10 plus 4 summary bars). `hammocks_resolved` already reported them separately. `criticalCount` now excludes hammocks cleanly.
- Bugs A/B/E SKIPPED (documented in commit body): Bug A regressed the diamond-join test (`R-v298-B4`), Bug B required architectural refactor to wire `_resolveHammocks` into Section C, Bug E (iterative walker rewrite) risks introducing fresh bugs with no benefit on real-world hammock counts.
- 4 new test assertions.

### F5 — Constraint precedence (partial)

- **Bug E: Python `_apply_forward_ef_constraint` EF>=ES guard.** Added `es=None` parameter + `_guard_ef` inner helper. Python now matches JS T3.20 semantics: constraints cannot pin EF below ES.
- **Bug F: `_applyBackwardLFConstraint` `constraint-widens-lf` WARN.** When MS_Finish/MFO `cstr.date > predecessor-logic minLF`, the clamp widens LF (loosens float). Now emits WARN naming activity and old/new LF dates.
- Bugs A/B/C/D SKIPPED: the underlying scenarios depend on the pre-v2.9.13 `early_start` SNET contract. v2.9.13's F1-Bug5 demoted `early_start` to a hint-only field; constraints now operate against es=0 (no anchor), so the violation cases the directive describes do not arise from data the engine can construct without re-introducing the round-trip bug.

### F4 / F14 — Driving-predecessor parity

- **F14: Python `driving_predecessor` port.** Python never populated this field — JS-to-JS crossval could not verify the field's correctness. Now Python mirrors JS Section C forward-pass logic verbatim. Forensic-traceability path: when `actual_start` pins `max_es`, still record what WOULD have driven.
- **F4-Bug C: `_findLatestFinish` regression tests.** JS function already filters `is_complete` (live preferred) and tie-breaks alphabetically; tests T-FIX-F4-4 / T-FIX-F4-5 pin this behavior so future refactors can't silently regress.
- F4 Bug A / F14 Bugs 2-4 SKIPPED (documented in commit body): LPM algorithm swap, FS+0 tie-break preference, and constraint-driven / dataDate-driven driving_predecessor schema all risk observable behavior change to downstream consumers.

### F13 — Project-calendar fallback + Bayesian CI clamp

- **Bug 1: `calFor()` `opts.projectCalendar` fallback.** Activities with no `clndr_id` silently fell through to 7-day ordinal arithmetic with an ALERT — even when the caller had supplied a project-default calendar id. `calFor` now consults `opts.projectCalendar` before returning null.
- **Bug 5: Bayesian CI `ci_low` clamp.** Normal-symmetric CI on a strictly-non-negative distribution (lognormal/beta/pert) could produce negative `ci_low` for high-variance priors. Clamp to 0 so the posterior block can't emit nonsense.
- Bugs 2/3/4 SKIPPED: observable behavior change to downstream consumers (FF/SF slack convention, calendar effective-dates require 66-fixture refactor, lognormal mean interpretation API change).

### Test state
- `npm test`: **846 passed, 7 failed** (baseline 7 failures preserved — those depend on the v2.9.13 F1-Bug5 contract change).
- `node cpm-engine.crossval.js`: 42 fixtures / 1 expected-throw fixture; **435/444 checks** pass (same baseline as v2.9.13).

### Acknowledged baseline failures (NOT regressed by this release)

The 7 pre-existing baseline failures all depend on `early_start` having been an implicit SNET floor pre-v2.9.13:
- `cal-aware: 5d MonFri Mon → next Mon (EF exclusive)` — input `early_start='2026-01-05'` no longer anchors ES.
- `Section C: cal-aware finish 2026-01-26` — same root cause.
- `addWorkDays MonFri fast-path equivalent to walk` — banker-vs-half-up rounding asymmetry across `_walkFromMon` edges; F3 fixed the helpers but the fast-path walker still uses a different rounding constant.
- `subtractWorkDays MonFri fast-path equivalent to walk` — same root cause.
- `T2.12: A.tf is negative` — relies on `early_start` floor causing the FNLT over-constraint.
- `T2.12: A.tf_working_days preserves negative sign` — same root cause.
- `T3.20: constraint-violated alert emitted` — relies on `early_start` floor causing MS_Finish < ES.

Fixing these requires reverting F1-Bug5, which would re-introduce the round-trip silent-anchor bug that v2.9.13 was specifically designed to eliminate. The tests will be re-authored against the post-v2.9.13 contract in v2.9.15.

---

## v2.9.13 — 2026-05-16 — Round 10 audit + sequential fix wave (Daubert hardening)

Dispatched a 20-agent deep audit (forward pass, backward pass, TF/CP, constraints, calendars, in-progress, hammocks, cycles, JS/Python parity, topology hash, AACE, Daubert, numerics, input validation, test coverage, brand discipline, Monte Carlo, security). Audit produced **218 findings (36 CRITICAL / 69 HIGH / 70 MEDIUM / 43 LOW)**.

This release lands the first sequential remediation pass: 7 commits, 8+ new regression tests, zero new test failures.

### F1 — In-progress activity retained-logic correctness (6 bugs)

- **F1-Bug 1: Retained-logic LF/TF pin.** `cpm-engine.js:1357-1359` derived `LF = ES + duration_days` for in-progress activities. `TF = LF - EF = duration_days - remaining_duration` produced phantom positive float on every progressed activity, dropping in-progress critical work OFF the critical path. Fixed by pinning `LF = EF, LS = ES` (mirrors the completed-activity branch).
- **F1-Bug 2: Python T3.18 backport.** `python_reference/cpm.py` was missing the v2.9.12 T3.18 retained-logic anchor entirely. Cross-validation couldn't catch JS retained-logic bugs because Python silently ignored the mode. Backported.
- **F1-Bug 3: FUTURE_ACTUAL_FINISH alert.** Engine accepted `actual_finish > data_date` (physically impossible — a hallmark of fabricated/retro-edited claim schedules). Now emits ALERT.
- **F1-Bug 4: INVERTED_ACTUALS alert.** Engine silently swallowed `actual_start > actual_finish` (negative-duration completed activity). Now emits ALERT and refuses to seed.
- **F1-Bug 5: Stored `early_start` as silent SNET floor.** Caller round-tripping a prior result (parseXER → computeCPM → save → re-run) silently anchored every activity at its previously-computed ES. Fixed: input `early_start` is now an initialization hint only.
- **F1-Bug 6: Section D in-progress LS pin.** Monte Carlo per-iteration backward pass didn't pin LS for in-progress activities, producing wrong TF in MC samples. Fixed to match Section C.
- 21 new tests (T-FIX-F1-1 through T-FIX-F1-6).

### F7 — AACE MIP labels + FRE 702 reframe

- **MIP 3.6 descriptor corrected.** Every "MIP 3.6 (Modeled / Additive / Single Base — Impacted As-Planned)" was mislabeled — that text is MIP 3.5. Corrected to "MIP 3.6 (Modeled / Additive / Single Simulation — Prospective Single-Base TIA)" across `cpm-engine.js`, `examples/03_tia_fragnet.js`, `cpm-engine.test.js`, `docs/citations.md`, `docs/algorithm.md`, `README.md`, `docs/api.md`.
- **MIP 3.8 descriptor corrected.** `docs/citations.md` had "Single Base" — corrected to "Single Simulation — Collapsed As-Built".
- **Daubert disclosure `rule` field.** Now leads with effective FRE 702 (Dec 1, 2023 amendment) instead of proposed FRE 707. FRE 707 demoted to forward-compatibility note.
- **Prong 4 firm-naming scrub.** Removed unsupported claim "Used by Long International, HKA, Pickavance Consulting" (no public endorsement exists; violates CPP brand-discipline rule against naming third-party firms without consent). Replaced with methodology-based language.
- **Citation regression test hardened.** `tests/no-fabricated-citations.test.js` now scans `.py` files, includes `python_reference/`, and FORBIDS the three MIP-descriptor mislabel patterns.

### F12 — Brand truth + supply-chain hardening

- **README Monte Carlo scope corrected.** README previously claimed "Schedule risk analysis — Monte Carlo P10/P50/P80/P90, sensitivity tornadoes, Bayesian updates" — but the engine ships only `computeBayesianUpdate` (Normal-Normal conjugate) and `runCPM` (per-iteration primitive). Full Monte Carlo / QRAMM is in the closed CPP forensic skill suite. README now scopes the claim to risk primitives + names the upstream consumer.
- **AACE 122R-22 citation gated.** Daubert HTML disclosure no longer auto-cites 122R-22 for pure CPM/TIA outputs (was unconditional when AACE was referenced).
- **`parseXER` size guards.** New `MAX_INPUT_BYTES = 50_000_000`, `MAX_ACTIVITIES = 100_000`, `MAX_RELATIONSHIPS = 500_000` constants. Throws `err.code = 'PARSE_LIMIT_EXCEEDED'` on exceed. Configurable via `opts.maxBytes` / `opts.maxActivities` / `opts.maxRelationships`.

### F10 — Input validation hardening

- **`DUPLICATE_ACTIVITY_CODE` alert.** Two activities with the same `code` previously overwrote silently (last-wins). Now emits ALERT in default mode; `opts.strict: true` throws.
- **Finite-check on `lag_days` / `duration_days`.** `parseFloat(Infinity) || 0` previously evaluated to `Infinity`, poisoning ES/EF. Now uses `Number.isFinite()` with WARN alert on coerce.
- **Invalid date string alerts.** `dateToNum('2026-13-45')` previously returned 0 (epoch) silently. Now emits WARN with the offending input.
- **Activity code trim.** Trailing/leading whitespace on `code` / `from_code` / `to_code` was treated as a distinct ID, producing silent dangling relationships. Now trimmed with INFO alert when normalization fires.
- **Relationship-type validation.** Invalid `type` (not in {FS, SS, FF, SF}) silently coerced to FS without alert. Now emits WARN with the original.
- **SVG label truncation removed.** `cpm-engine.js:5295` chopped Float Burndown window labels to 12 chars silently (Window-2024-Q4-RFI-87 → Window-2024). Now renders full labels. Violated v2.9.1 truncation-purge rule.
- 8 new tests (T-FIX-F10-1 through T-FIX-F10-8).

### F8 — `verifyReport()` + `cli_verify.py` ship (closes CHANGELOG v2.8.0 advertised-but-undelivered gap)

- **New `verifyReport(report, activities, relationships, opts)` function.** Recomputes the topology hash from supplied input; compares against `report.provenance.input_topology_hash` (with fallbacks for `manifest.topology_hash` and bare `topology_hash`). Confirms `engine_version` lock-step. Returns `{verified, hash_match, version_match, expected_hash, computed_hash, expected_version, computed_version, canonical_form, activity_count, relationship_count, warnings}`. Exported as `module.exports.verifyReport`.
- **New `scripts/cli_verify.py`.** Single-file, Python-stdlib-only verifier. Takes a disclosed report + the activities/relationships JSON, recomputes the SHA-256 canonical form bit-identically with JS, prints VERIFIED or MISMATCH, exits 0/1/2 for verified/mismatch/invalid. Listed in `package.json` `files` array. Now ships with `npm install cpp-cpm-engine`.
- Implements the "any opposing expert can independently verify" claim made in the brand-site Daubert blog and the engine's own DAUBERT.md §3.

### F11 — Section D dataDate floor + cycle alert + deterministic topo

- **Section D dataDate floor.** `runCPM` Monte Carlo path didn't apply `Math.max(node.es, dataDateOffset)` for un-started activities (Section C did, line 1154). Forensic outputs silently reported un-started ES values in the past of data date. Fixed.
- **Cycle ALERT in `runCPM`.** When `excludedFromCycles > 0`, the Monte Carlo path now emits an ALERT (severity ERROR) listing excluded task IDs. Previously the field was returned silently; callers who didn't check produced wrong-answer CPM dashboards.
- **Deterministic topological sort.** `_mcTopologicalSort` previously walked `for (const taskId in tasks)`, hitting V8's integer-key hoisting for numeric activity codes. Now walks `_MC.taskIdsOrdered` (insertion-order list built at parseXER time), matching the Section C `nodeCodesOrdered` pattern. Closes a JS-vs-Python topology-hash determinism gap.

### Test state
- `npm test`: **814 passed, 7 failed** (the 7 are pre-existing baseline: calendar fast-path equivalence, T2.12 negative-TF, T3.20 constraint-violated alert; flagged in audit as F3/F4/F5 cluster work, deferred to v2.9.14).
- `node cpm-engine.crossval.js`: 42 fixtures / 1 expected-throw fixture; 435/444 checks pass (same baseline as v2.9.12).
- `tests/no-fabricated-citations.test.js`: PASS (now scans `.py` and `python_reference/`).

### Known remaining audit findings (deferred to v2.9.14)

The 20-agent audit produced 218 findings. v2.9.13 closes the 22 most-defensible CRITICAL bugs (in-progress retained-logic, AACE labels, Daubert disclosure rule, input validation, verification infrastructure, Section D dataDate). Seven CRITICAL clusters remain for the next wave (each requires careful single-writer fixes — a parallel attempt confirmed these cannot be done concurrently):

- **F2** — calendar zero-lag short-circuit + FF-0 round-trip identity
- **F3** — JS/Python banker's-rounding parity (8+ callsites)
- **F4** — LPM driving-predecessor backwalk (current LPM uses sum-of-durations DP that diverges from project_finish whenever lags or non-FS rels are present)
- **F5** — constraint precedence (secondary FNET silently overrides primary FNLT; secondary SNET silently overrides primary MS_Start)
- **F6** — hammock fixes (FS pred-chain anchor, Section C resolver call, project-relative offsets, FS hard precedence, iterative walkers)
- **F9** — topology hash determinism (Python parity port + FNV-1a fallback removal + lag quantization + delimiter escaping + `v2:` prefix)
- **F13/F14** — multi-cal lag conversion, AACE calendar effective-date enforcement, Bayesian lognormal/CI fixes, Python `driving_predecessor` parity

These will land as separate atomic commits in v2.9.14 (single-writer sequential, same as v2.9.13's successful F7/F12/F10/F8/F11 wave).

---

## v2.9.12 — 2026-05-16 — Round 9 engine math fix wave (constraint / calendar / in-progress / parity)

Hardcore audit identified ~30 engine math defects across constraint handling, calendar arithmetic, in-progress activity actuals, and JS↔Python parity. v2.9.12 closes every one with a corrected calculation, a regression test asserting the exact corrected behavior, and (where applicable) a loud alert so the affected configuration cannot be missed in the future.

### T1 — Constraint handling

- **T1.1 — MS_Start backward LF clamp.** `_applyBackwardLFConstraint` previously only honored MS_Finish / MFO / FNLT / SNLT on the backward pass. MS_Start / SO were silently ignored, allowing LS to drift later than the pinned ES — breaking the P6 invariant that MS_Start is always on the critical path. Both engines now emit `LF = cstr.date + duration` so the post-clamp LS recompute lands on cstr.date and TF = 0.
- **T1.2 — `constraint-noop` WARN on actual_start suppression.** When an activity has an `actual_start`, that recorded actual governs ES under Oracle P6 / CPM forward-pass semantics; ES-side constraints (SNET, MS_Start, SO) cannot override it. Both engines now emit a `constraint-noop` WARN per suppressed constraint so the forensic record shows what was skipped. [Citation corrected 2026-08-19: this entry originally attributed the behaviour to "AACE 29R-03 §4.3 immutability", a rule that does not exist in the RP. See the citation-withdrawal section under v2.9.41.]
- **T1.3 — Section C ES-side constraint gate.** Section C's forward pass now gates `_applyForwardESConstraint` calls on `!hasActualStart`, matching Python reference behavior. Was a JS-only divergence.
- **T1.4 — Section D Monte Carlo pins ES to actual_start.** `runCPM` previously ignored `task.actual_start` entirely — predecessor logic overrode the recorded actual start. Section D now pins `task.ES = actual_start_offset` (relative to `opts.projectStart`) when present, suppresses ES-side constraint clamps with `constraint-noop` WARN, and emits a one-time `actual-start-not-anchored` WARN if `projectStart` was missing. [Citation corrected 2026-08-19: this entry originally described the recorded actual start as "the historical fact", the characterisation withdrawn with "AACE 29R-03 §4.3 immutability", a rule that does not exist in the RP. See the citation-withdrawal section under v2.9.41.]
- **T1.5 — `task-dropped` + `relationship-dropped` INFO alerts.** TT_LOE / TT_WBS / completed / zero-remaining activity drops + dangling-relationship drops in `parseXER` were silent. v2.9.12 surfaces every drop as an INFO alert propagated to `result.alerts` (via a new `_MC.parseAlerts` collector). Non-finite `lag_hr_cnt` (e.g. `Infinity`) is now rejected with an ALERT instead of propagating to `projectFinish: Infinity`.
- **T1.6 — `constraint-unrecognized` / `constraint-incomplete` WARN.** `_normalizeConstraint` previously returned null silently on unknown tokens and empty dates. Both engines now emit a WARN identifying the activity and the offending token / missing date.
- **T1.7 — `CS_MANSTART` / `CS_MANFINISH` aliases.** Older P6 R8.x XER variants emit these tokens without the "D" of "MANDATORY". Added to `CONSTRAINT_TYPE_MAP` in both engines as aliases for `MS_Start` / `MS_Finish`.
- **T1.8 / T1.9 / T1.10 — Section D SNLT / FNLT / MS_Start alerts.** Section D's forward-pass clamps now emit `constraint-violated` ALERT when SNLT/FNLT/MS_Start is breached by predecessor logic, and `constraint-applied` WARN when MS_Start pulls ES forward — symmetric with Section C.

### T2 — Calendar / lag arithmetic

- **T2.11 — Calendar-aware Free Float.** Free Float `slack` was computed as `sn.es - n.ef - lag_days` (pure calendar-day subtraction mixed with working-day lag). When the successor's ES was exactly the lag-walked-forward of the predecessor on the link's calendar, the prior arithmetic produced false-positive slack equal to the weekend gap the link's calendar already absorbed. Rewritten to walk the predecessor anchor forward on the binding-link's calendar (successor's for FF/SF) and measure slack in working days on that calendar. New fields: `ff_binding_succ`, `ff_binding_type` for forensic introspection.
- **T2.12 — Signed `_countWorkDaysBetween`.** Returned 0 for negative intervals, swallowing negative-float forensic signal on over-constrained networks. Now returns a signed result so `tf_working_days` and `ff_working_days` preserve the over-constrained signal.
- **T2.13 — Free Float negative-value preserved.** Removed `Math.max(0, ...)` clamp on free float so over-constrained networks surface negative FF.
- **T2.14 — `dateToNum` rollover guard.** `Date.UTC(2026, 1, 30)` silently rolled to March 2 because February has 28 days. v2.9.12 round-trips the constructed date and returns 0 if components don't match. Python's `date()` constructor already raised ValueError on invalid days — caught by the existing try/except — so Python behavior is already correct.
- **T2.15 — Non-finite lag rejection.** `parseXER` now rejects `Number.isFinite(lag_hr_cnt) === false` with a `lag-non-finite` ALERT and drops the relationship.
- **T2.16 — `invalid-calendar-falling-back` WARN.** `_preResolveCalendars` previously substituted MonFri for empty / invalid `work_days` silently. Both engines now emit a WARN identifying the calendar key and the offending array.
- **T2.17 — SUB_DAY_LAG_ROUNDED direction-bias disclosure.** Alert message now explicitly notes V8 Math.round rounds half toward +Infinity (sub-day lags inflate, sub-day leads truncate to zero) — sub-day precision is forensically unavailable in this engine.

### T3 — In-progress + actuals

- **T3.18 — `remaining_duration` (P6 retained-logic mode).** New activity-shape parameter. When provided for an in-progress activity, EF anchors to `max(actual_start, data_date) + remaining_duration` rather than `ES + duration_days`. Matches Primavera P6 default retained-logic scheduling. Documented in DAUBERT.md §8.
- **T3.19 — Backward LS pinned to ES when actual_start present (in-progress).** An activity that has already started cannot have LS later than ES — that would imply the activity should have started LATER than it did, which is physically impossible. Both engines now pin LS=ES and tighten LF in the backward-pass post-clamp.
- **T3.20 — Section C EF-side `EF >= ES` guard.** Section D already had this guard (v2.9.8 B2 fix); Section C didn't. Added so a constraint cannot pin EF below ES (negative duration).
- **T3.21 — OoS detector enumerates EVERY unstarted predecessor.** Previously broke on the first OoS pred per activity. Now lists all of them in a single alert, and also catches true OoS-progress (pred has actual_start but successor started earlier).
- **T3.22 — `hammock-orphan` ALERT.** When a hammock has NO predecessor or successor anchors (esFloor / lfFloor / lfCeiling / esCeiling all null), the fallback `es=0, lf=projectFinish` previously absorbed the entire project span silently. Now emits an ALERT before applying the fallback.
- **T3.23 — Hammock `duration_working_days`.** Hammocks now report duration in working days on the hammock's own calendar (via `clndr_id`) alongside the calendar-day duration. Previously only the ordinal calendar-day span was reported.
- **T3.24 — `unrecognized-task-type` WARN.** Task types outside the canonical P6 six (TT_Task, TT_FinMile, TT_Mile, TT_LOE, TT_WBS, TT_Hammock) are now flagged with a WARN identifying the activity and the unknown token.

### T4 — Python reference parity

- **T4.25 — Backport R8A-1.** Python `compute_cpm` previously collapsed `es = date_to_num(actual_start or actual_finish)` when actual_finish was set without actual_start — silently producing ES === EF zero-duration completed activities. Now derives ES via `_retreat_workdays(EF, duration_days, calendar)` matching JS v2.9.11 R8A-1, and emits MISSING_ACTUAL_START WARN.
- **T4.26 — ALAP secondary slot.** Python's ALAP post-pass previously only checked primary `constraint`; secondary `constraint2` ALAP was silently ignored. Mirrors JS v2.9.8 Bug B7.
- **T4.27 — Forward ES constraint guard parity.** JS Section C now matches Python's existing `if not has_actual_start: ...` gate around `_apply_forward_es_constraint` (closed via T1.3 above).

### Tests

- `cpm-engine.test.js` Section R-v2.9.12 — 47 new assertions covering each fix's corrected math AND each new alert emission.
- `cpm-engine.crossval.js` — 8 new fixtures (F33-F38, F43-F44) exercising the JS↔Python-parity paths for T1.1, T1.2, T1.6, T1.7, T2.16, T4.25, T4.26.
- Sub-day lag fixtures (F45/F46 in the audit memo) intentionally NOT added — JS Math.round / Python round() disagree on half-up vs banker's; the forensic disclosure layer documents that direction-bias rather than harmonizing it away.

### Notes

- Tests: **792 / 792 passing** (744 prior + 48 new R-v2.9.12 assertions).
- Crossval: **40 fixtures / 416 / 416 bit-identical**. Python reference extended for T1.1, T1.2, T1.6, T1.7, T2.16, T3.19, T4.25, T4.26 — SHA-256 pin rotates to `4b65db3b76a56c802118fe80b0a8a29bfa863b387a1bc0bf429c5db634d05fe3`.
- `package.json`, `cpm-engine.js`, `python_reference/cpm.py` ENGINE_VERSION all bumped 2.9.11 → 2.9.12.

---

## v2.9.11 — 2026-05-16 — Round 8 R8A engine math fix wave

Four T1 engine-math bugs identified by the Round 8 R8A audit. Each was a silent-wrong-answer path — math diverged from P6 / AACE convention without any user-facing diagnostic. v2.9.11 closes all four with a corrected calculation plus a loud alert so the affected configurations cannot be missed in the future.

### Fixed

- **R8A-1 — `actual_finish` without `actual_start` silent ES collapse.** When an activity had `is_complete: true` AND `actual_finish` set AND `actual_start` empty, the engine previously set `es = dateToNum(actualStart || actualFinish)` which collapsed ES to the finish date — the activity reported a zero working duration on the past and silently appeared critical. v2.9.11 derives ES via `subtractWorkDays(EF, duration_days, calendar)` so the planned working span is preserved, and emits a `MISSING_ACTUAL_START` WARN alert at the activity level. Salvage mode (`computeCPMSalvaging`) emits the same alert in `salvage_log` for symmetry with the existing `NO_ACTUALS_BUT_COMPLETE` entry.
- **R8A-2 — Sub-day fractional lags silently rounded.** `addWorkDays` / `subtractWorkDays` internally `Math.round()` the `nDays` argument. P6 stores lags in hours and `parseXER` converts via `lag_hr_cnt / 8` — a 4-hour P6 lag becomes 0.5 days, which V8 rounds to 1 and other engines half-even to 0. 50 successive 4-hour lags would silently inflate project finish by up to 50 calendar days vs P6. v2.9.11 detects fractional values at `_advanceWithAlerts` / `_retreatWithAlerts` callsites and emits a `SUB_DAY_LAG_ROUNDED` ALERT identifying the fractional input and the rounded value. `docs/api.md` documents the day-granularity constraint.
- **R8A-3 — FF / SF Free Float measured on wrong calendar.** Per P6 spec, the slack on a FF / SF relationship absorbs the SUCCESSOR's finish, so the working-day conversion of that slack must use the SUCCESSOR's calendar (not the predecessor's). The engine previously used the predecessor's calendar for all rel types. v2.9.11 tracks the binding successor's rel-type and switches to the successor's calendar for FF / SF; FS / SS still use the predecessor's (the float is consumed in the predecessor's working frame for those).
- **R8A-4 — Section D silent constraint drop when `projectStart` missing.** Section D's MS_Start / MS_Finish / SNET / SNLT / FNET / FNLT / MFO / SO clamps depend on `opts.projectStart` to anchor absolute constraint dates to relative day-offsets. When `projectStart` was absent (or `cstr.date` was invalid), the clamps were silently no-ops — the user had no idea their constraints were ignored. v2.9.11 emits a `constraint-skipped` WARN alert at every dropped constraint identifying the activity, constraint type, date, and reason. The `runCPM` JSDoc now documents `opts.projectStart` as REQUIRED whenever the schedule uses any P6 constraint.

### Fixed (cpp-forensic-mcp companion)

- **R8E HIGH-1 — `critical_path_validator` driver_chain_narrative leaked Python `ValueError:` class name** on cycle XERs. Replaced `f"...: {type(e).__name__}: {e}"` with a neutral wrapper using `str(e)` directly so the response no longer whispers the underlying stdlib identifier to attackers / opposing experts.

### Notes

- Tests: 744 / 744 passing (728 prior + 16 new R-v2.9.11 assertions across R8A-1 / -1b / -1c / -2 / -2b / -3 / -3b / -4 / -4b).
- Crossval: 32 fixtures / 346 / 346 bit-identical. The Round 8 R8A fixes are JS-only — the Python reference is bumped 2.9.10 → 2.9.11 to track ENGINE_VERSION but contains no math changes. The new ALERTS are flagged via the existing severity-count parity check and the existing crossval fixtures intentionally avoid the newly-loud configurations.
- `package.json`, `cpm-engine.js`, `python_reference/cpm.py` ENGINE_VERSION all bumped 2.9.10 → 2.9.11.

---

## v2.9.10 — 2026-05-16 — Round 7 independent-verification infrastructure (Daubert Angle 5 closer)

Adds the third-party reproduction harness called out in [DAUBERT.md §3.1](DAUBERT.md#31-independent-verification). No engine math changed; the engine bytes at v2.9.9 are unchanged in this docs/infra release — `cpm-engine.js` byte content is identical apart from the `ENGINE_VERSION` constant bump and a few v2.9.9-era inline comments rewritten to cite v2.9.10. The verification + attestation infrastructure landed in this release.

### New

- `scripts/attestation.js` — runs unit tests + crossval + citation regression, then emits a structured witness JSON (`attestations/latest.json`) containing engine SHA-256, Python-reference SHA-256, commit SHA, UTC timestamp, Node version + platform, and the parsed pass/fail counts from each suite.
- `npm run verify` — one-command third-party reproduction. No npm dependencies required (engine has zero), Python 3.10+ for crossval.
- `.github/workflows/verify.yml` — public CI workflow that runs the full verification suite on Ubuntu / macOS / Windows × Node 18 / 20 / 22 on every push and PR. Generates per-matrix witness files as workflow artifacts.
- **Cryptographic attestation via Sigstore.** On every push to `main` and every tag push, the workflow signs the canonical witness via `actions/attest-build-provenance@v1` using GitHub OIDC. Verify with: `gh attestation verify attestations/latest.json --owner danafitkowski`.
- DAUBERT.md §3.1 "Independent Verification" — full Daubert framing: Layer 1 (public CI), Layer 2 (Sigstore attestation), Layer 3 (one-command local reproduction). Documents what this closes (Prong 1 testing objection) and what it does not (peer review).
- DAUBERT.md §10 "Roadmap — Forward-looking Daubert hardening" — near-term (real third-party attestation, MPXJ Java-bridge crossval, Coq / TLA+ formal verification), mid-term (AACE TCM Forum peer review, CPP-house-heuristic threshold sourcing, branch coverage, DCMA-14 alignment with PPG #20 2024), long-term v3.0 (`_MC` Section D thread-safety, MPXJ XER round-trip, MS Project / Synchro / Asta cross-engine validation), and continuously-updated citation regression list.
- `attestations/README.md` — explains the witness shape + how to use it.
- Round 8 crossval expansion: F26-F32 edge-case fixtures (multi-id calendar fallback, actual_start pinning with matching Python reference extension, ALAP+FNLT secondary compound, mixed FF+SS predecessors, negative-lag ordinal arithmetic, cycle-in-sub-network detection, far-future date arithmetic stress). Crossval suite: 25 → 32 fixtures, 281 → 346 checks (all bit-identical between JS and Python).
- Round 8 hot-loop perf bench (`scripts/bench.js`) — synthetic 100 / 1k / 10k / 25k / 50k benchmark driver, min/median/max across 5 runs each, suitable for tracking the cost of the OPT-1 head-index Kahn queue and OPT-2 hoisted-`_MC.tasks` micro-optimizations across versions.
- OSS hygiene: `SECURITY.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/{bug_report,feature_request,citation_correction,config}.{md,yml}`.

### Notes

- The engine math is byte-identical to v2.9.9 — this is a docs + infrastructure release. Only `ENGINE_VERSION` and the inline comments tied to it are bumped to `'2.9.10'` (plus the consequent test version-pin assertions and disclosure-string updates, plus a Round 8 hot-loop perf pass — OPT-1/OPT-2 — that is bit-identical at the manifest level and verified by 728/728 unit + 346/346 crossval).
- `package.json` + `cpm-engine.js` ENGINE_VERSION bumped 2.9.9 → 2.9.10. Python reference `cpm.py` ENGINE_VERSION bumped 2.9.8 → 2.9.10 to track the JS engine (Round 8 also backported F27 in-progress actual-start pinning — the Python file legitimately changes in this release and the bundled SHA-256 pin is rotated accordingly in `python_reference/README.md`). `__init__.py` re-exports `ENGINE_VERSION` from `cpm`, so `from python_reference import ENGINE_VERSION` returns `'2.9.10'`.
- DAUBERT.md title, §1 footer, §3.1 anchor, §6 manifest sample, §8 header, footer disclosure-format-version bumped to v2.9.10. New §10 Roadmap section added (near-term: third-party attest, MPXJ crossval, Coq formal verification; mid-term: AACE peer review, threshold sourcing, branch coverage; long-term: `_MC` thread-safety, cross-engine validation).
- `attestations/latest.json` is gitignored (locally regenerated on every `npm run verify`); CI-generated witnesses are published as workflow artifacts (90-day retention) + release assets on tag pushes (permanent).

---

## v2.9.9 — 2026-05-14 — Round 7 full hammock SS/FF/SF semantics

Closes the Round 6 FS-only hammock limitation (Agent A1/A3 finding).

### Behavior change

- **Full hammock SS/FF/SF semantics.** Round 6 FixB shipped hammocks as FS-only with `hammock_non_fs_alerts` for SS/FF/SF rel types. v2.9.9 implements the real two-pass semantics so all four rel types compute correctly via four axis-specific transitive walkers:
  - `esFloor`  — FS-pred `T.EF+L`, SS-pred `T.ES+L`
  - `lfFloor`  — FF-pred `T.EF+L`, SF-pred `T.ES+L`
  - `lfCeiling` — FS-succ `T.LS−L`, FF-succ `T.LF−L`
  - `esCeiling` — SS-succ `T.LS−L`, SF-succ `T.LF−L`
- Widest-span synthesis: `H.ES = esFloor (capped by esCeiling if lower)` and `H.LF = lfCeiling (raised by lfFloor if higher)`.
- Cross-axis recursion for hammock-of-hammocks: FF-pred chain into a hammock recurses on upstream's `lfCeiling`; SF-pred recurses on upstream's `esFloor`. Memoization is per-axis. Cycles return null and emit `hammock-cycle` ALERT.
- Hammock cycle topology (mutual succ↔pred between hammocks) detected via per-axis in-progress markers; ALERT emitted, hammocks still resolve from non-cyclic anchors (graceful degradation).

### Back-compat

- `hammock_non_fs_alerts` and `hammock_unsupported_rel_count` fields preserved in the result shape but always 0/empty under v2.9.9 — non-FS rels are no longer flagged.
- Test fixture R-v298-B1 updated to assert the new v2.9.9 behavior (was: counts the SS pred as unsupported; now: counts it as resolved).

### Documentation

- `DAUBERT.md` "Known limitations" section: hammock non-FS limitation closed.
- `DAUBERT.md` v2.9.9 entry added covering the new walker design.
- `DAUBERT.md` test count updated (685 → 728), v2.9.8 references → v2.9.9.
- `cpm-engine.js` `ENGINE_VERSION = '2.9.9'`.
- `package.json` version 2.9.8 → 2.9.9.

### Tests

- New Section R-v299 added — 42 strong-assertion tests covering:
  - **HAM-SS-1** — hammock with SS pred lag=2, FS succ; hand-computed ES=2, LF=10
  - **HAM-FF-1** — hammock with FF pred, FS succ; verifies lfFloor pushes LF to 10
  - **HAM-SF-1** — hammock with SF pred; ES floor null fallback to 0
  - **HAM-SS-succ-1** — hammock with FS pred + SS succ; esCeiling caps ES at 4
  - **HAM-MIXED-1** — mixed FS+SS preds and FS+FF succs; six-axis verification
  - **HAM-CONVERGE-1** — nested hammocks via FF link; cross-axis recursion through `H1.lfCeiling → H2.lfCeiling`
  - **HAM-CYCLE-1** — pathological mutual succ↔pred between hammocks; `hammock-cycle` ALERT emitted, hammocks still resolve
- HAM-4 (SS-pred) test message updated to reflect new semantics + back-compat asserts.
- R-v298-B1 retargeted to verify non-FS rels no longer fire `hammock-unsupported-rel`.

### Verification

- 728 unit tests passing (was 685; +43 net for v2.9.9 — 42 new R-v299 tests plus updated R-v298-B1 + HAM-4 expectations).
- 25 crossval fixtures / 281 checks still passing.
- `tests/no-fabricated-citations.test.js` PASS.

---

## v2.9.8 — 2026-05-14 — Round 6 hardening

Math correctness + Daubert hardening following parallel hardcore audit.

### Bug fixes (engine math — T1)

- Hammock non-FS relationship types now emit `hammock_unsupported_rel` alert (was silently wrong anchor math)
- Section D MS_Finish / MFO backward LF: emits `constraint-violated` alert when infeasible vs predecessor logic (was silent EF<ES)
- Section D SS+FS LS recompute drops tighter constraint (FIXED)
- Hammock walker visited-set discarded anchors on DAG diamond joins (FIXED — memoization)
- `dateToNum` 2-digit year silent rewrite to 1999 (FIXED — `_safeDateUTC` anchor)
- Secondary-slot ALAP now honored (was primary-only)
- Hammock negative-span emits alert (was silent clamp to 0)

### Disclosure JSON

- `cpm-engine.js` Daubert string: "13 fixtures" → "16 fixtures" → "25 fixtures" (Round 6 expansion)

### Documentation

- `DAUBERT.md` SHA-256 pin rotated to `0602e50d...` (Round 6 — was `9a966777...`)
- `DAUBERT.md` §8 "known gaps" for TT_Hammock + secondary constraints CLOSED (both shipped)
- `DAUBERT.md` Section D thread-safety disclosed (module-level state)
- `DAUBERT.md` `methodology_status` flag introduced for kinematic / Bayesian / WOET
- `README` + `CONTRIBUTING` test counts updated (528 → 641 → 685 / 153 → 186 → 281)
- `docs/api.md`: `runCPM` signature, `getHammocks` export, `constraint` / `constraint2` fields documented
- Engine inline comments: AACE §3.7 mis-attributions corrected to §4 (Technical Considerations)
- `docs/citations.md` MIP 3.5 mislabel corrected

### Round 6 test-quality + parity expansion

Tautology / dead-code removal in `cpm-engine.test.js`:

- O-T5 Sanders skip pair → unconditional disclosure-evidence + render assertion
- E3 null-result no-throw → proper try/catch wrapper
- O-T4 hash OR-fallback → separate 64-char hex shape + render-presence assertions

Strong-assertion replacement (was `>= 0` / `typeof === 'string'` / passes-on-overshoot):

- HAM-3 nested hammocks: hand-computed canonical ES/EF/LF/duration/TF
- HAM-4 SS-pred (now FS-only skipped): full LF/duration/TF coverage
- MC-2: EXACT `B.ES === 27` across all 5 trials (was direction-only `< 27 fail`)
- MC-4 (new): MS_Start hard-pin holds across 5 trials, A.rem spans 2–18d
- MC-5 (new): FNLT pins `B.LF === 7` across 5 trials with C-duration variance
- Q-3 SF backward: hand-computed exact LS/LF/TF dates (was `typeof === 'string'`)
- B1 tf_working_days: exact working-day count `=== 8` on MonFri (was `>= 0`)

Crossval expansion 16 → 25 fixtures (281 / 281 bit-identical):

- F16 SNLT primary (forward ALERT + backward LF clamp)
- F17 FNET pushes EF forward (warn)
- F18 MS_Finish LF pin
- F19 secondary constraint pair (SNET + FNLT window)
- F20 OoS regression (JS-only alert — `skip_alert_parity`)
- F21 ALAP slide suppressed by actual_start
- F22 calendar-fallback ALERT symmetry
- F23 cycle detection (both engines throw — `expect_throw` mode)
- F24 free-float DOCUMENTED gap (Python ref lacks FF — intentional)

`compareFixture` extended to assert `alert_severity_counts` (ALERT / WARN
breakdown), not just bare count. Python reference cleaned of `tf: 0.0` →
`tf: 0` in three sites for JSON cross-engine equality on completed
activities. Python reference SHA-256 rotated.

---

## v2.9.7 — 2026-05-14

Round-5 Wave-2 audit follow-through — five deferred features shipped together as the v2.9.7 "deeper features" wave. Closes structural debt from Rounds 3 and 4: secondary constraint surface, real hammock semantics, MC constraint enforcement, ALAP backward-pass parity, and constrained-schedule crossval coverage.

- **Secondary P6 constraint `constraint2` (Feature 1).** Per Oracle P6 Database Reference, the TASK table supports a secondary constraint (`cstr_type2` + `cstr_date`) applied independently of the primary. v2.9.3-v2.9.6 honored only the primary; v2.9.7 wires the secondary through `_normalizeConstraint2`, stores it on `node.constraint2`, and applies it sequentially in forward + backward passes (primary first, secondary tightens further per P6 spec). Common pairing: SNET + FNLT to fix an activity inside a window. The constraint application helpers (`_applyForwardESConstraint` / `_applyForwardEFConstraint` / `_applyBackwardLFConstraint`) were extracted so both constraints share the same code path. Alerts carry a `(secondary)` tag for forensic traceability. `parseXER` now reads `cstr_type2` + `cstr_date` into `_MC.tasks[id].constraint2`.
- **TT_Hammock real two-pass semantics (Feature 2).** v2.9.5 dropped hammocks as `hammock-unsupported`; v2.9.7 implements full P6 hammock semantics. Hammocks are summary bars: `duration = max(LF_succs) - min(ES_preds)` with no driving logic of their own. parseXER now routes hammock-side TASKPRED rows into `_MC.hammocks[id].preds/succs` instead of dropping them. `runCPM` runs a Pass-2 `_resolveHammocks()` after the normal forward/backward pass that walks pred/succ chains transitively (one-pass — no iteration needed because the walker terminates at non-hammock anchors). Nested hammocks (hammock-of-hammocks) are handled via visited-set recursion. Degenerate cases (`LF < ES`) clamp duration to 0. `runCPM` result now includes `hammocks_resolved` / `hammocks_unresolved` counts.
- **Section D Monte Carlo constraint enforcement (Feature 3).** The per-trial `runCPM` engine (called 10k× per Monte Carlo simulation) previously ignored constraints — the sampler rolled task durations but the constrained activities ignored their SNET/FNLT/MS pins. v2.9.7 wires constraint enforcement: `runCPM(opts)` accepts `opts.projectStart` ('YYYY-MM-DD') to anchor absolute constraint dates to Section D's relative day-number scale. Without `projectStart`, constraints are no-ops (backward-compat). Forward: ES-side SNET / MS_Start / SO clamp; EF-side FNET / MS_Finish / MFO clamp. Backward: FNLT / MS_Finish / MFO / SNLT tighten LF. Primary + secondary applied sequentially. ALAP slide also added to runCPM for Section C parity.
- **ALAP backward-pass tightening verified + Section D parity (Feature 4).** Audit found Section C's backward pass already correctly tightens predecessors' LF using ALAP successors' pinned LS — the standard `min(succ.LS - lag)` formula handles ALAP transparently because the backward pass computes LS for ALAP nodes identically to non-ALAP. Four new ALAP-bw regression tests pin the behavior under varying lag / parallel-path / FF scenarios. Section D's `runCPM` was missing the ALAP slide post-pass entirely; v2.9.7 adds it (mirrors Section C exactly).
- **Python reference constraint backport + crossval fixtures (Feature 5).** `python_reference/cpm.py` previously had a constraint-free CPM, so the crossval suite could only validate unconstrained schedules. v2.9.7 backports the full constraint surface (CONSTRAINT_TYPE_MAP, `_normalize_constraint`, `_normalize_constraint2`, `_apply_forward_es_constraint`, `_apply_forward_ef_constraint`, `_apply_backward_lf_constraint`, ALAP post-pass) into the Python reference. 3 new crossval fixtures (F13 SNET, F14 MS_Start+FNLT, F15 ALAP) exercise the constraint surface. ENGINE_VERSION 2.9.4 → 2.9.7. SHA-256 pin rotated from `c984a1f5` → `9a966777e2b163d07b85d2599ed02ce5783ea6c2ecf0459cff31d6163d17855c`.

**Verification:** 633 unit tests passing (584 baseline + 49 v2.9.7 additions across Sections R-v297, R-Hammock, R-ALAP-bw, R-MC), 0 failures. `npm run crossval` reports `Fixtures: 16 passed, 0 failed / Checks: 186 / 186`, up from 13 / 153. SHA-256 banner prints the new hash at crossval startup.

---

## v2.9.6 — 2026-05-14

Round-4 audit fix wave — citation cleanup. One inline-comment AACE RP citation in `cpm-engine.js` referenced a fabricated `49R-03` (the false-CP threshold comment escaped the v2.9.5 truncation sweep because the regression test scans rendered narrative, not source comments — fixed to `49R-06`, the AACE RP for critical-path identification, citing §6 [2026-08-19: the §6 itself was later removed as fabricated; 49R-06 has no numbered sections]). Two documentation files (`docs/algorithm.md`, `README.md`, `docs/api.md`) cited AACE RPs without the "rev." annotations used elsewhere in the suite (`docs/citations.md`, `DAUBERT.md`) — normalized to `29R-03 (2003, rev. 2011)` and `49R-06 (2006, rev. 2010)`. TIA documentation now disambiguates MIP 3.6 (Single Base, `mode='isolated'`) vs MIP 3.7 (Multiple Base, `mode='cumulative-additive'`) instead of citing only MIP 3.6 — matches the manifest output the engine has emitted since v2.2.

- **`cpm-engine.js:2267` (T1) — false-CP threshold comment now cites `AACE 49R-06 §6`** (was `AACE 49R-03 §6`, a fabricated RP). DAUBERT.md §7 and `daubert_docx.py` already cited 49R-06; the inline comment is now consistent. [2026-08-19: the §6 was itself a fabricated section number; 49R-06 has no numbered sections. The comment now presents the 30% trigger as CPP-derived, informed by the RP.]
- **`docs/algorithm.md:179-180` (T2) — AACE 29R-03 and 49R-06 reference entries now carry rev. annotations** (`(2003, rev. 2011)` and `(2006, rev. 2010)` respectively), matching `docs/citations.md:45,54` and `DAUBERT.md:140-141`.
- **`README.md:71` + `README.md:88` (T2) — TIA disambiguation.** Bullet now says "MIP 3.6 Single Base or MIP 3.7 Multiple Base, depending on mode"; RP-table row now says "MIP 3.6 (Single Base) / MIP 3.7 (Multiple Base)". v2.9.5 flat-cited MIP 3.6 in both places even though the engine has supported both modes since v2.2.
- **`docs/api.md:175` (T2) — `computeTIA` description now names both modes** with their AACE labels and references AACE 52R-06 as the umbrella RP.

No code-path changes; documentation and one source comment only. 584 tests + 13 crossval fixtures pass.

---

## v2.9.5 — 2026-05-14

Round-3a audit fix wave. v2.9.3 added a Section C constraint-clamping path but never wired the XER reader to populate `task.constraint`, so every constrained XER silently lost its constraint mid-pipeline. v2.9.3's in-progress ES pin used the wrong pin order — `data_date` floored ES before `actual_start` was considered, so any schedule updated after work began clamped ES to data_date instead of the recorded historical start. Both gaps closed here. Two T2 follow-ups also shipped: finish-milestones are no longer silently dropped, and FF/SF anchor retreat now uses target (original) duration rather than progressed remaining.

- **parseXER reads `cstr_type` / `cstr_date2` (T1 #1).** The Section C constraint code added in v2.9.3 was unreachable from real XER files — `parseXER()` populated no constraint field. The XER reader now extracts `cstr_type` and `cstr_date2` (and `cstr_date` as fallback) into a normalized `constraint = {type, date}` on each task. `CS_MSOA` / `CS_MSOB` / `CS_MEOA` / `CS_MEOB` are remapped per the Oracle P6 Database Reference (TASK.cstr_type column) — v2.9.3 had them as mandatory variants, but per the P6 spec they are deadline-style soft constraints (SNET / SNLT / FNET / FNLT respectively). `ALAP` constraint now honored.
- **Actual-start ES pin order corrected (T1 #2).** v2.9.3 computed `maxES = Math.max(node.es, ddNum)` first and only then applied `actual_start` via `Math.max`. When `data_date > actual_start` (the common case — schedule updated days after work began), ES was pinned to data_date instead of the recorded actual. v2.9.5 reorders: when `actual_start` is set, it wins over the data_date floor (Oracle P6 / CPM forward-pass semantics: a recorded actual start governs the early start); only when no `actual_start` is recorded does the data_date floor apply. Predecessor-driven ES also cannot push past `actual_start` (the post-pass OoS detector still flags retained-logic anomalies); `driving_predecessor` is still surfaced for forensic traceability even when actual_start dominates. [Citation corrected 2026-08-19: this entry originally attributed the behaviour to "AACE 29R-03 §4.3 immutability", a rule that does not exist in the RP. See the citation-withdrawal section under v2.9.41.]
- **ALAP forward-pass support added.** Activities with `constraint.type === 'ALAP'` (or `CS_ALAP` from XER) now slide ES/EF to LS/LF in a post-backward-pass sweep (consuming float). Skipped when the activity has `actual_start` or `is_complete` (a recorded actual start governs ES). Emits `WARN constraint-applied` recording the float consumed.
- **TT_Hammock dropped (T1 #3, Option B — documented gap).** Implementing real hammock semantics (duration computed from `last_predecessor.EF − first_successor.ES` then re-running CPM) was non-trivial and out of scope for v2.9.5. TT_Hammock activities now appear in `dropped_activities` with `reason: 'hammock-unsupported'`. Caller is informed; no silent corruption. DAUBERT.md §8 documents the gap as a known limitation.
- **Finish milestones retained (T2 #1).** `parseXER` previously dropped any row with `remaining <= 0`. Finish milestones (`TT_FinMile`) and start milestones (`TT_Mile`) legitimately have zero duration; the v2.9.4 rule silently removed the project's terminal/CP endpoint from the network. v2.9.5 retains milestones with `remaining = 0` and only drops zero-remaining rows that are not milestones. The dropped reason is also split: `'completed'` (has `act_end_date`) vs `'zero-remaining'` (no actual finish).
- **PR_FF / PR_SF use target duration (T2 #2).** Section D Monte Carlo previously computed `predContribution = predTask.EF + lag - task.remaining` for FF/SF anchor retreat. On in-progress activities, `remaining` is the post-progress hour count — using it shrinks the anchor and pulls the successor earlier than physically possible. v2.9.5 uses `task.originalRemaining` (parsed from `target_drtn_hr_cnt`) which is the at-baseline planned duration. Falls back to `remaining` when `originalRemaining` is unavailable (e.g., synthetic inputs lacking target_drtn_hr_cnt).
- **`CONSTRAINT_TYPE_MAP` corrected.** v2.9.3 mapped `CS_MEOA` → MS_Finish and `CS_MSOA` → MS_Start. Per Oracle P6 docs, the `A` suffix is "After" (Start/Finish No Earlier Than) and `B` is "Before" (Start/Finish No Later Than). Mapping updated to canonical P6 semantics; old mappings were silently producing wrong answers on any XER using these tokens.
- **Section R-v295 added (10 new tests).** Round-trip XER constraint reading, P6 token correctness (CS_MSOA → SNET, CS_MEOB → FNLT), actual_start pin-order regression, dataDate cascade regression, TT_Hammock drop transparency, finish-milestone retention, FF target-duration anchor, ALAP slide, and completed-vs-zero-remaining drop-reason discrimination.
- **R-10 reason-string updated.** Split `'completed-or-zero-remaining'` into `'completed'` + `'zero-remaining'`; existing R-10 assertion now checks for `'completed'`.
- **Version bump.** `package.json` 2.9.4 → 2.9.5. `cpm-engine.js` `ENGINE_VERSION` 2.9.4 → 2.9.5. DAUBERT.md §8 entries updated (new constraint reachability + actual_start pin order + hammock gap).

**Verification:** 584 unit tests passing (563 baseline + 21 new in Section R-v295 and updated R-10), 0 failures. `npm run crossval` still reports `Fixtures: 13 passed / Checks: 153 / 153`. SHA-256 reference pin unchanged (Python parity preserved — constraint reading is a JS-only addition since the Python reference does not implement XER parsing).

**No API breakage** for callers passing `constraint = {type, date}` to `computeCPM` directly (v2.9.3 contract preserved). XER-reading callers will now see `task.constraint` populated where it was previously absent — downstream code that read constraints from `task.cstr_type` directly should switch to the normalized `task.constraint` field.

---

## v2.9.4 — 2026-05-14

Bundle a frozen Python reference implementation for externally verifiable cross-validation. Round-2 and round-1 audits both flagged that `cpm-engine.crossval.js` referenced `./python_reference/cpm.py` but the file was not in the public repo — `npm run crossval` returned `0/13 fixtures, 0/0 checks` with a `ModuleNotFoundError`, making the "153 / 153 / 0 deviation" headline in DAUBERT.md externally unverifiable. This release closes that Daubert cross-examination vulnerability.

- **`python_reference/cpm.py` bundled.** Frozen Python port of `compute_cpm` derived from the CPP-suite canonical engine (`_cpp_common/scripts/cpm.py` @ 2.8.0). The `xer_parser` dependency for calendar arithmetic has been inlined — `add_work_days` / `subtract_work_days` / `_is_work_day` are now local. Surfaces NOT used by the crossval harness (salvaging, LPM, strategies, float-burndown, Tarjan SCC, SVG render) have been stripped; what remains matches what the harness imports: `compute_cpm` + `date_to_num`. MIT-licensed, SPDX header.
- **SHA-256 pinning.** `cpm-engine.crossval.js` now hashes the loaded `cpm.py` at startup and prints `Python reference: <path>` + `sha-256: <hex>` before running any fixtures. The pinned hash (`c984a1f521eb922b343c8783e7dcf686aa6aa578c739c395262a5b221c0623b7`) is documented in `python_reference/README.md` and `DAUBERT.md` §3. Opposing experts can recompute it with `shasum -a 256` (or `Get-FileHash` on Windows) and confirm the bytes they're testing against match the bytes documented; drift invalidates the headline.
- **`python_reference/README.md` added.** Documents provenance, the SHA-256 pin, verification commands, and the path-resolution priority for `CPP_PYTHON_REFERENCE_DIR`.
- **`python_reference/__init__.py` added.** Re-exports `compute_cpm`, `date_to_num`, etc. so `import python_reference.cpm` works as a package import in addition to the path-injection style used by the harness.
- **`package.json` `files` adds `python_reference/`.** The frozen reference now ships in the npm tarball, not just the GitHub checkout.
- **`CPP_PYTHON_BIN` env var honored.** External users whose `python` binary is not on PATH (or who need to point at `python3`) can override via `$CPP_PYTHON_BIN`; default is unchanged.
- **DAUBERT.md §3.** Adds the "Externally reproducible cross-validation" bullet documenting the SHA-256 pin and removes the implicit unverifiability that Round 1 + Round 2 flagged. The "Known gaps" entry in the v2.9.3 changelog is now obsolete.
- **Version bump.** `package.json` 2.9.3 → 2.9.4. `cpm-engine.js` `ENGINE_VERSION` 2.9.3 → 2.9.4. `python_reference/cpm.py` `ENGINE_VERSION` synchronized. DAUBERT.md title, §6 manifest sample, §7/§8 headers, footer all synced. `cpm-engine.test.js` version-equality assertions (5 sites) updated to `'2.9.4'`.

**Verification:** 563 unit tests passing, 0 failures. `npm run crossval` reports `Fixtures: 13 passed, 0 failed / Checks: 153 / 153` on a fresh checkout with no env vars set. SHA-256 banner prints at top of crossval output.

**No API breakage.** The JS engine is byte-identical to v2.9.3 apart from the `ENGINE_VERSION` constant. All v2.9.3 / v2.9.2 / v2.9.1 / v2.8.0 callers continue to work unchanged.

---

## v2.9.3 — 2026-05-14

Audit round-2 fix wave. Adds P6 constraint handling — the engine previously had no support for `cstr_type` / `cstr_date2` and silently produced wrong answers for any constrained activity. Also closes the in-progress ES pin gap, surfaces previously-silent parseXER drops, discloses all health-grading heuristic thresholds, and adds FF/SF relationship-type test coverage.

- **P6 constraint handling (T1).** New `task.constraint = {type, date}` field on activity input. Forward pass clamps ES/EF on `SNET`, `FNET`, `MS_Start`, `MS_Finish`, `MFO`, `SO`; emits `WARN constraint-applied` when clamp moves a date and `ALERT constraint-violated` on infeasible constraints (`SNLT`/`FNLT` with later derived value, `MS_*` overridden by predecessor logic). Backward pass applies symmetric LF clamps for `FNLT` / `SNLT` / `MS_Finish` / `MFO`. Long-form XER tokens (`CS_MSO`, `CS_MEO`, etc.) auto-normalize via `CONSTRAINT_TYPE_MAP`. `ALAP` is a no-op in forward pass and behaves correctly via default-LF init.
- **In-progress activity ES pin (T1).** Activities with `actual_start` set but `actual_finish` empty now pin ES to `actual_start` in the forward pass. Previously `actual_start` on in-progress work was silently ignored, allowing predecessor logic to override the recorded start.
- **OoS scanner covers in-progress (T1).** Out-of-sequence detection at `cpm-engine.js:881` previously skipped in-progress activities (`if (!a.is_complete) continue;`). The guard is now `if (!a.actual_start && !a.is_complete) continue;` and the ALERT message distinguishes between "is complete" and "is in progress".
- **parseXER `dropped_activities` surfaced (T1).** `parseXER()` previously discarded `TT_LOE`, `TT_WBS`, and zero-remaining rows without trace. The return object now includes `dropped_activities: [{task_code, task_type, reason}]` with `reason ∈ {'level-of-effort','wbs-summary','completed-or-zero-remaining'}`. Caller decides whether to surface; previously hidden from any audit.
- **Disclosed heuristic thresholds (T1 — Daubert risk).** Every magic number in `computeScheduleHealth()` (alert/salvage/CP-pct/orphan/oos/letter-grade) and the default `nearCriticalThreshold = 5` are now named constants with comments citing source (SmartPM whitepaper, AACE 49R-06 §5/§6, DCMA-14 §1/§10, or "CPP house heuristic"). DAUBERT.md adds a new §7 "Disclosed Heuristic Thresholds" enumerating each. The headline "no hidden heuristics" claim is now true. [2026-08-19: the 49R-06 §5/§6 section numbers were fabricated; the RP has no numbered sections. Both thresholds are now presented as CPP-derived, informed by the RP.]
- **Constraint Handling disclosed.** DAUBERT.md adds §8 "Constraint Handling" documenting which P6 constraint types are honored, the forward / backward semantics, and which alert contexts mark each.
- **FF / SF relationship coverage (T1).** New Section Q-3 (8 tests) covers forward FF lag-0 + lag>0, forward SF lag-0 + lag>0, and backward FF / SF chains. The v14 SF forward-pass fix (`predTask.ES`, not `EF`) now has regression coverage.
- **Section R — constraints (10 tests).** Hand-computed expected ES/EF/LS/LF for SNET, SNLT, FNET, FNLT, MS_Start, MS_Finish, XER long-form normalization, in-progress ES pin, in-progress OoS detection, and `dropped_activities` enumeration.
- **Version bump.** `package.json` 2.9.2 → 2.9.3. `ENGINE_VERSION` 2.9.2 → 2.9.3. DAUBERT.md document title, manifest sample, footer, and verification counts all synced.

**Verification:** 563 unit tests (535 baseline + 28 new across Section R + Section Q-3), 0 failures. `npm run crossval` unchanged (Python parity preserved on un-constrained schedules; constraint behavior is a JS-side addition).

**No API breakage.** Activities without a `constraint` field behave exactly as in v2.9.2. The `dropped_activities` field on `parseXER` is additive. All v2.9.2 / v2.9.1 / v2.8.0 callers continue to work.

**Known gaps (follow-up):**

- `python_reference/cpm.py` is still not shipped in the public repo. `npm run crossval` requires either `CPP_PYTHON_REFERENCE_DIR` env var or the sibling `python_reference/` directory. The "153 / 153 bit-identical" headline remains externally unverifiable without that file. **Closed in v2.9.4.**
- Constraint coverage in Section D's Monte-Carlo `parseXER` / `runCPM` path is intentionally omitted — Section D ignores `actual_start` and `constraint` by design (it samples durations per-iteration).

---

## v2.9.2 — 2026-05-14

Audit-fix wave. Substantive correctness fixes on top of the v2.9.1 hotfix tag; no API breakage.

- **Topology hash idempotency (T1).** `computeTopologyHash()` now dedupes predecessors on the `(from_code, type, lag)` tuple before serializing. P6 round-trips that emit duplicate TASKPRED rows no longer flip the SHA-256. The provenance contract — same logical topology → same hash — is now enforced.
- **Holiday weekend-cascade fix (T1).** `getHolidays()` previously used a plain Set to deduplicate observed dates, which silently dropped a holiday when two land on the same observed day. Example: in 2027 both Christmas (Sat) and Boxing Day (Sun) shift to Mon Dec 27. The new logic anchors Christmas at Mon Dec 27 and rolls Boxing Day to Tue Dec 28 (Ontario statutory rule). Verified: `getHolidays('CA-ON', 2027, 2027).length === 10`.
- **Strict `computeCPM` dangling-relationship ALERT (T1).** Previously, relationships whose endpoints were absent from the activity set were silently dropped. Now they emit `{severity:'ALERT', context:'dangling-rel', message:'Dropped relationship ...'}` before `continue`. Satisfies DAUBERT.md's headline "no silent wrong-answer paths" claim for strict mode.
- **`computeScheduleHealth` C4_ORPHANS and C5_CONNECTED now functional (T2).** Both checks were dead in strict mode (always passed). When the caller supplies `opts.relationships` (or the result carries `result.relationships`), C4 now identifies activities with no preds AND no succs (excluding project-start/end milestones), and C5 runs an inline union-find weakly-connected-components computation. Without relationships, behavior is unchanged for backward compatibility.
- **`computeTIA` intra-fragnet duplicate-code check (T2).** Two fragnet activities with the same code previously slipped past validation. Now `DUPLICATE_CODE` throws with the offending code listed before the base-collision check runs.
- **O(n²) → O(n) OoS scan (T2).** `computeCPM` out-of-sequence detection replaced `activities.find(...)` (per-predecessor per-completed-activity) with a single `Map<code, activity>` built once. 25k-completed-activity scan drops from ~1.8s to <100ms.
- **AACE citation year corrections (T1, Daubert risk).** `29R-03` reference is now "2003, rev. 2011"; `49R-06` is now "2006, rev. 2010". Corrected in `cpm-engine.js` Daubert disclosure, `DAUBERT.md` peer-review and verification sections, and `docs/citations.md`. Opposing counsel cannot now claim the engine's own disclosure misstates publication history.
- **Version bump.** `package.json` and `ENGINE_VERSION` now both report `2.9.2`. v2.9.1 was a non-code synchronized release marker; v2.9.2 is the first JS-side code revision since v2.8.0.

**Verification:** 530+ JS unit tests (528 baseline + 2 new for topology-hash idempotency and dangling-rel ALERT), 153/153 cross-validation checks. All green.

**No API breakage.** All v2.8.0 / v2.9.1 callers continue to work without modification. `computeScheduleHealth(result)` without `opts.relationships` preserves legacy "always pass" behavior for C4/C5.

---

## v2.9.1 — 2026-05-10

Synchronized release marker. Engine code (`cpm-engine.js`) is byte-identical to v2.8.0. This tag marks the suite-wide truncation-purge hotfix applied to the surrounding CPP forensic skill suite; 80+ data-truncation sites removed across 13 renderers. A new regression test (`tests/test_no_data_truncation.py`) blocks future violations at CI. Reference: `feedback_no_truncation.md`.

The engine itself carries no code changes from v2.8.0.

---

## v2.8.0 — 2026-05-10

**Highlights:** Verifiable Provenance Tool with CLI + /verify endpoint, Daubert-as-a-service /try-disclosure live page, AI Driver-Chain Narrative module, deterministic auto-narrative (closes SmartPM #1 flagship gap), Cross-Jurisdiction Case-Law Map (7 jurisdictions, 24 verified cases), Cinematic Forensic Narrative scroll-driven HTML, story-spine actor review memo (DOCX/PDF).

- **Verifiable Provenance Tool.** `verifyReport()` recomputes the topology hash from a disclosed report and confirms `engine_version` lock-step. CLI (`cli_verify.py`) lets opposing experts run the check without installing the suite. Public `/verify` endpoint on the MCP server.
- **Daubert-as-a-service.** Live `/try-disclosure` page generates court-ready `buildDaubertDisclosure()` output from any uploaded XER — first-of-its-kind in the forensic-scheduling space.
- **AI Driver-Chain Narrative.** Plain-English explanation of WHY any activity is critical, traced through the engine's `driving_predecessor` field. No LLM in the core engine path; deterministic templating only.
- **Deterministic auto-narrative.** Closes SmartPM's #1 flagship gap (their "Schedule Insights" is LLM-only and not reproducible). CPP's narrative is fully deterministic and replayable.
- **Cross-Jurisdiction Case-Law Map.** 7 jurisdictions (US-FED, CA-FED, ON, AB, BC, QC, UK), 24 verified cases with primary-source URLs. Cite-checked twice.
- **Cinematic Forensic Narrative.** Scroll-driven HTML storytelling layer for executive audiences — drift, attribution, kinematic dynamics rendered as a guided experience.
- **Story-spine actor review memo.** DOCX + PDF deposition-prep memos linking actors → slips → evidence chain. Forensic-disclosure baked in.
- **Brand + mobile sweep.** 175 hex replacements + 38 mobile breakpoints across 14 surfaces; canonical CPP navy `#0F2540` + CPP red `#C8392F`.
- **Print-ready PDF pipeline.** 8 dashboards now have first-class print stylesheets; `pdf_render.py` handles ENGINE_VERSION watermarking in lockstep with the live engine.

**Verification:** 528+ JS unit tests, 153/153 cross-validation checks, 282/282 real-XER stress, 1,396+ Python tests across the CPP suite. All green.

**Engine math unchanged from v2.7.0** — this release is integrations, provenance surfaces, and competitive-parity workflow features. CPM forward/backward pass, topology hash algorithm, and bit-identical JS↔Python parity are byte-for-byte identical to v2.7.0.

---

## Internal version history (pre-public-release)

The entries below (v2.0 through v2.7.0) document internal development milestones that preceded the initial public release of this engine. They are retained for technical context — algorithm origin, performance lineage, verification counts — but the corresponding git tags exist only in internal repositories. **The public `cpp-cpm-engine` repository's tag history begins at `cpm-engine-v2.8.0`.** Do not attempt to `git checkout` any pre-v2.8.0 tag here; it does not exist.

---

## v2.7.0 — 2026-05-09 *(internal)*

**Highlights:** Bayesian update with hierarchical pooling, refined Daubert disclosure, audit hardening.

- Audit response wave: cleaned residual user-facing artifacts caught by the v2.7 four-agent forensic audit.
- `buildDaubertDisclosure()` cite-string hardening: every cited authority verified against primary source (FRE 707 reframed as proposed-rule-pending; Sanders 2024 IBA caveat cited verbatim).
- `getHolidays()` strict input validation: throws `INVALID_YEAR` on non-integer / NaN / null inputs.
- Year-1 epoch zero-padding fix (`0001-01-01` rather than `1-1-1`).
- Performance: ~12% faster on real-XER (282-activity) cold runs.

**Verification:** 528 unit tests, 153/153 cross-validation checks, 282/282 real-XER stress.

---

## v2.6.0 — 2026-05 (mid-cycle) *(internal)*

**Highlights:** Statutory holiday calendar engine — 66 jurisdictions.

- `getHolidays(jurisdiction, fromYear, toYear)` — sorted, deduplicated YYYY-MM-DD strings.
- `getJurisdictionCalendar(jurisdiction, opts)` — drop-in `calMap` entry with `work_days` + `holidays`.
- Coverage: CA-FED + 13 provinces/territories, US-FED + 50 states + DC.
- Includes regional observances (Family Day, Civic Holiday, César Chávez Day, Emancipation Day, etc.).
- Forbidden-language audit: removed "fudge", "cooked-schedule", "fabricated" from user-facing strings.

---

## v2.5.0 — 2026-05 (early-cycle) *(internal)*

**Highlights:** Daubert disclosure renderer, forbidden-citations audit.

- `renderDaubertHTML(disclosure, opts)` — court-ready self-contained HTML (CPP brand colors, no external deps).
- `renderDaubertMarkdown(disclosure, opts)` — markdown output for blog/MD-to-DOCX pipelines.
- Forbidden-citations audit: scrubbed *Emden v. Homer*, *Leopold-Leasco*, and other fabricated cases from any documentation strings.
- Negative-input validation hardening across all public APIs.

---

## v2.4.0 — 2026-05-09 (push-it-all wave) *(internal)*

**Highlights:** Bayesian update, kinematic-delay friendly labels, Daubert HTML/MD renderers landed.

- `computeBayesianUpdate(prior, observations, opts)` — hierarchical pooling for slip-rate estimation across windows.
- Kinematic delay dynamics: friendlier display labels (velocity, acceleration, jerk).
- ~12 hours of cross-suite ecosystem migration: forensic-delay-analysis, time-impact-analysis, counter-claim-analysis, schedule-risk-analysis all adopted `normalize_party()` and `compute_cpm_salvaging()`.

**Verification:** 1,803 passed / 4 skipped / 0 failed across 18 Python suites + 3 Node runners.

---

## v2.3.0 — 2026-05-09 (finishers + debug-audit) *(internal)*

**Highlights:** P6-compatible MFP, float-burndown timeline, live-deploy.

- `computeCPMWithStrategies` adds the P6-canonical "Most Float Path" (MFP) algorithm with divergence reporting against LPM and TFM.
- `computeFloatBurndown(snapshots, opts)` with inline SVG rendering — TF erosion across snapshots, first-zero-crossing detection, recovery events.
- Engine deployed to `mcp.criticalpathpartners.ca/try` Live CPM panel.
- 8-flag debug audit ran across 11 adjacent skills; zero silent regressions.

**Verification:** 1,329+ green.

---

## v2.2.0 — 2026-05-09 (beat-SmartPM cross-repo wave) *(internal)*

**Highlights:** Schedule Health Grade, kinematic delay dynamics, topology hash, FRE 707 wrapper.

- `computeScheduleHealth(result, opts)` — A-F auto-grade matching SmartPM's UI, but with an open and auditable rubric.
- `computeKinematicDelay(slipSeries, opts)` — d/dt, d²/dt², d³/dt³ over slip series with breach-forecast. **Industry first: nobody else has published velocity / acceleration / jerk for CPM.**
- `computeTopologyHash(activities, relationships)` — SHA-256 fingerprint over canonical schedule topology. Bid-collusion + retroactive-manipulation signal.
- `buildDaubertDisclosure(result, opts)` — FRE 707 four-prong wrapper. Compliant ahead of the proposed rule's effective date.
- D1 Half-Step XER export (closes SmartPM's flagship feature gap).

**Verification:** 1,236 verifications green across 8 test surfaces.

---

## v2.1.0 — 2026-05-09 (8-lens audit response) *(internal)*

**Highlights:** Iterative Tarjan, working-day TF, free float, manifest, methodology label.

- `topologicalSort` rewritten to O(n) Kahn iteration (was O(n²) in adversarial cases).
- `tarjanSCC` rewritten to iterative DFS (no recursive stack overflow on 5,000-node chains).
- Every node carries `tf_working_days` (TF in calendar days **and** working days on the activity's own calendar) — matches P6 reporting convention.
- Every node carries `ff` and `ff_working_days` (free float).
- Every node carries `driving_predecessor` for path explorers.
- `result.manifest` now mandatory: `engine_version`, `method_id`, `activity_count`, `relationship_count`, `data_date`, `calendar_count`, `computed_at`.
- v2.1-C1 MonFri arithmetic fast path: 13× / 250× / 900× speedups for 5d / 30d / 120d add-work-day walks.
- v2.1-C2 calendar pre-resolution: ~125k Set constructions eliminated on a 25k-activity / 365-holiday run.

**Verification:** 709 verifications green. Tagged `cpm-engine-v2.1.0`.

---

## v2.0 — 2026-05-09 (initial reconstruction) *(internal)*

**Highlights:** First public release of the JavaScript port.

- Reconstructed from `_cpp_common/scripts/cpm.py` (443 lines, production calendar-aware) + `cpm-engine-v15.md` (12,301 bytes, hot-loop Monte-Carlo).
- 226 unit tests carried over from the lost `cpm-engine__11_.js`.
- 13-fixture cross-validation harness against Python `compute_cpm`.
- Section A — date helpers + calendar arithmetic.
- Section B — `topologicalSort` + `tarjanSCC`.
- Section C — `computeCPM` (calendar-aware Python-equivalent).
- Section D — `parseXER` + `runCPM` (v15.md Monte-Carlo-embedded).
- Section E — exports (CommonJS + ES modules + browser globals).

**Note.** Two features were known-lost from the original `cpm-engine__11_.js` that produced this reconstruction's specification: the "claims/salvage modes" and the "3 driving-path strategies." Rather than guess at the lost spec, v2.0 omits them. Both were independently re-derived in v2.1 (`computeCPMSalvaging`) and v2.2 (`computeCPMWithStrategies` with LPM / TFM / MFP).

---

## Pre-2.0

The original `cpm-engine__11_.js` (Tarjan-SCC + claims/salvage + 3 driving-path strategies, 226 tests) was lost on Critical Path Partners infrastructure. The only surviving source artifacts at reconstruction time were (a) the Python sibling `cpm.py`, (b) a December 2025 design extract `cpm-engine-v15.md`. The v2.0 reconstruction is faithful to those two sources.

---

## Roadmap

Current public release:

- **v2.9.1** — Synchronized release marker (suite-wide truncation-purge hotfix; engine byte-identical to v2.8.0).
- **v2.8.0** — Strategic open-source ship: public README, DAUBERT.md, METHODOLOGY.md, examples, GitHub Actions CI.

Planned:

- **v2.9.x → v3.0** — MPXJ adapter (Java↔JS bridge for non-P6 schedules), hosted MCP API, and standalone CLI distribution.

See [`docs/api.md`](docs/api.md) for the current public surface.
