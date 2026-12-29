# `python_reference/` — Frozen Python CPM reference

This directory contains a frozen Python port of `compute_cpm` used exclusively by
the cross-validation harness in [`cpm-engine.crossval.js`](../cpm-engine.crossval.js).

**It is NOT the production engine.** The production engine is [`cpm-engine.js`](../cpm-engine.js) at the repo root. This Python file exists so that external auditors can reproduce the **6994 of 6994 executed-comparison** cross-validation result reported in [`DAUBERT.md`](../DAUBERT.md) §2 (reproduction procedure in §3) without depending on a private CPP-internal codebase. The denominator is the number of comparisons the harness executes, not the whole comparison surface: the field guards skip a comparison whenever either engine omits the field. v2.9.42 closed the substantive half of that gap by assigning `ff_signed_working_days` on the has-successors branch of this reference's free-float pass, where it previously emitted nothing while the JS engine emitted a real number; that took the executed count from 931 of 995 to 989 of 995; the 2026-08-25 wave took it to 1009 of 1015 across 46 fixtures, the fixtures added since took it to 5133 of 5233 across 127 at v2.10.0, and v2.10.1 to **6994 of 6994** across 135 as measured 2026-10-13 (the harness writes the figures of its latest run to `validation/crossval-summary.json`): the 100 comparisons skipped through v2.10.0 (50 `ff_signed`, 50 `ff_signed_working_days`) were completed activities where NEITHER engine emitted the field, and both engines now emit 0 there, so nothing is skipped. This mattered beyond bookkeeping: the free-float working-day conversion carried a wrong anchor in BOTH ports, and `ff_signed_working_days` — the field that would have exposed it — was one of the fields being skipped.

## Provenance

The Python file is derived from the canonical CPP-suite implementation at
`_cpp_common/scripts/cpm.py` (ENGINE_VERSION 2.8.0). Two distribution changes
have been applied:

1. The `xer_parser` dependency for calendar arithmetic has been **inlined** —
   the helpers `add_work_days`, `subtract_work_days`, and `_is_work_day` are
   now local. They began as byte-equivalent copies of the upstream helpers in
   `xer_parser.py` (lines 696-827 @ 2.8.0), but they are no longer byte-equal
   and no longer always agree with upstream. Two later JS-parity fixes change
   the dates these helpers return. First, the v2.9.16 zero-snap backport (the
   JS F2.1 contract, caught by crossval F11): with a real calendar and
   `n == 0`, a non-workday anchor snaps to the nearest working day (forward in
   `add_work_days`, backward in `subtract_work_days`), where upstream returns
   the anchor unchanged. Second, the v2.9.14 F3 half-up rounding helper
   (`_round_half_up` replacing `int(round(...))`): a 2.5-workday count rounds
   to 3, where upstream's banker's rounding gives 2. The v2.9.27 R21 MonFri
   fast path is a third structural difference with no upstream counterpart,
   but it is output-neutral (verified bit-identical to the day-by-day walker
   on clean Mon-Fri calendars with no holidays). Separately, upstream has
   since added a fourth `special_workdays` parameter to `_is_work_day` (after
   the 2.8.0 pin); the inlined copy predates it and does not honor
   special-workday calendar exceptions.
2. Surfaces NOT used by the cross-validation harness have been removed:
   `compute_cpm_salvaging`, `compute_lpm`, `compute_cpm_with_strategies`,
   `compute_float_burndown`, `_tarjan_scc`, the SVG renderer. What remains
   matches what `cpm-engine.crossval.js` imports — `compute_cpm` +
   `date_to_num` — plus, as of v2.9.43, the D7 clndr_data decoder
   (`decode_clndr_data` / `decode_calendar_record`), the Python parity twin
   of the JS parseXER-side calendar decode.
3. v2.9.44 (cross-calendar finish instants) is applied here exactly as to
   the canonical engine, by the same patch: successors are driven from the
   predecessor's finish INSTANT and snapped onto their own calendar, lags
   are working time on the lag calendar from that instant, and the backward
   pass mirrors it. See CHANGELOG.md v2.9.44.
4. v2.9.45 (finish-constraint instants) is applied here by the same patch
   as the canonical engine: a finish-side constraint resolves onto the
   activity's own exclusive boundary, advanced one working day when the
   constraint's time of day falls at or after the close of that day's
   shift, read hour-accurately out of `CALENDAR.clndr_data`. Both walks
   resolve through the one helper, so they stay inverses. See CHANGELOG.md
   v2.9.45.
5. v2.9.52 (expected finish dates and finish constraints on work under
   way) is applied here by the same patch as the canonical engine:
   `compute_cpm(use_expected_finish=True)` re-sizes the remaining work of
   each unfinished activity carrying `expected_finish` to end there, and
   the early side of Finish On or After, Finish On and Mandatory Finish is
   dropped on started work (Mandatory Finish from the backward pass too).
   The canonical engine's two wrappers (`compute_cpm_salvaging`,
   `compute_cpm_with_strategies`) pass the option through and are not in
   this file. See CHANGELOG.md v2.9.52.
6. v2.9.53 (an expected finish that leaves no working time keeps assigned
   work) is applied here by the same patch as the canonical engine:
   `compute_cpm` reads `resource_assignments` (the activity's TASKRSRC
   count), and an activity carrying one or more keeps its remaining
   duration when its expected finish leaves no working time after its
   remaining start (`_expected_finish_leaves_work`). See CHANGELOG.md
   v2.9.53.
7. v2.9.54 (constraints dated on time the calendar does not work, ALAP by
   free float, a finish milestone held at a Friday close) is applied here by
   the same patch as the canonical engine: `_constraint_start_num` resolves a
   start constraint on a non-working day, or at or after the close, to the
   next working day, and a finish constraint on a non-working day to the next
   opening; the ALAP post-pass slides by free float in reverse topological
   order; a finish milestone held by a finish constraint sits at the
   constraint's instant. See CHANGELOG.md v2.9.54.
8. v2.9.55 (the start float of work under way) is applied here by the same
   patch as the canonical engine: `_start_float_from` measures start float
   from the restart (the remaining early start) on a started activity with a
   remaining duration, the partner of the remaining late start, and an open
   end's free float is the finish window whatever `float_type` selected. See
   CHANGELOG.md v2.9.55.
9. v2.9.57 (external dates) is applied here by the same patch as the
   canonical engine: `compute_cpm(use_external_dates=True)` reads each
   activity's `external_early_start` (a floor on the early start, applied
   before constraints, and on a started activity's restart under retained
   logic) and `external_late_finish` (a cap on the late finish), resolved onto
   the calendar as a Start On or After and a Finish On or Before are; an open
   end's free float runs to the project's early finish whatever caps its late
   finish, and is none under a mandatory constraint or an applied expected
   finish (`_open_end_ff_held`). `use_external_dates=False` (P6's "Ignore
   relationships to and from other projects", SCHEDOPTIONS
   `sched_outer_depend_type` `SD_None`) ignores both dates. See CHANGELOG.md
   v2.9.57.
10. v2.9.58 (the dates a milestone prints) is applied here by the same
   patch as the canonical engine: beside each finish milestone's early
   instant and each zero-duration activity's late instant the forward and
   backward passes carry whether it is a day's opening or its close
   (`_md_link`, `_md_done`, `_md_late`, `_md_on_calendar`), and `es_date`,
   `ls_date`, `ef_last_worked_date` and `lf_last_worked_date` of a
   zero-duration activity print that instant's date, as P6 does. No computed
   number moves. See CHANGELOG.md v2.9.58.
11. v2.9.59 (P6 parity on whole-day schedules) is applied here by the same
   patch as the canonical engine: a zero-length task's late instant is a
   close, as a finish milestone's (`_ml_open` forced off for every
   zero-duration activity but a start milestone), and under progress
   override a started activity's restart honours its FF / SF predecessors
   (`_restart_ff_drive`) while FS / SS into started work are skipped on the
   backward pass. See CHANGELOG.md v2.9.59.
12. v2.10.0 (the hours pass) is applied here by the same patch as the
   canonical engine: where the caller hands on P6's own hours
   (`remaining_hours`, `remaining_hours_days`, `lag_hours`), `compute_cpm`
   also schedules the network in minutes and attaches each unfinished
   activity's instants and float in hours (`_hours_pass`). The minutes
   calendar and the minutes CPM are two further files in this directory,
   `cpm_minutes.py` and `cpm_hours.py`, byte-identical to the canonical
   engine's and loaded beside `cpm.py`; they are pinned below with it. See
   CHANGELOG.md v2.10.0.
13. v2.10.1 (resource dependent work, the printed float from the hours pass)
   is applied here by the same patch as the canonical engine: the hours pass
   hands on each resource dependent activity's assignments (`assignments`,
   on their resources' calendars, in `cpm_hours.py`); where the pass runs the
   printed float (`tf_working_days` and its start / finish parts,
   `ff_working_days`, `ff_signed_working_days`) is its float over the
   calendar's hours per day, the day figure kept in `day_pass_float`, and
   `critical_codes` is total float <= 0 in hours; float on work no calendar
   reaches is counted on the 7-day days it was scheduled on
   (`_count_float_days`); FUTURE_ACTUAL_FINISH and SUB_DAY_LAG_ROUNDED are
   raised as the JS engine raises them; completed work carries
   `ff_signed` / `ff_signed_working_days` 0; and a constraint handed back
   already normalized (`date` plus `time_minutes`) keeps its time of day
   (`_with_constraint_instant`). See CHANGELOG.md v2.10.1.
14. v2.10.2 (start constraints under way, As Late As Possible, free float
   across a lag) is applied here by the same patch as the canonical engine:
   on started work Start On or Before, Start On and Mandatory Start drop
   from the late side, and a Start On or Before or Mandatory Start in either
   slot takes the other constraint with it (`_UNDERWAY_LATE_DROP_ALL`); As
   Late As Possible slides by free float under way too, from the restart,
   and past its own late finish, and under progress override an SS / SF
   link out of started work holds nothing back; in `cpm_hours.py` free
   float runs to the successor's date less the lag walked back on the lag
   calendar. See CHANGELOG.md v2.10.2.
15. v2.10.3 (a mandatory date before the data date; SS / SF links out of
   work under way) is applied here by the same patch as the canonical engine:
   a Mandatory Start or Finish dated before the data date starts work not
   started at the data date (logic still ignored) and keeps the mandatory
   date on the late side; free float to an SS successor out of work under
   way runs from the restart plus the unexpired lag; under progress override
   an SS / SF link out of work under way drives from the same anchor plus
   the unexpired lag (`_start_drive_src_for`, `_ss_off_started`) and holds no
   free float. See CHANGELOG.md v2.10.3.
16. v2.10.4, the three differences held-out set H3 left, applied here by
   the same patch as the canonical engine (P6 probes
   validation/p6-probes/h3-situations-2026-10-14). Under progress override an
   SS or SF link out of work under way is laid from the data date under
   either "lag from" setting; a milestone applies no constraint of its other
   end; on timed work a lead landing on a close stays there as the late
   start, and tied with the late finish an FS / FF successor or a Mandatory
   Finish sets at the same instant prints the opening instead; under "Use
   Expected Finish Dates" a milestone sits no earlier than its expected
   finish (hours pass).
17. v2.10.4, Class B (disclosure; no computed value moves): the
   `lag-calendar-mode-unsupported` ALERT is applied here by the same patch
   as the canonical engine. P6 walks each lag on the project calendar under
   `rcal_ProjDefault` and on a 24-hour, seven-day calendar under
   `rcal_24Hour` (P6 probes h1s-fj, h1s-f24); the hours pass walks them
   there and the whole-day pass on the successor's calendar, and the ALERT,
   reworded after the hours pass (`_lag_calendar_alert_message`), says which
   figures that leaves where. It used to call P6's behaviour uncaptured.
18. v2.10.5 (14-Oct-2026): a lag handed on in days (a
   relationship with `lag_days` and no `lag_hours`, such as a TIA
   fragnet's) is converted to hours on the predecessor's calendar under
   every lag calendar, applied here by the same patch as the canonical
   engine (P6 probes validation/p6-probes/fragnet-lag-2026-10-14: "1d"
   stored as the predecessor's 10 h under `rcal_Successor` and
   `rcal_ProjDefault`). Under `rcal_Successor` the hours pass used to take
   the successor's hours per day.
19. v2.10.6, the two differences held-out set H4 left, applied here by the
   same patch as the canonical engine (P6 probes
   validation/p6-probes/h4-situations-2026-10-14). Under progress override
   an FS or SS link into a successor already under way holds As Late As
   Possible work back no more than it binds the late dates, in both passes;
   a Mandatory Start or Mandatory Finish on work not started sets its own
   late date whatever its successors need (hours pass; the whole-day pass
   already pinned it).
20. v2.10.7 (16-Oct-2026): day numbers count from 1-Jan-1900, applied
   here by the same patch as the canonical engine. The whole-day pass
   reads a day number of 0 or less as no date, and with the epoch at
   1-Jan-2020 every earlier date counted at or below zero: a schedule
   dated before 2020 lost its data date and its dates in the whole-day
   pass, and an actual start on 1-Jan-2020 itself read as none. Day
   numbers are relative, so nothing moves for a schedule dated 2020 or
   later.
   With them, the two situations held-out set H6 left, applied by the same
   patch (P6 probes validation/p6-probes/h6-situations-2026-10-16):
   As Late As Possible work under way slides over an SS or SF link out of
   it by only the unexpired part of the lag (AU), and under retained logic
   with SS lag from the Actual Start an SS link out of completed work
   carries no date that work carries from unfinished predecessors (PS),
   in both passes.

## SHA-256 Pin

```
cpm.py          SHA-256:  35b35dbf3fb2f3e080bf0a5e730355a4643676e71bc0cb1a3129e700b200047c
cpm_minutes.py  SHA-256:  7e0619baa016225adaccd88c25b7e3b7df1ed12e862cf7b3d176249e303af03d
cpm_hours.py    SHA-256:  05f43718388bc51b7c906bde4c0119c9d57131639c1afa3022a3eadc3624e605

(v2.10.25, 2026-12-29 - cpm.py bumped from 0c6011b7... (v2.10.24): the day
pass reads a calendar record flagged p6_fallback (its data blank, or
corrupt: a record P6 cannot bind) as P6's Standard day, 08:00-16:00 on each
day its work days, holidays and special workdays make a working day
(_p6_fallback_slots, read by _day_slots, _calendar_day_close and
_calendar_day_worked_share), paired with the JS engine's _p6FallbackSlots;
and _slots_of returns a day's periods in time order, as P6 23.12 works
them, paired with the JS engine's _slotsOf; ENGINE_VERSION reads 2.10.25.
The harness gains 3 fixtures (F238-F240): 236 fixtures, 22270 of 22270
executed. The skills' engine also bounds its two day-table caches as least
recently used, under a lock; this file keeps its plain dict caches
(_DAY_CLOSE_CACHE, _DAY_SLOT_CACHE), which the harness fills from one
thread. A cache decides only when a table is built again, so that moves no
value. cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.24, 2026-12-22 - cpm.py bumped from 548a6662... (v2.10.23): forensic
strict mode, paired with the JS engine: once the level of effort pass has
run, a level of effort it dated, and a link it followed whose ends both
resolve, carry an INFO notice (loe-separate) in place of the fatal
task-dropped or dangling-rel alert; an undated exclusion and an unresolved
link keep the fatal alert; ENGINE_VERSION reads 2.10.24. No computed value
moves. cpm_hours.py and cpm_minutes.py unchanged. The interim pin 084612cd...
of 17-Dec-2026 carried this change under ENGINE_VERSION 2.10.23.)

(v2.10.23, 2026-11-28 - cpm.py bumped from 7d16dbae... (v2.10.22):
ENGINE_VERSION reads 2.10.23, and _level_of_effort_pass reads a network
activity from its own row: by_code skips a level of effort or WBS summary
row that carries a network activity's code (a file of several projects),
paired with the JS engine's byCode; and it follows the links P6 probe
rounds 5 and 6 measured (an SS or SF out of a level of effort, an SF into
it, a link between two levels of effort) and finishes at the data date one
with no successor whose links finish it by then, paired with the JS
engine's _levelOfEffortPass. The release also adds the JS engine's
getLevelOfEffort(); the Python reference reads no XER, so that has no
paired site. cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.22, 2026-11-28 - cpm.py bumped from ffc54530... (v2.10.21): the
actual dates P6 sets on a level of effort at the F9 (f9_actuals, in
_level_of_effort_pass), paired with the JS engine's f9Actuals. A level of
effort not finished in the file is under way from the earliest of its SS
predecessors' actual starts and its completed FS predecessors' actual
finishes, lag walked on, when that falls by the data date, and finished
once every finish link is dated; result['level_of_effort'] carries
actual_from and the handed dates beside. The network does not move.
ENGINE_VERSION reads 2.10.22. cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.21, 2026-11-27 - cpm.py bumped from 9cde0fb3... (v2.10.20): the
level-of-effort pass (_level_of_effort_pass, after the hours pass), paired
with the JS engine's _levelOfEffortPass. compute_cpm dates each TT_LOE
activity it is handed from the activities it is linked to and returns
them in result['level_of_effort']: start, finish, late start, late finish
and total float by the float type, as P6 stores them; the network, which
keeps the level of effort out, does not move. ENGINE_VERSION reads 2.10.21.
cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.20, 2026-11-21 - cpm.py bumped from 58c80ff7...: ENGINE_VERSION reads
2.10.20 and nothing else changes. The MFP change of this release is in the
JS engine and the canonical Python twin in _cpp_common; this reference does
not compute the strategies. cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.19, 2026-11-21 - cpm.py bumped from d6a83bfe...: the out-of-sequence
scan also discloses an FS link whose successor started before the
predecessor finished (predecessor still in progress, or an actual finish
later than the successor's actual start; FS with no lead only). It raises a
WARN with context and code 'out-of-sequence-fs-overlap', not in the
strict-mode fatal set, paired with the JS engine (_actual_minute_key /
_actualMinuteKey). Nothing computed moves. ENGINE_VERSION reads 2.10.19.
cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.18, 2026-11-21 - cpm.py bumped from 12a8f55a..., cpm_minutes.py
from d71c28c4...: the input checks paired with the JS engine's strict
mode. The calendar-fallback ALERTs carry the stable code
'calendar-fallback-ordinal'; a data date or Must Finish By naming a day or
clock time that does not exist raises 'invalid-data-date' /
'project-deadline-invalid' (_data_date_problem); 'missing-data-date' also
fires when only started work remains; parse_instant refuses an impossible
clock time (08:99 used to read as 09:39). Nothing computed moves on valid
input. cpm_hours.py unchanged.)

(v2.10.17, 2026-11-09 - cpm.py bumped from e1265e97...: ENGINE_VERSION reads
2.10.17; nothing else changed. The release changes no public engine code:
the skills' own Python engine (not this reference) counts working days by
whole weeks instead of day by day, with every computed value identical (Class C).
cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.16, 2026-11-06 - cpm.py bumped from ab60df1d..., cpm_hours.py
from 49459f0a...: the driver on part-day work. compute_cpm_hours keeps, for
each activity, the predecessors whose links set its latest start in the hours
pass ('binding', _binding_preds); _hours_pass withholds a whole-day driving
predecessor that set leaves out (type WITHHELD, driver_withheld), and
compute_cpm adds the driver-withheld-part-day ALERT. ENGINE_VERSION reads
2.10.16. cpm_minutes.py unchanged.)

(v2.10.15, 2026-11-01 - cpm.py bumped from 5d3da8c1...: ENGINE_VERSION reads
2.10.15; nothing else changed. The release changes the JS parseXER only:
a blank lag_hr_cnt is a zero lag. compute_cpm already read an empty or
missing lag_days ('' or None) as 0. cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.14, 2026-10-25 - cpm.py bumped from 300f7548...: ENGINE_VERSION reads
2.10.14. The driving_predecessor of work under way is what holds its
remaining work: the predecessor whose restart drive lands on the restart
(_restart_driver_record; retained logic every link, progress override FF /
SF only), a CONSTRAINT sentinel for a later external early start or
resume date, DATA_DATE for the data date; and the latest drive past the
actual-start pin, as the JS engine took it since v2.9.18 (TD-1). No date
moved in any measurement. cpm_hours.py and cpm_minutes.py unchanged.)

(v2.10.13 candidate, unreleased, 2026-10-20 - cpm.py bumped from b06d14f3...:
ENGINE_VERSION reads 2.10.13. compute_cpm takes float_path_end, the
activity P6's "Calculate multiple float paths" ends at (SCHEDOPTIONS
key_activity_for_multiple_longest_paths):
under it As Late As Possible work that is neither that activity nor leads
into it holds no free float, as with the option off (FK; P6 probe rounds
11 to 14, validation/p6-probes/key-activity-2026-10-20); and on work
under way a Mandatory Finish, in either slot, takes its partner off the
late side (UM). cpm_hours.py bumped from c116fdd3...: FK and UM in the
hours pass; a finish milestone sits at the 24:00 close of a day before
one not worked (MZ); on work under way the lag of an assignment with no
units counts from the actual start (ZU); an assignment with no work and a
lag bounds the start placed back from a finish requirement (ZQ), measured
on P6 probe rounds 15 and 16 (validation/p6-probes/h27-causes-2026-10-20
and alap-rd-2026-10-20), after held-out H27. After held-out H28, P6
probe rounds 17 and 18 (validation/p6-probes/h28-causes-2026-10-20 and
round18-2026-10-20): As Late As Possible resource dependent work under a
start-to-start or start-to-finish bound is placed back from the bound
carried to a finish on its remaining duration, and where it then starts
before the bound, placed back once more from the bound carried the span
that placement gives, or the stored remaining duration where longer (AW,
in place of AR); such work with no work left sits at its resources' next
opening at or after the bound (AZ); a finish floor on resource dependent
work is compared by start (MW); the late pin of resource dependent work
is placed on its resources before a second constraint caps it (LR);
under "Start Float" start float of work AW moved runs from the bound
unless "Calculate multiple float paths" is on (AT). After P6 probe round
21 (validation/p6-probes/round21-2026-10-21), compute_cpm reads FT_Total
as FT_Start, and FT_SS, the code P6's own Schedule Options dialog writes
for "Start Float", is start float from early start to late start with
RT and AT set aside (FT). FT replaces ET, which had set RT aside where
the paths end at an activity set in P6: the probes it was taken on held
FT_SS once their options were saved there. After P6 probe round 22
(validation/p6-probes/round22-2026-10-21), cpm_hours.py leaves work with
no work left at its resources' opening, where AV had run it on to the
activity calendar's next opening (AZ). After round 23
(validation/p6-probes/round23-2026-10-21), a Mandatory Start on resource
dependent work with no expected finish in force pins the span, on the
activity calendar, of the work placed forward from it on its resources'
own calendars, not the stored remaining duration (MO). The harness gains
26 fixtures (F212-F237): 233 fixtures, 22189 of 22189 executed.)

(v2.10.12 candidate, unreleased, 2026-10-18 - cpm.py bumped from a6bdc8dd...:
ENGINE_VERSION reads 2.10.12. Under "Use Expected Finish Dates" an
expected finish in force on work not yet started lifts the Mandatory
Finish pin: the date caps the late finish as a Finish On or Before does
(XP). It also drops the early side of a finish constraint on a finish
milestone (XC). A milestone with an expected finish keeps zero duration
and sits no earlier than it, where the whole-day pass had stretched it
to the expected finish as a multi-day activity. And the JS engine's
v2.9.16 constraint-priority rules, which the reference lacked: a soft
secondary constraint no longer tightens the late finish below a primary
mandatory pin, a mandatory secondary restores its pin over a soft
primary (F5-C), and each Finish On or Before and Mandatory Finish is
re-checked after both finish clamps (F5-A). cpm_hours.py bumped from
45d50a3c...: XP and XC in the hours pass, and resource dependent work
takes the mandatory pin, its assignments running back from the pinned
late finish (MR). Measured on the P6 probes ZZ-CPP-XMR, -XMO, -XMN,
-XNR and -XNN (validation/p6-probes/xf-mandatory-2026-10-18), after
held-out case H22-06 A1120. The harness gains 6 fixtures (F188-F193):
189 fixtures, 14560 of 14560 executed. Then, from 109cae84...: compute_cpm
raises the JS engine's activity-level input alerts (empty-schedule,
activity-null, activity-missing-code, activity-name-control-chars,
activity-code-trimmed, duplicate-activity-code) and trims activity codes
and relationship endpoints as the JS engine does, where it had skipped a
null or code-less activity silently and kept a padded code, so that a
relationship naming the trimmed code dangled. The harness gains 2
fixtures (F194-F195): 191 fixtures, 14617 of 14617 executed. Then, from
0e29d2d1...: five more of the JS engine's checks, which the reference
lacked: a constraint dated on no real day is dropped loudly
(constraint-invalid-date, primary and secondary), an activity date that
does not parse is alerted (invalid-date-coerced), actuals inverted on
completed work derive the early start back from the actual finish
(inverted-actuals; the reference had seeded it from the inverted actual
start), a remaining duration longer than the duration is flagged
(remaining-exceeds-duration), and the As Late As Possible slide checks
its successors (alap-slide-violates-succ). The harness gains F196: 192
fixtures, 14686 of 14686 executed. Then, from 2f495824... and 036ab359...:
only the primary constraint pins; a second constraint caps the late
dates, a Mandatory Start or Mandatory Finish in the second slot as a
Start On or Before or a Finish On or Before does, after the pin and the
Must Finish By (PC). Measured on the P6 probes ZZ-CPP-XQR, -XQO and -XQN
(Q6-Q10). This withdraws the F5-C port above in both passes of both
ports: P6 lets a tighter second constraint cap a primary pin and never
pins on the second slot. F192 and F193 now pin it: 192 fixtures, 14686
of 14686 executed. Then, from 756addd4... and 0da6c049..., after
held-out set H23 (validation/held-out/H23) and the P6 probes of
validation/p6-probes/h23-shapes-2026-10-19: a Mandatory Start or
Mandatory Finish in the second slot is a floor on the early side, as a
Start On or After or a Finish On or After, and does not hold the free
float at zero, though a Mandatory Finish's date stays a deadline the
F5-A re-check reads as written (SL; this withdraws the JS engine's
v2.9.16 rule that restored a mandatory second constraint's pin over a
soft primary); a Mandatory Start ignores its finish-to-finish and
start-to-finish predecessors (MG); an external early start does not move
a Mandatory Start, and an external late finish does not cap a mandatory
pin (MX); As Late As Possible work holds no free float (FZ), unless
"Calculate multiple float paths" is on, where P6 prints it as it stands
(FP; the new multiple_float_paths parameter of compute_cpm and
compute_cpm_hours), in both passes. In the hours pass only: an FF or SF
requirement beyond the expected finish that falls off working time
prints at the next opening (XO); the As Late As Possible slide of
resource dependent work restarts at the activity calendar's next opening
(AV); an assignment with no work left and a lag starts at a start-to-
start or start-to-finish bound and lands its lag later (ZB); and under
an expected finish in force, resource dependent work not yet started
keeps no first placement: its early dates are its remaining dates (XE).
The JS engine's whole-day pass also loses the rest of its v2.9.16 rule
F5-B, which held the start on a primary Mandatory Start against a later
second constraint (P6 moves it out, ZZ-CPP-MSS); this file never had
it. The harness gains 8 fixtures (F197-F204): 200 fixtures, 16677 of
16677 executed. Then, from 7f314e54..., after held-out set H24
(validation/held-out/H24) and the P6 probes ZZ-CPP-AVR, -ZBS and -MXR: work
an FF or SF requirement places starts where its resource first works at
or after the activity calendar's opening (QS); the late finish a lagged
assignment with no work lands on takes the activity calendar's last
working time at or before it, and the late start is the earlier of the
bound and the lag back from there (ZL); an expected finish sizes
resource dependent work once, from its first placement, and the
remaining work runs that size from the activity calendar's opening (XW).
cpm.py does not change. The harness gains 3 fixtures (F205-F207): 203
fixtures, 17028 of 17028 executed. Then, from ea33ea32... (cpm.py) and
523987b6... (cpm_hours.py), after the P6 probes ZZ-CPP-ZRA, -ZWA and -ZBZ
(validation/p6-probes/zero-units-2026-10-19), in the hours pass only: under
a bound on the late start that another assignment takes, an assignment
with no duration and no lag runs back from the activity's late finish to
its resource's last working time at or before it (ZR, H24-09 A1260); and
an assignment with no units per hour is scheduled for its resource's
working hours between its own remaining start and finish, as work (ZW),
which compute_cpm now hands on to compute_cpm_hours with each assignment
(window_start, window_finish). The harness gains 2 fixtures (F208-F209):
205 fixtures, 17482 of 17482 executed. Then, from b7425ea2...
(cpm_hours.py), after held-out set H25 (validation/held-out/H25) and the
P6 probes ZZ-CPP-ZLB and -ALZ (validation/p6-probes/h25-shapes-2026-10-19),
in the hours pass only: a lagged assignment with no work that takes a
start-to-start bound runs back from the activity's late finish, which
another assignment can set later than its landing (ZF); a bound binds
only where it moves an assignment's late finish earlier than its own
calendar's last working time at or before the requirement, and where it
moves none the work is placed as with no bound (BM); and the As Late As
Possible slide of resource dependent work does not move it where no
working time lies between its early finish and the bound (AG). cpm.py
does not change. The harness gains 2 fixtures (F210-F211): 207 fixtures,
17926 of 17926 executed.)

(v2.10.11 candidate, unreleased, 2026-10-18 - cpm.py bumped from 9fab4c0b...:
ENGINE_VERSION reads 2.10.11; the whole-day pass leaves the expected
finish off As Late As Possible work (XL), and under "Make open-ended
activities critical" (compute_cpm's new open_critical parameter, off by
default) an unfinished activity with no successor takes the earlier of
its late finish and its own early finish as its late finish (OC).
cpm_hours.py bumped from fa97fec2...: the hours pass does the same
(compute_cpm_hours, open_critical). Both measured on the P6 probes
ZZ-CPP-XAR, -XAO and -XAN and ZZ-CPP-OCN to -OCM
(validation/p6-probes/oc-xa-2026-10-18), after held-out case H20-11
A1130 and a check of every scheduling option. The harness gains 4
fixtures (F179-F182): 178 fixtures, 12315 of 12315 executed. Then, from
be78ccb6... and a7814416...: under retained logic completed work with no
successor is an open end too and hands back the date it carries; a
successor that is level of effort or a WBS summary makes work not
open-ended (a relationship to one handed to compute_cpm, or the
activity's successors_left_out count) and bounds nothing; and an
expected finish in force on work not yet started drops the early side
of Finish On or After, Finish On and Mandatory Finish (XC), measured on
the P6 probes ZZ-CPP-OER, -OEP, -OEL, -XCR and -XCO
(validation/p6-probes/oc-edges-xc-2026-10-18). compute_cpm also raises
the JS engine's four relationship alerts (self-loop, invalid-rel-type,
lag-non-finite, dangling-rel), where it had dropped or coerced each case
silently and a self-loop reached the cycle check. The harness gains 5
fixtures (F183-F187): 183 fixtures, 12887 of 12887 executed.)

(v2.10.10 candidate, unreleased, 2026-10-18 - cpm.py bumped from f3503896...:
ENGINE_VERSION reads 2.10.10; nothing else. cpm_hours.py bumped from
b5b96203...: where an FF or SF requirement sets the start of resource
dependent work and no activity working time separates its finish from
the requirement, the finish prints at the requirement as it stands on
the activity calendar, and an assignment with no work that sits later
keeps its own time (ZP, _rsrc_forward), measured on the P6 probes
ZZ-CPP-RZFA to -RZFS (validation/p6-probes/h17-followups-2026-10-18)
after held-out case H17-10 A1070. Then, from fb091d18...: the backward
pass of resource dependent work (_rsrc_backward) no longer writes an
empty assignment's finish cap into the flag that decides RL, so work
with an assignment that has no work and no bound taken keeps its own
late finish, as the JS engine does (held-out H18-08 A1120 through
the production converter: P6's late finish 18:00, this port 17:30). The
harness gains 2 fixtures (F177, F178): 174 fixtures, 11776 of 11776
executed.)

(v2.10.9 candidate, unreleased, 2026-10-18 - cpm.py bumped from e7517b05...:
ENGINE_VERSION reads 2.10.9; the whole-day pass leaves the days a
predecessor sat suspended out of the elapsed part of an SS or SF lag on
the forward drive, free float and the ALAP slide (_unexpired_lag with
_suspension_window), as the hours pass does. cpm_hours.py bumped from
d3587b44...: the hours pass does the same off a completed predecessor
(SU), measured on the P6 probes ZZ-CPP-SPLR, -SPLO and -SPLN
(validation/p6-probes/susp-lag-rb-break-2026-10-18). The backward pass
counts the whole elapsed time in both passes, as P6 does (held-out
H13-03, H13-10). The harness gains 2 fixtures (F175-F176): 172 fixtures,
11612 of 11612 executed.)

(v2.10.8 candidate, unreleased, 2026-10-17 - cpm.py bumped from a1a343c1...:
ENGINE_VERSION reads 2.10.8. cpm_hours.py bumped from
bcb198bc...: resource dependent work under way takes the remaining dates
P6 gives it, starting at the activity calendar's next opening where its
resource's calendar puts the early start off it (RU), and free float runs
to a successor's remaining dates where they differ from its early ones
(RF); measured on P6 probes ZZ-CPP-RDU and ZZ-CPP-RDU2, 30 of 30 rows,
validation/p6-probes/rd-underway-2026-10-17. Then cpm.py bumped from
d7c7f4a5... and cpm_hours.py again: under progress override a resume date
after the data date holds the restart of work under way, as under retained
logic, and a completed activity's holds nothing there (RO); measured on P6
probe ZZ-CPP-PORS, 13 of 13 rows, validation/p6-probes/po-resume-2026-10-17.
Then cpm_hours.py again from fbe8e549..., for the rows held-out set H9 left
after RO: free float into a completed successor runs to the date carried
into it, not moved to the activity's next opening (FC); a completed
successor that passes back no date sits at the project finish on the late
side (CL); on resource dependent work under way, and on any under "Start
Float", start float equals finish float (RT); and with two or more
assignments an SS / SF bound sets the late finish every assignment runs
back from (RL); then from 1325e409...: an SF / FF finish requirement on
resource dependent work finishes each assignment at its resource's last
close at or before the requirement and starts its remaining work earlier
on the resource's calendar (RQ, replacing rule 9 of 13-Oct-2026); measured
on P6 probes ZZ-CPP-H9FF, ZZ-CPP-RDTF and ZZ-CPP-RDSF, 53 of 53 rows,
validation/p6-probes/h9-followups-2026-10-17. Then from 37594dd4..., for
the two rows held-out set H10 left: RQ in its full form (a requirement off
the activity calendar's working time first moves to its next opening; with
two or more assignments the activity starts where the first of them would
and every assignment runs from that one start), RW (an SS / SF lead bounds
each assignment at its own calendar's next opening) and LC on resource
dependent work; measured on P6 probes ZZ-CPP-RD2F and ZZ-CPP-RD2L, 55 of 55
rows, validation/p6-probes/h10-followups-2026-10-17. Then from 874a599d...,
for the row held-out set H11 left: RT's clause for resource dependent work
under way holds under progress override only (under retained logic such work
keeps its own late start); measured on P6 probes ZZ-CPP-RDTR and ZZ-CPP-RDTS,
28 of 28 rows, validation/p6-probes/h11-followups-2026-10-17. Then
cpm_hours.py from ded871c6... and cpm.py from 9d267097..., for the five
rows held-out set H12 left: an FF / SF requirement later than the expected
finish places resource dependent work as RQ does and the expected finish
re-sizes nothing (RX); the project's late finish caps a Mandatory Start or
Mandatory Finish pin, so the float can go negative (MC, both passes); and
an SS / SF bound on resource dependent work is held against the activity's
late start, the earliest of its assignments' (RA); measured on P6 probes
ZZ-CPP-RDXP, ZZ-CPP-RDXR, ZZ-CPP-MSNP, ZZ-CPP-MSNR and ZZ-CPP-RD2S, 74 of 74
rows, validation/p6-probes/h12-followups-2026-10-17. Then
cpm_hours.py from 78c28000..., for the four rows held-out set H13 left: an
assignment with no work left sits at its resource's next opening at or after
the activity's start, and a finish requirement moves it only where no
assignment has work left (RZ); and an SS / SF bound on resource dependent
work, a lag's as a lead's, moves to each assignment's next opening off its
working time (RG); measured on thirteen clones of H13-06 and H13-09
(ZZ-CPP-RDZA..RDZD, ZZ-CPP-SSNA..SSNI), 349 of 349 rows,
validation/p6-probes/h13-followups-2026-10-17. Then cpm_hours.py from
9860ebf7..., for the row held-out set H14 left: under retained logic a
completed successor bounds the As Late As Possible slide as it bounds free
float (FC), at the date carried into it, and is not an open end (AC);
measured on six clones of H14-11 (ZZ-CPP-ALCA..ALCF), 144 of 144 rows,
validation/p6-probes/h14-followups-2026-10-17. Then cpm_hours.py from
1666555d..., for the row held-out set H15 left: on resource dependent
work an SS / SF bound off the activity calendar's working time first falls
back to that calendar's close before it, each assignment taking its own
next opening from there, and where it binds and no activity working time
separates that close from the late start, the late start prints at the
close (RB); measured on seven clones of H15-10 (ZZ-CPP-SBNA..SBNG, -SBNI),
203 of 203 rows, validation/p6-probes/h15-followups-2026-10-18.
cpm_minutes.py unchanged.)

(v2.10.7 schedules dated before 2020 and the two situations H6 left
2026-10-16 - cpm.py bumped from 8189c519..., cpm_hours.py from 75a98421...:
ENGINE_VERSION reads 2.10.7; day numbers count from 1-Jan-1900
(EPOCH_YEAR 1900), so the whole-day pass keeps the dates of a schedule dated
before 2020 and an actual start on 1-Jan-2020; day numbers are relative, so
no date or float moves for a schedule dated 2020 or later. As Late As
Possible work under way slides over an SS or SF lag by only its unexpired
part (AU), and with SS lag from the Actual Start an SS link out of completed
work carries no date through it (PS), in both passes; each measured on P6
probes (validation/p6-probes/h6-situations-2026-10-16). The harness gains 6
fixtures (F167-F172): 168 fixtures, 11149 of 11149 executed.)

(v2.10.6 the two differences held-out set H4 left 2026-10-14 - cpm.py bumped
from fcd0fa89..., cpm_hours.py from 6b367aee...: ENGINE_VERSION reads 2.10.6;
under progress override an FS or SS link into a successor already under way
holds As Late As Possible work back no more than it binds the late dates (AP);
a Mandatory Start or Mandatory Finish on work not started sets its own late
date whatever its successors need (MP, hours pass; the whole-day pass already
pinned it). Each rule was measured on P6 probes
(validation/p6-probes/h4-situations-2026-10-14). The harness gains 3 fixtures
(F164-F166): 162 fixtures, 10350 of 10350 executed.)

(v2.10.5 a lag handed on in days 2026-10-14 - cpm.py bumped from
3f90dad0...: ENGINE_VERSION reads 2.10.5; a relationship with lag_days and no lag_hours takes the
predecessor's hours per day under every lag calendar; under rcal_Successor
it took the successor's. Relationships read from an XER carry lag_hours
and do not move.)

(v2.10.4 the three differences H3 left 2026-10-14 - cpm.py bumped from
c3b78951..., cpm_hours.py from b62193a4...: ENGINE_VERSION reads 2.10.4;
progress override lays SS / SF out of work under way from the data date; a
milestone applies no constraint of its other end; a lead landing on a close
keeps it as the late start; an expected finish holds a milestone.)

(v2.10.4 the lag-calendar ALERT 2026-10-13 - cpm.py bumped from
e1b37501...: the lag-calendar-mode-unsupported ALERT no longer calls P6's
project-default and 24-hour lag calendars uncaptured; it says the hours pass
walks them as P6 does and which figures the whole-day pass leaves on the
successor's calendar. Text only: the harness figures do not move.)

(v2.10.3 the two differences held-out set H2 left 2026-10-13 - cpm.py
bumped from ac0191cb..., cpm_hours.py from 2065ce6b...: ENGINE_VERSION reads
2.10.3; a Mandatory Start or Finish dated before the data date on work not
started starts at the data date and keeps the mandatory date on the late side
(MD); free float to an SS successor out of work under way runs from the
restart plus the unexpired lag (SR); under progress override an SS / SF link
out of work under way drives from the same anchor plus the unexpired lag and
holds no free float (SO). Each rule was measured on P6 probes
(validation/p6-probes/h2-situations-2026-10-13). The harness gains 8 fixtures
(F148-F155): 151 fixtures, 8745 of 8745 executed.)

(v2.10.2 the four situations held-out set H1 found 2026-10-13 - cpm.py
bumped from 19e89e8c..., cpm_hours.py from b79513ba...: ENGINE_VERSION reads
2.10.2; on work under way Start On or Before, Start On and Mandatory Start
drop from the late side, and a Start On or Before or Mandatory Start in either
slot takes the other constraint with it (SC); As Late As Possible slides by
free float under way too and past its own late finish, and under progress
override an SS / SF link out of started work holds nothing back (AS); in the
hours pass free float walks the lag back from the successor on the lag
calendar (FL). Each rule was measured on P6 probes
(validation/p6-probes/h1-situations-2026-10-13). The harness gains 7 fixtures
(F141-F147): 143 fixtures, 7634 of 7634 executed.)


(v2.10.1 resource dependent work and the printed float 2026-10-13 - cpm.py
bumped from eb4442e5..., cpm_hours.py from 12e529a4...: ENGINE_VERSION reads
2.10.1, resource dependent work runs on its resources' calendars, the printed
float and the critical set follow the hours pass, float on calendar-less work
counts the days it was scheduled on, the two JS-only alerts are raised here
too, and completed work carries the signed free-float pair; the comments that
carry the cross-validation figures carry the measured ones (136 fixtures, 6994
of 6994 executed). The harness gains 9 fixtures (F132-F140), compares every
node's start and finish float and the hours fixtures' day_pass_float, and
skips nothing.)

(v2.10.0 the hours pass 2026-10-12 - cpm.py bumped from 80fcbd2b...:
ENGINE_VERSION reads 2.10.0, compute_cpm runs the hours pass where the caller
hands on P6's hours (cpm_minutes.py and cpm_hours.py, new in this directory),
and the comments that carry the cross-validation figures carry the measured
ones (127 fixtures, 5133 of 5233 executed). The harness gains 6 fixtures
(F126-F131) and compares the hours pass on them.)

(v2.9.59 P6 parity on whole-day schedules 2026-10-12 - bumped from dd140b1a...:
ENGINE_VERSION reads 2.9.59, a zero-length task's late instant is a close,
and under progress override FF / SF predecessors hold a started activity's
restart while FS / SS into started work bound nothing backward; the comments
that carry the cross-validation figures carry the measured ones (121
fixtures, 4869 of 4967 executed). The harness gains 2 fixtures (F124-F125).)

(v2.9.58 the dates a milestone prints 2026-10-12 - bumped from e306a233...:
ENGINE_VERSION reads 2.9.58, a zero-duration activity prints the date of the
instant it sits at (a day's opening or its close) for its start and finish,
early and late, as P6 does, and the comments that carry the cross-validation
figures carry the measured ones (119 fixtures, 4675 of 4773 executed). No
computed number moves: es / ef / ls / lf, float and every relationship are
unchanged. The harness gains 3 fixtures (F121-F123) and its dates check now
carries the printed finish dates.)

(v2.9.57 external dates 2026-10-11 - bumped from 71e3a07a...: ENGINE_VERSION
reads 2.9.57, compute_cpm takes use_external_dates and reads
external_early_start (a floor on the early start and on a started activity's
restart) and external_late_finish (a cap on the late finish), an open end's
free float runs to the project's early finish whatever caps its late finish
and is none under a mandatory constraint or an applied expected finish, and
the comments that carry the cross-validation figures carry the measured ones
(116 fixtures, 4244 of 4342 executed). Measured on Primavera P6 Professional
23.12.1's own F9 of a synthetic probe, as exported and with "Ignore
relationships to and from other projects" ticked; computed values move where
a schedule carries an external date, and free float moves on open ends whose
late finish a constraint caps or that an applied expected finish holds. The
harness gains 2 fixtures (F119-F120).)

(v2.9.56 parseXER reads missing or blank scheduling options as P6 does
2026-10-11 - bumped from 05278a48...: ENGINE_VERSION reads 2.9.56. No computed
value of compute_cpm moves: the change is in the JS engine's parseXER, which
now hands on "Use Expected Finish Dates" on and the predecessor lag calendar
when SCHEDOPTIONS is absent, and Use Expected Finish Dates on and the
successor lag calendar when those fields are blank, as P6 Professional 23.12.1
scheduled such files (measured 11-Oct-2026). This reference's callers (the CPP
converters) already hand compute_cpm those values. The harness is unchanged:
114 fixtures, 3924 of 4022 executed.)

(v2.9.55 start float of work under way 2026-10-11 - bumped from df755780...:
ENGINE_VERSION reads 2.9.55, start float on work under way runs from the
restart instead of the actual start (_start_float_from), an open end's free
float is the finish window whatever float_type selected, and the comments that
carry the cross-validation figures carry the measured ones (114 fixtures, 3924
of 4022 executed). Measured on Primavera P6 Professional 23.12.1's own F9 of a
synthetic probe under all three float methods; computed values move only under
FT_Start or FT_Min. The harness gains 2 fixtures (F117-F118), the first to hand
the engines a float_type.)

(v2.9.54 constraints off working time, ALAP by free float, milestone instants
2026-10-10 - bumped from 1196ea47...: ENGINE_VERSION reads 2.9.54, start
constraints dated on time the calendar does not work start at the next working
time, a finish constraint on a non-working day resolves to the next opening,
ALAP slides by free float, a finish milestone held by a finish constraint sits
at the constraint's instant, and the comments that carry the cross-validation
figures carry the measured ones (112 fixtures, 3814 of 3912 executed). The
rules were measured on Primavera P6 Professional 23.12.1's own F9 of a
synthetic probe project; computed values move where a schedule carries them.
The harness gains 4 fixtures (F113-F116).)

(v2.9.53 an expected finish that leaves no working time 2026-10-09 - bumped
from ee7ba453...: ENGINE_VERSION reads 2.9.53, compute_cpm reads
resource_assignments and keeps the remaining duration of an assigned
activity whose expected finish leaves no working time, and the comments that
carry the cross-validation figures carry the measured ones (108 fixtures,
3482 of 3580 executed). The rule was measured on Primavera P6 Professional
23.12.1's own F9 of synthetic probe projects; computed values move where a
schedule carries it. The harness gains 2 fixtures (F111-F112).)

(v2.9.52 expected finish dates and finish constraints on work under way 2026-10-07 -
bumped from e2266029...: ENGINE_VERSION reads 2.9.52, compute_cpm takes
use_expected_finish and reads expected_finish, finish constraints on started
work keep only their late side, and the comments that carry the
cross-validation figures carry the measured ones (106 fixtures, 3202 of 3288
executed). Both rules were measured on Primavera P6 Professional 23.12.1's
own F9 of synthetic probe projects; computed values move where a schedule
carries them. The harness gains 5 fixtures (F106-F110).)

(v2.9.51 parseXER keeps completed activities 2026-10-04 - bumped from
5a644060...: ENGINE_VERSION reads 2.9.51. No computed value of compute_cpm moves:
the change is in the JS engine's parseXER, which now keeps a completed
activity with its actual dates, as this reference's callers (the CPP
converters) always handed it, and in the JS float burndown chart's text,
which this file does not draw.)

(v2.9.50 the Must Finish By under "opened projects" 2026-10-03 - bumped from
24aa3548...: ENGINE_VERSION reads 2.9.50, the comments that carry the
cross-validation figures carry the measured ones (101 fixtures, 2623 of 2705
executed), and the Must Finish By comment records the measurement: Primavera
P6 Professional 23.12.1, with one project open, applied the Must Finish By
under SCHEDOPTIONS sched_use_project_end_date_for_float = N on its own F9 of
the synthetic Larchmere update at three data dates. No computed value moves:
the flag never reaches compute_cpm, and the change it brings is in the JS
engine's parseXER, which now hands project_finish on whatever the flag. The
harness gains 2 fixtures (F104-F105) pinning the measured shape: 101
fixtures, 2623 of 2705 executed and bit-identical.
Prior:
(v2.9.49 Must Finish By, resume date and completed work 2026-09-27 - bumped
from 7e3772f4...: four rules measured on Primavera P6 Professional
23.12.1's own F9 of the website demo update at three data dates. MFB:
compute_cpm(project_finish=...) seeds every late date on each activity's own
calendar (_deadline_lf_for), its time of day read on the shift close as a
finish constraint's is; the reported project finish stays the early finish
and an open end's free float still runs to it. RES: under retained logic no
work on a suspended activity (suspend_date beside resume_date, as P6 enters
them) is scheduled before its resume_date (_resume_floor): a completed
activity resumed after the data date is stamped there, a started one
restarts there. A resume date under progress override, or with no suspend
date (an MS Project conversion), is not applied and a WARN names it. CC: a
completed predecessor hands a completed successor its stamp with no lag
(v2.9.47 laid the unexpired lag there, inferred). FF: free float runs to a
completed successor's stamp under retained logic with a data date. Applied
to this reference by the same patch as the canonical engine; the harness
gains 17 fixtures (F87-F103): 99 fixtures, 2465 of 2539 executed and
bit-identical, F75 re-described.
Prior:
(v2.9.48 completed-activity last worked day 2026-09-27 - bumped from 8148a758...:
ef_last_worked_date / lf_last_worked_date on a COMPLETED activity whose
actual finish carries its closing time (ef_instant after ef) are its actual
finish date, where the working-day retreat printed the day before it. A
date-only or before-noon finish still retreats. No computed value moves.
The comments that carried the 1009 / 1015 figures carry the measured ones,
and ENGINE_VERSION reads 2.9.48. Applied to this reference by the same
patch as the canonical engine; the 82-fixture harness stays at 1957 of 2011
executed and bit-identical.
Prior:
(v2.9.47 unexpired-lag wave 2026-09-23 - bumped from e08e402d...: three
rules measured in P6 Professional 23.12 on probe projects scheduled one at
a time and read back from the P6 database, and on real exports (client
schedules, not named). SSL: an SS/SF link off a STARTED, incomplete
predecessor lays only the UNEXPIRED part of its lag, the lag less the
working time on the lag calendar from the actual start to the data date,
from the restart (_unexpired_lag). This replaces SS_U, max(actual_start +
lag, restart), which agreed only while the restart sat at the data date.
Under P6's "Calculate start-to-start lag from: Actual Start"
(compute_cpm(ss_lag_from='actual_start'), SCHEDOPTIONS
sched_lag_early_start_flag = N) an SS link is laid from the DATA DATE
instead of the restart (_ss_anchor_for); SF and the backward pass ignore
the option. An SS/SF link off started work INTO a completed activity lays
no lag: the completed activity carries the anchor itself. FA: a COMPLETED
predecessor drives at its stamp (the data date, or the date it carries
from unfinished work) plus the unexpired lag, never from an actual date
after the data date (_done_drive). Applied to this reference by the same
patches as the canonical engine; the 53-fixture harness gains 29 fixtures
(F58-F86): 82 fixtures, 1957 of 2011 executed and bit-identical, F53 and
F61 re-described. Not modelled: a suspended predecessor (P6 counts only
the time worked before the suspension and restarts at the resume date).
Prior:
(v2.9.46 retained-logic pass-through + P6 parity for started predecessors
2026-09-21 - bumped from 34dbc2aa...: under retained logic P6 does not stop
at a COMPLETED activity - it schedules it like any other, with zero
remaining duration, so a completed activity that is itself out of sequence
(its own predecessor still unfinished) carries that predecessor's date on
to ITS successors, without the relationship's lag into it. Measured on a
503-activity real schedule read back from the P6 database (not named, a
client schedule): P6 stamps early start = early finish on all 302
completed rows, 84 of them later than the data date; a rule written from
P6's own stored dates alone (no engine) reproduces 503 of 503 early starts
and late finishes to the minute under retained logic, and 201 of 201
incomplete rows with NO pass-through under progress override. With the
pass-through, incomplete rows matching P6 go 83 -> 146 of 201 on early
start/finish and 55 -> 141 on total float.
SS_U (same wave): for an SS/SF successor of a STARTED, incomplete
predecessor, drive = max(actual_start + lag, restart), the restart
contributing WITHOUT its own lag applied (backward mirror: the effective
backward lag is only the portion of actual_start + lag that extends past
the data date). Measured on 9 SS+5d links on the same file, closing all 55
date differences remaining after the pass-through fix alone: combined
201/201/201/201 on ES/EF/TF/FF.
PO_SNAP (same wave): progress_override applies the same forward-snap to
its restart anchor that retained_logic already did (D3, v2.9.43). A data
date encoded at a non-working instant (the close of a Saturday) left the
progress_override remaining-bar walk starting on it and landing one
working day early on 194 of 201 in-progress rows; with the snap, 201/201.
Deliberately not in this wave (measured, recorded alongside the proposal):
the progress-override backward pass keeping links into started successors
that P6 drops; a validator blind spot on the same completed-node
pass-through, sharing the identical fix. Applied to this reference by the
same patch as the canonical engine; the 46-fixture harness stays at 1009
of 1015 executed and bit-identical, plus 7 new fixtures (F51-F57)
exercising pass-through, SS_U and PO_SNAP directly, all bit-identical.
Prior:
(v2.9.45 finish-constraint instants 2026-09-21 - bumped from
a3ebb418...: a P6 constraint date is an INSTANT and the time of day
decides which working-day boundary it names. _normalize_constraint
truncated it with [:10] and the clamp then compared the bare date
against ef / lf, which since v2.9.44 are EXCLUSIVE boundaries, so every
finish constraint written at the close of its own working day bound one
working day early in both passes. The rule: the bare constraint date,
advanced ONE working day on the activity's own calendar if and only if
the instant falls at or after the close of that day's shift, read
hour-accurately out of CALENDAR.clndr_data (_constraint_finish_num /
_calendar_day_close / _day_close_tables). Not the clock: the same 16:00
is the close on an 08:00-16:00 calendar and one working hour INSIDE the
day on an 08:00-12:00 + 13:00-17:00 one, and both shapes occur. Where
no hour detail is available the v2.9.44 answer is returned and
constraint-instant-unresolved is emitted rather than guessed; a
constraint with no time at all is untouched. Start constraints were
measured over the same population, found already correct, and are not
touched. Applied to this reference by the same patch as the canonical
engine; the 46-fixture harness stays at 1009 of 1015 executed and
bit-identical. Measured P6 against P6 over 205 real exports and 2,032
constrained rows: 113 of 796 early-finish and 151 of 254 late-finish
constraint-pinned rows were exactly one working day out; the new rule
fixes all 264 and regresses none.
Prior:
(v2.9.44 cross-calendar finish instants 2026-09-15 - bumped from
83c6db6f...: a successor is driven from its predecessor's finish INSTANT
(the close of the last worked period, Friday 17:00 = the opening of
Saturday) and snapped onto its OWN calendar; a positive lag is working
time on the relationship-lag calendar counted from that instant; a finish
milestone (task_type TT_FinMile) sits at the instant that drove it; a
completed predecessor's instant comes from the time of its actual finish;
the data date honours its time of day; the backward pass mirrors it
(_lag_back_from_instant / _snap_bwd / _lf_instant_of), so forward and
backward walks are inverses on cross-calendar links. Nodes carry
ef_instant / ef_instant_date beside the boundary ef. Applied to this
reference by the same patch as the canonical engine; the 46-fixture
harness stays at 1009 of 1015 executed and bit-identical. Measured on a
2,898-activity five-calendar real export: every residual root divergence
from P6's stored early dates was one of these shapes once the 40 rows
whose stored dates the file's own logic cannot produce were pinned.
Prior:
(v2.9.43 retained-logic P6 semantics wave 2026-09-02 - bumped from
76cff495... (and re-rotated within the unpushed wave from 7249f3ed... by
the F4 + calendar-predicate fixups): SS/SF drives from a started
incomplete predecessor read its RESTART rather than its historical actual
start (D1); completed predecessors no longer feed the restart drives of a
started successor (D2); the in-progress restart anchor snaps forward on
the activity calendar (D3); an actual start recorded after the data date
no longer floors the restart anchor (F4); a started activity with no
remaining_duration gets a defined restart = snap_fwd(max(data date,
actual start)) as an SS/SF drive source (D5); and the clndr_data decoder
with P6 Standard-calendar fallback emulation + calendar-corrupt-p6-
fallback forensic ALERT is ported (D7 - fallback predicate: finish-first
slot pairs AND an illegal clndr_type token; legal-typed finish-first
records decode as their genuine declared week). Derived from P6's own
stored restart/reend dates on a private oracle corpus of real progressed
exports: the implemented rule reproduces 380/380 in-progress rows and
148/148 not-started probe rows at minute resolution; this day-granular
engine realizes 375/380 restarts, 368/380 reends and 140/148 probe starts
at day level (residuals are all sub-day quantization, bounded at one
working day); SF and the D2 not-started branch remain INFERRED (no
discriminating corpus instance). Prior:
post-v2.9.39 - bumped from da792b52... by c279a5c: embedded coverage-gap
disclosure strings in the module header only, no math change. Prior:
v2.9.39 release 2026-08-11 from 89fb6f05...: ENGINE_VERSION sync
2.9.34 -> 2.9.39 only, no math change. Prior: P6 alignment wave B4+B5
2026-08-11 from 0e95eb67...: retained-
logic restart, T3.19 pin deletion, schedule_mode, FF completed-successor
exclusion + zero floor with ff_signed, OoS detector parity port; fitted to
capture 9b748cc cases 05/09/10. Prior: B3 from 3005a433...: Mandatory
Finish pins both ends, ES back-computed from the EF pin, fitted to capture
9b748cc case 11. Prior: B2 2026-08-11 from 50ddea54...: per-calendar
project-finish LF seed + SS/SF backward drives target LS, fitted to capture
9b748cc cases 02/04/06.

Read "fitted", not "validated". Capture 9b748cc is the only P6 capture in
this repo, and it scored 6 PASS / 7 FAIL of 13 cases before any of the
rules above were written. Each rule was authored to reproduce the P6
answers pinned in the specific cases it names - the "B4"/"B5" comments in
cpm.py mark the sites - after which the engine changed (23ffeca, 264de84,
bf442d5, 05dc8b4) and the comparison matrix was regenerated (f90b0cb) to
read 13/13. No held-out post-fix capture exists, so no rule listed here
has been checked against P6 data it was not fitted to.)
```

The hash is regenerated on every `npm run attest` and written to
`python_reference/cpm.py.sha256` (gitignored sidecar) for mechanical
`shasum -c` verification.

(v2.9.27 — bumped substantially from v2.9.12's `4b65db3b...`. Three paired
JS+Python fixes landed: **R6** completed-successor skip in backward
propagation per SCL Protocol §4 retained-logic; **R12** data_date floor
snaps forward to next workday when it falls on a non-workday for the
activity's calendar; **R21** MonFri fast path ported from JS (~13×/250×/
900× speedup at 5d/30d/120d walks, bit-identical to the day-by-day
walker on clean Mon-Fri with no holidays). Three F24-class Python
parity backports closed the longest-standing JS-only gaps: `tf_working_days`,
`ff`, `ff_working_days` now in Python with a new `_count_work_days_between`
helper. `compute_topology_hash` got the v2.9.20 JS hardenings:
`str()` coercion of codes for numeric/string parity (A12-M1),
`input_relationship_count` vs `hashed_relationship_count` distinction
(A12-M2), `algorithm: null` for empty-schedule branch (A12-M4). Python
`_cal_for` now honors a `project_calendar` fallback (R10). Mandatory
`constraint-widens-lf` WARN now fires symmetrically on all four P6
mandatory types (MS_Start/SO + MS_Finish/MFO — R6). Crossval JS↔Python
bit-identical surface expanded from 444 → 747 checks across 43 fixtures.
See CHANGELOG.md v2.9.27 entry for the full audit-cross-reference.

Prior v2.9.11 Round 8 R8A — bumped from 924a8bb2 with ENGINE_VERSION sync
only (2.9.10 → 2.9.11). The R8A engine math fix wave is JS-only — see
CHANGELOG.md v2.9.11 entry for the four T1 fixes. No Python math changes.

Prior v2.9.10 Round 8 — bumped from 0602e50d with two changes: ENGINE_VERSION
2.9.8 → 2.9.10 sync (matches the JS engine), and in-progress
actual-start pinning backported: when an activity has `actual_start`
set but is not is_complete, ES is pinned to actual_start (predecessor
logic and the data_date floor cannot override) and the forward-pass
constraint clamps are bypassed. This is Oracle P6 / CPM forward-pass
behaviour, and the reference was changed here to mirror the JS engine at
cpm-engine.js Section ~931, so fixture F27 checks that the two
implementations agree rather than corroborating the rule independently.
See DAUBERT.md, section "Validator independence".

Prior v2.9.8 Round 6 — bumped from 9a966777 with two changes: ENGINE_VERSION
2.9.7 → 2.9.8 sync, and `tf` initialized as int `0` instead of float `0.0`
in three sites so JSON cross-engine equality holds for `is_complete` and
ALAP-slid activities. No math change.)

The hash is also printed by `npm run crossval` at startup. To verify the bundled file has not drifted:

```bash
# POSIX
shasum -a 256 python_reference/cpm.py

# Windows PowerShell
Get-FileHash python_reference/cpm.py -Algorithm SHA256
```

Compare the hash you computed against the pin recorded above. Do not compare it against the hash `npm run crossval` prints: that banner hashes whichever `cpm.py` the harness resolved, in the same run, so it tells you which file was loaded, not whether that file matches the pin. If your computed hash disagrees with the pin, the bundled file has drifted from the bytes the published result was produced on, and the cross-validation result is **invalid** until it is re-run from a clean checkout at the pinned bytes. The pin above is asserted against the bundled bytes by `tests/no-stale-version-refs.test.js`, which hashes `python_reference/cpm.py` under `npm run test:version-refs` (and therefore under `npm run test:all`, though not under bare `npm test`, which runs only `cpm-engine.test.js`) and fails if the pin or the figures in the Expected-output block below disagree, so it cannot silently lag a content edit; the generated `python_reference/cpm.py.sha256` and `release-evidence/<version>/python_reference-cpm.py.sha256` carry the hash of the released bytes (`da792b52...` at v2.9.39).

## Usage

`cpm-engine.crossval.js` resolves the Python reference directory in this priority order:

1. `$CPP_PYTHON_REFERENCE_DIR` env var (explicit override)
2. `$CPP_PYTHON_REFERENCE_DIRS` (colon/semicolon-separated list)
3. **`./python_reference/`** (this directory — default for external consumers)
4. `../../../_cpp_common/scripts/` (CPP-internal source-tree layout)

You can also import this module directly:

```python
from python_reference.cpm import compute_cpm, date_to_num

result = compute_cpm(
    activities=[
        {'code': 'A', 'duration_days': 5, 'clndr_id': 'MF'},
        {'code': 'B', 'duration_days': 7, 'clndr_id': 'MF'},
    ],
    relationships=[
        {'from_code': 'A', 'to_code': 'B', 'type': 'FS', 'lag_days': 0},
    ],
    data_date='2026-01-05',
    cal_map={'MF': {'work_days': [1, 2, 3, 4, 5], 'holidays': []}},
)
```

## Running cross-validation

From the repository root:

```bash
npm run crossval
```

Expected output (Node 18+, Python 3.8+):

```
Python reference: <repo>/python_reference/cpm.py
  bytes: 374899
  sha-256:  35b35dbf3fb2f3e080bf0a5e730355a4643676e71bc0cb1a3129e700b200047c
--- F1 -- A->B->C linear, no cal ---
  PASS  project_finish_num
  PASS  project_finish
  ...
=========================================
  Fixtures: 236 passed, 0 failed
  Checks:   22270 / 22270 comparisons executed (the denominator is checks run, not the full field surface: a guarded field is skipped and not counted when either engine does not emit it, and the free-float guards on ff, ff_working_days, ff_signed and ff_signed_working_days also skip when either side is null)
=========================================
```

## License

MIT. See [`../LICENSE`](../LICENSE).

## Reporting Drift

If you find a fixture where the JS and Python implementations disagree, please file an issue with the fixture name, the failing check, and both outputs:

https://github.com/danafitkowski/cpp-cpm-engine/issues
