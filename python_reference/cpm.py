#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Critical Path Partners
#
# Frozen Python reference implementation of compute_cpm — used only by the
# cross-validation harness in cpm-engine.crossval.js. The production engine
# is the JavaScript module cpm-engine.js at the repo root; this Python file
# exists so external auditors (and CI) can reproduce the bit-identical
# headline reported in DAUBERT.md §2 (Methodology Tested).
# Read the denominator narrowly: the harness prints an EXECUTED count, not the
# size of the comparison surface, because the field guards in
# cpm-engine.crossval.js skip rather than fail when either side omits a field.
# v2.9.42 CLOSED the substantive half of that gap: this file now assigns
# ff_signed_working_days on the has-successors path of the free-float pass,
# where it previously emitted nothing while the JS engine emitted a real
# number. That turned 58 silently-uncompared comparisons into executed ones,
# taking the harness from 931 of 995 to 989 of 995; the F50 special-workdays
# fixture then grew the surface again, to 1009 of 1015 across 46 fixtures as
# measured 2026-08-27, and the fixtures added since took it to 5133 of 5233
# across 127 as measured 2026-10-12 (validation/crossval-summary.json carries
# the figures of the latest run). The 100 that remain are
# null-vs-undefined artifacts on completed activities that NEITHER engine
# populates (50 ff_signed, 50 ff_signed_working_days).
# Why that mattered: the free-float working-day conversion carried a wrong
# anchor in BOTH ports, and ff_signed_working_days — the field that would have
# shown it — was one of the fields the harness was skipping.
#
# Source provenance: derived from the CPP suite's canonical Python CPM
# engine (_cpp_common/scripts/cpm.py @ ENGINE_VERSION 2.8.0). Two changes
# applied for OSS distribution:
#   1. The xer_parser dependency for calendar arithmetic has been inlined
#      (add_work_days / subtract_work_days / _is_work_day are local). The
#      bundled implementations are byte-equivalent to the upstream helpers.
#   2. Surfaces not used by the crossval harness (compute_cpm_salvaging,
#      compute_lpm, compute_cpm_with_strategies, compute_float_burndown,
#      _tarjan_scc, SVG render) have been stripped. The remaining surface
#      matches what cpm-engine.crossval.js imports — compute_cpm +
#      date_to_num — plus, as of v2.9.43, the D7 clndr_data decoder
#      (decode_clndr_data / decode_calendar_record), the Python parity twin
#      of the JS parseXER-side calendar decode and its
#      calendar-corrupt-p6-fallback forensic ALERT.
#   3. v2.9.44 (cross-calendar finish instants) is applied to this reference
#      exactly as to the canonical engine: successors are driven from the
#      predecessor's finish INSTANT and snapped onto their own calendar,
#      lags are working time on the lag calendar from that instant, and the
#      backward pass mirrors it. See CHANGELOG.md v2.9.44.
#   4. v2.9.45 (finish-constraint instants) is applied here by the same
#      patch as the canonical engine: a finish-side constraint resolves onto
#      the activity's own exclusive boundary, advanced one working day when
#      the constraint's time of day falls at or after the close of that
#      day's shift, read hour-accurately out of CALENDAR.clndr_data. Both
#      walks resolve through the one helper, so they stay inverses. See
#      CHANGELOG.md v2.9.45.
#
# This file is pinned by SHA-256 — see python_reference/README.md and the
# hash printed by cpm-engine.crossval.js at startup. Any drift between this
# file and the JS engine is a defect to be filed at
# https://github.com/danafitkowski/cpp-cpm-engine/issues.
"""CPM Forward/Backward Pass Engine — frozen reference for cross-validation.

Public surface (consumed by cpm-engine.crossval.js):
    compute_cpm(activities, relationships, data_date='', cal_map=None)
    date_to_num(d)

The math mirrors cpm-engine.js's computeCPM byte-for-byte on the comparisons
the harness executes across the 127 fixtures in cpm-engine.crossval.js. As
measured 2026-10-12 that is 5133 of a 5233-comparison surface; the 100 that are
skipped rather than compared are comparisons where NEITHER engine emits the
field (50 ff_signed, 50 ff_signed_working_days on completed activities).
validation/crossval-summary.json carries the figures of the latest run. See
DAUBERT.md §3 for verification methodology.
"""
import json
import math
import re
from collections import defaultdict, deque
from datetime import date, datetime, timedelta

# Day numbers count from 1-Jan-1900 (EP, v2.10.7). The whole-day pass reads a
# day number of 0 or less as no date, and with the epoch at 1-Jan-2020 every
# earlier date counted at or below zero: a schedule dated before 2020 lost its
# data date and every date in the whole-day pass. Day numbers are relative, so
# no date or float moves for a schedule dated 2020 or later. JS paired site:
# EPOCH_YEAR in cpm-engine.js.
EPOCH_YEAR = 1900
EPOCH_MONTH = 1
EPOCH_DAY = 1
_VALID_REL_TYPES = ('FS', 'SS', 'FF', 'SF')
# v2.10.11 — the JS engine's _strictParseFloat: a number as it is; a string only
# when the whole of it is a number ('5abc' is not); anything else NaN.
_STRICT_FLOAT_RE = re.compile(r'^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$')


def _strict_parse_float(x):
    if x is None or x == '' or isinstance(x, bool):
        return float('nan')
    if isinstance(x, (int, float)):
        return float(x)
    if not isinstance(x, str):
        return float('nan')
    t = x.strip()
    if not t or not _STRICT_FLOAT_RE.match(t):
        return float('nan')
    return float(t)


# v2.9.14 F3 — Banker's-rounding parity helpers. Python's built-in `round()` is
# banker's (half-to-even): `int(round(0.5)) == 0`, `int(round(1.5)) == 2`. JS
# `Math.round(0.5) === 1` is half-toward-+Infinity. With real-world P6 lags of
# 4 / 12 / 20 hours producing 0.5 / 1.5 / 2.5-day fractions, this divergence
# silently breaks JS↔Python parity. The two helpers below harmonize on HALF-UP
# convention (`floor(x + 0.5)`) in BOTH runtimes — the JS module exposes the
# matching `_roundHalfUp` / `_roundHalfUpTo` so math-path callsites are
# bit-equivalent. Display-only callers (formatting only) keep `round()`.
def _round_half_up(x):
    """Return floor(x + 0.5) as int. Mirrors JS _roundHalfUp."""
    if x is None:
        return 0
    try:
        return int(math.floor(float(x) + 0.5))
    except (TypeError, ValueError):
        return 0


def _round_half_up_to(x, decimals=0):
    """Round x to `decimals` decimal places using half-up. Mirrors JS _roundHalfUpTo."""
    if x is None:
        return 0.0
    try:
        m = 10 ** decimals
        return math.floor(float(x) * m + 0.5) / m
    except (TypeError, ValueError):
        return 0.0

# Synchronized with cpm-engine.js ENGINE_VERSION. v2.9.12 (Round 9 engine
# math fix wave) backports several JS-only fixes from the audit memo:
#   T1.1 — MS_Start hard-pin on backward LF clamp (mirrors JS).
#   T1.2 — constraint-noop WARN emitted when ES-side constraints are
#          suppressed by an actual_start (P6 forward-pass semantics: a
#          recorded actual start governs ES).
#   T1.6 — _normalize_constraint emits constraint-unrecognized /
#          constraint-incomplete WARN with optional alerts parameter.
#   T1.7 — CS_MANSTART / CS_MANFINISH alias tokens recognized.
#   T2.16 — invalid/empty work_days emits invalid-calendar-falling-back WARN.
#   T3.19 — backward pass pins LS = ES when actual_start is present.
#   T4.25 — derive ES via subtract_work_days(EF, duration) when actual_finish
#          is set but actual_start is missing; emit MISSING_ACTUAL_START WARN.
#   T4.26 — ALAP honored on EITHER primary or secondary constraint slot.
# Remaining JS-only paths (Section D Monte Carlo, hammock orphan /
# duration_working_days, dateToNum rollover guard) are not implemented here.
# Surfaces formerly on this list have since been ported and ARE
# cross-validated: free-float math (see the v2.9.27 audit F24 paired fix
# below), out-of-sequence enumeration (the B4 parity port below, surfaced by
# crossval F48; compared at alert_count / alert_severity_counts level), and,
# as of v2.10.1, the SUB_DAY_LAG_ROUNDED and FUTURE_ACTUAL_FINISH alerts, so
# alert parity runs on every fixture that has output. Free float is ported in
# full: since v2.10.1 the completed-activity branch also emits ff_signed and
# ff_signed_working_days (0), as the JS engine does, so the harness skips no
# free-float comparison.
ENGINE_VERSION = '2.10.25'


# =============================================================================
# P6 constraint normalization (mirrors cpm-engine.js CONSTRAINT_TYPE_MAP)
# =============================================================================

CONSTRAINT_TYPE_MAP = {
    # v2.9.42 PAIRED FIX — CS_MSO / CS_MEO are P6's "Start On" / "Finish On",
    # NOT the mandatory pins. Both ports mapped them to MS_Start / MS_Finish —
    # the identical canonical names CS_MANDSTART / CS_MANDFIN take — so neither
    # engine could tell a Start On from a Mandatory Start, and both gave the hard
    # "forced regardless of pred logic" treatment. Measured on the JS port:
    # P (60 d) -FS+0-> X with {CS_MSO, 2026-01-05} returned X.es_date 2026-01-05
    # while P.ef_date was 2026-03-30 — the successor scheduled SIXTY WORKING DAYS
    # BEFORE ITS PREDECESSOR FINISHED. On corpus files P6 actually rescheduled,
    # 5 of 26 CS_MSO activities carry an early_start AFTER the constraint date:
    # P6 lets predecessor logic win on Start On. Start On / Finish On are
    # two-sided SOFT constraints (SNET+SNLT / FNET+FNLT on the same date).
    'CS_MSO':      'SO',
    'CS_MEO':      'FO',
    'CS_MSOA':     'SNET',
    'CS_MSOB':     'SNLT',
    'CS_MEOA':     'FNET',
    'CS_MEOB':     'FNLT',
    'CS_MANDSTART':'MS_Start',
    'CS_MANDFIN':  'MS_Finish',
    # v2.9.12 T1.7 — older P6 R8.x XER variant tokens (CS_MANSTART /
    # CS_MANFINISH without the "D" of "MANDATORY"). Mirror JS engine.
    'CS_MANSTART': 'MS_Start',
    'CS_MANFINISH':'MS_Finish',
    'CS_ALAP':     'ALAP',
    'CS_SO':       'SO',
    'SNET':        'SNET',
    'SNLT':        'SNLT',
    'FNET':        'FNET',
    'FNLT':        'FNLT',
    'MS_Start':    'MS_Start',
    'MS_Finish':   'MS_Finish',
    'ALAP':        'ALAP',
    'MFO':         'MFO',
    'SO':          'SO',
    'FO':          'FO',
    'CS_MSO_S':    'SNET',
    'CS_MSO_F':    'SNLT',
    'CS_MEO_S':    'FNET',
    'CS_MEO_F':    'FNLT',
    # v2.9.42 PAIRED FIX — the GUI labels name Start On / Finish On.
    'StartOn':              'SO',
    'FinishOn':             'FO',
    'StartNoEarlierThan':   'SNET',
    'StartNoLaterThan':     'SNLT',
    'FinishNoEarlierThan':  'FNET',
    'FinishNoLaterThan':    'FNLT',
}

CANONICAL_CONSTRAINT_TYPES = frozenset([
    'SNET', 'SNLT', 'FNET', 'FNLT', 'MS_Start', 'MS_Finish', 'ALAP', 'MFO',
    'SO', 'FO',
])


# v2.9.45 — a P6 constraint date is an INSTANT, and the time of day is
# load-bearing. `[:10]` threw it away and the clamp then compared a bare date
# against `ef` / `lf`, which since v2.9.44 are EXCLUSIVE boundaries: the
# opening of the working day AFTER the last day worked. A finish constraint
# written at the close of Friday therefore bound on Friday's boundary instead
# of Monday's, one working day early. Measured against P6's own stored dates
# over 205 real exports: 113 of 796 rows whose early finish P6 pinned at the
# constraint, and 151 of 254 whose late finish it pinned there, were exactly
# one working day out (P6-CONSTRAINT-INSTANTS-2026-09-21.md, private oracle
# repo). Start constraints were measured over the same population and found
# already correct — `es` / `ls` ARE the start instant — and are untouched.
_TIME_RE = re.compile(r'^\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})')


_DATA_DATE_RE = re.compile(
    r'^(\d{4}-\d{1,2}-\d{1,2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?'
    r'(?:Z|[+-]\d{2}:?\d{2})?)?$')


def _clock_ok(hh, mm):
    """v2.10.18: hours 00-23 with minutes 00-59, or 24:00 (the close of the
    day). JS paired site: _hrClockOk."""
    if hh == 24:
        return mm == 0
    return 0 <= hh <= 23 and 0 <= mm <= 59


def _data_date_problem(value):
    """v2.10.18: why a data date (or Must Finish By) cannot be used, or None
    when it can: the day must exist and the clock time must be one. JS paired
    site: _dataDateProblem."""
    s = str(value).strip()
    m = _DATA_DATE_RE.match(s)
    if not m:
        return 'is not in the form YYYY-MM-DD or YYYY-MM-DD HH:MM'
    if date_to_num(m.group(1)) <= 0:
        return 'names a day that does not exist'
    if m.group(2) is not None:
        hh, mm = int(m.group(2)), int(m.group(3))
        if not _clock_ok(hh, mm):
            return 'carries a clock time that does not exist (%s:%s)' % (m.group(2), m.group(3))
        if m.group(4) is not None and (int(m.group(4)) > 59 or (hh == 24 and int(m.group(4)) != 0)):
            return 'carries seconds that do not exist (%s)' % (m.group(4),)
    return None


def _constraint_time_minutes(raw_date):
    """Minute of day carried by a P6 constraint string, or None when it
    carries no time at all ('2026-01-09', or anything unparseable). None
    means "no instant to resolve" and every clamp then behaves exactly as it
    did before v2.9.45."""
    m = _TIME_RE.match(str(raw_date or '').strip())
    if not m:
        return None
    hh, mm = int(m.group(1)), int(m.group(2))
    if hh > 24 or mm > 59:
        return None
    return hh * 60 + mm


def _actual_minute_key(s):
    """Minute-precision sort key of an actual date: day number * 1440 +
    minute of day (no time counts from the opening of the day); 0 when the
    date does not parse. Used by the FS-overlap disclosure. JS paired site:
    _actualMinuteKey in cpm-engine.js."""
    n = date_to_num(s)
    if n <= 0:
        return 0
    t = _constraint_time_minutes(s)
    return n * 1440 + (0 if t is None else t)


def _with_constraint_instant(cstr, raw_date, kept=None):
    """Attach the constraint's time of day, when it has one. A constraint
    handed back already normalized (the date part in `date`, the time in
    `time_minutes`, as the JS parseXER's getTasks() carries it) keeps its
    time (13-Oct-2026); a date carrying its own time wins."""
    tod = _constraint_time_minutes(raw_date)
    if tod is None and isinstance(kept, (int, float)) and not isinstance(kept, bool)             and math.isfinite(kept) and 0 <= kept <= 1440:
        tod = int(kept)
    if tod is not None:
        cstr['time_minutes'] = tod
    return cstr


def _normalize_constraint(c, alerts=None, ctx=None):
    """Primary constraint normalization (cstr_type + cstr_date).

    v2.9.12 T1.6 — when alerts is provided, emit a WARN for unrecognized
    tokens and incomplete (missing-date) constraints instead of silently
    returning None. Mirrors the JS engine.
    """
    if not c or not isinstance(c, dict):
        return None
    raw_type = c.get('type') or c.get('cstr_type') or ''
    if not raw_type:
        return None
    canonical = CONSTRAINT_TYPE_MAP.get(raw_type) or (
        raw_type if raw_type in CANONICAL_CONSTRAINT_TYPES else None)
    if not canonical:
        if alerts is not None:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-unrecognized',
                'message': (
                    f'Constraint type {raw_type!r} on {ctx or "activity"} is '
                    'not a recognized P6 token; constraint dropped.'
                ),
            })
        return None
    # See cpm-engine.js _normalizeConstraint: these fallbacks carried the
    # transposition parseXER was fixed for, on the public input contract.
    # The crossed column is kept last so an old caller still resolves.
    raw_date = c.get('date') or c.get('cstr_date') or c.get('cstr_date2') or ''
    if canonical == 'ALAP':
        return {'type': 'ALAP', 'date': ''}
    date_str = str(raw_date)[:10]
    if not date_str:
        if alerts is not None:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-incomplete',
                'message': (
                    f'Constraint {canonical} on {ctx or "activity"} has no '
                    'date; constraint dropped.'
                ),
            })
        return None
    if date_to_num(date_str) == 0:
        # v2.10.12 — a constraint date that does not parse is dropped loudly,
        # as the JS engine drops it (constraint-invalid-date), not carried on
        # as the epoch. JS paired site: _normalizeConstraint.
        if alerts is not None:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-invalid-date',
                'message': (
                    f'Constraint {canonical} on {ctx or "activity"} has invalid date '
                    f'{json.dumps(str(raw_date))}; constraint dropped to prevent silent '
                    'epoch-coercion. Provide a YYYY-MM-DD date.'
                ),
            })
        return None
    # v2.9.45 — carry the TIME OF DAY beside the date. `date` is unchanged
    # (every consumer that reads a constraint back still sees the date P6
    # stored); `time_minutes` is what the finish-side clamp resolves the
    # instant with. See _constraint_finish_num.
    return _with_constraint_instant({'type': canonical, 'date': date_str}, raw_date, c.get('time_minutes'))


def _normalize_constraint2(c, alerts=None, ctx=None):
    """Secondary constraint normalization (cstr_type2 + cstr_date2).

    v2.9.12 T1.6 — optional alerts emission, mirroring primary.
    """
    if not c or not isinstance(c, dict):
        return None
    raw_type = c.get('type') or c.get('cstr_type2') or ''
    if not raw_type:
        return None
    canonical = CONSTRAINT_TYPE_MAP.get(raw_type) or (
        raw_type if raw_type in CANONICAL_CONSTRAINT_TYPES else None)
    if not canonical:
        if alerts is not None:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-unrecognized',
                'message': (
                    f'Secondary constraint type {raw_type!r} on '
                    f'{ctx or "activity"} is not a recognized P6 token; '
                    'secondary constraint dropped.'
                ),
            })
        return None
    # Secondary pairs with cstr_date2; this never read it.
    raw_date = c.get('date') or c.get('cstr_date2') or c.get('cstr_date') or ''
    if canonical == 'ALAP':
        return {'type': 'ALAP', 'date': ''}
    date_str = str(raw_date)[:10]
    if not date_str:
        if alerts is not None:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-incomplete',
                'message': (
                    f'Secondary constraint {canonical} on {ctx or "activity"} '
                    'has no date; secondary constraint dropped.'
                ),
            })
        return None
    if date_to_num(date_str) == 0:
        # v2.10.12 — a constraint date that does not parse is dropped loudly,
        # as the JS engine drops it (constraint-invalid-date), not carried on
        # as the epoch. JS paired site: _normalizeConstraint2.
        if alerts is not None:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-invalid-date',
                'message': (
                    f'Constraint {canonical} (secondary) on {ctx or "activity"} has invalid date '
                    f'{json.dumps(str(raw_date))}; constraint dropped to prevent silent '
                    'epoch-coercion. Provide a YYYY-MM-DD date.'
                ),
            })
        return None
    # v2.9.45 — mirrors the primary; see _normalize_constraint.
    return _with_constraint_instant({'type': canonical, 'date': date_str}, raw_date, c.get('time_minutes'))


# =============================================================================
# Date helpers (epoch-offset integer arithmetic)
# =============================================================================

def _epoch_ordinal():
    return date(EPOCH_YEAR, EPOCH_MONTH, EPOCH_DAY).toordinal()


def date_to_num(d):
    """Convert 'YYYY-MM-DD' (or longer) string to integer day offset from epoch.

    Returns 0 for empty/blank input.
    """
    if d is None:
        return 0
    s = str(d).strip()
    if not s:
        return 0
    s = s[:10]
    try:
        y, m, dd = s.split('-')
        return date(int(y), int(m), int(dd)).toordinal() - _epoch_ordinal()
    except (ValueError, TypeError):
        return 0


def num_to_date(n):
    """Convert integer day offset back to 'YYYY-MM-DD' string. 0 -> ''."""
    if n is None or n <= 0:
        return ''
    try:
        return date.fromordinal(_round_half_up(n) + _epoch_ordinal()).isoformat()
    except (ValueError, OverflowError):
        return ''


def _date_from_num(n):
    if n is None or n <= 0:
        return None
    try:
        return date.fromordinal(_round_half_up(n) + _epoch_ordinal())
    except (ValueError, OverflowError):
        return None


def _num_from_date(d):
    if d is None:
        return 0
    if isinstance(d, date):
        return d.toordinal() - _epoch_ordinal()
    return date_to_num(d)


# =============================================================================
# Calendar-aware arithmetic (inlined from xer_parser for OSS distribution)
# =============================================================================
#
# Upstream source: _cpp_common/../xer-parser/scripts/xer_parser.py @ 2.8.0
# Lines 696-827 (add_work_days, subtract_work_days, _is_work_day).
# These helpers began as the upstream implementations, but they are no longer
# behavior-equivalent: later JS-parity fixes changed both the code and, on some
# inputs, the answers. Two differences change results:
#   * v2.9.14 F3 rounds n_workdays half-up (_round_half_up) where upstream uses
#     Python's banker's int(round(...)), so odd-half lags diverge: a 2.5-workday
#     input consumes 3 workdays here and 2 upstream.
#   * v2.9.16 F11 gives n == 0 a snap contract when the anchor falls on a
#     non-workday, forward in add_work_days and backward in subtract_work_days,
#     where upstream returns the anchor unchanged.
# One difference is structural only:
#   * The v2.9.27 R21 MonFri fast path (_is_clean_monfri, _walk_from_mon,
#     _walk_from_first_fw, _BW_MIRROR) has no upstream counterpart, but it is
#     output-identical to the day-by-day walker on clean Mon-Fri calendars.
#
# v2.9.42 removed a third result-changing difference that had previously been
# mis-filed under "structural only": the inlined _is_work_day dropped
# upstream's special_workdays parameter, so forced-ON exception dates (a worked
# Saturday) were treated as non-working here while the upstream parser honoured
# them. That claim of "structural only" was false — dropping the parameter
# changes dates whenever a special workday falls on an otherwise-idle weekday.
# It changed no date on the corpus measured at the time of the fix (see
# _is_work_day below), but the parameter is now carried end to end.

def _is_work_day(dt, work_days, holidays, special_workdays=None):
    """True if dt is a working day on the given calendar.

    work_days: list of P6 weekday indices (0=Sun, 1=Mon, ..., 6=Sat).
    holidays: iterable of 'YYYY-MM-DD' exception date strings (forced OFF —
        non-working even when the weekday is normally worked).
    special_workdays: iterable of 'YYYY-MM-DD' exception date strings (forced
        ON — worked even when the weekday is normally non-working). Optional
        for backward compatibility; default = none.

    Exception precedence, taken verbatim from the canonical XER parser: an
    explicit holiday wins (the day is off), then an explicit special workday
    (the day is on), otherwise the weekly pattern.

    v2.9.42 PAIRED FIX with JS _isWorkDayOffset. Measured impact on the corpus
    at the time of the fix: ZERO. 476 calendars across 157 unique genuine
    exports, 155 of them carrying at least one special workday, and in 0 of the
    476 does a special workday fall on a weekday the weekly pattern does not
    already work. One calendar in that corpus works all seven weekdays and
    carries 276 special workdays, so the exposure on a future file is real even
    though no date on the measured corpus moves.
    """
    date_str = dt.strftime('%Y-%m-%d')
    if date_str in holidays:
        return False
    if special_workdays and date_str in special_workdays:
        return True
    day_of_week = dt.weekday()  # Python: Mon=0..Sun=6
    p6_day = (day_of_week + 1) % 7  # Python Mon=0 -> P6 1 ; Python Sun=6 -> P6 0
    return p6_day in work_days


def _special_workdays_set(calendar_info):
    """Forced-ON exception dates for a calendar_info dict, cached like holidays.

    v2.9.42 PAIRED FIX. Mirrors the JS `specialSet` produced by
    _resolveCalendar / _preResolveCalendars. Returns an empty set when the
    calendar carries none, so the caller's precedence check short-circuits.
    """
    if not calendar_info:
        return set()
    _ss = calendar_info.get('_special_workdays_set_cache')
    if _ss is None:
        _ss = set(calendar_info.get('special_workdays')
                  or calendar_info.get('specialWorkdays') or [])
        try:
            calendar_info['_special_workdays_set_cache'] = _ss
        except TypeError:
            # immutable mapping — fall back without caching
            pass
    return _ss


# v2.9.27 — audit R21 PAIRED FIX. MonFri fast-path helpers ported from
# JS cpm-engine.js:476-502. Allows O(1) modular arithmetic for clean
# Mon-Fri calendars without holidays. The day-by-day walker remains
# for custom workdays / holidays. Verified bit-identical against the
# slow path in JS regression tests; same formula is reproduced here
# so JS↔Python parity is bit-clean.

def _walk_from_mon(n):
    """Calendar days to consume n workdays starting from Mon (inclusive).

    Verified formula: n + 2*floor((n-1)/5) for n>=1.  n=0 -> 0.
    """
    if n <= 0:
        return 0
    if n % 5 == 0:
        return (n // 5 - 1) * 7 + 5  # avoid -1 edge in (n-1)/5
    return (n // 5) * 7 + (n % 5)


def _walk_from_first_fw(fw, n):
    """Calendar days to consume n workdays starting from fw (forward weekday).

    fw is the P6 weekday (0=Sun..6=Sat) of the FIRST calendar day to scan,
    i.e. fw = (start_p6_weekday + 1) % 7. Mirrors JS _walkFromFirstFw at
    cpm-engine.js:484.
    """
    if n <= 0:
        return 0
    if fw == 1:  # Mon
        return _walk_from_mon(n)
    if fw == 6:  # Sat: skip 2 then Mon-based
        return 2 + _walk_from_mon(n)
    if fw == 0:  # Sun: skip 1 then Mon-based
        return 1 + _walk_from_mon(n)
    # Tue(2)..Fri(5): partial week then +2 skip then Mon-based
    partial_wd = 6 - fw
    if n <= partial_wd:
        return n
    return partial_wd + 2 + _walk_from_mon(n - partial_wd)


# backwardMirror: maps end weekday to the equivalent forward-fw for
# subtract_work_days. Verified bit-identical to JS _BW_MIRROR (cpm-engine.js:502).
# [Sun->Sun, Mon->Sat, Tue->Fri, Wed->Thu, Thu->Wed, Fri->Tue, Sat->Mon]
_BW_MIRROR = [0, 6, 5, 4, 3, 2, 1]


def _is_clean_monfri(work_days, holidays, special_workdays=None):
    """True if this calendar is the standard 5-day Mon-Fri with no exceptions.

    Mirrors JS _isCleanMonFri (post-v2.9.23 bitmask version). Returns False if
    any holidays are present, if any forced-ON special workday is present
    (v2.9.42 PAIRED FIX — the O(1) modular walk cannot add the extra worked day
    back in, so it would silently ignore the exception), or if work_days is not
    exactly {Mon, Tue, Wed, Thu, Fri}.

    Cost of the special-workday guard, measured: of 476 calendars across 157
    unique genuine exports, 27 are fast-path eligible (clean Mon-Fri, no
    holidays) and 0 of those 27 carry a special workday, so no calendar on that
    corpus loses the fast path to this guard.
    """
    if holidays:
        return False
    if special_workdays:
        return False
    if not work_days or len(work_days) != 5:
        return False
    m = 0
    for d in work_days:
        if d < 0 or d > 6:
            return False
        m |= (1 << d)
    return m == 62  # 0b00111110 = Mon..Fri bits set


def _count_work_days_between(from_num, to_num, calendar_info=None):
    """Count working days between two date-offsets on the given calendar.

    v2.9.27 — audit R9 LOW PAIRED FIX. Mirrors JS _countWorkDaysBetween
    at cpm-engine.js:814. Returns a signed integer count so callers
    (tf_working_days, ff_working_days) can preserve negative-float
    forensic signal on over-constrained networks.

    from_num / to_num are integer day-offsets from the engine epoch
    (2020-01-01). Without a calendar, returns the calendar-day count
    (signed). With a calendar, walks day-by-day counting only working
    days on that calendar.
    """
    if not isinstance(from_num, int) and not isinstance(from_num, float):
        return 0
    if not isinstance(to_num, int) and not isinstance(to_num, float):
        return 0
    from math import isfinite
    if not isfinite(from_num) or not isfinite(to_num):
        return 0
    if to_num == from_num:
        return 0
    if to_num < from_num:
        return -_count_work_days_between(to_num, from_num, calendar_info)
    if calendar_info is None:
        return _round_half_up(to_num - from_num)
    work_days = calendar_info.get('work_days') or [1, 2, 3, 4, 5]
    # Reuse the cached holiday Set added in v2.9.27.
    _hs = calendar_info.get('_holidays_set_cache')
    if _hs is None:
        _hs = set(calendar_info.get('holidays') or [])
        try:
            calendar_info['_holidays_set_cache'] = _hs
        except TypeError:
            pass
    holidays = _hs
    specials = _special_workdays_set(calendar_info)   # v2.9.42 PAIRED FIX
    if not work_days:
        return 0
    # Walk day-by-day from from_num+1 to to_num inclusive.
    n = 0
    cur = _round_half_up(from_num)
    end = _round_half_up(to_num)
    while cur < end:
        cur += 1
        dt = date.fromordinal(cur + _epoch_ordinal())
        if _is_work_day(dt, work_days, holidays, specials):
            n += 1
    return n


def _count_float_days(from_num, to_num, calendar_info):
    """compute_cpm's float in working days: on the activity's calendar, or, for
    work no calendar reaches, on the 7-day ordinal days it was scheduled on
    (_advance_workdays' disclosed fallback). Counted Monday to Friday on that
    timeline the float was not the slack the work has: the crossval fixture
    F93 printed -5 for a 7-day slip, where the JS engine prints -7 (13-Oct-
    2026). Mirrors JS _countWorkDaysBetween with no calendar."""
    if calendar_info:
        return _count_work_days_between(from_num, to_num, calendar_info)
    if not isinstance(from_num, (int, float)) or not isinstance(to_num, (int, float)):
        return 0
    if not math.isfinite(from_num) or not math.isfinite(to_num) or to_num == from_num:
        return 0
    if to_num < from_num:
        return -_round_half_up(from_num - to_num)
    return _round_half_up(to_num - from_num)


def add_work_days(start_date, n_workdays, calendar_info=None):
    """Advance start_date by n_workdays working days on the given calendar."""
    if n_workdays is None:
        n_workdays = 0
    try:
        n = _round_half_up(float(n_workdays))
    except (TypeError, ValueError):
        n = 0
    if n < 0:
        return subtract_work_days(start_date, -n, calendar_info)

    if isinstance(start_date, str):
        try:
            current = datetime.strptime(start_date[:10], '%Y-%m-%d').date()
        except (ValueError, TypeError) as e:
            raise ValueError(
                f'add_work_days: cannot parse start_date={start_date!r}'
            ) from e
    elif isinstance(start_date, datetime):
        current = start_date.date()
    else:
        current = start_date

    if calendar_info is None:
        work_days = [1, 2, 3, 4, 5]
        holidays = set()
        specials = set()
    else:
        work_days = calendar_info.get('work_days') or [1, 2, 3, 4, 5]
        # v2.9.24 — audit R21. Cache the holiday Set on the calendar_info
        # dict so we don't re-build a 365-entry set per call. On a 50k-
        # activity × 4-edge-call schedule with a 365-day holiday list,
        # this was ~73M list-to-set operations per CPM run.
        _hs = calendar_info.get('_holidays_set_cache')
        if _hs is None:
            _hs = set(calendar_info.get('holidays') or [])
            try:
                calendar_info['_holidays_set_cache'] = _hs
            except TypeError:
                # immutable mapping — fall back without caching
                pass
        holidays = _hs
        specials = _special_workdays_set(calendar_info)   # v2.9.42 PAIRED FIX

    if not work_days:
        return current

    if n == 0:
        # v2.9.16 F11-parity backport — match JS F2.1 zero-snap contract:
        # when n === 0 with a real calendar, a non-workday anchor snaps
        # FORWARD to the next working day. Without this, FS/SS+0 across
        # a non-workday boundary (e.g. predecessor finish on Sat with
        # successor on MonFri) silently produces succ.ES on Sat in Python
        # while JS produces succ.ES on Mon — JS↔Python parity gap exposed
        # by crossval F11.
        while not _is_work_day(current, work_days, holidays, specials):
            current += timedelta(days=1)
        return current

    # v2.9.27 — MonFri fast path (audit R21 PAIRED FIX).
    # Mirrors JS cpm-engine.js:744 _isCleanMonFri path. Bit-identical
    # output to the day-by-day walker on all clean Mon-Fri calendars
    # with no holidays; verified by F47-class fixtures + the JS
    # regression test that compares the two walkers across 30x50 grid.
    if _is_clean_monfri(work_days, holidays, specials):
        # P6 weekday from Python isoweekday: Mon=1..Sun=7 → P6 Mon=1..Sun=0
        start_p6 = current.isoweekday() % 7
        fw = (start_p6 + 1) % 7
        advance = _walk_from_first_fw(fw, n)
        return current + timedelta(days=advance)

    remaining = n
    while remaining > 0:
        current += timedelta(days=1)
        if _is_work_day(current, work_days, holidays, specials):
            remaining -= 1
    return current


def subtract_work_days(end_date, n_workdays, calendar_info=None):
    """Walk backwards N working days from end_date on the given calendar."""
    if n_workdays is None:
        n_workdays = 0
    try:
        n = _round_half_up(float(n_workdays))
    except (TypeError, ValueError):
        n = 0
    if n < 0:
        return add_work_days(end_date, -n, calendar_info)

    if isinstance(end_date, str):
        try:
            current = datetime.strptime(end_date[:10], '%Y-%m-%d').date()
        except (ValueError, TypeError) as e:
            raise ValueError(
                f'subtract_work_days: cannot parse end_date={end_date!r}'
            ) from e
    elif isinstance(end_date, datetime):
        current = end_date.date()
    else:
        current = end_date

    if calendar_info is None:
        work_days = [1, 2, 3, 4, 5]
        holidays = set()
        specials = set()
    else:
        work_days = calendar_info.get('work_days') or [1, 2, 3, 4, 5]
        # v2.9.27 — same holiday-Set cache as add_work_days.
        _hs = calendar_info.get('_holidays_set_cache')
        if _hs is None:
            _hs = set(calendar_info.get('holidays') or [])
            try:
                calendar_info['_holidays_set_cache'] = _hs
            except TypeError:
                pass
        holidays = _hs
        specials = _special_workdays_set(calendar_info)   # v2.9.42 PAIRED FIX

    if not work_days:
        return current

    if n == 0:
        # v2.9.16 F11-parity backport — symmetric to add_work_days. When
        # n === 0 with a real calendar, a non-workday anchor snaps BACKWARD
        # to the prior working day. Matches JS F2.1 contract.
        while not _is_work_day(current, work_days, holidays, specials):
            current -= timedelta(days=1)
        return current

    # v2.9.27 — MonFri fast path (audit R21 PAIRED FIX). Mirrors JS
    # cpm-engine.js:783 (the subtractWorkDays clean-MonFri path that
    # uses backwardMirror to flip end-weekday to forward-fw).
    if _is_clean_monfri(work_days, holidays, specials):
        end_p6 = current.isoweekday() % 7  # 0=Sun..6=Sat
        fw = _BW_MIRROR[end_p6]
        retreat = _walk_from_first_fw(fw, n)
        return current - timedelta(days=retreat)

    remaining = n
    while remaining > 0:
        current -= timedelta(days=1)
        if _is_work_day(current, work_days, holidays, specials):
            remaining -= 1
    return current


# =============================================================================
# Topological sort (Kahn's algorithm)
# =============================================================================

def _topo_sort(node_codes, succ_map, pred_map):
    in_degree = {c: 0 for c in node_codes}
    for succ_code, preds in pred_map.items():
        if succ_code in in_degree:
            in_degree[succ_code] = sum(
                1 for p in preds if p['from_code'] in in_degree
            )
    queue = deque(c for c, d in in_degree.items() if d == 0)
    order = []
    while queue:
        code = queue.popleft()
        order.append(code)
        for s in succ_map.get(code, []):
            sc = s['to_code']
            if sc not in in_degree:
                continue
            in_degree[sc] -= 1
            if in_degree[sc] == 0:
                queue.append(sc)
    return order, len(order) != len(node_codes)


# =============================================================================
# Calendar-aware forward/backward step wrappers (with loud-fallback alerts)
# =============================================================================

class _AlertList(list):
    """compute_cpm's alert list: a list that also remembers which
    SUB_DAY_LAG_ROUNDED (value, call site) pairs it has carried."""


def _emit_fractional_lag_alert(n_days, alerts, ctx):
    """SUB_DAY_LAG_ROUNDED (13-Oct-2026, from JS _emitFractionalLagAlertIfNeeded):
    the day pass rounds a fractional lag or duration to whole days; one ALERT
    per value per call site (compute_cpm turns it into an INFO when the hours
    pass gives the printed dates and float to the minute)."""
    if alerts is None:
        return
    try:
        raw = float(n_days)
    except (TypeError, ValueError):
        return
    if not math.isfinite(raw) or raw.is_integer():
        return
    msg = ('SUB_DAY_LAG_ROUNDED: lag/duration value ' + repr(raw) + ' is fractional; engine rounds to '
           + str(_round_half_up(raw)) + ' day(s). V8 Math.round rounds half toward +Infinity; sub-day '
           'lags inflate, sub-day leads truncate to zero — sub-day precision is forensically unavailable in '
           'this engine. P6 typically stores lags in hours; re-run with full-day lags or accept the '
           'documented drift.')
    key = (repr(raw), str(ctx))
    seen = getattr(alerts, '_sub_day_lag_seen', None)
    if seen is None:
        try:
            seen = alerts._sub_day_lag_seen = set()
        except AttributeError:
            # a plain list (a throwaway one at a display call site)
            if any(a.get('context') == ctx and a.get('message') == msg for a in alerts if isinstance(a, dict)):
                return
            seen = set()
    if key in seen:
        return
    seen.add(key)
    alerts.append({'severity': 'ALERT', 'context': ctx, 'message': msg})


def _advance_workdays(start_num, n_days, calendar_info, *, alerts, ctx):
    _emit_fractional_lag_alert(n_days, alerts, ctx)
    if start_num <= 0:
        return start_num + _round_half_up(n_days)
    if not calendar_info:
        # v2.10.18 PAIRED FIX — `code` is the stable identity (JS strict mode
        # matches it); `context` stays the call-site label.
        alerts.append({
            'severity': 'ALERT',
            'code': 'calendar-fallback-ordinal',
            'context': ctx,
            'message': (
                'Calendar-aware arithmetic unavailable (no cal_map/clndr_id) '
                '- falling back to 7-day ordinal arithmetic.'
            ),
        })
        return start_num + _round_half_up(n_days)
    start_d = _date_from_num(start_num)
    if start_d is None:
        return start_num + _round_half_up(n_days)
    end_d = add_work_days(start_d, n_days, calendar_info)
    return _num_from_date(end_d)


def _retreat_workdays(end_num, n_days, calendar_info, *, alerts, ctx):
    _emit_fractional_lag_alert(n_days, alerts, ctx)
    if end_num <= 0:
        return end_num - _round_half_up(n_days)
    if not calendar_info:
        alerts.append({
            'severity': 'ALERT',
            'code': 'calendar-fallback-ordinal',
            'context': ctx,
            'message': (
                'Calendar-aware backward arithmetic unavailable '
                '(no cal_map/clndr_id) - falling back to 7-day ordinal arithmetic.'
            ),
        })
        return end_num - _round_half_up(n_days)
    end_d = _date_from_num(end_num)
    if end_d is None:
        return end_num - _round_half_up(n_days)
    start_d = subtract_work_days(end_d, n_days, calendar_info)
    return _num_from_date(start_d)


# =============================================================================
# v2.9.44 — finish INSTANTS for cross-calendar logic (mirrors cpm-engine.js)
# =============================================================================
#
# The engine carries an early finish as a BOUNDARY: the opening of the next
# working day on the FINISHING activity's own calendar (Monday for a Friday
# finish on Mon-Fri). P6 carries it as an INSTANT: the close of the last worked
# period (Friday 17:00). The two name the same moment only when the successor
# shares the calendar. A seven-day successor of that Friday finish starts on
# Saturday in P6; a successor whose calendar works the predecessor's holiday
# starts on the holiday; a successor with a blackout starts after the blackout.
# Measured on a 2,898-activity real export with five active calendars, every
# residual root divergence between the engine and P6's stored early dates was
# one of these shapes once the dates the file's own logic cannot produce were
# pinned (see test_cross_calendar_finish_instants_2026_09_15.py).
#
# The day-number representation stays: an instant is the calendar day whose
# opening it is (Friday 17:00 = Saturday's opening = Saturday's day number).
# Nodes carry both: `ef` / `ef_date` remain the boundary on the activity's own
# calendar (what every existing consumer reads), `ef_instant` is what
# successors are driven from.

def _instant_of(dt_str):
    """Day-number instant of a P6 date-time string.

    'YYYY-MM-DD' (or a morning time) is the opening of that day; a time at or
    after 12:00 is the close of that day, i.e. the opening of the next
    calendar day. P6 writes finishes as 'YYYY-MM-DD 17:00' / '16:00' and
    starts as '08:00' / '07:00', so noon separates the two shapes.
    """
    if dt_str is None:
        return 0
    s = str(dt_str).strip()
    n = date_to_num(s)
    if n <= 0:
        return n
    if len(s) >= 13 and s[10] in (' ', 'T') and s[11:13].isdigit():
        if int(s[11:13]) >= 12:
            return n + 1
    return n


def _boundary_to_instant(boundary_num, calendar_info, *, alerts, ctx):
    """Instant (opening of the calendar day after the last worked day) for a
    working-day boundary on `calendar_info`. No calendar: the boundary itself.
    """
    if boundary_num <= 0 or not calendar_info:
        return boundary_num
    last_worked = _retreat_workdays(boundary_num, 1, calendar_info,
                                    alerts=alerts, ctx=ctx)
    return last_worked + 1


def _lag_from_instant(instant, lag, lag_cal, *, alerts, ctx):
    """Consume `lag` working days on `lag_cal` starting at `instant`; returns
    an instant. P6 semantics: a positive lag is working time counted from the
    predecessor's finish instant on the lag calendar (Friday 17:00 + 1 day on
    Mon-Fri is Monday 17:00), a negative lag is working time retreated from
    it (Friday 17:00 - 1 day is Friday 08:00), zero leaves the instant alone.
    Without a calendar the single ordinal-arithmetic call (and its ALERT) is
    the same one the pre-instant walk made.
    """
    if instant <= 0 or not lag_cal:
        # Same single call, same ALERT, as the pre-instant walk made here.
        return _advance_workdays(instant, lag, lag_cal, alerts=alerts, ctx=ctx)
    n = _round_half_up(lag)
    if n == 0:
        return instant
    if n > 0:
        start = _advance_workdays(instant, 0, lag_cal, alerts=alerts, ctx=ctx)
        boundary = _advance_workdays(start, lag, lag_cal, alerts=alerts, ctx=ctx)
        return _boundary_to_instant(boundary, lag_cal, alerts=alerts, ctx=ctx)
    return _advance_workdays(instant, lag, lag_cal, alerts=alerts, ctx=ctx)


def _snap_fwd(num, calendar_info, *, alerts, ctx):
    """First working day of `calendar_info` at or after `num` (no-op without
    a calendar, so the no-calendar path emits no extra ALERT)."""
    if num <= 0 or not calendar_info:
        return num
    return _advance_workdays(num, 0, calendar_info, alerts=alerts, ctx=ctx)


def _snap_bwd(num, calendar_info, *, alerts, ctx):
    """Last working day of `calendar_info` at or before `num` (no-op without
    a calendar)."""
    if num <= 0 or not calendar_info:
        return num
    return _retreat_workdays(num, 0, calendar_info, alerts=alerts, ctx=ctx)


def _lag_back_from_instant(instant, lag, lag_cal, *, alerts, ctx):
    """Backward mirror of _lag_from_instant: the instant `lag` working days of
    `lag_cal` BEFORE `instant` (a positive lag retreats, a negative lag - a
    lead - advances by the forward rule, zero leaves the instant alone).
    Without a calendar the single ordinal-arithmetic call (and its ALERT) is
    the same one the pre-instant walk made.
    """
    if instant <= 0 or not lag_cal:
        return _retreat_workdays(instant, lag, lag_cal, alerts=alerts, ctx=ctx)
    n = _round_half_up(lag)
    if n == 0:
        return instant
    if n > 0:
        return _retreat_workdays(instant, lag, lag_cal, alerts=alerts, ctx=ctx)
    return _lag_from_instant(instant, -lag, lag_cal, alerts=alerts, ctx=ctx)


def _unexpired_lag(actual_instant, lag, lag_cal, dd_num, susp_node=None):
    """The part of a relationship lag out of PROGRESSED work that the data
    date has not already used up: `lag` less the working days of `lag_cal`
    from the predecessor's actual date (its actual start for SS / SF) to the
    data date - none when that actual is at or after the data date - and
    never below zero, so a lead lays nothing. Without a calendar the elapsed
    count is ordinal, the same 7-day fallback the lag walk itself takes
    there. JS paired site: _unexpiredLag.

    SU (18-Oct-2026): off a SUSPENDED predecessor (susp_node, handed in for
    SS / SF links) only the working days outside its suspension count as
    elapsed, as the hours pass counts them (ZZ-CPP-SPLR / -SPLO / -SPLN
    S1-S9; SSL1 S13-S)."""
    if lag <= 0:
        return 0
    if actual_instant <= 0 or dd_num <= 0 or actual_instant >= dd_num:
        return lag
    susp = _suspension_window(susp_node, actual_instant, dd_num)
    if not lag_cal:
        return max(0, lag - ((dd_num - actual_instant) - ((susp[1] - susp[0]) if susp else 0)))
    used = _count_work_days_between(actual_instant - 1, dd_num - 1, lag_cal)
    if susp:
        used -= _count_work_days_between(susp[0] - 1, susp[1] - 1, lag_cal)
    return max(0, lag - used)


def _suspension_window(node, actual_instant, dd_num):
    """SU (18-Oct-2026) - the day instants a predecessor sat suspended between
    its actual start and the data date: from its suspend date to its resume
    date, or the data date without one; None when it was not suspended
    there. JS paired site: _suspensionWindow."""
    if not node or not node.get('suspend_date'):
        return None
    s = _instant_of(node['suspend_date'])
    if not s or s <= 0:
        return None
    r = node.get('resume_instant') or 0
    r = r if r > 0 else dd_num
    lo = max(actual_instant, s)
    hi = min(dd_num, r)
    return (lo, hi) if hi > lo else None


# MD (P6 parity 2026-10-12) — a milestone occupies one instant, and P6 prints
# that instant's own date for its start and its finish. The instant is a
# day's OPENING (08:00) or its CLOSE (17:00); on the engine's exclusive day
# numbering Tuesday 17:00 and Wednesday 08:00 are the same number, so the
# kind travels beside the number (True: an opening). Measured on every project
# P6 last scheduled in the local database (313 projects, 12-Oct-2026): along a
# zero-lag link the milestone takes the kind of the instant that binds it
# (4,900+ rows, no counter-example on whole days); a positive lag lands on a
# close forward and on an opening backward, a negative lag the other way (P6
# counts lag in working hours: Friday 17:00 + 8 h is Monday 17:00, Friday
# 17:00 - 8 h is Friday 08:00). Printing only: no date number moves. JS paired
# sites: _lagKindFwd / _lagKindBwd / _openingFrom / _openingBefore.
def _lag_kind_fwd(at_opening, lag):
    if lag > 0:
        return False
    if lag < 0:
        return True
    return at_opening


def _lag_kind_bwd(at_opening, lag):
    if lag > 0:
        return True
    if lag < 0:
        return False
    return at_opening


# FX2H's concern 2 (28-Dec-2026): a calendar record P6 cannot bind (cpm D7),
# which the parsers flag p6_fallback, works P6's internal Standard day, 08:00
# to 16:00 with no break, on each day its work_days, holidays and
# special_workdays make a working day, whatever its raw data says and whether
# any was kept: the hours pass schedules it so (cpm_minutes.WorkCalendar), and
# the day pass's three readers (_day_slots, _calendar_day_close,
# _calendar_day_worked_share) now read it so too. They read it by its raw data
# before, or read no hours where none was kept. JS paired site:
# _p6FallbackSlots.
_P6_STANDARD_DAY = ((480, 960),)


def _p6_fallback_slots(day_num, calendar_info):
    """Working slots (start, finish) in minutes of `day_num` on a record
    flagged p6_fallback, as the hours pass reads them: P6's Standard day on a
    working day, [] on any other, None when `day_num` is no date."""
    d = _date_from_num(day_num)
    if d is None:
        return None
    iso = d.isoformat()
    if iso in (calendar_info.get('holidays') or ()):
        return []
    work_days = calendar_info.get('work_days') or (1, 2, 3, 4, 5)
    if iso in (calendar_info.get('special_workdays') or ()) or (d.weekday() + 1) % 7 in work_days:
        return list(_P6_STANDARD_DAY)
    return []


def _day_slots(day_num, calendar_info):
    """Working slots (start, finish) in minutes of `day_num` on
    `calendar_info`: None when the calendar carries no hour detail, [] on a
    day it does not work. A record flagged p6_fallback works P6's Standard
    day (_p6_fallback_slots)."""
    if not calendar_info or not isinstance(calendar_info, dict):
        return None
    if calendar_info.get('p6_fallback'):
        return _p6_fallback_slots(day_num, calendar_info)
    raw = calendar_info.get('raw')
    if not raw or '(' not in str(raw):
        return None
    week, exc = _day_slot_tables(str(raw))
    if week is None:
        return None
    d = _date_from_num(day_num)
    if d is None:
        return None
    iso = d.isoformat()
    return (exc[iso] if iso in exc else week[(d.weekday() + 1) % 7]) or []


def _opening_from(day_num, tod, calendar_info):
    """MD — whether the first working instant at or after day `day_num`,
    minute `tod`, is a day's opening (True) or that day's own close (False).
    Only a time AT a working day's close is a close: P6 put a finish milestone
    with no predecessor at a 17:00 data date on an 08:00-17:00 calendar, and at
    the next opening when the data date was 00:00 or after its calendar's
    close. No time is the opening of the day (the engine's convention); without
    hour detail noon separates the two shapes, as _instant_of reads them."""
    if tod is None:
        return True
    slots = _day_slots(day_num, calendar_info)
    if slots is None:
        return tod < 12 * 60
    return not (slots and tod == max(f for _, f in slots))


def _opening_before(day_num, tod, calendar_info):
    """MD — whether the last working instant at or before day `day_num`,
    minute `tod`, is a day's opening (True) or a close (False). Only a time AT
    a working day's opening is an opening: P6 put a start milestone held by
    Start On a holiday Monday 00:00 at the Friday 17:00 close (late side). No
    time is the opening of the day."""
    if tod is None:
        return True
    slots = _day_slots(day_num, calendar_info)
    if slots is None:
        return 0 < tod < 12 * 60
    return bool(slots) and tod == min(s for s, _ in slots)


def _md_on_calendar(disp, at_opening, calendar_info, forward):
    """MD — the instant P6 can place a milestone at on its OWN calendar: the
    binding instant when it is a working opening or close there, else the
    first working opening after it (forward) or the last working close before
    it (backward). A finish milestone on a Monday-Friday calendar whose
    successor's late start is a Sunday 16:00 close on a calendar that works
    Sundays sits at Friday 17:00 (P6's database, 12-Oct-2026)."""
    if not calendar_info or not disp or disp <= 0:
        return disp, at_opening
    day = disp if at_opening else disp - 1
    if _snap_fwd(day, calendar_info, alerts=[], ctx='milestone instant') == day:
        return disp, at_opening
    if forward:
        return _snap_fwd(day, calendar_info, alerts=[], ctx='milestone instant'), True
    return _snap_bwd(day, calendar_info, alerts=[], ctx='milestone instant') + 1, False


def _finish_instant(pnode):
    """The instant a successor is driven from: the node's finish instant when
    the forward pass (or a timed actual finish) stamped one, else its boundary."""
    inst = pnode.get('ef_instant')
    if inst is not None and inst > 0:
        return inst
    return pnode['ef']


# =============================================================================
# v2.9.45 — resolving a P6 constraint INSTANT to an engine boundary
# =============================================================================
#
# The discriminator between "this instant is the close of its day" and "this
# instant is inside its day" is the calendar's own shift close, hour-accurate
# and per calendar. It is NOT the clock: the corpus carries 16:00 constraints
# on a 08:00-16:00 calendar (at the close, 128 rows) and 16:00 constraints on
# a 08:00-12:00 + 13:00-17:00 calendar (inside the day, 28 rows), and the two
# shapes must behave differently. Any "afternoon means end of day" heuristic
# regresses the second group.
#
# The close comes out of CALENDAR.clndr_data, which production already carries
# on every calendar_info under `raw` (xer_parser.get_calendar_map stores the
# blob there). work_days / holidays are NOT read from it — the day model the
# caller supplied stays authoritative; `raw` supplies the shift close and
# nothing else. When no hour detail is available the engine leaves the
# conversion exactly where v2.9.44 left it and DISCLOSES, rather than guessing.

_DAY_CLOSE_CACHE = {}
_DAY_CLOSE_CACHE_MAX = 256
_CSTR_SLOT_RE = re.compile(
    r'(?:s\|(\d{1,2}:\d{2})\|f\|(\d{1,2}:\d{2}))'
    r'|(?:f\|(\d{1,2}:\d{2})\|s\|(\d{1,2}:\d{2}))')
_CSTR_DAY_SEG = re.compile(r'^\(0\|\|([1-7])\(\)')


def _slot_close_of(seg):
    """Latest slot end, in minutes of the day, in one clndr_data segment.
    Mirrors decode_clndr_data's slot grammar, finish-first variant and the
    f|00:00 == midnight fix included."""
    close = None
    for m in _CSTR_SLOT_RE.finditer(seg):
        if m.group(1) is not None:
            s, f = _d7_hhmm(m.group(1)), _d7_hhmm(m.group(2))
        else:
            f, s = _d7_hhmm(m.group(3)), _d7_hhmm(m.group(4))
        if f == 0:
            f = 1440
        if f > s and (close is None or f > close):
            close = f
    return close


def _day_close_tables(raw):
    """(week_close[js_dow], exception_close{iso-date}) decoded from a
    clndr_data blob, or (None, None) when it carries no usable hours."""
    if raw in _DAY_CLOSE_CACHE:
        return _DAY_CLOSE_CACHE[raw]
    week = [None] * 7
    exc = {}
    dow_block = _d7_block_after(raw, 'DaysOfWeek')
    if dow_block is not None:
        for seg in _d7_segments_of(dow_block):
            m = _CSTR_DAY_SEG.match(seg)
            if not m:
                continue
            week[(int(m.group(1)) - 1) % 7] = _slot_close_of(seg)
    exc_block = _d7_block_after(raw, 'Exceptions')
    if exc_block is not None:
        for seg in _d7_segments_of(exc_block):
            dm = _D7_EXC_DATE.search(seg)
            if not dm:
                continue
            ds = _d7_serial_to_date_string(dm.group(1))
            if ds:
                exc[ds] = _slot_close_of(seg)
    out = (week, exc) if any(c is not None for c in week) else (None, None)
    if len(_DAY_CLOSE_CACHE) < _DAY_CLOSE_CACHE_MAX:
        _DAY_CLOSE_CACHE[raw] = out
    return out


def _calendar_day_close(day_num, calendar_info):
    """Minute of day at which `calendar_info` stops working on the day
    `day_num`, or None when the calendar carries no hour detail for it. A
    record flagged p6_fallback closes at 16:00 on a day it works
    (_p6_fallback_slots)."""
    if not calendar_info or not isinstance(calendar_info, dict):
        return None
    if calendar_info.get('p6_fallback'):
        slots = _p6_fallback_slots(day_num, calendar_info)
        return max(f for _, f in slots) if slots else None
    raw = calendar_info.get('raw')
    if not raw or '(' not in str(raw):
        return None
    week, exc = _day_close_tables(str(raw))
    if week is None:
        return None
    d = _date_from_num(day_num)
    if d is None:
        return None
    iso = d.isoformat()
    if iso in exc:
        return exc[iso]                     # a dated exception owns its hours
    return week[(d.weekday() + 1) % 7]      # Python Mon=0 -> JS/P6 Sun=0


_DAY_SLOT_CACHE = {}


def _slots_of(seg):
    """Working slots (start, finish) in minutes of the day in one clndr_data
    segment, read by the same grammar as _slot_close_of, in time order:
    P6 23.12 works a day's periods by the clock whatever order the raw data
    writes them in. A day written 13:00-17:00 before 08:00-12:00 works the
    morning first, so 36 hours from Monday 12-Jan-2026 end Friday 16-Jan at
    12:00 (ZZ-2H1-1228, 28-Dec-2026; R136 (1)); read in the written order
    they ran to Thursday 22-Jan. Every reader of _day_slot_tables reads this
    order: the hours pass, the day pass and the breakdown. JS paired site:
    _slotsOf."""
    out = []
    for m in _CSTR_SLOT_RE.finditer(seg):
        if m.group(1) is not None:
            s, f = _d7_hhmm(m.group(1)), _d7_hhmm(m.group(2))
        else:
            f, s = _d7_hhmm(m.group(3)), _d7_hhmm(m.group(4))
        if f == 0:
            f = 1440
        if f > s:
            out.append((s, f))
    return sorted(out)


def _day_slot_tables(raw):
    """(week_slots[js_dow], exception_slots{iso-date}) decoded from a
    clndr_data blob, or (None, None) when it carries no usable hours."""
    if raw in _DAY_SLOT_CACHE:
        return _DAY_SLOT_CACHE[raw]
    week = [None] * 7
    exc = {}
    dow_block = _d7_block_after(raw, 'DaysOfWeek')
    if dow_block is not None:
        for seg in _d7_segments_of(dow_block):
            m = _CSTR_DAY_SEG.match(seg)
            if not m:
                continue
            week[(int(m.group(1)) - 1) % 7] = _slots_of(seg)
    exc_block = _d7_block_after(raw, 'Exceptions')
    if exc_block is not None:
        for seg in _d7_segments_of(exc_block):
            dm = _D7_EXC_DATE.search(seg)
            if not dm:
                continue
            ds = _d7_serial_to_date_string(dm.group(1))
            if ds:
                exc[ds] = _slots_of(seg)
    out = (week, exc) if any(w for w in week) else (None, None)
    if len(_DAY_SLOT_CACHE) < _DAY_CLOSE_CACHE_MAX:
        _DAY_SLOT_CACHE[raw] = out
    return out


def _calendar_day_worked_share(day_num, tod, calendar_info):
    """Share of the working time of `day_num` on `calendar_info` that lies
    before minute-of-day `tod`, or None when the calendar carries no hour
    detail for that day. The day's slots are read as _day_slots reads them,
    so a record flagged p6_fallback shares out P6's Standard day."""
    slots = _day_slots(day_num, calendar_info)
    if not slots:
        return None
    total = sum(f - s for s, f in slots)
    if total <= 0:
        return None
    return sum(max(0, min(f, tod) - s) for s, f in slots) / total


# The canonical types whose date addresses the activity's FINISH, and which
# therefore clamp against the engine's exclusive ef / lf boundary. The
# start-side types (SNET / SNLT / SO / MS_Start) address `es` / `ls`, which
# already ARE the instant, and take no conversion.
_FINISH_CLAMP_TYPES = ('FNET', 'FNLT', 'FO', 'MS_Finish', 'MFO')


def _constraint_finish_num(cstr, calendar_info, *, alerts, ctx):
    """The day number a FINISH-side constraint clamps `ef` / `lf` against.

    P6 pins the LAST WORKED INSTANT; the engine's ef / lf are the EXCLUSIVE
    boundary one working day later. So the bare constraint date is advanced by
    one working day if and only if the constraint instant falls at or after
    the close of that day's shift. A constraint with no time of day, or on a
    calendar with no hour detail, is returned unchanged — the v2.9.44 answer.
    """
    cd_num = date_to_num(cstr['date']) if cstr.get('date') else 0
    if cd_num <= 0:
        return cd_num
    # OW (P6 parity 2026-10-10) — a date the calendar does not work, whatever
    # its time: the opening of the next working day, which is the close of the
    # working day before it in working time (a Finish On or After dated Sunday
    # 17:00 put a zero-duration task at the next working day's opening on
    # P6's F9 of a real update, and a task at the Friday close). The bare
    # non-working day named the same last worked day but left a zero-duration
    # node on the working day BEFORE it.
    if calendar_info:
        _snapped = _snap_fwd(cd_num, calendar_info, alerts=alerts, ctx=ctx)
        if _snapped != cd_num:
            return _snapped
    tod = cstr.get('time_minutes')
    if tod is None:
        return cd_num                       # bare date: nothing to resolve
    close = _calendar_day_close(cd_num, calendar_info)
    if close is None:
        if alerts is not None and isinstance(alerts, list):
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-instant-unresolved',
                'message': (
                    f'{cstr.get("type")} on {ctx or "activity"} carries the '
                    f'instant {cstr["date"]} {tod // 60:02d}:{tod % 60:02d}, but '
                    f'its calendar supplies no shift hours (no CALENDAR.'
                    f'clndr_data), so the engine cannot tell an end-of-day '
                    f'constraint from a mid-day one. Clamped on the bare date, '
                    f'which is correct for a mid-day instant and one working '
                    f'day early for an end-of-day one.'
                ),
            })
        return cd_num
    if tod < close:
        return cd_num                       # the instant is inside the day
    return _advance_workdays(cd_num, 1, calendar_info, alerts=alerts, ctx=ctx)


# Start-side constraint instants (P6 parity 2026-10-10, OW). P6 starts work at
# the first WORKING instant at or after a start constraint's date and time on
# the activity's own calendar. Measured on P6 23.12's own F9 of forty real
# updates of one project (9-Oct-2026, private): eight rows whose Start On or
# After / Start On (task, zero-duration task, start milestone) was dated 00:00
# on a Saturday or a holiday all started at the next working day's opening, a
# seasonal shutdown moving one by a month; the engine started them ON the
# non-working day, and since an activity's duration is counted in the working
# days after its start day, a two-day activity there worked one. A time at or
# after the day's close starts the next working day; a time inside the day
# keeps the day (the engine counts whole days). Without a calendar, or one
# with no hour detail for a working day, the bare date stands as before.
def _constraint_start_num(cstr, calendar_info, *, alerts, ctx):
    """The day number a START-side constraint (SNET / SNLT / SO / MS_Start)
    clamps `es` / `ls` against: its date, moved to the next working day of
    `calendar_info` when that date is not a working day or its time is at or
    after the day's close."""
    cd_num = date_to_num(cstr['date']) if cstr.get('date') else 0
    if cd_num <= 0 or not calendar_info:
        return cd_num
    snapped = _snap_fwd(cd_num, calendar_info, alerts=alerts, ctx=ctx)
    if snapped != cd_num:
        return snapped
    tod = cstr.get('time_minutes')
    if tod is None:
        return cd_num
    close = _calendar_day_close(cd_num, calendar_info)
    if close is not None and tod >= close:
        return _advance_workdays(cd_num, 1, calendar_info, alerts=alerts, ctx=ctx)
    return cd_num


# XF (P6 parity 2026-10-07, TD-13) — "Use Expected Finish Dates"
# (SCHEDOPTIONS sched_use_expect_end_flag = Y). Measured on P6 23.12.1's own
# F9 of two synthetic projects carrying the same 21 cases, one with the flag
# Y and one with it N (private oracle repo, expected_finish_2026_10_07). With
# the flag Y, P6 re-sizes the remaining duration of every unfinished activity
# that carries TASK.expect_end_date so its remaining work ends exactly there:
#   * remaining = working time from its remaining start (the restart of a
#     started activity, the early start of one not started) to the expected
#     finish; a stretch (5 d -> 10 d) and a shrink (10 d -> 3 d) both land;
#   * the remaining start is still driven by FS / SS logic (an FS that holds
#     the restart to Friday leaves only the days from Friday);
#   * an expected finish at or before that start leaves no remaining work:
#     remaining 0, finish = the remaining start (also when it is before the
#     data date);
#   * an expected finish on a non-working day lands at the close of the
#     working day before it (Saturday -> Friday 17:00);
#   * FF / SF logic does not size the remaining work, it only moves it: an
#     FF from work finishing on the expected finish left a started activity
#     at the data-date restart with 8 d remaining (with the flag N the same
#     FF pulled the restart to 2 d before the finish);
#   * when the FF / SF logic needs a LATER finish than the expected finish
#     (or the expected finish is at or before the remaining start), P6 keeps
#     the remaining duration as it was if the activity has no FS / SS
#     predecessor, or if the FF / SF pull-back on that remaining duration
#     already passes the remaining start; otherwise it re-sizes as above and
#     the FF / SF then moves the restart (the 23-Sep probe, E and R cases;
#     under progress override FS / SS logic does not reach work under way,
#     so a started activity there counts as having none);
#   * successors follow the new finish, and the late dates and float are
#     those of the re-sized remaining duration.
# With the flag N the expected finish is ignored entirely. Both probes
# reproduce P6 on every incomplete row with the flag either way (56 of 56
# and 182 of 182 start, finish and float), bar one part day and four rows of
# a separate progress-override FF defect that carry no expected finish.
# P6 is not idempotent on an activity it zeroes behind FF logic: the first
# F9 leaves it at the data date and a second F9 moves it to where its FF
# puts it (23-Sep probe, XFA4). The engine gives the second answer, P6's
# fixed point.
# The engine counts whole working days, so an expected finish part-way
# through a working day counts that day when at least half its working time
# lies before it (P6's stored remaining hours, read as the engine reads them,
# round the same way): on the 12:00 case the finish DATE matches P6, the
# remaining is half a day longer than P6's 20 h and the total float half a
# day shorter. A real export F9'd in P6 with expected finishes at 09:00 (1 h
# remaining) reads back unchanged. Not measured, and so INFERRED: an activity
# not yet started with FF / SF predecessors and an expected finish (the
# started rule is applied to its early start).
def _expected_finish_num(raw, calendar_info, *, alerts, ctx):
    """The exclusive EF boundary an expected finish puts remaining work on.

    'YYYY-MM-DD HH:MM' as P6 writes TASK.expect_end_date. A non-working day
    snaps to the next working day's opening (the work closes on the working
    day before). A time of day inside a working day counts that day when at
    least half of its working time lies before it, which is how the engine
    reads the hours P6 then stores (remaining hours over hours per day,
    rounded half up), so a re-scheduled export reads back unchanged. A bare
    date (or 00:00) is the opening of the day. Without shift hours, noon
    decides, as _instant_of does.
    """
    day = date_to_num(raw) if raw else 0
    if day <= 0:
        return day
    tod = _constraint_time_minutes(raw)
    if not calendar_info:
        return day + (1 if tod and tod >= 720 else 0)
    snapped = _snap_fwd(day, calendar_info, alerts=alerts, ctx=ctx)
    if snapped != day or not tod:
        return snapped
    share = _calendar_day_worked_share(day, tod, calendar_info)
    if share is None:
        share = 1.0 if tod >= 720 else 0.0     # the engine's noon convention
    if share >= 0.5:
        return _advance_workdays(day, 1, calendar_info, alerts=alerts, ctx=ctx)
    return day


# XA (P6 parity 2026-10-09, TD-15) — an expected finish that leaves no
# working time. Measured on P6 23.12.1's own F9 of two synthetic projects
# (private oracle repo, expected_finish_units_2026_10_09: 153 activities, data
# date Wed 17:00): when the expected finish lies at or before the remaining
# start in working time (before the actual start, before the data date, on
# it, at 18:00 that evening, or before a restart an FS predecessor holds
# later), P6 zeroes the remaining work ONLY on an activity with no resource
# assignment. An activity with one or more assignments keeps its remaining
# duration and the expected finish is ignored, whatever its duration type
# (all four measured) and whatever the assignment carries (remaining units,
# none remaining, no units at all, material only). One working hour after the
# data date is enough for P6 to apply it on every activity alike (1 h, 8 h).
# A real export F9'd in P6 showed the same: a started Fixed Duration & Units
# activity with two assignments kept 704 h behind an expected finish equal to
# its 17:00 data date while four unassigned ones beside it were zeroed.
def _expected_finish_leaves_work(raw, start_day, data_date, calendar_info):
    """True when P6 finds working time between an activity's remaining start
    and its expected finish `raw` ('YYYY-MM-DD HH:MM').

    The remaining start is the opening of `start_day` (the engine's restart or
    early start), or the data date's own instant when that is later the same
    day. A finish on a later day always leaves the remaining start's day to
    work; on the same day it leaves work when some of that day's working time
    lies between the two times. Without shift hours, noon decides, as
    _expected_finish_num does.
    """
    day = date_to_num(raw) if raw else 0
    if day <= 0:
        return False
    tod = _constraint_time_minutes(raw) or 0
    s_day, s_tod = start_day, 0
    dd_day = date_to_num(data_date) if data_date else 0
    if dd_day > 0:
        dd_tod = _constraint_time_minutes(data_date) or 0
        if (dd_day, dd_tod) > (s_day, s_tod):
            s_day, s_tod = dd_day, dd_tod
    if day != s_day:
        return day > s_day
    if tod <= s_tod:
        return False
    share = _calendar_day_worked_share(day, tod, calendar_info)
    if share is None:
        return tod >= 720 > s_tod
    return share > (_calendar_day_worked_share(day, s_tod, calendar_info) or 0.0)


# SR (P6 parity 2026-10-11) — the start float of work under way. P6's Start
# Float is early start to late start, and on a started activity both are the
# REMAINING dates: the restart and the remaining late start. Measured on P6
# 23.12.1's own F9 of a synthetic probe (private oracle repo, float_2026_10_11,
# data date Mon 08:00, retained logic): total float was identical under Finish
# Float, Start Float and the smallest of the two on all 26 activities, three of
# them started the Monday before. Until v2.9.54 the engine measured start float
# from the ACTUAL start, so every started activity carried the working days
# between its actual start and the data date as extra start float (40 h on
# each of the three; the total float under FT_Start, and never smaller than
# finish float under FT_Min, so FT_Min was unaffected). A started activity with
# no remaining duration keeps the actual start: its finish is still forecast
# from it (completion-data-incomplete ALERT).
def _start_float_from(node):
    """The early start that start float runs from: the restart on work under
    way with a remaining duration, the early start otherwise."""
    if (node.get('actual_start') and not node.get('is_complete')
            and node.get('restart') is not None):
        rd = node.get('remaining_duration')
        if rd is not None and math.isfinite(rd) and rd >= 0:
            return node['restart']
    return node['es']


# EX (P6 parity 2026-10-11) — external early start and external late finish.
# P6 keeps TASK.external_early_start_date and external_late_end_date for an
# activity whose relationship to another project is not in the database (an
# export of one project out of several). Measured on P6 23.12.1's own F9 of a
# synthetic probe (private oracle repo, external_2026_10_11, ZZ-CPP-EXT2):
# under SCHEDOPTIONS sched_outer_depend_type SD_Both (every real export's
# value) the external early start is a floor on the early start, behind or
# ahead of the activity's own logic, and a started activity's restart moves to
# it; the external late finish caps the late finish, and negative float follows
# when it is earlier than the early finish. A start date on time the calendar
# does not work, or at or after a day's close, moves to the next working day,
# as a start constraint does (_constraint_start_num); a finish date on a
# non-working day falls back to the close of the working day before, as a
# finish constraint does (_constraint_finish_num). With "Ignore relationships
# to and from other projects" (SD_None) P6 ignores both dates
# (use_external_dates=False).
def _external_early_start_num(raw, calendar_info, *, ctx):
    """The day number an external early start floors `es` (or a started
    activity's restart) at, resolved as a start constraint dated there."""
    if not raw:
        return 0
    c = _with_constraint_instant({'type': 'SNET', 'date': raw}, raw)
    return _constraint_start_num(c, calendar_info, alerts=[], ctx=ctx)


def _external_late_finish_num(raw, calendar_info, *, ctx):
    """The exclusive boundary an external late finish caps `lf` at, resolved
    as a Finish On or Before dated there."""
    if not raw:
        return 0
    c = _with_constraint_instant({'type': 'FNLT', 'date': raw}, raw)
    return _constraint_finish_num(c, calendar_info, alerts=[], ctx=ctx)


# EX (P6 parity 2026-10-11) — an open end's free float runs to the project's
# early finish whatever caps its late finish (a Start / Finish On or Before,
# a Start / Finish On, an external late finish), but is NONE on an activity
# whose dates a Mandatory Start or Mandatory Finish pins, or whose remaining
# work an applied expected finish re-sized: measured on P6 23.12.1's own F9 of
# the float probe (float_2026_10_11: F5-F7 mandatory, F16 expected finish,
# each 0 h where the same shape without them carries 120-176 h) and of the
# external-dates probe (external_2026_10_11).
_FF_HOLDING_TYPES = ('MS_Start', 'MS_Finish', 'MFO')


def _open_end_ff_held(node):
    """True when P6 gives this open end no free float (see above)."""
    if (node.get('expected_finish_applied') or {}).get('applied'):
        return True
    if node.get('actual_start') and not node.get('is_complete'):
        return False        # the mandatory pins are dropped on work under way
    # SL (H23, 19-Oct-2026): only the primary slot pins (ZZ-CPP-SSM M12)
    return (node.get('constraint') or {}).get('type') in _FF_HOLDING_TYPES


# MC (H3, 14-Oct-2026) - a milestone keeps a constraint on its other end, but
# P6 applies none: a Start On, Start On or Before or Start On or After on a
# finish milestone, a Finish On, Finish On or Before or Finish On or After on a
# start milestone, early or late side, primary or secondary slot
# (ZZ-CPP-H3S-M and -MO F1-F4, F9, F10, S1, S2, S4; H3-11 A1150). A milestone
# with the constraint of its own end, and zero-length tasks, apply it (F5-F8,
# S5-S8, T2, T3). Not covered: a Mandatory Start on a finish milestone or a
# Mandatory Finish on a start milestone; P6's XER import turned both into
# completed activities with no dates (F3, S3). Takes the canonical type.
# JS paired site: _msOtherEnd.
def _ms_other_end(task_type, ctype):
    if task_type == 'TT_FinMile':
        return ctype in ('SO', 'SNLT', 'SNET')
    if task_type == 'TT_Mile':
        return ctype in ('FO', 'FNLT', 'FNET')
    return False


def _ms_applied(node, key):
    """The constraint in slot `key` unless it is one a milestone does not apply (MC)."""
    c = node.get(key)
    return None if (c and _ms_other_end(node.get('task_type'), c.get('type'))) else c


def _assignment_count(value):
    """A whole, non-negative count of resource assignments; 0 for anything
    that is not a number."""
    try:
        n = int(float(value or 0))
    except (TypeError, ValueError, OverflowError):
        return 0
    return n if n > 0 else 0


# UW (P6 parity 2026-10-07, TD-14) — finish constraints on an activity
# already under way. Measured on the same F9 (both flag settings): P6 drops
# the EARLY side of a finish constraint once the activity has an actual
# start: Finish On or After (primary or secondary), Finish On's early half
# and Mandatory Finish do not move its finish, and its successors follow the
# unconstrained finish. The LATE side stays for Finish On and Finish On or
# Before (late finish capped at the date, negative float when the forecast
# runs past it); Mandatory Finish is dropped from the backward pass too (late
# finish = the project end). Start On or After on started work was already
# suppressed, and the measurement agrees. Before this, the engine pushed the
# finish of started work out to every Finish On or After date: on one real
# export F9'd in P6, 25 started activities carried one that P6 ignored.
_UNDERWAY_DROPPED_FINISH_TYPES = ('FNET', 'FO', 'MS_Finish', 'MFO')
# SC (H1, 13-Oct-2026): on work under way P6 also drops Start On or Before,
# Start On and Mandatory Start from the late side (ZZ-CPP-H1S K1-K6), and a
# Start On or Before or Mandatory Start in either slot takes the other
# constraint with it (_UNDERWAY_LATE_DROP_ALL; ZZ-CPP-H1S-P P7 P10 P14).
# UM (H27, 20-Oct-2026): so does a Mandatory Finish, in either slot, beside a
# Finish On or Before, the same minute or not (ZZ-CPP-KB1-KB5 against KB6,
# KB7, KB8; H27-07 A1550, H27-08 A1070).
_UNDERWAY_DROPPED_LATE_TYPES = ('MS_Finish', 'MFO', 'MS_Start', 'SNLT', 'SO')
_UNDERWAY_LATE_DROP_ALL = ('SNLT', 'MS_Start', 'MS_Finish', 'MFO')
_FINISH_TYPE_NAMES = {'FNET': 'Finish On or After', 'FO': 'Finish On',
                      'MS_Finish': 'Mandatory Finish', 'MFO': 'Mandatory Finish'}


def _underway_finish_noop(code, ef, cstr, label, node_cal, alerts, why='underway'):
    """Disclose a finish constraint whose early side UW dropped, only where
    it would have moved the finish; Finish On keeps its violation report."""
    if not cstr.get('date'):
        return
    cd_num = _constraint_finish_num(cstr, node_cal, alerts=[], ctx=code)
    if cd_num <= 0:
        return
    tag = ' (secondary)' if label == 'secondary' else ''
    name = _FINISH_TYPE_NAMES.get(cstr.get('type'), cstr.get('type'))
    if cd_num > ef or (cstr.get('type') in ('MS_Finish', 'MFO') and cd_num != ef):
        alerts.append({
            'severity': 'WARN',
            'context': 'constraint-noop',
            'message': (
                f'{name}{tag} {cstr["date"]} on {code} does not move its '
                f'finish: its expected finish is in force, and P6 drops the early '
                f'side of a finish constraint there, as once work has started.'
                if why == 'expected-finish' else
                f'{name}{tag} {cstr["date"]} on {code} does not move its '
                f'finish: the activity is under way, and P6 drops the early '
                f'side of a finish constraint once work has started.'
            ),
        })
    elif cstr.get('type') == 'FO' and ef > cd_num:
        alerts.append({
            'severity': 'ALERT',
            'context': 'constraint-violated',
            'message': (
                f'Finish On{tag} on {code} violated: EF={num_to_date(ef)} is '
                f'after constraint date {cstr["date"]}. Predecessor logic governs.'
            ),
        })


# =============================================================================
# Constraint clamp helpers (mirrors cpm-engine.js v2.9.7)
# =============================================================================

def _apply_forward_es_constraint(code, max_es, cstr, label, alerts, node_cal=None):
    """Forward-pass ES-side clamp. Returns (possibly clamped) ES.

    OW (2026-10-10) — the date is resolved on the activity's calendar by
    _constraint_start_num: a constraint on time the calendar does not work
    holds the start to the next working time, as P6 does."""
    if not cstr:
        return max_es
    if cstr.get('type') in ('SNET', 'SNLT', 'SO', 'MS_Start'):
        cd_num = _constraint_start_num(cstr, node_cal, alerts=[], ctx=code)
    else:
        cd_num = date_to_num(cstr['date']) if cstr.get('date') else 0
    tag = ' (secondary)' if label == 'secondary' else ''
    ctype = cstr.get('type')
    if ctype == 'SNET' and cd_num > 0:
        if cd_num > max_es:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-applied',
                'message': f'SNET{tag} on {code} pushes ES from {num_to_date(max_es)} to {cstr["date"]}',
            })
            return cd_num
    elif ctype == 'SNLT' and cd_num > 0:
        if max_es > cd_num:
            alerts.append({
                'severity': 'ALERT',
                'context': 'constraint-violated',
                'message': f'SNLT{tag} on {code} violated: ES={num_to_date(max_es)} is after constraint date {cstr["date"]}',
            })
    elif ctype == 'SO' and cd_num > 0:
        # v2.9.42 PAIRED FIX — Start On is SNET + SNLT on the same date, NOT a
        # hard pin: it pushes ES out to the date, never pulls ES back ahead of
        # the driving logic, and reports violated when logic wins.
        if cd_num > max_es:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-applied',
                'message': f'Start On{tag} on {code} pushes ES from {num_to_date(max_es)} to {cstr["date"]}',
            })
            return cd_num
        if max_es > cd_num:
            alerts.append({
                'severity': 'ALERT',
                'context': 'constraint-violated',
                'message': (
                    f'Start On{tag} on {code} violated: ES={num_to_date(max_es)} '
                    f'is after constraint date {cstr["date"]}. Predecessor logic '
                    f'governs; P6 does not pull a Start On activity back ahead of '
                    f'its drivers.'
                ),
            })
    elif ctype == 'MS_Start':
        if cd_num > 0:
            if max_es > cd_num:
                alerts.append({
                    'severity': 'ALERT',
                    'context': 'constraint-violated',
                    'message': f'Mandatory Start{tag} on {code} violated: predecessor logic forces ES={num_to_date(max_es)} which is after mandatory date {cstr["date"]}',
                })
            elif max_es < cd_num:
                alerts.append({
                    'severity': 'WARN',
                    'context': 'constraint-applied',
                    'message': f'Mandatory Start{tag} on {code} pins ES to {cstr["date"]}',
                })
            return cd_num
    return max_es


def _apply_forward_ef_constraint(code, ef, cstr, label, alerts, es=None,
                                 node_cal=None):
    """Forward-pass EF-side clamp.

    v2.9.14 F5 Bug E backport — optional `es` parameter. When provided, the
    function guarantees EF >= ES on the returned value so a constraint
    cannot pin EF below ES (which would produce a negative-duration
    activity). Mirrors JS _applyForwardEFConstraint v2.9.12 T3.20.

    NOTE (v2.9.42): this helper returns EF ONLY and deliberately never
    moves ES. EF >= ES is not the same invariant as EF - ES == duration:
    on its own, a pushed EF stretches the activity. Shifting ES so the
    span stays equal to the duration is done by the caller, in the
    finish-pin back-compute block that runs after both EF clamps (search
    _FIN_PIN_TYPES). Anything added here that pushes EF must be added to
    that list too, or it will stretch.
    """
    if not cstr:
        return ef
    tag = ' (secondary)' if label == 'secondary' else ''
    ctype = cstr.get('type')
    # v2.9.45 — the P6 instant resolved into the engine's boundary space, for
    # the FINISH-side types only: a start-side constraint reaching this helper
    # falls through untouched and must not be resolved (or disclosed) here.
    # The messages below still name cstr['date'], which is what the scheduler
    # set in P6 and what a reader expects to see quoted back.
    if ctype in _FINISH_CLAMP_TYPES:
        cd_num = _constraint_finish_num(
            cstr, node_cal, alerts=alerts, ctx=code)
    else:
        cd_num = date_to_num(cstr['date']) if cstr.get('date') else 0

    def _guard_ef(candidate):
        if es is not None and isinstance(es, (int, float)) and math.isfinite(es) and candidate < es:
            alerts.append({
                'severity': 'ALERT',
                'context': 'constraint-violated',
                'message': (
                    f'Constraint {ctype}{tag} on {code} would pin EF='
                    f'{num_to_date(candidate)} below ES={num_to_date(es)} '
                    f'(negative duration). Clamped EF >= ES to preserve '
                    f'duration invariant.'
                ),
            })
            return es
        return candidate

    if ctype == 'FNET' and cd_num > 0:
        if cd_num > ef:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-applied',
                'message': f'FNET{tag} on {code} pushes EF from {num_to_date(ef)} to {cstr["date"]}',
            })
            return _guard_ef(cd_num)
    elif ctype == 'FNLT' and cd_num > 0:
        if ef > cd_num:
            alerts.append({
                'severity': 'ALERT',
                'context': 'constraint-violated',
                'message': f'FNLT{tag} on {code} violated: EF={num_to_date(ef)} is after constraint date {cstr["date"]}',
            })
    elif ctype == 'FO' and cd_num > 0:
        # v2.9.42 PAIRED FIX — Finish On is FNET + FNLT on the same date.
        if cd_num > ef:
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-applied',
                'message': f'Finish On{tag} on {code} pushes EF from {num_to_date(ef)} to {cstr["date"]}',
            })
            return _guard_ef(cd_num)
        if ef > cd_num:
            alerts.append({
                'severity': 'ALERT',
                'context': 'constraint-violated',
                'message': (
                    f'Finish On{tag} on {code} violated: EF={num_to_date(ef)} is '
                    f'after constraint date {cstr["date"]}. Predecessor logic governs.'
                ),
            })
    elif ctype in ('MS_Finish', 'MFO'):
        if cd_num > 0:
            if ef > cd_num:
                alerts.append({
                    'severity': 'ALERT',
                    'context': 'constraint-violated',
                    'message': f'Mandatory Finish{tag} on {code} violated: predecessor logic forces EF={num_to_date(ef)} which is after mandatory date {cstr["date"]}',
                })
            elif ef < cd_num:
                alerts.append({
                    'severity': 'WARN',
                    'context': 'constraint-applied',
                    'message': f'Mandatory Finish{tag} on {code} pins EF to {cstr["date"]}',
                })
            return _guard_ef(cd_num)
    return ef


def _apply_backward_lf_constraint(code, min_lf, cstr, node_cal, duration_days, alerts):
    """Backward-pass LF-side clamp.

    v2.9.12 T1.1 — MS_Start / SO hard-pin LS = cstr.date on backward pass
    (P6 mandatory-start semantics). Mirrors the JS engine. LF is advanced
    from cstr.date by duration_days so the post-clamp LS recompute lands
    on cstr.date and TF = LF - EF = 0.
    """
    if not cstr:
        return min_lf
    ctype = cstr.get('type')
    # v2.9.45 — mirror of the forward EF clamp: the finish-side types resolve
    # their P6 instant onto the engine's exclusive boundary, the start-side
    # types (SNLT / SO / MS_Start below, which derive LF from a START date
    # plus the duration) keep the bare date. Both walks therefore clamp on the
    # same number and stay inverses.
    # The throwaway alerts list is deliberate: the forward pass already
    # disclosed anything this resolution has to say about this constraint, and
    # the same disclosure twice reads as two findings. Same pattern as the
    # ef_last_worked_date derivation.
    if ctype in _FINISH_CLAMP_TYPES:
        cd_num = _constraint_finish_num(cstr, node_cal, alerts=[], ctx=code)
    elif ctype in ('SNLT', 'SO', 'MS_Start'):
        # OW — the same resolved start the forward clamp used.
        cd_num = _constraint_start_num(cstr, node_cal, alerts=[], ctx=code)
    else:
        cd_num = date_to_num(cstr['date']) if cstr.get('date') else 0
    if ctype == 'FNLT' and cd_num > 0:
        if cd_num < min_lf:
            return cd_num
    elif ctype in ('MS_Finish', 'MFO'):
        if cd_num > 0:
            # v2.9.27 — audit HIGH R6. WARN when MS_Finish/MFO widens LF.
            # Mirrors JS cpm-engine.js:1191 — soft-side hard-pin disclosure.
            if cd_num > min_lf and alerts is not None and isinstance(alerts, list):
                alerts.append({
                    'severity': 'WARN',
                    'context': 'constraint-widens-lf',
                    'message': (
                        f'Mandatory Finish on {code} widens backward-pass LF from '
                        f'{num_to_date(min_lf)} to {cstr["date"]} '
                        f'(cstr.date > predecessor-logic LF). P6-spec hard-pin '
                        f'behaviour; verify the constraint date matches scheduler intent.'
                    ),
                })
            return cd_num
    elif ctype == 'SNLT' and cd_num > 0:
        lf_from_snlt = _advance_workdays(
            cd_num, duration_days, node_cal,
            alerts=alerts, ctx=f'SNLT LF {code}')
        if lf_from_snlt < min_lf:
            return lf_from_snlt
    elif ctype == 'FO' and cd_num > 0:
        # v2.9.42 PAIRED FIX — Finish On caps LF at the date (its FNLT half);
        # it does NOT widen LF the way the mandatory pin does.
        if cd_num < min_lf:
            return cd_num
    elif ctype == 'SO' and cd_num > 0:
        # v2.9.42 PAIRED FIX — Start On caps LS at the date (its SNLT half):
        # LF = date + duration, applied only when it TIGHTENS.
        lf_from_so = _advance_workdays(
            cd_num, duration_days, node_cal,
            alerts=alerts, ctx=f'SO LF {code}')
        if lf_from_so < min_lf:
            return lf_from_so
    elif ctype == 'MS_Start' and cd_num > 0:
        # v2.9.12 T1.1 — Mandatory Start hard-pin on backward pass.
        lf_from_ms = _advance_workdays(
            cd_num, duration_days, node_cal,
            alerts=alerts, ctx=f'MS_Start LF {code}')
        # v2.9.27 — audit HIGH R6 PAIRED FIX. WARN when MS_Start/SO widens LF.
        # Mirrors JS cpm-engine.js paired fix.
        if (lf_from_ms > min_lf and isinstance(min_lf, (int, float))
                and alerts is not None and isinstance(alerts, list)):
            alerts.append({
                'severity': 'WARN',
                'context': 'constraint-widens-lf',
                'message': (
                    f'Mandatory Start on {code} widens backward-pass LF from '
                    f'{num_to_date(min_lf)} to {num_to_date(lf_from_ms)} '
                    f'(cstr.date + duration > predecessor-logic LF). P6-spec hard-pin '
                    f'behaviour; verify the constraint date matches scheduler intent.'
                ),
            })
        return lf_from_ms
    return min_lf


# =============================================================================
# Public surface: compute_cpm
# =============================================================================

# HR (hours engine, 12-Oct-2026) — the dates and float in hours and minutes,
# as P6 computes them. The day pass above rounds P6's hours to whole working
# days; where a caller hands on the hours themselves (``remaining_hours`` on
# every unfinished activity: P6 TASK.remain_drtn_hr_cnt; ``lag_hours`` on a
# relationship: TASKPRED.lag_hr_cnt) the same network is also scheduled in
# minutes on each activity's own working periods (cpm_hours, on cpm_minutes),
# and every unfinished node gains the instants P6 stores: early_start_dt (the
# restart of work under way), early_finish_dt, late_start_dt (the remaining
# late start of work under way), late_finish_dt, as 'YYYY-MM-DD HH:MM', and
# tf_hours / ff_hours in working hours. Measured on every project P6 last
# scheduled in the local P6 database (319 projects, 95,006 unfinished
# activities, resource dependent work on its resources' calendars since
# v2.10.1): all four dates to the minute on 95,004, total float on 95,004,
# free float on 95,005, the critical flag on all 95,006 (private oracle repo,
# hours_2026_10_12 and rsrc_dependent_2026_10_13); the two left are P6
# non-fixed points, where P6's own next F9 gives the engine's answer.
# The printed dates (es_date, ls_date, restart_date, remaining_late_start_date,
# ef_last_worked_date, lf_last_worked_date) are the dates P6 prints, so they
# take the hours pass's; the day numbers and the exclusive ef_date / lf_date
# stay the day pass's, and any printed date the hours pass moved keeps its
# day-pass value in day_pass_dates. The printed float (tf_working_days and its
# start / finish parts, ff_working_days, ff_signed_working_days) is the hours
# pass's over the activity calendar's hours per day, and critical_codes is
# total float <= 0 in hours (PF, v2.10.1: the whole-day float matched P6's on
# 75,396 total and 89,413 free, the whole-day critical set on 94,703); a
# figure that moved keeps its day-pass value in day_pass_float, and tf / ff
# stay the day pass's calendar days. An activity a pipeline
# inserted or re-sized after the conversion (no hours, or days that no longer
# agree with them) is sized from its days on its calendar's hours per day, and
# named in result['hours']['sized_from_days']. When no activity carries hours,
# or without a data date or calendars (a uniform-day run), the pass does not
# run and result['hours']['applied'] is False with the reason.
_HOURS_LAG_CAL = {'predecessor': 'predecessor', 'successor': 'successor', 'rcal_Predecessor': 'predecessor',
                  'rcal_Successor': 'successor', 'rcal_24Hour': '24h', 'rcal_24hour': '24h', '24hour': '24h',
                  'rcal_Project': 'project', 'rcal_ProjDefault': 'project', 'project': 'project',
                  'pred': 'predecessor', 'succ': 'successor'}

# LA (13-Oct-2026) - P6 walks every lag on the project calendar under
# rcal_ProjDefault and on a 24-hour, seven-day calendar under rcal_24Hour
# (P6 probes h1s-fj and h1s-f24, 46 of 46 rows each, validation/p6-probes/
# h1-situations-2026-10-13 in the engine repository). The hours pass walks
# them there (_HOURS_LAG_CAL); the whole-day pass implements predecessor and
# successor only and walks any other setting on the successor's calendar.
# The lag-calendar-mode-unsupported ALERT is raised with the day pass and
# reworded once the hours pass has run, to say which figures walk the lag
# as P6 does. It
# used to call P6's behaviour uncaptured. Dana, 13-Oct-2026: correct the
# ALERT and leave the day pass as it is (no real export on disk uses either
# setting). One ALERT in every case, so alert parity does not move. JS
# paired site: _lagCalendarAlertMessage.
_LAG_CAL_P6_RULE = {'project': ('the project calendar', 'h1s-fj'),
                    '24h': ('a 24-hour, seven-day calendar', 'h1s-f24')}


def _lag_calendar_alert_message(token, hours, project_calendar, cal_map):
    """The lag-calendar-mode-unsupported message (LA above). `hours` is the hours pass's result, None before it runs."""
    tok = str(token).strip()
    mode = _HOURS_LAG_CAL.get(tok)
    head = "relationship_lag_calendar='%s'" % tok
    tail = ' Disclosed, not substituted silently.'
    if mode not in _LAG_CAL_P6_RULE:
        return ('%s is not a value the engine reads (it reads the P6 tokens rcal_Predecessor, rcal_Successor, '
                "rcal_ProjDefault and rcal_24Hour), so it walked each lag on the successor's calendar.%s"
                % (head, tail))
    where, probe = _LAG_CAL_P6_RULE[mode]
    msg = ('%s: P6 walks every lag on %s (measured on P6 probe %s, validation/p6-probes/h1-situations-2026-10-13 '
           'in the engine repository).' % (head, where, probe))
    day = "the whole-day pass does not implement this setting and walked each lag on the successor's calendar"
    if not (hours or {}).get('applied'):
        return ('%s The hours pass was not applied (%s) and %s, so every date and float in this result can differ '
                'from P6 where the two calendars differ.%s'
                % (msg, (hours or {}).get('reason') or 'not run', day, tail))
    if mode == '24h' or (project_calendar and (cal_map or {}).get(project_calendar) is not None):
        hp = ('The hours pass walked each lag on %s, so the printed dates and float walk the lag as P6 does.'
              % (where if mode == '24h' else 'the project calendar, %s' % (project_calendar,)))
    else:
        # cpm_hours.cal_of: no project calendar in the map is a default WorkCalendar
        hp = ('No project calendar in the calendar map was handed in (project_calendar), so the hours pass walked '
              'each lag on a default Monday-to-Friday week, 08:00-12:00 and 13:00-17:00, and the printed dates and '
              "float can differ from P6 where that week and the project's calendar differ; hand in the project's "
              'calendar id as project_calendar.')
    return ('%s %s %s, so its day numbers (es, ef, ls, lf), its float in calendar days (tf, ff) and its project '
            'finish can differ from P6 where the two calendars differ.%s' % (msg, hp, day[0].upper() + day[1:], tail))


def _hours_float(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _hours_working_days(minutes, hpd):
    """Working minutes as working days of `hpd` hours: an int when whole, else to four places (half-up)."""
    v = minutes / (hpd * 60.0)
    r = math.floor(v + 0.5)
    return int(r) if abs(v - r) < 1e-9 else _round_half_up_to(v, 4)


def _hours_sibling(name):
    """cpm_minutes / cpm_hours from this module's own directory, whatever name this module was loaded under and
    whatever sys.path holds: a skill's cpm shim loads the engine by path as _cpp_common_cpm_canonical, and its own
    directory need not be on sys.path (12-Oct-2026)."""
    import importlib.util
    import os
    import sys
    here = os.path.dirname(os.path.abspath(__file__))
    mod = sys.modules.get(name)
    if mod is not None and os.path.dirname(os.path.abspath(getattr(mod, '__file__', '') or '')) == here:
        return mod
    spec = importlib.util.spec_from_file_location(name, os.path.join(here, name + '.py'))
    if spec is None or spec.loader is None:
        raise ImportError('no %s.py beside the engine' % name)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def _hours_pass(activities, relationships, nodes, *, data_date, cal_map, project_calendar, schedule_mode,
                relationship_lag_calendar, float_type, ss_lag_from, project_finish, use_expected_finish,
                use_external_dates, alerts, open_critical=False, open_critical_linked=None,
                multiple_float_paths=False, float_path_lead=None):
    """Schedule the network in minutes (cpm_hours) and attach the instants to `nodes` (see HR above)."""
    by_code = {}
    for a in activities or []:
        if a and a.get('code') in nodes:
            by_code[a['code']] = a
    if not data_date:
        return {'applied': False, 'reason': 'no data date'}
    if not cal_map:
        # a uniform-day run (no calendars) has no working hours to count
        return {'applied': False, 'reason': 'no calendars'}
    if not any(_hours_float(a.get('remaining_hours')) is not None for a in by_code.values()):
        return {'applied': False, 'reason': 'no remaining_hours handed on'}

    def _cal_hpd(cid):
        h = _hours_float(((cal_map or {}).get(cid) or {}).get('hours_per_day'))
        return h if h and h > 0 else None

    # The work each unfinished activity has left, in hours. A converter hands
    # on P6's own (remaining_hours) and the days it converted them to
    # (remaining_hours_days). A pipeline that inserts an activity (a TIA
    # fragnet, an impacted delay) or changes a duration (a collapsed delay)
    # works in days, so the network is scheduled the way the pipeline left it:
    # an activity whose days moved off the converted figure has its hours
    # scaled with them; one with no hours is sized from its days on its
    # calendar's hours per day (8 without one). Without the converted figure
    # the days are checked against the calendar's hours per day instead.
    sized_from_days = []

    def _remaining_minutes(c, a):
        if nodes[c]['is_complete']:
            return 0
        d = a.get('remaining_duration') if (a.get('actual_start') and a.get('remaining_duration') is not None) \
            else a.get('duration_days')
        d = _hours_float(d)
        hpd = _cal_hpd(a.get('clndr_id') or project_calendar)
        rh = _hours_float(a.get('remaining_hours'))
        basis = _hours_float(a.get('remaining_hours_days'))
        if rh is not None and basis is not None:
            if d is not None and abs(d - basis) > 1e-9:
                rh = rh * d / basis if basis > 0 else d * (hpd or 8.0)
                sized_from_days.append(c)
        elif rh is None or (d is not None and hpd and abs(rh - d * hpd) > 0.01):
            rh = (d or 0.0) * (hpd or 8.0)
            sized_from_days.append(c)
        return int(round(max(rh, 0.0) * 60))
    try:
        _cm = _hours_sibling('cpm_minutes')
        _cm.set_slot_decoder(_day_slot_tables)
        _ch = _hours_sibling('cpm_hours')
    except (ImportError, OSError) as e:
        return {'applied': False, 'reason': 'hours engine not installed (%s)' % e}

    def _cstr_instant(cs):
        # the normalised constraint keeps the day in 'date' and its time of
        # day apart in 'time_minutes'; the hours pass needs the instant
        if not cs or not cs.get('type'):
            return None
        d = str(cs.get('date') or '')[:10]
        tm = cs.get('time_minutes')
        if d and tm is not None:
            d = '%s %02d:%02d' % (d, int(tm) // 60, int(tm) % 60)
        return {'type': cs['type'], 'date': d}

    acts = []
    for c, a in by_code.items():
        n = nodes[c]
        cs = [_cstr_instant(n.get('constraint')), _cstr_instant(n.get('constraint2'))]
        acts.append({
            'code': c, 'task_type': n.get('task_type') or a.get('task_type') or 'TT_Task',
            'clndr_id': a.get('clndr_id') or project_calendar,
            'remaining_minutes': _remaining_minutes(c, a),
            'actual_start': a.get('actual_start') or None,
            'actual_finish': (a.get('actual_finish') or None) if n['is_complete'] else None,
            'constraint': cs[0], 'constraint2': cs[1],
            'suspend_date': a.get('suspend_date') or None, 'resume_date': a.get('resume_date') or None,
            'expected_finish': a.get('expected_finish') or None,
            'external_early_start': a.get('external_early_start') or None,
            'external_late_finish': a.get('external_late_finish') or None,
            'resource_assignments': a.get('resource_assignments') or 0,
            # resource dependent work: each assignment on its resource's
            # calendar (RD, v2.10.1), in minutes
            'assignments': [{'clndr_id': g.get('clndr_id'),
                             'remaining_minutes': int(round((_hours_float(g.get('remaining_hours')) or 0.0) * 60)),
                             'lag_minutes': int(round((_hours_float(g.get('lag_hours')) or 0.0) * 60)),
                             'driving': g.get('driving', True) is not False,
                             'window_start': g.get('window_start') or None,
                             'window_finish': g.get('window_finish') or None}
                            for g in (a.get('assignments') or []) if isinstance(g, dict)],
        })
    rels = []
    for r in relationships or []:
        if not r or r.get('from_code') not in by_code or r.get('to_code') not in by_code:
            continue
        lag_h = _hours_float(r.get('lag_hours'))
        if lag_h is None:
            # a tie a pipeline added works in days: P6 converts a lag entered
            # in days to hours on the PREDECESSOR's calendar, whatever the lag
            # calendar (23.12 help; P6 probes flag-s / flag-j, 14-Oct-2026,
            # validation/p6-probes/fragnet-lag-2026-10-14 in the engine
            # repository: "1d" stored as the predecessor's 10 h under
            # rcal_Successor and rcal_ProjDefault). Walked on the lag
            # calendar below. Until 14-Oct-2026 rcal_Successor took the
            # successor's hours per day.
            lag_d = _hours_float(r.get('lag_days')) or 0.0
            on = by_code[r['from_code']]
            lag_h = lag_d * (_cal_hpd(on.get('clndr_id') or project_calendar) or 8.0)
        rels.append({'from_code': r['from_code'], 'to_code': r['to_code'],
                     'type': str(r.get('type') or 'FS').upper().replace('PR_', ''),
                     'lag_minutes': int(round(lag_h * 60))})
    lag_cal = _HOURS_LAG_CAL.get(str(relationship_lag_calendar or 'successor').strip(), 'successor')
    try:
        out = _ch.compute_cpm_hours(
            acts, rels, data_date=data_date, cal_map=cal_map, schedule_mode=schedule_mode,
            lag_calendar=lag_cal, project_calendar=project_calendar, project_finish=project_finish or None,
            ss_lag_from=ss_lag_from, use_expected_finish=use_expected_finish,
            use_external_dates=use_external_dates, float_type=float_type, open_critical=open_critical,
            open_critical_linked=open_critical_linked, multiple_float_paths=multiple_float_paths,
            float_path_lead=float_path_lead)
    except Exception as e:  # noqa: BLE001 - the day result stands whatever happens here
        alerts.append({'severity': 'WARN', 'context': 'hours-engine-error',
                       'message': ('The hours and minutes pass did not complete (%s); the dates are '
                                   'the whole-day pass only.' % (e,))})
        return {'applied': False, 'reason': 'error: %s' % e}
    fmt = _cm.format_instant
    withheld = []
    for c in by_code:
        o, n = out[c], nodes[c]
        if n['is_complete']:
            continue
        # DG (v2.10.16): the whole-day pass picks the driving predecessor on
        # day numbers, so on part-day work it can name one that does not hold
        # the start: a 4-hour and a 6-hour activity into one milestone tie on
        # the day, and the 4-hour one, with 2 hours of float, was named. Where
        # the minutes pass's binding set (cpm_hours._binding_preds) leaves the
        # whole-day choice out, the driver is withheld, not reported; the
        # whole-day choice and the minutes pass's set are kept on the record.
        # JS paired site: _hoursPass.
        # The check is on the predecessor, not on which of its links: a
        # predecessor tied by two links holds the start through at least one
        # of them, and is listed once. An empty minutes_binding means no
        # predecessor's link sets the start in the hours pass.
        dp = n.get('driving_predecessor')
        binding = o.get('binding')
        if (binding is not None and dp and dp.get('code') and _dg_rel_type(dp.get('type')) in _DG_REL_TYPES
                and not any(b['code'] == dp['code'] for b in binding)):
            n['driving_predecessor'] = {
                'type': 'WITHHELD', 'reason': 'part-day work',
                'whole_day': dp, 'minutes_binding': list(dict.fromkeys(b['code'] for b in binding)),
            }
            withheld.append(c)
        started = o['status'] == 'started'
        n['early_start_dt'] = fmt(o['restart'] if started and o['restart'] is not None else o['es'])
        n['early_finish_dt'] = fmt(o['ef'])
        n['late_start_dt'] = fmt(o['rls'] if started and o['rls'] is not None else o['ls'])
        n['late_finish_dt'] = fmt(o['lf'])
        n['tf_hours'] = None if o['tf_minutes'] is None else round(o['tf_minutes'] / 60.0, 4)
        n['ff_hours'] = None if o['ff_minutes'] is None else round(o['ff_minutes'] / 60.0, 4)
        # PF (v2.10.1) - the printed float is P6's: the hours pass's float in
        # working days on the activity calendar's hours per day, a whole
        # number as an int; any figure that moved keeps its day-pass value in
        # day_pass_float.
        hpd = _cal_hpd(by_code[c].get('clndr_id') or project_calendar) or 8.0
        pf = {k: _hours_working_days(o.get(m), hpd) for k, m in (
            ('tf_working_days', 'tf_minutes'), ('tf_start_working_days', 'tf_start_minutes'),
            ('tf_finish_working_days', 'tf_finish_minutes'), ('ff_working_days', 'ff_minutes'),
            ('ff_signed_working_days', 'ff_signed_minutes')) if o.get(m) is not None}
        moved_f = {k: n.get(k) for k, v in pf.items() if n.get(k) != v}
        if moved_f:
            n['day_pass_float'] = moved_f
        n.update(pf)
        # The printed dates are the dates P6 prints, so they follow the hours
        # pass: the date of each instant (the restart and remaining late start
        # of work under way, whose es_date / ls_date stay the actual start).
        # The day numbers (es / ef / ls / lf) and the exclusive ef_date /
        # lf_date stay the day pass's; where a printed date moved, the day
        # pass's is kept in day_pass_dates.
        printed = {'ef_last_worked_date': n['early_finish_dt'][:10],
                   'lf_last_worked_date': n['late_finish_dt'][:10]}
        if started:
            printed['restart_date'] = n['early_start_dt'][:10]
            printed['remaining_late_start_date'] = n['late_start_dt'][:10]
        else:
            printed['es_date'] = n['early_start_dt'][:10]
            printed['ls_date'] = n['late_start_dt'][:10]
        moved = {k: n.get(k) for k, v in printed.items() if n.get(k) != v}
        if moved:
            n['day_pass_dates'] = moved
        n.update(printed)
    return {'applied': True, 'unit': 'minutes', 'project_finish_dt': fmt(out['__project_finish__']),
            'lag_calendar': lag_cal, 'float_type': float_type,
            # activities sized from their days (inserted or changed after the
            # conversion), named so a deliverable can say so
            'sized_from_days': sized_from_days,
            # DG: the activities whose driving predecessor was withheld above
            'driver_withheld': withheld}


# DG: the link types the driver check reads, normalised as _dg_rel_type does.
# JS paired sites: _DG_REL_TYPES / _dgRelType.
_DG_REL_TYPES = frozenset(('FS', 'SS', 'FF', 'SF'))


def _dg_rel_type(t):
    return str(t or '').upper().replace('PR_', '', 1)


def _restart_beats(new, inc):
    """TD-1 — True when restart candidate ``new`` (drive, type, lag, code,
    via passthrough) beats ``inc``: the later drive, then on a tie the
    early-start side's order (FS with zero lag first, then the lower code).
    JS paired site: _restartBeats."""
    if inc is None:
        return True
    if new[0] != inc[0]:
        return new[0] > inc[0]
    new_fs0 = new[1] == 'FS' and new[2] == 0
    inc_fs0 = inc[1] == 'FS' and inc[2] == 0
    if new_fs0 != inc_fs0:
        return new_fs0
    return new[3] < inc[3]


def _restart_driver_record(best, anchor, held_by, node, node_cal, dd_num, data_date, has_preds):
    """TD-1 (25-Oct-2026) — the driving_predecessor of work under way: what
    holds the restart ``anchor`` (already snapped onto the activity calendar).

    * a later external early start or resume date: a CONSTRAINT sentinel,
      ``EXTERNAL_EARLY_START`` (as on the early-start side) or ``RESUME_DATE``;
    * the predecessor whose restart drive lands on it (``best``: the latest,
      ties as on the early-start side), carrying ``passthrough`` when that
      drive was a date carried through completed work;
    * the data date, when nothing later holds it and the activity has
      predecessors: the DATA_DATE sentinel, as for work not started;
    * otherwise None: nothing but its own actual start holds it.

    A predecessor whose drive ties the data date takes the tie, as on the
    early-start side. JS paired site: _restartDriverRecord."""
    if held_by == 'external':
        return {'type': 'CONSTRAINT', 'constraint_type': 'EXTERNAL_EARLY_START',
                'date': node['external_early_start']}
    if held_by == 'resume':
        return {'type': 'CONSTRAINT', 'constraint_type': 'RESUME_DATE',
                'date': node.get('resume_date')}

    def _snap(x):
        return _advance_workdays(x, 0, node_cal, alerts=[], ctx='td1-snap') if node_cal else x

    if best is not None and _snap(best[0]) == anchor:
        rec = {'code': best[3], 'type': best[1], 'lag_days': best[2]}
        if best[4]:
            rec['passthrough'] = True
        return rec
    if dd_num > 0 and has_preds and anchor == _snap(dd_num):
        return {'type': 'DATA_DATE', 'date': data_date}
    return None


# LE (level of effort, v2.10.21; its actual dates, round 4, v2.10.22; the links
# rounds 5 and 6 measured, v2.10.23) — the dates P6 gives a level of effort,
# after the hours pass and on its instants. The network leaves every TT_LOE out
# (v2.9.42 PAIRED FIX), so a level of effort never drives the critical path or the project
# finish; P6 derives its dates from the activities it is linked to:
#   actual dates  (round 4) P6 sets them itself at the F9 from the progress
#           of the network work it is linked to, whatever the file says: under
#           way from the earliest of its SS predecessors' actual starts and its
#           completed FS predecessors' actual finishes, each lag walked on
#           (no lag: that instant), when that falls by the data date;
#           finished once every finish link is dated, at the latest of them,
#           never before its start and by the data date (f9_actuals); with
#           no link that starts it, or handed in finished, the dates it is
#           handed stand;
#   no successor  (round 6) with no successor link of any kind (to network
#           work, another level of effort or a WBS summary, finished or not)
#           and its finish on its links to network work by the data date, P6
#           finishes it at the F9: actual finish the data date, actual start
#           from its links or as handed, else the data date (actual_from 'no
#           successor'). P6 decides this before it reads links from other
#           levels of effort: a later finish from one of them leaves it under
#           way, its late start at the data date and no late finish stored
#           (P6 probe LPL3);
#   start   the earliest of its predecessors' SS (their start) and FS (their
#           finish) bounds, lag walked on, and (round 5) of its SS successors'
#           starts and SF successors' finishes, lag walked back; at the next
#           opening of its own calendar and never before the data date; work
#           under way restarts at the data date;
#   finish  the latest of its successors' FF (their finish) and FS (their
#           start) bounds, lag walked back, and of its FF predecessors'
#           finishes and (round 5) SF predecessors' starts, lag walked on; at
#           the close of its own calendar and never before its start (no bound
#           at all: the finish is the start);
#   late finish  the same bounds on the late dates (an FS successor under way
#           read at its actual start); with none, the latest late finish of the
#           network;
#   late start  (round 2) the earliest of its predecessors' late bounds (SS:
#           their late start; FS: their late finish), lag walked on, and (round
#           5) of its SS successors' late starts and SF successors' late
#           finishes, lag walked back, at the next opening of its own calendar
#           and never after its late finish; with none, its late finish. A
#           completed predecessor lends the late date P6 gives completed work
#           (done_late, less the lag remaining at the data date), or on an FS its
#           actual finish unless it is a start milestone; under progress
#           override, nothing, and (round 3) a predecessor under way lends no SS
#           bound to an LOE under way;
#   another level of effort  (round 5) a link between two is followed in the
#           order P6 dates them, the one before first: it lends its early dates
#           to the start and finish of the one after (FS, SS, FF, SF as above),
#           and the one after lends its late dates to the late finish and late
#           start of the one before; the one before lends nothing to the late
#           start of the one after (P6 probe LPL2). Row order does not matter;
#   total float  by the float type: finish float under FT_FF and FT_Start,
#           start float under FT_SS, the smaller under FT_Min (round 3: finish
#           float for one under way under progress override); critical at or
#           below zero.
# Measured on every project P6 last scheduled in the local P6 database that
# carries a level of effort (390 projects, 892 unfinished LOE), through the
# update correction: 887 of 892 on start, finish, late start, late finish and
# total float together, to the minute; the five others are generated stress
# projects whose resource dependent work P6's F9 resized. On the input P6
# scheduled from (held-out sets H8 to H30) every LOE takes the status and
# actual dates P6 gave it at the F9 (278 of 278) and all 271 unfinished LOE
# match on all five. On 44 synthetic P6 probe projects built for the links and
# shapes above (rounds 5 and 6, P6 Professional 23.12.1, 28 and 29-Nov-2026)
# every activity matches P6. Not measured: an SS or SF out of a level of effort
# to work already started, an SF into it from work already started, a link
# from another level of effort that is under way, and a level of effort with
# no successor whose start or finish comes only from another level of effort.
# A lag in days is first converted to hours on the predecessor's calendar, as
# the hours pass converts it. A link that is not followed is named in
# links_not_followed with the reason: the other end is a WBS summary, a level
# of effort that is not dated, outside the network or not an activity handed
# in; the two levels of effort it
# joins are linked in a loop; the level of effort finished at the data date
# before the link was read; the type has no measured rule; or the other end
# carries no date. A level of effort whose code another activity also carries
# is not dated, and a WARN names it. JS paired site: _levelOfEffortPass (whose
# getLevelOfEffort(), LF, v2.10.23, hands back the rows and links parseXER
# leaves out of an XER).
def _level_of_effort_pass(activities, relationships, nodes, hours, *, data_date, cal_map, project_calendar,
                          relationship_lag_calendar, alerts=None, float_type='FT_FF',
                          schedule_mode='retained_logic'):
    loe = {}
    seen = {}
    for a in activities or []:
        if not a:
            continue
        code = str(a.get('code') or '').strip()
        if code:
            seen[code] = seen.get(code, 0) + 1
        tt = a.get('task_type')
        if tt is None:
            tt = a.get('taskType')
        if code and str(tt or '').strip() == 'TT_LOE':
            loe[code] = a
    shared = sorted(c for c in loe if seen.get(c, 0) > 1)
    for c in shared:
        del loe[c]
    if shared and alerts is not None:
        alerts.append({
            'severity': 'WARN', 'context': 'loe-code-not-unique',
            'message': ('Level of effort ' + ', '.join(shared) + (' carries a code' if len(shared) == 1 else
                        ' carry codes') + ' that another activity also carries, so its relationships cannot be '
                        'told apart: not dated (result.level_of_effort).'),
        })
    if not loe:
        return {'applied': False, 'reason': 'no level of effort', 'activities': {}}
    if not (hours or {}).get('applied'):
        return {'applied': False,
                'reason': 'the level of effort dates come from the hours pass, which did not run (%s)'
                          % ((hours or {}).get('reason') or 'unknown'),
                'activities': {}}
    cm = _hours_sibling('cpm_minutes')
    cals = {}

    def cal_of(cid):
        key = cid if cid else project_calendar
        if key not in cals:
            cals[key] = cm.WorkCalendar((cal_map or {}).get(key) or (cal_map or {}).get(project_calendar) or {})
        return cals[key]

    def hpd_of(cid):
        h = _hours_float(((cal_map or {}).get(cid or project_calendar) or {}).get('hours_per_day'))
        return h if h and h > 0 else 8.0

    # LF (v2.10.23) - each network activity's own row. A level of effort or a WBS summary is never in the network,
    # though its row may carry a network activity's code (a file of several projects): read as that activity, it lent
    # its own dates and calendar.
    by_code = {}
    for a in activities or []:
        if not a:
            continue
        tt = a.get('task_type')
        if tt is None:
            tt = a.get('taskType')
        if str(tt or '').strip() in ('TT_LOE', 'TT_WBS'):
            continue
        if str(a.get('code') or '').strip() in nodes:
            by_code[str(a.get('code')).strip()] = a

    def ends(code):
        """(start, finish, late start, late finish) instants of a network activity as a level of effort reads it:
        a started one's late start is its actual start, as its start is (LE round 2: P6's late finish of a level
        of effort whose FS successor is under way is that successor's actual start, 4 of 4)."""
        n, a = nodes[code], by_code.get(code) or {}
        a_s, a_f = cm.parse_instant(a.get('actual_start') or None), cm.parse_instant(a.get('actual_finish') or None)
        if n.get('is_complete'):
            return a_s, a_f, a_s, a_f
        s = a_s if a_s is not None else cm.parse_instant(n.get('early_start_dt'))
        return (s, cm.parse_instant(n.get('early_finish_dt')),
                a_s if a_s is not None else cm.parse_instant(n.get('late_start_dt')),
                cm.parse_instant(n.get('late_finish_dt')))

    # LE round 2: the late date P6 gives a COMPLETED network activity (it stores one, late start = late
    # finish): the earliest late date of its network successors, an FS / SS successor's late start and an
    # FF / SF successor's late finish, a completed successor's own late date; with no network successor the
    # latest late finish of the network. LE round 3: less the lag REMAINING at the data date, the link's lag
    # less the working time on the lag calendar from the activity's actual finish (FS, FF) or actual start
    # (SS, SF) to the data date, walked back on the lag calendar; a lag the data date has used up takes
    # nothing off (round 2's "no lag" fitted 33,284 of 33,605 with successors because almost every lag out
    # of completed work has elapsed; every one of the 321 others carries a lag). Under progress override P6
    # leaves a completed activity's late dates blank (every one, in 86 of 86 such projects; under retained
    # logic it dates them in 277 of 277), so there a completed predecessor bounds nothing (None).
    succ_of = {}
    for r in relationships or []:
        fc, tc = str(r.get('from_code') or '').strip(), str(r.get('to_code') or '').strip()
        if fc in nodes and tc in nodes and fc != tc:
            succ_of.setdefault(fc, []).append((tc, str(r.get('type') or 'FS').upper().replace('PR_', ''), r))
    done_memo = {}

    def done_late(code, seen=None):
        if schedule_mode == 'progress_override':
            return None
        if code in done_memo:
            return done_memo[code]
        seen = set() if seen is None else seen
        if code in seen:
            return None
        seen.add(code)
        b = []
        a = by_code.get(code) or {}
        cid = a.get('clndr_id') or project_calendar
        for sc, rt, r in succ_of.get(code, ()):
            sn = nodes[sc]
            if sn.get('is_complete'):
                v = done_late(sc, seen)
            else:
                v = cm.parse_instant(sn.get('late_start_dt') if rt in ('FS', 'SS') else sn.get('late_finish_dt'))
            if v is None:
                continue
            m = lag_minutes(r, cid)
            if m:
                c = lag_cal(cid, (by_code.get(sc) or {}).get('clndr_id') or project_calendar)
                at = cm.parse_instant((a.get('actual_finish') if rt in ('FS', 'FF') else a.get('actual_start')) or None)
                el = c.between(at, dd) if at is not None and dd is not None and dd > at else 0
                if m > el:
                    v = walk_back(v, m - el, c)
            b.append(v)
        done_memo[code] = min(b) if b else net_lf
        return done_memo[code]

    lag_mode = _HOURS_LAG_CAL.get(str(relationship_lag_calendar or 'successor').strip(), 'successor')
    day24 = cm.WorkCalendar({'raw': '', 'work_days': [0, 1, 2, 3, 4, 5, 6], 'hours_per_day': 24})

    def lag_cal(pred_cid, succ_cid):
        if lag_mode == '24h':
            return day24
        if lag_mode == 'project':
            return cal_of(project_calendar)
        return cal_of(pred_cid if lag_mode == 'predecessor' else succ_cid)

    def lag_minutes(r, cid):
        h = _hours_float(r.get('lag_hours'))
        if h is None:
            h = (_hours_float(r.get('lag_days')) or 0.0) * hpd_of(cid)
        return int(round(h * 60))

    def walk_on(t, m, c):
        return t if not m else c.add(c.next_work(t), m)

    def walk_back(t, m, c):
        return t if not m else c.sub(c.prev_work_end(t), m)

    net_lf = [cm.parse_instant(n.get('late_finish_dt')) for n in nodes.values() if not n.get('is_complete')]
    net_lf = max([x for x in net_lf if x is not None], default=None)
    dd = cm.parse_instant(data_date)

    def f9_actuals(code, cid):
        """LE round 4 (28-Nov-2026): the actual dates P6 sets on a level of effort itself at the F9, from the
        progress of the work it is linked to, whatever the file it was handed says. Under way from the earliest of
        its SS predecessors' actual starts and its completed FS predecessors' actual finishes, each lag walked on
        the lag calendar (no lag: that instant itself), when that falls by the data date; finished, once every
        finish link has its date, at the latest of its completed FF predecessors' actual finishes (lag walked
        on), its FS successors' actual starts and its completed FF successors' actual finishes (lag walked back),
        never before its start and by the data date. A level of effort no link starts keeps the dates it is
        handed. Held-out sets H8 to H30, on the case files P6 scheduled from: 278 of 278 on status, actual start
        and actual finish against P6's (validation/held-out/loe-actuals.json in the engine repository).
        (start, finish) instants, None where the links set none. JS paired site: f9Actuals."""
        st, fi, waiting = [], [], 0
        for r in relationships or []:
            fc, tc = str(r.get('from_code') or '').strip(), str(r.get('to_code') or '').strip()
            if code not in (fc, tc) or fc == tc:
                continue
            other = fc if tc == code else tc
            if other not in nodes:
                continue
            rt = str(r.get('type') or 'FS').upper().replace('PR_', '')
            oa = by_code.get(other) or {}
            o_cid = oa.get('clndr_id') or project_calendar
            o_s = cm.parse_instant(oa.get('actual_start') or None)
            o_f = cm.parse_instant(oa.get('actual_finish') or None) if nodes[other].get('is_complete') else None
            if tc == code:
                c, m = lag_cal(o_cid, cid), lag_minutes(r, o_cid)
                if rt == 'SS':
                    if o_s is not None:
                        st.append(walk_on(o_s, m, c))
                elif rt == 'FS':
                    if o_f is not None:
                        st.append(walk_on(o_f, m, c))
                elif rt == 'FF':
                    if o_f is not None:
                        fi.append(walk_on(o_f, m, c))
                    else:
                        waiting += 1
            else:
                c, m = lag_cal(cid, o_cid), lag_minutes(r, cid)
                if rt == 'FS':
                    if o_s is not None:
                        fi.append(walk_back(o_s, m, c))
                    else:
                        waiting += 1
                elif rt == 'FF':
                    if o_f is not None:
                        fi.append(walk_back(o_f, m, c))
                    else:
                        waiting += 1
        if dd is None or not st:
            return None, None
        s = min(st)
        if s > dd:
            return None, None
        if waiting or not fi:
            return s, None
        f = max(max(fi), s)
        return s, (None if f > dd else f)

    types = ('SS', 'FS', 'FF', 'SF')
    # each level of effort's links in file order, as (link, from, to, other end, type); and which of them has a
    # successor of any kind (LE round 6: one that is a level of effort, a WBS summary or finished work counts)
    links_of = {c: [] for c in loe}
    has_succ = set()
    for r in relationships or []:
        if not r:
            continue
        fc, tc = str(r.get('from_code') or '').strip(), str(r.get('to_code') or '').strip()
        if fc == tc:
            continue
        rt = str(r.get('type') or 'FS').upper().replace('PR_', '')
        if fc in loe:
            links_of[fc].append((r, fc, tc, tc, rt))
            has_succ.add(fc)
        if tc in loe:
            links_of[tc].append((r, fc, tc, fc, rt))
    # why a link to an end outside the network, and not a dated level of effort, is not followed (the first row
    # that carries the code says)
    row_type = {}
    for a in activities or []:
        if not a:
            continue
        c = str(a.get('code') or '').strip()
        tt = a.get('task_type')
        if tt is None:
            tt = a.get('taskType')
        if c and c not in row_type:
            row_type[c] = str(tt or '').strip()

    def outside(other):
        if other not in row_type:
            return 'the other end is not an activity handed in'
        t = row_type[other]
        if t == 'TT_WBS':
            return 'the other end is a WBS summary'
        if t == 'TT_LOE':
            return 'the other end is a level of effort that is not dated'
        return 'the other end is not in the network'

    # LE round 5, rule 5: P6 dates a level of effort after the levels of effort before it (its predecessors among
    # them), so each is dated in that order; ones linked in a loop come last, in file order
    order = []
    indeg = {c: 0 for c in loe}
    nxt = {c: [] for c in loe}
    for c, ls_ in links_of.items():
        for _r, fc, _tc, other, _rt in ls_:
            if fc == c and other in loe and other not in nodes:
                nxt[c].append(other)
                indeg[other] += 1
    q = [c for c in loe if indeg[c] == 0]
    i = 0
    while i < len(q):
        order.append(q[i])
        for t in nxt[q[i]]:
            indeg[t] -= 1
            if indeg[t] == 0:
                q.append(t)
        i += 1
    placed = set(order)
    order.extend(c for c in loe if c not in placed)
    no_type = 'no measured P6 rule dates a level of effort through this type'
    loop = 'the levels of effort it joins are linked in a loop'
    fmt = cm.format_instant
    state = {}
    # the early dates, in that order
    for code in order:
        a = loe[code]
        cid = a.get('clndr_id') or project_calendar
        cal = cal_of(cid)
        a_s, a_f = cm.parse_instant(a.get('actual_start') or None), cm.parse_instant(a.get('actual_finish') or None)
        rec = {'code': code, 'clndr_id': cid, 'actual_start': a.get('actual_start') or None,
               'actual_finish': a.get('actual_finish') or None, 'actual_from': 'as handed',
               'handed_actual_start': a.get('actual_start') or None,
               'handed_actual_finish': a.get('actual_finish') or None, 'late_start_dt': None,
               'links_not_followed': []}
        # a level of effort handed in finished keeps its dates: on 171 of the 453 finished LOE in P6's
        # database the links would not give its status or dates (links and neighbours changed after it
        # finished), which fits P6 leaving finished work alone; P6 probes LPF1 to LPF3 confirm it
        f9_s, f9_f = f9_actuals(code, cid) if a_f is None else (None, None)
        if f9_s is not None:
            # the links set both dates, as P6 does (a handed start moves: 30 held-out LOE under way in the
            # case file had theirs moved)
            a_s, a_f = f9_s, f9_f
            rec.update({'actual_from': 'links', 'actual_start': fmt(a_s),
                        'actual_finish': fmt(a_f) if a_f is not None else None})
        if a_f is not None:
            rec.update({'status': 'complete', 'early_start_dt': fmt(a_s) if a_s is not None else None,
                        'early_finish_dt': fmt(a_f), 'late_finish_dt': fmt(a_f),
                        'tf_hours': None, 'tf_working_days': None, 'critical': False})
            state[code] = {'cid': cid, 'rec': rec, 'done': True, 'late': True, 's': a_s, 'f': a_f, 'ls': a_s,
                           'lf': a_f}
            continue
        starts, fins, lfins, lstarts, loe_starts, loe_fins = [], [], [], [], [], []
        for r, fc, tc, other, rt in links_of[code]:
            if other not in nodes:
                if other not in loe:
                    rec['links_not_followed'].append({'from_code': fc, 'to_code': tc, 'type': rt,
                                                      'reason': outside(other)})
                    continue
                if tc != code:      # a level of effort after it lends its late dates, below
                    continue
                # LE round 5, rule 5 (LPL1 to LPL4): a level of effort before it bounds its start (SS: its start;
                # FS: its finish) or its finish (FF: its finish; SF: its start), lag walked on
                o = state.get(other)
                why = None
                if rt not in types:
                    why = no_type
                elif o is None:
                    why = loop
                else:
                    at = o['s'] if rt in ('SS', 'SF') else o['f']
                    if at is None:
                        why = 'the other end carries no date'
                    else:
                        (loe_starts if rt in ('SS', 'FS') else loe_fins).append(
                            (fc, tc, rt, walk_on(at, lag_minutes(r, o['cid']), lag_cal(o['cid'], cid))))
                if why is not None:
                    rec['links_not_followed'].append({'from_code': fc, 'to_code': tc, 'type': rt, 'reason': why})
                continue
            o_cid = (by_code.get(other) or {}).get('clndr_id') or project_calendar
            s, f, ls, lf = ends(other)
            why = None
            if tc == code:      # other -> LOE; a lag in days converts on the predecessor's calendar
                c = lag_cal(o_cid, cid)
                m = lag_minutes(r, o_cid)
                if rt == 'SS' or rt == 'FS':
                    at = s if rt == 'SS' else f
                    if at is None:
                        why = 'the other end carries no date'
                    else:
                        starts.append(walk_on(at, m, c))
                        # its late start's bound (LE round 2): an SS predecessor's late start, an FS one's late
                        # finish; a completed one's late date (done_late), but its ACTUAL finish on an FS from
                        # completed work that is not a start milestone
                        on = nodes[other]
                        if on.get('is_complete'):
                            ttype = str((by_code.get(other) or {}).get('task_type') or '').strip()
                            lat = done_late(other) if (rt == 'SS' or ttype == 'TT_Mile') else f
                        elif (schedule_mode == 'progress_override' and a_s is not None and rt == 'SS'
                              and (by_code.get(other) or {}).get('actual_start')):
                            # LE round 3: under progress override, work under way lends no SS bound to a level
                            # of effort under way (P6 database: 18 of 18 such LOE carry their late finish)
                            lat = None
                        else:
                            lat = cm.parse_instant(on.get('late_start_dt') if rt == 'SS' else on.get('late_finish_dt'))
                        if lat is not None:
                            lstarts.append(walk_on(lat, m, c))
                elif rt == 'FF' or rt == 'SF':
                    # LE round 5, rule 4 (LPS3, LPS4): an SF bounds its finish by the predecessor's start and its
                    # late finish by its late start, as an FF does by the predecessor's finish and late finish
                    at, late = (f, lf) if rt == 'FF' else (s, ls)
                    if at is None:
                        why = 'the other end carries no date'
                    else:
                        fins.append(walk_on(at, m, c))
                        if late is not None:
                            lfins.append(walk_on(late, m, c))
                else:
                    why = no_type
            else:               # LOE -> other
                c = lag_cal(cid, o_cid)
                m = lag_minutes(r, cid)
                if rt == 'FF' or rt == 'FS':
                    at, late = (f, lf) if rt == 'FF' else (s, ls)
                    if at is None:
                        why = 'the other end carries no date'
                    else:
                        fins.append(walk_back(at, m, c))
                        if late is not None:
                            lfins.append(walk_back(late, m, c))
                elif rt == 'SS' or rt == 'SF':
                    # LE round 5, rules 2 and 3 (LPS1, LPS1B, LPS2, LPS5, LPS5B, LPS6): an SS out of it bounds its
                    # start by the successor's start and its late start by the successor's late start; an SF, by
                    # the successor's finish and late finish; lag walked back. With no predecessor the successor
                    # sets the start, not the data date.
                    at, late = (s, ls) if rt == 'SS' else (f, lf)
                    if at is None:
                        why = 'the other end carries no date'
                    else:
                        starts.append(walk_back(at, m, c))
                        if late is not None:
                            lstarts.append(walk_back(late, m, c))
                else:
                    why = no_type
            if why is not None:
                rec['links_not_followed'].append({'from_code': fc, 'to_code': tc, 'type': rt, 'reason': why})
        floor = cal.next_work(dd)

        def start_at(xs, a_s=a_s, floor=floor, cal=cal):
            if a_s is not None:
                return floor
            return max(cal.next_work(min(xs)), floor) if xs else floor

        def finish_at(e, xs, cal=cal):
            return max(e, cal.prev_work_end(max(xs))) if xs else e

        es = start_at(starts)
        ef = finish_at(es, fins)
        pinned = False
        if code not in has_succ and dd is not None and ef <= dd and (a_s is None or a_s <= dd):
            # LE round 6, rule 8 (LQN1 to LQN16, LPN1): with no successor and its finish on its links to network
            # work by the data date, P6 finishes it at the F9: actual finish the data date, actual start from its
            # links or as handed, else the data date
            if a_s is None:
                a_s = dd
            for fc, tc, rt, _x in loe_starts:
                rec['links_not_followed'].append({
                    'from_code': fc, 'to_code': tc, 'type': rt,
                    'reason': ('it has no successor and finished at the data date on its links to network work, '
                               'which P6 reads first')})
            f = finish_at(dd, [x[3] for x in loe_fins])
            if f <= dd:
                rec.update({'actual_from': 'no successor', 'actual_start': fmt(a_s), 'actual_finish': fmt(dd),
                            'status': 'complete', 'early_start_dt': fmt(a_s), 'early_finish_dt': fmt(dd),
                            'late_finish_dt': fmt(dd), 'tf_hours': None, 'tf_working_days': None, 'critical': False})
                state[code] = {'cid': cid, 'rec': rec, 'done': True, 'late': True, 's': a_s, 'f': dd, 'ls': a_s,
                               'lf': dd}
                continue
            # rule 9 (LPL3): a later finish from a level of effort before it reopens it, under way, its late
            # dates left at the data date
            rec.update({'actual_from': 'no successor', 'actual_start': fmt(a_s)})
            es = floor
            ef = max(es, f)
            pinned = True
        else:
            es = start_at(starts + [x[3] for x in loe_starts])
            ef = finish_at(es, fins + [x[3] for x in loe_fins])
        state[code] = {'cid': cid, 'cal': cal, 'rec': rec, 'done': False, 'late': False, 'a_s': a_s, 'es': es,
                       'ef': ef, 's': a_s if a_s is not None else es, 'f': ef, 'lstarts': lstarts, 'lfins': lfins,
                       'pinned': pinned, 'ls': None, 'lf': None}
    # the late dates, in the reverse order: a level of effort after it lends its late dates (FS: its late start;
    # FF: its late finish) to its late finish, and (SS, SF) to its late start; one before it lends nothing to its
    # late start (LPL2)
    for code in reversed(order):
        x = state[code]
        if x['done']:
            continue
        cal, rec, cid, es, ef = x['cal'], x['rec'], x['cid'], x['es'], x['ef']
        if x['pinned']:
            lf = ls = dd
        else:
            lstarts, lfins = list(x['lstarts']), list(x['lfins'])
            for r, fc, tc, other, rt in links_of[code]:
                if fc != code or other in nodes or other not in loe:
                    continue
                o = state[other]
                why = None
                if rt not in types:
                    why = no_type
                elif not o['late']:
                    why = loop
                else:
                    at = o['ls'] if rt in ('FS', 'SS') else o['lf']
                    if at is not None:
                        (lfins if rt in ('FS', 'FF') else lstarts).append(
                            walk_back(at, lag_minutes(r, cid), lag_cal(cid, o['cid'])))
                if why is not None:
                    rec['links_not_followed'].append({'from_code': fc, 'to_code': tc, 'type': rt, 'reason': why})
            lf = cal.prev_work_end(max(lfins)) if lfins else net_lf
            # late start (LE round 2): the earliest late bound at the next opening of its own calendar, never after
            # its late finish; with none, its late finish. P6 database: 884 of 892 unfinished LOE on P6's stored
            # dates (430 of 430 not started).
            ls = None
            if lf is not None:
                ls = min(cal.next_work(min(lstarts)), lf) if lstarts else lf
        tf_fin = None if lf is None else (cal.between(ef, lf) if lf >= ef else -cal.between(lf, ef))
        tf_start = None if ls is None else (cal.between(es, ls) if ls >= es else -cal.between(ls, es))
        # P6's total float of a level of effort by the project's float type (LE round 2, P6 database, every
        # unfinished LOE on its own stored dates): finish float under FT_FF (753 of 753) and FT_Start (49 of
        # 49), start float under FT_SS (4 of 4), the smaller of the two under FT_Min (85 of 86). LE round 3:
        # under FT_Min, a level of effort under way carries the smaller under retained logic (11 of 11 where
        # start float is the smaller) and its finish float under progress override (15 of 15; H22-10 A1180,
        # the one of them whose start float is the smaller, decides it).
        if float_type == 'FT_SS':
            tf_min = tf_start
        elif float_type == 'FT_Min' and not (schedule_mode == 'progress_override' and x['a_s'] is not None):
            tf_min = None if tf_fin is None or tf_start is None else min(tf_fin, tf_start)
        else:
            tf_min = tf_fin
        # rule 9 (LPL3): P6 stores no late finish on one it reopened, as on finished work; its remaining late
        # finish, the data date, gives the float
        rec.update({'status': 'started' if x['a_s'] is not None else 'not_started',
                    'early_start_dt': fmt(es), 'early_finish_dt': fmt(ef),
                    'late_start_dt': fmt(ls) if ls is not None else None,
                    'late_finish_dt': None if x['pinned'] or lf is None else fmt(lf),
                    'remaining_hours': round(cal.between(es, ef) / 60.0, 4),
                    'tf_hours': None if tf_min is None else round(tf_min / 60.0, 4),
                    'tf_working_days': None if tf_min is None else _hours_working_days(tf_min, hpd_of(cid)),
                    'critical': tf_min is not None and tf_min <= 0})
        # as a network activity is read: one under way at its actual start
        x['late'] = True
        x['ls'] = x['a_s'] if x['a_s'] is not None else ls
        x['lf'] = lf
    out = {code: state[code]['rec'] for code in loe}
    return {'applied': True, 'activities': out, 'float_type': float_type}


def compute_cpm(activities, relationships, data_date='', cal_map=None,
                project_calendar='', schedule_mode='retained_logic',
                relationship_lag_calendar='successor',
                float_type='FT_FF', ss_lag_from='early_start',
                project_finish='', use_expected_finish=False,
                use_external_dates=True, open_critical=False, multiple_float_paths=False,
                float_path_end=None):
    """Run forward + backward CPM pass on a canonical network.

    Args:
        activities: list of dicts. Required: ``code`` (str), ``duration_days`` (float).
            Optional: ``name``, ``actual_start``, ``actual_finish`` (YYYY-MM-DD),
            ``early_start``, ``early_finish``, ``is_complete`` (bool),
            ``clndr_id`` - P6 calendar id used for duration arithmetic; if
            missing, 7-day ordinal fallback is used with an ALERT logged.
            ``resume_date`` - P6 TASK.resume_date as written ('YYYY-MM-DD
            HH:MM'); under retained logic no work on a started or completed
            activity that also carries ``suspend_date`` (P6
            TASK.suspend_date) is scheduled before it (v2.9.49). Without a
            suspend date it is not applied and a WARN names it.
        relationships: list of dicts. Required: ``from_code``, ``to_code``,
            ``type`` (FS/SS/FF/SF), ``lag_days`` (float). Lag is scheduled on
            the calendar named by ``relationship_lag_calendar``
            (P6 SCHEDOPTIONS.sched_calendar_on_relationship_lag).
        relationship_lag_calendar: 'predecessor' | 'successor'. Default
            'successor' — NOT the P6 setting, which is rcal_Predecessor in
            191 of 195 real exports. 'predecessor' was measured against
            P6's own stored dates on six real multi-calendar exports and
            regressed (a 2,918-activity export fell es 0.96642->0.91090,
            tf 0.82625->0.74195; a 1,168-activity export fell
            tf 0.36216->0.15240), so the measured-better walk is the
            default and the setting is exposed rather than assumed.
            rcal_ProjDefault / rcal_Project and rcal_24Hour: the hours pass
            walks each lag on the project calendar (``project_calendar``) or
            a 24-hour, seven-day calendar, as P6 does (P6 probes h1s-fj and
            h1s-f24); the whole-day pass walks it on the successor's
            calendar, and the lag-calendar-mode-unsupported ALERT says which
            figures that leaves where (LA, 13-Oct-2026).
        data_date: YYYY-MM-DD string used as the floor for un-started activities.
        cal_map: dict ``{clndr_id: calendar_info}``.
        project_finish: P6 PROJECT.plan_end_date (Must Finish By) as written
            ('YYYY-MM-DD HH:MM', or a bare date = the opening of that day).
            When set, every late date is seeded from it on each activity's
            own calendar instead of from the early finish (v2.9.49); the
            reported project finish stays the early finish.
        open_critical: P6 SCHEDOPTIONS sched_open_critical_flag ("Make
            open-ended activities critical"). When True, unfinished work with
            no successor takes no later finish than its own early finish, so
            its total float is at most 0; its free float is unchanged (OC,
            v2.10.11). Under retained logic completed work with no successor
            is an open end too and hands back the date it carries; a successor
            that is level of effort or a WBS summary (a relationship to one,
            or the activity's successors_left_out count) makes work not
            open-ended. Default False, as P6's is.
        multiple_float_paths: P6 SCHEDOPTIONS enable_multiple_longest_path_calc
            ("Calculate multiple float paths"; True or 'Y'). When on, P6
            prints the free float of As Late As Possible work as it stands
            and FZ does not zero it (FP, 19-Oct-2026). Default False, as P6's
            is.
        float_path_end: the code of the activity those float paths end at,
            set in P6's Schedule Options (SCHEDOPTIONS
            key_activity_for_multiple_longest_paths). Under it, As Late As
            Possible work that is neither that activity nor leads into it
            holds no free float, as with the option off (FK, 20-Oct-2026).
            None, or a code that is not an activity of the network, changes
            nothing.
        use_expected_finish: P6 SCHEDOPTIONS sched_use_expect_end_flag
            ("Use Expected Finish Dates"). When True, an unfinished activity
            carrying ``expected_finish`` (P6 TASK.expect_end_date as written,
            'YYYY-MM-DD HH:MM') has its remaining duration re-sized so its
            remaining work ends there (v2.9.52; see _expected_finish_num).
            An activity carrying ``resource_assignments`` (the count of its P6
            TASKRSRC rows) keeps its remaining duration instead when the
            expected finish leaves it no working time (v2.9.53; see
            _expected_finish_leaves_work). Default False: the expected finish
            is ignored, as P6 does with the option off.
        use_external_dates: P6 SCHEDOPTIONS sched_outer_depend_type: True
            (SD_Both, P6's default and every real export's value) applies
            each activity's ``external_early_start`` (P6
            TASK.external_early_start_date) as a floor on its early start, or
            on a started activity's restart, and ``external_late_finish``
            (TASK.external_late_end_date) as a cap on its late finish
            (v2.9.57; see _external_early_start_num). False (SD_None, "Ignore
            relationships to and from other projects") ignores both.

    Returns:
        dict with ``nodes``, ``project_finish``, ``project_finish_num``,
        ``critical_codes``, ``topo_order``, ``alerts``.

    Raises:
        ValueError: if the network contains a cycle.
    """
    # v2.9.44 — the data date is an INSTANT too: 'YYYY-MM-DD 17:00' (the close
    # of that day) floors remaining work on the NEXT day, exactly as P6 does;
    # a date-only or morning value is the opening of that day, unchanged.
    dd_num = _instant_of(data_date) if data_date else 0
    cal_map = cal_map or {}
    alerts = _AlertList()
    loe_checks = []
    # FP (19-Oct-2026) — "Calculate multiple float paths": True or 'Y', as the
    # JS engine reads opts.multipleFloatPaths
    _multiple_float_paths = multiple_float_paths is True or multiple_float_paths == 'Y'
    # FK (20-Oct-2026) — the activity "Calculate multiple float paths" ends at
    # (see the FZ block); the JS engine reads opts.floatPathEnd
    _fp_end_code = '' if float_path_end is None else str(float_path_end).strip()
    # B4 (P6 alignment wave 2026-08-11): both P6 scheduling modes
    # implemented. retained_logic (default; capture 9b748cc case 10):
    # remaining work restarts at max(data date, driving pred logic).
    # progress_override: restarts at the data date. Unknown values ALERT
    # and fall back to retained_logic. JS paired site: _scheduleMode block.
    if schedule_mode not in ('retained_logic', 'progress_override'):
        alerts.append({
            'severity': 'ALERT',
            'context': 'unknown-schedule-mode',
            'message': 'schedule_mode=%r is not a P6 scheduling mode '
                       '(retained_logic | progress_override). Computation '
                       'proceeded under retained_logic.' % (schedule_mode,),
        })
        schedule_mode = 'retained_logic'

    # v2.9.12 T2.16 — emit WARN when a calendar's work_days is empty or
    # invalid (all entries outside 0..6). Mirror JS _preResolveCalendars.
    # The downstream add_work_days/subtract_work_days helpers fall back to
    # MonFri silently; this surfaces the substitution.
    for _cal_key, _cal_info in (cal_map or {}).items():
        if not _cal_info:
            continue
        _wd_raw = _cal_info.get('work_days') if isinstance(_cal_info, dict) else None
        if _wd_raw is None:
            continue
        if not isinstance(_wd_raw, list):
            continue
        _wd_valid = [d for d in _wd_raw if isinstance(d, int) and 0 <= d <= 6]
        if len(_wd_raw) > 0 and len(_wd_valid) == 0:
            alerts.append({
                'severity': 'WARN',
                'context': 'invalid-calendar-falling-back',
                'message': (
                    f'Calendar {_cal_key!r} has work_days={_wd_raw!r} with no '
                    'valid P6 weekday indices (0=Sun..6=Sat); falling back to '
                    'MonFri [1,2,3,4,5]. Verify the cal_map entry against the '
                    'P6 source schedule.'
                ),
            })
        elif len(_wd_raw) == 0:
            alerts.append({
                'severity': 'WARN',
                'context': 'invalid-calendar-falling-back',
                'message': (
                    f'Calendar {_cal_key!r} has empty work_days; falling back '
                    'to MonFri [1,2,3,4,5]. Verify the cal_map entry against '
                    'the P6 source schedule.'
                ),
            })

    nodes = {}
    # v2.9.42 PAIRED FIX — TT_LOE / TT_WBS activities excluded from the network.
    # Mirrors cpm-engine.js Section C `excludedByTaskType`.
    excluded_by_task_type = []
    # OC (v2.10.11) — the work with a successor left out of the network:
    # linked here to an excluded activity, or carrying the converter's count of
    # such links (successors_left_out). P6 counts a successor that is level of
    # effort or a WBS summary when it decides whether work is open-ended, though
    # neither bounds it (ZZ-CPP-OER / -OEP / -OEL E2, E2B, E2C, E3). JS paired
    # site: _ocLinked.
    _oc_linked = set()
    # v2.10.12 — the JS engine's activity-level input alerts, raised here too
    # (empty-schedule, activity-null, activity-missing-code, and below
    # activity-name-control-chars, activity-code-trimmed and
    # duplicate-activity-code), and the code trimmed as the JS engine trims
    # it: until then this loop skipped a null or code-less activity silently
    # and kept a padded code, so a relationship naming the trimmed code
    # dangled here and not in the JS engine. JS paired site: the node loop of
    # computeCPM.
    if len(activities) == 0:
        alerts.append({
            'severity': 'WARN',
            'context': 'empty-schedule',
            'message': ('compute_cpm called with zero activities. Result will have empty nodes, '
                        'topo_order and critical_codes and project_finish_num=0. Verify the activity '
                        'list was actually populated upstream.'),
        })
    for _activity_idx, a in enumerate(activities):
        if a is None:
            alerts.append({
                'severity': 'WARN',
                'context': 'activity-null',
                'message': 'activities[%d] is null/undefined; skipped.' % _activity_idx,
            })
            continue
        code_raw = a.get('code', '') or ''
        code = str(code_raw).strip()
        if not code:
            alerts.append({
                'severity': 'ALERT',
                'context': 'activity-missing-code',
                'message': ('activities[%d] has missing/empty code; activity skipped. Verify the '
                            'upstream parser preserved task_code.' % _activity_idx),
            })
            continue
        # v2.9.42 PAIRED FIX — task-type exclusion. Section C had no task_type
        # handling at all, so a level-of-effort bar could drive the critical
        # path and set the project finish date. Measured on the JS port: a
        # 60-day TT_LOE hung off A by SS+0 and feeding B by FS became the SOLE
        # critical path and set project_finish to 2026-04-02, with zero alerts.
        # P6 DERIVES an LOE's dates from its predecessors and successors and a
        # WBS-summary's dates from its children; neither drives logic and
        # neither appears on the longest path. Every excluded activity is
        # enumerated — no truncation, no top-N.
        _tt_raw = a.get('task_type')
        if _tt_raw is None:
            _tt_raw = a.get('taskType')
        _tt = str(_tt_raw).strip() if _tt_raw else ''
        if _tt in ('TT_LOE', 'TT_WBS'):
            excluded_by_task_type.append({
                'code': code,
                'task_type': _tt,
                'reason': 'level-of-effort' if _tt == 'TT_LOE' else 'wbs-summary',
            })
            alerts.append({
                'severity': 'ALERT',
                'context': 'task-dropped',
                'message': (
                    'Activity %s has task_type=%s (%s); excluded from the CPM '
                    'network. P6 derives its dates from surrounding logic, so '
                    'it must not drive the critical path or the project finish '
                    'date. Relationships touching it are dropped with it.'
                    % (code, _tt,
                       'level of effort' if _tt == 'TT_LOE' else 'WBS summary')
                ),
            })
            if _tt == 'TT_LOE':
                loe_checks.append((alerts[-1], code, None, None, None))
            continue
        try:
            if float(a.get('successors_left_out') or 0) > 0:
                _oc_linked.add(code)
        except (TypeError, ValueError):
            pass
        _name = a.get('name')
        if isinstance(_name, str) and re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', _name):
            alerts.append({
                'severity': 'INFO',
                'context': 'activity-name-control-chars',
                'message': ('Activity %s name contained ASCII control characters (not \t \n \r); '
                            'engine retains the raw value but downstream renderers may misbehave. '
                            'Consider sanitizing.' % code),
            })
        if code != str(code_raw):
            alerts.append({
                'severity': 'INFO',
                'context': 'activity-code-trimmed',
                'message': ('Activity code %s had leading/trailing whitespace; trimmed to %s. Source XER '
                            'should be cleaned.' % (json.dumps(str(code_raw)), json.dumps(code))),
            })
        if code in nodes:
            alerts.append({
                'severity': 'ALERT',
                'context': 'duplicate-activity-code',
                'message': ('DUPLICATE_ACTIVITY_CODE: activity code %s appears more than once in the input '
                            'set; the later record silently overwrites the earlier one. Forensic ambiguity '
                            '- split codes or reject the second record before forensic use.' % code),
            })
        dur_raw = a.get('duration_days')
        try:
            dur = float(dur_raw) if dur_raw is not None else 0.0
        except (TypeError, ValueError):
            raise ValueError(
                f"Activity {code!r} has non-numeric duration_days={dur_raw!r}"
            )
        if not math.isfinite(dur):
            raise ValueError(
                f"Activity {code!r} has non-finite duration_days={dur_raw}"
            )
        if dur < 0:
            raise ValueError(
                f"Activity {code!r} has negative duration_days={dur}"
            )
        actual_start = a.get('actual_start', '') or ''
        actual_finish = a.get('actual_finish', '') or ''
        is_complete = bool(a.get('is_complete', False)) or bool(actual_finish)
        # v2.10.12 — a non-empty activity date that does not parse as
        # YYYY-MM-DD is alerted, as the JS engine alerts it (it reads as the
        # epoch otherwise). JS paired site: _alertOnSilentDateCoerce.
        for _raw, _field in ((a.get('early_start'), 'early_start'), (a.get('early_finish'), 'early_finish'),
                             (actual_start, 'actual_start'), (actual_finish, 'actual_finish')):
            if not _raw:
                continue
            _trim = str(_raw)[:10]
            if not re.match(r'^\d{4}-\d{2}-\d{2}$', _trim) or (date_to_num(_raw) == 0 and _trim != '2020-01-01'):
                alerts.append({
                    'severity': 'ALERT',
                    'context': 'invalid-date-coerced',
                    'message': ('INVALID_DATE on %s.%s: %s did not parse as YYYY-MM-DD; silently coerced to '
                                'epoch. Forensic dates must be valid 4-digit Gregorian dates.'
                                % (code, _field, json.dumps(str(_raw)))),
                })
        es = date_to_num(a.get('early_start', '')) if a.get('early_start') else 0
        ef = date_to_num(a.get('early_finish', '')) if a.get('early_finish') else 0
        # v2.9.44 — a completed predecessor drives its successors from its
        # actual-finish INSTANT. The P6 string carries the time ('2027-03-05
        # 17:00' is the close of Friday, so a Mon-Fri successor starts Monday
        # and a seven-day one Saturday); a date-only value has no instant and
        # keeps the legacy reading, the finish day itself. The node keeps the
        # date part for display, as before.
        ef_instant = 0
        if is_complete and actual_finish:
            ef = date_to_num(actual_finish)
            ef_instant = _instant_of(actual_finish)
            # FUTURE_ACTUAL_FINISH (13-Oct-2026, from JS v2.9.13 F1-Bug3): an
            # actual finish on a later day than the data date is a data-
            # quality red flag; ALERT and continue. Later on the data date's
            # own day stays silent (the day against the instant).
            if dd_num > 0 and ef > dd_num:
                alerts.append({
                    'severity': 'ALERT',
                    'context': 'future-actual-finish',
                    'message': ('FUTURE_ACTUAL_FINISH on %s: actual_finish=%s is after data_date=%s. Completed '
                                'activities cannot finish in the future relative to the schedule update — likely '
                                'retroactive baseline edit or P6 data-entry error. Investigate.'
                                % (code, actual_finish, data_date)),
                })
        elif is_complete:
            ef_instant = ef
        # SSL (2026-09-23) — the actual start as an INSTANT too: an SS or SF
        # lag off a started predecessor is used up by the working time the
        # predecessor has run from it to the data date (_started_lag_left),
        # and P6 counts an afternoon start from the close of its day.
        as_instant = _instant_of(actual_start) if actual_start else 0
        actual_start = str(actual_start).strip()[:10]
        actual_finish = str(actual_finish).strip()[:10]
        if is_complete and actual_finish:
            if actual_start and date_to_num(actual_start) > ef:
                # v2.10.12 — inverted actuals (an actual start after the actual
                # finish): the early start is derived back from the finish, as
                # for a missing actual start, and alerted, as the JS engine
                # does; it had been seeded from the inverted actual start. JS
                # paired site: the inverted-actuals branch of computeCPM.
                _clndr_id = a.get('clndr_id', '') or ''
                _cal_info = cal_map.get(_clndr_id) if _clndr_id else None
                es = _retreat_workdays(ef, dur, _cal_info, alerts=alerts,
                                       ctx=f'INVERTED_ACTUALS ES derive {code}')
                alerts.append({
                    'severity': 'ALERT',
                    'context': 'inverted-actuals',
                    'message': (f'INVERTED_ACTUALS on {code}: actual_start={actual_start} is AFTER '
                                f'actual_finish={actual_finish}. Negative-duration completed activity; ES '
                                f'derived from the actual finish back by the duration = {num_to_date(es)}. '
                                'Investigate P6 data-entry error.'),
                })
            elif actual_start:
                es = date_to_num(actual_start)
            else:
                # v2.9.12 T4.25 — backport R8A-1 from JS. Previously this
                # collapsed ES = EF when actual_start was missing, producing
                # a zero-working-duration completed activity that silently
                # appeared critical. Derive ES via _retreat_workdays(EF,
                # duration_days) on the activity's calendar — uses the
                # integer-offset wrapper around subtract_work_days.
                _clndr_id = a.get('clndr_id', '') or ''
                _cal_info = cal_map.get(_clndr_id) if _clndr_id else None
                es = _retreat_workdays(ef, dur, _cal_info,
                                       alerts=alerts,
                                       ctx=f'MISSING_ACTUAL_START ES derive {code}')
                alerts.append({
                    'severity': 'WARN',
                    'context': 'completion-data-incomplete',
                    'message': (
                        f'MISSING_ACTUAL_START on {code}: activity has '
                        f'actual_finish={actual_finish} but no actual_start; '
                        f'ES derived as subtract_work_days(EF, duration) = '
                        f'{num_to_date(es)}. Provide actual_start for '
                        f'forensic accuracy.'
                    ),
                })
        # v2.9.13 F1-Bug2 — parse remaining_duration once at node-construction
        # time so the forward pass (which loops over `order`, not `activities`)
        # can read it from `node`. Non-finite / negative values are coerced
        # to None so the legacy fallback applies. Backports JS T3.18.
        _rem_raw = a.get('remaining_duration')
        _rem_dur = None
        try:
            if _rem_raw is not None:
                _tmp = float(_rem_raw)
                if math.isfinite(_tmp) and _tmp >= 0:
                    _rem_dur = _tmp
                    # v2.10.12 — a remaining duration longer than the duration
                    # is a red flag the JS engine raises; the engine uses it.
                    if _tmp > dur:
                        alerts.append({
                            'severity': 'WARN',
                            'context': 'remaining-exceeds-duration',
                            'message': ('REMAINING_EXCEEDS_DURATION on %s: remaining_duration=%s > '
                                        'duration_days=%s. Engine uses remaining_duration for EF anchor '
                                        '(retained-logic mode); investigate whether OD should have been '
                                        're-baselined or whether RD was incorrectly extended.'
                                        % (code, '%g' % _tmp, '%g' % dur)),
                        })
        except (TypeError, ValueError):
            _rem_dur = None
        nodes[code] = {
            'code': code,
            'name': a.get('name', ''),
            'duration_days': dur,
            # v2.9.13 F1-Bug2 — P6 retained-logic remaining_duration (or None).
            'remaining_duration': _rem_dur,
            # Round 6 — int 0 (not 0.0) for tf initial: JS serializes 0 and 0.0
            # identically as "0"; Python keeps the float literal in json.dumps,
            # which breaks crossval string-equality on is_complete fixtures
            # (where tf is set via float-literal override). Keep tf as int when
            # the value is exactly 0; round() preserves int↔int subtraction.
            'es': es, 'ef': ef, 'ls': 0, 'lf': 0, 'tf': 0,
            'is_complete': is_complete,
            'is_fragnet': bool(a.get('is_fragnet', False)),
            'actual_start': actual_start,
            'as_instant': as_instant,
            # v2.9.7 — P6 constraint normalization
            # v2.9.12 T1.6 — thread alerts + code for unrecognized / empty-date WARN.
            'constraint': _normalize_constraint(a.get('constraint'), alerts, code),
            'constraint2': _normalize_constraint2(a.get('constraint2'), alerts, code),
            'actual_finish': actual_finish,
            'clndr_id': a.get('clndr_id', '') or '',
            # v2.9.14 F14 backport — driving_predecessor populated by the
            # forward pass; init None.
            'driving_predecessor': None,
            # v2.9.44 — finish instant (stamped by the forward pass for
            # incomplete nodes) and the P6 task type, which decides whether a
            # zero-duration node sits at its driving instant (TT_FinMile) or
            # at its own calendar's next working start (everything else).
            'ef_instant': ef_instant,
            'task_type': _tt,
            # RES (v2.9.49) — P6's resume date as an instant (17:00 is the
            # close of its day). Read only under retained logic, and only
            # when it is after the data date; see _resume_floor.
            'resume_date': str(a.get('resume_date') or '').strip(),
            'resume_instant': (_instant_of(a.get('resume_date'))
                               if a.get('resume_date') else 0),
            # RES — applied only beside a suspend date (P6 enters a resume
            # date only on a suspended activity); see _resume_floor.
            'suspend_date': str(a.get('suspend_date') or '').strip(),
            # XF (v2.9.52) — P6 TASK.expect_end_date as written; read only
            # when use_expected_finish is on (see _expected_finish_num).
            'expected_finish': str(a.get('expected_finish') or '').strip(),
            # XA (v2.9.53) — how many resource assignments (P6 TASKRSRC rows)
            # the activity carries; read only beside an expected finish that
            # leaves no working time (see _expected_finish_leaves_work).
            'resource_assignments': _assignment_count(a.get('resource_assignments')),
            # EX (v2.9.57) — P6 TASK.external_early_start_date and
            # external_late_end_date as written; read only when
            # use_external_dates is on (see _external_early_start_num).
            'external_early_start': (str(a.get('external_early_start') or '').strip()
                                     if use_external_dates else ''),
            'external_late_finish': (str(a.get('external_late_finish') or '').strip()
                                     if use_external_dates else ''),
        }

    # v2.9.42 PAIRED FIX — missing-data-date gate. Mirrors cpm-engine.js.
    # dd_num is 0 when data_date is absent or unparseable, and the forward pass
    # seeds max_es from it, so every unstarted source activity gets ES = 0.
    # add_work_days then short-circuits on start_date <= 0 and returns
    # start_date + n, silently switching the whole network from calendar
    # arithmetic to ordinal 7-day arithmetic anchored on the 2020-01-01 epoch.
    # Measured on the JS port before this gate existed:
    # computeCPMForensicStrict([A 5 d, B 3 d], [A->B]) with no dataDate returned
    # A.es_date = '' , A.ef_date = 2020-01-06, projectFinish = 2020-01-09 and
    # alerts.length = 0. Fires only when the epoch seed is actually reachable.
    #
    # v2.10.18 PAIRED FIX (third-party audit, 20 Nov 2026). (1) Started work
    # with work remaining is floored at the data date; with no usable data
    # date that floor is silently lost, so every unfinished activity counts,
    # started or not. Only an all-actuals as-built stays unflagged. (2) A
    # data date supplied but malformed (a day or clock time that does not
    # exist) is its own alert, 'invalid-data-date'.
    if data_date:
        _dd_problem = _data_date_problem(data_date)
        if _dd_problem:
            alerts.append({
                'severity': 'ALERT',
                'context': 'invalid-data-date',
                'code': 'invalid-data-date',
                'message': (
                    'INVALID_DATA_DATE: data_date %r %s. Supply the data date '
                    'as YYYY-MM-DD or YYYY-MM-DD HH:MM with a real day and '
                    'clock time.' % (str(data_date), _dd_problem)
                ),
            })
    if dd_num <= 0:
        _epoch_seeded = sum(
            1 for _n in nodes.values()
            if not _n['is_complete'] and not _n['actual_start']
        )
        _started_open = sum(
            1 for _n in nodes.values()
            if not _n['is_complete'] and _n['actual_start']
        )
        if _epoch_seeded + _started_open > 0:
            _parts = []
            if _epoch_seeded > 0:
                _parts.append(
                    'the forward pass seeds early start at offset 0 (the '
                    '2020-01-01 epoch) for the %d %s that are neither complete '
                    'nor actually started, and add_work_days falls back to '
                    'ORDINAL 7-day arithmetic below offset 0, so those dates '
                    'are epoch-anchored and non-calendar'
                    % (_epoch_seeded, 'activity' if _epoch_seeded == 1 else 'activities'))
            if _started_open > 0:
                _parts.append(
                    'the remaining work of the %d started, unfinished %s is not '
                    'floored at a data date, so %s on from the actual start as '
                    'if no time had passed since'
                    % (_started_open, 'activity' if _started_open == 1 else 'activities',
                       'its finish runs' if _started_open == 1 else 'their finishes run'))
            alerts.append({
                'severity': 'ALERT',
                'context': 'missing-data-date',
                'code': 'missing-data-date',
                'message': (
                    'MISSING_DATA_DATE: data_date is %s; %s. Supply data_date.'
                    % (('%r which did not parse as YYYY-MM-DD' % (data_date,))
                       if data_date else 'absent',
                       '; and '.join(_parts))
                ),
            })

    pred_map = defaultdict(list)
    succ_map = defaultdict(list)
    _oc_excluded = {x['code'] for x in excluded_by_task_type}
    for r in relationships:
        # v2.10.12 — the endpoints trimmed, as the JS engine trims them (and
        # the activity codes above).
        fc = r.get('from_code')
        tc = r.get('to_code')
        fc = str(fc).strip() if fc is not None else ''
        tc = str(tc).strip() if tc is not None else ''
        # v2.10.11 — the JS engine's four relationship alerts, raised here too
        # (self-loop, invalid-rel-type, lag-non-finite, dangling-rel): until
        # then this loop dropped or coerced each case silently, and a
        # self-loop reached the cycle check. JS paired site: the adjacency
        # loop of computeCPM.
        if fc and tc and fc == tc:
            alerts.append({
                'severity': 'ALERT',
                'context': 'self-loop',
                'message': ('Relationship has from_code === to_code (%s); self-loop dropped. Verify the '
                            'source XER does not have an accidental self-reference on this activity.' % fc),
            })
            continue
        rtype = (r.get('type') or 'FS').upper()
        if rtype not in _VALID_REL_TYPES:
            alerts.append({
                'severity': 'WARN',
                'context': 'invalid-rel-type',
                'message': ('Relationship %s->%s has type=%s which is not one of %s. Coerced to FS.'
                            % (fc, tc, json.dumps(r.get('type')), ', '.join(_VALID_REL_TYPES))),
            })
            rtype = 'FS'
        _lag_raw = _strict_parse_float(r.get('lag_days'))
        lag = 0.0
        if math.isfinite(_lag_raw):
            lag = _lag_raw
        elif r.get('lag_days') is not None and r.get('lag_days') != '':
            alerts.append({
                'severity': 'WARN',
                'context': 'lag-non-finite',
                'message': ('Relationship %s->%s %s has non-finite lag_days=%s; coerced to 0. Verify the '
                            'source XER row.' % (fc, tc, rtype, json.dumps(r.get('lag_days')))),
            })
        if fc not in nodes or tc not in nodes:
            # OC (v2.10.11): a successor left out by task type still counts
            if fc in nodes and tc in _oc_excluded:
                _oc_linked.add(fc)
            alerts.append({
                'severity': 'ALERT',
                'context': 'dangling-rel',
                'message': 'Dropped relationship %s->%s %s: endpoint(s) not in node set' % (fc, tc, rtype),
            })
            if (r.get('type') or 'FS').upper() in _VALID_REL_TYPES and (fc in _oc_excluded or tc in _oc_excluded):
                loe_checks.append((alerts[-1], None, fc, tc, rtype))
            continue
        rec = {'from_code': fc, 'to_code': tc, 'type': rtype, 'lag_days': lag}
        pred_map[tc].append(rec)
        succ_map[fc].append(rec)

    order, has_cycle = _topo_sort(list(nodes.keys()), succ_map, pred_map)
    if has_cycle:
        raise ValueError('CPM network contains a cycle - cannot compute a forward pass.')

    # v2.9.27 — audit HIGH R10 PAIRED FIX. project_calendar fallback tier.
    # Mirrors JS cpm-engine.js:1671. When a node has no clndr_id but the
    # caller has supplied a project-default calendar, use it instead of
    # falling all the way back to ordinal 7-day arithmetic.
    _project_cal = cal_map.get(project_calendar) if project_calendar else None

    def _cal_for(node):
        cid = node.get('clndr_id', '')
        if cid and cal_map.get(cid) is not None:
            return cal_map.get(cid)
        return _project_cal

    # v2.9.42 PAIRED FIX — SCHEDOPTIONS.sched_calendar_on_relationship_lag.
    # The lag walk was hardcoded to the SUCCESSOR's calendar in both ports while
    # docs/algorithm.md asserted that as "P6 convention". Scanning SCHEDOPTIONS
    # across the validation corpus gives rcal_Predecessor 191 files and
    # rcal_Successor 4, and the setting was never read anywhere in either
    # engine. On a mixed-calendar network the hardcode both lands lagged links
    # on the wrong day AND manufactures negative float, because the forward and
    # backward walks stop being inverses when the anchor falls on a non-working
    # day of the lag calendar. Measured on the JS port: predecessor on a 7-day
    # calendar, duration 5 from 2026-01-05 (EF Sat 2026-01-10), successor on
    # Mon-Fri with FS+2 gave successor ES 2026-01-13 where the predecessor's
    # calendar gives 2026-01-12, and handed the predecessor lf 2026-01-09
    # against ef 2026-01-10 — tf -1, flagged critical, with no constraint and no
    # imposed deadline anywhere in the network. Activities in 58 of 189 corpus
    # files reference more than one calendar.
    _lag_cal_mode = str(relationship_lag_calendar or 'successor').strip()
    _LAG_CAL_ALIASES = {
        'rcal_Predecessor': 'predecessor',
        'rcal_Successor': 'successor',
        'rcal_Project': 'project',
        'rcal_24Hour': '24hour',
        'rcal_24hour': '24hour',
        'pred': 'predecessor',
        'succ': 'successor',
    }
    _lag_cal_mode = _LAG_CAL_ALIASES.get(_lag_cal_mode, _lag_cal_mode)
    _lag_cal_alert = None
    if _lag_cal_mode not in ('predecessor', 'successor'):
        # LA (13-Oct-2026): reworded after the hours pass, which walks the
        # project and 24-hour settings as P6 does; this pass walks the
        # successor's calendar.
        _lag_cal_alert = {
            'severity': 'ALERT',
            'context': 'lag-calendar-mode-unsupported',
            'message': _lag_calendar_alert_message(relationship_lag_calendar, None, project_calendar, cal_map),
        }
        alerts.append(_lag_cal_alert)
        _lag_cal_mode = 'successor'

    # v2.9.42 PAIRED FIX — SCHEDOPTIONS.sched_float_type. P6 lets a schedule
    # choose which float its Total Float column reports; both ports hardcoded the
    # FINISH definition (LF - EF) and never read the setting. Corpus: FT_FF 170
    # files, FT_Min 19, FT_Total 4, FT_Start 2. Magnitude, stated honestly:
    # computing start float and finish float from P6's OWN stored ES/LS/EF/LF on
    # each activity's decoded calendar across the 19 FT_Min files, the two are
    # EQUAL on 99.60% of unstarted activities, so this is mostly a disclosure gap
    # and the residual 0.5% is what the definition actually decides.
    # Default FT_FF keeps every existing result byte-identical.
    _float_type = str(float_type or 'FT_FF').strip()
    # FT (P6 probe round 21, 21-Oct-2026): P6 23.12.1 keeps sched_float_type as
    # the file gives it and schedules three behaviours. FT_FF is finish float.
    # FT_Start is start float with RT and AT (cpm_hours), and FT_Total is read
    # the same way. FT_SS, the code P6's own Schedule Options dialog writes for
    # "Start Float" (over an imported FT_Start too, when the options are saved),
    # is start float from early start to late start, with neither (ZZ-CPP-FA1 to
    # FA6). Until the next release FT_SS and FT_Total raised the ALERT below and
    # took the finish definition. JS paired site: computeCPM's _floatType.
    _FLOAT_TYPE_ALIASES = {
        'finish': 'FT_FF', 'FT_Finish': 'FT_FF',
        'start': 'FT_Start', 'FT_start': 'FT_Start', 'FT_Total': 'FT_Start',
        'min': 'FT_Min', 'FT_min': 'FT_Min', 'smallest': 'FT_Min',
    }
    _float_type = _FLOAT_TYPE_ALIASES.get(_float_type, _float_type)
    if _float_type not in ('FT_FF', 'FT_Start', 'FT_Min', 'FT_SS'):
        alerts.append({
            'severity': 'ALERT',
            'context': 'float-type-unsupported',
            'message': (
                'sched_float_type=%r is not one of the implemented definitions '
                '(FT_FF = finish float LF-EF, P6 default; FT_Start and FT_Total = '
                'start float LS-ES as P6 reads an imported code; FT_SS = start '
                "float as P6's Schedule Options dialog stores it; FT_Min = "
                'smallest of start and finish float). Total float was computed '
                'on the FINISH definition. Disclosed, not substituted silently — '
                'read SCHEDOPTIONS.sched_float_type from the source XER and pass '
                'it through if it is one of these.' % (float_type,)
            ),
        })
        _float_type = 'FT_FF'
    # the day-based passes have one start float; RT and AT, which FT_SS sets
    # aside, live in the hours pass
    _start_float_type = _float_type in ('FT_Start', 'FT_SS')

    # SSL (P6 parity 2026-09-23) — SCHEDOPTIONS.sched_lag_early_start_flag,
    # P6's "Calculate start-to-start lag from": 'early_start' (flag Y, P6's
    # default) or 'actual_start' (flag N). It moves only the anchor of an SS
    # link off a started predecessor; see _ss_anchor_for. The raw flag is
    # accepted too. Unknown values ALERT and keep Early Start.
    _ss_lag_from = str(ss_lag_from or 'early_start').strip()
    _ss_lag_from = {'Y': 'early_start', 'N': 'actual_start'}.get(_ss_lag_from, _ss_lag_from)
    if _ss_lag_from not in ('early_start', 'actual_start'):
        alerts.append({
            'severity': 'ALERT',
            'context': 'unknown-ss-lag-from',
            'message': (
                'ss_lag_from=%r is not a P6 "Calculate start-to-start lag from" '
                'setting (early_start | actual_start, or the SCHEDOPTIONS flag '
                'Y | N). SS lags were computed from Early Start, P6\'s '
                'default.' % (ss_lag_from,)
            ),
        })
        _ss_lag_from = 'early_start'

    def _lag_cal_for(pred_node, succ_node):
        return _cal_for(succ_node) if _lag_cal_mode == 'successor' else _cal_for(pred_node)

    # D1 (retained-logic P6 semantics wave 2026-09-02) — the START-side drive
    # source of a predecessor. For a STARTED, incomplete predecessor under
    # retained logic, SS drives (and SF anchors) read the predecessor's
    # RESTART — where its remaining work begins — never its historical actual
    # start. Measured against P6's own stored restart/reend dates on a
    # private oracle corpus of real progressed exports (380/380 in-progress
    # rows and 148/148 not-started probe rows exact with this rule; the
    # discriminating SS-from-started-pred exhibit stores restart = the pred's
    # restart, months after the recorded actual start). For a not-started
    # predecessor es IS the forecast remaining start, and for a completed
    # predecessor es is the historical actual — both unchanged. Every started
    # incomplete node carries `restart` by the time its successors are
    # processed (topological order): the remaining-duration path stamps it,
    # and the no-remaining legacy path stamps the D5 definition below.
    # progress_override is deliberately untouched (unmeasured; design
    # contract) — it keeps the historical-es drive source.
    def _start_drive_src_for(pnode):
        # SO (H2, 13-Oct-2026): under progress override too a started
        # predecessor's SS / SF drive is laid from its restart, with the
        # unexpired lag (ZZ-CPP-H2S-RO R16, R17); from its actual start the
        # lag would land before the data date
        if (schedule_mode in ('retained_logic', 'progress_override') and not pnode['is_complete']
                and pnode.get('restart') is not None):
            return pnode['restart']
        return pnode['es']

    # PT (retained-logic pass-through, 2026-09-20) — under retained logic P6
    # does not stop at a COMPLETED activity: it schedules it like any other
    # with zero remaining duration, so a completed activity whose predecessor
    # is still unfinished (completed out of sequence) carries that
    # predecessor's controlling date, and P6 hands the date on to the
    # completed activity's successors. Both ports skipped completed nodes
    # outright, so the unfinished predecessor's finish died at the first
    # completed activity on the path.
    # Measured on a 503-activity real schedule with 24 out-of-sequence
    # activities, scheduled in P6 Professional 23.12 (F9) and read back from
    # the P6 database; the file is not named, it is a client schedule:
    #   * P6 stamps early start = early finish on all 302 completed rows; 84
    #     of them sit LATER than the data date, each on the latest date its
    #     predecessors hand it, and a rule written from P6's own stored dates
    #     alone (no engine) reproduces 503 of 503 early starts and 503 of 503
    #     late finishes to the minute;
    #   * a not-started activity behind six completed out-of-sequence
    #     activities starts on the finish of the in-progress activity ahead of
    #     them, 59 working days after its only unfinished DIRECT predecessor,
    #     with total float 0; this engine started it 59 working days early and
    #     finished the project 14 working days early. With the pass-through
    #     the incomplete rows matching P6 go 83 -> 146 of 201 on early start
    #     and early finish and 55 -> 141 on total float, and every remaining
    #     difference is one other rule (the lag of an SS link off a STARTED
    #     predecessor), not this one;
    #   * the date is handed on WITHOUT the part of the relationship's lag
    #     that ran out before the data date: a completed predecessor
    #     carrying 2026-10-05 into an FS + 25 d successor, its actual finish
    #     two months earlier, starts it on 2026-10-05, and an SS + 12 d
    #     successor of a completed activity starts 12 working days after its
    #     ACTUAL start, where the stored early start of that completed row is
    #     the data date. The elapsed part is counted from the actual date and
    #     the rest laid on the carried date (FA, _done_drive).
    # Progress override publishes no dates on completed rows and ignores the
    # unfinished predecessor (201 of 201 incomplete rows reproduced from P6's
    # own dates with no pass-through), so this is retained logic only.
    # The instant is carried unsnapped, like a finish milestone's: the
    # successor snaps it onto its own calendar. Single-calendar files cannot
    # tell that from snapping it onto the completed activity's calendar
    # first - INFERRED for mixed calendars. A lag on the link INTO the
    # completed activity is applied as on any link, except an SS or SF link
    # off STARTED work, which carries the anchor with no lag. Both measured
    # in P6 on the SSC1/SSC2 probes (2026-09-23): FS +3 / +8 d, FF +2 d and
    # SS +5 d off not-started work and FS +3 d off started work keep their
    # lag. See the pass-through loop below. JS paired site: _rlPassthroughOf.
    def _passthrough_of(pnode):
        if schedule_mode == 'retained_logic' and pnode['is_complete']:
            return pnode.get('rl_passthrough') or 0
        return 0

    # SSL (P6 parity 2026-09-23) — the lag of an SS or SF link off a STARTED,
    # incomplete predecessor, under retained logic. P6 counts only the part of
    # the lag the predecessor has not already used up along its bar: the lag
    # less the working time from its actual start to the data date, laid from
    # its RESTART (_unexpired_lag). A future actual start has used up none of
    # it, and a lead lays nothing. This replaces SS_U (v2.9.46:
    # max(actual_start + lag, restart)), which agrees with it only when the
    # restart sits at the data date - the one shape SS_U was measured on.
    # Measured on P6's own stored dates:
    #   * a real P6 export, 1,196 incomplete activities: two SS links (+30 d,
    #     +32 d) off started predecessors whose restart a date carried through
    #     completed work holds 7 working days past the data date. P6 starts
    #     both successors at restart + the unexpired lag, in all six copies
    #     of the file; SS_U and restart + lag match neither. With this rule the
    #     engine's early starts and finishes on that file match P6 on 1,139 of
    #     1,196 rows against 788 (every row still off is the separate rule for
    #     a completed predecessor's future actual finish);
    #   * a second real export: a started predecessor whose actual start is
    #     AFTER the data date, restart held: the successor sits at the restart
    #     plus the whole lag (nothing has elapsed);
    #   * the same unexpired-lag rule for links out of COMPLETED work, measured
    #     on six probe projects scheduled in P6 Professional 23.12: FS / SS /
    #     FF / SF, carried dates, started successors, a lead dropped, the
    #     elapsed time counted on the lag calendar.
    # Measured in P6 since (the SSL1-3 probes, 2026-09-23, 19 cases each):
    # SF off a started predecessor follows the same rule. The elapsed count
    # is on the LAG calendar under either lag-calendar setting. A lead lays
    # nothing. "Calculate start-to-start lag from Actual Start" moves the SS
    # anchor to the data date (_ss_anchor_for). An SS / SF link into a
    # COMPLETED activity lays no lag (the pass-through loop).
    # SU (18-Oct-2026): off a SUSPENDED predecessor only the working time
    # outside the suspension counts as elapsed (_unexpired_lag), and the work
    # restarts at its resume date (_resume_floor): SSL1 S13; ZZ-CPP-SPLR /
    # -SPLO / -SPLN S1-S9.
    # JS paired sites: _ssOffStarted / _startedLagLeft.
    def _ss_off_started(pnode):
        # SO (H2, 13-Oct-2026): progress override lays an SS / SF link out of
        # work under way from the same anchor plus the unexpired lag
        # (ZZ-CPP-H2S-RO R4, R16, R17)
        return (schedule_mode in ('retained_logic', 'progress_override') and not pnode['is_complete']
                and bool(pnode.get('actual_start'))
                and pnode.get('restart') is not None)

    def _started_lag_left(pnode, lag, lag_cal):
        return _unexpired_lag(pnode.get('as_instant') or 0, lag, lag_cal, dd_num, pnode)

    def _started_lag_left_back(pnode, lag, lag_cal):
        # SU: the backward pass counts the whole elapsed time off work under
        # way, the suspension included, as P6 does (held-out H13-03 A1130; H13-10 A1070, A1120, A1200);
        # the forward drive, free float and the ALAP slide leave it out.
        # JS paired site: _startedLagLeftBack.
        return _unexpired_lag(pnode.get('as_instant') or 0, lag, lag_cal, dd_num)

    # SSL measured (P6 probe 2026-09-23) — the INSTANT an SS link off a
    # started predecessor is laid from. Under P6's "Calculate start-to-start
    # lag from: Early Start" (the default) it is the restart. Under "Actual
    # Start" (SCHEDOPTIONS sched_lag_early_start_flag = N) it is the DATA
    # DATE. The option moves the anchor only; the unexpired-lag count is the
    # same under both.
    # Measured in P6 Professional 23.12 on the SSL1/SSL2 probe projects (19
    # cases each, one F9 per project, read back from the P6 database). Under
    # Actual Start P6 starts the successor at the data date + the unexpired
    # lag on every case, including a week BEFORE the predecessor's restart
    # when logic holds that restart later.
    # SF links ignore the option: restart + unexpired lag under both. So
    # does the backward pass: the late restart is the successor's late start
    # less the unexpired lag under both.
    # JS paired site: _ssAnchorOf.
    # PD (H3, 14-Oct-2026): under progress override P6 lays an SS or an SF
    # link out of work under way from the data date under either "lag from"
    # option, the unexpired lag on from there (ZZ-CPP-H3S-PE, -PE24, -PA
    # P1-P12; H3-04 A1230); retained logic keeps the rule above (-RE).
    def _ss_anchor_for(pnode):
        if ((_ss_lag_from == 'actual_start' or schedule_mode == 'progress_override') and dd_num > 0
                and _ss_off_started(pnode)):
            return dd_num
        return _start_drive_src_for(pnode)

    def _sf_anchor_for(pnode):
        if schedule_mode == 'progress_override' and dd_num > 0 and _ss_off_started(pnode):
            return dd_num
        return _start_drive_src_for(pnode)

    # FA (completed predecessors, P6 parity 2026-09-23) — how P6 drives a
    # successor off COMPLETED work. Measured in P6 Professional 23.12 on six
    # probe projects (every link type, both scheduling modes, not-started and
    # started successors, carried dates) scheduled one project at a time and
    # read back from the P6 database; the probes are synthetic, the two real
    # files that raised it are client schedules and are not named:
    #     drive = stamp + max(0, lag - elapsed)
    #   stamp:   the completed activity's own scheduled instant - the data
    #            date, or under retained logic the later date it carries from
    #            unfinished work (PT above; progress override carries none);
    #   elapsed: working time on the lag calendar from its ACTUAL date at the
    #            link's predecessor end (actual start for SS/SF, actual finish
    #            for FS/FF) up to the data date, and zero when that actual
    #            date is at or after the data date (_unexpired_lag).
    # So an actual date recorded AFTER the data date drives nothing: P6 lists
    # the row in its schedule log ("Activities with Actual Dates > Data
    # Date"), starts an FS+0 successor at the data date and an FS+2d one two
    # working days after it, where v2.9.46 started them off the recorded date
    # (16 probe cases: 14 wrong, the other two agree either way). The cap is
    # per date: an actual start before the data date still counts although
    # the actual finish is after it. A lag not yet run out is laid ON the
    # stamp, carried date included; v2.9.46 took the later of the carried date
    # and actual + lag and started such successors up to two working days
    # early. A fully elapsed lag leaves the stamp alone - the measured v2.9.46
    # pass-through case (an FS+200 h successor of work finished two months
    # before the data date starts ON the carried date). Without a data date
    # nothing is "after" it and the actual dates drive as before. JS paired
    # sites: _stampOf / _doneDrive.
    def _stamp_of(pnode, rtype=None):
        _carried = _passthrough_of(pnode) if (rtype is None or _carries_through(rtype)) else 0
        return max(dd_num, _carried, pnode.get('resume_hold') or 0)

    # PS (H6, 16-Oct-2026) - under retained logic with "SS lag from Actual
    # Start" an SS link out of completed work starts from that work's actual
    # start (the unexpired lag on from the data date): it carries no date the
    # work carries from unfinished predecessors. FS, FF and SF links still
    # carry it; under "Early Start" SS does too; the backward mirror is the
    # same under both. Measured on P6 Professional 23.12.1's own F9 of the
    # probes ZZ-CPP-H6S-PN / -PY / -PS (P1-P11, F1-F4; H6-07 A1190, A1030).
    # JS paired site: _carriesThrough.
    def _carries_through(rtype):
        return not (rtype == 'SS' and schedule_mode == 'retained_logic'
                    and _ss_lag_from == 'actual_start')

    # RES (P6 parity 2026-09-27) — P6 resumes no work before an activity's
    # RESUME date. Measured on P6's own F9 of the website demo update at its
    # filed data date (01-Jul-2025 17:00): 65 completed rows carry a resume
    # date after the data date and P6 stamps none of them at the data date:
    # 62 on the resume date, 3 later where unfinished work carries them
    # further, so they drive their successors from it (A1100.2, finished
    # and resumed 04-Sep-2025 17:00, holds A1680 to 05-Sep and its FS + 80 h
    # successor A1130 to 19-Sep; the engine read no resume date, restarted
    # both at the data date and finished the project on 27-Aug-2026 against
    # P6's 03-Nov-2026). A started activity is held the same way: the SSL1-3
    # probe's S13-P (suspended 28-Sep, resumed 12-Oct-2026, data date 05-Oct)
    # restarts on 12-Oct in P6. An actual date after the data date on a row
    # with NO resume date still drives nothing (FA): the demo's A2530,
    # finished 12-Sep 12:00, hands its successor the carried 05-Sep. Under
    # progress override P6's handling is unmeasured, so the date is not
    # applied and a WARN names every row that carries one. Not modelled: the
    # elapsed part of an SS / SF lag off a suspended predecessor (P6 counts
    # only the working time before the suspension; S13-S). Every row it was
    # measured on also carries a SUSPEND date, as P6 enters them (a resume
    # date is entered only on a suspended activity); a resume date with no
    # suspend date comes from MS Project conversions, which P6 never
    # scheduled in any file found, so it is not applied and one WARN
    # (resume-date-without-suspend) names every such row. JS paired site:
    # _resumeFloorOf.
    def _resume_floor(n):
        _r = n.get('resume_instant') or 0
        # RO (H9, 17-Oct-2026): either option for work under way; the
        # completed-work call sits in the retained-logic branch only
        if dd_num <= 0 or _r <= dd_num:
            return 0
        if not n.get('suspend_date'):
            return 0
        return _r

    def _done_actual(pnode, rtype):
        if rtype in ('SS', 'SF'):
            return pnode.get('as_instant') or pnode['es']
        return _finish_instant(pnode)

    # MD (P6 parity 2026-10-12) — the instant a predecessor hands a finish
    # milestone, and its kind, for printing only. A task's finish is a close
    # and its start an opening; a start milestone (any zero-duration activity
    # that is not a finish milestone) an opening; a finish milestone its own;
    # a completed activity's actual date a close at a closing time. JS paired
    # sites: _msZero / _msFinSrc / _msStaSrc / _mdLink / _mdDone.
    def _ms_zero(n):
        return (n['duration_days'] == 0 and not n['is_complete']
                and not n.get('actual_start'))

    def _ms_fin_src(pnode):
        if pnode['is_complete']:
            _i = _finish_instant(pnode)
            return _i, not _i > pnode['ef']
        if pnode.get('task_type') == 'TT_FinMile' and _ms_zero(pnode) and pnode.get('_ms_disp'):
            return pnode['_ms_disp'], pnode['_ms_open']
        if pnode['duration_days'] == 0 or (pnode.get('actual_start')
                                           and pnode.get('remaining_duration') == 0):
            return pnode['ef'], True
        return _finish_instant(pnode), False

    def _ms_sta_src(pnode, rtype):
        if pnode.get('task_type') == 'TT_FinMile' and _ms_zero(pnode) and pnode.get('_ms_disp'):
            return pnode['_ms_disp'], pnode['_ms_open']
        if pnode['is_complete']:
            _i = pnode.get('as_instant') or pnode['es']
            return _i, not _i > pnode['es']
        _a = _ss_anchor_for(pnode) if rtype == 'SS' else _sf_anchor_for(pnode)
        if _a == dd_num and dd_num > 0 and pnode.get('actual_start'):
            return _a, _opening_from(date_to_num(data_date or ''), _constraint_time_minutes(data_date or ''),
                                     _cal_for(pnode))
        return _a, True

    def _md_link(pnode, rtype, lag_used, lag_cal, via_pt, pt_inst, want):
        if not want:
            return (None, None)
        if via_pt:
            return (pt_inst, False)
        _d, _o = (_ms_sta_src(pnode, rtype) if rtype in ('SS', 'SF')
                  else _ms_fin_src(pnode))
        if lag_used:
            _d = _lag_from_instant(_d, lag_used, lag_cal, alerts=[], ctx='milestone instant')
        return (_d, _lag_kind_fwd(_o, lag_used))

    def _md_done(pnode, p, lag_cal, inst, want, node_cal):
        if not want:
            return (None, None)
        _st = _stamp_of(pnode, p['type'])
        if _st == dd_num:
            _o = _opening_from(date_to_num(data_date or ''), _constraint_time_minutes(data_date or ''),
                               node_cal)
        elif _carries_through(p['type']) and _st == _passthrough_of(pnode):
            _o = False
        else:
            _rd = pnode.get('resume_date') or ''
            _o = _opening_from(date_to_num(_rd), _constraint_time_minutes(_rd), _cal_for(pnode))
        _rem = _unexpired_lag(_done_actual(pnode, p['type']), p['lag_days'], lag_cal, dd_num,
                              pnode if p['type'] in ('SS', 'SF') else None)
        return (inst, _lag_kind_fwd(_o, _rem))

    def _done_drive(pnode, p, lag_cal, ctx, sink):
        _rem = _unexpired_lag(_done_actual(pnode, p['type']), p['lag_days'],
                              lag_cal, dd_num, pnode if p['type'] in ('SS', 'SF') else None)
        return _lag_from_instant(_stamp_of(pnode, p['type']), _rem, lag_cal,
                                 alerts=sink, ctx=ctx)

    # RES — the activities a resume date holds (retained logic), and under
    # progress override the ones it would have held (disclosed, not applied).
    _resume_held = []

    # Forward Pass
    for code in order:
        node = nodes[code]
        if node['is_complete']:
            if schedule_mode == 'retained_logic':
                _pt = 0
                _pt_rel = None
                for p in pred_map.get(code, []):
                    pnode = nodes.get(p['from_code'])
                    if not pnode:
                        continue
                    if pnode['is_complete'] and dd_num > 0:
                        # CC (P6 parity 2026-09-27) — a completed predecessor
                        # hands a COMPLETED successor its stamp with NO lag.
                        # v2.9.47 laid the unexpired lag here too, INFERRED
                        # from links into unfinished work; P6's own dates say
                        # otherwise on every discriminating link found: the
                        # demo's A1020 -> A1370x (FS + 60 d, 40 d unexpired;
                        # A1370x is stamped on its resume date, not on the
                        # lag), two SS links in a fresh P6 database project
                        # and eleven FF links in P6 exports of another job.
                        # A lag out of completed work into unfinished work
                        # keeps the FA rule (_done_drive).
                        _d = _stamp_of(pnode, p['type'])
                    elif pnode['is_complete']:
                        _d = _passthrough_of(pnode) if _carries_through(p['type']) else 0
                    else:
                        _pt_lag_cal = _lag_cal_for(pnode, node)
                        if p['type'] in ('SS', 'SF'):
                            _src = (_ss_anchor_for(pnode) if p['type'] == 'SS'
                                    else _sf_anchor_for(pnode))
                            # SSL measured (P6 probe 2026-09-23) — off a
                            # STARTED predecessor P6 lays NO lag into a
                            # completed activity; it carries the anchor
                            # itself (_ss_anchor_for / the restart for SF).
                            # Measured on SSL1/SSL2 and SSC1/SSC2: SS +15 and
                            # +18 d (5 and 8 unused), SF +18 d, into 5 d and
                            # 3 d carriers, under both lag options. Not the
                            # unexpired lag, not the whole lag, and not the
                            # lag less the carrier's duration. The backward
                            # pass still subtracts the unexpired lag.
                            _pt_lag = 0 if _ss_off_started(pnode) else p['lag_days']
                        else:
                            _src = _finish_instant(pnode)
                            _pt_lag = p['lag_days']
                        _d = _lag_from_instant(
                            _src, _pt_lag, _pt_lag_cal,
                            alerts=alerts,
                            ctx=f'pass-through {pnode["code"]}->{code}')
                    if _d > _pt:
                        _pt, _pt_rel = _d, p
                # RES — a completed activity resumed after the data date is
                # stamped no earlier than its resume date (_stamp_of).
                _rf = _resume_floor(node)
                if _rf > max(dd_num, _pt):
                    node['resume_hold'] = _rf
                    _resume_held.append(node)
                # At or before the data date it can move nothing: every
                # successor's remaining work is floored there already.
                if _pt_rel is not None and _pt > dd_num:
                    node['rl_passthrough'] = _pt
                    node['driving_predecessor'] = {
                        'code': _pt_rel['from_code'],
                        'type': _pt_rel['type'],
                        'lag_days': _pt_rel['lag_days'],
                        'passthrough': True,
                    }
            continue
        preds = pred_map.get(code, [])
        node_cal = _cal_for(node)
        # v2.9.10 Round 8 F27 — in-progress actual-start pinning.
        # When an activity has an actual_start but is NOT complete, that
        # recorded actual governs ES: neither the data_date floor nor
        # predecessor logic pushes ES forward of it. This is Oracle P6 / CPM
        # forward-pass behaviour, not an AACE rule. Mirrors the JS engine
        # (cpm-engine.js Section C, ~line 1109). The OoS-style behavior — predecessor
        # would push later — is silent on the Python side (the JS engine
        # emits OUT_OF_SEQUENCE alerts, which is a documented JS-only
        # surface — see F20 / F21 fixtures).
        act_start_num = date_to_num(node['actual_start']) if node['actual_start'] else 0
        has_actual_start = act_start_num > 0
        if has_actual_start:
            max_es = act_start_num
        else:
            # v2.9.13 F1-Bug5 — DROPPED node['es'] floor. Input early_start is
            # an initialization hint only, not a SNET floor. Pre-fix logic
            # `max(node['es'], dd_num)` silently anchored every recompute at
            # the previously-computed ES (round-trip bug). For an ES floor,
            # use an explicit SNET constraint. Mirrors JS Section C fix.
            # v2.9.27 — audit HIGH R12 PAIRED FIX. Snap data_date floor
            # forward to the next workday when it falls on a non-workday
            # for this activity's calendar. Mirrors JS cpm-engine.js:~1705
            # and the v2.9.12 F2.1 zero-advance snap in add_work_days.
            max_es = dd_num
            if max_es > 0 and node_cal:
                _floored = _advance_workdays(max_es, 0, node_cal,
                    alerts=alerts, ctx=f'ddNum-snap {code}')
                if _floored != max_es:
                    max_es = _floored
        # v2.9.14 F2.2 backport — FF/SF finish-anchor identity. Round-tripping
        # retreat→advance through duration drifts off the anchor whenever the
        # anchor lies on a non-workday under node_cal. Capture the winning
        # pred's anchor and replay it directly when node.ef is computed below;
        # preserves FF-0 / SF-0 identity (succ.EF === pred.EF / pred-ref.EF).
        finish_anchor_ef = None
        # v2.9.14 F14 backport — track driving_predecessor. Mirrors JS
        # Section C forward pass (cpm-engine.js Section C lines ~1357-1390).
        # When pred logic pushes max_es later, we record which pred drove it.
        # Out: dict {code, type, lag_days} or None.
        driving_pred = None
        # A4-HIGH port (TD-1, 25-Oct-2026) — work with an actual start keeps
        # the predecessor with the LATEST drive past the pin, not the first
        # one iterated. JS paired site: _shadowMaxDrive (v2.9.18).
        _shadow_max_drive = max_es
        # TD-1 (25-Oct-2026) — the predecessor that holds the RESTART of work
        # under way: (drive, type, lag, code, via passthrough), the latest
        # drive winning, ties as on the early-start side (FS with zero lag,
        # then the lower code). _restart_best_ff keeps FF / SF only, the links
        # progress override still honours. Read once the restart is fixed,
        # below. JS paired site: _restartBest / _restartBestFF.
        _restart_best = None
        _restart_best_ff = None
        _restart_max_drive = 0
        # WD (P6 parity 2026-10-12) — the FF / SF part of that drive, which
        # progress override still honours (see the restart anchor below).
        _restart_ff_drive = 0
        # v2.9.44 — (snapped drive, instant) per relationship, so a finish
        # milestone can sit at the instant that actually drove it.
        _drive_instants = []
        # MD — kinds are followed only where they are printed: a finish
        # milestone that has not started.
        _ms_want = (node.get('task_type') == 'TT_FinMile' and node['duration_days'] == 0
                    and not node['is_complete'] and not node.get('actual_start'))
        # PT — predecessors whose drive was the date they carry from
        # unfinished work, so the recorded driver can say so.
        _pt_via = set()
        # XF (v2.9.52) — an expected finish in force on this activity (see
        # _expected_finish_num): FF / SF predecessors drive neither its start
        # nor its restart; the latest finish they ask for is kept as a floor.
        # XL (v2.10.11) — not on As Late As Possible work: P6 keeps its stored
        # remaining duration there (see cpm_hours). JS paired site: the same
        # test in computeCPM.
        _xf_alap = any(_c and _c.get('type') == 'ALAP'
                       for _c in (node.get('constraint'), node.get('constraint2')))
        _xf = bool(use_expected_finish and node.get('expected_finish')
                   and not node['is_complete'] and not _xf_alap)
        # XM (H3, 14-Oct-2026) — a milestone's expected finish re-sizes
        # nothing: the milestone sits no earlier than it (see below), and its
        # FF / SF predecessors drive it as usual, as in cpm_hours.
        _xf_mile = node.get('task_type') in ('TT_Mile', 'TT_FinMile')
        _xf_res = _xf and not _xf_mile
        _xf_floor = 0
        _xf_floor_pred = None
        # Under progress override FS / SS logic does not reach work already
        # under way (its restart is the data date), so it does not count.
        _xf_start_pred = _xf_res and not (
            schedule_mode == 'progress_override'
            and date_to_num(node['actual_start'] or '') > 0) and any(
            p['type'] not in ('FF', 'SF') and p['from_code'] in nodes
            for p in preds)
        for p in preds:
            pnode = nodes.get(p['from_code'])
            if not pnode:
                continue
            t = p['type']
            lag = p['lag_days']
            this_anchor_ef = None  # FF/SF only; None otherwise
            # v2.9.42 PAIRED FIX - the LAG walk runs on the relationship-lag
            # calendar; the DURATION walk stays on this activity's own calendar.
            lag_cal = _lag_cal_for(pnode, node)
            # PT — the date a completed predecessor carries from unfinished
            # work (0 when none, and always 0 under progress override). It
            # floors the drive below without the lag; see _passthrough_of.
            _pt_inst = _passthrough_of(pnode) if _carries_through(t) else 0
            _via_pt = False
            # FA — a COMPLETED predecessor drives with its stamp plus the
            # unexpired part of the lag (_done_drive), for every link type;
            # a date it carries is already in the stamp. Its actual dates
            # drive only through the elapsed time they subtract.
            _done = pnode['is_complete'] and dd_num > 0
            # v2.9.44 — every drive is computed as an INSTANT (the
            # predecessor's finish or start instant, the lag consumed as
            # working time on the lag calendar from that instant) and then
            # snapped onto THIS activity's own calendar, which is where P6
            # puts an early start. Before this, the predecessor's boundary
            # was handed over as-is and the lag walk snapped onto the LAG
            # calendar, so a successor could start on a day its own calendar
            # does not work, and a seven-day successor of a Friday finish
            # started on Monday instead of Saturday.
            if _done:
                _ctx = f'{t} completed {pnode["code"]}->{code}'
                _sink = []
                _inst = _done_drive(pnode, p, lag_cal, _ctx, _sink)
                if _inst <= dd_num:
                    # Nothing carried and no lag left: the drive is the data
                    # date itself, which floors this activity already, so it
                    # moves no date. Who is RECORDED as driving is left to the
                    # v2.9.46 walk below (its drive, actual + lag, cannot pass
                    # the floor here), so a predecessor that finished exactly
                    # at the data date still takes the tie from the DATA_DATE
                    # sentinel and one that finished earlier still does not -
                    # unless its actual date is AFTER the data date, which P6
                    # does not drive from at all: then it is not offered.
                    if _lag_from_instant(_done_actual(pnode, t), lag, lag_cal,
                                         alerts=[], ctx=_ctx) > dd_num:
                        continue
                    _done = False
                else:
                    alerts.extend(_sink)
            if _done:
                _via_pt = _pt_inst > 0
                if t in ('FF', 'SF'):
                    succ_ef_anchor = _snap_fwd(_inst, node_cal, alerts=alerts, ctx=_ctx)
                    drive = _retreat_workdays(
                        succ_ef_anchor, node['duration_days'], node_cal,
                        alerts=alerts, ctx=f'{t} duration {code}')
                    this_anchor_ef = succ_ef_anchor
                    _drive_instants.append((succ_ef_anchor, _inst)
                                           + _md_done(pnode, p, lag_cal, _inst, _ms_want, node_cal))
                else:
                    drive = _snap_fwd(_inst, node_cal, alerts=alerts, ctx=_ctx)
                    _drive_instants.append((drive, _inst)
                                           + _md_done(pnode, p, lag_cal, _inst, _ms_want, node_cal))
            elif t == 'FS':
                _ctx = f'FS lag {pnode["code"]}->{code}'
                drive_instant = _lag_from_instant(
                    _finish_instant(pnode), lag, lag_cal, alerts=alerts, ctx=_ctx)
                if _pt_inst > drive_instant:
                    drive_instant, _via_pt = _pt_inst, True
                drive = _snap_fwd(drive_instant, node_cal, alerts=alerts, ctx=_ctx)
                _drive_instants.append((drive, drive_instant) + _md_link(
                    pnode, t, (_lag_here if t == 'SS' else lag), lag_cal, _via_pt, _pt_inst, _ms_want))
            elif t == 'SS':
                # D1 — SS drives from the predecessor's remaining-start
                # reference (restart for a started incomplete pred; es
                # otherwise). See _start_drive_src_for.
                # SSL (P6 parity 2026-09-23) — off a STARTED predecessor only
                # the lag it has not yet used up is laid from that restart
                # (_started_lag_left). Supersedes SS_U (v2.9.46), which read
                # max(actual_start + lag, restart): the same date while the
                # restart sits at the data date (the real-file links SS_U was
                # measured on), and too early by the lag's unused part once
                # logic holds the restart later. See _ss_off_started.
                _ctx = f'SS lag {pnode["code"]}->{code}'
                _lag_here = (_started_lag_left(pnode, lag, lag_cal)
                             if _ss_off_started(pnode) else lag)
                # SSL measured — laid from the data date under "Actual Start"
                # (_ss_anchor_for).
                drive_instant = _lag_from_instant(
                    _ss_anchor_for(pnode), _lag_here, lag_cal, alerts=alerts, ctx=_ctx)
                if _pt_inst > drive_instant:
                    drive_instant, _via_pt = _pt_inst, True
                drive = _snap_fwd(drive_instant, node_cal, alerts=alerts, ctx=_ctx)
                _drive_instants.append((drive, drive_instant) + _md_link(
                    pnode, t, (_lag_here if t == 'SS' else lag), lag_cal, _via_pt, _pt_inst, _ms_want))
            elif t == 'FF':
                _ctx = f'FF lag {pnode["code"]}->{code}'
                anchor_instant = _lag_from_instant(
                    _finish_instant(pnode), lag, lag_cal, alerts=alerts, ctx=_ctx)
                if _pt_inst > anchor_instant:
                    anchor_instant, _via_pt = _pt_inst, True
                succ_ef_anchor = _snap_fwd(anchor_instant, node_cal, alerts=alerts, ctx=_ctx)
                drive = _retreat_workdays(
                    succ_ef_anchor, node['duration_days'], node_cal,
                    alerts=alerts, ctx=f'FF duration {code}')
                this_anchor_ef = succ_ef_anchor
                _drive_instants.append((succ_ef_anchor, anchor_instant) + _md_link(
                    pnode, t, (_lag_here if t == 'SF' else lag), lag_cal, _via_pt, _pt_inst, _ms_want))
            elif t == 'SF':
                # D1 — SF anchors from the predecessor's remaining-start
                # reference, same as SS. INFERRED for SF specifically: the
                # corpus carries no discriminating SF instance; adopted by
                # symmetry with the measured SS rule.
                # SSL — the same unused-lag rule as SS.
                _ctx = f'SF lag {pnode["code"]}->{code}'
                _lag_here = (_started_lag_left(pnode, lag, lag_cal)
                             if _ss_off_started(pnode) else lag)
                anchor_instant = _lag_from_instant(
                    _sf_anchor_for(pnode), _lag_here, lag_cal, alerts=alerts, ctx=_ctx)
                if _pt_inst > anchor_instant:
                    anchor_instant, _via_pt = _pt_inst, True
                succ_ef_anchor = _snap_fwd(anchor_instant, node_cal, alerts=alerts, ctx=_ctx)
                drive = _retreat_workdays(
                    succ_ef_anchor, node['duration_days'], node_cal,
                    alerts=alerts, ctx=f'SF duration {code}')
                this_anchor_ef = succ_ef_anchor
                _drive_instants.append((succ_ef_anchor, anchor_instant) + _md_link(
                    pnode, t, (_lag_here if t == 'SF' else lag), lag_cal, _via_pt, _pt_inst, _ms_want))
            else:
                _ctx = f'FS-default lag {pnode["code"]}->{code}'
                drive_instant = _lag_from_instant(
                    _finish_instant(pnode), lag, lag_cal, alerts=alerts, ctx=_ctx)
                if _pt_inst > drive_instant:
                    drive_instant, _via_pt = _pt_inst, True
                drive = _snap_fwd(drive_instant, node_cal, alerts=alerts, ctx=_ctx)
                _drive_instants.append((drive, drive_instant) + _md_link(
                    pnode, t, (_lag_here if t == 'SS' else lag), lag_cal, _via_pt, _pt_inst, _ms_want))
            if _via_pt:
                _pt_via.add(pnode['code'])
            if _xf_res and this_anchor_ef is not None:
                if this_anchor_ef > _xf_floor:
                    _xf_floor = this_anchor_ef
                    _xf_floor_pred = {
                        'code': pnode['code'],
                        'type': t,
                        'lag_days': lag,
                    }
                continue
            # P6 forward-pass semantics: pred logic cannot override actual_start.
            if has_actual_start:
                if drive > _shadow_max_drive:
                    # Track which pred WOULD have driven (forensic visibility)
                    # even though actual_start pins max_es: the LATEST such
                    # drive (A4-HIGH port, TD-1). Work under way replaces it
                    # with its restart's driver once the restart is fixed.
                    _shadow_max_drive = drive
                    driving_pred = {
                        'code': pnode['code'],
                        'type': t,
                        'lag_days': lag,
                    }
                # B4 - restart drive (retained logic): FS/SS drives are
                # already in restart form; FF/SF re-derive from the anchor
                # with REMAINING duration (FF measured on the oracle corpus
                # — the whole-bar pull-back reproduces P6's stored restart
                # exactly; SF stays INFERRED, no discriminating instance).
                # D2 (retained-logic P6 semantics wave 2026-09-02) held that
                # a COMPLETED predecessor contributes NOTHING to the restart
                # of a STARTED successor, from instances whose actual finish
                # lands AFTER the data date with a zero lag. FA (2026-09-23)
                # measures what those instances were: the completed
                # predecessor drives with its stamp plus the UNEXPIRED lag
                # (_done_drive), which for a zero lag is the data date - the
                # D2 observation - and for a lag still running past the data
                # date pushes the restart exactly as it pushes a not-started
                # successor's start (probes: FS+2d off a future actual finish
                # restarts data date + 2; FS+3d, SS+4d, FF+3d and FS+5d whose
                # actual dates leave part of the lag unexpired restart where
                # that remainder ends; v2.9.46 held all of them at the data
                # date). PT — the date a completed predecessor carries from
                # unfinished work restarts a started successor too (on the
                # measured file P6's own dates give 33 of 41 in-progress
                # restarts to the minute with it and 19 without); FA lays
                # the unexpired lag on it. Without a data date the old D2
                # path stands (nothing is "after" the data date).
                if not pnode['is_complete'] or _via_pt or _done:
                    _r_drive = drive
                    _rd = node.get('remaining_duration')
                    if (t in ('FF', 'SF') and this_anchor_ef is not None
                            and _rd is not None and math.isfinite(_rd) and _rd >= 0):
                        _r_drive = _retreat_workdays(
                            this_anchor_ef, _rd, node_cal,
                            alerts=alerts, ctx=f'restart {t} rem {code}')
                    if _r_drive > _restart_max_drive:
                        _restart_max_drive = _r_drive
                    if t in ('FF', 'SF') and _r_drive > _restart_ff_drive:
                        _restart_ff_drive = _r_drive
                    _rcand = (_r_drive, t, lag, pnode['code'], _via_pt)
                    if _restart_beats(_rcand, _restart_best):
                        _restart_best = _rcand
                    if t in ('FF', 'SF') and _restart_beats(_rcand, _restart_best_ff):
                        _restart_best_ff = _rcand
                continue
            if drive > max_es:
                max_es = drive
                driving_pred = {
                    'code': pnode['code'],
                    'type': t,
                    'lag_days': lag,
                }
                # v2.9.14 F2.2 backport — capture FF/SF anchor of WINNING driver.
                finish_anchor_ef = this_anchor_ef
            elif drive == max_es and driving_pred is None:
                # v2.9.42 PAIRED FIX - a predecessor whose drive EXACTLY EQUALS
                # the current max_es could never become the recorded driver
                # because the tie-break below required an incumbent. When max_es
                # is still the data-date seed, that predecessor is a real driver
                # and the node instead got the {'type': 'DATA_DATE'} sentinel.
                # Measured on the JS port: A(2 d) -SS+0-> B(10 d) with data date
                # 2026-01-05 returned B.driving_predecessor.type = 'DATA_DATE'
                # and the longest-path walk returned LPM ['B'] with A absent.
                # Attribution only: finish_anchor_ef is deliberately NOT captured
                # here, so this branch cannot move a single date.
                driving_pred = {
                    'code': pnode['code'],
                    'type': t,
                    'lag_days': lag,
                }
            elif (drive == max_es and driving_pred is not None
                  and driving_pred.get('type') not in ('CONSTRAINT', 'DATA_DATE')):
                # v2.9.15 P2 (F14-2) backport — deterministic tie-break on
                # equal drive dates. Prefer FS+lag_days=0 (canonical tight
                # logic edge); then alphabetical on pred code. Skip when the
                # incumbent is a CONSTRAINT/DATA_DATE sentinel.
                inc_is_fs0 = driving_pred.get('type') == 'FS' and driving_pred.get('lag_days') == 0
                new_is_fs0 = t == 'FS' and lag == 0
                swap = False
                if new_is_fs0 and not inc_is_fs0:
                    swap = True
                elif new_is_fs0 == inc_is_fs0:
                    if pnode['code'] < driving_pred.get('code', ''):
                        swap = True
                if swap:
                    driving_pred = {
                        'code': pnode['code'],
                        'type': t,
                        'lag_days': lag,
                    }
                    finish_anchor_ef = this_anchor_ef

        # PT — a driver that drove with the date it carries from unfinished
        # work says so. The completed activity's own driving_predecessor
        # leads on to the unfinished one.
        if driving_pred is not None and driving_pred.get('code') in _pt_via:
            driving_pred['passthrough'] = True

        # EX (v2.9.57) — the external early start is logic from another
        # project: a floor on the early start, applied before the constraints
        # (which may still move it). A started activity takes it on its
        # restart below.
        _ext_es_num = (_external_early_start_num(
            node['external_early_start'], node_cal, ctx=f'external early start {code}')
            if node['external_early_start'] else 0)
        if not has_actual_start and _ext_es_num > max_es:
            alerts.append({
                'severity': 'WARN',
                'context': 'external-date-applied',
                'message': (f'{code}: external early start {node["external_early_start"]} '
                            f'holds the early start to {num_to_date(_ext_es_num)} (P6 '
                            f'TASK.external_early_start_date: a relationship to another project)'),
            })
            max_es = _ext_es_num
            driving_pred = {
                'type': 'CONSTRAINT',
                'constraint_type': 'EXTERNAL_EARLY_START',
                'date': node['external_early_start'],
            }
            finish_anchor_ef = None

        # v2.9.7 — P6 constraint application (forward pass). Primary then
        # secondary; secondary tightens further per P6 spec. MC (H3): a
        # milestone applies no constraint of its other end.
        cstr = _ms_applied(node, 'constraint')
        cstr2 = _ms_applied(node, 'constraint2')
        # P6 forward-pass semantics: constraints also cannot override actual_start.
        # v2.9.12 T1.2 — emit constraint-noop WARN when ES-side constraints
        # are suppressed by actual_start. Mirrors JS Section C.
        if not has_actual_start:
            # v2.9.15 P2 (F14-3) backport — track CONSTRAINT-driven driver.
            _es_before_primary = max_es
            max_es = _apply_forward_es_constraint(code, max_es, cstr, 'primary', alerts, node_cal)
            if max_es > _es_before_primary and cstr and cstr.get('date'):
                driving_pred = {
                    'type': 'CONSTRAINT',
                    'constraint_type': cstr.get('type'),
                    'date': cstr.get('date'),
                }
                finish_anchor_ef = None
            # MG (H23, 19-Oct-2026) — a Mandatory Start ignores its finish-to-
            # finish and start-to-finish predecessors too: pulled back to the
            # mandatory date, the work runs its own duration from there, not to
            # their finish (see the hours pass; ZZ-CPP-SSM M7, M8, M9). JS paired
            # site: the same block.
            if cstr and cstr.get('type') == 'MS_Start' and cstr.get('date'):
                finish_anchor_ef = None
            _es_before_secondary = max_es
            # SL (H23, 19-Oct-2026) — only the primary pins: a Mandatory Start in
            # the second slot is a floor, as a Start On or After (see the hours
            # pass; ZZ-CPP-SSM M10, M11). JS paired site: the same block.
            _sl_start = dict(cstr2, type='SNET') if (cstr2 and cstr2.get('type') == 'MS_Start') else cstr2
            max_es = _apply_forward_es_constraint(code, max_es, _sl_start, 'secondary', alerts, node_cal)
            if max_es > _es_before_secondary and cstr2 and cstr2.get('date'):
                driving_pred = {
                    'type': 'CONSTRAINT',
                    'constraint_type': cstr2.get('type'),
                    'date': cstr2.get('date'),
                }
                finish_anchor_ef = None
            # MD (H2, 13-Oct-2026): a Mandatory Start ignores logic but not the
            # data date; dated before it, the work starts at the data date and
            # the mandatory date stays on the late side (P6 probes
            # ZZ-CPP-H2S-M M1-M6, H2-06 A1130). JS paired site: same block.
            if dd_num > 0 and any(_c and _c.get('type') == 'MS_Start' and _c.get('date')
                                  for _c in (cstr, cstr2)):
                _dd_floor = (_advance_workdays(dd_num, 0, node_cal, alerts=alerts, ctx=f'MD floor {code}')
                             if node_cal else dd_num)
                if max_es < _dd_floor:
                    alerts.append({
                        'severity': 'ALERT',
                        'context': 'constraint-violated',
                        'message': (f'Mandatory Start on {code} is dated before the data date: the work '
                                    f'starts at the data date and the mandatory date holds the late side, '
                                    f'as P6 schedules it'),
                    })
                    max_es = _dd_floor
        else:
            if cstr and cstr.get('type') in ('SNET', 'MS_Start', 'SO'):
                alerts.append({
                    'severity': 'WARN',
                    'context': 'constraint-noop',
                    'message': (
                        f"{cstr['type']} on {code} suppressed by "
                        'actual_start (P6 forward-pass semantics: a recorded '
                        'actual start governs ES)'
                    ),
                })
            if cstr2 and cstr2.get('type') in ('SNET', 'MS_Start', 'SO'):
                alerts.append({
                    'severity': 'WARN',
                    'context': 'constraint-noop',
                    'message': (
                        f"{cstr2['type']} (secondary) on {code} suppressed "
                        'by actual_start (P6 forward-pass semantics: a '
                        'recorded actual start governs ES)'
                    ),
                })

        node['es'] = max_es
        # v2.9.13 F1-Bug2 — backport JS T3.18 (P6 retained-logic). When an
        # in-progress activity carries a remaining_duration value, EF is
        # anchored at max(actual_start, data_date) + remaining_duration,
        # not es + duration_days. Without this branch the JS-Python crossval
        # cannot catch retained-logic bugs (JS ships T3.18; Python silently
        # ignored it). See cpm-engine.js Section C lines ~1241-1260.
        _rem_dur = node.get('remaining_duration')
        _rem_provided = (_rem_dur is not None and math.isfinite(_rem_dur) and _rem_dur >= 0)
        _use_finish_anchor = (finish_anchor_ef is not None) and (not has_actual_start)
        if has_actual_start and not node['is_complete'] and _rem_provided:
            # B4 (capture 9b748cc case 10) - restart honors the mode:
            # retained_logic: max(data date, pred drives); progress_override:
            # max(data date, actual start). JS paired site: efAnchor block.
            _ef_anchor = max(act_start_num, dd_num) if dd_num > 0 else act_start_num
            if max_es > _ef_anchor:
                _ef_anchor = max_es
            # TD-1 — what set the restart when it is not a predecessor or the
            # data date: 'external' or 'resume' (the last floor to win).
            _restart_held_by = None
            if schedule_mode == 'retained_logic':
                # F4 (retained-logic P6 semantics wave 2026-09-02) — an
                # actual_start recorded AFTER the data date does NOT floor
                # the restart anchor: restart = snap_fwd(max(data_date,
                # restart drives)). Measured on the oracle corpus (the
                # spec's future-actual-start rows): P6 keeps the stored
                # restart at the data date even when the recorded actual
                # start (and a since-started start constraint) sits days
                # after it. ES display stays pinned to actual_start (display
                # convention, unchanged); progress_override keeps its
                # documented max(actual_start, data_date) anchor
                # (unmeasured, deliberately untouched).
                if dd_num > 0 and act_start_num > dd_num:
                    _ef_anchor = dd_num
                if _restart_max_drive > _ef_anchor:
                    _ef_anchor = _restart_max_drive
                # EX (v2.9.57) — the external early start holds the restart.
                if _ext_es_num > _ef_anchor:
                    alerts.append({
                        'severity': 'WARN',
                        'context': 'external-date-applied',
                        'message': (f'{code}: external early start '
                                    f'{node["external_early_start"]} holds the restart to '
                                    f'{num_to_date(_ext_es_num)} (P6 '
                                    f'TASK.external_early_start_date)'),
                    })
                    _ef_anchor = _ext_es_num
                    _restart_held_by = 'external'
                # RES — no remaining work before the resume date.
                _rf = _resume_floor(node)
                if _rf > _ef_anchor:
                    _ef_anchor = _rf
                    _resume_held.append(node)
                    _restart_held_by = 'resume'
                # D3 (retained-logic P6 semantics wave 2026-09-02) — snap the
                # restart anchor FORWARD on the ACTIVITY calendar, the same
                # treatment the not-started data-date floor already gets
                # above. Without this a weekend/holiday data date left
                # `restart` (and the remaining-bar walk that starts from it)
                # anchored on a non-working day, undercounting the remaining
                # bar by the non-worked anchor day. Measured corpus-wide:
                # P6's stored restart always sits on a working instant of the
                # activity's own calendar (zero snap-forward failures across
                # all 51 corpus calendars).
                if node_cal:
                    _snapped = _advance_workdays(
                        _ef_anchor, 0, node_cal,
                        alerts=alerts, ctx=f'restart-snap {code}')
                    if _snapped != _ef_anchor:
                        _ef_anchor = _snapped
            elif schedule_mode == 'progress_override':
                # WD (P6 parity 2026-10-12) — progress override ignores the
                # links into a started activity's START, not the links into
                # its FINISH: an FF / SF predecessor still holds the restart
                # to its finish less the remaining work (P6's own F9 of the
                # XFA3 probe, 23-Sep-2026: FF successors restart at the
                # predecessor's finish less 16 h, or at it with none left;
                # FS successors at the data date; SF inferred by the
                # start / finish split). Until v2.9.58 the engine ignored
                # every predecessor here. JS paired site: efAnchor block.
                if _restart_ff_drive > _ef_anchor:
                    _ef_anchor = _restart_ff_drive
                # RO (H9, 17-Oct-2026) — no remaining work before the resume
                # date under progress override either (ZZ-CPP-PORS A1 A4 A5
                # A6 A8 A9); snapped below like any restart.
                _rf_po = _resume_floor(node)
                if _rf_po > _ef_anchor:
                    _ef_anchor = _rf_po
                    _resume_held.append(node)
                    _restart_held_by = 'resume'
                # PO_SNAP (P6 parity 2026-09-21) — progress_override applies
                # the same D3 snap. Measured on a real P6 export: data date
                # 2026-09-18 15:00 encodes as the open of Saturday Sep 19;
                # without this snap the remaining-bar walk starts on Saturday
                # and lands 1 working day early (194 of 201 rows off; with
                # it, 201/201).
                if node_cal:
                    _ef_anchor = _advance_workdays(
                        _ef_anchor, 0, node_cal,
                        alerts=alerts, ctx=f'restart-snap {code}')
            # TD-1 (25-Oct-2026) — the driver of work under way is what holds
            # its REMAINING work, the restart just fixed: before this the
            # record was the predecessor that would have driven the actual
            # start (the first one past it, in list order), so a backward
            # trace through work under way followed history, not the link
            # holding the forecast. Metadata only: no date moves.
            if schedule_mode in ('retained_logic', 'progress_override'):
                driving_pred = _restart_driver_record(
                    _restart_best if schedule_mode == 'retained_logic' else _restart_best_ff,
                    _ef_anchor, _restart_held_by, node, node_cal, dd_num, data_date,
                    len(pred_map.get(code, [])) > 0)
            node['restart'] = _ef_anchor
            node['ef'] = _advance_workdays(
                _ef_anchor, _rem_dur, node_cal,
                alerts=alerts, ctx=f'forward {code}.EF ({schedule_mode} rem={_rem_dur})')
        elif _use_finish_anchor:
            # v2.9.14 F2.2 backport — FF/SF identity path: stamp EF from the
            # captured anchor, then retreat to derive ES (matches max_es; the
            # explicit reassignment is intentional for clarity).
            node['ef'] = finish_anchor_ef
            node['es'] = _retreat_workdays(
                node['ef'], node['duration_days'], node_cal,
                alerts=alerts, ctx=f'forward {code}.ES (FF/SF anchor)')
        else:
            node['ef'] = _advance_workdays(
                node['es'], node['duration_days'], node_cal,
                alerts=alerts, ctx=f'forward {code}.EF')

        # XF (v2.9.52) — the expected finish re-sizes the remaining work: from
        # the remaining start S (restart / early start, driven by the data
        # date and FS / SS logic only) to the expected finish, none when that
        # finish is at or before S. FF / SF logic then applies as usual on the
        # re-sized figure. The one exception is measured on the 23-Sep and
        # 7-Oct probes: when the FF / SF logic needs a LATER finish than the
        # expected finish, P6 keeps the remaining duration as it was if the
        # activity has no FS / SS predecessor, or if that FF / SF pull-back
        # (on the remaining duration as it was) already passes S. The new
        # figure replaces remaining_duration (started) or duration_days (not
        # started), so the backward pass, the late dates and the float all
        # run on it, as P6's do. A started activity with no
        # remaining_duration is left alone: the completion-data-incomplete
        # ALERT below already names it.
        # XA (v2.9.53) — an expected finish that leaves no working time after
        # S zeroes only an activity without resource assignments; one with an
        # assignment keeps its remaining duration (see
        # _expected_finish_leaves_work), and FF / SF logic then moves it as
        # usual.
        if _xf_res and (not has_actual_start or _rem_provided):
            _xf_start = node['restart'] if has_actual_start else node['es']
            _xf_was = _rem_dur if has_actual_start else node['duration_days']
            _xf_num = _expected_finish_num(
                node['expected_finish'], node_cal, alerts=alerts,
                ctx=f'expected finish {code}')
            _xf_keep = False
            _xf_assigned_keep = (
                node['resource_assignments'] > 0
                and not _expected_finish_leaves_work(
                    node['expected_finish'], _xf_start, data_date, node_cal))
            if _xf_assigned_keep:
                _xf_keep = True
            elif _xf_floor_pred is not None and (_xf_num < _xf_floor
                                                 or _xf_num <= _xf_start):
                _xf_pull_was = _retreat_workdays(
                    _xf_floor, _xf_was, node_cal,
                    alerts=alerts, ctx=f'expected finish {_xf_floor_pred["type"]} {code}')
                _xf_keep = (not _xf_start_pred) or _xf_pull_was > _xf_start
            if _xf_keep:
                _xf_rd = _xf_was
            elif _xf_num > _xf_start:
                _xf_rd = (_count_work_days_between(_xf_start - 1, _xf_num - 1, node_cal)
                          if node_cal else _xf_num - _xf_start)
            else:
                _xf_rd = 0
            _xf_begin = _xf_start
            _xf_pulled = False
            if _xf_floor_pred is not None:
                _xf_pull = _retreat_workdays(
                    _xf_floor, _xf_rd, node_cal,
                    alerts=alerts, ctx=f'expected finish {_xf_floor_pred["type"]} {code}')
                if _xf_pull > _xf_begin:
                    _xf_begin = _xf_pull
                    _xf_pulled = True
                    if not has_actual_start or driving_pred is None:
                        driving_pred = dict(_xf_floor_pred)
            if _xf_pulled:
                node['ef'] = _xf_floor          # FF / SF identity (F2.2)
            else:
                node['ef'] = _advance_workdays(
                    _xf_begin, _xf_rd, node_cal,
                    alerts=alerts, ctx=f'forward {code}.EF (expected finish)')
            if has_actual_start:
                node['restart'] = _xf_begin
                node['remaining_duration'] = _xf_rd
                _rem_dur = _xf_rd
            else:
                node['es'] = _xf_begin
                node['duration_days'] = _xf_rd
            node['expected_finish_applied'] = {
                'expected_finish': node['expected_finish'],
                'applied': not _xf_keep,
                'was_days': _xf_was,
                'now_days': _xf_rd,
            }
            if _xf_assigned_keep:
                alerts.append({
                    'severity': 'INFO',
                    'context': 'expected-finish-not-applied',
                    'message': (
                        f'{code}: expected finish {node["expected_finish"]} not '
                        f'applied: it leaves no working time after the remaining '
                        f'start, and the activity has resource assignments, so '
                        f'P6 keeps the remaining duration ({_xf_was} working '
                        f'days).'
                    ),
                })
            elif _xf_keep:
                alerts.append({
                    'severity': 'INFO',
                    'context': 'expected-finish-not-applied',
                    'message': (
                        f'{code}: expected finish {node["expected_finish"]} not '
                        f'applied: its {_xf_floor_pred["type"]} predecessor '
                        f'{_xf_floor_pred["code"]} needs a later finish, so P6 '
                        f'keeps the remaining duration ({_xf_was} working days).'
                    ),
                })
            else:
                alerts.append({
                    'severity': 'INFO',
                    'context': 'expected-finish-applied',
                    'message': (
                        f'{code}: remaining duration re-sized from {_xf_was} to '
                        f'{_xf_rd} working days so the remaining work ends on its '
                        f'expected finish {node["expected_finish"]} (P6 "Use '
                        f'Expected Finish Dates").'
                    ),
                })
        # XM (H3, 14-Oct-2026) — under "Use Expected Finish Dates" a milestone
        # with an expected finish sits no earlier than it, and its duration
        # stays zero (see cpm_hours; ZZ-CPP-H3S-X X1-X19). Through v2.10.11 this
        # pass stretched it to the expected finish as a multi-day activity. JS
        # paired site: the same block in computeCPM.
        _xf_mile_held = None
        if _xf and _xf_mile and not has_actual_start:
            _xf_num = _expected_finish_num(
                node['expected_finish'], node_cal, alerts=alerts,
                ctx=f'expected finish {code}')
            if _xf_num > node['es']:
                node['es'] = _xf_num
                node['ef'] = _xf_num
                driving_pred = {
                    'type': 'CONSTRAINT',
                    'constraint_type': 'EXPECTED_FINISH',
                    'date': node['expected_finish'],
                }
                finish_anchor_ef = None
                alerts.append({
                    'severity': 'INFO',
                    'context': 'expected-finish-applied',
                    'message': (
                        f'{code}: the milestone sits at its expected finish '
                        f'{node["expected_finish"]} (P6 "Use Expected Finish Dates": a '
                        f'milestone sits no earlier than its expected finish).'
                    ),
                })
            if _xf_num >= node['es']:
                _xf_mile_held = {
                    'date': node['expected_finish'],
                    'time_minutes': _constraint_time_minutes(node['expected_finish']),
                }
            node['expected_finish_applied'] = {
                'expected_finish': node['expected_finish'],
                'applied': True,
                'was_days': 0,
                'now_days': 0,
            }

        # Forward-pass EF-side clamps (FNET, FNLT, MS_Finish, MFO).
        # v2.9.14 F5 Bug E backport — pass node['es'] so the helper guarantees
        # EF >= ES, matching JS T3.20 behavior.
        # v2.9.45 — node_cal reaches the helper so a finish constraint's P6
        # instant can be resolved onto this activity's own boundary space.
        # UW (v2.9.52) — on work under way the early side of Finish On or
        # After, Finish On and Mandatory Finish is dropped (see
        # _UNDERWAY_DROPPED_FINISH_TYPES); Finish On or Before still reports.
        _underway = has_actual_start and not node['is_complete']
        # XC (v2.10.11) — so does an expected finish in force on work not yet
        # started; the late side of Finish On and Mandatory Finish stays (see
        # cpm_hours). On a finish milestone too (H22 follow-up); a start
        # milestone is left as it was. JS paired site: the same test in
        # computeCPM.
        _xf_drop = _xf and not has_actual_start and node.get('task_type') != 'TT_Mile'
        _ef_applied = []
        for _c, _lab in ((cstr, 'primary'), (cstr2, 'secondary')):
            if (_underway or _xf_drop) and _c and _c.get('type') in _UNDERWAY_DROPPED_FINISH_TYPES:
                _underway_finish_noop(code, node['ef'], _c, _lab, node_cal, alerts,
                                      'underway' if _underway else 'expected-finish')
                continue
            # SL (H23, 19-Oct-2026) — a Mandatory Finish in the second slot is a
            # floor, as a Finish On or After: it moves the finish out to its
            # date, never back to it (see the hours pass; ZZ-CPP-SSM M1-M6, M9,
            # M12). Its date is still a deadline (it caps the late finish, PC),
            # so the F5-A re-check below reads it as written. JS paired site:
            # the same block, and the second _checkFinalEFDeadline call.
            _deadline = _c
            if _lab == 'secondary' and _c and _c.get('type') in ('MS_Finish', 'MFO'):
                _c = dict(_c, type='FNET')
            if (not has_actual_start and dd_num > 0 and _c and _c.get('date')
                    and _c.get('type') in ('MS_Finish', 'MFO')):
                # MD (H2, 13-Oct-2026): a Mandatory Finish the work cannot meet
                # from the data date starts it at the data date; the finish
                # falls where the work takes it and the mandatory date stays on
                # the late side (P6 probes ZZ-CPP-H2S-M M7, M8, M15)
                _md_num = _constraint_finish_num(_c, node_cal, alerts=[], ctx=code)
                _md_bes = _retreat_workdays(_md_num, node['duration_days'], node_cal,
                                            alerts=[], ctx=f'MD back-compute {code}')
                _dd_floor = (_advance_workdays(dd_num, 0, node_cal, alerts=alerts, ctx=f'MD floor {code}')
                             if node_cal else dd_num)
                if _md_num > 0 and _md_bes < _dd_floor:
                    node['es'] = _dd_floor
                    node['ef'] = _advance_workdays(_dd_floor, node['duration_days'], node_cal,
                                                   alerts=alerts, ctx=f'MD forward {code}.EF')
                    alerts.append({
                        'severity': 'ALERT',
                        'context': 'constraint-violated',
                        'message': (f'Mandatory Finish on {code} cannot be met from the data date: the '
                                    f'work starts at the data date and the mandatory date holds the '
                                    f'late side, as P6 schedules it'),
                    })
                    continue
            node['ef'] = _apply_forward_ef_constraint(
                code, node['ef'], _c, _lab, alerts, node['es'], node_cal)
            _ef_applied.append((_deadline, _lab))
        # v2.9.16 F5-A — after BOTH EF constraints applied, re-check FNLT /
        # MS_Finish / MFO deadlines on either slot: a soft FNET on the
        # secondary can push EF past a primary FNLT's deadline, and the
        # single-call check only alerts on its own pass. Through v2.10.11 the
        # Python reference raised none of these. JS paired site:
        # _checkFinalEFDeadline in computeCPM.
        for _c, _lab in _ef_applied:
            if not _c:
                continue
            if _c.get('type') in _FINISH_CLAMP_TYPES:
                _cd = _constraint_finish_num(_c, node_cal, alerts=[], ctx=code)
            else:
                _cd = date_to_num(_c['date']) if _c.get('date') else 0
            if _cd <= 0:
                continue
            if _c.get('type') in ('FNLT', 'MS_Finish', 'MFO') and node['ef'] > _cd:
                _msg = f"{_c['type']}{' (secondary)' if _lab == 'secondary' else ''} on {code}"
                if not any(a.get('context') == 'constraint-violated'
                           and (a.get('message') or '').startswith(_msg) for a in alerts):
                    alerts.append({
                        'severity': 'ALERT',
                        'context': 'constraint-violated',
                        'message': (f"{_msg} violated by subsequent constraint: final EF="
                                    f"{num_to_date(node['ef'])} is after constraint date {_c['date']}"),
                    })

        # v2.9.42 PAIRED FIX — in-progress work with no remaining_duration.
        # The retained-logic restart above applies ONLY when remaining_duration
        # is finite and >= 0; otherwise EF falls through to
        # advance(node['es'], duration_days) anchored on the ACTUAL START, which
        # forecasts remaining work in the past. Measured on the JS port before
        # this gate: A with actual_start 2025-07-01, duration_days 10, no
        # remaining_duration, data date 2026-01-05 returned ES 2025-07-01,
        # EF 2025-07-15 with ZERO non-INFO alerts. P6 never schedules remaining
        # work before the data date. The engine does not invent a remaining
        # duration; it discloses. Mirrors cpm-engine.js.
        if has_actual_start and not node['is_complete'] and not _rem_provided:
            # D5 (retained-logic P6 semantics wave 2026-09-02) — a started
            # predecessor with NO remaining_duration still needs a defined
            # restart as the SS/SF drive source for its successors (see
            # _start_drive_src_for): restart = max(data date, actual start)
            # snapped forward on the activity's own calendar. This node's OWN
            # legacy EF (actual_start + full duration) and the
            # completion-data-incomplete ALERT below are unchanged — the
            # engine still does not invent a remaining duration. Stamped for
            # retained_logic only; progress_override is untouched
            # (unmeasured; design contract).
            if schedule_mode == 'retained_logic':
                _d5_anchor = dd_num if (dd_num > 0 and dd_num > act_start_num) else act_start_num
                # RES — the same resume floor as the remaining-duration path.
                _rf = _resume_floor(node)
                if _rf > _d5_anchor:
                    _d5_anchor = _rf
                    _resume_held.append(node)
                if node_cal:
                    _d5_snapped = _advance_workdays(
                        _d5_anchor, 0, node_cal,
                        alerts=alerts, ctx=f'restart-snap {code}')
                    if _d5_snapped != _d5_anchor:
                        _d5_anchor = _d5_snapped
                node['restart'] = _d5_anchor
            _past_dated = (dd_num > 0 and node['ef'] < dd_num)
            alerts.append({
                'severity': 'ALERT',
                'context': 'completion-data-incomplete',
                'message': (
                    'MISSING_REMAINING_DURATION on %s: activity has '
                    'actual_start=%s and no actual_finish, but no '
                    'remaining_duration was supplied, so EF was computed as '
                    'actual_start + duration_days (%s d) = %s%s Supply '
                    'remaining_duration for in-progress activities.'
                    % (code, node['actual_start'], node['duration_days'],
                       num_to_date(node['ef']),
                       (' — which is BEFORE the data date %s. Remaining work '
                        'cannot be forecast in the past; the float carried on '
                        'this activity is fictitious.' % num_to_date(dd_num))
                       if _past_dated else '.')
                ),
            })

        # B3 (P6 alignment wave 2026-08-11, capture 9b748cc, case 11) —
        # Mandatory Finish pins BOTH ends: P6 anchors EF at the mandatory
        # date and back-computes ES = EF - duration on the activity's own
        # calendar, overriding predecessor logic (feasible side only, never
        # on started work, floored at the data date). JS paired site:
        # cpm-engine.js B3 block after _checkFinalEFDeadline.
        # v2.9.42 PAIRED FIX - 'FO' (the CS_MEO "Finish On" token) joins this
        # block. Routing CS_MEO through the soft FNET half alone moved EF to the
        # constraint date but left ES on the logic date, which on a
        # ZERO-DURATION finish milestone is impossible: ES must equal EF.
        # Measured on three real exports, every row that moved was a TT_FinMile
        # carrying CS_MEO - e.g. P6 es 2026-07-24 / ef 2026-07-24 against engine
        # es 2026-03-30 / ef 2026-07-24.
        # v2.9.42 PAIRED FIX - 'FNET' (the CS_MEOA "Finish On or After" token)
        # joins this block for the same reason, measured directly rather than by
        # analogy. _apply_forward_ef_constraint returns the constraint date for
        # EF and never touches ES for ANY duration, so an FNET that binds
        # stretches the activity instead of shifting it.
        #   * ZERO DURATION: on a 408-activity real export a TT_FinMile carrying
        #     CS_MEOA (stored 2027-02-04 17:00, boundary form 2027-02-05) was
        #     engine es 2026-12-01 / ef 2027-02-05 against P6 es 2027-02-05 /
        #     ef 2027-02-05 - a 46-working-day span
        #     on a milestone that occupies one instant. Its predecessor was
        #     handed ff 0 against P6's ff 46, free float having been measured to
        #     the stale ES. A second real export (234 activities) carries the
        #     same defect on its own CS_MEOA finish milestone.
        #   * NON-ZERO DURATION: no row on the corpus has a binding CS_MEOA on a
        #     non-zero-duration activity, so P6 does not arbitrate that case
        #     directly. It arbitrates it decisively in aggregate: across the 36
        #     gate-strict real exports, 9,204 of 9,204 unstarted rows satisfy
        #     work_hours(ES -> EF) == remain_drtn_hr_cnt. P6 never publishes an
        #     activity whose span exceeds its own remaining duration, so
        #     shifting (ES = EF - duration) is the only treatment consistent
        #     with every P6 row measured; stretching is consistent with none.
        _FIN_PIN_TYPES = ('MS_Finish', 'MFO', 'FO', 'FNET')
        _mfc = None
        if not has_actual_start:
            # Select the slot whose date ACTUALLY held EF, not merely the first
            # slot carrying a finish-pin type: with FNET in the list a soft
            # primary could otherwise shadow a mandatory secondary that is the
            # constraint really holding EF. Single-pin behaviour is unchanged.
            _mfc = None
            for _c in (cstr, cstr2):
                if not _c or not _c.get('date'):
                    continue
                if _c.get('type') not in _FIN_PIN_TYPES:
                    continue
                # v2.9.45 — the SAME resolved number the clamp above used, or
                # the pin would stop recognising the constraint that is
                # actually holding EF and the activity would stretch instead
                # of shift.
                _c_num = _constraint_finish_num(_c, node_cal, alerts=[], ctx=code)
                if _c_num > 0 and node['ef'] == _c_num:
                    _mfc = _c
                    break
            if _mfc:
                _bes = _retreat_workdays(
                    node['ef'], node['duration_days'], node_cal,
                    alerts=alerts, ctx=f'MEO back-compute ES {code}')
                if dd_num > 0 and _bes < dd_num:
                    _bes = dd_num
                if _bes != node['es']:
                    node['es'] = _bes
                    driving_pred = {'type': 'CONSTRAINT', 'date': _mfc['date']}

        # v2.9.44 — the finish INSTANT successors are driven from. A bar
        # (remaining bar for started work) closes at the end of its last
        # worked day: the instant is the opening of the following calendar
        # day, whatever this activity's calendar says about that day. A
        # zero-duration node sits at its own snapped day, except a finish
        # milestone (TT_FinMile), which P6 places AT the instant that drove
        # it (Friday 17:00 when its predecessor finished Friday), so a
        # seven-day successor of the milestone starts Saturday; when nothing
        # but the data date drove it, that instant is the data date itself.
        if has_actual_start and not node['is_complete'] and _rem_provided:
            _bar_days = _rem_dur
        else:
            _bar_days = node['duration_days']
        if _bar_days > 0:
            node['ef_instant'] = _boundary_to_instant(
                node['ef'], node_cal, alerts=alerts, ctx=f'finish instant {code}')
        else:
            node['ef_instant'] = node['ef']
            if (node.get('task_type') == 'TT_FinMile' and not has_actual_start
                    and node['ef'] == node['es']):
                _cands = [c[1] for c in _drive_instants if c[0] == node['ef']]
                _md_cand = None
                # FM (P6 parity 2026-10-10) — a finish constraint holding the
                # milestone places it AT the constraint's instant, moved to
                # the next working time when that is not working time.
                # Measured on P6 23.12's own F9 (private oracle repo,
                # parity_2026_10_10): Finish On / On or After at Friday 17:00
                # -> Friday 17:00, and seven-day successors start Saturday
                # (the engine had left the instant at the boundary, the
                # Monday opening); On or After at Sunday 17:00 -> Monday
                # 08:00. A time inside the day stays on that day.
                # XM (H3) — so does an expected finish holding it (above).
                for _held in (_mfc, _xf_mile_held):
                    if not (_held and node_cal):
                        continue
                    _cd = date_to_num(_held['date'])
                    if _snap_fwd(_cd, node_cal, alerts=[], ctx=code) != _cd:
                        _ci = node['ef']            # the next working opening
                        _ci_open = True
                    else:
                        _ctod = _held.get('time_minutes')
                        _cclose = _calendar_day_close(_cd, node_cal)
                        _ci_open = not (_ctod is not None and _cclose is not None
                                        and _ctod >= _cclose)
                        _ci = _cd if _ci_open else _cd + 1
                    _cands.append(_ci)
                    if _md_cand is None or (_ci, _ci_open) > _md_cand:
                        _md_cand = (_ci, _ci_open)
                if _cands:
                    node['ef_instant'] = max(_cands)
                elif dd_num > 0 and node['ef'] == _snap_fwd(
                        dd_num, node_cal, alerts=alerts, ctx=f'finish instant {code}'):
                    node['ef_instant'] = dd_num
                # MD (P6 parity 2026-10-12) — the instant P6 prints for the
                # milestone: the latest candidate, an opening beating a close
                # at the same number (Wednesday 08:00 is after Tuesday 17:00).
                # With none, the data date (a close only at its calendar's
                # close), else the opening the milestone was floored to.
                _mdc = [(c[2], c[3]) for c in _drive_instants
                        if c[0] == node['ef'] and c[2] is not None]
                if _md_cand is not None:
                    _mdc.append(_md_cand)
                # The data date and a start floor (Start On or After, Start
                # On, Mandatory Start, an external early start) that hold
                # the milestone are candidates too: at the same number their
                # opening is later than a link's close (P6's database: a
                # 00:00 data date beside a predecessor's 17:00 close on the
                # day before puts the milestone at the opening).
                if dd_num > 0 and node['ef'] == _snap_fwd(dd_num, node_cal, alerts=[], ctx=code):
                    _mdc.append((dd_num, _opening_from(
                        date_to_num(data_date or ''), _constraint_time_minutes(data_date or ''), node_cal)))
                for _sc in (node.get('constraint'), node.get('constraint2')):
                    if (_sc and _sc.get('type') in ('SNET', 'SO', 'MS_Start') and _sc.get('date')
                            and not _ms_other_end(node.get('task_type'), _sc.get('type'))
                            and _constraint_start_num(_sc, node_cal, alerts=[], ctx=code) == node['es']):
                        _mdc.append((node['es'], True))
                if (node.get('external_early_start') and _external_early_start_num(
                        node['external_early_start'], node_cal, ctx=code) == node['es']):
                    _mdc.append((node['es'], True))
                _msk = max(_mdc) if _mdc else (node['ef'], True)
                node['_ms_disp'], node['_ms_open'] = _md_on_calendar(
                    _msk[0], _msk[1], node_cal, True)

        # v2.9.15 P2 (F14-4) backport — DATA_DATE-driven driver. When no pred
        # and no constraint won, but max_es == dd_num AND the activity has preds,
        # set driving_predecessor to a {type:'DATA_DATE', date} sentinel.
        if (driving_pred is None and not has_actual_start and dd_num > 0
                and max_es == dd_num and len(pred_map.get(code, [])) > 0):
            driving_pred = {
                'type': 'DATA_DATE',
                'date': data_date,
            }

        # PT — when the FINAL driver of a not-started activity is a date
        # carried through completed work, say so: the start is set by work
        # that is not a direct predecessor, and a reader tracing the driver
        # has to be told. (A started activity's driver is attribution only.)
        if (driving_pred is not None and driving_pred.get('passthrough')
                and not has_actual_start):
            alerts.append({
                'severity': 'INFO',
                'context': 'retained-logic-passthrough',
                'message': (
                    '%s starts %s on a date carried through completed activity '
                    '%s from unfinished work upstream of it (retained logic: '
                    '%s was completed out of sequence, so its unfinished '
                    'predecessor still holds its successors). Progress '
                    'override ignores it.'
                    % (code, num_to_date(node['es']), driving_pred['code'],
                       driving_pred['code'])
                ),
            })

        # v2.9.14 F14 backport — store driving_predecessor on node for
        # forensic traceability. None when no pred drove (initial-task or
        # constraint-pinned).
        node['driving_predecessor'] = driving_pred

    # RES — one alert names every activity a resume date holds: work under
    # way under either option, completed work under retained logic (RO, H9,
    # 17-Oct-2026: under progress override P6 restarts work under way at its
    # resume date and lets a completed activity's resume date hold nothing,
    # ZZ-CPP-PORS; until then the engine applied neither there and warned).
    if _resume_held:
        alerts.append({
            'severity': 'INFO',
            'context': 'resume-date-holds',
            'message': (
                '%d %s held to a resume date later than the data date: %s. '
                'P6 resumes no work before an activity\'s resume date, so a '
                'started one restarts there and, under retained logic, a '
                'completed one is stamped there, and their successors are '
                'scheduled from it.'
                % (len(_resume_held),
                   'activity is' if len(_resume_held) == 1 else 'activities are',
                   '; '.join('%s (resume %s)' % (n['code'], n['resume_date'])
                             for n in _resume_held))
            ),
        })
    if dd_num > 0:
        _no_susp = [n for c, n in nodes.items()
                    if (n.get('resume_instant') or 0) > dd_num
                    and not n.get('suspend_date')
                    and (n['is_complete'] or n.get('actual_start'))]
        if _no_susp:
            alerts.append({
                'severity': 'WARN',
                'context': 'resume-date-without-suspend',
                'message': (
                    '%d %s a resume date later than the data date but no '
                    'suspend date: %s. P6 enters a resume date only on a '
                    'suspended activity, and its handling of one without a '
                    'suspend date (an MS Project conversion) is unmeasured, so '
                    'these dates were not applied.'
                    % (len(_no_susp),
                       'activity carries' if len(_no_susp) == 1 else 'activities carry',
                       '; '.join('%s (resume %s)' % (n['code'], n['resume_date'])
                                 for n in _no_susp))
                ),
            })

    max_ef = 0
    for n in nodes.values():
        if n['ef'] > max_ef:
            max_ef = n['ef']

    # MFB (P6 parity 2026-09-27) — the project's Must Finish By
    # (PROJECT.plan_end_date). P6 seeds every late date from it when it is
    # set, on each activity's own calendar, instead of from the project's
    # early finish. Measured on P6's own F9 of the website demo update at
    # three data dates: every open end's late finish is its Must Finish By
    # (30-Sep-2026 17:00) against an early finish of 3 to 12 Nov 2026, and the
    # critical path carries -23 to -31 working days of float; seeded at its
    # early finish the engine matched none of the 291 open rows' late dates or
    # float, and seeded here it matches all of them. Two genuine P6 exports on
    # this machine with a discriminating Must Finish By seed at it too. Its
    # time of day is resolved on the shift close exactly as a finish
    # constraint's is (v2.9.45), and a date on a day the activity does not
    # work is the close of its last working day before it. The reported
    # project finish stays the EARLY finish, and free float of an activity
    # with no successor still runs to it (all 78 open ends of three P6 files).
    # It does the same under SCHEDOPTIONS sched_use_project_end_date_for_float
    # = N ("opened projects") with one project open: measured 3-Oct-2026 on
    # P6's own F9 of the synthetic Larchmere update (Must Finish By
    # 01-May-2026 17:00) at three data dates, every open end's late finish is
    # the Must Finish By and, handed it, the engine matches all 256 open
    # activities on six fields. N with several projects open is not measured.
    # JS paired site: _projectDeadlineNum / _seedLFFor.
    _pf_raw = str(project_finish or '').strip()
    # v2.10.18 PAIRED FIX — the data date's check: a Must Finish By with a day
    # or clock time that does not exist is refused, not read as another one.
    _pf_problem = _data_date_problem(_pf_raw) if _pf_raw else None
    _pf_day = (0 if _pf_problem else date_to_num(_pf_raw)) if _pf_raw else 0
    if _pf_raw and _pf_day <= 0:
        alerts.append({
            'severity': 'WARN',
            'context': 'project-deadline-invalid',
            'code': 'project-deadline-invalid',
            'message': (
                'project_finish=%r (the Must Finish By) was supplied but %s; it '
                'was not applied and the late dates were seeded from the early '
                'finish.' % (_pf_raw, _pf_problem or 'did not parse as YYYY-MM-DD')
            ),
        })
    if _pf_day > 0:
        # Both sides as INSTANTS: Friday 17:00 is the opening of Saturday,
        # which is also the instant of a Friday early finish (ef_instant),
        # while the ef boundary reads Monday.
        _pf_inst = _instant_of(_pf_raw)
        _early_inst = max(((n.get('ef_instant') or n['ef']) for n in nodes.values()),
                          default=0)
        alerts.append({
            'severity': 'ALERT' if _pf_inst < _early_inst else 'WARN',
            'context': 'project-deadline-applied',
            'message': (
                'project_finish=%s (the Must Finish By) seeds the late dates on '
                'each activity\'s own calendar; the early-finish boundary is %s%s.'
                % (_pf_raw, num_to_date(max_ef),
                   ' (the Must Finish By is earlier: negative float runs through '
                   'the critical path)' if _pf_inst < _early_inst else
                   (' (the Must Finish By is later: the critical path carries '
                    'positive float)' if _pf_inst > _early_inst else ''))
            ),
        })

    # B2 (P6 alignment wave 2026-08-11, capture 9b748cc) — per-calendar
    # project-finish seed. P6 (sched_use_project_end_date_for_float=Y) seeds
    # every open activity's LF from the PROJECT FINISH instant expressed on
    # the activity's OWN calendar: the boundary after the last workable day
    # <= the project's last worked day. Single-calendar invariant: the seed
    # equals max_ef exactly. JS paired site: cpm-engine.js _seedLFFor.
    d_last = 0
    for n in nodes.values():
        n_cal = cal_map.get(n.get('clndr_id', '')) if n.get('clndr_id') else None
        lw = _retreat_workdays(n['ef'], 1, n_cal,
                               alerts=alerts, ctx=f'seed last-worked {n["code"]}')
        if lw > d_last:
            d_last = lw

    def _deadline_lf_for(n):
        # MFB — the Must Finish By as this activity's exclusive late-finish
        # boundary: the opening of the working day after the last day of its
        # calendar that closes at or before the instant.
        n_cal = cal_map.get(n.get('clndr_id', '')) if n.get('clndr_id') else None
        if not n_cal:
            return _instant_of(_pf_raw)         # ordinal fallback nodes
        _tod = _constraint_time_minutes(_pf_raw)
        _wd = n_cal.get('work_days') or [1, 2, 3, 4, 5]
        _hol = set(n_cal.get('holidays') or [])
        _sp = _special_workdays_set(n_cal)
        _d = _date_from_num(_pf_day)
        if _tod is not None and _d is not None and _is_work_day(_d, _wd, _hol, _sp):
            _close = _calendar_day_close(_pf_day, n_cal)
            if _close is not None and _tod >= _close:
                return _advance_workdays(_pf_day, 1, n_cal,
                                         alerts=alerts, ctx=f'seed-LF deadline {n["code"]}')
        return _snap_fwd(_pf_day, n_cal, alerts=alerts, ctx=f'seed-LF deadline {n["code"]}')

    def _seed_lf_for(n):
        if _pf_day > 0:
            return _deadline_lf_for(n)
        return _natural_seed_lf_for(n)

    def _natural_seed_lf_for(n):
        n_cal = cal_map.get(n.get('clndr_id', '')) if n.get('clndr_id') else None
        if not n_cal:
            return max_ef                       # ordinal fallback nodes
        work_days = n_cal.get('work_days') or [1, 2, 3, 4, 5]
        holidays = set(n_cal.get('holidays') or [])
        specials = _special_workdays_set(n_cal)         # v2.9.42 PAIRED FIX
        d = _date_from_num(d_last)
        if d is None:
            return max_ef
        guard = 0
        while not _is_work_day(d, work_days, holidays, specials):
            d -= timedelta(days=1)
            guard += 1
            if guard > 366:
                return max_ef
        return _advance_workdays(_num_from_date(d), 1, n_cal,
                                 alerts=alerts, ctx=f'seed-LF {n["code"]}')

    # v2.9.44 — a successor's late-finish INSTANT: the close of its last
    # late-worked day (the boundary retreated to that day, plus one calendar
    # day), or the late finish itself for a zero-duration node. Mirrors the
    # forward ef_instant so FF / SF backward bounds retreat from the same
    # kind of instant the forward pass advanced from.
    def _lf_instant_of(snode):
        _sr = snode.get('remaining_duration')
        if (snode.get('actual_start') and not snode['is_complete']
                and _sr is not None and math.isfinite(_sr) and _sr >= 0):
            _s_bar = _sr
        else:
            _s_bar = snode['duration_days']
        if _s_bar > 0:
            return _boundary_to_instant(
                snode['lf'], _cal_for(snode),
                alerts=alerts, ctx=f'late finish instant {snode["code"]}')
        return snode['lf']

    # MD (P6 parity 2026-10-12) — the late instant a successor hands a
    # zero-duration activity, and its kind: a task's late start is an
    # opening and its late finish a close; a finish milestone's late instant
    # is always a close; a start milestone's its own. Printing only. JS
    # paired site: _mdLate.
    def _md_late(snode, rtype, s_ls, s_lf_inst, lag_used, s_cal, value):
        if snode.get('is_complete'):
            _d, _o = (s_lf_inst, False) if rtype in ('FF', 'SF') else (s_ls, True)
        elif _ms_zero(snode) and snode.get('_ml_disp'):
            _d, _o = snode['_ml_disp'], snode['_ml_open']
        elif rtype in ('FF', 'SF'):
            _d, _o = s_lf_inst, False
        else:
            _d, _o = s_ls, True
        if lag_used:
            _d = _lag_back_from_instant(_d, lag_used, s_cal, alerts=[],
                                        ctx='milestone late instant')
        return (value, _d, _lag_kind_bwd(_o, lag_used))

    # Backward Pass
    for n in nodes.values():
        n_cal = cal_map.get(n.get('clndr_id', '')) if n.get('clndr_id') else None
        n['_seed_lf'] = _seed_lf_for(n)
        n['lf'] = n['_seed_lf']
        # MFB — free float that would run to the seed runs to the EARLY
        # finish instead (the free-float pass below). EX (v2.9.57) — and so
        # does an open end's whose late finish a constraint or an external
        # late finish caps: P6 measures it to the early finish whatever caps
        # the late finish (external_2026_10_11; the float probe's constrained
        # open ends, float_2026_10_11). Uncapped, the two are the same.
        n['_ff_terminal'] = _natural_seed_lf_for(n)
        n['ls'] = _retreat_workdays(
            n['lf'], n['duration_days'], n_cal,
            alerts=alerts, ctx=f'init-LS {n["code"]}')

    for code in reversed(order):
        node = nodes[code]
        if node['is_complete']:
            node['lf'] = node['ef']
            node['ls'] = node['es']
            # Round 6 — int 0 for JSON cross-engine parity (was 0.0).
            node['tf'] = 0
            # PT — the backward mirror of the forward pass-through: under
            # retained logic the completed activity hands the tightest late
            # bound of its successors back to its predecessors, again as a
            # zero-duration node. (Its own historical dates still bound
            # nothing - the R6 defect stays fixed.) Without the mirror the
            # unfinished activity that DRIVES the project through completed
            # work is bounded by nothing: on the measured file the
            # in-progress driver of the longest path reported 14 working
            # days of float where P6 has 0, and total float matched P6 on
            # 120 of 201 incomplete rows against 141 with it (201 once the
            # SS-lag rule is also applied).
            # FA — each successor's bound comes back LESS the unexpired part
            # of that link's lag, mirroring _done_drive: forward the lag
            # still running at the data date is laid on the stamp, so
            # backward it is taken off (the measured file showed P6 applying
            # only the unexpired part backward on an SS + 96 h link). A lag
            # that had run out by the data date leaves the bound alone, as
            # before; no data date, no unexpired part.
            if schedule_mode == 'retained_logic':
                _lpt = None
                for s in succ_map.get(code, []):
                    snode = nodes.get(s['to_code'])
                    if not snode:
                        continue
                    if snode['is_complete']:
                        _b = snode.get('rl_late_passthrough')
                    elif s['type'] in ('FF', 'SF'):
                        _b = _lf_instant_of(snode)
                    else:
                        _b = snode['ls']
                    if _b is not None and dd_num > 0:
                        # (silent: the forward walk of the same link already
                        # disclosed any missing calendar)
                        _s_cal = _lag_cal_for(node, snode)
                        _rl = _unexpired_lag(_done_actual(node, s['type']), s['lag_days'],
                                             _s_cal, dd_num)
                        if _rl:
                            _b = _lag_back_from_instant(
                                _b, _rl, _s_cal, alerts=[],
                                ctx=f'backward unexpired lag {code}->{snode["code"]}')
                    if _b is not None and (_lpt is None or _b < _lpt):
                        _lpt = _b
                if _lpt is not None:
                    node['rl_late_passthrough'] = _lpt
                elif (open_critical and not any(nodes.get(s['to_code']) for s in succ_map.get(code, []))
                        and code not in _oc_linked):
                    # OC (v2.10.11) — under "Make open-ended activities
                    # critical" completed work with no successor at all is an
                    # open end, and hands back the date it carries (see
                    # cpm_hours). JS paired site: the same block.
                    node['rl_late_passthrough'] = _stamp_of(node)
            continue
        node_cal = _cal_for(node)
        succs = succ_map.get(code, [])
        min_lf = node['lf']
        # v2.9.27 — audit MED R6 PAIRED FIX (JS + Python in lockstep).
        # Per SCL Protocol §4 / AACE 29R-03 §4.3.D.5.a retained-logic, completed
        # successors are removed from CP propagation. JS paired site is
        # cpm-engine.js:2073. INFO alert emitted on JS side; Python
        # tracks the count for diagnostic parity.
        skipped_completed_succ = 0
        # SS/SF successors constrain the predecessor's START. In standard CPM
        # a bound on LS is equally a bound on LF one duration later, so the
        # bound is converted below and folded into the same min() as every
        # other drive. PAIRED FIX (JS + Python in lockstep): the JS site is
        # the _minLSBound handling in cpm-engine.js's backward loop.
        #
        # B2 (the "P6 alignment wave") removed that conversion and bounded LS
        # only, leaving LF at the seed, so TF = LF - EF was measured to
        # project end and any activity whose successors are all SS or SF was
        # reported float-rich. B2 was fitted to capture cases 02 and 04, in
        # which the SS/SF predecessor is the network's LAST activity, so its
        # TF is 0 under either rule and they proved nothing. Reverting it took
        # four real exports to 100% exact against P6's own stored
        # ES/EF/LS/LF/TF with no field regressing on any file.
        min_ls_bound = None
        _ml_want = _ms_zero(node)
        _mlc = []
        if succs:
            min_lf = None
            for s in succs:
                snode = nodes.get(s['to_code'])
                if not snode:
                    continue
                # PT — a completed successor bounds this activity only with the
                # late date it passes back from ITS successors (retained
                # logic); with none it is skipped as before.
                _s_ls = snode['ls']
                _s_lf_inst = None
                if snode.get('is_complete'):
                    _lpt = (snode.get('rl_late_passthrough')
                            if schedule_mode == 'retained_logic' else None)
                    if _lpt is None:
                        skipped_completed_succ += 1
                        continue
                    _s_ls = _s_lf_inst = _lpt
                # WD (P6 parity 2026-10-12) — under progress override the
                # links into a STARTED successor's start bound nothing on the
                # backward pass either, as they drive nothing forward: P6's
                # own F9 of project 4648 gives a predecessor linked FF and SS
                # to started work the late finish of the FF link, not the
                # earlier one of the SS link (5 rows); FS is inferred by the
                # same start / finish split. JS paired site: backward pass.
                elif (schedule_mode == 'progress_override' and s['type'] in ('FS', 'SS')
                        and date_to_num(snode.get('actual_start') or '') > 0):
                    continue
                # v2.9.42 PAIRED FIX - the backward lag walk must use the SAME
                # calendar the forward walk used, or the two stop being
                # inverses and manufacture float out of nothing. `node` is
                # the predecessor here and `snode` the successor.
                s_cal = _lag_cal_for(node, snode)
                t = s['type']
                lag = s['lag_days']
                drive = None
                ls_bound = None
                # v2.9.44 — the backward walk mirrors the forward one in
                # INSTANTS: the successor's late start is the instant it
                # must not start after (its late finish instant is the close
                # of its last late-worked day), the lag is retreated as
                # working time on the lag calendar from that instant, and the
                # result becomes THIS activity's bound on its own calendar -
                # the boundary after its latest workable day for a finish
                # bound (FS / FF), its latest workable day for a start bound
                # (SS / SF). Without this mirror the forward instants left the
                # two walks non-inverse: a Mon-Fri predecessor of a seven-day
                # successor was handed a Saturday late finish against its
                # Monday early-finish boundary and reported two days of
                # negative float in a network with no constraint.
                if t == 'FS':
                    _ctx = f'backward FS lag {code}->{snode["code"]}'
                    _inst = _lag_back_from_instant(_s_ls, lag, s_cal,
                                                   alerts=alerts, ctx=_ctx)
                    drive = _snap_fwd(_inst, node_cal, alerts=alerts, ctx=_ctx)
                elif t == 'SS':
                    _ctx = f'backward SS lag {code}->{snode["code"]}'
                    # SSL backward — mirror the forward rule: off a started
                    # predecessor only the unused part of the lag separates
                    # its late restart from the successor's late start.
                    _ss_lag = (_started_lag_left_back(node, lag, s_cal)
                               if _ss_off_started(node) else lag)
                    _inst = _lag_back_from_instant(_s_ls, _ss_lag, s_cal,
                                                   alerts=alerts, ctx=_ctx)
                    ls_bound = _snap_bwd(_inst, node_cal, alerts=alerts, ctx=_ctx)
                elif t == 'FF':
                    _ctx = f'backward FF lag {code}->{snode["code"]}'
                    if _s_lf_inst is None:
                        _s_lf_inst = _lf_instant_of(snode)
                    _inst = _lag_back_from_instant(_s_lf_inst, lag, s_cal,
                                                   alerts=alerts, ctx=_ctx)
                    drive = _snap_fwd(_inst, node_cal, alerts=alerts, ctx=_ctx)
                elif t == 'SF':
                    _ctx = f'backward SF lag {code}->{snode["code"]}'
                    if _s_lf_inst is None:
                        _s_lf_inst = _lf_instant_of(snode)
                    # SSL backward — as SS.
                    _sf_lag = (_started_lag_left_back(node, lag, s_cal)
                               if _ss_off_started(node) else lag)
                    _inst = _lag_back_from_instant(_s_lf_inst, _sf_lag, s_cal,
                                                   alerts=alerts, ctx=_ctx)
                    ls_bound = _snap_bwd(_inst, node_cal, alerts=alerts, ctx=_ctx)
                else:
                    _ctx = f'backward default {code}->{snode["code"]}'
                    _inst = _lag_back_from_instant(_s_ls, lag, s_cal,
                                                   alerts=alerts, ctx=_ctx)
                    drive = _snap_fwd(_inst, node_cal, alerts=alerts, ctx=_ctx)
                if _ml_want:
                    _mlc.append(_md_late(
                        snode, t, _s_ls, _s_lf_inst,
                        (_ss_lag if t == 'SS' else _sf_lag if t == 'SF' else lag),
                        s_cal, drive if ls_bound is None else ls_bound))
                if drive is not None and (min_lf is None or drive < min_lf):
                    min_lf = drive
                if ls_bound is not None and (min_ls_bound is None or ls_bound < min_ls_bound):
                    min_ls_bound = ls_bound
            if min_lf is None:
                min_lf = node['_seed_lf']
            # Convert the tightest SS/SF start bound into its late-finish
            # equivalent, one duration later on THIS activity's calendar (the
            # successor's calendar governed only the lag walk above). Applied
            # after the seed fallback and only when it tightens, so a start
            # bound falling later than the seed can never push LF outward.
            # min over successors of (ls_bound + duration) equals
            # (min ls_bound) + duration because the duration is constant, so
            # one conversion covers every SS/SF successor.
            if min_ls_bound is not None:
                lf_from_ls = _advance_workdays(
                    min_ls_bound, node['duration_days'], node_cal,
                    alerts=alerts, ctx=f'backward SS/SF LF-equivalent {code}')
                if lf_from_ls is not None and lf_from_ls < min_lf:
                    min_lf = lf_from_ls
            # v2.9.27 — INFO alert when completed successors were skipped
            # (matches JS cpm-engine.js:2110).
            if skipped_completed_succ > 0:
                alerts.append({
                    'severity': 'INFO',
                    'context': 'completed-succ-skipped-in-backward',
                    'message': (
                        f'{code}: {skipped_completed_succ} completed successor(s) '
                        f'skipped in backward propagation '
                        f'(retained-logic semantics; completed activities do not pull '
                        f'predecessor LF backward through historical dates).'
                    ),
                })

        # v2.9.7 — P6 constraint application (backward pass). Primary then
        # secondary; secondary tightens further. MC (H3): not, on a
        # milestone, a constraint of its other end.
        cstr = _ms_applied(node, 'constraint')
        cstr2 = _ms_applied(node, 'constraint2')
        # XP (H22, 18-Oct-2026) — an expected finish in force on work not yet
        # started lifts the Mandatory Finish pin: its date caps the late finish
        # as a Finish On or Before does (see cpm_hours). A start milestone is
        # left as it was. JS paired site: the same block in computeCPM.
        _xp_lift = bool(use_expected_finish and node.get('expected_finish') and not node['is_complete']
                        and not node.get('actual_start') and node.get('task_type') != 'TT_Mile'
                        and not any(_c and _c.get('type') == 'ALAP'
                                    for _c in (node.get('constraint'), node.get('constraint2'))))
        if _xp_lift:
            cstr, cstr2 = [dict(_c, type='FNLT') if (_c and _c.get('type') in ('MS_Finish', 'MFO')) else _c
                           for _c in (cstr, cstr2)]
        # UW (v2.9.52) — Mandatory Finish is dropped from the backward pass
        # too once the activity is under way (late finish = the project end
        # on the measured case); Finish On / Finish On or Before still cap LF.
        _uw_back = bool(node.get('actual_start')) and not node['is_complete']
        _uw_all = _uw_back and any(_c and _c.get('type') in _UNDERWAY_LATE_DROP_ALL for _c in (cstr, cstr2))
        cstr, cstr2 = [None if (_uw_back and _c and (_uw_all or _c.get('type') in _UNDERWAY_DROPPED_LATE_TYPES))
                       else _c for _c in (cstr, cstr2)]
        # PC (19-Oct-2026) — only the primary constraint pins. A second
        # constraint caps the late finish, a Mandatory Start or Mandatory Finish
        # in the second slot as a Start On or Before or a Finish On or Before
        # does (see cpm_hours; ZZ-CPP-XQR / -XQO / -XQN Q6-Q10). The JS engine
        # had, since v2.9.16, kept a primary pin against a tighter soft second
        # constraint and restored a mandatory second one's pin (F5-C); P6 does
        # neither. JS paired site: the same block in computeCPM.
        if cstr2 and cstr2.get('type') in ('MS_Finish', 'MFO'):
            cstr2 = dict(cstr2, type='FNLT')
        elif cstr2 and cstr2.get('type') == 'MS_Start':
            cstr2 = dict(cstr2, type='SNLT')
        _ml_by = None
        _ml_prev = min_lf
        min_lf = _apply_backward_lf_constraint(
            code, min_lf, cstr, node_cal, node['duration_days'], alerts)
        if min_lf != _ml_prev:
            _ml_by = cstr
        # MC (H12, 17-Oct-2026) — the project's late finish still caps a
        # mandatory pin: where the pin would put the late finish after the
        # seed (the Must Finish By), P6 keeps the seed, so the float goes
        # negative (ZZ-CPP-MSNP / -MSNR M1 M2 M4 M5 M9; H12-09 A1330). Before
        # the second constraint caps, as in cpm_hours. JS paired site: the same
        # block in computeCPM.
        if (isinstance(_ml_by, dict) and _ml_by.get('type') in ('MS_Start', 'MS_Finish', 'MFO')
                and node.get('_seed_lf') is not None and min_lf > node['_seed_lf']):
            min_lf = node['_seed_lf']
            _ml_by = None
        _ml_prev = min_lf
        min_lf = _apply_backward_lf_constraint(
            code, min_lf, cstr2, node_cal, node['duration_days'], alerts)
        if min_lf != _ml_prev:
            _ml_by = cstr2
        # EX (v2.9.57) — the external late finish caps the late finish. MX (H23,
        # 19-Oct-2026) — but not a primary mandatory pin on work not yet
        # started: the pin holds against it, as in cpm_hours (ZZ-CPP-MXE E6, E7
        # against E8). JS paired site: the same block in computeCPM.
        _pin_held = bool(cstr and cstr.get('type') in ('MS_Start', 'MS_Finish', 'MFO')
                         and not node.get('actual_start'))
        if node['external_late_finish'] and not _pin_held:
            _ext_lf_num = _external_late_finish_num(
                node['external_late_finish'], node_cal, ctx=f'external late finish {code}')
            if 0 < _ext_lf_num < min_lf:
                alerts.append({
                    'severity': 'WARN',
                    'context': 'external-date-applied',
                    'message': (f'{code}: external late finish {node["external_late_finish"]} '
                                f'caps the late finish (P6 TASK.external_late_end_date: a '
                                f'relationship to another project)'),
                })
                min_lf = _ext_lf_num
                _ml_by = 'ext'
        # OC (v2.10.11) — "Make open-ended activities critical": unfinished work
        # with no successor takes no later finish than its own early finish
        # (see cpm_hours). JS paired site: the same block in computeCPM.
        if (open_critical and not any(nodes.get(s['to_code']) for s in succs) and code not in _oc_linked
                and node['ef'] < min_lf):
            min_lf = node['ef']
            _ml_by = None

        node['lf'] = min_lf
        node['ls'] = _retreat_workdays(
            node['lf'], node['duration_days'], node_cal,
            alerts=alerts, ctx=f'backward {code}.LS')
        # Keep the tightest SS/SF start bound as an explicit floor on LS.
        # The LF equivalent above already bounds LF, but advance/retreat are
        # not exact inverses when either endpoint lands on a non-working day,
        # so LS is clamped directly rather than trusted to fall out of LF.
        if min_ls_bound is not None and min_ls_bound < node['ls']:
            node['ls'] = min_ls_bound
        # MD (P6 parity 2026-10-12) — the late instant P6 prints for a
        # zero-duration activity: the binding requirement, the earliest
        # candidate and a close beating an opening at the same number; a
        # constraint's own time (an opening only AT a working day's opening),
        # an external late finish or the project's finish a close. A finish
        # milestone's late instant is always a close: the close at or before
        # the requirement (P6's database: 11,700+ rows, every one a close),
        # and since v2.9.59 a zero-length task's too.
        if _ml_want and node['lf'] > 0:
            _fin = node['lf']
            if _ml_by == 'ext':
                _ml = (_boundary_to_instant(_fin, node_cal, alerts=[], ctx=code), False)
            elif _ml_by is not None:
                _o = _opening_before(date_to_num(_ml_by.get('date') or ''),
                                     _ml_by.get('time_minutes'), node_cal)
                _ml = ((_fin if _o else _boundary_to_instant(_fin, node_cal, alerts=[], ctx=code)), _o)
            else:
                _pick = [(c[1], c[2]) for c in _mlc if c[0] == _fin]
                if _pick:
                    _ml = min(_pick)
                elif _mlc and _fin != node['_seed_lf']:
                    _ml = min((c[1], c[2]) for c in _mlc)
                else:
                    _ml = (_boundary_to_instant(_fin, node_cal, alerts=[], ctx=code), False)
            _ml = _md_on_calendar(_ml[0], _ml[1], node_cal, False)
            # WD (P6 parity 2026-10-12) — and so is a zero-length TASK's: P6
            # puts every zero-duration activity but a start milestone at a
            # close late (whole-day rows in its database: 400 of 400
            # zero-length tasks, every finish milestone), and hands that close
            # to what drives it.
            if node.get('task_type') != 'TT_Mile' and _ml[1]:
                _ml = (_boundary_to_instant(_ml[0], node_cal, alerts=[], ctx=code), False)
            node['_ml_disp'], node['_ml_open'] = _ml
        # v2.9.12 T3.19 — recorded-actual-start precedence on the backward
        # pass. An activity with actual_start cannot have LS later than ES (it
        # already started, so drifting LS through float-rich successor logic
        # is physically impossible). Pin LS = ES, LF = EF (mirror of
        # completed-activity branch); the in-progress activity is on the
        # critical path of its own recorded actual.
        #
        # v2.9.13 F1-Bug1 — under P6 retained-logic (T3.18), EF was anchored
        # at max(actual_start, data_date) + remaining_duration. The previous
        # pin re-derived LF as ES + duration_days, which is LARGER than EF
        # for any partly-complete activity (rem < dur). That produced bogus
        # positive TF = duration_days - remaining_duration on in-progress
        # critical activities, dropping them OFF the critical path. Pinning
        # LF = EF directly preserves the retained-logic EF anchor and forces
        # TF = 0. Mirrors JS Section C fix.
        # B4 (capture 9b748cc case 10) - the T3.19 in-progress pin is
        # DELETED: P6 does not zero the float of started work. Late fields
        # carry the REMAINING-work late dates; display LS = actual start is
        # handled at stringify. JS paired site: B4 backward block.
        if node.get('actual_start') and not node['is_complete']:
            _rd = node.get('remaining_duration')
            if _rd is not None and math.isfinite(_rd) and _rd >= 0:
                node['remaining_late_start'] = _retreat_workdays(
                    node['lf'], _rd, node_cal,
                    alerts=alerts, ctx=f'rem-late-start {code}')
            else:
                node['remaining_late_start'] = node['ls']
            node['ls'] = node['remaining_late_start']
        # v2.9.42 PAIRED FIX — both float definitions published; `tf` takes the
        # one sched_float_type selected. FT_FF leaves `tf` byte-identical.
        # SR (v2.9.55) — start float of work under way runs from the restart.
        node['tf_finish'] = _round_half_up_to(node['lf'] - node['ef'], 3)
        node['tf_start'] = _round_half_up_to(node['ls'] - _start_float_from(node), 3)
        if _start_float_type:
            node['tf'] = node['tf_start']
        elif _float_type == 'FT_Min':
            node['tf'] = min(node['tf_start'], node['tf_finish'])
        else:
            node['tf'] = node['tf_finish']

    # v2.9.7 — ALAP post-pass. ALAP is a P6 constraint type; AACE 29R-03
    # does not define ALAP (constraint effects on the critical path:
    # §4.3.D.4). Only applied when the activity has no actual_start and is
    # not complete. v2.9.12 T4.26 — honoured on EITHER primary or secondary
    # slot. Mirrors JS v2.9.8 Bug B7.
    # AL (P6 parity 2026-10-10) — P6 slides ALAP work by its FREE float, not
    # its total float: the early dates move as late as they can go without
    # delaying any successor's EARLY dates, and the late dates stay the
    # backward pass's. Measured on P6 23.12's own F9 of real updates
    # (9-Oct-2026, private): a chain of three ALAP activities slid one behind
    # the other, the last up to its successor's early start and each earlier
    # one up to the next (total float 680 h left on each); an ALAP activity
    # whose successors start straight after it stayed put. Until v2.9.53 the
    # engine set the early dates to the late dates, past successors' early
    # starts (logic violated), and every later ALAP activity in the chain
    # followed: nine months off P6 on one row. The bound mirrors the backward
    # pass with the successors' EARLY anchors in place of their late ones,
    # walked in reverse topological order so an ALAP successor has already
    # slid; an open end slides to the project's early finish (where P6
    # measures an open end's free float).
    # AS (H1, 13-Oct-2026) — work under way slides too, its remaining work
    # from the restart (H1-03 A1170; ZZ-CPP-H1S L3 L4 L5 L8), and nothing caps
    # the slide at the late finish, started or not: with negative float the
    # early dates go past the late ones (L2 L4, total float -24 h; until now
    # the engine stopped at the late finish). Under progress override an SS /
    # SF link out of work already started holds nothing back (ZZ-CPP-H1S-O L8
    # slides to the project's finish). JS paired site: the ALAP post-pass.
    for c in reversed(order):
        n = nodes.get(c)
        if n is None:
            continue
        cstr = n.get('constraint')
        cstr2 = n.get('constraint2')
        is_alap = ((cstr and cstr.get('type') == 'ALAP') or
                   (cstr2 and cstr2.get('type') == 'ALAP'))
        if not is_alap:
            continue
        if n['is_complete']:
            continue
        _a_started = bool(n['actual_start'])
        _a_rd = n.get('remaining_duration')
        if _a_started and (n.get('restart') is None or _a_rd is None
                           or not math.isfinite(_a_rd) or _a_rd < 0):
            continue    # no remaining work to place
        _a_dur = _a_rd if _a_started else n['duration_days']
        _a_cur = n['restart'] if _a_started else n['es']
        _a_cal = _cal_for(n)
        _a_ctx = f'ALAP free float {c}'
        _ef_bound = None
        _ls_bound = None
        _seen = False
        for s in succ_map.get(c, []):
            sn = nodes.get(s['to_code'])
            if not sn or sn.get('is_complete'):
                continue
            if _a_started and schedule_mode == 'progress_override' and s['type'] in ('SS', 'SF'):
                continue
            # AP (H4, 14-Oct-2026): so does an FS or SS link into a successor
            # already under way, out of work under way or not started, as on
            # the backward pass (WD); FF and SF still bind (ZZ-CPP-H4S-A).
            if (schedule_mode == 'progress_override' and s['type'] in ('FS', 'SS')
                    and date_to_num(sn.get('actual_start') or '') > 0):
                continue
            _seen = True
            s_cal = _lag_cal_for(n, sn)
            lag = s.get('lag_days', 0) or 0
            _s_start = (sn['restart'] if (sn.get('actual_start') and sn.get('restart') is not None)
                        else sn['es'])
            t = s['type']
            # AU (H6, 16-Oct-2026) - an SS or SF lag out of work under way
            # bounds the slide with only its unexpired part, as the forward
            # pass and the free float count it; FS / FF lags in full
            # (ZZ-CPP-H6S-AN / -AY / -AS A1-A10, -BN / -BY B1-B6; H6-07
            # A1010). JS paired site: the ALAP post-pass.
            if _a_started and t in ('SS', 'SF'):
                lag = _started_lag_left(n, lag, s_cal)
            if t in ('FF', 'SF'):
                _inst = _lag_back_from_instant(_finish_instant(sn), lag, s_cal, alerts=[], ctx=_a_ctx)
            else:
                _inst = _lag_back_from_instant(_s_start, lag, s_cal, alerts=[], ctx=_a_ctx)
            if t in ('SS', 'SF'):
                _b = _snap_bwd(_inst, _a_cal, alerts=[], ctx=_a_ctx)
                if _ls_bound is None or _b < _ls_bound:
                    _ls_bound = _b
            else:
                _b = _snap_fwd(_inst, _a_cal, alerts=[], ctx=_a_ctx)
                if _ef_bound is None or _b < _ef_bound:
                    _ef_bound = _b
        if not _seen:
            _ef_bound = n['_ff_terminal']
        if _ls_bound is not None:
            _from_ls = _advance_workdays(_ls_bound, _a_dur, _a_cal, alerts=[], ctx=_a_ctx)
            if _ef_bound is None or _from_ls < _ef_bound:
                _ef_bound = _from_ls
        if _ef_bound is None:
            continue
        if _ef_bound <= n['ef']:
            continue
        _new_es = _retreat_workdays(_ef_bound, _a_dur, _a_cal, alerts=[], ctx=_a_ctx)
        if _ls_bound is not None and _new_es > _ls_bound:
            _new_es = _ls_bound
            _ef_bound = _advance_workdays(_new_es, _a_dur, _a_cal, alerts=[], ctx=_a_ctx)
        if _new_es <= _a_cur:
            continue
        alerts.append({
            'severity': 'WARN',
            'context': 'constraint-applied',
            'message': (f'ALAP on {c} slides {"the restart" if _a_started else "ES"} from '
                        f'{num_to_date(_a_cur)} to '
                        f'{num_to_date(_new_es)} (its free float; the late dates stand)'),
        })
        if _a_started:
            n['restart'] = _new_es
        else:
            n['es'] = _new_es
        n['ef'] = _ef_bound
        # v2.9.44 — the finish instant slides with the finish.
        if _a_dur > 0 or n.get('task_type') == 'TT_FinMile':
            n['ef_instant'] = _boundary_to_instant(
                n['ef'], _a_cal, alerts=alerts, ctx=f'finish instant {c}')
        else:
            n['ef_instant'] = n['ef']
        if n.get('task_type') == 'TT_FinMile' and n['duration_days'] == 0:
            # MD — slid by its free float to the close before its successor
            # (P6 23.12.1: A7, Wed 28-Oct 17:00).
            n['_ms_disp'], n['_ms_open'] = n['ef_instant'], False
        n['tf_finish'] = _round_half_up_to(n['lf'] - n['ef'], 3)
        n['tf_start'] = _round_half_up_to(n['ls'] - _start_float_from(n), 3)
        if _start_float_type:
            n['tf'] = n['tf_start']
        elif _float_type == 'FT_Min':
            n['tf'] = min(n['tf_start'], n['tf_finish'])
        else:
            n['tf'] = n['tf_finish']
        # v2.10.12 — the JS engine's invariant check after the slide: no
        # successor may now start (or finish) before this activity lets it;
        # a link the slide does not read is not checked. JS paired site: the
        # ALAP post-pass (alap-slide-violates-succ).
        for s in succ_map.get(c, []):
            bn = nodes.get(s['to_code'])
            if not bn or bn.get('is_complete'):
                continue
            if schedule_mode == 'progress_override' and (
                    (_a_started and s['type'] in ('SS', 'SF')) or
                    (s['type'] in ('FS', 'SS') and date_to_num(bn.get('actual_start') or '') > 0)):
                continue
            _refs = {'FS': (n['ef'], bn['es'], 'pred.EF > succ.ES'), 'SS': (n['es'], bn['es'], 'pred.ES > succ.ES'),
                     'FF': (n['ef'], bn['ef'], 'pred.EF > succ.EF'), 'SF': (n['es'], bn['ef'], 'pred.ES > succ.EF')}
            if s['type'] not in _refs:
                continue
            _pr, _sr, _desc = _refs[s['type']]
            if (s.get('lag_days', 0) or 0) == 0 and _pr > _sr:
                alerts.append({
                    'severity': 'WARN',
                    'context': 'alap-slide-violates-succ',
                    'message': ('ALAP slide on %s produced %s for %s relation to %s (successor dates are stale).'
                                % (c, _desc, s['type'], s['to_code'])),
                })

    for n in nodes.values():
        n['es_date'] = num_to_date(n['es'])
        n['ef_date'] = num_to_date(n['ef'])
        # v2.9.44 — the finish instant beside the boundary: the calendar day
        # whose opening the finish is (Saturday for a Friday 17:00 finish).
        if not n.get('ef_instant'):
            n['ef_instant'] = n['ef']
        n['ef_instant_date'] = num_to_date(n['ef_instant'])
        if n.get('actual_start') and not n['is_complete']:
            # B4 - display LS is the actual start; remaining-late calculus
            # exposed separately (mirrors the P6 grid and the JS emitter).
            n['ls_date'] = n['actual_start']
            if n.get('remaining_late_start') is not None:
                n['remaining_late_start_date'] = num_to_date(n['remaining_late_start'])
        else:
            n['ls_date'] = num_to_date(n['ls'])
        if n.get('restart') is not None:
            n['restart_date'] = num_to_date(n['restart'])
        if n.get('rl_passthrough'):
            # PT — the date a completed activity carries from unfinished work
            # (the instant, like ef_instant_date); es / ef stay its actuals.
            n['rl_passthrough_date'] = num_to_date(n['rl_passthrough'])
        n['lf_date'] = num_to_date(n['lf'])
        # v2.9.42 PAIRED FIX - inclusive companions to the exclusive boundary
        # dates. ef_date / lf_date are EXCLUSIVE (the opening of the day after
        # the last day worked); P6's Finish column prints the LAST WORKED DAY.
        # Both name the same instant - measured against P6's own stored
        # early_end_date on four real gate-passing exports the JS engine's ef
        # agrees on 577/577, 439/439, 408/408 and 194/194 activities with an
        # offset histogram of exactly {0: n} - but they are different STRINGS,
        # and a report printing ef_date beside an opposing expert's P6 print
        # looks one day out unless the convention is stated. Derived from the
        # same ef/lf; no computed value changes.
        # v2.9.48 - a COMPLETED activity's ef is its actual finish, not a
        # boundary the engine computed. When the finish carries P6's closing
        # time ('2026-01-09 16:00') its instant is the opening of the next
        # day, so the date itself is the last day worked, and retreating a
        # working day printed the day before the actual finish P6 prints (and
        # a Saturday finish on a Mon-Fri calendar as the Friday). lf equals ef
        # there. A date-only or morning finish is the opening of that day, the
        # documented boundary form (docs/api.md), and still retreats: the
        # display follows the instant successors are scheduled from.
        _bcal = cal_map.get(n.get('clndr_id', '')) if n.get('clndr_id') else None
        _lw_on_finish_day = (n['is_complete'] and n['ef'] > 0
                             and n['ef_instant'] > n['ef'])
        n['ef_last_worked_date'] = (
            (num_to_date(n['ef']) if _lw_on_finish_day else
             num_to_date(_retreat_workdays(n['ef'], 1, _bcal, alerts=[],
                                           ctx=f'ef last-worked {c}')))
            if n['ef'] > 0 else '')
        n['lf_last_worked_date'] = (
            (num_to_date(n['lf']) if _lw_on_finish_day else
             num_to_date(_retreat_workdays(n['lf'], 1, _bcal, alerts=[],
                                           ctx=f'lf last-worked {c}')))
            if n['lf'] > 0 else '')
        # MD (P6 parity 2026-10-12) — a milestone prints its instant's own
        # date for start and finish, early and late, as P6 does: a start
        # milestone (any zero-duration activity that is not a finish
        # milestone) starts at an opening, so its finish prints its start; a
        # finish milestone prints the close it sits at, or the opening; the
        # late side prints the late instant. es / ef / ls / lf, ef_date and
        # lf_date are unchanged. Until v2.9.57 a finish milestone at a close
        # printed its start a working day late and a start milestone its
        # finish a working day early (P6's database, 313 projects: 10,991
        # starts and 12,240 late starts of finish milestones, 2,035 finishes
        # of start milestones).
        if n['duration_days'] == 0 and not n['is_complete'] and not n.get('actual_start') \
                and n['es'] > 0:
            if n.get('task_type') == 'TT_FinMile' and n.get('_ms_disp'):
                _md = n['_ms_disp'] if n['_ms_open'] else n['_ms_disp'] - 1
                n['es_date'] = n['ef_last_worked_date'] = num_to_date(_md)
            elif n.get('task_type') != 'TT_FinMile':
                n['ef_last_worked_date'] = n['es_date']
            if n.get('_ml_disp'):
                _md = n['_ml_disp'] if n['_ml_open'] else n['_ml_disp'] - 1
                n['ls_date'] = n['lf_last_worked_date'] = num_to_date(_md)
        # v2.9.27 — audit R9 LOW PAIRED FIX. tf_working_days companion to
        # tf (calendar days). P6 reports float in working days on the
        # activity's own calendar; an expert quoting tf=13 against a
        # MonFri-cal activity will be impeached if P6 shows 10. Mirrors
        # JS cpm-engine.js:2270.
        # v2.9.42 PAIRED FIX - count over the window the selected float
        # definition names, not always over the finish window. FT_FF unchanged.
        if n['is_complete']:
            n['tf_finish_working_days'] = 0
            n['tf_start_working_days'] = 0
            n['tf_working_days'] = 0
        else:
            n_cal = cal_map.get(n.get('clndr_id', '')) if n.get('clndr_id') else None
            n['tf_finish_working_days'] = _count_float_days(n['ef'], n['lf'], n_cal)
            n['tf_start_working_days'] = _count_float_days(
                _start_float_from(n), n['ls'], n_cal)
            if _start_float_type:
                n['tf_working_days'] = n['tf_start_working_days']
            elif _float_type == 'FT_Min':
                n['tf_working_days'] = min(n['tf_start_working_days'],
                                           n['tf_finish_working_days'])
            else:
                n['tf_working_days'] = n['tf_finish_working_days']

    # v2.9.42 PAIRED FIX — impossible-negative-float invariant. In a CPM network
    # with no imposed deadline and no date-bearing constraint anywhere, the
    # backward pass is seeded from the network's own latest early finish, so
    # TF >= 0 is an ARITHMETIC IDENTITY — a negative total float there cannot be
    # a schedule fact and can only be an engine artifact. One such artifact is
    # live and measured: on a mixed-calendar network the relationship-lag walk
    # is not its own inverse when the anchor falls on a non-working day of the
    # lag calendar (predecessor on a 7-day calendar, duration 5 from 2026-01-05,
    # successor on Mon-Fri with FS+2, no constraint and no deadline anywhere,
    # produced predecessor lf 2026-01-09 against ef 2026-01-10, tf -1, flagged
    # critical). Negative float reads as "behind schedule" on an activity that
    # is not. Deliberately conservative: silent the moment ANY constraint or an
    # imposed project finish exists. Every affected activity is enumerated.
    _any_constraint = any(
        (n.get('constraint') or {}).get('type') or (n.get('constraint2') or {}).get('type')
        or n.get('external_early_start') or n.get('external_late_finish')
        for n in nodes.values()
    )
    # A Must Finish By (project_finish) is an imposed project finish: negative
    # float is then a schedule fact, as in the JS guard's `!_projectDeadlineNum`.
    if not _any_constraint and not _pf_day > 0:
        _impossible = [
            '%s (tf %s d, ef %s, lf %s)' % (c, nodes[c]['tf'],
                                            num_to_date(nodes[c]['ef']),
                                            num_to_date(nodes[c]['lf']))
            for c in order
            if not nodes[c]['is_complete'] and nodes[c]['tf'] < 0
        ]
        if _impossible:
            alerts.append({
                'severity': 'ALERT',
                'context': 'impossible-negative-float',
                'message': (
                    'IMPOSSIBLE_NEGATIVE_FLOAT: %d %s negative total float in a '
                    'network with NO imposed project finish and NO date-bearing '
                    'constraint on any activity. With a maxEF-seeded backward '
                    'pass that is arithmetically impossible, so this is an engine '
                    'artifact, not a schedule fact — the known cause is the '
                    'relationship-lag walk not being its own inverse across two '
                    'calendars. Do not report these as behind schedule. '
                    'Affected: %s.'
                    % (len(_impossible),
                       'activity carries' if len(_impossible) == 1 else 'activities carry',
                       '; '.join(_impossible))
                ),
            })

    # v2.9.27 — audit F24 PAIRED FIX. Free Float computation backported.
    # JS computed ff + ff_working_days; Python emitted neither — F24 was
    # documented as an intentional JS-only gap. v2.9.42 closed the remainder:
    # ff_signed_working_days is now assigned on the has-successors branch as
    # well, so all four free-float fields cross-validate. Only the
    # completed-activity branch still emits neither ff_signed nor
    # ff_signed_working_days, and neither does the JS engine, so those
    # comparisons are absent on both sides rather than one: 100 of them (50
    # ff_signed, 50 ff_signed_working_days) on the 127-fixture harness as
    # measured 2026-10-12, whose line reads 5133 / 5133 executed against a
    # 5233-comparison surface (validation/crossval-summary.json in the engine
    # repo carries the current figures). An opposing expert can rely on this
    # file for all four free-float fields on the has-successors path.
    # Mirrors JS cpm-engine.js:2289-2367.
    for c, n in nodes.items():
        if n['is_complete']:
            n['ff'] = 0
            n['ff_working_days'] = 0
            # and the signed pair, so all four compare on every activity
            # (13-Oct-2026; JS paired site)
            n['ff_signed'] = 0
            n['ff_signed_working_days'] = 0
            continue
        successors = succ_map.get(c, [])
        if not successors:
            # B5 (capture 9b748cc case 05) - published FF floors at zero;
            # the signed value is preserved in ff_signed as forensic signal.
            n_cal = cal_map.get(n.get('clndr_id', '')) if n.get('clndr_id') else None
            # MFB — with a Must Finish By the seed is not the early finish,
            # and P6 still measures an open end's free float to the early
            # finish (all 78 open ends of three P6 files).
            _ff_end = n['ef'] if _open_end_ff_held(n) else n['_ff_terminal']
            # SR (v2.9.55) — the finish window whatever float_type selected;
            # EX (v2.9.57) — to the early finish whatever caps the late finish,
            # none on an activity held by a mandatory date (_open_end_ff_held).
            n['ff_signed'] = _round_half_up_to(_ff_end - n['ef'], 3)
            n['ff_signed_working_days'] = _count_float_days(
                n['ef'], _ff_end, n_cal)
            n['ff'] = max(0, n['ff_signed'])
            n['ff_working_days'] = max(0, n['ff_signed_working_days'])
            continue
        min_slack = float('inf')
        binding_succ_code = ''
        binding_succ_type = ''
        # v2.9.42 PAIRED FIX — the endpoints of the winning slack measurement.
        binding_pred_anchor = None
        binding_succ_anchor = None
        for s in successors:
            sn = nodes.get(s['to_code'])
            if not sn:
                continue
            # B5 (capture 9b748cc case 09) - completed successors are
            # EXCLUDED from free float, mirroring backward propagation.
            # PT — and, mirroring it again, a completed successor that
            # carries a date from unfinished work is measured AT that date
            # (retained logic): an activity that drives its network through
            # completed work has no free float to give, where skipping the
            # completed successor reported its whole total float as free
            # (measured: six activities with P6 free float 0 reported 91 to
            # 131 working days).
            _sn_pt = 0
            if sn.get('is_complete'):
                # FF (P6 parity 2026-09-27) — under retained logic with a data
                # date the completed successor is measured at its STAMP (the
                # data date, the date it carries, or its resume date), not
                # skipped when it carries nothing: the demo's A2220 feeds the
                # completed A2290 and P6 gives it 10 working days of free float
                # to A2290's resume date at the filed date and 0 at the data
                # date at the corrected one, where skipping measured 43 to the
                # finish. JS paired site: the same block in the FF pass.
                _sn_pt = (_stamp_of(sn) if (schedule_mode == 'retained_logic' and dd_num > 0)
                          else _passthrough_of(sn))
                if not _sn_pt:
                    continue
                _sn_pt = _snap_fwd(_sn_pt, _cal_for(n), alerts=[], ctx='FF-slack PT')
            # v2.9.42 PAIRED FIX - walk the slack's lag on the SAME calendar the
            # forward pass walked it on, or free float is measured against an
            # anchor the schedule never used.
            if (schedule_mode == 'progress_override' and n.get('actual_start')
                    and s['type'] in ('SS', 'SF')):
                # SO (H2, 13-Oct-2026): under progress override an SS / SF link
                # out of work under way holds no free float (ZZ-CPP-H2S-RO)
                continue
            succ_cal = _lag_cal_for(n, sn)
            lag = s.get('lag_days', 0) or 0
            # Suppress duplicate alerts — forward pass already fired them.
            _slack_sink = []
            stype = s['type']
            # B4 (capture 9b748cc case 10) - slack against an in-progress
            # successor measures to its RESTART, not its historical actual.
            _sn_start_anchor = (sn['restart']
                                if (sn.get('actual_start') and not sn['is_complete']
                                    and sn.get('restart') is not None)
                                else sn['es'])
            # D1 (retained-logic P6 semantics wave 2026-09-02) — the
            # PREDECESSOR side of an SS/SF slack measurement uses the same
            # remaining-start reference the forward pass drove with
            # (_start_drive_src_for: restart for a started incomplete pred,
            # es otherwise). Same v2.9.42 principle as the lag calendar two
            # lines up: free float must be measured against the anchor the
            # schedule actually used, or a started SS-driving predecessor
            # reports phantom positive float against its own historical
            # actual start.
            # SR (H2, 13-Oct-2026): the slack runs from the restart under
            # either SS lag setting, with the lag the data date has not used
            # up; "lag from Actual Start" moves only the forward drive
            # (_ss_anchor_for). P6 probes ZZ-CPP-H2S-RN R2-R14, H2-03 A1160.
            _n_start_anchor = _start_drive_src_for(n)
            # SSL — and off a started predecessor the SS/SF slack is measured
            # from the unused part of the lag, the drive the forward pass used:
            # none into a completed successor, which carries the anchor itself.
            _start_lag = ((0 if sn.get('is_complete') else _started_lag_left(n, lag, succ_cal))
                          if _ss_off_started(n) else lag)
            if stype == 'FS':
                pred_anchor = _advance_workdays(n['ef'], lag, succ_cal,
                    alerts=_slack_sink, ctx='FF-slack FS')
                succ_anchor = _sn_start_anchor
            elif stype == 'SS':
                pred_anchor = _advance_workdays(_n_start_anchor, _start_lag, succ_cal,
                    alerts=_slack_sink, ctx='FF-slack SS')
                succ_anchor = _sn_start_anchor
            elif stype == 'FF':
                pred_anchor = _advance_workdays(n['ef'], lag, succ_cal,
                    alerts=_slack_sink, ctx='FF-slack FF')
                succ_anchor = sn['ef']
            elif stype == 'SF':
                pred_anchor = _advance_workdays(_n_start_anchor, _start_lag, succ_cal,
                    alerts=_slack_sink, ctx='FF-slack SF')
                succ_anchor = sn['ef']
            else:
                pred_anchor = _advance_workdays(n['ef'], lag, succ_cal,
                    alerts=_slack_sink, ctx='FF-slack default')
                succ_anchor = sn['es']
            if _sn_pt:
                # PT — a completed successor has zero remaining duration:
                # its start and finish are both the date it carries.
                succ_anchor = _sn_pt
            slack = succ_anchor - pred_anchor
            if slack < min_slack:
                min_slack = slack
                binding_succ_code = s['to_code']
                binding_succ_type = stype
                # v2.9.42 PAIRED FIX — keep the two instants the slack was
                # measured BETWEEN so the working-day conversion below counts
                # over the same window instead of re-anchoring on n['ef'].
                binding_pred_anchor = pred_anchor
                binding_succ_anchor = succ_anchor
        # Free Float is SIGNED — no Math.max(0, …) clamp. Over-constrained
        # networks (FNLT, FS-leads) report negative FF as forensic signal.
        # B5 (P6 alignment wave) - published FF floors at ZERO (P6
        # semantics, capture cases 05/09); the signed value is preserved
        # in ff_signed so the forensic negative-FF signal survives.
        if min_slack == float('inf'):
            # MFB — every successor skipped: measured as for an open end.
            ff_signed = (0 if _open_end_ff_held(n)
                         else _round_half_up_to(n['_ff_terminal'] - n['ef'], 3))
        else:
            ff_signed = _round_half_up_to(min_slack, 3)
        n['ff_signed'] = ff_signed
        n['ff'] = max(0, ff_signed)
        ff = n['ff']
        # FF/SF use binding successor's calendar; FS/SS use own.
        if binding_succ_type in ('FF', 'SF') and binding_succ_code:
            sn = nodes.get(binding_succ_code)
            ff_cal = (cal_map.get(sn.get('clndr_id', ''))
                      if sn and sn.get('clndr_id') else None)
        else:
            ff_cal = (cal_map.get(n.get('clndr_id', ''))
                      if n.get('clndr_id') else None)
        # v2.9.42 PAIRED FIX — free-float working-day conversion anchor, and
        # closure of the ff_signed_working_days parity gap on this branch.
        # `min_slack` is a CALENDAR-day difference measured between pred_anchor
        # (advance(n['ef'] or n['es'], lag) on the successor's calendar) and the
        # successor's anchor. The conversion used to count working days over
        # [n['ef'], n['ef'] + ff] — a window starting at the activity's early
        # finish rather than at the instant the slack was measured from, and for
        # SS/SF from a different FIELD entirely. Measured consequences (both
        # reproduced on the JS port): an FS+3 case returned ff_working_days 3
        # against tf_working_days 1 — free float exceeding total float, which is
        # impossible — where the measured window gives 1; and an SS+0 case
        # returned 2 where the true free float on the start anchor is 3.
        # Checked against P6's own stored free_float_hr_cnt without the engine
        # in the loop: over 46 real exports with a demonstrably fresh free-float
        # column (14,123 rows), on the 313 rows whose binding link carries a lag
        # the EF-anchored window reproduces P6 on 255 (81.5%) and this
        # lag-anchored window on 286 (91.4%). Zero-lag FS rows are identical
        # under both windows, which is why the defect hid.
        # ff_signed_working_days is now emitted on this branch too; it was
        # previously left unset here, which made the crossval field guard SKIP
        # 61 comparisons rather than compare them — the reason both ports could
        # carry the identical anchor error and stay green.
        _ff_from = binding_pred_anchor if binding_pred_anchor is not None else n['ef']
        _ff_to = (binding_succ_anchor if binding_succ_anchor is not None
                  else (n['ef'] if _open_end_ff_held(n) else n['_ff_terminal']))
        n['ff_signed_working_days'] = _count_float_days(
            _ff_from, _ff_to, ff_cal)
        n['ff_working_days'] = max(0, n['ff_signed_working_days'])
    # FZ (H23, 19-Oct-2026) — As Late As Possible work holds no free float, as P6
    # prints it on every unfinished As Late As Possible activity (see cpm_hours;
    # ZZ-CPP-AFF F1); FP: not under "Calculate multiple float paths"
    # (ZZ-CPP-HSM), except, where the paths end at an activity set in P6, on
    # work that is neither it nor leads into it (FK). JS paired site: the same
    # block in computeCPM.
    #
    # FK (20-Oct-2026) — the activity "Calculate multiple float paths" ends at,
    # set in P6's Schedule Options (SCHEDOPTIONS
    # key_activity_for_multiple_longest_paths). Under it P6 holds no free float
    # on As Late As Possible work that is neither that activity nor leads into
    # it, as with the option off; the end activity and every activity leading
    # into it keep theirs, whatever the number of paths or their basis (P6
    # rounds 11-13: ZZ-CPP-KEA, -KEB, -KF1 to -KF4, -KG1 to -KG4). With no end
    # activity, or one that is not an activity of this network, nothing
    # changes. Measured on finish-to-start chains; the walk follows every
    # relationship type.
    _fp_lead = None
    if _multiple_float_paths and _fp_end_code:
        if _fp_end_code in nodes:
            _fp_lead = {_fp_end_code}
            stack = [_fp_end_code]
            while stack:
                at = stack.pop()
                for r in pred_map.get(at, []):
                    if r['from_code'] not in _fp_lead:
                        _fp_lead.add(r['from_code'])
                        stack.append(r['from_code'])
        else:
            alerts.append({
                'severity': 'INFO',
                'context': 'float-path-end-not-in-network',
                'message': ('The float paths end at %s, which is not an activity of this network; no free '
                            'float was held for it, as P6 does with an end activity it cannot resolve.'
                            % json.dumps(_fp_end_code)),
            })
    for c, n in nodes.items():
        if _multiple_float_paths and not (_fp_lead is not None and c not in _fp_lead):
            continue
        if n['is_complete'] or not any((k or {}).get('type') == 'ALAP'
                                       for k in (n.get('constraint'), n.get('constraint2'))):
            continue
        if n['ff_signed'] > 0:
            n['ff_signed'] = 0
        if n['ff_signed_working_days'] > 0:
            n['ff_signed_working_days'] = 0
        n['ff'] = 0
        n['ff_working_days'] = 0

    critical = {c for c, n in nodes.items() if n['tf'] <= 0.0 and not n['is_complete']}

    # FA — disclosure. P6 lists completed activities whose actual dates fall
    # after the data date in its schedule log ("Activities with Actual Dates
    # > Data Date") and drives their successors from the data date instead
    # (_done_drive). The engine does the same, so it says so, once, naming
    # every such activity in input order.
    if dd_num > 0:
        _future = []
        _fa_seen = set()
        for _aa in activities:
            if not _aa or not _aa.get('code') or _aa['code'] in _fa_seen:
                continue
            _fa_seen.add(_aa['code'])
            _nn = nodes.get(_aa['code'])
            if not _nn or not _nn['is_complete']:
                continue
            _parts = []
            if _nn.get('as_instant', 0) > dd_num:
                _parts.append('actual start ' + _nn['actual_start'])
            if _nn['actual_finish'] and _nn['ef_instant'] > dd_num:
                _parts.append('actual finish ' + _nn['actual_finish'])
            if _parts:
                _future.append('%s (%s)' % (_aa['code'], ', '.join(_parts)))
        if _future:
            alerts.append({
                'severity': 'WARN',
                'context': 'actual-after-data-date',
                'message': (
                    'ACTUAL_AFTER_DATA_DATE: %d completed %s an actual date after '
                    'the data date %s: %s. P6 does not drive a successor from an '
                    'actual date recorded after the data date: it schedules the '
                    'successor from the data date (or the later date the '
                    'completed activity carries from unfinished work) plus the '
                    'part of the lag not yet run out, and lists these rows in its '
                    'schedule log under "Activities with Actual Dates > Data '
                    'Date". This engine does the same; the recorded actual dates '
                    'are left as they are.'
                    % (len(_future),
                       'activity records' if len(_future) == 1 else 'activities record',
                       data_date, '; '.join(_future))
                ),
            })


    # B4 parity (2026-08-11, surfaced by crossval F48) — out-of-sequence
    # progress detection, ported from the JS engine (v2.9.3/T3.21/R8 line).
    # Emits the same three signals with identical severities so the alert
    # surface stays in lockstep: 'out-of-sequence' ALERT for completed or
    # in-progress activities with unstarted predecessors, 'out-of-sequence'
    # ALERT for successors that started before a predecessor did, and
    # 'post-data-date-actual' WARN for predecessor actuals after the
    # data date (retroactive-edit signature).
    _act_by_code = {}
    _act_start_num_by_code = {}
    for _aa in activities:
        if _aa and _aa.get('code'):
            _act_by_code[_aa['code']] = _aa
            if _aa.get('actual_start'):
                _act_start_num_by_code[_aa['code']] = date_to_num(_aa['actual_start'])
    for a in activities:
        if not a or not a.get('code'):
            continue
        if not a.get('actual_start') and not a.get('is_complete'):
            continue
        preds = pred_map.get(a['code'], [])
        _unstarted = []
        _premature = []
        _post_dd = []
        _fs_overlap = []
        _a_start_num = _act_start_num_by_code.get(a['code'], 0) if a.get('actual_start') else 0
        for p in preds:
            pred_node = nodes.get(p['from_code'])
            if not pred_node:
                continue
            pred_act = _act_by_code.get(p['from_code'])
            if not pred_act:
                continue
            if not pred_act.get('actual_start') and not pred_act.get('is_complete'):
                _unstarted.append(p['from_code'])
                continue
            _is_premature = False
            if _a_start_num > 0 and pred_act.get('actual_start'):
                _p_start_num = _act_start_num_by_code.get(
                    p['from_code'], date_to_num(pred_act['actual_start']))
                if _p_start_num > 0 and _p_start_num > _a_start_num:
                    _is_premature = True
                    _premature.append((p['from_code'], pred_act['actual_start']))
                if dd_num > 0 and _p_start_num > 0 and _p_start_num > dd_num:
                    _post_dd.append((p['from_code'], pred_act['actual_start']))
            # FS overlap (JS paired site: the out-of-sequence scan in
            # cpm-engine.js). FS with no lead only; a predecessor already
            # reported as unstarted or premature is not reported twice; a
            # positive lag is not added to the predecessor's finish.
            if (not _is_premature and _a_start_num > 0 and p.get('type') == 'FS'
                    and not ((p.get('lag_days') or 0) < 0)):
                if pred_act.get('actual_finish'):
                    if (_actual_minute_key(pred_act['actual_finish'])
                            > _actual_minute_key(a['actual_start'])):
                        _fs_overlap.append('%s (finished %s)'
                                           % (p['from_code'], pred_act['actual_finish']))
                elif not pred_act.get('is_complete'):
                    _fs_overlap.append('%s (in progress, no actual finish)' % (p['from_code'],))
        if _unstarted:
            _label = 'is complete' if a.get('is_complete') else 'is in progress'
            alerts.append({
                'severity': 'ALERT',
                'context': 'out-of-sequence',
                'message': 'Activity %s %s but %d predecessor(s) have no '
                           'actual_start (retained-logic anomaly): %s'
                           % (a['code'], _label, len(_unstarted), ', '.join(_unstarted)),
            })
        if _premature:
            _prem_list = ', '.join('%s (started %s)' % x for x in _premature)
            alerts.append({
                'severity': 'ALERT',
                'context': 'out-of-sequence',
                'message': 'Activity %s started %s but %d predecessor(s) '
                           'started AFTER it (retained-logic anomaly): %s'
                           % (a['code'], a.get('actual_start'), len(_premature), _prem_list),
            })
        # FS overlap: WARN, distinct context and code, not in the strict-mode
        # fatal set (P6 accepts and schedules this progress). Same message
        # as the JS engine. No date or float changes.
        if _fs_overlap:
            alerts.append({
                'severity': 'WARN',
                'context': 'out-of-sequence-fs-overlap',
                'code': 'out-of-sequence-fs-overlap',
                'message': 'Activity %s started %s before %d FS predecessor(s) '
                           'finished (as-built overlap of FS logic, which P6 '
                           'permits; disclosed, not fatal): %s'
                           % (a['code'], a.get('actual_start'), len(_fs_overlap),
                              ', '.join(_fs_overlap)),
            })
        if _post_dd:
            _dd_list = ', '.join('%s (started %s)' % x for x in _post_dd)
            alerts.append({
                'severity': 'WARN',
                'context': 'post-data-date-actual',
                'message': 'Activity %s has %d predecessor(s) with '
                           'actual_start AFTER the data_date (%s). Actuals '
                           'after the schedule update window are a '
                           'retroactive-edit signature: %s'
                           % (a['code'], len(_post_dd), data_date, _dd_list),
            })

    _hours = _hours_pass(
        activities, relationships, nodes, data_date=data_date, cal_map=cal_map,
        project_calendar=project_calendar, schedule_mode=schedule_mode,
        relationship_lag_calendar=relationship_lag_calendar, float_type=_float_type,
        ss_lag_from=_ss_lag_from, project_finish=project_finish,
        use_expected_finish=use_expected_finish, use_external_dates=use_external_dates, alerts=alerts,
        open_critical=open_critical, open_critical_linked=sorted(_oc_linked),
        multiple_float_paths=_multiple_float_paths,
        float_path_lead=sorted(_fp_lead) if _fp_lead is not None else None)
    if _lag_cal_alert is not None:
        # LA (13-Oct-2026): now that the hours pass has run, say which figures
        # walk the lag as P6 does. JS paired site after the _hoursPass call.
        _lag_cal_alert['message'] = _lag_calendar_alert_message(
            relationship_lag_calendar, _hours, project_calendar, cal_map)
    if _hours.get('applied'):
        # With the hours pass applied the printed dates and the float in hours
        # are exact, so the day pass's SUB_DAY_LAG_ROUNDED ALERT becomes an
        # INFO that says so (Dana, 12-Oct-2026; JS paired site after the
        # _hoursPass call). The day numbers stay rounded.
        for _a in alerts:
            if (isinstance(_a, dict) and _a.get('severity') == 'ALERT'
                    and str(_a.get('message', '')).startswith('SUB_DAY_LAG_ROUNDED:')):
                _a['severity'] = 'INFO'
                _a['message'] = ('Day numbers only - the printed dates and the float in hours come from the hours '
                                 'pass, to the minute (result.hours): ' + _a['message'])
        # PF (v2.10.1) - critical is P6's: total float at or below zero in
        # hours (P6's database: 95,006 of 95,006, against 94,703 on the whole-
        # day float). An activity the pass left without float keeps the day
        # pass's test.
        critical = {c for c, n in nodes.items() if not n['is_complete'] and (
            n['tf'] <= 0.0 if n.get('tf_hours') is None else n['tf_hours'] <= 0)}
    # LE (candidate): the dates of every level of effort, from the hours pass's
    # instants (see _level_of_effort_pass). JS paired site after _hoursPass.
    _loe = _level_of_effort_pass(
        activities, relationships, nodes, _hours, data_date=data_date, cal_map=cal_map,
        project_calendar=project_calendar, relationship_lag_calendar=relationship_lag_calendar, alerts=alerts,
        float_type=_float_type, schedule_mode=schedule_mode)
    # Mirror computeCPM: retain fatal contexts for unresolved rows and links.
    if _loe.get('applied') and loe_checks:
        dated = {c for c, row in _loe['activities'].items()
                 if row.get('early_start_dt') and row.get('early_finish_dt')}
        skipped = {(link['from_code'], link['to_code']) for row in _loe['activities'].values()
                   for link in row['links_not_followed']}
        for alert, code, fc, tc, rt in loe_checks:
            if code in dated:
                message = 'Activity %s dated separately from the CPM network.' % code
            elif ((fc in dated or tc in dated) and (fc in dated or fc in nodes)
                  and (tc in dated or tc in nodes) and (fc, tc) not in skipped):
                message = 'Relationship %s->%s %s belongs to the level of effort pass.' % (fc, tc, rt)
            else:
                continue
            alert.update(context='loe-separate', severity='INFO', message=message)
    if _hours.get('applied') and _hours.get('driver_withheld'):
        # DG (v2.10.16): say which activities lost their driving
        # predecessor to the check in _hours_pass, and why. JS paired site:
        # after the _hoursPass call.
        _w = _hours['driver_withheld']
        alerts.append({
            'severity': 'ALERT', 'context': 'driver-withheld-part-day',
            'message': ('Driving predecessor withheld on ' + str(len(_w)) + ' activit'
                        + ('y' if len(_w) == 1 else 'ies')
                        + ' (' + ', '.join(str(x) for x in _w) + '): the whole-day pass picks the driver in whole '
                        'days, and on this part-day work the predecessor it picked is not among those whose links '
                        'set the latest start in the hours pass. The dates and float are unaffected. Each node '
                        'keeps the whole-day choice and that set (minutes_binding) on driving_predecessor (type '
                        'WITHHELD). The set leaves out the data date, constraints and external dates and is not a '
                        'reported driver: read the driving relationship from P6, or trace it by hand.'),
        })

    return {
        'nodes': nodes,
        'project_finish_num': max_ef,
        # HR (hours engine) - whether the network was also scheduled in hours
        # and minutes, and P6's project finish instant when it was.
        'hours': _hours,
        'project_finish': num_to_date(max_ef),
        'critical_codes': critical,
        'topo_order': order,
        'alerts': alerts,
        # v2.9.42 PAIRED FIX — every activity dropped by the TT_LOE / TT_WBS
        # rule, in input order. Mirrors JS result.excluded_by_task_type.
        'excluded_by_task_type': excluded_by_task_type,
        # LE (candidate) — the dates of each level of effort left out above, as
        # P6 derives them (see _level_of_effort_pass). Mirrors JS
        # result.level_of_effort.
        'level_of_effort': _loe,
        # The conventions this engine ran under, declared so a deliverable can
        # state which ones produced its dates (skill_manifest reads them off
        # the result; test_calendar_conventions pins the surface). The finish
        # boundary is fixed behaviour; the lag calendar and float definition
        # report the values the run actually resolved (the v2.9.43 skills
        # catch-up made both configurable — see relationship_lag_calendar /
        # float_type above — so the manifest now reports the resolved mode
        # rather than a hardcoded label):
        #   finish boundary  — ef_date = num_to_date(ef), and ef is the
        #     boundary AFTER the last worked day, so it is EXCLUSIVE.
        #   lag calendar     — every lag walk above passes _lag_cal_for(...).
        #   float definition — tf per _float_type (FT_FF default: lf - ef).
    }


# =============================================================================
# D7 (retained-logic P6 semantics wave 2026-09-02) — CALENDAR.clndr_data
# decoder. Python parity port of cpm-engine.js decodeClndrData. P6 serializes
# each calendar's weekly shift pattern and dated exceptions into the
# clndr_data blob:
#
#   (0||CalendarData()(
#      (0||DaysOfWeek()(
#         (0||1()())                                  <- day 1 = Sunday, off
#         (0||2()((0||0(s|08:00|f|16:00)())))         <- Monday, one shift
#         ...))
#      (0||Exceptions()(
#         (0||0(d|40179)())                           <- serial, no shift = OFF
#         (0||0(d|45868)((0||0(s|08:00|f|17:00)())))  <- serial + shift = ON
#         ...))))
#
# Exception date values are Excel serials on the 1899-12-30 epoch. Output is
# the engine's day-level calendar shape ({work_days, holidays,
# special_workdays}) plus decoded per-day hours for characterization.
#
# Three grammar cases beyond the common form, measured on a private oracle
# corpus of real P6 22.x-24.x exports (51 calendars; after these fixes every
# one decodes with hours/day matching its own day_hr_cnt field):
#   1. Slot pairs serialized finish-first: (f|HH:MM|s|HH:MM). A legitimate
#      export variant on legal-typed records (census 2026-09-02: proven
#      GENUINE by stored dates on two default base calendars); corrupt only
#      in combination with an illegal clndr_type (see predicate below).
#   2. f|00:00 means midnight END of shift (1440 min), not 0 — '7x24' shift
#      calendars otherwise decode to negative day lengths.
#   3. s|00:00|f|00:00 is a full 24-hour working day — '24 Hours x 7 Days'
#      calendars otherwise decode as never-working.
#
# P6-FALLBACK EMULATION (forensic finding, not a repair): when a record
# trips the corrupt-record predicate below, P6's own scheduler demonstrably
# does NOT honour the record — measured on four independent real exports
# carrying such a record: every one of 130 unambiguous not-started spans on
# the assigned calendar walks Mon-Fri, zero forecast stamps land on the
# declared working Saturday, statutory holidays are worked, and every
# finish stamp closes at the DEFAULT calendar's closing time. P6 fell back
# to its internal Standard calendar: Mon-Fri, 8 h/day, NO exceptions. The
# decoder emulates exactly that fallback and reports
# `corrupt_fallback: True` so the caller can emit the forensic ALERT
# (decode_calendar_record below does, mirroring JS parseXER). The record's
# DECLARED pattern is still decoded (via fix 1) and returned in `declared`
# for disclosure.
#
# CORRUPT-RECORD PREDICATE (census-corrected 2026-09-02): a record is
# corrupt iff (a) its DaysOfWeek block contains at least one finish-first
# slot pair AND (b) its CALENDAR.clndr_type is NOT a legal P6 token
# (CA_Base / CA_Rsrc / CA_Project). A stored-date census over every
# finish-first record in the operating corpus (38 instances, 7 distinct
# records) proved that finish-first serialization ALONE is a legitimate
# export variant: two finish-first default base calendars were adjudicated
# GENUINE by P6's own stored dates (declared-exclusive span walks, the
# records' own holiday exceptions honoured, 17:00 closes), while the one
# proven-corrupt record — and only it, corpus-wide — carries the illegal
# type token 'CT_Project' where every legitimate project calendar in the
# same corpus (224 rows, including 141 from the same P6 vintages) says
# 'CA_Project'. The mangled type field is the corruption itself: P6 cannot
# bind the record and schedules its activities on the project default
# instead. Conjunct (b) therefore separates the classes perfectly on the
# corpus (11/11 corrupt instances corrupt, 27/27 genuine or indeterminate
# instances genuine) and is the conservative choice for unseen records: a
# record failing only one conjunct keeps decoding as declared. A caller
# that does not supply `clndr_type` (or supplies a blank one) fails (b) by
# definition, preserving the fallback for type-less invocations.
# =============================================================================

_D7_SLOT_ANY = re.compile(
    r'(?:s\|(\d{1,2}:\d{2})\|f\|(\d{1,2}:\d{2}))'
    r'|(?:f\|(\d{1,2}:\d{2})\|s\|(\d{1,2}:\d{2}))')
_D7_FINISH_FIRST = re.compile(r'f\|\d{1,2}:\d{2}\|s\|\d{1,2}:\d{2}')
_D7_DAY_SEG = re.compile(r'^\(0\|\|([1-7])\(\)')
_D7_EXC_DATE = re.compile(r'd\|(\d{3,7}|\d{4}-\d{2}-\d{2})\b')
_D7_ISO_DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def _d7_block_after(text, anchor):
    """Contents of the parenthesised block that follows `anchor`."""
    i = text.find(anchor)
    if i < 0:
        return None
    j = text.find('(', i + len(anchor))
    if j < 0:
        return None
    if text[j:j + 2] == '()':
        j = text.find('(', j + 2)
        if j < 0:
            return None
    depth = 0
    for k in range(j, len(text)):
        ch = text[k]
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
            if depth == 0:
                return text[j + 1:k]
    return None


def _d7_segments_of(block):
    """Split a block into its top-level (...) segments."""
    segs = []
    depth = 0
    start = -1
    for k, ch in enumerate(block):
        if ch == '(':
            if depth == 0:
                start = k
            depth += 1
        elif ch == ')':
            depth -= 1
            if depth == 0 and start >= 0:
                segs.append(block[start:k + 1])
                start = -1
    return segs


def _d7_hhmm(s):
    p = s.split(':')
    return int(p[0]) * 60 + int(p[1])


def _d7_slots_of(seg):
    slots = []
    for m in _D7_SLOT_ANY.finditer(seg):
        if m.group(1) is not None:
            s = _d7_hhmm(m.group(1))
            f = _d7_hhmm(m.group(2))
        else:
            f = _d7_hhmm(m.group(3))
            s = _d7_hhmm(m.group(4))
        if f == 0:
            f = 1440   # fix 2 (and, with s=0, fix 3: full 24h day)
        if f > s:
            slots.append((s, f))
    return slots


def _d7_serial_to_date_string(raw_val):
    v = str(raw_val).strip()
    if _D7_ISO_DATE.match(v):
        try:
            date(int(v[0:4]), int(v[5:7]), int(v[8:10]))
        except ValueError:
            return ''
        return v
    try:
        serial = int(v, 10)
    except ValueError:
        return ''
    dt = date(1899, 12, 30) + timedelta(days=serial)
    if dt.year < 1970 or dt.year > 2099:   # same guard as the oracle harness
        return ''
    return dt.strftime('%Y-%m-%d')


_D7_LEGAL_CLNDR_TYPES = ('CA_Base', 'CA_Rsrc', 'CA_Project')


def decode_clndr_data(clndr_data, clndr_type=None):
    """Decode a P6 CALENDAR.clndr_data blob. Mirrors JS decodeClndrData."""
    out = {
        'decode_ok': False,
        'corrupt_fallback': False,
        'work_days': [],
        'holidays': [],
        'special_workdays': [],
        'week_hours': [0, 0, 0, 0, 0, 0, 0],   # hours/day, index 0=Sun..6=Sat
        'hours_per_day': None,
        'declared': None,
    }
    raw = '' if clndr_data is None else str(clndr_data)
    if not raw or '(' not in raw:
        return out

    week_minutes = [0, 0, 0, 0, 0, 0, 0]
    finish_first_in_week = False
    dow_block = _d7_block_after(raw, 'DaysOfWeek')
    if dow_block is not None:
        for seg in _d7_segments_of(dow_block):
            m = _D7_DAY_SEG.match(seg)
            if not m:
                continue
            js_dow = (int(m.group(1)) - 1) % 7   # P6 1=Sun..7=Sat -> 0=Sun..6=Sat
            if _D7_FINISH_FIRST.search(seg):
                finish_first_in_week = True
            mins = 0
            for sl in _d7_slots_of(seg):
                mins += sl[1] - sl[0]
            week_minutes[js_dow] = mins
    holidays = []
    specials = []
    exc_block = _d7_block_after(raw, 'Exceptions')
    if exc_block is not None:
        for seg in _d7_segments_of(exc_block):
            dm = _D7_EXC_DATE.search(seg)
            if not dm:
                continue
            ds = _d7_serial_to_date_string(dm.group(1))
            if not ds:
                continue
            if len(_d7_slots_of(seg)) > 0:
                specials.append(ds)
            else:
                holidays.append(ds)
    work_days = [i for i in range(7) if week_minutes[i] > 0]
    week_hours = [mn / 60 for mn in week_minutes]

    _legal_clndr_type = (
        str('' if clndr_type is None else clndr_type).strip()
        in _D7_LEGAL_CLNDR_TYPES)
    if finish_first_in_week and not _legal_clndr_type:
        # P6-fallback emulation (see header): finish-first slot pairs AND
        # an illegal clndr_type token. Mon-Fri, 8 h/day, NO exceptions —
        # P6's internal Standard calendar, as demonstrated by P6's own
        # stored dates. hours 8 is what the measured record class carries
        # in day_hr_cnt too; a corrupt record declaring different hours
        # would still fall back to 8 (INFERRED for that case — the corpus
        # only demonstrates the 8-hour fallback).
        out['corrupt_fallback'] = True
        out['decode_ok'] = False
        out['work_days'] = [1, 2, 3, 4, 5]
        out['week_hours'] = [0, 8, 8, 8, 8, 8, 0]
        out['hours_per_day'] = 8
        out['declared'] = {
            'work_days': work_days,
            'week_hours': week_hours,
            'holidays': holidays,
            'special_workdays': specials,
        }
        return out
    out['work_days'] = work_days
    out['week_hours'] = week_hours
    out['holidays'] = holidays
    out['special_workdays'] = specials
    out['decode_ok'] = len(work_days) > 0
    if work_days:
        out['hours_per_day'] = max(week_hours[d] for d in work_days)
    return out


def decode_calendar_record(clndr_id, clndr_name, clndr_data, alerts=None,
                           clndr_type=None):
    """Decode one CALENDAR row into engine calendar_info, mirroring the JS
    parseXER integration (cpm-engine.js Section D, D7 block).

    Returns a calendar_info dict directly usable in compute_cpm's cal_map
    ({work_days, holidays, special_workdays, hours_per_day, p6_fallback?}),
    or None when clndr_data is empty/undecodable (pre-D7 behaviour for
    minimal exports — no entry, no alert). A record that trips the
    corrupt-record predicate (finish-first slot pairs AND an illegal
    clndr_type token — pass the row's clndr_type; see decode_clndr_data)
    gets the P6 Standard-calendar fallback plus the forensic
    `calendar-corrupt-p6-fallback` ALERT appended to `alerts` (lockstep
    with the JS parseAlerts surface; parse-time, so computeCPM's
    crossval-compared alert surface is untouched in both engines).
    """
    if not clndr_data:
        return None
    dec = decode_clndr_data(clndr_data, clndr_type)
    if dec['corrupt_fallback']:
        cal = {
            'work_days': list(dec['work_days']),
            'holidays': [],
            'special_workdays': [],
            'hours_per_day': 8,
            'p6_fallback': True,
        }
        if isinstance(alerts, list):
            decl = dec.get('declared') or {}
            decl_wd = decl.get('work_days') or []
            decl_hrs = decl.get('week_hours') or []
            decl_max = 0
            for d in decl_wd:
                if d < len(decl_hrs) and decl_hrs[d] > decl_max:
                    decl_max = decl_hrs[d]
            alerts.append({
                'severity': 'ALERT',
                'context': 'calendar-corrupt-p6-fallback',
                'message': 'FORENSIC FINDING: calendar ' + str(clndr_id) +
                    ' (' + (clndr_name or 'unnamed') + ') carries a ' +
                    "corrupt CALENDAR record — its clndr_type field holds '" +
                    ('' if clndr_type is None else str(clndr_type)) +
                    "', not a legal P6 calendar-type " +
                    'token (CA_Base / CA_Rsrc / CA_Project), and its weekly ' +
                    'shift slots are serialized finish-first ' +
                    '((f|HH:MM|s|HH:MM)). P6 cannot bind such a record and ' +
                    'demonstrably scheduled the activities assigned to it on ' +
                    'its internal default Standard calendar (Mon-Fri, 8 h/day, ' +
                    'NO exceptions), not on the declared pattern (' +
                    str(len(decl_wd)) + ' working day(s)/week at ' +
                    ('%g' % decl_max) +
                    ' h/day). The engine emulates that fallback so its dates ' +
                    'match what P6 actually computed. The source record ' +
                    'should be repaired in the P6 database; dates computed ' +
                    'on the declared pattern would diverge from every P6 ' +
                    'reschedule of this file.',
            })
        return cal
    if dec['decode_ok']:
        return {
            'work_days': list(dec['work_days']),
            'holidays': list(dec['holidays']),
            'special_workdays': list(dec['special_workdays']),
            'hours_per_day': dec['hours_per_day'],
        }
    return None


# =============================================================================
# v2.9.14 F9 — Topology hash (Python parity port)
# =============================================================================
#
# Mirrors the JS computeTopologyHash byte-for-byte on the v2 canonical form.
# The Daubert dual-implementation claim ("the math is correct because two
# independent engines produce identical answers") was previously broken for
# `topology_hash` because Python had no equivalent function — the only
# verification path was JS-to-JS, which doesn't prove math, just stability.
# This port closes the gap.
#
# Canonical form v2 (matches JS):
#   line = JSON.stringify({code, dur, preds}, ['code','dur','preds','from','type','lag'])
#   canonical = lines.join('\n')   ← lines sorted by code
#   hash = 'v2:' + sha256(canonical).hex()
#
# Quantization: parseFloat(value) -> round(value * 1e6) / 1e6 prior to hashing.
# Non-finite -> 0 with COERCED_FIELD_IN_HASH alert (caller-visible).

_F9_QUANT = 1_000_000


def _f9_quantize(x):
    """Quantize x to 6 decimal places. Returns None if non-finite.

    Returns int when the quantized value is integral (matches JS JSON.stringify
    semantics where 5.0 serializes as `5`, not `5.0`).
    """
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(v):
        return None
    q = round(v * _F9_QUANT) / _F9_QUANT
    # JS-parity: emit int for integral values so JSON serialization matches
    # `5` rather than `5.0`.
    if q == int(q):
        return int(q)
    return q


def compute_topology_hash(activities, relationships):
    """Compute SHA-256 topology hash. Mirrors JS computeTopologyHash v2.

    Args:
        activities: list of {'code', 'duration_days'} dicts.
        relationships: list of {'from_code', 'to_code', 'type', 'lag_days'} dicts.

    Returns:
        dict with topology_hash (`v2:<sha256-hex>`), activity_count,
        relationship_count, algorithm ('sha256-canonical-v2'),
        canonical_byte_count, engine_version, alerts.
    """
    import hashlib
    import json

    if not isinstance(activities, list) or len(activities) == 0:
        return {
            'topology_hash': None,
            'activity_count': 0,
            'relationship_count': 0,
            # v2.9.27 — audit A12-M4 PAIRED FIX. algorithm: None when no hash
            # actually computed; reporting 'sha256-canonical-v2' for an
            # empty schedule was misleading. Matches JS cpm-engine.js:5490.
            'algorithm': None,
            'error': 'empty activity list',
            'engine_version': ENGINE_VERSION,
        }

    coercion_alerts = []
    dur_by_code = {}
    for a in activities:
        if not a or a.get('code') is None or a.get('code') == '':
            continue
        # v2.9.27 — audit A12-M1 PAIRED FIX. Coerce code to string at hash
        # boundary so a.code = 1 and a.code = '1' produce the same hash
        # (JSON pipelines sometimes emit numeric codes; parseXER emits
        # strings). Matches JS cpm-engine.js:5510.
        code = str(a['code'])
        dq = _f9_quantize(a.get('duration_days'))
        if dq is None:
            coercion_alerts.append({
                'severity': 'ALERT',
                'context': 'COERCED_FIELD_IN_HASH',
                'message': (
                    f'Activity {code} duration_days='
                    f'{json.dumps(a.get("duration_days"))} is non-finite; '
                    f'coerced to 0 for hash. Verify source XER.'
                ),
            })
            dur_by_code[code] = 0
        else:
            dur_by_code[code] = dq

    preds_by_code = {c: [] for c in dur_by_code}
    pred_seen = {c: set() for c in dur_by_code}
    for r in (relationships or []):
        if not r or r.get('from_code') in (None, '') or r.get('to_code') in (None, ''):
            continue
        # v2.9.27 — audit A12-M1 PAIRED FIX. Same string coercion as
        # activity code so {from: 1, to: 2} and {from: '1', to: '2'}
        # produce the same hash.
        from_str = str(r['from_code'])
        to_str = str(r['to_code'])
        if to_str not in preds_by_code:
            continue
        if from_str not in preds_by_code:
            continue
        ptype = (r.get('type') or 'FS').upper()
        lq = _f9_quantize(r.get('lag_days'))
        plag = 0 if lq is None else lq
        if lq is None and r.get('lag_days') not in (None, '', 0):
            coercion_alerts.append({
                'severity': 'ALERT',
                'context': 'COERCED_FIELD_IN_HASH',
                'message': (
                    f'Relationship {from_str}->{to_str} '
                    f'lag_days={json.dumps(r.get("lag_days"))} is non-finite; '
                    f'coerced to 0 for hash. Verify source XER.'
                ),
            })
        pkey = f'{from_str}\x1f{ptype}\x1f{plag}'
        if pkey in pred_seen[to_str]:
            continue
        pred_seen[to_str].add(pkey)
        preds_by_code[to_str].append({
            'from': from_str,
            'type': ptype,
            'lag': plag,
        })

    sorted_codes = sorted(preds_by_code.keys())
    lines = []
    for code in sorted_codes:
        dur = dur_by_code[code]
        preds_sorted = sorted(
            preds_by_code[code],
            key=lambda p: (p['from'], p['type'], p['lag']),
        )
        obj = {
            'code': code,
            'dur': dur,
            'preds': [
                {'from': p['from'], 'type': p['type'], 'lag': p['lag']}
                for p in preds_sorted
            ],
        }
        # JSON serialization must match JS JSON.stringify byte-for-byte:
        # - no extra whitespace (separators=(',', ':'))
        # - dict key order matches the replacer in JS: code, dur, preds, then
        #   from, type, lag within preds. Python dicts preserve insertion
        #   order, so we explicitly build with the right insertion order.
        lines.append(json.dumps(obj, separators=(',', ':')))

    canonical = '\n'.join(lines)
    sha = hashlib.sha256(canonical.encode('utf-8')).hexdigest()
    byte_count = len(canonical.encode('utf-8'))
    rel_count = sum(
        1 for r in (relationships or [])
        if r and r.get('from_code') not in (None, '') and r.get('to_code') not in (None, '')
    )
    # v2.9.27 — audit A12-M2 PAIRED FIX. Distinguish raw vs hashed
    # relationship counts. Verifiers recomputing the canonical form
    # count post-dedup edges; comparing against raw rel_count gives
    # a spurious mismatch.
    hashed_rel_count = sum(len(preds_by_code[c]) for c in preds_by_code)

    return {
        'topology_hash': 'v2:' + sha,
        'activity_count': len(sorted_codes),
        'input_relationship_count': rel_count,
        'relationship_count': rel_count,  # retained for backward compat
        'hashed_relationship_count': hashed_rel_count,
        'algorithm': 'sha256-canonical-v2',
        'canonical_byte_count': byte_count,
        'engine_version': ENGINE_VERSION,
        'alerts': coercion_alerts,
    }


__all__ = [
    'compute_cpm',
    'compute_topology_hash',
    'decode_clndr_data',
    'decode_calendar_record',
    'date_to_num',
    'num_to_date',
    'add_work_days',
    'subtract_work_days',
    'ENGINE_VERSION',
    'EPOCH_YEAR', 'EPOCH_MONTH', 'EPOCH_DAY',
]
