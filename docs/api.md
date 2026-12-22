# Public API

The engine exposes a single CommonJS / ES module / browser global with the following surface. Everything else is internal.

```js
const E = require('@critical-path-partners/cpm-engine');
```

---

## Constants

| Name                   | Type    | Description                                                              |
|------------------------|---------|--------------------------------------------------------------------------|
| `E.ENGINE_VERSION`     | string  | Engine version string. Synchronized with `package.json`. e.g. `'2.10.24'` at the current tag.|
| `E.EPOCH_YEAR`         | number  | `1900` — the epoch anchor for internal day-offset arithmetic (since v2.10.7; 2020 before). |
| `E.EPOCH_MONTH`        | number  | `1`.                                                                     |
| `E.EPOCH_DAY`          | number  | `1`.                                                                     |
| `E.VALID_REL_TYPES`    | string[]| `['FS', 'SS', 'FF', 'SF']`.                                              |
| `E.LISTED_JURISDICTIONS` | string[] | All 66 jurisdiction codes (`'CA-FED'`, `'CA-ON'`, `'US-FED'`, `'US-CA'`, ...).|

---

## Date helpers

### `E.dateToNum(s)`

Convert a `'YYYY-MM-DD'` string (or `'YYYY-MM-DD HH:MM'`) to an integer day offset from epoch (1900-01-01).

```js
E.dateToNum('2026-01-05'); // 2196
```

### `E.numToDate(n)`

Inverse of `dateToNum`. Returns `''` for `n <= 0` or non-finite.

```js
E.numToDate(2196); // '2026-01-05'
```

### `E.addWorkDays(startNum, n, calendarInfo)`

Add `n` working days to the day-offset `startNum`, using the supplied calendar.

```js
E.addWorkDays(
    E.dateToNum('2026-01-05'),
    5,
    { work_days: [1, 2, 3, 4, 5], holidays: ['2026-01-07'] }
);
// Returns the day-offset for 2026-01-13 (Tue) — Mon→ + 5wd skipping Wed.
```

**Calendar info object:**

- `work_days` — array of weekday integers (`0=Sun, 1=Mon, ..., 6=Sat`). Default `[1,2,3,4,5]`.
- `holidays` — array of `'YYYY-MM-DD'` strings, forced OFF (non-working even when the weekday is normally worked). Default `[]`.
- `special_workdays` — array of `'YYYY-MM-DD'` strings, forced ON (worked even when the weekday is normally non-working — a worked Saturday, a shift added to an idle day). Default `[]`. Optional; omitting it leaves the calendar's behaviour exactly as it was before the field existed.

Exception precedence: an explicit `holidays` entry wins (the day is off), then an explicit `special_workdays` entry (the day is on), otherwise the weekly `work_days` pattern decides.

### `E.subtractWorkDays(endNum, n, calendarInfo)`

Inverse of `addWorkDays`.

---

## Topological sort + Tarjan SCC

### `E.topologicalSort(codes, succMap, predMap)`

Kahn's algorithm. Returns `{ order: [...], hasCycle: false }` on success, `{ order: [...], hasCycle: true, cycles: [...] }` on cycle detection.

### `E.tarjanSCC(codes, succMap)`

Tarjan's strongly-connected-components algorithm (iterative, stack-safe). Returns `{ sccs: [[...]], cycles: [[...]] }`.

---

## Core CPM

### `E.computeCPM(activities, relationships, opts)`

The flagship function. Calendar-aware forward + backward pass, total float, free float, driving predecessor identification, out-of-sequence detection.

**Activities array:**

```js
[
    {
        code: 'A',                       // Required. Unique string ID. Recommended: match /^[\w.-]+$/ — alphanumeric, dot, underscore, hyphen. The engine coerces numeric codes via String() at hash boundaries (audit A12-M1) and trims surrounding whitespace at relationship-endpoint matching (audit R19), but codes containing control characters / pipe / colon / null bytes are accepted, hashed, and propagated — they may be unwieldy in dashboards. Avoid `__proto__` / `constructor` / `prototype` as activity codes (Object.create(null) maps guard against prototype pollution but adversarial codes are bad hygiene). Codepoint sort is used at hash boundaries so non-ASCII codes work correctly JS↔Python (audit R13).
        duration_days: 5,                // Required. Calendar-day duration.
        early_start: '2026-01-05',       // Optional. Pin ES to this date (or later via predecessors).
        clndr_id: 'MF',                  // Optional. Calendar key in opts.calMap.
        actual_start: '2026-01-05',      // Optional. Marks activity as in-progress. A recorded actual start governs ES over the data-date floor and over predecessor-driven early start, per Oracle P6 / CPM forward-pass semantics.
        actual_finish: '2026-01-12',     // Optional. Marks activity as complete. EXCLUSIVE BOUNDARY, not the last worked day — see below.
        is_complete: false,              // Optional. Sets ES=actual_start, EF=actual_finish (verbatim; the engine does NOT re-normalise it).
        suspend_date: '2026-09-28 08:00', // Optional (since v2.9.49). P6's TASK.suspend_date. A resume date is applied only beside one, as P6 enters them.
        resume_date: '2026-10-12 08:00', // Optional (since v2.9.49). P6's TASK.resume_date, time included. Under retained logic no work on a suspended activity is scheduled before it when it is after the data date: a completed activity is stamped there and drives its successors from it, a started one restarts there (INFO resume-date-holds names each). Under progress override a started one restarts there too, and a completed one's holds nothing (since v2.10.8; through v2.10.7 the date was not applied there and a WARN resume-date-not-applied named it). Without a suspend_date it is not applied (WARN resume-date-without-suspend: MS Project conversions carry that shape, which P6 was never measured scheduling).
        constraint: {                    // Optional. Primary P6 constraint.
            type: 'SNET',                //   One of: SNET | SNLT | FNET | FNLT | MS_Start | MS_Finish | MFO | SO | ALAP.
            date: '2026-01-10',          //   Anchor date for date-bearing constraints (omit for ALAP).
        },                               //   See DAUBERT.md §8 for per-type forward/backward semantics.
        constraint2: {                   // Optional. Secondary P6 constraint (v2.9.7+). Applied after primary
            type: 'FNLT',                //   per Oracle P6 Database Reference (TASK.cstr_type2 / cstr_date).
            date: '2026-01-20',          //   Common pairing: SNET (primary) + FNLT (secondary) = window pin.
        },                               //   Same enum as primary `constraint.type`.
        external_early_start: '2026-10-29 08:00', // Optional (since v2.9.57). P6's TASK.external_early_start_date, kept for a relationship to
                                         //   another project that is not in the database. A floor on ES, applied before constraints
                                         //   (beside SNET the later wins); a date off working time or at a close starts at the next
                                         //   working time; a started activity's restart moves to it under retained logic.
        external_late_finish: '2026-11-06 17:00', // Optional (since v2.9.57). P6's TASK.external_late_end_date. A cap on LF, started work
                                         //   included; negative float when earlier than EF; a non-working day falls back to the close
                                         //   before. Both raise WARN external-date-applied; both are ignored under opts.useExternalDates false.
    },
    // ...
]
```

> **`actual_finish` is an EF boundary, not the last worked day.**
> The engine's early finish is **exclusive** everywhere (`docs/algorithm.md` § 3:
> a 5-day Mon-Fri task starting Mon 2026-01-05 has `EF = 2026-01-12`, not
> Fri 2026-01-09). A completed activity takes `EF = actual_finish` verbatim, so
> `actual_finish` must be supplied in the **same** exclusive form: the start of
> the first working day AFTER the last day worked. Primavera writes it that way
> itself — in a real progressed export, a completed activity carrying
> `act_end_date 2026-06-26 16:00` is stored by P6 with
> `early_end_date 2026-06-29 08:00`, the same instant expressed as the next
> opening. Passing the last worked day instead (`2026-01-09` above) makes every
> **lagged** FS successor of completed work start one working day early, and the
> error propagates down the chain. With lag 0 the data-date floor usually masks
> it, which is why this is easy to get wrong and hard to notice.
>
> Measured: normalising `actual_finish` inside the engine instead (advancing it
> one working day) was tried and **regressed** agreement against P6's own stored
> dates — on a 786-activity real export `rate_lf` fell from 0.80662 to 0.80534
> with no field improving — because callers that already follow this contract
> would be shifted twice. The contract is the exclusive form; the engine does not
> guess which form it was handed.
>
> P6's own `act_end_date`, time included (`'2026-01-09 16:00'`), is the other
> form that reads correctly. Since v2.9.44 the engine takes its INSTANT: the close
> of 09-Jan, the same instant as the boundary `2026-01-12` on a Mon-Fri
> calendar. A time before noon is read as the opening of its day.
>
> **Last worked day of a completed activity** (`ef_last_worked_date` /
> `lf_last_worked_date`, fixed since v2.9.48). Both forms of the same finish
> print the same day, the one P6 prints: `09-Jan` above. A finish carrying its
> closing time prints its own date (a Saturday finish on a Mon-Fri calendar
> prints the Saturday); a date-only boundary, or a time before noon, prints the
> working day before it, because that is the instant successors are scheduled
> from. Before that fix the closing-time form printed the working day before
> its own finish date.
>
> **The dates a milestone prints** (since v2.9.58). A milestone occupies one
> instant, a day's opening (08:00) or its close (17:00), and P6 prints that
> instant's own date for its start and its finish. A start milestone, and any
> zero-duration activity that is not a finish milestone (`task_type`
> `'TT_FinMile'`), starts at an opening; a finish milestone's late instant is a
> close; otherwise the instant takes the kind of what binds it (a link, a lag,
> the data date, a start floor, a constraint), then working time on the
> milestone's own calendar. `es_date`, `ef_last_worked_date`, `ls_date` and
> `lf_last_worked_date` print it; `es` / `ef` / `ls` / `lf` and `ef_date` /
> `lf_date` keep the boundary numbering. Before that rule a finish milestone after a
> Friday finish printed its start as the Monday, and a start milestone printed
> its finish as the working day before its start.
>
> **Zero-length tasks** (since v2.9.59). A task (`task_type` `'TT_Task'` or
> `'TT_Rsrc'`) with no remaining work sits at an opening early and at a close
> late, as a finish milestone does: its late dates print the close before its
> successor's late start, and it hands that close to what drives it. Only a
> start milestone (`'TT_Mile'`) keeps the kind of the instant that binds it
> late.
>
> **Progress override** (`opts.scheduleMode: 'progress_override'`,
> since v2.9.59). A started activity's restart ignores the links into its start
> and honours the links into its finish: an FF / SF predecessor holds it to that
> predecessor's finish (start, for SF) less the remaining work. On the backward
> pass FS / SS links into started work bound nothing. FF is measured on P6's
> own output; SF and the backward FS are inferred by the same start / finish
> split.

**Relationships array:**

```js
[
    {
        from_code: 'A',
        to_code: 'B',
        type: 'FS',         // 'FS' | 'SS' | 'FF' | 'SF'
        lag_days: 0,        // May be negative.
    },
    // ...
]
```

**Day granularity (v2.9.11+).** The engine operates exclusively in whole-day
units. `lag_days` and `duration_days` are `Math.round()`-ed at the internal
calendar-arithmetic boundary (see `addWorkDays` / `subtractWorkDays`). P6
typically stores lags in hours; `parseXER` converts via `lag_hr_cnt / 8`,
which produces fractional days for any non-multiple-of-8 hour value (e.g. a
4-hour P6 lag becomes `0.5` days). When that happens the engine emits a
`SUB_DAY_LAG_ROUNDED` alert at the affected callsite identifying the
fractional input and the rounded value. The forensic implication: 50
successive 4-hour lags could silently inflate project finish by up to 50
calendar days vs P6 — the alert flags the schedule as requiring sub-day
precision review before relying on the dates. Since v2.10.0 a caller that hands on P6's own hours
(`remaining_hours` with `remaining_hours_days` on the activities, `lag_hours` on the
relationships; `getTasks()` and `getRelationships()` carry them) gets the hours pass
below, which schedules those lags to the minute; the alert is then an INFO.

> **The hours pass** (since v2.10.0). With P6's hours handed on, `computeCPM` also
> schedules the network in minutes on each calendar's own working periods (shifts,
> breaks, exception days with their own hours) and every unfinished node gains:
>
> | Field | Meaning |
> |---|---|
> | `early_start_dt` | early start, `'YYYY-MM-DD HH:MM'` (the restart of work under way) |
> | `early_finish_dt` | early finish |
> | `late_start_dt` | late start (the remaining late start of work under way) |
> | `late_finish_dt` | late finish |
> | `tf_hours` / `ff_hours` | total and free float in working hours |
> | `day_pass_dates` | the day pass's printed dates the hours pass replaced, where any moved |
> | `day_pass_float` | the day pass's printed float the hours pass replaced, where any moved (since v2.10.1) |
>
> The printed dates (`es_date`, `ls_date`, `restart_date`, `remaining_late_start_date`,
> `ef_last_worked_date`, `lf_last_worked_date`) take the dates of those instants.
> Since v2.10.1 the printed float does too: `tf_working_days`, `tf_start_working_days`,
> `tf_finish_working_days`, `ff_working_days` and `ff_signed_working_days` are the hours
> pass's float over the activity calendar's hours per day (a whole number of days stays
> an integer), and `criticalCodes` is total float at or below zero in hours. `es`, `ef`,
> `ls`, `lf`, `ef_date`, `lf_date`, `tf` and `ff` stay the day pass's.
>
> **Resource dependent work** (since v2.10.1). A `TT_Rsrc` activity may carry
> `assignments`: `[{clndr_id, remaining_hours, lag_hours, driving}]`, one per resource
> assignment, each on its resource's calendar (`parseXER` builds them from TASKRSRC and
> RSRC for unfinished resource dependent work). Each driving assignment is scheduled on
> its own calendar, the start taking the activity calendar's next opening first; the
> activity spans the earliest assignment start to the latest finish. An activity without
> `assignments` is scheduled on its own calendar, as before.
> `result.hours` is `{applied, unit, project_finish_dt, lag_calendar, float_type,
> sized_from_days}`, or `{applied: false, reason}` when no activity carries hours or
> there is no data date or no calendar. An activity without hours (inserted after
> conversion) is sized from its days on its calendar's hours per day; one whose days
> moved off `remaining_hours_days` has its hours scaled with them; both are named in
> `sized_from_days`. `E.computeCPMHours(activities, relationships, opts)` runs the
> minutes CPM on its own (snake_case inputs: `remaining_minutes`, `lag_minutes`,
> `data_date`, `cal_map`, `schedule_mode`, `lag_calendar`, `project_calendar`,
> `project_finish`, `ss_lag_from`, `use_expected_finish`, `use_external_dates`,
> `float_type`) and returns instants in minutes since 2020-01-01 00:00.
>
> **Level of effort** (since v2.10.21). The network leaves a level of effort (`TT_LOE`) out,
> as before: it drives nothing, its float is not the network's, and it is in no critical
> set. When the hours pass ran, each `TT_LOE` activity handed to `computeCPM` (code,
> calendar, and its actual dates when started or complete) is dated after the network
> from the activities it is linked to, and returned in `result.level_of_effort`, as P6
> stores a level of effort's dates:
> - **actual dates** (since v2.10.22): P6 sets them itself at the F9, from the progress of
>   the work it is linked to, whatever the file says. A level of effort not handed in
>   finished is under way from the earliest of its SS predecessors' actual starts and its
>   completed FS predecessors' actual finishes, each lag walked on the lag calendar (no
>   lag: that instant itself), when that falls by the data date; a handed actual start
>   the links do not give moves to theirs. It is finished once every finish link has its
>   date, at the latest of its completed FF predecessors' actual finishes (lag walked
>   on), its FS successors' actual starts and its completed FF successors' actual
>   finishes (lag walked back), never before its start and by the data date. One no SS
>   or FS link starts, or one handed in finished, keeps the dates it is handed;
> - **no successor** (since v2.10.23): with no successor link of any kind (to network
>   work, another level of effort or a WBS summary, finished or not) and its finish on
>   its links to network work by the data date (instants), P6 finishes it at the F9:
>   actual finish the data date, actual start from its links or as handed, else the data
>   date (`actual_from: 'no successor'`). P6 decides this before it reads links from other
>   levels of effort: one whose finish another then carries past the data date stays
>   under way, its late start at the data date and no late finish stored;
> - **start**: the earliest of its SS predecessors' starts and FS predecessors' finishes,
>   lag walked on the lag calendar, and (since v2.10.23) of its SS successors' starts and
>   SF successors' finishes, lag walked back; at the next opening of its own calendar and
>   never before the data date; one under way restarts at the data date;
> - **finish**: the latest of its FF and FS successors' bounds and its FF predecessors'
>   finishes and (since v2.10.23) SF predecessors' starts; **late finish** the same on
>   the late dates (an FS successor under way read at its actual start), with none the
>   latest late finish of the network;
> - **late start**: the earliest late bound its predecessors give (an SS predecessor's
>   late start, an FS one's late finish, lag walked on) and (since v2.10.23) its SS
>   successors' late starts and SF successors' late finishes, lag walked back, never
>   after its late finish; with none, its late finish. A completed predecessor lends the late date P6 gives
>   completed work: the earliest late bound of its successors less the lag remaining at
>   the data date (on an FS from completed work, its actual finish, unless it is a start
>   milestone). Under progress override completed work lends nothing (P6 leaves its late
>   dates blank), and a predecessor under way lends no SS bound to a level of effort
>   under way;
> - **another level of effort** (since v2.10.23): a link between two is followed in the
>   order P6 dates them, the one before first: it lends its early dates to the start and
>   finish of the one after (FS, SS, FF and SF as above), and the one after lends its
>   late dates to the late finish and late start of the one before; the one before lends
>   nothing to the late start of the one after. Row order does not matter;
> - **total float** by the float type: finish float under FT_FF and FT_Start, start float
>   under FT_SS, the smaller under FT_Min (finish float for one under way under progress
>   override); critical at or below zero.
>
> `result.level_of_effort` is `{applied, activities, float_type}`, `activities` keyed by
> code: `{code, clndr_id, actual_start, actual_finish, actual_from ('links' | 'no successor' |
> 'as handed'),
> handed_actual_start, handed_actual_finish, status ('not_started' | 'started' |
> 'complete'), early_start_dt, early_finish_dt, late_start_dt, late_finish_dt,
> remaining_hours, tf_hours, tf_working_days, critical, links_not_followed}`;
> `actual_start`, `actual_finish` and `status` are the ones P6 sets (since v2.10.22), the handed
> dates beside them. A link it
> does not follow is named in `links_not_followed` with the reason (the other end is a WBS
> summary, a level of effort that is not dated, outside the network or not handed in; the
> levels of effort it joins are linked in a loop; it finished at the data date before a
> start link from another level of effort was read; a type no measured P6 rule dates;
> the other end carries no date). The rules were measured on 44 synthetic P6 probe
> projects (rounds 5 and 6, 28 and 29-Nov-2026), and the engine matches P6 on every
> activity of them; not measured: those links to or from work already started or another
> level of effort under way, a level of effort with no successor dated only by another,
> and a data date at midnight. A level of effort whose code
> another activity also carries is not dated and raises a `loe-code-not-unique` WARN.
> `{applied: false, reason}` when there is none or the hours pass did not run.
> From an XER, `parseXER` and `getTasks()` still leave a level of effort out
> (`dropped_activities`); since v2.10.23 `getLevelOfEffort()` hands back its rows and links
> to add to `computeCPM`'s input (`tests/p6-heldout-loe.test.js` shows how).

**opts:**

- `dataDate` — `'YYYY-MM-DD'`. The "as-of" date for the run. ES of unstarted activities cannot be earlier than this.
- `calMap` — object keyed by `clndr_id`: `{ MF: { work_days: [1,2,3,4,5], holidays: [...] } }`.
- `projectCalendar` — string. Default calendar id when an activity has no `clndr_id`.
- `projectFinish` (aliases `project_finish`, `mustFinishBy`) — the project's Must Finish By, P6's `PROJECT.plan_end_date` (`'YYYY-MM-DD'` or `'YYYY-MM-DD HH:MM'`). When set, every late date is seeded from it on each activity's own calendar, as P6 does: a time at or after the close of that day's shift counts the day, a date on a day the activity does not work falls back to the close of its last working day before it. Float is then measured against it and runs negative when the early finish is later. The result's `projectFinish` stays the EARLY finish, and an activity with no successor keeps its free float to the early finish, as P6 reports both. Pass it whenever `PROJECT.plan_end_date` is set, whatever SCHEDOPTIONS `sched_use_project_end_date_for_float` says (`parseXER` pre-extracts `project_finish` on that rule since v2.9.50). P6 Professional 23.12.1 seeded from it under `Y` (P6's default) and, with one project open, under `N` ("opened projects") as well (measured 3-Oct-2026, `validation/p6-comparison` cases 19-21); `N` with several projects open is not measured. `useProjectEndDateForFloat: false` (alias `use_project_end_date_for_float`), the engine's form of `N`, computes exactly as `true` and raises one `use-project-end-date-for-float-off-not-implemented` WARN that says so. An applied value raises `project-deadline-applied` (ALERT when it is earlier than the early finish, WARN otherwise); an unparseable one raises `project-deadline-invalid` (WARN) and is ignored. Earlier releases seeded every activity from the bare date and reported the deadline itself as the result's `projectFinish`.
- `useExternalDates` (alias `use_external_dates`, since v2.9.57) — default on: each activity's `external_early_start` and `external_late_finish` apply. `false`, or the raw token `'SD_None'`, is P6's "Ignore relationships to and from other projects" (SCHEDOPTIONS `sched_outer_depend_type`) and ignores both; `parseXER` hands it on as `use_external_dates`. Whatever the setting, an activity with no successor keeps its free float to the project's early finish, whatever caps its late finish (a Start or Finish On or Before, a Start or Finish On, an external late finish), and has none under a Mandatory Start, a Mandatory Finish or an applied expected finish, as P6 reports it (measured 11-Oct-2026).

**Returns:**

```js
{
    nodes: {
        A: {
            es, ef, ls, lf,                      // Day offsets from epoch.
            es_date, ef_date, ls_date, lf_date,  // 'YYYY-MM-DD' strings. ef_date / lf_date are the exclusive
                                                 //   boundaries; es_date / ls_date print the start as P6 does
                                                 //   (since v2.9.58 a milestone at a close prints that day).
            tf, ff,                              // Total / free float (calendar days).
            tf_working_days,                     // TF in working days on activity's own calendar.
            ff_working_days,                     // FF in working days.
            ef_last_worked_date,                 // The last day worked, as P6 prints a finish:
            lf_last_worked_date,                 //   ef / lf retreated one working day, except
                                                 //   on a completed activity whose actual finish
                                                 //   carries its closing time, which prints that
                                                 //   date itself (see the actual_finish note).
                                                 //   Since v2.9.58 a milestone (any zero-duration
                                                 //   activity) prints the date of the instant it
                                                 //   sits at, a day's opening or its close, for its
                                                 //   start, finish, late start and late finish, as
                                                 //   P6 does (see the milestone note below).
            driving_predecessor,                 // Object describing what drove ES, or null.
                                                 //   {code, type, lag_days}  — real predecessor; `type` ∈ {'FS','SS','FF','SF'}.
                                                 //   {type:'CONSTRAINT', constraint_type, date}  — v2.9.15: an ES-side
                                                 //     constraint (SNET / MS_Start / SO / primary OR secondary) clamped ES
                                                 //     past whatever any predecessor would have produced. Since v2.9.57 an
                                                 //     external early start that holds ES reads constraint_type 'EXTERNAL_EARLY_START'.
                                                 //   {type:'DATA_DATE', date}  — v2.9.15: data_date floored ES past all
                                                 //     predecessor drives (activity has preds but they finished earlier
                                                 //     than data_date, so the schedule update date is the actual driver).
                                                 //   null  — true source activity (no preds, no constraint, no data-date floor).
                                                 //   Work under way (since v2.10.14): what holds its REMAINING work, the restart,
                                                 //     not what would have driven its actual start: the predecessor whose
                                                 //     restart drive lands on the restart (retained logic: every link;
                                                 //     progress override: FF / SF only; ties FS+0 first, then the lower code);
                                                 //     {type:'CONSTRAINT', constraint_type:'EXTERNAL_EARLY_START' | 'RESUME_DATE', date}
                                                 //     when a later external early start or resume date holds it;
                                                 //     {type:'DATA_DATE', date} when the data date holds it and it has
                                                 //     predecessors; null when only its own actual start holds it.
                                                 //   {type:'WITHHELD', reason:'part-day work', whole_day, minutes_binding}
                                                 //     (since v2.10.16): where the hours pass ran, the whole-day choice above
                                                 //     is withheld when it is not among the predecessors whose links set the
                                                 //     latest start in the hours pass. `whole_day` keeps the whole-day choice;
                                                 //     `minutes_binding` is the set the check used: each code once, the data
                                                 //     date, constraints and external dates left out, not a reported driver;
                                                 //     empty when no predecessor's link sets the start. One ALERT
                                                 //     'driver-withheld-part-day' names the activities;
                                                 //     result.hours.driver_withheld lists them. Not checked: a whole-day
                                                 //     driver that is the data date, a constraint or an external date;
                                                 //     resource dependent work with driving assignments (TT_Rsrc) and work
                                                 //     under an expected finish, when a finish link is among its drives.
            is_complete, actual_start, actual_finish,
            clndr_id, duration_days,
        },
        // ...
    },
    projectFinishNum,                            // Day offset.
    projectFinish,                               // 'YYYY-MM-DD'.
    criticalCodes,                               // Set<string>. tf<=0 codes.
    criticalCodesArray,                          // string[]. JSON-safe parallel field.
    topoOrder, topo_order,                       // Topological order (camelCase + snake_case).
    alerts,                                      // Array of { severity, context, message }.
                                                 //   severity: 'INFO' | 'WARN' | 'ALERT'.
                                                 //   context:  'constraint-applied' (WARN), 'constraint-violated' (ALERT),
                                                 //             'hammock-cycle' (ALERT), 'hammock-negative-span' (ALERT),
                                                 //             'hammock-unsupported-rel' (legacy v2.9.8, now 0/empty),
                                                 //             'out-of-sequence' (ALERT), 'driving-predecessor-anomaly', ...
                                                 //   message:  human-readable description with activity codes.
    dropped_activities,                          // Array of { task_code, task_type, reason } surfaced from parseXER.
                                                 //   reason ∈ {'level-of-effort','wbs-summary','completed'}; a task
                                                 //   with no remaining work is kept (see parseXER below).
    level_of_effort,                             // Since v2.10.21: {applied, activities, float_type}, the dates of
                                                 //   each TT_LOE activity handed in (see the level of effort note).
    hammocks_resolved,                           // Count of hammock activities whose ES/LF were derived from preds/succs.
    hammocks_unresolved,                         // Count of hammocks that could not be resolved (no anchors / cycle).
    hammock_non_fs_alerts,                       // Back-compat: v2.9.8-era list of non-FS hammock rels. v2.9.9+ always [].
    hammock_unsupported_rel_count,               // Back-compat: same. v2.9.9+ always 0.
    manifest: {
        engine_version,                          // E.ENGINE_VERSION.
        method_id: 'computeCPM',
        activity_count, relationship_count,
        data_date, calendar_count,
        computed_at,                             // ISO-8601 UTC.
    },
}
```

**Throws** on: cycles (`err.code === 'CYCLE'`, `err.cycles` array), invalid relationship type, duplicate activity codes.

### `E.computeCPMSalvaging(activities, relationships, opts)`

Same as `computeCPM` but logs degraded-input issues to `result.salvage_log` instead of throwing. Returns the same shape plus `salvage_log: [{ severity, category, message, details }, ...]`.

### `E.computeCPMWithStrategies(activities, relationships, opts)`

Multi-strategy critical-path identification. Runs LPM (Longest Path Method), TFM (Total Float Method), and MFP (Most Float Path / P6-native) and reports divergence.

```js
const r = E.computeCPMWithStrategies(acts, rels, {
    strategies: ['LPM', 'TFM', 'MFP'],
    tfThreshold: 0,
    mfpField: 'crt_path_num',
    salvage: false,
});
// r.strategy_summary, r.divergence (compared, only_LPM, only_TFM, only_MFP, all_agree)
```

Where the hours pass ran (since v2.10.16): TFM reads `tf_working_days`, the float the hours pass prints; the critical codes read `tf_hours`, the same float in hours, so at the default threshold of 0 the two sets are the same. LPM is withheld, `{critical_count: null, codes: [], withheld: true, reason}` with an ALERT `lpm-withheld-part-day`, when another unfinished activity finishes working time later (on either activity's calendar) than the terminal the whole-day pass chose, or the walk reaches a withheld driver. A withheld strategy takes no part in `divergence`; `divergence.compared` lists the strategies that did, and with one left, `all_agree` and its `only_` list are its own set. MFP is computed on the whole-day float and is not checked.

---

## Time Impact Analysis

### `E.computeTIA(activities, relationships, fragnets, opts)`

Insert one or more delay fragnets into the network and report impact. Implements AACE 29R-03 MIP 3.6 (Modeled / Additive / Single Base — Prospective Single-Base TIA, `mode='isolated'`) and AACE 29R-03 MIP 3.7 (Modeled / Additive / Multiple Base, `mode='cumulative-additive'`). The umbrella RP for prospective TIA is AACE 52R-06.

```js
const r = E.computeTIA(activities, relationships, fragnets, {
    dataDate, calMap, projectCalendar,
    mode: 'isolated',         // or 'cumulative-additive'
    salvage: false,
});
// r.baseline (full CPM result)
// r.per_fragnet[i] = { fragnet_id, name, liability, status, impact_days, impact_working_days, post_cpm }
//   (since v2.10.16) where the hours pass ran, an impact the whole-day count cannot measure is withheld:
//   { status: 'error', withheld: true, error, completion_before_dt, completion_after_dt, post_cpm } and an
//   ALERT 'tia-impact-withheld-part-day'; a reader splitting rows on status splits error rows on withheld.
//   A kept impact is the count of working days between the two finish dates the hours pass prints, on the
//   project calendar (part-day remainders are not counted); the whole-day count is kept only when it
//   equals that count. A withheld fragnet's liability has by_liability null. In isolated mode
//   cumulative_days and cumulative_working_days are null while any fragnet is withheld; in cumulative mode
//   the withheld fragnets stay in the network, and a failed check on the cumulative finish sets both to
//   null, with a second ALERT.
// r.cumulative_days (total days extension)
// r.by_liability = { Owner: 6, Contractor: 4 }
// r.manifest.methodology = 'AACE 29R-03 MIP 3.6 (Modeled / Additive / Single Base — Prospective Single-Base TIA)'
```

**Fragnets array:**

```js
[
    {
        fragnet_id: 'DE01',
        name: 'Owner Review',
        liability: 'Owner',
        activities: [{ code: 'DE01-1', duration_days: 4 }],
        ties: [
            { from_code: 'A', to_code: 'DE01-1', type: 'FS', lag_days: 0 },
            { from_code: 'DE01-1', to_code: 'B', type: 'FS', lag_days: 0 },
        ],
    },
    // ...
]
```

**Throws:** `DUPLICATE_CODE` (fragnet code collides with baseline), `DANGLING_FRAGNET_TIE` (tie references unknown activity).

---

## v15.md Monte-Carlo engine

For the per-iteration hot loop in Monte Carlo schedule risk analysis.

### `E.parseXER(xerString)`

Parse a P6 XER export. Returns `{ taskCount, relCount, dropped_activities }` plus the SCHEDOPTIONS settings it read and, since v2.9.49, `plan_end_date` (the project's Must Finish By as P6 wrote it) and `project_finish` (the value to pass as `computeCPM`'s `opts.projectFinish`: the same date whenever one is set, whatever SCHEDOPTIONS `sched_use_project_end_date_for_float` says, `''` when none is set; v2.9.49 returned `''` under `N`, a setting P6 was not then measured under). Since v2.9.56 the two scheduling options it pre-extracts are the values P6 schedules with, so a caller can pass them straight on: `use_expected_finish` (for `opts.useExpectedFinish`) is `true` unless the file says `N`, because P6 Professional 23.12.1 applied "Use Expected Finish Dates" with no SCHEDOPTIONS table and with the flag blank (measured 11-Oct-2026); and `sched_calendar_on_relationship_lag` (for `opts.relationshipLagCalendar`) is `rcal_Predecessor` with no table (P6's project default), `rcal_Successor` with the field blank (where P6 laid the lag), the file's own token otherwise, a bare `Successor` read as `rcal_Successor`. Until v2.9.55 both read as off and empty. `use_expected_finish_source` and `relationship_lag_calendar_source` say which rule decided each; `sched_options` keeps the row verbatim and `sched_use_expect_end_flag` the flag as written. The `getTasks()` records carry `actual_start` / `actual_finish` as P6 wrote them, time included (they were cut to `YYYY-MM-DD` through v2.9.48), and each task's `suspend_date` and `resume_date`. Since v2.9.57 each task also carries `external_early_start` and `external_late_finish` (P6's `external_early_start_date` and `external_late_end_date`, time included), and the result carries `use_external_dates` (for `opts.useExternalDates`: `false` only under SCHEDOPTIONS `sched_outer_depend_type` `SD_None`; `SD_Both`, a blank field or a missing table is P6's default, on) with `use_external_dates_source`.

- A blank or missing `lag_hr_cnt` (an empty or whitespace-only field, a blank last field, or a TASKPRED table without the column) is a zero lag (since v2.10.15), with one `lag-blank-as-zero` INFO per file giving the number of TASKPRED rows read that way and the first of them by its P6 `task_id` values. A P6 6.0 export reported in issue #17 leaves zero lags blank. A value that `parseFloat` does not read as a finite number (`NotANumber`, `Infinity`, text with no leading number) is still dropped with a `lag-non-finite` ALERT; a value with a leading number and trailing text (`2abc`) is read as that number without an alert. From v2.9.12 through v2.10.14 a blank lag was dropped with that ALERT; through v2.9.11 it read as zero.
- `level_of_effort_count` and `project_calendar` (since v2.10.23): the number of `TT_LOE` rows `parseXER` kept for `getLevelOfEffort()`, and the first PROJECT row's `clndr_id`, to pass as `computeCPM`'s `opts.projectCalendar` (`''` when the file has no PROJECT table).
- `dropped_activities: Array<{ task_code, task_type, reason }>` — activities dropped during parse (e.g. `TT_LOE` level-of-effort, `TT_WBS` summary). Since v2.9.59 a task with no remaining work and no actual finish is kept as a zero-length activity, links and all, as P6 schedules it; until then it was dropped as `zero-remaining`, which broke the chains through it. Each row's remaining duration is the length P6 schedules, zero included; a blank remaining falls back to the original duration. Since v2.9.51 a completed activity is kept, with its actual dates and no remaining duration (`is_complete: true`), as P6 keeps it; until then it was dropped with its relationships. Caller can surface for transparency; no silent corruption.

### `E.runCPM(opts)`

Run CPM on the parsed XER (Section D — Monte-Carlo-ready engine).

`opts: { logOutput?: boolean, projectStart?: string ('YYYY-MM-DD'), salvage?: boolean }`

- `projectStart` enables constraint enforcement (`cstr_type`, `cstr_type2`, ALAP). Omit for relative-time analysis.
- `salvage` (legacy single-arg form `runCPM(true)` accepted for back-compat) runs `computeCPMSalvaging` semantics under the hood.

Returns `{ projectFinish, criticalCount, alerts, dropped_activities, hammocks_resolved, hammocks_unresolved, salvage_log? }`.

### `E.getTasks()` / `E.getRelationships()` / `E.getHammocks()`

Get the parsed task / relationship / hammock dictionaries from the most recent `parseXER` call. `getHammocks()` returns the hammock metadata array used by the two-pass hammock walker (v2.9.7+).

### `E.getLevelOfEffort()`

Since v2.10.23. The level of effort the most recent `parseXER` left out of the network, in `computeCPM`'s input shape, to add to what a caller builds from `getTasks()` and `getRelationships()`:

```js
const p = E.parseXER(xer);
const lf = E.getLevelOfEffort();
const res = E.computeCPM(acts.concat(lf.activities), rels.concat(lf.relationships),
    Object.assign(opts, { projectCalendar: p.project_calendar }));
// res.level_of_effort: the dates P6 gives each one (see the level of effort note above)
```

Returns `{ activities, relationships, codes_not_unique }`, fresh objects on every call:
- `activities`: one per `TT_LOE` row, in TASK row order: `{ code, name, task_type: 'TT_LOE', clndr_id, duration_days: 0 }`, with `actual_start`, and `actual_finish` and `is_complete: true`, where the file hands them in (as P6 writes them, time included). A blank `clndr_id` stays blank, as on `getTasks()`: `computeCPM` reads it as `opts.projectCalendar`.
- `relationships`: every TASKPRED row with a level of effort at either end whose other end is a TASK row of the file (a WBS summary or another level of effort included: `computeCPM` names such a link in `links_not_followed`), as `{ from_code, to_code, type, lag_days, lag_hours }`: the lag in hours as the file gives it, in days as `parseXER` converts every lag. A row `parseXER` drops (a non-finite lag) is not among them.
- `codes_not_unique`: the codes of any level of effort left out because another TASK row of the file carries the same code (a file of several projects). `computeCPM` joins on codes, so its links would bind to the other activity.

Handed in, they move no other activity when `successors_left_out` is handed on with the rest (as `tests/p6-heldout-loe.test.js` hands it). Without it, the links themselves tell `computeCPM` that the work they leave is not open-ended (OC), which can move that work's late dates and float. Each level of effort handed in raises the `task-dropped` ALERT and each of its links `dangling-rel`, as since v2.9.42. Since v2.10.24, once the level of effort pass has run, a level of effort it gave both early dates carries the INFO notice `loe-separate` in its place, and so does a link of one whose ends both resolve and that the pass did not name in `links_not_followed`. A level of effort it could not date, a WBS summary, and a link with an end that does not resolve keep the ALERT, which forensic strict mode treats as fatal unless overridden.

### `E.resetMC()`

Reset the Monte-Carlo state.

> **Important.** Section C (`computeCPM`) uses **epoch-offset day numbers**. Section D (`runCPM`) uses **raw day ordinals from 0**. Do not mix outputs from the two engines — they live in different number spaces.

---

## Forensic features

### `E.computeTopologyHash(activities, relationships)`

SHA-256 fingerprint over canonical `(code, duration, sorted-predecessors, lag, type)`. Excludes P6 UIDs / timestamps / names / resources / calendars.

```js
const h = E.computeTopologyHash(activities, relationships);
// h.topology_hash      = 64-char hex
// h.canonical_form     = the canonical form used (debug)
// h.activity_count, h.relationship_count
```

### `E.computeKinematicDelay(slipSeries, opts)`

First-, second-, and third-order numerical derivatives of a per-window slip series. Identifies inflection points in delay accumulation. **Industry first** — no other commercial CPM tool publishes velocity / acceleration / jerk for CPM.

```js
const k = E.computeKinematicDelay(
    [{ window: 'W1', slip_days: 5 },
     { window: 'W2', slip_days: 12 },
     { window: 'W3', slip_days: 22 },
     { window: 'W4', slip_days: 35 }],
    { thresholdDays: 30, windowSpacingDays: 30 }
);
// k.velocity_series, k.acceleration_series, k.jerk_series
// k.predicted_threshold_breach = { breached, windows_to_breach, method }
```

### `E.computeBayesianUpdate(priorActivities, actualsByCode, opts)`

Hierarchical Bayesian update of activity-duration priors using observed actuals. Suitable for updating slip-rate estimates across windows.

### `E.computeFloatBurndown(snapshots, opts)`

Per-activity TF erosion across snapshots. Optional inline SVG rendering (no external deps).

```js
const fb = E.computeFloatBurndown(snapshots, { renderHTML: true });
// fb.series[code] = [{ window, tf, was_critical }, ...]
// fb.first_zero_crossing[code] = window where TF crossed <= 0
// fb.recovery_events[code] = where TF went back up
// fb.html = inline SVG chart string
```

### `E.computeScheduleHealth(result, opts)`

DCMA-14 / SmartPM-comparable A-F auto-grade.

```js
const h = E.computeScheduleHealth(cpmResult);
// h.score (0..100), h.letter ('A'..'F'),
// h.checks = [{ id, name, value, penalty, threshold, passed }, ...]
```

---

## Daubert disclosure

### `E.buildDaubertDisclosure(result, opts)`

Build a structured Daubert / FRE 702 disclosure package.

```js
const d = E.buildDaubertDisclosure(cpmResult, {
    activities, relationships,    // For topology hash
    test_count: 1306,
    validator_independence: '...',
    method_caveat: '...',
});
// d.prong_1_tested, d.prong_2_peer_review, d.prong_3_error_rate, d.prong_4_general_acceptance
// d.provenance.input_topology_hash, d.engine_version
```

### `E.renderDaubertHTML(disclosure, opts)`

Render disclosure as a self-contained HTML document (CPP brand colors, no external deps, system-font stack).

### `E.renderDaubertMarkdown(disclosure, opts)`

Render disclosure as markdown for blog / DOCX pipelines.

---

## Multi-jurisdiction calendars

### `E.getHolidays(jurisdiction, fromYear, toYear)`

Returns sorted, deduplicated `'YYYY-MM-DD'` strings for the named jurisdiction.

```js
E.getHolidays('CA-ON', 2026, 2030);
// ['2026-01-01', '2026-02-16', '2026-04-03', ...]
```

**Coverage:** 66 jurisdictions

- **CA-FED** + 13 provinces / territories: ON, QC, BC, AB, MB, SK, NS, NB, NL, PE, YT, NT, NU.
- **US-FED** + 50 states + DC.

Throws `INVALID_YEAR` on non-integer / NaN / null inputs.

### `E.getJurisdictionCalendar(jurisdiction, opts)`

Returns a drop-in `calMap` entry.

```js
const ON = E.getJurisdictionCalendar('CA-ON', { from_year: 2026, to_year: 2030 });
// { work_days: [1,2,3,4,5], holidays: [...], jurisdiction: 'CA-ON', year_range: [2026, 2030] }

const result = E.computeCPM(acts, rels, {
    dataDate: '2026-01-05',
    calMap: { '1': ON },
});
```
