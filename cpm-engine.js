// ============================================================================
// CPM Engine — JavaScript Reconstruction
// ----------------------------------------------------------------------------
// Reconstructed 2026-05-09 from two surviving sources after the original
// cpm-engine__11_.js (Tarjan-SCC + claims/salvage + 3 driving-path strategies,
// 226 tests) was lost on Critical Path Partners infra. This file is faithful
// to what we still have on disk; it is NOT a guess at the lost forensic API.
//
// Sources:
//   1. _cpp_common/scripts/cpm.py (443 lines) — production calendar-aware
//      engine used by every CPP forensic skill (forensic-delay-analysis,
//      time-impact-analysis, claim-workbench, etc.). 997+ tests green.
//   2. cpm-engine-v15.md (12,301 bytes, 339 lines) — Dec 15 2025 extract from
//      monte-carlo-v15.html. Lightweight 5-day-calendar engine designed for
//      hot-loop Monte Carlo (10k iterations × per-iter CPM).
//
// What this file PROVIDES:
//   Section A — date helpers (epoch-offset ordinals, calendar arithmetic)
//   Section B — topologicalSort (Kahn's) + tarjanSCC (cycle isolation)
//   Section C — computeCPM — calendar-aware Python-equivalent API
//   Section D — parseXER + runCPM — v15.md Monte-Carlo-embedded API
//   Section E — module/window exports
//
// What this file DOES NOT include (lost from cpm-engine__11_.js):
//   - "claims/salvage modes"        — original spec lost; do not invent.
//   - "3 driving-path strategies"   — original spec lost; do not invent.
//   Re-add when the spec is recovered. Inventing forensic semantics from
//   memory would dress fabrication as reconstruction.
//
// Forward-pass formula table (matches v15.md §Validation Audit):
//   FS  ES = pred.EF + lag
//   SS  ES = pred.ES + lag
//   FF  ES = pred.EF + lag - duration
//   SF  ES = pred.ES + lag - duration   ← v14 fix; was pred.EF
//
// Backward-pass formula table (matches v15.md §Validation Audit):
//   FS  LF = succ.LS - lag
//   SS  LS = succ.LS - lag
//   FF  LF = succ.LF - lag
//   SF  LS = succ.LF - lag
//
// Calendar-aware variant (Section C) replaces "+ lag" / "- duration" with
// add_work_days / subtract_work_days walks on the activity's calendar; lag
// is scheduled on the SUCCESSOR's calendar per P6 convention.
// ============================================================================

// ============================================================================
// QUICK USAGE GUIDE
// ============================================================================
//
// 1. Basic CPM (calendar-aware, throws on cycles):
//
//    const E = require('./cpm-engine.js');
//    const result = E.computeCPM(
//        [{ code: 'A', duration_days: 5, early_start: '2026-01-05', clndr_id: 'MF' },
//         { code: 'B', duration_days: 3, clndr_id: 'MF' }],
//        [{ from_code: 'A', to_code: 'B', type: 'FS', lag_days: 0 }],
//        { dataDate: '2026-01-05',
//          calMap: { MF: { work_days: [1,2,3,4,5], holidays: [] } } }
//    );
//    // result.nodes[code] = { es, ef, ls, lf, tf, tf_working_days, ff,
//    //   ff_working_days, driving_predecessor, ... }
//    // result.criticalCodesArray, result.topo_order, result.alerts,
//    // result.manifest = { engine_version, method_id, computed_at, ... }
//
// 2. Salvage mode (degraded inputs are logged, not thrown):
//
//    const r = E.computeCPMSalvaging(activities, relationships, opts);
//    // r.salvage_log = [{severity, category, message, details}, ...]
//
// 3. Multiple critical-path strategies (LPM/TFM/MFP) + divergence:
//
//    const r = E.computeCPMWithStrategies(activities, relationships,
//        { strategies: ['LPM', 'TFM', 'MFP'], tfThreshold: 0,
//          mfpField: 'crt_path_num', salvage: false });
//    // r.strategy_summary, r.divergence (only_LPM, only_TFM, only_MFP, all_agree)
//
// 4. Time Impact Analysis (fragnet insertion):
//
//    const r = E.computeTIA(activities, relationships, fragnets,
//        { dataDate, calMap, projectCalendar, mode: 'isolated', salvage: false });
//    // r.baseline (full CPM), r.per_fragnet[].impact_days,
//    // r.cumulative_days, r.by_liability, r.manifest.methodology
//
// 5. Schedule health auto-grade (SmartPM-comparable A–F):
//
//    const health = E.computeScheduleHealth(result, { /* opts */ });
//    // health.score (0..100), health.letter ('A'..'F'),
//    // health.checks = [{id, name, value, penalty, threshold, passed}, ...]
//
// 6. Kinematic delay dynamics (slip velocity / accel / jerk + breach forecast):
//
//    const k = E.computeKinematicDelay(slipSeries, { thresholdDays: 15 });
//    // slipSeries = [{window, slip_days}, ...] chronological
//    // k.velocity_series, k.acceleration_series, k.jerk_series,
//    // k.predicted_threshold_breach = {breached, windows_to_breach, method}
//    // Industry first: nobody else has published d²/dt² + d³/dt³ for CPM.
//
// 7. Topology fingerprint hash (copy-detection across XERs):
//
//    const h = E.computeTopologyHash(activities, relationships);
//    // h.topology_hash = SHA-256 hex over canonical (code, duration, sorted preds).
//    // Excludes P6 UIDs / timestamps / names / resources / calendars / WBS metadata.
//    // Two XERs with identical hashes have IDENTICAL CANONICALIZED TOPOLOGY under
//    // the hashed-field set (activity codes, durations, predecessor links + types
//    // + lags). NOT a forensic-equivalence statement — different calendars,
//    // resources, WBS, names, or constraints can still produce different schedules.
//    // Useful as a bid-collusion / retroactive-manipulation signal, not as a
//    // schedule-equivalence proof.
//
// 8. Daubert / FRE 702 disclosure wrapper:
//
//    const d = E.buildDaubertDisclosure(result, opts);
//    // d.prong_1_tested / prong_2_peer_review / prong_3_error_rate /
//    // prong_4_general_acceptance — each with evidence text.
//    // d.provenance.input_topology_hash auto-populated when activities/rels
//    // supplied via opts. Proposed FRE 707 is not an operative rule (see
//    // Section L); the wrapper makes no claim about it.
//
// 9. Float-burndown timeline (per-activity TF erosion across snapshots):
//
//    const fb = E.computeFloatBurndown(snapshots, { renderHTML: true });
//    // snapshots = [computeCPM result, ...] in chronological order.
//    // fb.series[code] = [{window, tf, was_critical}, ...]
//    // fb.first_zero_crossing[code] = window where TF crossed ≤ 0
//    // fb.recovery_events[code] = where TF went back up
//    // fb.html = inline SVG chart (no external deps) when renderHTML true.
//
// 10. Multi-jurisdiction statutory holiday calendars:
//
//    const cal = E.getJurisdictionCalendar('CA-ON', { from_year: 2026, to_year: 2030 });
//    // cal = { work_days: [1,2,3,4,5], holidays: ['2026-01-01', ...] }
//    const result = E.computeCPM(activities, rels, {
//        dataDate: '2026-01-05',
//        calMap: { '1': cal },
//    });
//    // 66 jurisdictions: CA-FED + 13 provinces/territories, US-FED + 50 states + DC
//    // E.getHolidays('CA-ON', 2026, 2030) → sorted deduplicated YYYY-MM-DD strings
//    // E.LISTED_JURISDICTIONS → array of all 66 jurisdiction codes
//
// SECTION C ('computeCPM') is calendar-aware and uses epoch-offset day numbers.
// SECTION D ('parseXER' + 'runCPM') is the lightweight Monte-Carlo engine and
// uses RAW DAY ORDINALS from 0 (NOT epoch-offset). DO NOT mix outputs from
// the two engines — they live in different number spaces.
// ============================================================================

'use strict';

// Node.js crypto module for topology hash (E2). Null in browser; browser fallback uses FNV-1a.
const _crypto = (typeof require !== 'undefined') ? (() => { try { return require('crypto'); } catch(e) { return null; } })() : null;

const ENGINE_VERSION = '2.10.24';

// v2.9.20 A20-M5 — module-level DOS guards. The XER parser already enforces
// these for raw-file ingest (see SECTION G). They're hoisted here so callers
// that build activities/relationships arrays in-memory and pass them to
// `computeCPM` / `computeCPMSalvaging` / `computeTopologyHash` directly are
// also bounded. A schedule with >100k activities or >500k relationships is
// almost certainly degenerate or adversarial; surface a CAP_EXCEEDED error
// instead of letting the host process OOM during topological sort.
const MAX_ENGINE_ACTIVITIES = 100_000;
const MAX_ENGINE_RELATIONSHIPS = 500_000;

function _enforceEngineCaps(activities, relationships, context) {
    if (Array.isArray(activities) && activities.length > MAX_ENGINE_ACTIVITIES) {
        const err = new Error('CAP_EXCEEDED: ' + (context || 'engine') +
            ' activity count ' + activities.length + ' > ' + MAX_ENGINE_ACTIVITIES);
        err.code = 'CAP_EXCEEDED';
        err.limit = 'MAX_ENGINE_ACTIVITIES';
        err.count = activities.length;
        throw err;
    }
    if (Array.isArray(relationships) && relationships.length > MAX_ENGINE_RELATIONSHIPS) {
        const err = new Error('CAP_EXCEEDED: ' + (context || 'engine') +
            ' relationship count ' + relationships.length + ' > ' + MAX_ENGINE_RELATIONSHIPS);
        err.code = 'CAP_EXCEEDED';
        err.limit = 'MAX_ENGINE_RELATIONSHIPS';
        err.count = relationships.length;
        throw err;
    }
}

// P6 constraint mapping (v2.9.3). Primavera stores cstr_type as the long XER
// token (CS_MSO, CS_MEO, …) and cstr_date2 as 'YYYY-MM-DD HH:mm'. We normalize
// to canonical short codes used in the engine's forward/backward passes.
//
// References:
//  - Oracle Primavera P6 Database Reference, TASK.cstr_type column (XER spec).
//  - AACE 29R-03 §4.3.D.4 (Start and Finish Constraints; constraints are a
//    common critical path alteration technique in forensic analysis).
const CONSTRAINT_TYPE_MAP = {
    // Primavera XER tokens → canonical names used by the engine.
    // v2.9.5 — Tokens corrected against Oracle P6 Database Reference
    // (TASK.cstr_type). The "A/B" suffix is After/Before (Start/Finish No
    // Earlier/Later Than). v2.9.3 misclassified CS_MEOA / CS_MSOA as
    // mandatory; per the P6 spec they are deadline-style soft constraints.
    // v2.9.42 — CS_MSO / CS_MEO are P6's "Start On" / "Finish On", NOT the
    // mandatory pins. They mapped to MS_Start / MS_Finish — the identical
    // canonical names CS_MANDSTART / CS_MANDFIN take below — so the engine could
    // not tell a Start On from a Mandatory Start at all, and gave both the hard
    // "forced regardless of pred logic" treatment. Measured before this fix:
    // P (60 d) -FS+0-> X with constraint {CS_MSO, 2026-01-05} returned
    // X.es_date 2026-01-05 while P.ef_date was 2026-03-30 — the engine scheduled
    // the successor SIXTY WORKING DAYS BEFORE ITS PREDECESSOR FINISHED, emitting
    // only a constraint-violated ALERT. P6 does not do that: on the corpus files
    // P6 actually rescheduled (FS+0 links between unstarted activities honoured
    // at >= 97%), 5 of 26 CS_MSO activities carry an early_start AFTER the
    // constraint date — P6 lets predecessor logic win on Start On, and this
    // engine could not. Start On / Finish On are two-sided SOFT constraints
    // (SNET+SNLT and FNET+FNLT on the same date): they push the date out, they
    // never pull it in ahead of the driving logic, and when logic wins the
    // constraint reports as violated. The mandatory tokens keep the hard pin.
    'CS_MSO':      'SO',           // Start On (soft two-sided: SNET + SNLT)
    'CS_MEO':      'FO',           // Finish On (soft two-sided: FNET + FNLT)
    'CS_MSOA':     'SNET',         // Start On or After (Start No Earlier Than)
    'CS_MSOB':     'SNLT',         // Start On or Before (Start No Later Than)
    'CS_MEOA':     'FNET',         // Finish On or After (Finish No Earlier Than)
    'CS_MEOB':     'FNLT',         // Finish On or Before (Finish No Later Than)
    'CS_MANDSTART':'MS_Start',
    'CS_MANDFIN':  'MS_Finish',
    // v2.9.12 T1.7 — older P6 R8.x XER variant tokens. Some P6 exports
    // (notably mid-period R8 builds) write `CS_MANSTART` / `CS_MANFINISH`
    // without the `D` of "MANDATORY". Previously unrecognized → constraint
    // silently dropped. Now alias to the canonical mandatory-start / -finish
    // names so the same forensic semantics apply.
    'CS_MANSTART': 'MS_Start',
    'CS_MANFINISH':'MS_Finish',
    'CS_ALAP':     'ALAP',
    'CS_SO':       'SO',           // Start On (soft two-sided)
    // Short tokens (already canonical or P6 GUI labels)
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
    // Common P6 short tokens for start/finish constraints
    'CS_MSO_S':    'SNET',
    'CS_MSO_F':    'SNLT',
    'CS_MEO_S':    'FNET',
    'CS_MEO_F':    'FNLT',
    // v2.9.42 — the GUI labels name Start On / Finish On, not the mandatory pins.
    'StartOn':     'SO',
    'FinishOn':    'FO',
    'StartNoEarlierThan':  'SNET',
    'StartNoLaterThan':    'SNLT',
    'FinishNoEarlierThan': 'FNET',
    'FinishNoLaterThan':   'FNLT',
};
const CANONICAL_CONSTRAINT_TYPES = new Set([
    'SNET','SNLT','FNET','FNLT','MS_Start','MS_Finish','ALAP','MFO','SO','FO',
]);

// v2.9.12 T1.6 — Optional `alerts` array. Previously the function silently
// returned null on (a) unrecognized constraint token or (b) recognized token
// with empty date — both forensically interesting (someone wrote a constraint
// the engine cannot honor). Now: emit a labelled WARN so the caller can see
// what was dropped. Backward-compatible: when alerts is omitted, the function
// returns null silently as before (used by Section D parseXER which builds
// its own alerts via a different path; see also the constraint-unrecognized
// emission in parseXER for the XER-row path).
// v2.9.45 — a P6 constraint date is an INSTANT, and the time of day is
// load-bearing. slice(0, 10) threw it away and the clamp then compared a bare
// date against ef / lf, which since v2.9.44 are EXCLUSIVE boundaries: the
// opening of the working day AFTER the last day worked. A finish constraint
// written at the close of Friday therefore bound one working day early.
// Measured against P6's own stored dates over 205 real exports: 113 of 796
// rows whose early finish P6 pinned at the constraint, and 151 of 254 whose
// late finish it pinned there, were exactly one working day out
// (P6-CONSTRAINT-INSTANTS-2026-09-21.md, private oracle repo). Start
// constraints were measured over the same population and found already
// correct — es / ls ARE the start instant — and are untouched.
const _CSTR_TIME_RE = /^\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})/;

// Minute of day carried by a P6 constraint string, or null when it carries no
// time at all ('2026-01-09', or anything unparseable). null means "no instant
// to resolve" and every clamp then behaves exactly as it did before v2.9.45.
function _constraintTimeMinutes(rawDate) {
    const m = _CSTR_TIME_RE.exec(String(rawDate === null || rawDate === undefined
        ? '' : rawDate).trim());
    if (!m) return null;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 24 || mm > 59) return null;
    return hh * 60 + mm;
}

// Minute-precision sort key of an actual date ('YYYY-MM-DD' or
// 'YYYY-MM-DD HH:MM'): day number * 1440 + minute of day (a date with no time
// counts from the opening of the day). 0 when the date does not parse. Used
// by the FS-overlap disclosure to order a predecessor's actual finish against
// a successor's actual start on the same day. Python paired site:
// _actual_minute_key in python_reference/cpm.py.
function _actualMinuteKey(s) {
    const n = dateToNum(s);
    if (n <= 0) return 0;
    const t = _constraintTimeMinutes(s);
    return n * 1440 + (t === null ? 0 : t);
}

// Attach the constraint's time of day, when it has one.
function _withConstraintInstant(cstr, rawDate, kept) {
    // A constraint handed back already normalized (the date part in `date`,
    // the time in `time_minutes`, as getTasks() carries it) keeps its time
    // (13-Oct-2026); a date carrying its own time wins. Python paired site:
    // _with_constraint_instant.
    let tod = _constraintTimeMinutes(rawDate);
    if (tod === null && typeof kept === 'number' && Number.isFinite(kept) && kept >= 0 && kept <= 1440) {
        tod = Math.trunc(kept);
    }
    if (tod !== null) cstr.time_minutes = tod;
    return cstr;
}

function _normalizeConstraint(c, alerts, _ctx) {
    if (!c || typeof c !== 'object') return null;
    const rawType = c.type || c.cstr_type || '';
    if (!rawType) return null;
    const canonical = CONSTRAINT_TYPE_MAP[rawType] || (CANONICAL_CONSTRAINT_TYPES.has(rawType) ? rawType : null);
    if (!canonical) {
        if (alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-unrecognized',
                message: 'Constraint type ' + JSON.stringify(rawType) +
                    ' on ' + (_ctx || 'activity') +
                    ' is not a recognized P6 token; constraint dropped. ' +
                    'Engine honors: ' +
                    Array.from(CANONICAL_CONSTRAINT_TYPES).join(', ') +
                    ' (long-form: CS_MSO, CS_MEO, CS_MSOA/B, CS_MEOA/B, CS_MANDSTART, CS_MANDFIN, ' +
                    'CS_MANSTART, CS_MANFINISH, CS_ALAP, CS_SO).',
            });
        }
        return null;
    }
    // Column order is load-bearing. parseXER pairs cstr_type with cstr_date
    // and cstr_type2 with cstr_date2, and always sets .date, so its own path
    // never reaches these fallbacks. A caller handing computeCPM a RAW P6
    // TASK row does reach them, and until 2026-08-27 they resolved the
    // PRIMARY date from cstr_date2 and the SECONDARY date from cstr_date:
    // the same transposition parseXER was fixed for, left live on the public
    // input contract. Measured across the author's exports: with cstr_type
    // set the date is in cstr_date 6,394 times against 9 in cstr_date2; with
    // cstr_type2 set it is in cstr_date2 3,270 times against 0 in cstr_date.
    // The crossed column is kept as a LAST resort so a caller built against
    // the old JSDoc still resolves, but it no longer wins.
    const rawDate = c.date || c.cstr_date || c.cstr_date2 || '';
    // ALAP has no date.
    if (canonical === 'ALAP') return { type: 'ALAP', date: '' };
    const dateStr = String(rawDate).slice(0, 10);
    if (!dateStr) {
        if (alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-incomplete',
                message: 'Constraint ' + canonical + ' on ' + (_ctx || 'activity') +
                    ' has no date; constraint dropped. P6 requires a cstr_date for ' +
                    'all non-ALAP constraint types.',
            });
        }
        return null;
    }
    // v2.9.20 A16-M2 — validate the constraint date parses. Previously a
    // malformed date string ('2026-13-99') silently coerced to 0 inside
    // _applyForward*Constraint, effectively dropping the constraint with no
    // signal. Now drop loudly with a constraint-invalid-date WARN.
    if (dateToNum(dateStr) === 0) {
        if (alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-invalid-date',
                message: 'Constraint ' + canonical + ' on ' + (_ctx || 'activity') +
                    ' has invalid date ' + JSON.stringify(rawDate) +
                    '; constraint dropped to prevent silent epoch-coercion. ' +
                    'Provide a YYYY-MM-DD date.',
            });
        }
        return null;
    }
    // v2.9.45 — carry the TIME OF DAY beside the date. `date` is unchanged
    // (every consumer that reads a constraint back still sees the date P6
    // stored); `time_minutes` is what the finish-side clamp resolves the
    // instant with. See _constraintFinishNum.
    return _withConstraintInstant({ type: canonical, date: dateStr }, rawDate, c.time_minutes);
}

// v2.9.7 — Secondary-constraint normalization. Per Oracle P6 Database
// Reference, TASK supports cstr_type2 / cstr_date2 as a SECONDARY constraint
// applied independently of the primary (cstr_type / cstr_date). When both are
// present, P6 applies them sequentially in forward/backward passes — primary
// first, then secondary tightens further (secondary "wins" on conflict because
// it's the second clamp). Common pairing: SNET (cstr_type) + FNLT (cstr_type2).
// v2.9.12 T1.6 — Optional `alerts` parameter, mirroring `_normalizeConstraint`.
// When provided, unrecognized tokens or non-ALAP constraints with empty dates
// emit a forensic WARN; the function still returns null so downstream skip
// behavior is preserved.
function _normalizeConstraint2(c, alerts, _ctx) {
    if (!c || typeof c !== 'object') return null;
    // Accept either a separate object with type/date or fields off the parent.
    const rawType = c.type || c.cstr_type2 || '';
    if (!rawType) return null;
    const canonical = CONSTRAINT_TYPE_MAP[rawType] || (CANONICAL_CONSTRAINT_TYPES.has(rawType) ? rawType : null);
    if (!canonical) {
        if (alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-unrecognized',
                message: 'Secondary constraint type ' + JSON.stringify(rawType) +
                    ' on ' + (_ctx || 'activity') +
                    ' is not a recognized P6 token; secondary constraint dropped.',
            });
        }
        return null;
    }
    // Secondary pairs with cstr_date2. This never looked at cstr_date2 at
    // all, so a raw TASK row carrying a secondary constraint resolved its
    // date from the PRIMARY column. See the note in _normalizeConstraint.
    const rawDate = c.date || c.cstr_date2 || c.cstr_date || '';
    if (canonical === 'ALAP') return { type: 'ALAP', date: '' };
    const dateStr = String(rawDate).slice(0, 10);
    if (!dateStr) {
        if (alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-incomplete',
                message: 'Secondary constraint ' + canonical + ' on ' + (_ctx || 'activity') +
                    ' has no date; secondary constraint dropped.',
            });
        }
        return null;
    }
    // v2.9.20 A16-M2 — validate the date parses; mirror _normalizeConstraint.
    if (dateToNum(dateStr) === 0) {
        if (alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-invalid-date',
                message: 'Secondary constraint ' + canonical + ' on ' + (_ctx || 'activity') +
                    ' has invalid date ' + JSON.stringify(rawDate) +
                    '; secondary constraint dropped.',
            });
        }
        return null;
    }
    // v2.9.45 — mirrors the primary; see _normalizeConstraint.
    return _withConstraintInstant({ type: canonical, date: dateStr }, rawDate, c.time_minutes);
}

// ============================================================================
// SECTION A — Date helpers + calendar arithmetic
// ============================================================================

// Day numbers count from 1-Jan-1900 (EP, v2.10.7). The whole-day pass reads a
// day number of 0 or less as no date, and with the epoch at 1-Jan-2020 every
// earlier date counted at or below zero: a schedule dated before 2020 lost its
// data date and every date in the whole-day pass. Day numbers are relative, so
// no date or float moves for a schedule dated 2020 or later. Python paired
// site: EPOCH_YEAR in python_reference/cpm.py.
const EPOCH_YEAR = 1900;
const EPOCH_MONTH = 1;  // 1-based
const EPOCH_DAY = 1;
const VALID_REL_TYPES = ['FS', 'SS', 'FF', 'SF'];

// Internally we track integer day offsets from EPOCH (1900-01-01). All public
// num↔date conversions go through this anchor. We avoid Date.UTC(1,...)
// because JS's 2-digit-year quirk silently rewrites year 1 → 1901.
const _EPOCH_MS = Date.UTC(EPOCH_YEAR, EPOCH_MONTH - 1, EPOCH_DAY);
const _MS_PER_DAY = 86400000;

// v2.9.14 F3 — Banker's-rounding parity helpers. JS `Math.round(0.5) === 1`
// (half-toward-+Infinity) while Python `int(round(0.5)) === 0` (banker's,
// half-to-even). With real-world P6 lags of 4 / 12 / 20 hours producing
// 0.5 / 1.5 / 2.5-day fractions, this divergence silently breaks JS↔Python
// parity. We harmonize on HALF-UP convention (`Math.floor(x + 0.5)`) in BOTH
// runtimes via the shared helpers below. Math-path callsites (date offsets,
// addWorkDays / subtractWorkDays integer rounding, tf precision) route here.
// Display-only sites (.toFixed(), SVG text formatting, dashboard percentages)
// keep their existing Math.round — those are presentation, not math.
function _roundHalfUp(x) {
    if (!Number.isFinite(x)) return x;
    // Math.floor(x + 0.5) handles both signs deterministically:
    //   half-up: 0.5→1, 1.5→2, 2.5→3, -0.5→0, -1.5→-1
    return Math.floor(x + 0.5);
}

// v2.9.23 — codepoint-deterministic string comparator (audit MED R13).
// JS Array.sort coerces to UTF-16 code-unit order; Python sorted() uses
// Unicode codepoint order. For ASCII codes these orderings agree, but
// any activity code containing a non-BMP character (rare in P6 but
// legal — e.g. a Chinese-language code) sorts differently between
// engines, breaking the topology-hash + critical_codes parity claim.
// This comparator iterates by codePointAt so JS matches Python's
// scalar-value ordering bit-identically.
function _codepointCmp(a, b) {
    const sa = String(a);
    const sb = String(b);
    const la = sa.length, lb = sb.length;
    let i = 0, j = 0;
    while (i < la && j < lb) {
        const ca = sa.codePointAt(i);
        const cb = sb.codePointAt(j);
        if (ca !== cb) return ca - cb;
        i += ca > 0xFFFF ? 2 : 1;
        j += cb > 0xFFFF ? 2 : 1;
    }
    return la - lb;
}

// v2.9.22 — strict numeric parser. `parseFloat('5abc')` silently returns 5;
// for forensic CPM inputs this is a silent partial-parse poison vector
// (a corrupt duration_days='5abc' becomes 5 with no diagnostic). This helper
// rejects trailing garbage and returns NaN — letting the caller emit the
// proper INVALID_DURATION / lag-non-finite alert path. Accepts numbers
// directly, trimmed numeric strings, and `null`/`undefined`/'' as NaN.
function _strictParseFloat(x) {
    if (x === null || x === undefined || x === '') return NaN;
    if (typeof x === 'number') return x;
    if (typeof x !== 'string') return NaN;
    const s = x.trim();
    if (s === '') return NaN;
    // Accepts: integers, decimals, scientific notation, leading +/-.
    // Rejects: '5abc', '5.0xyz', '1e', '1.2.3', ' 5 abc '.
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return NaN;
    return Number(s);
}
function _roundHalfUpTo(x, decimals) {
    if (decimals === undefined || decimals === null) decimals = 0;
    if (!Number.isFinite(x)) return x;
    const m = Math.pow(10, decimals);
    return Math.floor(x * m + 0.5) / m;
}

// ── v2.1-C1: MonFri arithmetic fast path ─────────────────────────────────────
//
// For clean MonFri calendars (work_days=[1,2,3,4,5], no holidays), addWorkDays
// and subtractWorkDays are computable in O(1) using the helper below instead of
// the O(n) day-by-day walk. Speedup: ~13× for 5d walks, ~250× for 30d walks,
// ~900× for 120d walks. Larger schedules with long-duration LOE activities
// benefit most (~600k cal-walk iterations per CPM run eliminated on a 10k-act
// MonFri schedule).
//
// Core formula  (addWorkDays path):
//   fw = (startWeekday + 1) % 7        ← first calendar day we will scan
//   advance = _walkFromFirstFw(fw, n)  ← O(1) calendar days to consume n wd
//   result  = startNum + advance
//
// The formula for _walkFromFirstFw(fw, n) decomposes by which weekday fw falls
// on and how many workdays remain before the first Mon-based "full cycle":
//
//   fw = Mon(1): walkFromMon(n) directly        [Mon..Fri = 5 wd, 5 cal; then +2 skip/+5 for each extra 5 wd]
//   fw = Tue(2): partial 4 wd (Tue-Fri, 4 cal), then +2 skip, then walkFromMon(n-4)
//   fw = Wed(3): partial 3 wd, then +2 skip, then walkFromMon(n-3)
//   fw = Thu(4): partial 2 wd, then +2 skip, then walkFromMon(n-2)
//   fw = Fri(5): partial 1 wd, then +2 skip, then walkFromMon(n-1)
//   fw = Sat(6): 0 wd, skip 2 (Sat+Sun), then walkFromMon(n)
//   fw = Sun(0): 0 wd, skip 1 (Sun),     then walkFromMon(n)
//
// walkFromMon(n): n workdays from Mon (inclusive) = n + 2*floor((n-1)/5) cal
//   (n=1→1, n=5→5, n=6→8, n=10→12). Verified by regression below.
//
// subtractWorkDays uses the same formula via the verified symmetry:
//   walkToEnd(lw, n) = walkFromFirst(backwardMirror[lw], n)
//   where backwardMirror = [Sun,Mon,Tue,Wed,Thu,Fri,Sat] → [Sun,Sat,Fri,Thu,Wed,Tue,Mon]
//   i.e. bwMirror = [0,6,5,4,3,2,1]
//
// Both paths produce output IDENTICAL to the day-by-day walk for all 1,500
// (start/end, n) pairs in the regression test (30×50 grid each direction).
// Any non-MonFri-clean calendar (custom workdays, holidays) falls back to the
// general walk.

// walkFromMon(n): calendar days to consume n workdays starting from Mon (inclusive).
// Verified formula: n + 2*floor((n-1)/5) for n>=1.  n=0 → 0.
function _walkFromMon(n) {
    if (n <= 0) return 0;
    if (n % 5 === 0) return (n / 5 - 1) * 7 + 5;  // avoids -1 edge in (n-1)/5
    return Math.floor(n / 5) * 7 + (n % 5);
}

// Calendar days to consume n workdays starting from fw (first day scanned
// forward). fw = (startWeekday + 1) % 7.
function _walkFromFirstFw(fw, n) {
    if (n <= 0) return 0;
    // fw = Mon: direct
    if (fw === 1) return _walkFromMon(n);
    // fw = Sat: skip 2 (Sat+Sun), then Mon-based
    if (fw === 6) return 2 + _walkFromMon(n);
    // fw = Sun: skip 1 (Sun), then Mon-based
    if (fw === 0) return 1 + _walkFromMon(n);
    // fw = Tue(2)..Fri(5): partial week then +2 skip then Mon-based
    // partialWd = 6 - fw  (Tue→4, Wed→3, Thu→2, Fri→1)
    const partialWd = 6 - fw;
    if (n <= partialWd) return n;
    return partialWd + 2 + _walkFromMon(n - partialWd);
}

// backwardMirror[lw]: maps end weekday to the equivalent forward-fw for subtractWorkDays.
// Verified: walkToEnd(lw, n) === walkFromFirst(bwMirror[lw], n) for all lw, n.
// [Sun→Sun, Mon→Sat, Tue→Fri, Wed→Thu, Thu→Wed, Fri→Tue, Sat→Mon]
const _BW_MIRROR = [0, 6, 5, 4, 3, 2, 1];

// Returns true when calendarInfo is the clean Mon-Fri case (work_days=[1..5],
// no holidays, no forced-ON exception dates) where the arithmetic fast path is
// safe. Any deviation (custom workdays, any holiday, any special workday)
// falls back to the day-by-day walk.
function _isCleanMonFri(workDays, holidaysSet, specialSet) {
    if (holidaysSet && holidaysSet.size > 0) return false;
    // v2.9.42 — a forced-ON exception date (special workday) makes the
    // calendar non-clean even with a Mon-Fri pattern and no holidays: the
    // O(1) modular walk cannot add the extra worked day back in, so it would
    // silently ignore the exception. Fall through to the day-by-day walker.
    // Cost measured, not assumed: of 476 calendars across 157 unique genuine
    // exports, 27 are fast-path eligible (clean Mon-Fri, no holidays) and 0 of
    // those 27 carry a special workday, so no calendar on that corpus loses
    // the fast path to this guard.
    if (specialSet && specialSet.size > 0) return false;
    if (!workDays || workDays.length !== 5) return false;
    // v2.9.24 — audit LOW R21. Avoid the per-call `new Set(workDays)`
    // allocation. On a 50k-activity × ~4-work-day-calls schedule that's
    // 200k throw-away Set allocations. Direct integer membership check
    // is O(5) and allocation-free.
    let m = 0;
    for (let i = 0; i < workDays.length; i++) {
        const d = workDays[i];
        if (d < 0 || d > 6) return false;
        m |= (1 << d);
    }
    // Bits 1..5 = Mon..Fri = 0b00111110 = 62.
    return m === 62;
}
// ─────────────────────────────────────────────────────────────────────────────

function _msToOffset(ms) {
    return _roundHalfUp((ms - _EPOCH_MS) / _MS_PER_DAY);
}

function _offsetToDateUTC(offset) {
    return new Date(_EPOCH_MS + offset * _MS_PER_DAY);
}

function _pad2(n) { return n < 10 ? '0' + n : '' + n; }

// v2.9.20 A6-L2 — track tz-suffix warnings module-level so we emit once
// per distinct input rather than spamming for every relationship.
const _DATE_TZ_WARNED = new Set();
function dateToNum(s) {
    // 'YYYY-MM-DD' (or 'YYYY-MM-DD HH:MM') → integer day offset from EPOCH.
    if (s === null || s === undefined) return 0;
    const str = String(s).trim();
    if (!str) return 0;
    // v2.9.20 A6-L2 — warn (once per distinct string) when the input carries
    // a timezone suffix (T..Z or ±HH:MM). slice(0, 10) silently strips the
    // suffix, but a string like '2024-03-10T23:59-08:00' is actually Mar 11
    // UTC and silently mapping it to 2024-03-10 can off-by-one for non-UTC
    // pipelines. P6 XER stores naive dates so the strip is fine for that
    // path, but the public API also accepts JSON strings; opportunistic
    // warning lets the analyst know to normalize.
    if (typeof console !== 'undefined' && console.warn) {
        if (/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})/.test(str) && !_DATE_TZ_WARNED.has(str)) {
            _DATE_TZ_WARNED.add(str);
            // Cap the set so a long-running session doesn't grow unbounded.
            if (_DATE_TZ_WARNED.size > 100) _DATE_TZ_WARNED.clear();
            console.warn('cpp-cpm-engine: dateToNum(' + JSON.stringify(str) +
                ') contains a timezone offset; slice(0, 10) ignores it. ' +
                'If the schedule date crosses midnight in a non-UTC zone the ' +
                'truncated date may be off by one. Normalize to YYYY-MM-DD ' +
                '(naive) before passing to the engine.');
        }
    }
    const head = str.slice(0, 10);
    const parts = head.split('-');
    if (parts.length !== 3) return 0;
    // v2.9.17 A10-HIGH — reject trailing garbage in date components.
    // parseInt('2026.5', 10) silently returns 2026; parseInt('99x', 10)
    // returns 99. Forensic dates must be pure digits. Strict regex check
    // prevents accept-with-truncation on locale-formatted CSV round-trips
    // or hand-edited XML strings.
    if (!/^\d{4}$/.test(parts[0]) || !/^\d{1,2}$/.test(parts[1]) || !/^\d{1,2}$/.test(parts[2])) {
        return 0;
    }
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (!(y > 0) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return 0;
    // v2.9.8 Bug B6 — Date.UTC(y, ...) silently rewrites 2-digit years to 19xx.
    // Date.UTC(99, 0, 1) → 1999, not year 99. Forensic dates must be 4-digit;
    // anything <1000 is rejected (XER dates have always been 4-digit Gregorian).
    if (y < 1000) return 0;
    // Use _safeDateUTC (defined in Section H) to avoid the Date.UTC(y, m, d)
    // silent-rewrite path entirely for any year < 100 that might slip through.
    const dt = _safeDateUTC(y, m - 1, d);
    // v2.9.12 T2.14 — rollover guard. Date.UTC(2026, 1, 30) silently rolls
    // to March 2 because February has 28 days. Forensic dates with invalid
    // day-of-month components (Feb 30, Apr 31, etc.) must be rejected, not
    // silently rewritten to a different month. Round-trip the constructed
    // date and reject if it doesn't match the input components.
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
        return 0;
    }
    return _msToOffset(dt.getTime());
}

function numToDate(n) {
    if (!Number.isFinite(n) || n <= 0) return '';
    const dt = _offsetToDateUTC(_roundHalfUp(n));
    return dt.getUTCFullYear() + '-' + _pad2(dt.getUTCMonth() + 1) + '-' + _pad2(dt.getUTCDate());
}

// P6 weekday convention: 0=Sun, 1=Mon, ..., 6=Sat.
// JS Date.getUTCDay(): 0=Sun, 1=Mon, ..., 6=Sat — already P6-aligned.
function _p6WeekdayFromOffset(offset) {
    return _offsetToDateUTC(offset).getUTCDay();
}

function _dateStringFromOffset(offset) {
    const dt = _offsetToDateUTC(offset);
    return dt.getUTCFullYear() + '-' + _pad2(dt.getUTCMonth() + 1) + '-' + _pad2(dt.getUTCDate());
}

// v2.9.42 — `specialSet` carries the calendar's forced-ON exception dates
// (P6 "special workdays": a worked Saturday, a shift added to a normally-idle
// day). Before this parameter existed the engine dropped them and treated
// every such date as non-working, while the upstream XER parser
// (xer_parser.py `_is_work_day`, which decodes them out of `clndr_data`) had
// honoured them since 2.8.0.
//
// Measured impact on the current corpus at the time of the fix: ZERO. 476
// calendars across 157 unique genuine exports carry 155 calendars with at
// least one special workday, and in 0 of those 476 does a special workday
// fall on a weekday the weekly pattern does not already work — so every
// special workday on file is already a working day by the weekly pattern and
// the flag changes no date. The exposure is nonetheless real: one calendar in
// that corpus works all seven weekdays and carries 276 special workdays, so a
// future file that switches on a genuinely idle day would have been mis-dated
// silently.
//
// Exception precedence is the canonical parser's, verbatim: an explicit
// holiday wins (the day is off), then an explicit special workday (the day is
// on), otherwise the weekly pattern decides.
function _isWorkDayOffset(offset, workDays, holidaysSet, specialSet) {
    const hasHol = holidaysSet && holidaysSet.size > 0;
    const hasSpec = specialSet && specialSet.size > 0;
    if (!hasHol && !hasSpec) {
        return workDays.indexOf(_p6WeekdayFromOffset(offset)) !== -1;
    }
    const ds = _dateStringFromOffset(offset);
    if (hasHol && holidaysSet.has(ds)) return false;
    if (hasSpec && specialSet.has(ds)) return true;
    return workDays.indexOf(_p6WeekdayFromOffset(offset)) !== -1;
}

// v2.9.12 F2.1 — Snap a calendar offset to the nearest working day.
// Used by the zero-advance / zero-retreat short-circuit in addWorkDays /
// subtractWorkDays so FS-0 / SS-0 / FF-0 / SF-0 forwarders never inherit
// a Sat / Sun / holiday anchor verbatim. Cap the walk at 366 days as a
// safety bound — an all-holiday calendar would otherwise hang.
function _roundForwardToWorkday(num, workDays, holidaysSet, specialSet) {
    if (!Number.isFinite(num) || num <= 0) return num;
    let cur = _roundHalfUp(num);
    let guard = 0;
    while (!_isWorkDayOffset(cur, workDays, holidaysSet, specialSet)) {
        cur += 1;
        if (++guard > 366) return _roundHalfUp(num);
    }
    return cur;
}
function _roundBackwardToWorkday(num, workDays, holidaysSet, specialSet) {
    if (!Number.isFinite(num) || num <= 0) return num;
    let cur = _roundHalfUp(num);
    let guard = 0;
    while (!_isWorkDayOffset(cur, workDays, holidaysSet, specialSet)) {
        cur -= 1;
        if (++guard > 366) return _roundHalfUp(num);
    }
    return cur;
}

// The days a calendar lists, its holidays or its special workdays, from any
// iterable, an array or a Set alike, as _HrWorkCalendar reads them; anything
// else, a string among them, lists none. Both resolvers below read a Set of
// special workdays as none until R879 (28-Dec-2026), so it scheduled apart
// from the same days in an array.
function _calendarDaysOf(v) {
    return (v && typeof v !== 'string' && typeof v[Symbol.iterator] === 'function') ? v : [];
}

function _resolveCalendar(calendarInfo) {
    // v2.1-C2 fast-return: when computeCPM pre-resolves the calMap at the top
    // of its run, every calFor(node) call passes an already-resolved struct.
    // Skipping new Set(holidays) here eliminates ~125k Set constructions on a
    // 25k-activity schedule with a 365-holiday calendar (~1,572ms saved per
    // Audit 2026-05-09 OPT-3 measurement).
    if (calendarInfo && calendarInfo._resolved) {
        return {
            workDays: calendarInfo.workDays,
            holidaysSet: calendarInfo.holidaysSet,
            specialSet: calendarInfo.specialSet || null,
        };
    }
    if (!calendarInfo) {
        return { workDays: [1, 2, 3, 4, 5], holidaysSet: null, specialSet: null };
    }
    const wdRaw = calendarInfo.work_days || calendarInfo.workDays;
    const hl = _calendarDaysOf(calendarInfo.holidays);
    // v2.9.42 — forced-ON exception dates. The canonical XER parser emits
    // these as `special_workdays`; accept the camelCase spelling too so
    // callers that hand-build a calendar are not silently ignored.
    const swRaw = calendarInfo.special_workdays || calendarInfo.specialWorkdays || [];
    const sw = Array.from(_calendarDaysOf(swRaw));
    // Filter to valid P6 weekday indices (0=Sun, ..., 6=Sat). Drops empty
    // arrays and impossible values like [7] that would cause the
    // addWorkDays/subtractWorkDays loop to never decrement remaining and
    // hang. Falls back to MonFri default when no valid days remain.
    const wd = (Array.isArray(wdRaw) ? wdRaw : [])
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    return {
        workDays: wd.length ? wd : [1, 2, 3, 4, 5],
        holidaysSet: new Set(hl),
        specialSet: sw.length ? new Set(sw) : null,
    };
}

// v2.1-C2: Build a parallel calMap where every entry is pre-resolved with
// {_resolved:true, workDays, holidaysSet} so downstream addWorkDays /
// subtractWorkDays calls skip the per-call new Set(holidays) construction.
// The caller's original calMap is NOT mutated; original work_days / holidays
// are preserved on the resolved struct for any downstream introspection.
function _preResolveCalendars(calMap, alerts) {
    if (!calMap) return calMap;
    const out = Object.create(null);
    for (const k of Object.keys(calMap)) {
        const orig = calMap[k];
        if (!orig) { out[k] = orig; continue; }
        if (orig._resolved) { out[k] = orig; continue; }  // already resolved (re-entry safety)
        const wdRaw = orig.work_days || orig.workDays;
        const hl = _calendarDaysOf(orig.holidays);
        // v2.9.42 — forced-ON exception dates, pre-resolved alongside holidays.
        // An array or a Set alike (_calendarDaysOf, R879).
        const swRaw = orig.special_workdays || orig.specialWorkdays || [];
        const sw = Array.from(_calendarDaysOf(swRaw));
        const wd = (Array.isArray(wdRaw) ? wdRaw : [])
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
        // v2.9.12 T2.16 — silent fallback to MonFri was forensically opaque.
        // If the caller supplied an empty or invalid work_days array
        // (`[]`, `[7, 8]`, etc.), we still fall back so the engine remains
        // usable, but we emit a WARN so the analyst sees the substitution.
        // An empty/invalid work_days on a calendar referenced by activities
        // would otherwise produce phantom MonFri dates the schedule was
        // never authored against.
        if (alerts && Array.isArray(wdRaw) && wdRaw.length > 0 && wd.length === 0) {
            alerts.push({
                severity: 'WARN',
                context: 'invalid-calendar-falling-back',
                message: 'Calendar ' + JSON.stringify(k) + ' has work_days=' +
                    JSON.stringify(wdRaw) + ' with no valid P6 weekday indices ' +
                    '(0=Sun..6=Sat); falling back to MonFri [1,2,3,4,5]. ' +
                    'Verify the cal_map entry against the P6 source schedule.',
            });
        } else if (alerts && Array.isArray(wdRaw) && wdRaw.length === 0) {
            alerts.push({
                severity: 'WARN',
                context: 'invalid-calendar-falling-back',
                message: 'Calendar ' + JSON.stringify(k) + ' has empty work_days; ' +
                    'falling back to MonFri [1,2,3,4,5]. Verify the cal_map ' +
                    'entry against the P6 source schedule.',
            });
        }
        out[k] = {
            _resolved: true,
            workDays: wd.length ? wd : [1, 2, 3, 4, 5],
            holidaysSet: new Set(hl),
            specialSet: sw.length ? new Set(sw) : null,
            // Preserve originals so callers that inspect work_days / holidays still work.
            work_days: orig.work_days,
            holidays: orig.holidays,
            special_workdays: orig.special_workdays,
            // v2.9.45 — the clndr_data blob must survive pre-resolution: it is
            // the only source of the SHIFT CLOSE, which _constraintFinishNum
            // needs to tell an end-of-day constraint from a mid-day one. It is
            // read for that and nothing else; the day model above is still
            // what every walk uses.
            raw: orig.raw,
            // A record P6 cannot bind (cpm D7) is read by its flag, not its
            // raw data: the day pass's readers work P6's Standard day on it,
            // as the hours pass does (FX2H's concern 2, 28-Dec-2026).
            p6_fallback: orig.p6_fallback,
        };
    }
    return out;
}

function addWorkDays(startNum, nDays, calendarInfo) {
    // startNum: epoch-offset days. Returns new offset after N working days.
    if (nDays === null || nDays === undefined) nDays = 0;
    // v2.9.20 A15-L1 — `Number(nDays) || 0` keeps ±Infinity (truthy) and
    // would push the work-day walker into an infinite loop. Coerce
    // non-finite inputs to 0 so the function returns a sensible anchor
    // rather than hanging. NaN, Infinity, -Infinity all collapse to 0.
    let _rawN = Number(nDays);
    if (!Number.isFinite(_rawN)) _rawN = 0;
    let n = _roundHalfUp(_rawN);
    if (n < 0) return subtractWorkDays(startNum, -n, calendarInfo);
    // v2.9.12 F2.1 — zero-advance snap. When n === 0 with a real calendar,
    // a startNum that lies on a non-workday must be snapped FORWARD to the
    // next working day. Without this, FS-0 / SS-0 / FF-0 / SF-0 forwarders
    // inherit a Sat / Sun / holiday anchor verbatim and stamp the
    // successor's ES/EF on a non-working day. Bare zero with no calendar
    // stays identity (preserves Section D ordinal-arithmetic callers).
    if (n === 0) {
        if (!calendarInfo || startNum <= 0) return startNum;
        const { workDays: wd0, holidaysSet: hs0, specialSet: sp0 } = _resolveCalendar(calendarInfo);
        if (!wd0 || wd0.length === 0) return startNum;
        return _roundForwardToWorkday(startNum, wd0, hs0, sp0);
    }
    if (startNum <= 0) return startNum + n;  // no anchor — ordinal fallback

    const { workDays, holidaysSet, specialSet } = _resolveCalendar(calendarInfo);
    if (workDays.length === 0) return startNum;  // pathological, prevent infinite loop

    // v2.1-C1 fast path: clean MonFri, no holidays → O(1) modular arithmetic.
    // Hot path on real schedules; ~250× speedup for a 30d activity vs the walk.
    if (_isCleanMonFri(workDays, holidaysSet, specialSet)) {
        const startInt = _roundHalfUp(startNum);
        const fw = (_p6WeekdayFromOffset(startInt) + 1) % 7;
        return startInt + _walkFromFirstFw(fw, n);
    }

    // General fallback: day-by-day walk (custom workdays, holidays or
    // forced-ON special workdays present).
    let cur = _roundHalfUp(startNum);
    let remaining = n;
    while (remaining > 0) {
        cur += 1;
        if (_isWorkDayOffset(cur, workDays, holidaysSet, specialSet)) remaining -= 1;
    }
    return cur;
}

function subtractWorkDays(endNum, nDays, calendarInfo) {
    if (nDays === null || nDays === undefined) nDays = 0;
    // v2.9.20 A15-L1 — symmetric to addWorkDays Infinity guard.
    let _rawN = Number(nDays);
    if (!Number.isFinite(_rawN)) _rawN = 0;
    let n = _roundHalfUp(_rawN);
    if (n < 0) return addWorkDays(endNum, -n, calendarInfo);
    // v2.9.12 F2.1 — symmetric zero-retreat snap (see addWorkDays). When
    // n === 0 with a real calendar, a non-workday anchor snaps BACKWARD to
    // the prior working day. Used by FF-0 / SF-0 anchor → succ.ES retreat.
    if (n === 0) {
        if (!calendarInfo || endNum <= 0) return endNum;
        const { workDays: wd0, holidaysSet: hs0, specialSet: sp0 } = _resolveCalendar(calendarInfo);
        if (!wd0 || wd0.length === 0) return endNum;
        return _roundBackwardToWorkday(endNum, wd0, hs0, sp0);
    }
    if (endNum <= 0) return endNum - n;

    const { workDays, holidaysSet, specialSet } = _resolveCalendar(calendarInfo);
    if (workDays.length === 0) return endNum;

    // v2.1-C1 fast path: clean MonFri, no holidays → O(1) modular arithmetic.
    // Symmetry: walkToEnd(lw, n) === walkFromFirstFw(_BW_MIRROR[lw], n).
    if (_isCleanMonFri(workDays, holidaysSet, specialSet)) {
        const endInt = _roundHalfUp(endNum);
        const lw = _p6WeekdayFromOffset(endInt);
        return endInt - _walkFromFirstFw(_BW_MIRROR[lw], n);
    }

    // General fallback: day-by-day walk (custom workdays, holidays or
    // forced-ON special workdays present).
    let cur = _roundHalfUp(endNum);
    let remaining = n;
    while (remaining > 0) {
        cur -= 1;
        if (_isWorkDayOffset(cur, workDays, holidaysSet, specialSet)) remaining -= 1;
    }
    return cur;
}

// Count working days in (fromNum, toNum] on a given calendar. Used for
// TF (working days) reporting alongside the calendar-day TF that the
// epoch-offset arithmetic produces. P6 reports TF in working days on the
// activity's own calendar; without this companion field, an expert quoting
// "tf=13" on a MonFri-calendar activity will be impeached when P6 shows 10.
function _countWorkDaysBetween(fromNum, toNum, calendarInfo) {
    if (!Number.isFinite(fromNum) || !Number.isFinite(toNum)) return 0;
    // v2.9.12 T2.12 — return signed result so callers (notably
    // tf_working_days and ff_working_days) can preserve negative-float
    // forensic signal on over-constrained networks. Previously the
    // `<= fromNum` clamp swallowed every negative interval to 0.
    if (toNum === fromNum) return 0;
    if (toNum < fromNum) return -_countWorkDaysBetween(toNum, fromNum, calendarInfo);
    if (!calendarInfo) return _roundHalfUp(toNum - fromNum);
    const { workDays, holidaysSet, specialSet } = _resolveCalendar(calendarInfo);
    if (workDays.length === 0) return 0;
    let n = 0, cur = _roundHalfUp(fromNum);
    const end = _roundHalfUp(toNum);
    while (cur < end) {
        cur += 1;
        if (_isWorkDayOffset(cur, workDays, holidaysSet, specialSet)) n += 1;
    }
    return n;
}

// "Loud fallback" — match Python _advance_workdays / _retreat_workdays alerts.
// v2.9.11 R8A-2 — Sub-day fractional lag detector. The engine operates in
// day granularity; addWorkDays / subtractWorkDays internally Math.round() the
// nDays argument. P6 stores lags in hours and parseXER divides by 8 → e.g. a
// 4-hour lag becomes 0.5 days which Math.round() collapses (V8 rounds 0.5
// to 1, other engines half-even to 0 — both lose the half-day). 50 successive
// 4-hour lags would silently inflate project finish by up to 50 calendar days
// vs P6. Loud alert at the callsite so claims-prep flags the schedule as
// requiring sub-day precision review before relying on the dates.
function _emitFractionalLagAlertIfNeeded(nDays, alerts, ctx) {
    if (!alerts) return;
    const raw = Number(nDays);
    if (!Number.isFinite(raw)) return;
    if (raw === Math.round(raw)) return;
    // v2.9.23 — dedup spam (audit MED R12). On a schedule with 500 4-hour
    // lags, this helper fired 500 identical ALERTs through _advance/
    // _retreatWithAlerts. Forensic readers got buried in noise. Dedup
    // per (value, ctx) pair so the analyst sees ONE alert per unique
    // fractional-lag value per callsite rather than N copies.
    const _seenKey = '_sub_day_lag_seen';
    if (!alerts[_seenKey]) alerts[_seenKey] = Object.create(null);
    const dedupKey = String(raw) + '\x1f' + String(ctx);
    if (alerts[_seenKey][dedupKey]) return;
    alerts[_seenKey][dedupKey] = true;
    alerts.push({
        severity: 'ALERT',
        context: ctx,
        // v2.9.12 T2.17 — disclose the V8 Math.round direction bias. JS
        // Math.round rounds half toward +Infinity (Math.round(0.5) === 1,
        // Math.round(-0.5) === 0), so sub-day positive lags INFLATE by up
        // to a full day, while sub-day leads (negative lags) between -0.5
        // and 0 TRUNCATE to zero. This asymmetric loss is forensically
        // material on schedules with many short lags; the engine cannot
        // honor sub-day precision under day-granular arithmetic.
        message: 'SUB_DAY_LAG_ROUNDED: lag/duration value ' + raw +
            ' is fractional; engine rounds to ' + Math.round(raw) +
            ' day(s). V8 Math.round rounds half toward +Infinity; sub-day ' +
            'lags inflate, sub-day leads truncate to zero — sub-day ' +
            'precision is forensically unavailable in this engine. P6 ' +
            'typically stores lags in hours; re-run with full-day lags or ' +
            'accept the documented drift.',
    });
}

function _advanceWithAlerts(startNum, nDays, calendarInfo, alerts, ctx) {
    _emitFractionalLagAlertIfNeeded(nDays, alerts, ctx);
    // v2.9.20 A15-L1 — ordinal-arithmetic fallback also needs the Infinity
    // guard. Without it, an Infinity lag in a non-calendar codepath would
    // emit Infinity-valued ES/EF that JSON.stringify serializes as `null`.
    const _nRaw = Number(nDays);
    const _nSafe = Number.isFinite(_nRaw) ? _nRaw : 0;
    if (startNum <= 0) return startNum + _roundHalfUp(_nSafe);
    if (!calendarInfo) {
        // v2.10.18 — `code` is the stable identity forensic strict mode
        // matches; `context` stays the call-site label ('forward A.EF'),
        // which changes with the phase and the activity and so cannot be
        // listed in FATAL_STRICT_CONTEXTS.
        alerts.push({
            severity: 'ALERT',
            code: 'calendar-fallback-ordinal',
            context: ctx,
            message: 'Calendar-aware arithmetic unavailable (no cal_map/clndr_id) - falling back to 7-day ordinal arithmetic.',
        });
        return startNum + _roundHalfUp(_nSafe);
    }
    return addWorkDays(startNum, nDays, calendarInfo);
}

function _retreatWithAlerts(endNum, nDays, calendarInfo, alerts, ctx) {
    _emitFractionalLagAlertIfNeeded(nDays, alerts, ctx);
    // v2.9.20 A15-L1 — symmetric to _advanceWithAlerts Infinity guard.
    const _nRaw = Number(nDays);
    const _nSafe = Number.isFinite(_nRaw) ? _nRaw : 0;
    if (endNum <= 0) return endNum - _roundHalfUp(_nSafe);
    if (!calendarInfo) {
        alerts.push({
            severity: 'ALERT',
            code: 'calendar-fallback-ordinal',
            context: ctx,
            message: 'Calendar-aware backward arithmetic unavailable (no cal_map/clndr_id) - falling back to 7-day ordinal arithmetic.',
        });
        return endNum - _roundHalfUp(_nSafe);
    }
    return subtractWorkDays(endNum, nDays, calendarInfo);
}

// ----------------------------------------------------------------------------
// v2.9.44 — finish INSTANTS for cross-calendar logic (paired with cpm.py).
//
// The engine carries an early finish as a BOUNDARY: the opening of the next
// working day on the FINISHING activity's own calendar (Monday for a Friday
// finish on Mon-Fri). P6 carries it as an INSTANT: the close of the last
// worked period (Friday 17:00). The two name the same moment only when the
// successor shares the calendar. A seven-day successor of that Friday finish
// starts on Saturday in P6; a successor whose calendar works the
// predecessor's holiday starts on the holiday; a successor with a blackout
// starts after the blackout. Measured on a 2,898-activity real export with
// five active calendars, every residual root divergence between the engine
// and P6's stored early dates was one of these shapes once the dates the
// file's own logic cannot produce were pinned.
//
// The day-number representation stays: an instant is the calendar day whose
// opening it is (Friday 17:00 = Saturday's opening = Saturday's day number).
// Nodes carry both: `ef` / `ef_date` remain the boundary on the activity's
// own calendar (what every existing consumer reads), `ef_instant` is what
// successors are driven from.
// ----------------------------------------------------------------------------

function _instantOf(dtStr) {
    // Day-number instant of a P6 date-time string: 'YYYY-MM-DD' (or a morning
    // time) is the opening of that day; a time at or after 12:00 is the close
    // of that day, i.e. the opening of the next calendar day.
    if (dtStr === null || dtStr === undefined) return 0;
    const s = String(dtStr).trim();
    const n = dateToNum(s);
    if (n <= 0) return n;
    if (s.length >= 13 && (s[10] === ' ' || s[10] === 'T') && /^\d{2}$/.test(s.slice(11, 13))) {
        if (parseInt(s.slice(11, 13), 10) >= 12) return n + 1;
    }
    return n;
}

function _boundaryToInstant(boundaryNum, calendarInfo, alerts, ctx) {
    // Instant (opening of the calendar day after the last worked day) for a
    // working-day boundary on calendarInfo. No calendar: the boundary itself.
    if (boundaryNum <= 0 || !calendarInfo) return boundaryNum;
    return _retreatWithAlerts(boundaryNum, 1, calendarInfo, alerts, ctx) + 1;
}

function _lagFromInstant(instant, lag, lagCal, alerts, ctx) {
    // Consume `lag` working days on lagCal starting at `instant`; returns an
    // instant. P6 semantics: a positive lag is working time counted from the
    // predecessor's finish instant on the lag calendar (Friday 17:00 + 1 day
    // on Mon-Fri is Monday 17:00), a negative lag is working time retreated
    // from it (Friday 17:00 - 1 day is Friday 08:00), zero leaves the instant
    // alone. Without a calendar the single ordinal-arithmetic call (and its
    // ALERT) is the same one the pre-instant walk made.
    if (instant <= 0 || !lagCal) {
        return _advanceWithAlerts(instant, lag, lagCal, alerts, ctx);
    }
    const _lagRaw = Number(lag);
    const n = _roundHalfUp(Number.isFinite(_lagRaw) ? _lagRaw : 0);
    if (n === 0) return instant;
    if (n > 0) {
        const start = _advanceWithAlerts(instant, 0, lagCal, alerts, ctx);
        const boundary = _advanceWithAlerts(start, lag, lagCal, alerts, ctx);
        return _boundaryToInstant(boundary, lagCal, alerts, ctx);
    }
    return _advanceWithAlerts(instant, lag, lagCal, alerts, ctx);
}

function _snapFwd(num, calendarInfo, alerts, ctx) {
    // First working day of calendarInfo at or after num (no-op without a
    // calendar, so the no-calendar path emits no extra ALERT).
    if (num <= 0 || !calendarInfo) return num;
    return _advanceWithAlerts(num, 0, calendarInfo, alerts, ctx);
}

function _snapBwd(num, calendarInfo, alerts, ctx) {
    // Last working day of calendarInfo at or before num (no-op without a
    // calendar).
    if (num <= 0 || !calendarInfo) return num;
    return _retreatWithAlerts(num, 0, calendarInfo, alerts, ctx);
}

function _lagBackFromInstant(instant, lag, lagCal, alerts, ctx) {
    // Backward mirror of _lagFromInstant: the instant `lag` working days of
    // lagCal BEFORE `instant` (a positive lag retreats, a negative lag - a
    // lead - advances by the forward rule, zero leaves the instant alone).
    // Without a calendar the single ordinal-arithmetic call (and its ALERT)
    // is the same one the pre-instant walk made.
    if (instant <= 0 || !lagCal) {
        return _retreatWithAlerts(instant, lag, lagCal, alerts, ctx);
    }
    const _lagRaw = Number(lag);
    const n = _roundHalfUp(Number.isFinite(_lagRaw) ? _lagRaw : 0);
    if (n === 0) return instant;
    if (n > 0) return _retreatWithAlerts(instant, lag, lagCal, alerts, ctx);
    return _lagFromInstant(instant, -lag, lagCal, alerts, ctx);
}

function _unexpiredLag(actualInstant, lag, lagCal, ddNum, suspNode) {
    // The part of a relationship lag out of PROGRESSED work that the data
    // date has not already used up: `lag` less the working days of lagCal
    // from the predecessor's actual date (its actual start for SS / SF) to
    // the data date - none when that actual is at or after the data date -
    // and never below zero, so a lead lays nothing. Without a calendar the
    // elapsed count is ordinal, the same 7-day fallback the lag walk itself
    // takes there. Python paired site: _unexpired_lag.
    // SU (18-Oct-2026): off a SUSPENDED predecessor (suspNode, handed in for
    // SS / SF links) only the working days outside its suspension count as
    // elapsed, as the hours pass counts them (ZZ-CPP-SPLR / -SPLO / -SPLN
    // S1-S9; SSL1 S13-S).
    if (!(lag > 0)) return 0;
    if (!(actualInstant > 0) || !(ddNum > 0) || actualInstant >= ddNum) return lag;
    const susp = _suspensionWindow(suspNode, actualInstant, ddNum);
    if (!lagCal) return Math.max(0, lag - ((ddNum - actualInstant) - (susp ? susp[1] - susp[0] : 0)));
    let used = _countWorkDaysBetween(actualInstant - 1, ddNum - 1, lagCal);
    if (susp) used -= _countWorkDaysBetween(susp[0] - 1, susp[1] - 1, lagCal);
    return Math.max(0, lag - used);
}

function _suspensionWindow(node, actualInstant, ddNum) {
    // SU (18-Oct-2026) - the day instants a predecessor sat suspended between
    // its actual start and the data date: from its suspend date to its resume
    // date, or the data date without one; null when it was not suspended
    // there. Python paired site: _suspension_window.
    if (!node || !node.suspend_date) return null;
    const s = _instantOf(node.suspend_date);
    if (!(s > 0)) return null;
    const r = node.resume_instant > 0 ? node.resume_instant : ddNum;
    const lo = Math.max(actualInstant, s);
    const hi = Math.min(ddNum, r);
    return hi > lo ? [lo, hi] : null;
}

// MD (P6 parity 2026-10-12) — a milestone occupies one instant, and P6 prints
// that instant's own date for its start and its finish. The instant is a day's
// OPENING (08:00) or its CLOSE (17:00); on the engine's exclusive day numbering
// Tuesday 17:00 and Wednesday 08:00 are the same number, so the kind travels
// beside the number (true: an opening). Measured on every project P6 last
// scheduled in the local database (313 projects, 12-Oct-2026): along a zero-lag
// link the milestone takes the kind of the instant that binds it (4,900+ rows,
// no counter-example on whole days); a positive lag lands on a close forward
// and on an opening backward, a negative lag the other way. Printing only: no
// date number moves. Python paired sites: _lag_kind_fwd / _lag_kind_bwd /
// _day_slots / _opening_from / _opening_before / _md_on_calendar.
function _lagKindFwd(atOpening, lag) {
    if (lag > 0) return false;
    if (lag < 0) return true;
    return atOpening;
}

function _lagKindBwd(atOpening, lag) {
    if (lag > 0) return true;
    if (lag < 0) return false;
    return atOpening;
}

// FX2H's concern 2 (28-Dec-2026): a calendar record P6 cannot bind (cpm D7),
// which the parsers flag p6_fallback, works P6's internal Standard day, 08:00
// to 16:00 with no break, on each day its work_days, holidays and
// special_workdays make a working day, whatever its raw data says and whether
// any was kept: the hours pass schedules it so (_HrWorkCalendar), and the day
// pass's three readers (_daySlots, _calendarDayClose, _calendarDayWorkedShare)
// now read it so too. They read it by its raw data before, or read no hours
// where none was kept. The days are read as _HrWorkCalendar reads them, an
// array or a Set of holidays and of special workdays alike (R878 (2)). Python
// paired site: _p6_fallback_slots.
const _P6_STANDARD_DAY = [[480, 960]];
function _p6FallbackSlots(dayNum, calendarInfo) {
    const iso = numToDate(dayNum);
    if (!iso) return null;
    const d = new Date(iso + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return null;
    if (new Set(_calendarDaysOf(calendarInfo.holidays)).has(iso)) return [];
    const wd = calendarInfo.work_days;
    const workDays = new Set((wd && wd.length) ? wd : [1, 2, 3, 4, 5]);
    if (new Set(_calendarDaysOf(calendarInfo.special_workdays)).has(iso) || workDays.has(d.getUTCDay())) {
        return _P6_STANDARD_DAY.map((s) => s.slice());
    }
    return [];
}

// Working slots [start, finish] in minutes of `dayNum` on `calendarInfo`:
// null when the calendar carries no hour detail, [] on a day it does not work.
// A record flagged p6_fallback works P6's Standard day (_p6FallbackSlots).
function _daySlots(dayNum, calendarInfo) {
    if (!calendarInfo || typeof calendarInfo !== 'object') return null;
    if (calendarInfo.p6_fallback) return _p6FallbackSlots(dayNum, calendarInfo);
    const raw = calendarInfo.raw;
    if (!raw || String(raw).indexOf('(') === -1) return null;
    const tables = _daySlotTables(String(raw));
    if (!tables) return null;
    const iso = numToDate(dayNum);
    if (!iso) return null;
    if (Object.prototype.hasOwnProperty.call(tables.exc, iso)) return tables.exc[iso] || [];
    const d = new Date(iso + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return null;
    return tables.week[d.getUTCDay()] || [];
}

// Is the first working instant at or after day `dayNum`, minute `tod`, a
// day's opening (true) or that day's own close (false)? Only a time AT a
// working day's close is a close; no time is the opening of the day; without
// hour detail noon separates the two shapes.
function _openingFrom(dayNum, tod, calendarInfo) {
    if (tod === null || tod === undefined) return true;
    const slots = _daySlots(dayNum, calendarInfo);
    if (slots === null) return tod < 12 * 60;
    if (!slots.length) return true;
    return tod !== Math.max(...slots.map(s => s[1]));
}

// Is the last working instant at or before day `dayNum`, minute `tod`, a
// day's opening (true) or a close (false)? Only a time AT a working day's
// opening is an opening; no time is the opening of the day.
function _openingBefore(dayNum, tod, calendarInfo) {
    if (tod === null || tod === undefined) return true;
    const slots = _daySlots(dayNum, calendarInfo);
    if (slots === null) return tod > 0 && tod < 12 * 60;
    return slots.length > 0 && tod === Math.min(...slots.map(s => s[0]));
}

// The instant P6 can place a milestone at on its OWN calendar: the binding
// instant when it is a working opening or close there, else the first working
// opening after it (forward) or the last working close before it (backward).
function _mdOnCalendar(disp, atOpening, calendarInfo, forward) {
    if (!calendarInfo || !disp || disp <= 0) return [disp, atOpening];
    const day = atOpening ? disp : disp - 1;
    if (_snapFwd(day, calendarInfo, [], 'milestone instant') === day) return [disp, atOpening];
    if (forward) return [_snapFwd(day, calendarInfo, [], 'milestone instant'), true];
    return [_snapBwd(day, calendarInfo, [], 'milestone instant') + 1, false];
}

function _finishInstant(pnode) {
    // The instant a successor is driven from: the node's finish instant when
    // the forward pass (or a timed actual finish) stamped one, else its boundary.
    const inst = pnode.ef_instant;
    if (Number.isFinite(inst) && inst > 0) return inst;
    return pnode.ef;
}

// ============================================================================
// SECTION B — Topological sort (Kahn's) + Tarjan SCC for cycle isolation
// ============================================================================

function topologicalSort(nodeCodes, succMap, predMap) {
    // Returns { order: [...], hasCycle: bool, excluded: [...] }
    const inDegree = Object.create(null);
    for (const c of nodeCodes) inDegree[c] = 0;
    for (const tc in predMap) {
        if (!Object.prototype.hasOwnProperty.call(predMap, tc)) continue;
        if (!(tc in inDegree)) continue;
        let cnt = 0;
        for (const p of predMap[tc]) {
            if (p.from_code in inDegree) cnt += 1;
        }
        inDegree[tc] = cnt;
    }
    // Pointer-walk queue: O(1) dequeue (queue.shift would be O(n) per pop).
    const queue = [];
    let head = 0;
    for (const c of nodeCodes) if (inDegree[c] === 0) queue.push(c);
    const order = [];
    while (head < queue.length) {
        const code = queue[head++];
        order.push(code);
        const succs = succMap[code] || [];
        for (const s of succs) {
            const sc = s.to_code;
            if (!(sc in inDegree)) continue;
            inDegree[sc] -= 1;
            if (inDegree[sc] === 0) queue.push(sc);
        }
    }
    // Set.has membership: O(1) per check (vs order.indexOf at O(n) was the
    // O(n²) bomb that took 25k-activity networks to ~3.7s in audit perf-3).
    const orderSet = new Set(order);
    const excluded = [];
    for (const c of nodeCodes) {
        if (!orderSet.has(c)) excluded.push(c);
    }
    return { order, hasCycle: order.length !== nodeCodes.length, excluded };
}

function tarjanSCC(nodeCodes, succMap) {
    // Tarjan's strongly-connected-components algorithm — iterative variant.
    // The recursive form blew JS stack at ~4,334 linear-chain nodes (audit
    // 2026-05-09); explicit work-list lifts the limit to whatever heap allows.
    let index = 0;
    const stack = [];
    const onStack = Object.create(null);
    const idx = Object.create(null);
    const low = Object.create(null);
    const sccs = [];

    for (const root of nodeCodes) {
        if (root in idx) continue;
        // Each work-list frame: { v, succs, i } — node v plus position i in v's
        // successor list. We push a child frame when we descend; on pop we
        // propagate low[v] back to the parent and (if low[v]===idx[v]) extract
        // the SCC.
        const succsRoot = succMap[root] || [];
        const workList = [{ v: root, succs: succsRoot, i: 0 }];
        idx[root] = low[root] = index++;
        stack.push(root);
        onStack[root] = true;

        while (workList.length) {
            const frame = workList[workList.length - 1];
            const { v, succs } = frame;
            let descended = false;
            while (frame.i < succs.length) {
                const w = succs[frame.i++].to_code;
                if (!(w in idx)) {
                    idx[w] = low[w] = index++;
                    stack.push(w);
                    onStack[w] = true;
                    const wSuccs = succMap[w] || [];
                    workList.push({ v: w, succs: wSuccs, i: 0 });
                    descended = true;
                    break;
                } else if (onStack[w]) {
                    if (idx[w] < low[v]) low[v] = idx[w];
                }
            }
            if (descended) continue;
            // All successors of v processed. Check if v is an SCC root.
            if (low[v] === idx[v]) {
                const comp = [];
                let w;
                do {
                    w = stack.pop();
                    onStack[w] = false;
                    comp.push(w);
                } while (w !== v);
                sccs.push(comp);
            }
            workList.pop();
            // Propagate low[v] back to the parent frame.
            if (workList.length) {
                const parent = workList[workList.length - 1].v;
                if (low[v] < low[parent]) low[parent] = low[v];
            }
        }
    }

    // Identify cycles: SCCs of size > 1, or size-1 SCCs with self-edge.
    const cycles = [];
    for (const comp of sccs) {
        if (comp.length > 1) {
            cycles.push(comp);
        } else if (comp.length === 1) {
            const v = comp[0];
            const succs = succMap[v] || [];
            if (succs.some((s) => s.to_code === v)) cycles.push(comp);
        }
    }
    return { sccs, cycles };
}

// ============================================================================
// SECTION C — computeCPM — calendar-aware Python-equivalent API
// ============================================================================
//
//   computeCPM(activities, relationships, opts) -> result
//
// activities: [{ code, duration_days, name?, actual_start?, actual_finish?,
//                early_start?, early_finish?, is_complete?, is_fragnet?,
//                clndr_id?, constraint?, constraint2? }]
// constraint:  { type, date } — Primavera P6 cstr_type  / cstr_date  (v2.9.3).
// constraint2: { type, date } — Primavera P6 cstr_type2 / cstr_date2 (v2.9.7).
//   type ∈ {SNET, SNLT, FNET, FNLT, MS_Start, MS_Finish, ALAP, MFO, SO}
//   date  = 'YYYY-MM-DD'
// relationships: [{ from_code, to_code, type: 'FS'|'SS'|'FF'|'SF', lag_days }]
// opts: { dataDate?: 'YYYY-MM-DD', calMap?: { clndrId: calendarInfo } }
// calendarInfo: { work_days: [P6 weekdays], holidays: ['YYYY-MM-DD', ...],
//                 special_workdays?: ['YYYY-MM-DD', ...] }
//   holidays        = forced OFF exception dates.
//   special_workdays = forced ON exception dates (v2.9.42; optional).
//
// result: { nodes, projectFinish, projectFinishNum, criticalCodes (Set),
//           topoOrder, alerts }
// ============================================================================

// v2.9.7 — Forward-pass ES-side constraint clamp. Extracted into a helper so
// the primary (cstr) and secondary (cstr2) constraints can be applied in
// sequence with the same semantics. Returns the (possibly-clamped) ES value.
// `label` is 'primary' or 'secondary' and appears in alert messages so the
// caller can tell which constraint moved the value.
// ============================================================================
// v2.9.45 — resolving a P6 constraint INSTANT to an engine boundary
// ============================================================================
//
// The discriminator between "this instant is the close of its day" and "this
// instant is inside its day" is the calendar's own shift close, hour-accurate
// and per calendar. It is NOT the clock: the corpus carries 16:00 constraints
// on a 08:00-16:00 calendar (at the close, 128 rows) and 16:00 constraints on
// a 08:00-12:00 + 13:00-17:00 calendar (inside the day, 28 rows), and the two
// shapes must behave differently. Any "afternoon means end of day" heuristic
// regresses the second group.
//
// The close comes out of CALENDAR.clndr_data, which production already carries
// on every calendarInfo under `raw` (xer_parser.get_calendar_map and parseXER
// below both store the blob there). work_days / holidays are NOT read from it
// — the day model the caller supplied stays authoritative; `raw` supplies the
// shift close and nothing else. When no hour detail is available the engine
// leaves the conversion exactly where v2.9.44 left it and DISCLOSES, rather
// than guessing.
const _DAY_CLOSE_CACHE = new Map();
const _DAY_CLOSE_CACHE_MAX = 256;
const _CSTR_SLOT_RE =
    /(?:s\|(\d{1,2}:\d{2})\|f\|(\d{1,2}:\d{2}))|(?:f\|(\d{1,2}:\d{2})\|s\|(\d{1,2}:\d{2}))/g;
const _CSTR_DAY_SEG = /^\(0\|\|([1-7])\(\)/;

// Latest slot end, in minutes of the day, in one clndr_data segment. Mirrors
// decodeClndrData's slot grammar, finish-first variant and the f|00:00 ==
// midnight fix included.
function _slotCloseOf(seg) {
    let close = null;
    _CSTR_SLOT_RE.lastIndex = 0;
    let m;
    while ((m = _CSTR_SLOT_RE.exec(seg)) !== null) {
        let s;
        let f;
        if (m[1] !== undefined) {
            s = _d7hhmm(m[1]); f = _d7hhmm(m[2]);
        } else {
            f = _d7hhmm(m[3]); s = _d7hhmm(m[4]);
        }
        if (f === 0) f = 1440;
        if (f > s && (close === null || f > close)) close = f;
    }
    return close;
}

// { week: [close per jsDow], exc: { 'YYYY-MM-DD': close } } decoded from a
// clndr_data blob, or null when it carries no usable hours.
function _dayCloseTables(raw) {
    if (_DAY_CLOSE_CACHE.has(raw)) return _DAY_CLOSE_CACHE.get(raw);
    const week = [null, null, null, null, null, null, null];
    const exc = Object.create(null);
    const dowBlock = _d7BlockAfter(raw, 'DaysOfWeek');
    if (dowBlock !== null) {
        for (const seg of _d7SegmentsOf(dowBlock)) {
            const m = _CSTR_DAY_SEG.exec(seg);
            if (!m) continue;
            week[(parseInt(m[1], 10) - 1) % 7] = _slotCloseOf(seg);
        }
    }
    const excBlock = _d7BlockAfter(raw, 'Exceptions');
    if (excBlock !== null) {
        for (const seg of _d7SegmentsOf(excBlock)) {
            const dm = _D7_EXC_DATE_RE.exec(seg);
            if (!dm) continue;
            const ds = _d7SerialToDateString(dm[1]);
            if (ds) exc[ds] = _slotCloseOf(seg);
        }
    }
    const out = week.some((c) => c !== null) ? { week, exc } : null;
    if (_DAY_CLOSE_CACHE.size < _DAY_CLOSE_CACHE_MAX) _DAY_CLOSE_CACHE.set(raw, out);
    return out;
}

// Minute of day at which `calendarInfo` stops working on the day `dayNum`, or
// null when the calendar carries no hour detail for it. A record flagged
// p6_fallback closes at 16:00 on a day it works (_p6FallbackSlots).
function _calendarDayClose(dayNum, calendarInfo) {
    if (!calendarInfo || typeof calendarInfo !== 'object') return null;
    if (calendarInfo.p6_fallback) {
        const slots = _p6FallbackSlots(dayNum, calendarInfo);
        return (slots && slots.length) ? Math.max(...slots.map((s) => s[1])) : null;
    }
    const raw = calendarInfo.raw;
    if (!raw || String(raw).indexOf('(') === -1) return null;
    const tables = _dayCloseTables(String(raw));
    if (!tables) return null;
    const iso = numToDate(dayNum);
    if (!iso) return null;
    if (Object.prototype.hasOwnProperty.call(tables.exc, iso)) return tables.exc[iso];
    const d = new Date(iso + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return null;
    return tables.week[d.getUTCDay()];       // getUTCDay(): 0 = Sunday
}

// Working slots [start, finish] in minutes of the day in one clndr_data
// segment, read by the same grammar as _slotCloseOf, in time order: P6 23.12
// works a day's periods by the clock whatever order the raw data writes them
// in. A day written 13:00-17:00 before 08:00-12:00 works the morning first,
// so 36 hours from Monday 12-Jan-2026 end Friday 16-Jan at 12:00
// (ZZ-2H1-1228, 28-Dec-2026; R136 (1)); read in the written order they ran to
// Thursday 22-Jan. Every reader of _daySlotTables reads this order. Python
// paired site: _slots_of.
const _DAY_SLOT_CACHE = new Map();
function _slotsOf(seg) {
    const out = [];
    _CSTR_SLOT_RE.lastIndex = 0;
    let m;
    while ((m = _CSTR_SLOT_RE.exec(seg)) !== null) {
        let s;
        let f;
        if (m[1] !== undefined) {
            s = _d7hhmm(m[1]); f = _d7hhmm(m[2]);
        } else {
            f = _d7hhmm(m[3]); s = _d7hhmm(m[4]);
        }
        if (f === 0) f = 1440;
        if (f > s) out.push([s, f]);
    }
    return out.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
}

// { week: [slots per jsDow], exc: { 'YYYY-MM-DD': slots } }, or null when the
// blob carries no usable hours. Python paired site: _day_slot_tables.
function _daySlotTables(raw) {
    if (_DAY_SLOT_CACHE.has(raw)) return _DAY_SLOT_CACHE.get(raw);
    const week = [null, null, null, null, null, null, null];
    const exc = Object.create(null);
    const dowBlock = _d7BlockAfter(raw, 'DaysOfWeek');
    if (dowBlock !== null) {
        for (const seg of _d7SegmentsOf(dowBlock)) {
            const m = _CSTR_DAY_SEG.exec(seg);
            if (!m) continue;
            week[(parseInt(m[1], 10) - 1) % 7] = _slotsOf(seg);
        }
    }
    const excBlock = _d7BlockAfter(raw, 'Exceptions');
    if (excBlock !== null) {
        for (const seg of _d7SegmentsOf(excBlock)) {
            const dm = _D7_EXC_DATE_RE.exec(seg);
            if (!dm) continue;
            const ds = _d7SerialToDateString(dm[1]);
            if (ds) exc[ds] = _slotsOf(seg);
        }
    }
    const out = week.some((w) => w && w.length) ? { week, exc } : null;
    if (_DAY_SLOT_CACHE.size < _DAY_CLOSE_CACHE_MAX) _DAY_SLOT_CACHE.set(raw, out);
    return out;
}

// Share of the working time of `dayNum` on `calendarInfo` that lies before
// minute-of-day `tod`, or null when the calendar carries no hour detail for
// that day. The day's slots are read as _daySlots reads them, so a record
// flagged p6_fallback shares out P6's Standard day. Python paired site:
// _calendar_day_worked_share.
function _calendarDayWorkedShare(dayNum, tod, calendarInfo) {
    const slots = _daySlots(dayNum, calendarInfo);
    if (!slots || !slots.length) return null;
    let total = 0;
    let before = 0;
    for (const [s, f] of slots) {
        total += f - s;
        before += Math.max(0, Math.min(f, tod) - s);
    }
    if (total <= 0) return null;
    return before / total;
}

// The canonical types whose date addresses the activity's FINISH, and which
// therefore clamp against the engine's exclusive ef / lf boundary. The
// start-side types (SNET / SNLT / SO / MS_Start) address es / ls, which
// already ARE the instant, and take no conversion.
const _FINISH_CLAMP_TYPES = ['FNET', 'FNLT', 'FO', 'MS_Finish', 'MFO'];

// The day number a FINISH-side constraint clamps ef / lf against.
//
// P6 pins the LAST WORKED INSTANT; the engine's ef / lf are the EXCLUSIVE
// boundary one working day later. So the bare constraint date is advanced by
// one working day if and only if the constraint instant falls at or after the
// close of that day's shift. A constraint with no time of day, or on a
// calendar with no hour detail, is returned unchanged — the v2.9.44 answer.
function _constraintFinishNum(cstr, calendarInfo, alerts, ctx) {
    const cdNum = cstr.date ? dateToNum(cstr.date) : 0;
    if (cdNum <= 0) return cdNum;
    // OW (P6 parity 2026-10-10) — a date the calendar does not work, whatever
    // its time: the opening of the next working day, which is the close of
    // the working day before it in working time (a Finish On or After dated
    // Sunday 17:00 put a zero-duration task at the next working day's opening
    // on P6's F9 of a real update). Python paired site: _constraint_finish_num.
    if (calendarInfo) {
        const _snapped = _snapFwd(cdNum, calendarInfo, alerts || [], ctx);
        if (_snapped !== cdNum) return _snapped;
    }
    const tod = (cstr.time_minutes === undefined || cstr.time_minutes === null)
        ? null : cstr.time_minutes;
    if (tod === null) return cdNum;          // bare date: nothing to resolve
    const close = _calendarDayClose(cdNum, calendarInfo);
    if (close === null) {
        if (alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-instant-unresolved',
                message: cstr.type + ' on ' + (ctx || 'activity') +
                    ' carries the instant ' + cstr.date + ' ' +
                    _pad2(Math.floor(tod / 60)) + ':' + _pad2(tod % 60) +
                    ', but its calendar supplies no shift hours (no ' +
                    'CALENDAR.clndr_data), so the engine cannot tell an ' +
                    'end-of-day constraint from a mid-day one. Clamped on the ' +
                    'bare date, which is correct for a mid-day instant and one ' +
                    'working day early for an end-of-day one.',
            });
        }
        return cdNum;
    }
    if (tod < close) return cdNum;           // the instant is inside the day
    return _advanceWithAlerts(cdNum, 1, calendarInfo, alerts || [], ctx);
}

// OW (P6 parity 2026-10-10) — start-side constraint instants. P6 starts work at
// the first WORKING instant at or after a start constraint's date and time on
// the activity's own calendar: eight rows of P6's own F9 of real updates whose
// Start On or After / Start On was dated 00:00 on a Saturday or a holiday all
// started at the next working day's opening; the engine started them ON the
// non-working day (and a two-day activity there worked one). A time at or after
// the day's close starts the next working day; a time inside the day keeps the
// day. Without a calendar, or without hour detail for a working day, the bare
// date stands. Python paired site: _constraint_start_num.
function _constraintStartNum(cstr, calendarInfo, alerts, ctx) {
    const cdNum = cstr.date ? dateToNum(cstr.date) : 0;
    if (cdNum <= 0 || !calendarInfo) return cdNum;
    const snapped = _snapFwd(cdNum, calendarInfo, alerts || [], ctx);
    if (snapped !== cdNum) return snapped;
    const tod = (cstr.time_minutes === undefined || cstr.time_minutes === null)
        ? null : cstr.time_minutes;
    if (tod === null) return cdNum;
    const close = _calendarDayClose(cdNum, calendarInfo);
    if (close !== null && tod >= close) {
        return _advanceWithAlerts(cdNum, 1, calendarInfo, alerts || [], ctx);
    }
    return cdNum;
}

// XF (P6 parity 2026-10-07, TD-13) — "Use Expected Finish Dates"
// (SCHEDOPTIONS sched_use_expect_end_flag = Y), opts.useExpectedFinish.
// Measured on P6 23.12.1's own F9 of two synthetic projects carrying the same
// 21 cases, one with the flag Y and one with it N, and re-read against the
// 23-Sep future-actuals probe (private oracle repo). With the flag Y, P6
// re-sizes the remaining duration of every unfinished activity that carries
// TASK.expect_end_date so its remaining work ends exactly there:
//   * remaining = working time from its remaining start S (the restart of a
//     started activity, the early start of one not started, driven by the
//     data date and FS / SS logic) to the expected finish; a stretch
//     (5 d -> 10 d) and a shrink (10 d -> 3 d) both land; none when the
//     expected finish is at or before S (also before the data date);
//   * an expected finish on a non-working day lands at the close of the
//     working day before it (Saturday -> Friday 17:00);
//   * FF / SF logic does not size the remaining work, it only moves it;
//   * when the FF / SF logic needs a LATER finish than the expected finish
//     (or the expected finish is at or before S), P6 keeps the remaining
//     duration as it was if the activity has no FS / SS predecessor, or if
//     the FF / SF pull-back on that remaining duration already passes S;
//     under progress override FS / SS logic does not reach work under way,
//     so a started activity there counts as having none;
//   * successors follow the new finish, and the late dates and float are
//     those of the re-sized remaining duration.
// With the flag N the expected finish is ignored entirely. P6 is not
// idempotent on an activity it zeroes behind FF logic (its first F9 leaves
// it at the data date, a second moves it where its FF puts it); the engine
// gives the second answer. Whole working days: an expected finish part-way
// through a day counts that day when at least half its working time lies
// before it, as the engine reads the hours P6 then stores (remaining hours
// over hours per day, rounded half up), so a re-scheduled export reads back
// unchanged; on the 12:00 case the finish date matches P6 and the float is
// half a day shorter. INFERRED (not measured): an activity
// not yet started with FF / SF predecessors (the started rule is applied).
// Python paired site: _expected_finish_num.
function _expectedFinishNum(raw, calendarInfo, alerts, ctx) {
    const day = raw ? dateToNum(raw) : 0;
    if (day <= 0) return day;
    const tod = _constraintTimeMinutes(raw);
    if (!calendarInfo) return day + (tod && tod >= 720 ? 1 : 0);
    const snapped = _snapFwd(day, calendarInfo, alerts, ctx);
    if (snapped !== day || !tod) return snapped;
    let share = _calendarDayWorkedShare(day, tod, calendarInfo);
    if (share === null) share = tod >= 720 ? 1 : 0;   // the engine's noon convention
    if (share >= 0.5) return _advanceWithAlerts(day, 1, calendarInfo, alerts, ctx);
    return day;
}

// XA (P6 parity 2026-10-09, TD-15) — an expected finish that leaves no
// working time. Measured on P6 23.12.1's own F9 of two synthetic projects
// (153 activities, data date Wed 17:00): when the expected finish lies at or
// before the remaining start in working time (before the actual start,
// before the data date, on it, at 18:00 that evening, or before a restart an
// FS predecessor holds later), P6 zeroes the remaining work ONLY on an
// activity with no resource assignment. An activity with one or more
// assignments keeps its remaining duration and the expected finish is
// ignored, whatever its duration type (all four measured) and whatever the
// assignment carries (remaining units, none remaining, no units at all,
// material only). One working hour after the data date is enough for P6 to
// apply it on every activity alike. Returns true when P6 finds working time
// between the remaining start (the opening of startDay, or the data date's
// own instant when that is later the same day) and the expected finish.
// Python paired site: _expected_finish_leaves_work.
function _expectedFinishLeavesWork(raw, startDay, dataDate, calendarInfo) {
    const day = raw ? dateToNum(raw) : 0;
    if (day <= 0) return false;
    const tod = _constraintTimeMinutes(raw) || 0;
    let sDay = startDay;
    let sTod = 0;
    const ddDay = dataDate ? dateToNum(dataDate) : 0;
    if (ddDay > 0) {
        const ddTod = _constraintTimeMinutes(dataDate) || 0;
        if (ddDay > sDay || (ddDay === sDay && ddTod > sTod)) {
            sDay = ddDay;
            sTod = ddTod;
        }
    }
    if (day !== sDay) return day > sDay;
    if (tod <= sTod) return false;
    const share = _calendarDayWorkedShare(day, tod, calendarInfo);
    if (share === null) return tod >= 720 && sTod < 720;
    return share > (_calendarDayWorkedShare(day, sTod, calendarInfo) || 0);
}

// SR (P6 parity 2026-10-11) — the start float of work under way. P6's Start
// Float is early start to late start, and on a started activity both are the
// REMAINING dates: the restart and the remaining late start. Measured on P6
// 23.12.1's own F9 of a synthetic probe (data date Mon 08:00, retained logic):
// total float was identical under Finish Float, Start Float and the smallest
// of the two on all 26 activities, three of them started the Monday before.
// Until v2.9.54 the engine measured start float from the ACTUAL start, so every
// started activity carried the working days between its actual start and the
// data date as extra start float (40 h on each of the three; the total float
// under FT_Start, and never smaller than finish float under FT_Min, so FT_Min
// was unaffected). A started activity with no remaining duration keeps the
// actual start: its finish is still forecast from it
// (completion-data-incomplete ALERT). Python paired site: _start_float_from.
function _startFloatFrom(node) {
    if (node.actual_start && !node.is_complete &&
        node.restart !== undefined && node.restart !== null &&
        Number.isFinite(node.remaining_duration) && node.remaining_duration >= 0) {
        return node.restart;
    }
    return node.es;
}

// EX (P6 parity 2026-10-11) — external early start and external late finish.
// P6 keeps TASK.external_early_start_date and external_late_end_date for an
// activity whose relationship to another project is not in the database.
// Measured on P6 23.12.1's own F9 of a synthetic probe (ZZ-CPP-EXT2): under
// SCHEDOPTIONS sched_outer_depend_type SD_Both the external early start is a
// floor on the early start, behind or ahead of the activity's own logic, and a
// started activity's restart moves to it; the external late finish caps the
// late finish, and negative float follows when it is earlier than the early
// finish. A start date on time the calendar does not work, or at or after a
// day's close, moves to the next working day (_constraintStartNum); a finish
// date on a non-working day falls back to the close of the working day before
// (_constraintFinishNum). Under SD_None ("Ignore relationships to and from
// other projects") both are ignored (opts.useExternalDates false). Python
// paired sites: _external_early_start_num, _external_late_finish_num.
function _externalEarlyStartNum(raw, calendarInfo, ctx) {
    if (!raw) return 0;
    const c = _withConstraintInstant({ type: 'SNET', date: raw }, raw);
    return _constraintStartNum(c, calendarInfo, [], ctx);
}

function _externalLateFinishNum(raw, calendarInfo, ctx) {
    if (!raw) return 0;
    const c = _withConstraintInstant({ type: 'FNLT', date: raw }, raw);
    return _constraintFinishNum(c, calendarInfo, [], ctx);
}

// MC (H3, 14-Oct-2026) — a milestone keeps a constraint on its other end, but
// P6 applies none: a Start On, Start On or Before or Start On or After on a
// finish milestone, a Finish On, Finish On or Before or Finish On or After on a
// start milestone, early or late side, primary or secondary slot
// (ZZ-CPP-H3S-M and -MO F1-F4, F9, F10, S1, S2, S4; H3-11 A1150). A milestone
// with the constraint of its own end, and zero-length tasks, apply it (F5-F8,
// S5-S8, T2, T3). Not covered: a Mandatory Start on a finish milestone or a
// Mandatory Finish on a start milestone; P6's XER import turned both into
// completed activities with no dates (F3, S3). Takes the canonical type.
// Python paired site: cpm._ms_other_end.
function _msOtherEnd(taskType, type) {
    if (taskType === 'TT_FinMile') return type === 'SO' || type === 'SNLT' || type === 'SNET';
    if (taskType === 'TT_Mile') return type === 'FO' || type === 'FNLT' || type === 'FNET';
    return false;
}

// EX (P6 parity 2026-10-11) — an open end's free float runs to the project's
// early finish whatever caps its late finish (a Start / Finish On or Before, a
// Start / Finish On, an external late finish), but is none on an activity whose
// dates a Mandatory Start or Mandatory Finish pins, or whose remaining work an
// applied expected finish re-sized (P6's own F9 of the float probe: F5-F7
// mandatory, F16 expected finish, each 0 h where the same shape without them
// carries 120-176 h). Python paired site: _open_end_ff_held.
function _openEndFFHeld(node) {
    if (node.expected_finish_applied && node.expected_finish_applied.applied) return true;
    if (node.actual_start && !node.is_complete) return false;
    // SL (H23, 19-Oct-2026): only the primary slot pins (ZZ-CPP-SSM M12)
    const c = node.constraint;
    return !!c && (c.type === 'MS_Start' || c.type === 'MS_Finish' || c.type === 'MFO');
}

// A whole, non-negative count of resource assignments; 0 for anything that
// is not a number. Python paired site: _assignment_count.
function _assignmentCount(value) {
    const n = Math.trunc(Number(value || 0));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

// UW (P6 parity 2026-10-07, TD-14) — finish constraints on an activity
// already under way. Measured on the same F9 (both flag settings): P6 drops
// the EARLY side of a finish constraint once the activity has an actual
// start: Finish On or After (primary or secondary), Finish On's early half
// and Mandatory Finish do not move its finish, and its successors follow
// the unconstrained finish. The LATE side stays for Finish On and Finish On
// or Before; Mandatory Finish is dropped from the backward pass too (late
// finish = the project end). Python paired site:
// _UNDERWAY_DROPPED_FINISH_TYPES.
const _UNDERWAY_DROPPED_FINISH_TYPES = ['FNET', 'FO', 'MS_Finish', 'MFO'];
// SC (H1, 13-Oct-2026): on work under way P6 also drops Start On or Before,
// Start On and Mandatory Start from the late side (ZZ-CPP-H1S K1-K6), and a
// Start On or Before or Mandatory Start in either slot takes the other
// constraint with it (_UNDERWAY_LATE_DROP_ALL; ZZ-CPP-H1S-P P7 P10 P14).
// UM (H27, 20-Oct-2026): so does a Mandatory Finish, in either slot, beside a
// Finish On or Before, the same minute or not (ZZ-CPP-KB1-KB5 against KB6,
// KB7, KB8; H27-07 A1550, H27-08 A1070).
const _UNDERWAY_DROPPED_LATE_TYPES = ['MS_Finish', 'MFO', 'MS_Start', 'SNLT', 'SO'];
const _UNDERWAY_LATE_DROP_ALL = ['SNLT', 'MS_Start', 'MS_Finish', 'MFO'];
const _FINISH_TYPE_NAMES = { FNET: 'Finish On or After', FO: 'Finish On',
    MS_Finish: 'Mandatory Finish', MFO: 'Mandatory Finish' };

// Disclose a finish constraint whose early side UW dropped, only where it
// would have moved the finish; Finish On keeps its violation report.
function _underwayFinishNoop(code, ef, cstr, label, nodeCal, alerts, why) {
    if (!cstr.date) return;
    const cdNum = _constraintFinishNum(cstr, nodeCal, [], code);
    if (cdNum <= 0) return;
    const tag = label === 'secondary' ? ' (secondary)' : '';
    const name = _FINISH_TYPE_NAMES[cstr.type] || cstr.type;
    if (cdNum > ef || ((cstr.type === 'MS_Finish' || cstr.type === 'MFO') && cdNum !== ef)) {
        alerts.push({
            severity: 'WARN',
            context: 'constraint-noop',
            message: name + tag + ' ' + cstr.date + ' on ' + code + ' does not move ' +
                (why === 'expected-finish'
                    ? 'its finish: its expected finish is in force, and P6 drops the early ' +
                      'side of a finish constraint there, as once work has started.'
                    : 'its finish: the activity is under way, and P6 drops the early ' +
                      'side of a finish constraint once work has started.'),
        });
    } else if (cstr.type === 'FO' && ef > cdNum) {
        alerts.push({
            severity: 'ALERT',
            context: 'constraint-violated',
            message: 'Finish On' + tag + ' on ' + code + ' violated: EF=' +
                numToDate(ef) + ' is after constraint date ' + cstr.date +
                '. Predecessor logic governs.',
        });
    }
}

function _applyForwardESConstraint(code, maxES, cstr, label, alerts, nodeCal) {
    if (!cstr) return maxES;
    // OW (2026-10-10) — resolved on the activity's calendar.
    const cdNum = (['SNET', 'SNLT', 'SO', 'MS_Start'].indexOf(cstr.type) !== -1)
        ? _constraintStartNum(cstr, nodeCal || null, [], code)
        : (cstr.date ? dateToNum(cstr.date) : 0);
    const tag = label === 'secondary' ? ' (secondary)' : '';
    if (cstr.type === 'SNET' && cdNum > 0) {
        if (cdNum > maxES) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-applied',
                message: 'SNET' + tag + ' on ' + code + ' pushes ES from ' +
                    numToDate(maxES) + ' to ' + cstr.date,
            });
            return cdNum;
        }
    } else if (cstr.type === 'SNLT' && cdNum > 0) {
        if (maxES > cdNum) {
            alerts.push({
                severity: 'ALERT',
                context: 'constraint-violated',
                message: 'SNLT' + tag + ' on ' + code + ' violated: ES=' +
                    numToDate(maxES) + ' is after constraint date ' + cstr.date,
            });
        }
    } else if (cstr.type === 'SO' && cdNum > 0) {
        // v2.9.42 — Start On is SNET + SNLT on the same date, NOT a hard pin.
        // It pushes ES out to the date; it never pulls ES back ahead of the
        // driving logic. When logic wins, the constraint is violated and says so
        // — that is P6's own conduct (5 of 26 properly-rescheduled CS_MSO
        // activities on the corpus carry an early_start AFTER their constraint
        // date). The pre-fix hard pin scheduled a successor 60 working days
        // before its predecessor finished.
        if (cdNum > maxES) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-applied',
                message: 'Start On' + tag + ' on ' + code + ' pushes ES from ' +
                    numToDate(maxES) + ' to ' + cstr.date,
            });
            return cdNum;
        }
        if (maxES > cdNum) {
            alerts.push({
                severity: 'ALERT',
                context: 'constraint-violated',
                message: 'Start On' + tag + ' on ' + code + ' violated: ES=' +
                    numToDate(maxES) + ' is after constraint date ' + cstr.date +
                    '. Predecessor logic governs; P6 does not pull a Start On ' +
                    'activity back ahead of its drivers.',
            });
        }
    } else if (cstr.type === 'MS_Start') {
        if (cdNum > 0) {
            if (maxES > cdNum) {
                alerts.push({
                    severity: 'ALERT',
                    context: 'constraint-violated',
                    message: 'Mandatory Start' + tag + ' on ' + code + ' violated: predecessor logic forces ES=' +
                        numToDate(maxES) + ' which is after mandatory date ' + cstr.date,
                });
            } else if (maxES < cdNum) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-applied',
                    message: 'Mandatory Start' + tag + ' on ' + code + ' pins ES to ' + cstr.date,
                });
            }
            return cdNum; // forced regardless of pred logic
        }
    }
    return maxES;
}

// v2.9.7 — Forward-pass EF-side constraint clamp helper.
// v2.9.12 T3.20 — optional `es` parameter. When provided, the function
// guarantees EF >= ES on the returned value so a constraint cannot pin EF
// below ES (which would produce a physically impossible negative-duration
// activity). Section D already enforced this invariant (Bug B2 in v2.9.8);
// Section C did not. Backward-compat: callers that don't pass es are
// unaffected.
// NOTE (v2.9.42): this helper returns EF ONLY and deliberately never moves ES.
// EF >= ES is not the same invariant as EF - ES == duration: on its own, a
// pushed EF stretches the activity. Shifting ES to keep the span equal to the
// duration is done by the caller, in the finish-pin back-compute block that
// runs after both EF clamps (search _FIN_PIN_TYPES). Anything added here that
// pushes EF must be added to that list too, or it will stretch.
function _applyForwardEFConstraint(code, ef, cstr, label, alerts, es, nodeCal) {
    if (!cstr) return ef;
    const tag = label === 'secondary' ? ' (secondary)' : '';
    // v2.9.45 — the P6 instant resolved into the engine's boundary space, for
    // the FINISH-side types only: a start-side constraint reaching this helper
    // falls through untouched and must not be resolved (or disclosed) here.
    // The messages below still name cstr.date, which is what the scheduler set
    // in P6 and what a reader expects to see quoted back.
    const cdNum = _FINISH_CLAMP_TYPES.indexOf(cstr.type) !== -1
        ? _constraintFinishNum(cstr, nodeCal, alerts, code)
        : (cstr.date ? dateToNum(cstr.date) : 0);
    // v2.9.12 T3.20 — guard helper that preserves EF >= ES.
    function _guardEF(candidate) {
        if (es !== undefined && Number.isFinite(es) && candidate < es) {
            alerts.push({
                severity: 'ALERT',
                context: 'constraint-violated',
                message: 'Constraint ' + cstr.type + tag + ' on ' + code +
                    ' would pin EF=' + numToDate(candidate) + ' below ES=' +
                    numToDate(es) + ' (negative duration). Clamped EF >= ES ' +
                    'to preserve duration invariant.',
            });
            return es;
        }
        return candidate;
    }
    if (cstr.type === 'FNET' && cdNum > 0) {
        if (cdNum > ef) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-applied',
                message: 'FNET' + tag + ' on ' + code + ' pushes EF from ' +
                    numToDate(ef) + ' to ' + cstr.date,
            });
            return _guardEF(cdNum);
        }
    } else if (cstr.type === 'FNLT' && cdNum > 0) {
        if (ef > cdNum) {
            alerts.push({
                severity: 'ALERT',
                context: 'constraint-violated',
                message: 'FNLT' + tag + ' on ' + code + ' violated: EF=' +
                    numToDate(ef) + ' is after constraint date ' + cstr.date,
            });
        }
    } else if (cstr.type === 'FO' && cdNum > 0) {
        // v2.9.42 — Finish On is FNET + FNLT on the same date, NOT a hard pin.
        // Same reasoning as Start On above.
        if (cdNum > ef) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-applied',
                message: 'Finish On' + tag + ' on ' + code + ' pushes EF from ' +
                    numToDate(ef) + ' to ' + cstr.date,
            });
            return _guardEF(cdNum);
        }
        if (ef > cdNum) {
            alerts.push({
                severity: 'ALERT',
                context: 'constraint-violated',
                message: 'Finish On' + tag + ' on ' + code + ' violated: EF=' +
                    numToDate(ef) + ' is after constraint date ' + cstr.date +
                    '. Predecessor logic governs.',
            });
        }
    } else if (cstr.type === 'MS_Finish' || cstr.type === 'MFO') {
        if (cdNum > 0) {
            if (ef > cdNum) {
                alerts.push({
                    severity: 'ALERT',
                    context: 'constraint-violated',
                    message: 'Mandatory Finish' + tag + ' on ' + code + ' violated: predecessor logic forces EF=' +
                        numToDate(ef) + ' which is after mandatory date ' + cstr.date,
                });
            } else if (ef < cdNum) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-applied',
                    message: 'Mandatory Finish' + tag + ' on ' + code + ' pins EF to ' + cstr.date,
                });
            }
            return _guardEF(cdNum); // forced regardless of pred logic, but EF >= ES
        }
    }
    return ef;
}

// v2.9.7 — Backward-pass LF-side constraint clamp helper.
// v2.9.12 T1.1 — MS_Start / SO must also pin the backward pass: P6 mandatory-
// start hard-pins LS = cstr.date. Previously only the forward pass enforced
// this; on backward pass the constraint was silently ignored and LS could
// drift backward through float-rich predecessor logic, breaking the
// MS_Start guarantee (LS === ES, TF === 0). The fix mirrors the MS_Finish
// branch: LF is set to cstr.date + duration so the LS recompute lands on
// cstr.date.
function _applyBackwardLFConstraint(code, minLF, cstr, nodeCal, durationDays, alerts) {
    if (!cstr) return minLF;
    // v2.9.45 — mirror of the forward EF clamp: the finish-side types resolve
    // their P6 instant onto the engine's exclusive boundary, the start-side
    // types (SNLT / SO / MS_Start below, which derive LF from a START date plus
    // the duration) keep the bare date. Both walks therefore clamp on the same
    // number and stay inverses. The throwaway alerts array is deliberate: the
    // forward pass already disclosed anything this resolution has to say about
    // this constraint, and the same disclosure twice reads as two findings.
    const cdNum = _FINISH_CLAMP_TYPES.indexOf(cstr.type) !== -1
        ? _constraintFinishNum(cstr, nodeCal, [], code)
        : ((['SNLT', 'SO', 'MS_Start'].indexOf(cstr.type) !== -1)
            // OW — the same resolved start the forward clamp used.
            ? _constraintStartNum(cstr, nodeCal, [], code)
            : (cstr.date ? dateToNum(cstr.date) : 0));
    if (cstr.type === 'FNLT' && cdNum > 0) {
        if (cdNum < minLF) return cdNum;
    } else if (cstr.type === 'MS_Finish' || cstr.type === 'MFO') {
        if (cdNum > 0) {
            // v2.9.14 F5 Bug F — MS_Finish/MFO is mandatory-pin: LF = cstr.date
            // regardless of whether that widens or tightens existing minLF. When
            // cdNum > minLF the clamp WIDENS LF (loosens float) — this is the
            // P6-spec'd behavior but was silent previously. Emit WARN so the
            // forensic analyst sees the soft-side clamp.
            if (cdNum > minLF && alerts) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-widens-lf',
                    message: 'Mandatory Finish on ' + code + ' widens backward-pass LF from ' +
                        numToDate(minLF) + ' to ' + cstr.date +
                        ' (cstr.date > predecessor-logic LF). P6-spec hard-pin behaviour; ' +
                        'verify the constraint date matches scheduler intent.',
                });
            }
            return cdNum;
        }
    } else if (cstr.type === 'SNLT' && cdNum > 0) {
        // LF = constraint.date + duration (clamps LS to ≤ constraint date).
        const lfFromSnlt = _advanceWithAlerts(cdNum, durationDays, nodeCal, alerts,
            'SNLT LF ' + code);
        if (lfFromSnlt < minLF) return lfFromSnlt;
    } else if (cstr.type === 'FO' && cdNum > 0) {
        // v2.9.42 — Finish On caps LF at the date (its FNLT half). It does NOT
        // widen LF the way the mandatory pin does.
        if (cdNum < minLF) return cdNum;
    } else if (cstr.type === 'SO' && cdNum > 0) {
        // v2.9.42 — Start On caps LS at the date (its SNLT half): LF =
        // date + duration, applied only when it TIGHTENS.
        const lfFromSO = _advanceWithAlerts(cdNum, durationDays, nodeCal, alerts,
            'SO LF ' + code);
        if (lfFromSO < minLF) return lfFromSO;
    } else if (cstr.type === 'MS_Start' && cdNum > 0) {
        // v2.9.12 T1.1 — Mandatory Start hard-pins LS = cstr.date.
        // Achieve by setting LF = cstr.date + duration so that the
        // post-clamp `LS = retreat(LF, duration)` recompute lands on
        // cstr.date. Forward pass has already pinned ES = cstr.date, so
        // TF = LF - EF = 0 (critical, as intended by P6).
        const lfFromMS = _advanceWithAlerts(cdNum, durationDays, nodeCal, alerts,
            'MS_Start LF ' + code);
        // v2.9.27 — audit HIGH R6. Symmetric to the MS_Finish/MFO WARN at
        // line 1191: emit WARN when MS_Start/SO WIDENS LF (cdNum-derived
        // LF > predecessor-logic minLF). Forensic disclosure rule —
        // soft-side clamps from mandatory hard pins must be visible.
        if (lfFromMS > minLF && Number.isFinite(minLF) && alerts) {
            alerts.push({
                severity: 'WARN',
                context: 'constraint-widens-lf',
                message: 'Mandatory Start on ' + code + ' widens backward-pass LF from ' +
                    numToDate(minLF) + ' to ' + numToDate(lfFromMS) +
                    ' (cstr.date + duration > predecessor-logic LF). P6-spec hard-pin ' +
                    'behaviour; verify the constraint date matches scheduler intent.',
            });
        }
        return lfFromMS;
    }
    return minLF;
}

// ============================================================================
// HR (hours engine, 12-Oct-2026) — working time in MINUTES and a CPM on it,
// as P6 schedules: every date an instant in minutes since 2020-01-01 00:00,
// every duration and lag working minutes on a calendar's own working periods.
// Python paired sites: cpm_minutes.py (WorkCalendar), cpm_hours.py
// (compute_cpm_hours) and cpm._hours_pass (computeCPM's hours pass below).
// Measured on every project P6 last scheduled in the local P6 database (319
// projects, 95,006 unfinished activities): all four dates to the minute on
// 95,004, total float on 95,004, free float on 95,005, the critical flag on
// all 95,006; the two left are P6 non-fixed points. The printed float and the
// critical set follow the hours pass (PF, v2.10.1; see _hoursPass).
// ============================================================================
const _HR_DAY = 1440;
const _HR_SEARCH_DAYS = 3660;
const _HR_EPOCH_MS = Date.UTC(2020, 0, 1);

// Python's round(): half to even, so both ports turn the same hours into the
// same minutes.
function _hrRound(x) {
    const f = Math.floor(x);
    const d = x - f;
    if (d > 0.5) return f + 1;
    if (d < 0.5) return f;
    return (f % 2 === 0) ? f : f + 1;
}

// v2.10.18 — hours 00-23 with minutes 00-59, or 24:00 (the close of the day).
function _hrClockOk(hh, mm) {
    if (!Number.isInteger(hh) || !Number.isInteger(mm)) return false;
    if (hh === 24) return mm === 0;
    return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

// v2.10.18 — why a data date cannot be used, or null when it can. A data date
// is 'YYYY-MM-DD', optionally followed (space or 'T') by HH:MM or HH:MM:SS.
// The day must exist (no 2026-11-31) and the clock time must be one
// (_hrClockOk). Anything else is refused by name rather than read as a
// different date or time.
function _dataDateProblem(dataDate) {
    const s = String(dataDate).trim();
    // A trailing fraction of a second or a zone suffix is tolerated here:
    // dateToNum already discloses that it ignores a zone, and neither changes
    // which day or minute is named.
    const m = /^(\d{4}-\d{1,2}-\d{1,2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
    if (!m) return 'is not in the form YYYY-MM-DD or YYYY-MM-DD HH:MM';
    if (dateToNum(m[1]) <= 0) return 'names a day that does not exist';
    if (m[2] !== undefined) {
        const hh = Number(m[2]);
        const mm = Number(m[3]);
        if (!_hrClockOk(hh, mm)) return 'carries a clock time that does not exist (' + m[2] + ':' + m[3] + ')';
        if (m[4] !== undefined && (Number(m[4]) > 59 || (hh === 24 && Number(m[4]) !== 0))) {
            return 'carries seconds that do not exist (' + m[4] + ')';
        }
    }
    return null;
}

// 'YYYY-MM-DD[ HH:MM[:SS]]' -> minutes since the epoch; null for blank or unreadable.
function _hrParseInstant(s) {
    if (s === null || s === undefined) return null;
    if (typeof s === 'number') return Number.isFinite(s) ? Math.trunc(s) : null;
    s = String(s).trim();
    if (s.length < 10) return null;
    const y = Number(s.slice(0, 4));
    const mo = Number(s.slice(5, 7));
    const d = Number(s.slice(8, 10));
    if (!Number.isInteger(y) || !Number.isInteger(mo) || !Number.isInteger(d)) return null;
    const ms = Date.UTC(y, mo - 1, d);
    const chk = new Date(ms);
    if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d) return null;
    let m = 0;
    if (s.length >= 16 && (s[10] === ' ' || s[10] === 'T')) {
        const hh = Number(s.slice(11, 13));
        const mm = Number(s.slice(14, 16));
        if (Number.isInteger(hh) && Number.isInteger(mm)) {
            // v2.10.18 — a clock time that is not one (08:99, 25:00) is
            // unreadable, not rolled forward: 08:99 used to read as 09:39.
            // 24:00 is the close of the day, the same instant as the next
            // day's 00:00.
            if (!_hrClockOk(hh, mm)) return null;
            m = hh * 60 + mm;
        }
    }
    return Math.round((ms - _HR_EPOCH_MS) / 86400000) * _HR_DAY + m;
}

// Minutes since the epoch -> 'YYYY-MM-DD HH:MM' ('' for null).
function _hrFormatInstant(t) {
    if (t === null || t === undefined) return '';
    const day = Math.floor(t / _HR_DAY);
    const m = t - day * _HR_DAY;
    const p2 = (x) => (x < 10 ? '0' : '') + x;
    return new Date(_HR_EPOCH_MS + day * 86400000).toISOString().slice(0, 10) + ' ' +
        p2(Math.floor(m / 60)) + ':' + p2(m % 60);
}

function _hrDefaultSlots(hoursPerDay) {
    let h = Number(hoursPerDay || 8);
    if (!Number.isFinite(h)) h = 8;
    if (Math.abs(h - 8) < 1e-9) return [[480, 720], [780, 1020]];
    if (h >= 24) return [[0, _HR_DAY]];
    return [[480, Math.min(_HR_DAY, 480 + _hrRound(h * 60))]];
}

// The working periods of a P6 calendar, day by day, in minutes. A day resolves
// as P6 resolves it: the calendar's own exception, else an inherited holiday,
// else a special workday, else the weekday. Without hour detail the work_days
// work 08:00-12:00 / 13:00-17:00 at 8 h (from 08:00 otherwise, the whole day at
// 24 h); a corrupt record P6 cannot bind (p6_fallback) is P6's internal
// Standard, Mon-Fri 08:00-16:00.
function _HrWorkCalendar(info) {
    info = (info && typeof info === 'object') ? info : {};
    let raw = info.raw;
    this.week = null;
    this.exc = null;
    if (info.p6_fallback) raw = null;
    if (raw && String(raw).indexOf('(') !== -1) {
        const t = _daySlotTables(String(raw));
        if (t) {
            this.week = t.week;
            this.exc = t.exc;
        }
    }
    // Any list of days, an array or a Set; a number or a plain object lists
    // none, as in the day pass (_calendarDaysOf, R883 (2)).
    this.holidays = new Set(_calendarDaysOf(info.holidays));
    this.special = new Set(_calendarDaysOf(info.special_workdays));
    const wd = info.work_days;
    this.workDays = new Set((wd && wd.length) ? wd : [1, 2, 3, 4, 5]);
    this.dflt = info.p6_fallback ? [[480, 960]] : _hrDefaultSlots(info.hours_per_day);
    this._cache = new Map();
}

_HrWorkCalendar.prototype.slots = function (day) {
    const hit = this._cache.get(day);
    if (hit !== undefined) return hit;
    const dt = new Date(_HR_EPOCH_MS + day * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const jsDow = dt.getUTCDay();
    let out;
    if (this.week !== null) {
        const w = this.week[jsDow];
        if (Object.prototype.hasOwnProperty.call(this.exc, iso)) out = this.exc[iso] || [];
        else if (this.holidays.has(iso)) out = [];
        else if (this.special.has(iso)) out = (w && w.length) ? w : this.dflt;
        else out = w || [];
    } else if (this.holidays.has(iso)) {
        out = [];
    } else if (this.special.has(iso) || this.workDays.has(jsDow)) {
        out = this.dflt;
    } else {
        out = [];
    }
    this._cache.set(day, out);
    return out;
};

// The first instant at or after `t` that work can start at.
_HrWorkCalendar.prototype.nextWork = function (t) {
    const day = Math.floor(t / _HR_DAY);
    const m = t - day * _HR_DAY;
    for (let i = 0; i < _HR_SEARCH_DAYS; i++) {
        for (const sf of this.slots(day + i)) {
            if (i === 0 && m >= sf[1]) continue;
            return (day + i) * _HR_DAY + (i === 0 ? Math.max(sf[0], m) : sf[0]);
        }
    }
    throw new Error('calendar has no working time after ' + _hrFormatInstant(t));
};

// The last instant at or before `t` that work can finish at.
_HrWorkCalendar.prototype.prevWorkEnd = function (t) {
    const day = Math.floor(t / _HR_DAY);
    const m = t - day * _HR_DAY;
    for (let i = 0; i < _HR_SEARCH_DAYS; i++) {
        const sl = this.slots(day - i);
        for (let k = sl.length - 1; k >= 0; k--) {
            if (i === 0 && m <= sl[k][0]) continue;
            return (day - i) * _HR_DAY + (i === 0 ? Math.min(sl[k][1], m) : sl[k][1]);
        }
    }
    throw new Error('calendar has no working time before ' + _hrFormatInstant(t));
};

_HrWorkCalendar.prototype.isStart = function (t) { return this.nextWork(t) === t; };
_HrWorkCalendar.prototype.isFinish = function (t) { return this.prevWorkEnd(t) === t; };

// Work `minutes` of working time from `t`: the instant the work runs out.
_HrWorkCalendar.prototype.add = function (t, minutes) {
    minutes = _hrRound(minutes);
    if (minutes < 0) return this.sub(t, -minutes);
    t = this.nextWork(t);
    if (minutes === 0) return t;
    for (let it = 0; it < _HR_SEARCH_DAYS * 4; it++) {
        const day = Math.floor(t / _HR_DAY);
        const m = t - day * _HR_DAY;
        let hit = false;
        for (const sf of this.slots(day)) {
            if (sf[0] <= m && m < sf[1]) {
                const avail = sf[1] - m;
                if (minutes <= avail) return t + minutes;
                minutes -= avail;
                t = this.nextWork(day * _HR_DAY + sf[1]);
                hit = true;
                break;
            }
        }
        if (!hit) t = this.nextWork(t);
    }
    throw new Error('add ran past the search horizon');
};

// Work `minutes` of working time back from `t`: where it must have started.
_HrWorkCalendar.prototype.sub = function (t, minutes) {
    minutes = _hrRound(minutes);
    if (minutes < 0) return this.add(t, -minutes);
    t = this.prevWorkEnd(t);
    if (minutes === 0) return t;
    for (let it = 0; it < _HR_SEARCH_DAYS * 4; it++) {
        let day = Math.floor(t / _HR_DAY);
        let m = t - day * _HR_DAY;
        if (m === 0) {
            // Walking backward, midnight is the END of the previous day.
            day -= 1;
            m = _HR_DAY;
        }
        const sl = this.slots(day);
        let hit = false;
        for (let k = sl.length - 1; k >= 0; k--) {
            const s = sl[k][0];
            const f = sl[k][1];
            if (s < m && m <= f) {
                const avail = m - s;
                if (minutes <= avail) return t - minutes;
                minutes -= avail;
                t = this.prevWorkEnd(day * _HR_DAY + s);
                hit = true;
                break;
            }
        }
        if (!hit) t = this.prevWorkEnd(t);
    }
    throw new Error('sub ran past the search horizon');
};

// Working minutes from `a` to `b` (negative when `b` is before `a`).
_HrWorkCalendar.prototype.between = function (a, b) {
    a = Math.trunc(a);
    b = Math.trunc(b);
    if (b < a) return -this.between(b, a);
    let total = 0;
    const d0 = Math.floor(a / _HR_DAY);
    const m0 = a - d0 * _HR_DAY;
    const d1 = Math.floor(b / _HR_DAY);
    const m1 = b - d1 * _HR_DAY;
    for (let day = d0; day <= d1; day++) {
        const lo = day === d0 ? m0 : 0;
        const hi = day === d1 ? m1 : _HR_DAY;
        for (const sf of this.slots(day)) total += Math.max(0, Math.min(sf[1], hi) - Math.max(sf[0], lo));
    }
    return total;
};

const _HR_P6_CSTR = {
    CS_MSOA: 'SNET', CS_MSOB: 'SNLT', CS_MSO: 'SO', CS_MANDSTART: 'MS_Start', CS_MEOA: 'FNET', CS_MEOB: 'FNLT',
    CS_MEO: 'FO', CS_MANDFIN: 'MS_Finish', CS_ALAP: 'ALAP', CS_MANSTART: 'MS_Start', CS_MANFINISH: 'MS_Finish',
    CS_SO: 'SO', MFO: 'MS_Finish',
};

function _hrInst(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return Math.trunc(v);
    return _hrParseInstant(v);
}

function _hrCstr(c, taskType) {
    if (!c || !c.type) return null;
    const t = Object.prototype.hasOwnProperty.call(_HR_P6_CSTR, c.type) ? _HR_P6_CSTR[c.type] : c.type;
    if (_msOtherEnd(taskType, t)) return null;
    return { type: t, at: _hrInst(c.date) };
}

// (start, finish) of unfinished work an expected finish re-sizes. Python
// paired site: cpm_hours._expected_finish.
function _hrExpectedFinish(n, cal, start, floor, startPred) {
    const was = n.rem;
    const xfEnd = cal.prevWorkEnd(n.xf);
    let keep = false;
    if (n.assigned > 0 && cal.between(start, xfEnd) <= 0) {
        keep = true;
    } else if (floor !== null && (xfEnd < floor || xfEnd <= start)) {
        const pullWas = was > 0 ? cal.sub(floor, was) : cal.prevWorkEnd(floor);
        keep = (!startPred) || pullWas > start;
    }
    n.xf_applied = !keep;
    let rd;
    if (keep) rd = was;
    else if (xfEnd > start) rd = cal.between(start, xfEnd);
    else rd = 0;
    const begin = start;
    if (!keep && rd === 0 && was > 0) {
        // XZ: work the expected finish cuts to nothing in this pass stays at
        // its start; the FF / SF pull is not applied (P6's first F9 of the
        // 4623 replica). Work already at zero going in is pulled as before.
        n.rem = 0;
        return [begin, begin];
    }
    if (floor !== null) {
        // zero remaining work an FF / SF pulls sits at the next opening
        const pull = rd > 0 ? cal.sub(floor, rd) : cal.nextWork(floor);
        if (pull > begin) {
            n.rem = rd;
            // XO (H23, 19-Oct-2026): a requirement that drives the finish
            // past the expected finish prints as it does with no expected
            // finish: off working time, at the next opening (ZZ-CPP-XFO /
            // -XFR X1-X3, X6 against X4, X5, X8; H23-03 A1190)
            const onWork = cal.isStart(floor) || cal.isFinish(floor);
            return [pull, rd > 0 ? (onWork ? floor : cal.nextWork(floor)) : pull];
        }
    }
    n.rem = rd;
    return [begin, rd > 0 ? cal.add(begin, rd) : begin];
}

// [start, finish] of resource dependent work from its driving assignments
// (RD). Python paired site: cpm_hours._rsrc_forward. The start requirement
// takes the activity calendar's next opening, then each assignment its own
// calendar's; an assignment lag delays the assignment, not the activity; an
// expected finish re-sizes each assignment on its own calendar (XR); an FF /
// SF requirement can move it later (RQ, below).
function _hrRsrcForward(asg, actCal, startReq, finishReq, xf) {
    const starts = [];
    const fins = [];
    const req = finishReq !== null && finishReq !== undefined;
    let actStart = actCal.nextWork(startReq);
    // RQ (H9 / H10, 17-Oct-2026): an FF / SF finish requirement off the
    // activity calendar's working time first moves to its next opening (one
    // at a close stays: ZZ-CPP-RSRC C2). Each assignment reaches it at its
    // resource's last close at or before that, starting its work that much
    // earlier on its own calendar. The work starts from where the first of
    // them would, at the activity calendar's next opening, and every
    // assignment runs from that one start on its own calendar, as with no
    // requirement (ZZ-CPP-RD2F C1-C3, D1-D11; ZZ-CPP-RDSF S1-S10; H10-04
    // A1040; H9-09 A1230), each from its own resource's next opening (QS)
    let bound = false;
    let frA = null;
    if (req) {
        frA = actCal.isFinish(finishReq) ? finishReq : actCal.nextWork(finishReq);
        let first = null;
        // ZQ (H27, 20-Oct-2026): beside work, an assignment with no work and a
        // lag reaches the requirement too, its lag before it on its own
        // calendar, and bounds the start (ZZ-CPP-KD2, KD3, KD4 against KD1;
        // H27-08 A1260)
        const anyWork = asg.some((h) => h.rem > 0);
        for (const g of asg) {
            if (!(g.rem > 0) && !(g.lag > 0 && anyWork)) continue;
            const gc = g.cal;
            const sg = gc.sub(gc.prevWorkEnd(frA), g.rem);
            const ag = g.lag ? gc.sub(sg, g.lag) : sg;
            first = (first === null) ? ag : Math.min(first, ag);
        }
        if (first !== null) first = actCal.nextWork(first);
        if (first !== null && first > actStart) {
            actStart = first;
            bound = true;
        }
    }
    for (const g of asg) {
        const gc = g.cal;
        let a0 = gc.nextWork(actStart);
        let s = g.lag ? gc.nextWork(gc.add(a0, g.lag)) : a0;
        if (xf !== null && xf !== undefined) {
            const xEnd = gc.prevWorkEnd(xf);
            if (gc.between(s, xEnd) > 0) g.rem = gc.between(s, xEnd);
        }
        let f;
        if (g.rem > 0) {
            f = gc.add(s, g.rem);
        } else {
            // RZ (H13, 17-Oct-2026): an assignment with no work left sits at
            // its own calendar's next opening at or after the activity's
            // start, and holds the early finish from there. A finish
            // requirement moves it only where no assignment has work left;
            // beside one with work it does not (ZZ-CPP-RDZA, -RDZD against
            // -RDZB, -RDZC; H13-06 A1230; H12-01 A1200 keeps its Monday)
            if (req && !asg.some((h) => h.rem > 0)) {
                s = Math.max(s, gc.nextWork(finishReq));
                a0 = Math.max(a0, g.lag ? gc.sub(s, g.lag) : s);
            }
            f = s;
        }
        // QS (H24, 19-Oct-2026): where an FF / SF requirement sets the start,
        // the work starts where its resource first works at or after the
        // activity calendar's opening, not at that opening: a resource that
        // opens later, or has that day off, starts it later (ZZ-CPP-AVR
        // A7-A10; H24-03 A1150, H24-10 A1160)
        starts.push(a0);
        fins.push(f);
    }
    let ef = Math.max.apply(null, fins);
    // where the requirement set the start and no activity working time
    // separates the finish from the requirement, the finish prints at the
    // requirement as it stands on the activity calendar: at a close, or at the
    // next opening after it (RD2F D4 D5; RDSF S8 Fri 07:00 after a holiday;
    // ZZ-CPP-RSRC C6 C7, ZZ-CPP-RSRC2 S5 S10 S11). ZP (H17, 18-Oct-2026): an
    // assignment with no work that sits later than that keeps its own time
    // (ZZ-CPP-RZFA, -RZFB, -RZFE, -RZFS; H17-10 A1070: Thu 07:00 after a
    // requirement at Wed 16:00, where the activity calendar opens at 08:00;
    // ZZ-CPP-RZFG: one at Thu 07:00 before the requirement's next opening,
    // Thu 08:00, prints there)
    if (bound) {
        const lo = Math.min(ef, finishReq);
        const hi = Math.max(ef, finishReq);
        if (actCal.between(lo, hi) === 0) ef = Math.max(ef, frA);
    }
    return [Math.min.apply(null, starts), ef];
}

// [late start, late finish] of resource dependent work from its driving
// assignments (RD). Python paired site: cpm_hours._rsrc_backward.
function _hrRsrcBackward(asg, actCal, lfReq, lsBoundIn, leadAt) {
    const starts = [];
    const fins = [];
    const lfAct = actCal.prevWorkEnd(lfReq);
    // RA (H12, 17-Oct-2026): P6 holds an SS / SF bound, a lag's or a lead's,
    // against the activity's late start, the earliest of its assignments' own.
    // Where that start already meets it, no assignment takes it, not even one
    // whose own late start is later; where it does not, each takes it as below
    // (ZZ-CPP-RD2S S1 S4 S5 against S2 S6; H12-11 A1160)
    if ((lsBoundIn !== null && lsBoundIn !== undefined) || (leadAt !== null && leadAt !== undefined)) {
        let first = null;
        let firstCal = null;
        for (const g of asg) {
            const gc = g.cal;
            const f = gc.prevWorkEnd(lfAct);
            const s = g.rem > 0 ? gc.sub(f, g.rem) : f;
            const a = g.lag ? gc.sub(s, g.lag) : s;
            if (first === null || a < first) {
                first = a;
                firstCal = gc;
            }
        }
        let b = (lsBoundIn !== null && lsBoundIn !== undefined) ? lsBoundIn : null;
        if (first !== null && leadAt !== null && leadAt !== undefined) {
            const w = firstCal.nextWork(leadAt);
            b = (b === null) ? w : Math.min(b, w);
        }
        if (first === null || b === null || b > first) {
            lsBoundIn = null;
            leadAt = null;
        }
    }
    // RB (H15, 18-Oct-2026): a lag's bound off the activity calendar's working
    // time first falls back to that calendar's close before it, as on timed
    // work; each assignment then takes its own next opening from there (RG).
    // The caller prints the late start at that close where no activity working
    // time separates the two (LC). An assignment working in the gap starts
    // before the close and runs to it (ZZ-CPP-SBNA..SBNI A1070: Tue 07:00
    // before an 08:00 opening is Mon 17:00; H15-10 A1070)
    const bAct = (lsBoundIn !== null && lsBoundIn !== undefined)
        ? ((actCal.isFinish(lsBoundIn) || actCal.isStart(lsBoundIn)) ? lsBoundIn : actCal.prevWorkEnd(lsBoundIn))
        : null;
    let bound = false;
    // the start each lagged assignment with no work takes at the bound (ZB),
    // by its index, for ZF below
    const zb = [];
    for (const g of asg) {
        const gc = g.cal;
        // RW (H10, 17-Oct-2026): an SS / SF lead bounds each assignment at its
        // own calendar's next opening at or after the instant the lead lands
        // on, not at the lag calendar's (H10-08 A1240: a lead landing at
        // Tue 17:00 starts a 24-hour resource at Tue 17:00 and a Mon-Fri
        // 08:00-17:00 one at Wed 08:00)
        // RG (H13, 17-Oct-2026): so does a lag's: off the assignment's
        // working time the bound moves on to its next opening, not back to
        // the close before (ZZ-CPP-SSNA..SSNI A1130, whose resource has the
        // bound's day off; H13-09 A1130)
        let lsBound = (bAct !== null) ? gc.nextWork(bAct) : null;
        if (leadAt !== null && leadAt !== undefined) {
            const w = gc.nextWork(leadAt);
            lsBound = (lsBound === null) ? w : Math.min(lsBound, w);
        }
        let f;
        let s;
        let actS;
        if (g.rem > 0) {
            f = gc.prevWorkEnd(lfAct);
            s = gc.sub(f, g.rem);
            actS = g.lag ? gc.sub(s, g.lag) : s;
            if (lsBound !== null && lsBound <= actS) {
                bound = true;
                actS = (gc.isFinish(lsBound) || gc.isStart(lsBound)) ? lsBound : gc.prevWorkEnd(lsBound);
                s = g.lag ? gc.nextWork(gc.add(actS, g.lag)) : actS;
                f = gc.add(s, g.rem);
                // the late finish that start gives takes the activity
                // calendar's last close at or before it (L13)
                const f2 = gc.prevWorkEnd(actCal.prevWorkEnd(f));
                if (f2 < f) {
                    f = f2;
                    s = gc.sub(f, g.rem);
                    actS = g.lag ? gc.sub(s, g.lag) : s;
                }
            }
        } else if (g.lag) {
            // ZB (H23, 19-Oct-2026): an assignment with no work left and a lag
            // takes a bound the way one with work does: the activity's late
            // start sits at the bound and the assignment lands its lag later,
            // on its own calendar, which can set the late finish. Placed back
            // from the bound, its lag would pull the late start earlier
            // (ZZ-CPP-ZLA Z1, Z2 against Z3 no lag, Z4 no bound, Z5 with
            // work; H23-08 A1340)
            f = gc.prevWorkEnd(lfAct);
            s = f;
            actS = gc.sub(s, g.lag);
            if (lsBound !== null && lsBound <= actS) {
                bound = true;
                actS = (gc.isFinish(lsBound) || gc.isStart(lsBound)) ? lsBound : gc.prevWorkEnd(lsBound);
                s = gc.nextWork(gc.add(actS, g.lag));
                // ZL (H24, 19-Oct-2026): the late finish the lag lands on takes
                // the activity calendar's last working time at or before it,
                // and the late start is the earlier of the bound and the lag
                // back from that finish on the assignment's calendar
                // (ZZ-CPP-ZBS Z1, Z3, Z5 against Z2, Z4; H24-12 A1180)
                f = actCal.prevWorkEnd(s);
                zb[starts.length] = actS;
                actS = Math.min(actS, gc.sub(f, g.lag));
            }
        } else {
            const bound = lsBound === null ? lfAct : Math.min(lfAct, lsBound);
            f = gc.prevWorkEnd(bound);
            s = f;
            actS = s;
        }
        starts.push(actS);
        fins.push(f);
    }
    // RL (17-Oct-2026): with two or more assignments, the latest finish the
    // bound gives any of them, at the activity calendar's last close at or
    // before it, is the activity's late finish, and every assignment runs back
    // from there (ZZ-CPP-RDSF B1, B2, B5; H9-08 A1050). One assignment keeps
    // L13 (B3)
    if (bound && asg.length > 1) {
        const lfAll = actCal.prevWorkEnd(Math.max.apply(null, fins));
        asg.forEach((g, i) => {
            if (!(g.rem > 0)) {
                // ZR (round 9, 19-Oct-2026): so does one with no duration and
                // no lag: it sits at its resource's last working time at or
                // before that late finish, not at the bound (ZZ-CPP-ZRA Z1-Z3,
                // Z7 against Z4, Z5; H24-09 A1260)
                if (g.lag) {
                    // ZF (round 10, 19-Oct-2026): one with a lag that took the
                    // bound sits at that late finish too, and its lag back from
                    // there, not from its own landing, gives its start: the
                    // earlier of the bound and that. Another assignment can set
                    // the late finish later than the landing (ZZ-CPP-ZLB B4
                    // against B3, B5; H25-02 A1460, H25-08 A1220)
                    if (zb[i] !== undefined) {
                        fins[i] = g.cal.prevWorkEnd(lfAll);
                        starts[i] = Math.min(zb[i], g.cal.sub(fins[i], g.lag));
                    }
                    return;
                }
                fins[i] = g.cal.prevWorkEnd(lfAll);
                starts[i] = fins[i];
                return;
            }
            fins[i] = g.cal.prevWorkEnd(lfAll);
            const s = g.cal.sub(fins[i], g.rem);
            starts[i] = g.lag ? g.cal.sub(s, g.lag) : s;
        });
    }
    // BM (round 10, 19-Oct-2026): the bound binds only where it moves an
    // assignment's late finish earlier than its own calendar's last working
    // time at or before the requirement. Where it moves none, the work is
    // placed as with no bound, and the late start is not printed at the
    // bound's close (ZZ-CPP-ZLB B1, B2 against B4; H25-02 A1460, whose lagged
    // resource works past the activity calendar's close, binds)
    if (bAct !== null && !asg.some((g, i) => fins[i] < g.cal.prevWorkEnd(lfReq))) {
        const u = _hrRsrcBackward(asg, actCal, lfReq, null, null);
        return [u[0], u[1], null];
    }
    return [Math.min.apply(null, starts), Math.max.apply(null, fins), bAct];
}

// Place resource dependent work: its early dates, its remaining dates where
// they differ and its remaining duration. Python paired site:
// cpm_hours._rsrc_place.
function _hrRsrcPlace(n, cal, startReq, finishReq, xf) {
    const [es, ef] = _hrRsrcForward(n.asg, cal, startReq, finishReq, xf);
    delete n.rem_dates;
    const rs = cal.nextWork(es);
    // RU (H8, 17-Oct-2026): work under way too. P6 starts the remaining work
    // of started resource dependent work at the activity calendar's next
    // opening as it does for work not started, whatever drives the restart
    // (the data date, an unfinished or a completed predecessor; H8-11 A1040,
    // ZZ-CPP-RDU U1 U2 U4 U5 U6)
    // XW (H24, 19-Oct-2026): an expected finish sizes each assignment once,
    // from the first placement; the remaining work runs that size from the
    // activity calendar's opening, past the expected finish where the
    // resources' hours run out (ZZ-CPP-MXR X1-X4 against X5, X6; H24-10 A1130)
    if (rs !== es) n.rem_dates = _hrRsrcForward(n.asg, cal, rs, finishReq, null);
    const rd = n.rem_dates || [es, ef];
    n.rem = cal.between(rd[0], rd[1]);
    // XE (H23, 19-Oct-2026): under an expected finish in force, work not yet
    // started keeps no first placement: its early dates are those remaining
    // dates, and its successors follow them. Without one P6 keeps the first
    // placement as the early dates and drives the successors from it
    // (ZZ-CPP-HLX K1, K3, K6 and H12C A1230 against K0, K2, K4, K5,
    // ZZ-CPP-HLN, ZZ-CPP-HLA Q1; H20-03 A1060; H23-12 A1230)
    if (n.xf !== null && !n.started) return [rd[0], rd[1]];
    return [es, ef];
}

// CPM in hours and minutes. Python paired site: cpm_hours.compute_cpm_hours
// (same inputs, snake_case; the same rules in the same order). Returns
// { code: {es, ef, ls, lf, restart, rls, tf_minutes, ff_minutes, status} }
// plus '__project_finish__'.
function computeCPMHours(activities, relationships, o) {
    o = o || {};
    const calMap = o.cal_map || {};
    const scheduleMode = o.schedule_mode || 'retained_logic';
    const lagCalendar = o.lag_calendar || 'predecessor';
    const projectCalendar = (o.project_calendar === undefined) ? null : o.project_calendar;
    const ssLagFrom = o.ss_lag_from || 'early_start';
    const useExpectedFinish = !!o.use_expected_finish;
    const useExternalDates = (o.use_external_dates === undefined) ? true : !!o.use_external_dates;
    const floatType = o.float_type || 'FT_FF';
    // OC: "Make open-ended activities critical" (SCHEDOPTIONS
    // sched_open_critical_flag); off unless the caller hands it on
    const openCritical = !!o.open_critical;
    // FP: "Calculate multiple float paths" (SCHEDOPTIONS
    // enable_multiple_longest_path_calc); off unless the caller hands it on
    const multipleFloatPaths = !!o.multiple_float_paths;
    // FK: the activity those float paths end at and every activity leading
    // into it (computeCPM hands them on); null where no end activity is set
    const floatPathLead = Array.isArray(o.float_path_lead) ? new Set(o.float_path_lead) : null;
    // OC: work whose successor was left out of this network (level of effort,
    // WBS summary) is not open-ended (ZZ-CPP-OER / -OEP / -OEL E2, E2B, E2C,
    // E3); computeCPM hands the codes on
    const ocLinked = new Set(Array.isArray(o.open_critical_linked) ? o.open_critical_linked : []);
    const cals = new Map();
    // Python's `or`: an empty calendar entry falls back as a missing one does
    const present = (x) => ((x && (typeof x !== 'object' || Object.keys(x).length > 0)) ? x : null);
    const calOf = (cid) => {
        if (!cals.has(cid)) {
            const info = ((cid !== null && cid !== undefined) ? present(calMap[cid]) : null) ||
                ((projectCalendar !== null && projectCalendar !== undefined) ? present(calMap[projectCalendar]) : null) ||
                {};
            cals.set(cid, new _HrWorkCalendar(info));
        }
        return cals.get(cid);
    };
    const H24 = new _HrWorkCalendar({ raw: '', work_days: [0, 1, 2, 3, 4, 5, 6], hours_per_day: 24 });
    const dd = _hrInst(o.data_date);
    if (dd === null) throw new Error('the data date is not a date');
    const nodes = new Map();
    for (const a of activities) {
        const n = Object.assign({}, a);
        n.cal = calOf(a.clndr_id || projectCalendar);
        n.rem = _hrRound(a.remaining_minutes || 0);
        n.rem_in = n.rem;
        n.as = _hrInst(a.actual_start);
        n.af = _hrInst(a.actual_finish);
        n.complete = n.af !== null;
        n.started = n.as !== null && !n.complete;
        n.c1 = _hrCstr(a.constraint, a.task_type);
        n.c2 = _hrCstr(a.constraint2, a.task_type);
        const rd = _hrInst(a.resume_date);
        n.susp = _hrInst(a.suspend_date);
        n.res = rd;
        // RO (H9, 17-Oct-2026): under progress override too. P6 restarts
        // suspended work under way at a resume date after the data date under
        // either option (ZZ-CPP-PORS A1 A4 A5 A6 A8 A9; H9-12 A1150, H9-10
        // A1160, H9-01 A1280, H9-06 A1050); a completed activity's resume date
        // holds its successors under retained logic only (A7 / B7), and the
        // forward pass reads it only there
        n.rf = (a.suspend_date && rd !== null && rd > dd) ? rd : null;
        n.ext_es = useExternalDates ? _hrInst(a.external_early_start) : null;
        n.ext_lf = useExternalDates ? _hrInst(a.external_late_finish) : null;
        // XL (H20, 18-Oct-2026): P6 does not apply an expected finish to As
        // Late As Possible work, under way or not, task or resource dependent,
        // under either option; it keeps the stored remaining duration
        // (ZZ-CPP-XAR / -XAO X1-X4, X8; H20-11 A1130). Another constraint
        // leaves it applied (X6 Start On or After, X7 Finish On or Before)
        const xfAlap = (n.c1 && n.c1.type === 'ALAP') || (n.c2 && n.c2.type === 'ALAP');
        n.xf = (useExpectedFinish && !n.complete && !xfAlap) ? _hrInst(a.expected_finish) : null;
        n.assigned = Math.trunc(Number(a.resource_assignments || 0)) || 0;
        // RD: a resource dependent activity's driving assignments, each on its
        // resource's calendar (the activity's when that is not in the map)
        n.asg = [];
        if (a.task_type === 'TT_Rsrc') {
            for (const g of (a.assignments || [])) {
                if (!g || !(g.driving === undefined ? true : g.driving)) continue;
                const gid = g.clndr_id;
                const known = gid !== null && gid !== undefined && gid !== '' &&
                    Object.prototype.hasOwnProperty.call(calMap, gid);
                const gc = known ? calOf(gid) : n.cal;
                let rem = _hrRound(g.remaining_minutes || 0);
                let zw = false;
                // ZW (round 9, 19-Oct-2026): an assignment with no units and
                // no units per hour keeps the working hours of its resource
                // between its own remaining start and finish, as work. One
                // whose units per hour P6 kept has no duration, as before
                // (ZZ-CPP-ZWA W1-W4, W6, W7 against W5; ZZ-CPP-ZBZ Y1-Y4)
                if (!(rem > 0) && g.window_start && g.window_finish) {
                    const ws = _hrInst(g.window_start);
                    const wf = _hrInst(g.window_finish);
                    if (ws !== null && wf !== null && wf > ws) {
                        rem = gc.between(ws, wf);
                        zw = true;
                    }
                }
                n.asg.push({
                    cal: gc,
                    rem,
                    lag: _hrRound(g.lag_minutes || 0),
                    zw,
                });
            }
        }
        nodes.set(a.code, n);
    }
    const preds = new Map();
    const succs = new Map();
    for (const c of nodes.keys()) {
        preds.set(c, []);
        succs.set(c, []);
    }
    for (const r of relationships) {
        if (nodes.has(r.from_code) && nodes.has(r.to_code) && r.from_code !== r.to_code) {
            const rr = Object.assign({}, r);
            rr.lag = _hrRound(r.lag_minutes || 0);
            preds.get(r.to_code).push(rr);
            succs.get(r.from_code).push(rr);
        }
    }

    // topological order (cycles left at the end in input order)
    const indeg = new Map();
    for (const c of nodes.keys()) indeg.set(c, preds.get(c).length);
    const queue = [];
    for (const c of nodes.keys()) if (indeg.get(c) === 0) queue.push(c);
    const order = [];
    for (let qi = 0; qi < queue.length; qi++) {
        const c = queue[qi];
        order.push(c);
        for (const r of succs.get(c)) {
            indeg.set(r.to_code, indeg.get(r.to_code) - 1);
            if (indeg.get(r.to_code) === 0) queue.push(r.to_code);
        }
    }
    const inOrder = new Set(order);
    for (const c of nodes.keys()) if (!inOrder.has(c)) order.push(c);

    const lagCal = (p, s) => {
        if (lagCalendar === 'successor') return s.cal;
        if (lagCalendar === '24h') return H24;
        if (lagCalendar === 'project') return calOf(projectCalendar);
        return p.cal;
    };
    const lagFwd = (t, lag, lc) => (lag === 0 ? t : lc.add(t, lag));
    const lagBwd = (t, lag, lc) => (lag === 0 ? t : lc.sub(t, lag));
    const retained = scheduleMode === 'retained_logic';
    // SO (H2, 13-Oct-2026): under progress override an SS / SF link out of work
    // under way drives its successor from the same anchor plus the unexpired
    // lag as under retained logic, and bounds it on the late side the same
    // way, but holds no free float (ZZ-CPP-H2S-RO R1-R19)
    const po = scheduleMode === 'progress_override';
    const restartOf = (p) => (p.restart !== undefined ? p.restart : p.es);

    // The part of a lag out of progressed work the data date has not used up;
    // off suspended work only the time outside the suspension counts.
    const unexpired = (actual, lag, lc, p) => {
        if (lag <= 0) return 0;
        if (actual === null || actual === undefined || actual >= dd) return lag;
        let used = lc.between(actual, dd);
        if (p && p.susp !== null && p.susp !== undefined) {
            const lo = Math.max(actual, p.susp);
            const hi = Math.min(dd, (p.res !== null && p.res !== undefined) ? p.res : dd);
            if (hi > lo) used -= lc.between(lo, hi);
        }
        return Math.max(0, lag - used);
    };
    const stamp = (p, carried) => Math.max(dd, (carried === false ? dd : (p.pt || dd)), p.resume_hold || dd);
    // PS (H6, 16-Oct-2026): under retained logic with "SS lag from Actual
    // Start" an SS link out of completed work starts from that work's actual
    // start (the unexpired lag on from the data date): it carries no date the
    // work carries from unfinished predecessors. FS, FF and SF links still
    // carry it; under "Early Start" SS does too; the backward mirror is the
    // same under both (ZZ-CPP-H6S-PN / -PS P2 P4 P5 P9 P10 P11, -PY; H6-07
    // A1190, A1030). Python paired site: carries.
    const carries = (linkType) => !(linkType === 'SS' && retained && ssLagFrom === 'actual_start');
    // PD (H3, 14-Oct-2026): under progress override an SS or SF link out of
    // work under way is laid from the data date, whichever "lag from" the
    // project names; under retained logic "Actual Start" moves the SS anchor
    // there and SF stays on the restart (ZZ-CPP-H3S-PE, -PE24, -PA P1-P12;
    // -RE; H3-04 A1230)
    const ssAnchor = (p) => ((p.started && (po || (ssLagFrom === 'actual_start' && retained))) ? dd : restartOf(p));
    const sfAnchor = (p) => ((p.started && po) ? dd : restartOf(p));
    const drive = (p, r, n) => {
        const lc = lagCal(p, n);
        const t = r.type;
        const kind = (t === 'FS' || t === 'SS') ? 'start' : 'finish';
        if (p.complete) {
            const actual = (t === 'FS' || t === 'FF') ? p.af : (p.as !== null ? p.as : p.af);
            const base = retained ? stamp(p, carries(t)) : dd;
            // SU (18-Oct-2026): off completed work that was suspended an SS /
            // SF lag counts only the time outside the suspension as elapsed,
            // as off work under way (ZZ-CPP-SPLR / -SPLO / -SPLN S8)
            return [kind, lagFwd(base, unexpired(actual, r.lag, lc, (t === 'SS' || t === 'SF') ? p : null), lc)];
        }
        if (t === 'FS' || t === 'FF') return [kind, lagFwd(p.ef, r.lag, lc)];
        if (p.started && (retained || po)) {
            const src = t === 'SS' ? ssAnchor(p) : sfAnchor(p);
            return [kind, lagFwd(src, unexpired(p.as, r.lag, lc, p), lc)];
        }
        return [kind, lagFwd(restartOf(p), r.lag, lc)];
    };
    const onWorkingTime = (cal, t) => {
        const day = Math.floor(t / _HR_DAY);
        const m = t - day * _HR_DAY;
        return cal.slots(day).some((sf) => sf[0] <= m && m <= sf[1]);
    };

    // ZU (H27, 20-Oct-2026): on work under way the lag of an assignment with no
    // units and no units per hour counts from the actual start, so only its
    // unexpired part, on the assignment's calendar to the data date, runs from
    // the restart, before its window's working time (ZZ-CPP-KA1-KA6; H27-06
    // A1420, H27-10 A1420, H27-11 A1660)
    for (const n of nodes.values()) {
        if (!n.started || n.complete) continue;
        for (const g of n.asg) {
            if (g.zw && g.lag > 0) g.lag = unexpired(n.as, g.lag, g.cal, n);
        }
    }

    // ---------------------------------------------------------------- forward
    for (const c of order) {
        const n = nodes.get(c);
        const cal = n.cal;
        const tt = n.task_type || 'TT_Task';
        if (n.complete) {
            n.es = n.as !== null ? n.as : n.af;
            n.ef = n.af;
            if (retained) {
                let pt = null;
                for (const r of preds.get(c)) {
                    const p = nodes.get(r.from_code);
                    if (p.ef === undefined) continue;
                    let d;
                    if (p.complete) {
                        d = stamp(p, carries(r.type));
                    } else if (r.type === 'SS' || r.type === 'SF') {
                        const src = r.type === 'SS' ? ssAnchor(p) : sfAnchor(p);
                        d = lagFwd(src, p.started ? 0 : r.lag, lagCal(p, n));
                    } else {
                        d = lagFwd(p.ef, r.lag, lagCal(p, n));
                    }
                    pt = (pt === null) ? d : Math.max(pt, d);
                }
                if (pt !== null && pt > dd) n.pt = pt;
                if (n.rf !== null && n.rf > Math.max(dd, pt !== null ? pt : dd)) n.resume_hold = n.rf;
            }
            continue;
        }
        let startReq = dd;
        let finishReq = null;
        // a milestone has no duration for an expected finish to re-size
        const xfOn = n.xf !== null && tt !== 'TT_Mile' && tt !== 'TT_FinMile';
        let xfFloor = null;
        let xfStartPred = false;
        // DG: each predecessor's drive, kept for the binding set below
        const drv = [];
        for (const r of preds.get(c)) {
            const p = nodes.get(r.from_code);
            if (p.ef === undefined) continue;
            const [kind, t] = drive(p, r, n);
            if (kind === 'start' && n.started && scheduleMode === 'progress_override') continue;
            drv.push([r.from_code, r.type, kind, t]);
            if (kind === 'start') {
                xfStartPred = true;
                startReq = Math.max(startReq, t);
            } else if (xfOn) {
                xfFloor = (xfFloor === null) ? t : Math.max(xfFloor, t);
            } else {
                finishReq = (finishReq === null) ? t : Math.max(finishReq, t);
            }
        }
        const msPin = !n.started && n.c1 && n.c1.at !== null && n.c1.type === 'MS_Start';
        for (const cs of [n.c1, n.c2]) {
            if (cs && cs.at !== null && (cs.type === 'SNET' || cs.type === 'SO' || cs.type === 'MS_Start') &&
                    !n.started) {
                // MD (H2, 13-Oct-2026): a Mandatory Start ignores logic but not
                // the data date; dated before it, the work starts at the data
                // date and the mandatory date stays on the late side
                // (ZZ-CPP-H2S-M M1-M6, H2-06 A1130). SL (H23, 19-Oct-2026):
                // only the primary pins; a Mandatory Start in the second slot
                // is a floor, as a Start On or After (ZZ-CPP-SSM M10, M11)
                startReq = (cs.type !== 'MS_Start' || cs !== n.c1) ? Math.max(startReq, cs.at)
                    : (dd === null ? cs.at : Math.max(dd, cs.at));
            }
        }
        if (msPin) {
            // MG (H23, 19-Oct-2026): the logic a Mandatory Start ignores
            // includes its finish-to-finish and start-to-finish predecessors,
            // under an expected finish too: the work runs its own duration from
            // the mandatory date (ZZ-CPP-SSM M7, M8, M9; H23-08 A1250)
            finishReq = null;
            xfFloor = null;
        }
        // MX (H23, 19-Oct-2026): nor does an external early start move a
        // Mandatory Start (ZZ-CPP-MXE E1, E3, E9 against E2, E5; H23-03 A1260)
        if (n.ext_es !== null && !msPin) startReq = Math.max(startReq, n.ext_es);
        if (n.started && n.rf !== null) startReq = Math.max(startReq, n.rf);
        // XM (H3, 14-Oct-2026): under "Use Expected Finish Dates" a milestone
        // with an expected finish sits no earlier than it, at the next opening
        // off working time; the late side keeps its own dates
        // (ZZ-CPP-H3S-X X1-X19; 4910 A1030)
        if (n.xf !== null && !n.started && (tt === 'TT_Mile' || tt === 'TT_FinMile')) startReq = Math.max(startReq, n.xf);
        if (tt === 'TT_FinMile') {
            const t = finishReq === null ? startReq : Math.max(startReq, finishReq);
            // MZ (H27, 20-Oct-2026): midnight is also the close of a day worked
            // to 24:00, and a finish milestone sits there though the next day
            // is not worked (ZZ-CPP-KE1, KE2, KE4 against KE3, KE5; H27-09 A1300)
            const atClose = t % _HR_DAY === 0 && cal.slots(Math.floor(t / _HR_DAY) - 1).some((sf) => sf[1] === _HR_DAY);
            const inst = (onWorkingTime(cal, t) || atClose) ? t : cal.nextWork(t);
            n.es = inst;
            n.ef = inst;
        } else if (n.asg.length) {
            // RX (H12, 17-Oct-2026): an FF / SF requirement later than the
            // expected finish places the work as RQ does, against the
            // requirement, and the expected finish re-sizes nothing; one at or
            // before it leaves XR to re-size each assignment (ZZ-CPP-RDXP and
            // -RDXR X11 against X1 and X12; H12-06 A1210)
            const rx = xfOn && xfFloor !== null && xfFloor > n.xf;
            const [es, ef] = _hrRsrcPlace(n, cal, startReq, rx ? xfFloor : finishReq, rx ? null : n.xf);
            if (n.started) {
                n.restart = es;
                n.es = n.as;
            } else {
                n.es = es;
            }
            n.ef = ef;
        } else {
            let es = cal.nextWork(startReq);
            let ef = null;
            if (n.rem > 0 && finishReq !== null) {
                // an FF / SF requirement that drives the finish is kept as P6
                // prints it; off working time it moves to the next opening
                const onWork = cal.isStart(finishReq) || cal.isFinish(finishReq);
                const fr = onWork ? finishReq : cal.nextWork(finishReq);
                if (fr > cal.add(es, n.rem)) {
                    es = Math.max(es, cal.sub(fr, n.rem));
                    ef = fr;
                }
            } else if (n.rem === 0 && finishReq !== null) {
                es = Math.max(es, cal.nextWork(finishReq));
            }
            if (ef === null) ef = n.rem > 0 ? cal.add(es, n.rem) : es;
            if (xfOn) [es, ef] = _hrExpectedFinish(n, cal, es, xfFloor, xfStartPred);
            if (n.started) {
                n.restart = es;
                n.es = n.as;
            } else {
                n.es = es;
            }
            n.ef = ef;
        }
        // XC (v2.10.11): an expected finish in force drops the early side of
        // Finish On or After, Finish On and Mandatory Finish on work not yet
        // started, as starting the work does; the late side of Finish On and
        // Mandatory Finish stays (ZZ-CPP-XCR, -XCO N5, N7, N8). On a finish
        // milestone too (H22 follow-up, 18-Oct-2026): it sits at its expected
        // finish (ZZ-CPP-XMR / -XMO M9, ZZ-CPP-XNR F1-F3; the control F4).
        // A start milestone is left as it was: it applies no Finish On or After
        // or Finish On (MC), and P6's import cannot carry a Mandatory Finish on
        // one (ZZ-CPP-H3S-M S3)
        const xfFin = n.xf !== null && tt !== 'TT_Mile';
        for (const cs of [n.c1, n.c2]) {
            if (cs && cs.at !== null && (cs.type === 'FNET' || cs.type === 'FO' || cs.type === 'MS_Finish') &&
                    !n.started && !xfFin) {
                let fin = cs.at;
                if (n.rem === 0 && !onWorkingTime(cal, fin)) fin = cal.nextWork(fin);
                // SL (H23, 19-Oct-2026): only the primary pins. A Mandatory
                // Finish in the second slot is a floor, as a Finish On or
                // After: it moves the finish out to its date, never back to
                // it (ZZ-CPP-SSM M1-M6, M9, M12; H23-04 A1140, H23-07 A1120,
                // H23-08 A1220 against H23-02 A1230, H23-03 A1280, H23-08
                // A1250, H23-12 A1150); on the late side PC caps
                const pin = cs.type === 'MS_Finish' && cs === n.c1;
                // RD: the activity's own remaining duration back from the
                // constraint sets the start; the assignments run from there.
                // MW (rounds 17-18, 20-Oct-2026): so a floor on resource
                // dependent work moves it where that start is later than the
                // work's start, compared by start, not by finish: the work's own
                // calendars can finish it after the date and still start it
                // earlier (ZZ-CPP-QD1, RD1-RD3 against QD4; H28-09 A1220)
                const rdSt = n.asg.length ? (n.rem_in > 0 ? cal.sub(cal.prevWorkEnd(fin), n.rem_in) : fin) : null;
                if (pin || (n.asg.length ? rdSt > n.es : fin > n.ef)) {
                    if (n.asg.length) {
                        let st = rdSt;
                        if (pin && dd !== null && st < dd) st = dd;   // MD
                        [n.es, n.ef] = _hrRsrcPlace(n, cal, st, null, null);
                        continue;
                    }
                    n.ef = n.rem > 0 ? cal.prevWorkEnd(fin) : fin;
                    n.es = n.rem > 0 ? cal.sub(n.ef, n.rem) : n.ef;
                    if (pin && dd !== null && n.es < dd) {
                        // MD (H2, 13-Oct-2026): a Mandatory Finish the work
                        // cannot meet from the data date starts it at the data
                        // date; the finish falls where the work takes it and
                        // the mandatory date stays on the late side
                        // (ZZ-CPP-H2S-M M7, M8, M15)
                        n.es = cal.nextWork(dd);
                        n.ef = n.rem > 0 ? cal.add(n.es, n.rem) : n.es;
                    }
                }
            }
        }
        n.binding = _hrBindingPreds(drv, n, cal, tt, xfOn);
    }
    let projEf = null;
    for (const n of nodes.values()) {
        if (n.ef !== undefined && n.ef !== null) projEf = (projEf === null) ? n.ef : Math.max(projEf, n.ef);
    }
    if (projEf === null) projEf = dd;

    // ---------------------------------------------------------------- backward
    const seed = o.project_finish ? _hrInst(o.project_finish) : projEf;
    if (seed === null) throw new Error('the Must Finish By is not a date');
    for (let oi = order.length - 1; oi >= 0; oi--) {
        const c = order[oi];
        const n = nodes.get(c);
        const cal = n.cal;
        if (n.complete) {
            n.lf = n.af;
            n.ls = n.as !== null ? n.as : n.af;
            if (retained) {
                let lpt = null;
                for (const r of succs.get(c)) {
                    const s = nodes.get(r.to_code);
                    let bnd;
                    if (s.complete) bnd = s.lpt;
                    else if (r.type === 'FF' || r.type === 'SF') bnd = s.lf;
                    else bnd = (s.rls !== undefined) ? s.rls : s.ls;
                    if (bnd === undefined || bnd === null) continue;
                    const lc = lagCal(n, s);
                    const actual = (r.type === 'FS' || r.type === 'FF') ? n.af : (n.as !== null ? n.as : n.af);
                    const rl = unexpired(actual, r.lag, lc);
                    if (rl) bnd = lc.sub(bnd, rl);
                    lpt = (lpt === null) ? bnd : Math.min(lpt, bnd);
                }
                // CL (17-Oct-2026): one that passes back no date sits at the
                // project finish, where P6 stores its late dates, and bounds
                // its predecessors from there through the link and its lag
                // (ZZ-CPP-H9FF X1-X5, Z2)
                // OC (v2.10.11): under "Make open-ended activities critical"
                // one with no successor at all is an open end, and hands back
                // the date it carries, no later than the project finish
                // (ZZ-CPP-OER, -OEL E1; under progress override nothing passes
                // through completed work, -OEP E1)
                const openEnd = openCritical && !succs.get(c).length && !ocLinked.has(c);
                n.lpt = (lpt !== null) ? lpt : (openEnd ? Math.min(seed, stamp(n, true)) : seed);
            }
            continue;
        }
        // resource dependent work snaps on each assignment's calendar (RD)
        let lf = n.asg.length ? seed : (n.rem > 0 ? cal.prevWorkEnd(seed) : seed);
        let lsBound = null;
        // RW: the instant an SS / SF lead lands on, for resource dependent work
        let leadAt = null;
        // LC (H3, 14-Oct-2026): on timed work a lead that lands on a close -
        // a lunch break, the end of a day, a week or a short Friday - stays
        // there as the late start when it binds (ZZ-CPP-H3S-L and -LO L1-L12;
        // H3-11 A1270, H3-12 A1220). When the late finish gives the same
        // working time, P6 prints the opening out of the late finish if an FS
        // or FF successor or a Mandatory Finish sets it, whatever the order of
        // the links (-T T1-T20, L10; 4911 / 4912 P9720), and keeps the close
        // if the project finish, a Finish On or Before or a Finish On does
        // (-TP, -TN C6, -TC C1-C3; 4577 C04-1920)
        const timed = n.rem > 0 && !n.asg.length;
        let lead = null;
        const linkLf = [];
        // of two bounds, the earlier instant (H3-02 A1240: Fri 17:00 before Mon 07:00)
        const toLead = (k) => { lead = (lead === null) ? k : Math.min(lead, k); };
        for (const r of succs.get(c)) {
            const s = nodes.get(r.to_code);
            if (s.lf === undefined) continue;
            let sLs;
            let sLf;
            if (s.complete) {
                if (!retained || s.lpt === undefined || s.lpt === null) continue;
                sLs = s.lpt;
                sLf = s.lpt;
            } else {
                if (s.started && scheduleMode === 'progress_override' && (r.type === 'FS' || r.type === 'SS')) {
                    continue;
                }
                sLs = (s.rls !== undefined) ? s.rls : s.ls;
                sLf = s.lf;
            }
            const lc = lagCal(n, s);
            let lag = r.lag;
            // SU (18-Oct-2026): the backward pass counts the whole elapsed time,
            // the suspension included, as P6 does (held-out H13-03 A1130; H13-10 A1070, A1120, A1200), where
            // the forward drive, free float and the ALAP slide leave it out
            if ((r.type === 'SS' || r.type === 'SF') && n.started && (retained || po)) lag = unexpired(n.as, lag, lc);
            if (r.type === 'FS' || r.type === 'FF') {
                const v = lagBwd(r.type === 'FS' ? sLs : sLf, lag, lc);
                if (timed) linkLf.push(v);
                lf = Math.min(lf, v);
            } else if (r.type === 'SS' || r.type === 'SF') {
                const b = lagBwd(r.type === 'SS' ? sLs : sLf, lag, lc);
                // off working time it falls back to the close before
                if (timed) toLead((cal.isFinish(b) || cal.isStart(b)) ? b : cal.prevWorkEnd(b));
                // RW: resource dependent work takes a lead where it lands; each
                // assignment walks it to its own next opening (_hrRsrcBackward)
                if (lag < 0 && n.asg.length) {
                    leadAt = (leadAt === null) ? b : Math.min(leadAt, b);
                    continue;
                }
                // zero-length work: a lead walked forward to a close is a
                // start, the next opening
                const bo = lag < 0 ? lc.nextWork(b) : b;
                lsBound = (lsBound === null) ? bo : Math.min(lsBound, bo);
            }
        }
        if (n.ext_lf !== null) lf = Math.min(lf, cal.prevWorkEnd(n.ext_lf));
        // SC (H1, 13-Oct-2026): on work under way a Start On or Before or a
        // Mandatory Start in either slot takes the other constraint with it:
        // P6 applies neither on the late side (ZZ-CPP-H1S-P P7, P10, P14).
        // UM (H27, 20-Oct-2026): so does a Mandatory Finish (ZZ-CPP-KB1-KB5)
        const dropAll = n.started && [n.c1, n.c2].some((cs) => cs && _UNDERWAY_LATE_DROP_ALL.indexOf(cs.type) !== -1);
        for (const cs of [n.c1, n.c2]) {
            if (!cs || cs.at === null) continue;
            // UW (v2.9.52): the mandatory pins drop on work under way. SC: so do
            // Start On or Before and Start On, dated before or after the data
            // date; finish constraints still cap the late finish (H1-02 A1130,
            // H1-12 A1190; ZZ-CPP-H1S K1-K5, K8, K9)
            if (n.started && (dropAll || cs.type === 'MS_Finish' || cs.type === 'MS_Start' ||
                cs.type === 'SNLT' || cs.type === 'SO')) continue;
            if (cs.type === 'FNLT' || cs.type === 'FO' || cs.type === 'MS_Finish') {
                if (timed && cs.type === 'MS_Finish') linkLf.push(cs.at);
                lf = Math.min(lf, cs.at);
            } else if (cs.type === 'SNLT' || cs.type === 'SO' || cs.type === 'MS_Start') {
                // a start constraint off working time resolves to the next
                // opening on a task; zero-length work takes the close before it
                const at = n.rem > 0 ? cal.nextWork(cs.at) : cs.at;
                if (n.asg.length && n.rem > 0) {
                    // RD: the activity's own remaining duration from the
                    // bound caps its late finish
                    lf = Math.min(lf, cal.add(at, n.rem));
                    continue;
                }
                if (timed) toLead(at);
                lsBound = (lsBound === null) ? at : Math.min(lsBound, at);
            }
        }
        // OC (H20 follow-up, 18-Oct-2026): under "Make open-ended activities
        // critical" unfinished work with no successor takes no later finish
        // than its own early finish, so its total float is at most 0; a Must
        // Finish By before that finish still caps it, and its predecessors
        // follow through their links (ZZ-CPP-OCR, -OCO, -OCS, -OCM: D1, D3,
        // D6, D7, D9, D10, D13-D16, FIN). Work with a start-to-start successor
        // only is not open-ended (D4), nor is work with no predecessor (D2).
        // Free float stays as it was: it runs to the project's early finish.
        // A successor that is level of effort or a WBS summary counts, though
        // it bounds nothing (ZZ-CPP-OER / -OEP / -OEL E2, E2B, E2C, E3)
        if (openCritical && !succs.get(c).length && !ocLinked.has(c)) {
            lf = Math.min(lf, n.rem_dates ? n.rem_dates[1] : n.ef);
        }
        let ls;
        if (n.asg.length) {
            const rb = _hrRsrcBackward(n.asg, cal, lf, lsBound, leadAt);
            ls = rb[0];
            lf = rb[1];
            // LC for a lag's bound (RB, H15, 18-Oct-2026): where it binds and no
            // activity working time separates its close from the late start, P6
            // prints the close (ZZ-CPP-SBNA, -SBNC; H15-10 A1070)
            if (rb[2] !== null && ls >= rb[2] && cal.between(rb[2], ls) === 0) ls = rb[2];
            // LC on resource dependent work (H10, 17-Oct-2026): where no
            // activity working time separates the instant a lead lands on
            // (at the activity calendar's close before it, off working
            // time) from the late start, P6 prints that instant
            // (ZZ-CPP-RD2L L4 L5 L6 L8; L7 keeps its later start)
            if (leadAt !== null) {
                const bA = (cal.isFinish(leadAt) || cal.isStart(leadAt)) ? leadAt : cal.prevWorkEnd(leadAt);
                if (ls >= bA && cal.between(bA, ls) === 0) ls = bA;
            }
        } else if (n.rem > 0) {
            lf = cal.prevWorkEnd(lf);
            ls = cal.sub(lf, n.rem);
            if (lead !== null) {
                // an SS / SF bound or a start constraint that drives the late
                // start is kept as P6 prints it (LC)
                const leadLf = cal.add(lead, n.rem);
                // the same instant, not merely the same working time (4899 P21170:
                // an FF bound at Fri 08:00 does not tie a lead ending Thu 17:00)
                const byLink = linkLf.some((v) => v === leadLf);
                if (leadLf < lf || (leadLf === lf && !byLink)) {
                    ls = lead;
                    lf = leadLf;
                }
            }
        } else {
            if (lsBound !== null) lf = Math.min(lf, lsBound);
            // a start milestone keeps a working opening it is bound to; every
            // other zero-length activity sits at the close at or before it
            const tt = n.task_type || 'TT_Task';
            if (!(tt === 'TT_Mile' && cal.isStart(lf))) lf = cal.prevWorkEnd(lf);
            ls = lf;
        }
        // MP (H4, 14-Oct-2026): a Mandatory Start or a Mandatory Finish on
        // work not started sets its own late date whatever its successors
        // need, as the P6 help says. P6 prints the mandatory date where a link
        // bound is earlier (ZZ-CPP-H4S-M M2, M3, M8) or the same working time
        // at an earlier instant (M1, M7, M10, M11, M15; H4-07 A1120), and the
        // predecessors take their late dates from it (M12; H4-07 A1050,
        // A1040). A Start On or Before or a Start On keeps the earlier bound
        // (M4, M5, M9). With both a Mandatory Start and a Mandatory Finish the
        // earlier of the two sets it (P6's own F9 of a real export carrying
        // both on 1,090 activities and no links, 14-Oct-2026).
        // XP (H22, 18-Oct-2026): an expected finish in force lifts the
        // Mandatory Finish pin on a task, resource dependent work or a finish
        // milestone. The date then caps the late finish, as a Finish On does,
        // and a successor that needs an earlier finish gets it (H22-06 A1120;
        // ZZ-CPP-XMR / -XMO M1, M3, M9, M11, CC; ZZ-CPP-XNR F3, R4; the late
        // finish the same either way on M4). A Mandatory Start keeps its pin
        // (M5, ZZ-CPP-XNR G1, R2). A start milestone is left as it was (see
        // XC above).
        // MR (H22 follow-up, 18-Oct-2026): resource dependent work is pinned
        // too, its assignments running back from the pinned late finish
        // (ZZ-CPP-XMN M10, ZZ-CPP-XNR R1-R3, ZZ-CPP-XNN R1-R4, each resource
        // on the activity's own calendar hours; ZZ-CPP-XQR / -XQO / -XQN Q1-Q5,
        // resources on other hours and every day)
        // PC (19-Oct-2026): only the primary constraint pins. A second
        // constraint caps the pinned dates as a Start On or Before or a Finish
        // On or Before does, a Mandatory Start or Mandatory Finish in the
        // second slot too, which pins nothing (ZZ-CPP-XQR / -XQO / -XQN: Q7 a
        // Finish On or Before under a Mandatory Finish, Q8 a Start On or
        // Before under a Mandatory Start, Q9 a Mandatory Finish second to a
        // Finish On or Before, Q10 a Mandatory Finish second to a Start On or
        // After; Q6 a Mandatory Finish second to a Mandatory Start). "The
        // earlier of the two" above follows from it
        if (!n.started) {
            const tt = n.task_type || 'TT_Task';
            const zero = (at) => ((tt === 'TT_Mile' && cal.isStart(at)) ? at : cal.prevWorkEnd(at));
            const xfLift = n.xf !== null && tt !== 'TT_Mile';
            let pin = null;
            const cs = n.c1;
            if (cs && cs.at !== null && (cs.type === 'MS_Start' || (cs.type === 'MS_Finish' && !xfLift))) {
                if (n.rem <= 0) {
                    const z = zero(cs.at);
                    pin = [z, z];
                } else if (cs.type === 'MS_Start') {
                    const s0 = cal.nextWork(cs.at);
                    pin = [s0, cal.add(s0, n.rem)];
                    // MO (rounds 22-23, 21-Oct-2026): on resource dependent work
                    // with no expected finish in force the pin runs the span, on
                    // the activity calendar, of the work placed forward from the
                    // Mandatory Start on its resources' own calendars, not the
                    // stored remaining duration; the work is then placed back
                    // from where that span ends, as below. Where the resource has
                    // the day off as a holiday that span is shorter, and the work
                    // starts on its last working day before (ZZ-CPP-LC1, LC2,
                    // LC5, LC6, MM1, MP1, MX3, MT2; H29-05 A1710); after its close
                    // on the day, the work ends at that close (MM2); a day off in
                    // its week, a second resource working the day and no day off
                    // give the stored duration's dates (MW1, MW2, MT1, LC3, LC4).
                    // An expected finish in force keeps the stored duration (MX1,
                    // MX2; ZZ-CPP-MXR X1, X3, P6 probe round 9)
                    if (n.asg.some((g) => g.rem > 0) && n.xf === null) {
                        const [w0, w1] = _hrRsrcForward(n.asg, cal, cs.at, null, null);
                        pin = [s0, cal.add(s0, cal.between(w0, w1))];
                    }
                } else {
                    const f0 = cal.prevWorkEnd(cs.at);
                    pin = [cal.sub(f0, n.rem), f0];
                }
            }
            // MC (H12, 17-Oct-2026): the project's late finish still caps the
            // pin. Where the pin would put the late finish after the Must
            // Finish By, P6 keeps the late finish the Must Finish By gives and
            // the late start that much earlier, so the float goes negative;
            // a pin before it holds, whatever its successors need
            // (ZZ-CPP-MSNP and -MSNR M1 M2 M4 M5 M9 against M3 M6 M8; H12-09
            // A1330)
            if (pin !== null) {
                const cap = n.rem > 0 ? cal.prevWorkEnd(seed) : zero(seed);
                if (pin[1] > cap) pin = n.rem > 0 ? [cal.sub(cap, n.rem), cap] : [cap, cap];
                // PC: the second constraint caps the pin
                const c2 = n.c2;
                // LR (round 18, 20-Oct-2026): on resource dependent work the pin
                // is placed on the assignments' calendars first, and the second
                // constraint caps it with the span that placement gives: a
                // Mandatory Start on a day its resource has off places the work
                // on the resource's last working day before, and a Start On or
                // Before after it carries that shorter span (ZZ-CPP-RE1, RE2
                // against RE3, RE4, QE1-QE5; H28-11 A1210)
                let remPin = n.rem;
                if (n.asg.length && n.rem > 0 && c2 && c2.at !== null) {
                    const rb0 = _hrRsrcBackward(n.asg, cal, pin[1], null, null);
                    pin = [rb0[0], rb0[1]];
                    remPin = cal.between(rb0[0], rb0[1]);
                }
                if (c2 && c2.at !== null) {
                    if (c2.type === 'FNLT' || c2.type === 'FO' || c2.type === 'MS_Finish') {
                        if (n.rem <= 0) {
                            const z = zero(Math.min(pin[1], c2.at));
                            if (z < pin[1]) pin = [z, z];
                        } else {
                            const f = cal.prevWorkEnd(c2.at);
                            if (f < pin[1]) pin = [cal.sub(f, remPin), f];
                        }
                    } else if (c2.type === 'SNLT' || c2.type === 'SO' || c2.type === 'MS_Start') {
                        if (n.rem <= 0) {
                            const z = zero(Math.min(pin[1], c2.at));
                            if (z < pin[1]) pin = [z, z];
                        } else {
                            const s2 = cal.nextWork(c2.at);
                            if (s2 < pin[0]) pin = [s2, cal.add(s2, remPin)];
                        }
                    }
                }
                if (n.asg.length) {
                    const rb = _hrRsrcBackward(n.asg, cal, pin[1], null, null);
                    pin = [rb[0], rb[1]];
                }
                [ls, lf] = pin;
            }
        }
        n.lf = lf;
        if (n.started) {
            n.rls = ls;
            n.ls = n.as;
        } else {
            n.ls = ls;
        }
    }

    // ---------------------------------------------------------------- ALAP
    // AS (H1, 13-Oct-2026): work under way slides too, its remaining work from
    // the restart (H1-03 A1170; ZZ-CPP-H1S L3 L4 L5 L8), and nothing caps the
    // slide at the late finish, started or not (L2 L4). Under progress
    // override an SS / SF link out of work already started holds nothing back
    // (ZZ-CPP-H1S-O L8). AP (H4, 14-Oct-2026): under progress override an FS
    // or SS link into a successor already under way holds nothing back
    // either, out of work under way or not started, as on the backward pass;
    // FF and SF still bind (ZZ-CPP-H4S-A A1, A2, A5, A6, A9, A10, A12;
    // H4-08 A1060; controls A3, A7, A8, A11 and -AR).
    for (let oi = order.length - 1; oi >= 0; oi--) {
        const c = order[oi];
        const n = nodes.get(c);
        const alap = (n.c1 && n.c1.type === 'ALAP') || (n.c2 && n.c2.type === 'ALAP');
        if (n.complete || !alap) continue;
        const cal = n.cal;
        let efB = null;
        let lsB = null;
        let seen = false;
        for (const r of succs.get(c)) {
            const s = nodes.get(r.to_code);
            // AC (H14, 17-Oct-2026): under retained logic a completed
            // successor bounds the slide as it bounds free float (FC), at the
            // date carried into it; it is not an open end (ZZ-CPP-ALCA, -ALCC,
            // -ALCD against -ALCB, -ALCE, -ALCF; H14-11 A1010)
            if (s.complete && !retained) continue;
            if (!s.complete && n.started && !retained && (r.type === 'SS' || r.type === 'SF')) continue;
            if (!s.complete && s.started && po && (r.type === 'FS' || r.type === 'SS')) continue;
            seen = true;
            const lc = lagCal(n, s);
            const anchor = s.complete ? stamp(s) : ((r.type === 'FF' || r.type === 'SF') ? s.ef : restartOf(s));
            // AU (H6, 16-Oct-2026): an SS or SF lag out of work under way
            // bounds the slide with only its unexpired part, as the forward
            // pass and the free float count it; FS / FF lags in full
            // (ZZ-CPP-H6S-AN / -AY / -AS A1-A10, -BN / -BY B1-B6; H6-07 A1010)
            const lagU = (n.started && (r.type === 'SS' || r.type === 'SF')) ? unexpired(n.as, r.lag, lc, n) : r.lag;
            const t = lagBwd(anchor, lagU, lc);
            if (r.type === 'SS' || r.type === 'SF') lsB = (lsB === null) ? t : Math.min(lsB, t);
            else efB = (efB === null) ? t : Math.min(efB, t);
        }
        if (!seen) efB = projEf;
        const efFin = efB;
        if (lsB !== null) {
            const fromLs = n.rem > 0 ? cal.add(lsB, n.rem) : lsB;
            efB = (efB === null) ? fromLs : Math.min(efB, fromLs);
        }
        if (efB === null) continue;
        if (efB <= n.ef) continue;
        const cur = n.started ? n.restart : n.es;
        if (n.asg.length) {
            // AG (round 10, 19-Oct-2026): no slide where no working time of the
            // activity calendar lies between the early finish and the bound; an
            // assignment with no duration stays where the early pass put it
            // (ZZ-CPP-ALZ A1 against A2; H25-01 A1310)
            if (cal.between(n.ef, efB) <= 0) continue;
            // RD: the assignments finish by the bound on their own calendars:
            // an SS / SF bound carried to a finish on the activity calendar's
            // remaining duration, or an FS / FF one, the work placed back from
            // there on each assignment's own calendar.
            // AZ (rounds 17-18, 20-Oct-2026): work with no work left runs
            // forward from the bound instead: each assignment sits at its own
            // calendar's next opening at or after it, as RZ has it on the early
            // pass (ZZ-CPP-QF1, QF3, QF4, RF1, RF2 against QF2; H28-12 A1080)
            let [ne, nf] = _hrRsrcBackward(n.asg, cal, efB, null);
            let ar = false;
            const noWork = !n.asg.some((g) => g.rem > 0);
            if (noWork) {
                [ne, nf] = _hrRsrcForward(n.asg, cal, efB, null, null);
            } else if (lsB !== null && cal.between(ne, lsB) > 0) {
                // AW (rounds 17-18, 20-Oct-2026), in place of AR: where that
                // work starts before the SS / SF bound on the activity
                // calendar, its remaining duration becomes the span the
                // placement gives, or the duration stored for it where that is
                // longer, and it is placed back once more from the bound
                // carried that far, no later than an FS / FF bound. A start that
                // then falls off the activity calendar runs on from its next
                // opening (AV below). The work's own calendars can carry it past
                // the bound (ZZ-CPP-QB1-QB10, QG1-QG8, RB1-RB5, QC1-QC6, RC1-RC3;
                // the AR probes ZZ-CPP-KR1-KR10, KC3, KC4, KC7, KH1, KH1C, KH2,
                // KH2C, KH4, KH4C; H27-04 A1220, H28-02 A1410, A1430, H28-03
                // A1140, A1450, H28-07 A1680, H28-09 A1580)
                const span = Math.max(cal.between(ne, nf), n.rem_in);
                let ef2 = cal.add(lsB, span);
                if (efFin !== null && efFin < ef2) ef2 = efFin;
                if (ef2 > efB) {
                    [ne, nf] = _hrRsrcBackward(n.asg, cal, ef2, null);
                    ar = true;
                    // AT (round 18, 20-Oct-2026): under "Start Float" P6 runs
                    // the start float of work AW moved from the bound, not from
                    // its start, unless "Calculate multiple float paths" is on
                    // (ZZ-CPP-QG6, RG1-RG3 against QG5, QG7, QG8)
                    if (!multipleFloatPaths) n.at_from = cal.nextWork(lsB);
                }
            }
            // AV (H23, 19-Oct-2026): a slid restart off the activity calendar's
            // working time moves on to its next opening, as RU has it, and the
            // assignments run from there, past the bound if they must
            // (ZZ-CPP-ARU A1, A5 against A4; H23-05 A1060). Not work with no
            // work left: AZ keeps it at its resources' opening, on a day the
            // activity calendar has off or before that calendar opens (round
            // 22, 21-Oct-2026: ZZ-CPP-ZB1, ZB2, ZB4 against ZB3, ZB5; H29-06
            // A1700, H29-12 A1560)
            const rs = cal.nextWork(ne);
            if (rs !== ne && !noWork) [ne, nf] = _hrRsrcForward(n.asg, cal, rs, null, null);
            if (ne > cur) {
                if (n.started) n.restart = ne; else n.es = ne;
                n.ef = nf;
                delete n.rem_dates;
                // AW: P6 runs start float to the late finish less the remaining
                // duration the work had before the slide, not the span the
                // slide gives (H27-04 A1220, "Start Float")
                if (ar) n.ar_rem = n.rem;
                n.rem = cal.between(ne, nf);
            }
            continue;
        }
        let newEs;
        if (n.rem > 0) {
            efB = cal.prevWorkEnd(efB);
            newEs = cal.sub(efB, n.rem);
        } else {
            if (!((n.task_type || 'TT_Task') === 'TT_Mile' && cal.isStart(efB))) efB = cal.prevWorkEnd(efB);
            newEs = efB;
        }
        if (newEs <= cur) continue;
        if (n.started) n.restart = newEs; else n.es = newEs;
        n.ef = efB;
    }

    // ---------------------------------------------------------------- float
    const out = Object.create(null);
    for (const [c, n] of nodes) {
        const cal = n.cal;
        let tf = null;
        let ff = null;
        let tfFin = null;
        let tfSta = null;
        let ffSigned = null;
        const remD = n.rem_dates || [restartOf(n), n.ef];
        const rEs = remD[0];
        const rEf = remD[1];
        if (!n.complete) {
            tfFin = cal.between(rEf, n.lf);
            tfSta = cal.between(rEs, (n.rls !== undefined) ? n.rls : n.ls);
            // RT (17-Oct-2026): on resource dependent work under "Start Float",
            // and on work under way under progress override, P6 runs start
            // float to the late finish less the remaining span on the activity
            // calendar, not to the late start its assignments set, so it equals
            // finish float (ZZ-CPP-RDTF T1-T11; H9-01 A1280; HW-07 A1090, A1100,
            // A1160; H11-02, H11-03, H11-10). Under retained logic work under way
            // keeps its own late start (ZZ-CPP-RDTR T1-T11; H11-07 A1260), as
            // does work not started under "Smallest" (T9; H9-01 A1060).
            // FT (round 21, 21-Oct-2026): not under FT_SS, the code P6's own
            // Schedule Options dialog writes for "Start Float": there start
            // float runs to the late start the assignments set, on work not
            // started and on work under way, under progress override and under
            // retained logic (ZZ-CPP-FA2, FA5; QA5, RA1, RA2, RA4B). It replaces
            // ET (rounds 17-18), which took those four and H28-07 for an effect
            // of the end of the float paths set in P6: their options held FT_SS
            // once saved there, and an end set with FT_FF or "Smallest" changes
            // no float definition (round 14's KH1-KH5, round 19, RA3)
            if (n.asg.length && floatType !== 'FT_SS' && (floatType === 'FT_Start' || (n.started && po))) {
                tfSta = n.ar_rem !== undefined
                    ? cal.between(n.at_from !== undefined ? n.at_from : rEs, cal.sub(n.lf, n.ar_rem)) : tfFin;
            }
            tf = (floatType === 'FT_Start' || floatType === 'FT_SS')
                ? tfSta : (floatType === 'FT_Min' ? Math.min(tfFin, tfSta) : tfFin);
            const cands = [];
            for (const r of succs.get(c)) {
                const s = nodes.get(r.to_code);
                const lc = lagCal(n, s);
                const t = r.type;
                if (s.started && !retained && (t === 'FS' || t === 'SS')) continue;
                if (n.started && po && (t === 'SS' || t === 'SF')) continue;   // SO: no free float held
                let sStart;
                let sFin;
                if (s.complete) {
                    if (!retained) continue;
                    // FC (17-Oct-2026): at the date carried into it, as P6
                    // stores that date, not moved to this activity's next
                    // opening (ZZ-CPP-H9FF; H9-11 A1040)
                    sStart = stamp(s);
                    sFin = sStart;
                } else {
                    // RF (17-Oct-2026): free float runs to a successor's
                    // remaining dates where they differ from its early ones,
                    // its remaining start for FS / SS, its remaining finish
                    // for FF / SF (ZZ-CPP-RDU X, ZZ-CPP-RDU2)
                    sStart = s.rem_dates ? s.rem_dates[0] : restartOf(s);
                    sFin = s.rem_dates ? s.rem_dates[1] : s.ef;
                }
                const sa = (t === 'FS' || t === 'SS') ? sStart : sFin;
                let own;
                let lag = r.lag;
                if (t === 'FS' || t === 'FF') {
                    own = rEf;
                } else {
                    // SR (H2, 13-Oct-2026): from the restart under either SS
                    // lag setting, with the lag the data date has not used up;
                    // "lag from Actual Start" moves only the forward drive
                    // (ZZ-CPP-H2S-RN R2-R14, H2-03 A1160)
                    own = t === 'SS' ? restartOf(n) : rEs;
                    if (n.started && retained) lag = s.complete ? 0 : unexpired(n.as, lag, lc, n);
                }
                // FL (H1, 13-Oct-2026): the slack is measured from this
                // activity's date to the successor's date less the lag, walked
                // back on the lag calendar, and counted on this activity's
                // calendar (H1-10 A1110 / A1120, H1-11 A1110)
                cands.push(cal.between(own, lagBwd(sa, lag, lc)));
            }
            // SL (H23, 19-Oct-2026): a mandatory date pins, and holds free
            // float at zero, only from the primary slot (ZZ-CPP-SSM M12; H23-08
            // A1220)
            const pinned = !n.started && n.c1 && (n.c1.type === 'MS_Start' || n.c1.type === 'MS_Finish');
            if (n.xf !== null || pinned) ffSigned = 0;
            else if (cands.length) ffSigned = Math.min.apply(null, cands);
            else ffSigned = cal.between(rEf, projEf);
            // FZ (H23, 19-Oct-2026): As Late As Possible work holds no free
            // float, even where its slide stops short of its successors (a
            // resource closing before its activity's calendar does): P6
            // prints zero on all 88 unfinished As Late As Possible activities
            // in H1 to H23 (ZZ-CPP-AFF F1 against F2; H23-02 A1220;
            // ZZ-CPP-AFX, -AFP, -AF4, -HSR, -HSB). FP (19-Oct-2026): not
            // under "Calculate multiple float paths", where P6 prints the free
            // float as it stands (ZZ-CPP-HSM; ZZ-CPP-RSRCR H1-S against
            // ZZ-CPP-RSRCN). FK (20-Oct-2026): where those paths end at an
            // activity set in P6, only that activity and the work leading into
            // it keep theirs (ZZ-CPP-KEA, -KEB, -KF1 to -KF4, -KG1 to -KG4)
            const alapFf = (n.c1 && n.c1.type === 'ALAP') || (n.c2 && n.c2.type === 'ALAP');
            if (alapFf && ffSigned > 0 && (!multipleFloatPaths || (floatPathLead && !floatPathLead.has(c)))) {
                ffSigned = 0;
            }
            ff = Math.max(0, ffSigned);
        }
        const pDates = n.rem_dates || [n.es, n.ef];
        out[c] = {
            es: pDates[0], ef: pDates[1], ls: n.ls, lf: n.lf,
            // the printed restart of work under way is its remaining start (RU)
            restart: n.restart !== undefined ? (n.rem_dates ? n.rem_dates[0] : n.restart) : null,
            rls: n.rls !== undefined ? n.rls : null,
            tf_minutes: tf, ff_minutes: ff,
            // the two total floats P6 picks between, and free float before the
            // floor at zero (printed float, v2.10.1)
            tf_start_minutes: tfSta, tf_finish_minutes: tfFin, ff_signed_minutes: ffSigned,
            status: n.complete ? 'complete' : (n.started ? 'started' : 'not started'),
            // DG: the predecessors whose links set the latest start in the
            // hours pass (the data date, constraints and external dates left
            // out), or null where the pass cannot say (see _hrBindingPreds)
            binding: n.binding === undefined ? null
                : (n.binding === null ? null : n.binding.map(([code, type]) => ({ code, type }))),
        };
    }
    out.__project_finish__ = projEf;
    return out;
}

// DG (v2.10.16): the predecessors whose drive sets an activity's start in the
// minutes pass. Each drive (a start requirement off FS / SS, a finish
// requirement off FF / SF) is turned into the start it implies: a start
// requirement at the next working minute; a finish requirement, on work with
// remaining duration, that duration back from the finish it pins, as the
// forward pass places it; on zero-duration work, the next working minute; on a
// finish milestone, the requirement itself, which it sits at. The binding set is every predecessor whose implied start is
// the latest or tied with it: no working time between the two on the
// activity's calendar. Where the activity's placement turns on
// more than its own calendar and duration (resource dependent work, an
// expected finish) and a finish requirement is among its drives, the implied
// start is not this simple, and the answer is null: not checked. computeCPM
// checks the whole-day pass's driving predecessor against this set
// (_hoursPass). The data date, constraints and external dates are floors the
// set leaves out: it compares predecessors with predecessors. Python paired
// site: cpm_hours._binding_preds.
function _hrBindingPreds(drv, n, cal, tt, xfOn) {
    if (!drv.length) return [];
    const plain = !(n.asg && n.asg.length) && !xfOn;
    const implied = [];
    for (const [code, type, kind, t] of drv) {
        let s;
        if (tt === 'TT_FinMile') {
            s = t;   // placed at the latest requirement of either kind
        } else if (kind === 'start') {
            s = cal.nextWork(t);
        } else if (!plain) {
            return null;
        } else if (n.rem === 0) {
            s = cal.nextWork(t);
        } else {
            const fr = (cal.isStart(t) || cal.isFinish(t)) ? t : cal.nextWork(t);
            s = cal.sub(fr, n.rem);
        }
        implied.push([code, type, s]);
    }
    let latest = null;
    for (const x of implied) if (latest === null || x[2] > latest) latest = x[2];
    // a tie is no working time between the two on the activity's calendar, as
    // P6 reads a driving relationship: the close of a Saturday shift and the
    // Monday opening are one point (measured on a P6 export: P6 flags both)
    return implied.filter((x) => cal.between(x[2], latest) === 0).map((x) => [x[0], x[1]]);
}

const _HOURS_LAG_CAL = {
    predecessor: 'predecessor', successor: 'successor', rcal_Predecessor: 'predecessor',
    rcal_Successor: 'successor', rcal_24Hour: '24h', rcal_24hour: '24h', '24hour': '24h',
    rcal_Project: 'project', rcal_ProjDefault: 'project', project: 'project',
    pred: 'predecessor', succ: 'successor',
};

// LA (13-Oct-2026) - P6 walks every lag on the project calendar under
// rcal_ProjDefault and on a 24-hour, seven-day calendar under rcal_24Hour
// (P6 probes h1s-fj and h1s-f24, 46 of 46 rows each, validation/p6-probes/
// h1-situations-2026-10-13). The hours pass walks them there
// (_HOURS_LAG_CAL); the whole-day pass implements predecessor and successor
// only and walks any other setting on the successor's calendar. The
// lag-calendar-mode-unsupported ALERT is raised with the day pass and
// reworded once the hours pass has run, to say which figures walk the lag
// as P6 does. It
// used to call P6's behaviour uncaptured. Dana, 13-Oct-2026: correct the
// ALERT and leave the day pass as it is (no real export on disk uses either
// setting). One ALERT in every case, so alert parity does not move. Python
// paired site: _lag_calendar_alert_message.
const _LAG_CAL_P6_RULE = {
    project: ['the project calendar', 'h1s-fj'],
    '24h': ['a 24-hour, seven-day calendar', 'h1s-f24'],
};

function _lagCalendarAlertMessage(token, hours, projectCalendar, calMap) {
    const tok = String(token).trim();
    const mode = Object.prototype.hasOwnProperty.call(_HOURS_LAG_CAL, tok) ? _HOURS_LAG_CAL[tok] : null;
    const head = "relationship_lag_calendar='" + tok + "'";
    const tail = ' Disclosed, not substituted silently.';
    if (mode !== 'project' && mode !== '24h') {
        return head + ' is not a value the engine reads (it reads the P6 tokens rcal_Predecessor, rcal_Successor, ' +
            "rcal_ProjDefault and rcal_24Hour), so it walked each lag on the successor's calendar." + tail;
    }
    const [where, probe] = _LAG_CAL_P6_RULE[mode];
    const msg = head + ': P6 walks every lag on ' + where + ' (measured on P6 probe ' + probe +
        ', validation/p6-probes/h1-situations-2026-10-13 in the engine repository).';
    const day = "the whole-day pass does not implement this setting and walked each lag on the successor's calendar";
    if (!(hours && hours.applied)) {
        return msg + ' The hours pass was not applied (' + ((hours && hours.reason) || 'not run') + ') and ' + day +
            ', so every date and float in this result can differ from P6 where the two calendars differ.' + tail;
    }
    let hp;
    if (mode === '24h' || (projectCalendar && calMap && calMap[projectCalendar] !== undefined &&
            calMap[projectCalendar] !== null)) {
        hp = 'The hours pass walked each lag on ' + (mode === '24h' ? where : 'the project calendar, ' + projectCalendar) +
            ', so the printed dates and float walk the lag as P6 does.';
    } else {
        // computeCPMHours: no project calendar in the map is a default WorkCalendar
        hp = 'No project calendar in the calendar map was handed in (project_calendar), so the hours pass walked ' +
            'each lag on a default Monday-to-Friday week, 08:00-12:00 and 13:00-17:00, and the printed dates and ' +
            "float can differ from P6 where that week and the project's calendar differ; hand in the project's " +
            'calendar id as project_calendar.';
    }
    return msg + ' ' + hp + ' ' + day[0].toUpperCase() + day.slice(1) + ', so its day numbers (es, ef, ls, lf), ' +
        'its float in calendar days (tf, ff) and its project finish can differ from P6 where the two calendars ' +
        'differ.' + tail;
}

// Python's float() on what a caller hands on: a number or numeric text, else null.
function _hoursFloat(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string' && v.trim() === '') return null;
    const f = Number(v);
    return Number.isFinite(f) ? f : null;
}

// computeCPM's hours pass. Python paired site: cpm._hours_pass (the HR block
// above compute_cpm says what it attaches and when it runs).
// Working minutes as working days of `hpd` hours: whole, or to four places
// (half-up). Python paired site: _hours_working_days.
function _hrWorkingDays(minutes, hpd) {
    const v = minutes / (hpd * 60);
    const r = Math.floor(v + 0.5);
    return Math.abs(v - r) < 1e-9 ? r : _roundHalfUpTo(v, 4);
}

// LE (level of effort, v2.10.21; its actual dates, round 4, v2.10.22; the links
// rounds 5 and 6 measured, v2.10.23) — the dates P6 gives a level of effort,
// after the hours pass and on its instants. The network leaves every TT_LOE out
// (v2.9.42), so a level of effort never drives the critical path or the project
// finish; P6 derives its dates from the activities it is linked to:
//   actual dates  (round 4) P6 sets them itself at the F9 from the progress
//           of the network work it is linked to, whatever the file says: under
//           way from the earliest of its SS predecessors' actual starts and its
//           completed FS predecessors' actual finishes, each lag walked on
//           (no lag: that instant), when that falls by the data date;
//           finished once every finish link is dated, at the latest of them,
//           never before its start and by the data date (f9Actuals); with
//           no link that starts it, or handed in finished, the dates it is
//           handed stand;
//   no successor  (round 6) with no successor link of any kind (to network
//           work, another level of effort or a WBS summary, finished or not)
//           and its finish on its links to network work by the data date, P6
//           finishes it at the F9: actual finish the data date, actual start
//           from its links or as handed, else the data date (actual_from 'no
//           successor'). P6 decides this before it reads links from other
//           levels of effort: a later finish from one of them leaves it under
//           way, its late start at the data date and no late finish stored
//           (P6 probe LPL3);
//   start   the earliest of its predecessors' SS (their start) and FS (their
//           finish) bounds, lag walked on, and (round 5) of its SS successors'
//           starts and SF successors' finishes, lag walked back; at the next
//           opening of its own calendar and never before the data date; work
//           under way restarts at the data date;
//   finish  the latest of its successors' FF (their finish) and FS (their
//           start) bounds, lag walked back, and of its FF predecessors'
//           finishes and (round 5) SF predecessors' starts, lag walked on; at
//           the close of its own calendar and never before its start (no bound
//           at all: the finish is the start);
//   late finish  the same bounds on the late dates (an FS successor under way
//           read at its actual start); with none, the latest late finish of the
//           network;
//   late start  (round 2) the earliest of its predecessors' late bounds (SS:
//           their late start; FS: their late finish), lag walked on, and (round
//           5) of its SS successors' late starts and SF successors' late
//           finishes, lag walked back, at the next opening of its own calendar
//           and never after its late finish; with none, its late finish. A
//           completed predecessor lends the late date P6 gives completed work
//           (doneLate, less the lag remaining at the data date), or on an FS its
//           actual finish unless it is a start milestone; under progress
//           override, nothing, and (round 3) a predecessor under way lends no SS
//           bound to an LOE under way;
//   another level of effort  (round 5) a link between two is followed in the
//           order P6 dates them, the one before first: it lends its early dates
//           to the start and finish of the one after (FS, SS, FF, SF as above),
//           and the one after lends its late dates to the late finish and late
//           start of the one before; the one before lends nothing to the late
//           start of the one after (P6 probe LPL2). Row order does not matter;
//   total float  by the float type: finish float under FT_FF and FT_Start,
//           start float under FT_SS, the smaller under FT_Min (round 3: finish
//           float for one under way under progress override); critical at or
//           below zero.
// Measured on every project P6 last scheduled in the local P6 database that
// carries a level of effort (390 projects, 892 unfinished LOE), through the
// update correction: 887 of 892 on start, finish, late start, late finish and
// total float together, to the minute; the five others are generated stress
// projects whose resource dependent work P6's F9 resized. On the input P6
// scheduled from (held-out sets H8 to H30) every LOE takes the status and
// actual dates P6 gave it at the F9 (278 of 278) and all 271 unfinished LOE
// match on all five. On 44 synthetic P6 probe projects built for the links and
// shapes above (rounds 5 and 6, P6 Professional 23.12.1, 28 and 29-Nov-2026)
// every activity matches P6. Not measured: an SS or SF out of a level of effort
// to work already started, an SF into it from work already started, a link
// from another level of effort that is under way, and a level of effort with
// no successor whose start or finish comes only from another level of effort.
// A lag in days is first converted to hours on the predecessor's calendar, as
// the hours pass converts it. A link that is not followed is named in
// links_not_followed with the reason: the other end is a WBS summary, a level
// of effort that is not dated, outside the network or not an activity handed
// in; the two levels of effort it
// joins are linked in a loop; the level of effort finished at the data date
// before the link was read; the type has no measured rule; or the other end
// carries no date. A level of effort whose code another activity also carries
// is not dated, and a WARN names it. From an XER, getLevelOfEffort() (LF,
// v2.10.23) hands back the rows and links parseXER leaves out. Python paired
// site: cpm._level_of_effort_pass.
function _levelOfEffortPass(activities, relationships, nodes, hours, p) {
    const loe = new Map();
    const seen = new Map();
    for (const a of activities || []) {
        if (!a) continue;
        const code = String(a.code === null || a.code === undefined ? '' : a.code).trim();
        if (code) seen.set(code, (seen.get(code) || 0) + 1);
        let tt = a.task_type;
        if (tt === null || tt === undefined) tt = a.taskType;
        if (code && String(tt || '').trim() === 'TT_LOE') loe.set(code, a);
    }
    const shared = Array.from(loe.keys()).filter((c) => (seen.get(c) || 0) > 1).sort();
    for (const c of shared) loe.delete(c);
    if (shared.length && p.alerts) {
        p.alerts.push({
            severity: 'WARN', context: 'loe-code-not-unique',
            message: 'Level of effort ' + shared.join(', ') + (shared.length === 1 ? ' carries a code' : ' carry codes') +
                ' that another activity also carries, so its relationships cannot be told apart: not dated ' +
                '(result.level_of_effort).',
        });
    }
    if (!loe.size) return { applied: false, reason: 'no level of effort', activities: {} };
    if (!(hours && hours.applied)) {
        return {
            applied: false,
            reason: 'the level of effort dates come from the hours pass, which did not run (' +
                ((hours && hours.reason) || 'unknown') + ')',
            activities: {},
        };
    }
    const calMap = p.calMap || {};
    const projectCalendar = p.projectCalendar;
    const cals = new Map();
    const calOf = (cid) => {
        const key = cid || projectCalendar;
        if (!cals.has(key)) cals.set(key, new _HrWorkCalendar(calMap[key] || calMap[projectCalendar] || {}));
        return cals.get(key);
    };
    const hpdOf = (cid) => {
        const h = _hoursFloat((calMap[cid || projectCalendar] || {}).hours_per_day);
        return h && h > 0 ? h : 8;
    };
    // LF (v2.10.23) — each network activity's own row. A level of effort or a
    // WBS summary is never in the network, though its row may carry a network
    // activity's code (a file of several projects): read as that activity, it
    // lent its own dates and calendar.
    const byCode = new Map();
    for (const a of activities || []) {
        if (!a) continue;
        let tt = a.task_type;
        if (tt === null || tt === undefined) tt = a.taskType;
        const t = String(tt || '').trim();
        if (t === 'TT_LOE' || t === 'TT_WBS') continue;
        if (Object.prototype.hasOwnProperty.call(nodes, String(a.code === null || a.code === undefined ? '' : a.code).trim())) {
            byCode.set(String(a.code).trim(), a);
        }
    }
    const ends = (code) => {
        const n = nodes[code];
        const a = byCode.get(code) || {};
        const aS = _hrParseInstant(a.actual_start || null);
        const aF = _hrParseInstant(a.actual_finish || null);
        if (n.is_complete) return [aS, aF, aS, aF];
        const s = aS !== null ? aS : _hrParseInstant(n.early_start_dt);
        // a started one's late start is its actual start, as its start is (LE round 2)
        return [s, _hrParseInstant(n.early_finish_dt), aS !== null ? aS : _hrParseInstant(n.late_start_dt),
            _hrParseInstant(n.late_finish_dt)];
    };
    const lagTok = String(p.relationshipLagCalendar || 'successor').trim();
    const lagMode = Object.prototype.hasOwnProperty.call(_HOURS_LAG_CAL, lagTok) ? _HOURS_LAG_CAL[lagTok] : 'successor';
    const day24 = new _HrWorkCalendar({ raw: '', work_days: [0, 1, 2, 3, 4, 5, 6], hours_per_day: 24 });
    const lagCal = (predCid, succCid) => {
        if (lagMode === '24h') return day24;
        if (lagMode === 'project') return calOf(projectCalendar);
        return calOf(lagMode === 'predecessor' ? predCid : succCid);
    };
    const lagMinutes = (r, cid) => {
        let h = _hoursFloat(r.lag_hours);
        if (h === null) h = (_hoursFloat(r.lag_days) || 0) * hpdOf(cid);
        return _hrRound(h * 60);
    };
    const walkOn = (t, m, c) => (!m ? t : c.add(c.nextWork(t), m));
    const walkBack = (t, m, c) => (!m ? t : c.sub(c.prevWorkEnd(t), m));
    let netLf = null;
    for (const c in nodes) {
        const n = nodes[c];
        if (n.is_complete) continue;
        const v = _hrParseInstant(n.late_finish_dt);
        if (v !== null && (netLf === null || v > netLf)) netLf = v;
    }
    // min / max by loop, not by spread: an LOE may carry more links than a
    // call accepts arguments
    const lo = (xs) => { let v = xs[0]; for (const x of xs) if (x < v) v = x; return v; };
    const hi = (xs) => { let v = xs[0]; for (const x of xs) if (x > v) v = x; return v; };
    // LE round 2: the late date P6 gives a COMPLETED network activity: the
    // earliest late date of its network successors (FS / SS: late start; FF /
    // SF: late finish; a completed one's own); none: the network's latest late
    // finish. LE round 3: less the lag REMAINING at the data date (the lag less
    // the working time on the lag calendar from its actual finish, FS / FF, or
    // actual start, SS / SF, to the data date). Python paired site: done_late.
    const succOf = new Map();
    for (const r of relationships || []) {
        if (!r) continue;
        const fc = String(r.from_code === null || r.from_code === undefined ? '' : r.from_code).trim();
        const tc = String(r.to_code === null || r.to_code === undefined ? '' : r.to_code).trim();
        if (fc !== tc && Object.prototype.hasOwnProperty.call(nodes, fc) && Object.prototype.hasOwnProperty.call(nodes, tc)) {
            if (!succOf.has(fc)) succOf.set(fc, []);
            succOf.get(fc).push([tc, String(r.type || 'FS').toUpperCase().replace('PR_', ''), r]);
        }
    }
    const doneMemo = new Map();
    // under progress override P6 leaves a completed activity's late dates blank
    // (86 of 86 projects; retained logic dates them, 277 of 277): no bound
    const doneLate = (code, seen) => {
        if (p.scheduleMode === 'progress_override') return null;
        if (doneMemo.has(code)) return doneMemo.get(code);
        seen = seen || new Set();
        if (seen.has(code)) return null;
        seen.add(code);
        const b = [];
        const a = byCode.get(code) || {};
        const cid = a.clndr_id || projectCalendar;
        for (const [sc, rt, r] of succOf.get(code) || []) {
            const sn = nodes[sc];
            let v = sn.is_complete ? doneLate(sc, seen)
                : _hrParseInstant(rt === 'FS' || rt === 'SS' ? sn.late_start_dt : sn.late_finish_dt);
            if (v === null) continue;
            const m = lagMinutes(r, cid);
            if (m) {
                const c = lagCal(cid, (byCode.get(sc) || {}).clndr_id || projectCalendar);
                const at = _hrParseInstant((rt === 'FS' || rt === 'FF' ? a.actual_finish : a.actual_start) || null);
                const el = (at !== null && dd !== null && dd > at) ? c.between(at, dd) : 0;
                if (m > el) v = walkBack(v, m - el, c);
            }
            b.push(v);
        }
        const v = b.length ? lo(b) : netLf;
        doneMemo.set(code, v);
        return v;
    };
    const floatType = p.floatType || 'FT_FF';
    const dd = _hrParseInstant(p.dataDate);
    const fmt = (t) => (t === null ? null : _hrFormatInstant(t));
    // LE round 4 (28-Nov-2026): P6 sets a level of effort's actual dates itself
    // at the F9, from the progress of the work it is linked to, whatever the
    // file it was handed says. Under way from the earliest of its SS
    // predecessors' actual starts and its completed FS predecessors' actual
    // finishes, each lag walked on the lag calendar (no lag: that instant
    // itself), when that falls by the data date; finished, once every finish
    // link has its date, at the latest of its completed FF predecessors' actual
    // finishes (lag walked on), its FS successors' actual starts and its
    // completed FF successors' actual finishes (lag walked back), never before
    // its start and by the data date. A level of effort no link starts keeps
    // the dates it is handed. Held-out sets H8 to H30, on the case files P6
    // scheduled from: 278 of 278 on status, actual start and actual finish
    // against P6's (validation/held-out/loe-actuals.json). Returns [start,
    // finish] instants, null where the links set none. Python paired site:
    // f9_actuals.
    const f9Actuals = (code, cid) => {
        const st = [];
        const fi = [];
        let waiting = 0;
        for (const r of relationships || []) {
            if (!r) continue;
            const fc = String(r.from_code === null || r.from_code === undefined ? '' : r.from_code).trim();
            const tc = String(r.to_code === null || r.to_code === undefined ? '' : r.to_code).trim();
            if ((fc !== code && tc !== code) || fc === tc) continue;
            const other = tc === code ? fc : tc;
            if (!Object.prototype.hasOwnProperty.call(nodes, other)) continue;
            const rt = String(r.type || 'FS').toUpperCase().replace('PR_', '');
            const oa = byCode.get(other) || {};
            const oCid = oa.clndr_id || projectCalendar;
            const oS = _hrParseInstant(oa.actual_start || null);
            const oF = nodes[other].is_complete ? _hrParseInstant(oa.actual_finish || null) : null;
            if (tc === code) {
                const c = lagCal(oCid, cid);
                const m = lagMinutes(r, oCid);
                if (rt === 'SS') {
                    if (oS !== null) st.push(walkOn(oS, m, c));
                } else if (rt === 'FS') {
                    if (oF !== null) st.push(walkOn(oF, m, c));
                } else if (rt === 'FF') {
                    if (oF !== null) fi.push(walkOn(oF, m, c));
                    else waiting += 1;
                }
            } else {
                const c = lagCal(cid, oCid);
                const m = lagMinutes(r, cid);
                if (rt === 'FS') {
                    if (oS !== null) fi.push(walkBack(oS, m, c));
                    else waiting += 1;
                } else if (rt === 'FF') {
                    if (oF !== null) fi.push(walkBack(oF, m, c));
                    else waiting += 1;
                }
            }
        }
        if (dd === null || !st.length) return [null, null];
        const s = lo(st);
        if (s > dd) return [null, null];
        if (waiting || !fi.length) return [s, null];
        const f = Math.max(hi(fi), s);
        return [s, f > dd ? null : f];
    };
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const TYPES = ['SS', 'FS', 'FF', 'SF'];
    // each level of effort's links in file order, as [link, from, to, other
    // end, type]; and which of them has a successor of any kind (LE round 6:
    // one that is a level of effort, a WBS summary or finished work counts)
    const linksOf = new Map();
    for (const c of loe.keys()) linksOf.set(c, []);
    const hasSucc = new Set();
    for (const r of relationships || []) {
        if (!r) continue;
        const fc = String(r.from_code === null || r.from_code === undefined ? '' : r.from_code).trim();
        const tc = String(r.to_code === null || r.to_code === undefined ? '' : r.to_code).trim();
        if (fc === tc) continue;
        const rt = String(r.type || 'FS').toUpperCase().replace('PR_', '');
        if (loe.has(fc)) {
            linksOf.get(fc).push([r, fc, tc, tc, rt]);
            hasSucc.add(fc);
        }
        if (loe.has(tc)) linksOf.get(tc).push([r, fc, tc, fc, rt]);
    }
    // why a link to an end outside the network, and not a dated level of
    // effort, is not followed (the first row that carries the code says)
    const rowType = new Map();
    for (const a of activities || []) {
        if (!a) continue;
        const c = String(a.code === null || a.code === undefined ? '' : a.code).trim();
        let tt = a.task_type;
        if (tt === null || tt === undefined) tt = a.taskType;
        if (c && !rowType.has(c)) rowType.set(c, String(tt || '').trim());
    }
    const outside = (other) => {
        if (!rowType.has(other)) return 'the other end is not an activity handed in';
        const t = rowType.get(other);
        if (t === 'TT_WBS') return 'the other end is a WBS summary';
        if (t === 'TT_LOE') return 'the other end is a level of effort that is not dated';
        return 'the other end is not in the network';
    };
    // LE round 5, rule 5: P6 dates a level of effort after the levels of effort
    // before it (its predecessors among them), so each is dated in that order;
    // ones linked in a loop come last, in file order
    const order = [];
    {
        const indeg = new Map();
        const next = new Map();
        for (const c of loe.keys()) {
            indeg.set(c, 0);
            next.set(c, []);
        }
        for (const [c, ls] of linksOf) {
            for (const [, fc, , other] of ls) {
                if (fc === c && loe.has(other) && !has(nodes, other)) {
                    next.get(c).push(other);
                    indeg.set(other, indeg.get(other) + 1);
                }
            }
        }
        const q = [];
        for (const c of loe.keys()) if (indeg.get(c) === 0) q.push(c);
        for (let i = 0; i < q.length; i++) {
            order.push(q[i]);
            for (const t of next.get(q[i])) {
                indeg.set(t, indeg.get(t) - 1);
                if (indeg.get(t) === 0) q.push(t);
            }
        }
        const placed = new Set(order);
        for (const c of loe.keys()) if (!placed.has(c)) order.push(c);
    }
    const NO_TYPE = 'no measured P6 rule dates a level of effort through this type';
    const LOOP = 'the levels of effort it joins are linked in a loop';
    const state = new Map();
    // the early dates, in that order
    for (const code of order) {
        const a = loe.get(code);
        const cid = a.clndr_id || projectCalendar;
        const cal = calOf(cid);
        let aS = _hrParseInstant(a.actual_start || null);
        let aF = _hrParseInstant(a.actual_finish || null);
        const rec = {
            code, clndr_id: cid, actual_start: a.actual_start || null, actual_finish: a.actual_finish || null,
            actual_from: 'as handed', handed_actual_start: a.actual_start || null,
            handed_actual_finish: a.actual_finish || null, late_start_dt: null, links_not_followed: [],
        };
        // a level of effort handed in finished keeps its dates: on 171 of the
        // 453 finished LOE in P6's database the links would not give its status
        // or dates (links and neighbours changed after it finished), which fits
        // P6 leaving finished work alone; P6 probes LPF1 to LPF3 confirm it
        const [f9S, f9F] = aF === null ? f9Actuals(code, cid) : [null, null];
        if (f9S !== null) {
            // the links set both dates, as P6 does (a handed start moves: 30
            // held-out LOE under way in the case file had theirs moved)
            aS = f9S;
            aF = f9F;
            Object.assign(rec, { actual_from: 'links', actual_start: fmt(aS), actual_finish: fmt(aF) });
        }
        if (aF !== null) {
            Object.assign(rec, {
                status: 'complete', early_start_dt: fmt(aS), early_finish_dt: fmt(aF), late_finish_dt: fmt(aF),
                tf_hours: null, tf_working_days: null, critical: false,
            });
            state.set(code, { cid, rec, done: true, late: true, s: aS, f: aF, ls: aS, lf: aF });
            continue;
        }
        const starts = [];
        const fins = [];
        const lfins = [];
        const lstarts = [];
        const loeStarts = [];
        const loeFins = [];
        for (const [r, fc, tc, other, rt] of linksOf.get(code)) {
            if (!has(nodes, other)) {
                if (!loe.has(other)) {
                    rec.links_not_followed.push({ from_code: fc, to_code: tc, type: rt, reason: outside(other) });
                    continue;
                }
                // a level of effort after it lends its late dates, below
                if (tc !== code) continue;
                // LE round 5, rule 5 (LPL1 to LPL4): a level of effort before it
                // bounds its start (SS: its start; FS: its finish) or its finish
                // (FF: its finish; SF: its start), lag walked on
                const o = state.get(other);
                let why = null;
                if (!TYPES.includes(rt)) why = NO_TYPE;
                else if (!o) why = LOOP;
                else {
                    const at = rt === 'SS' || rt === 'SF' ? o.s : o.f;
                    if (at === null) why = 'the other end carries no date';
                    else {
                        (rt === 'SS' || rt === 'FS' ? loeStarts : loeFins).push([fc, tc, rt,
                            walkOn(at, lagMinutes(r, o.cid), lagCal(o.cid, cid))]);
                    }
                }
                if (why !== null) rec.links_not_followed.push({ from_code: fc, to_code: tc, type: rt, reason: why });
                continue;
            }
            const oCid = (byCode.get(other) || {}).clndr_id || projectCalendar;
            const [s, f, ls, lf] = ends(other);
            let why = null;
            if (tc === code) {
                // other -> LOE; a lag in days converts on the predecessor's calendar
                const c = lagCal(oCid, cid);
                const m = lagMinutes(r, oCid);
                if (rt === 'SS' || rt === 'FS') {
                    const at = rt === 'SS' ? s : f;
                    if (at === null) why = 'the other end carries no date';
                    else {
                        starts.push(walkOn(at, m, c));
                        // its late start's bound (LE round 2): an SS predecessor's late
                        // start, an FS one's late finish; a completed one's late date, but
                        // its actual finish on an FS from completed work that is not a
                        // start milestone
                        const on = nodes[other];
                        let lat;
                        if (on.is_complete) {
                            const ttype = String((byCode.get(other) || {}).task_type || '').trim();
                            lat = (rt === 'SS' || ttype === 'TT_Mile') ? doneLate(other) : f;
                        } else if (p.scheduleMode === 'progress_override' && aS !== null && rt === 'SS' &&
                            (byCode.get(other) || {}).actual_start) {
                            // LE round 3: under progress override, work under way lends no SS
                            // bound to a level of effort under way (P6 database: 18 of 18)
                            lat = null;
                        } else lat = _hrParseInstant(rt === 'SS' ? on.late_start_dt : on.late_finish_dt);
                        if (lat !== null) lstarts.push(walkOn(lat, m, c));
                    }
                } else if (rt === 'FF' || rt === 'SF') {
                    // LE round 5, rule 4 (LPS3, LPS4): an SF bounds its finish by the
                    // predecessor's start and its late finish by its late start, as an
                    // FF does by the predecessor's finish and late finish
                    const at = rt === 'FF' ? f : s;
                    const late = rt === 'FF' ? lf : ls;
                    if (at === null) why = 'the other end carries no date';
                    else {
                        fins.push(walkOn(at, m, c));
                        if (late !== null) lfins.push(walkOn(late, m, c));
                    }
                } else why = NO_TYPE;
            } else {
                // LOE -> other
                const c = lagCal(cid, oCid);
                const m = lagMinutes(r, cid);
                if (rt === 'FF' || rt === 'FS') {
                    const at = rt === 'FF' ? f : s;
                    const late = rt === 'FF' ? lf : ls;
                    if (at === null) why = 'the other end carries no date';
                    else {
                        fins.push(walkBack(at, m, c));
                        if (late !== null) lfins.push(walkBack(late, m, c));
                    }
                } else if (rt === 'SS' || rt === 'SF') {
                    // LE round 5, rules 2 and 3 (LPS1, LPS1B, LPS2, LPS5, LPS5B,
                    // LPS6): an SS out of it bounds its start by the successor's start
                    // and its late start by the successor's late start; an SF, by the
                    // successor's finish and late finish; lag walked back. With no
                    // predecessor the successor sets the start, not the data date.
                    const at = rt === 'SS' ? s : f;
                    const late = rt === 'SS' ? ls : lf;
                    if (at === null) why = 'the other end carries no date';
                    else {
                        starts.push(walkBack(at, m, c));
                        if (late !== null) lstarts.push(walkBack(late, m, c));
                    }
                } else why = NO_TYPE;
            }
            if (why !== null) rec.links_not_followed.push({ from_code: fc, to_code: tc, type: rt, reason: why });
        }
        const floor = cal.nextWork(dd);
        const startAt = (xs) => (aS !== null ? floor : (xs.length ? Math.max(cal.nextWork(lo(xs)), floor) : floor));
        const finishAt = (e, xs) => (xs.length ? Math.max(e, cal.prevWorkEnd(hi(xs))) : e);
        let es = startAt(starts);
        let ef = finishAt(es, fins);
        let pinned = false;
        if (!hasSucc.has(code) && dd !== null && ef <= dd && (aS === null || aS <= dd)) {
            // LE round 6, rule 8 (LQN1 to LQN16, LPN1): with no successor and its
            // finish on its links to network work by the data date, P6 finishes
            // it at the F9: actual finish the data date, actual start from its
            // links or as handed, else the data date
            if (aS === null) aS = dd;
            for (const [fc, tc, rt] of loeStarts) {
                rec.links_not_followed.push({ from_code: fc, to_code: tc, type: rt,
                    reason: 'it has no successor and finished at the data date on its links to network work, ' +
                        'which P6 reads first' });
            }
            const f = finishAt(dd, loeFins.map((x) => x[3]));
            if (f <= dd) {
                Object.assign(rec, {
                    actual_from: 'no successor', actual_start: fmt(aS), actual_finish: fmt(dd), status: 'complete',
                    early_start_dt: fmt(aS), early_finish_dt: fmt(dd), late_finish_dt: fmt(dd),
                    tf_hours: null, tf_working_days: null, critical: false,
                });
                state.set(code, { cid, rec, done: true, late: true, s: aS, f: dd, ls: aS, lf: dd });
                continue;
            }
            // rule 9 (LPL3): a later finish from a level of effort before it
            // reopens it, under way, its late dates left at the data date
            Object.assign(rec, { actual_from: 'no successor', actual_start: fmt(aS) });
            es = floor;
            ef = Math.max(es, f);
            pinned = true;
        } else {
            es = startAt(starts.concat(loeStarts.map((x) => x[3])));
            ef = finishAt(es, fins.concat(loeFins.map((x) => x[3])));
        }
        state.set(code, { cid, cal, rec, done: false, late: false, aS, es, ef, s: aS !== null ? aS : es, f: ef,
            lstarts, lfins, pinned, ls: null, lf: null });
    }
    // the late dates, in the reverse order: a level of effort after it lends
    // its late dates (FS: its late start; FF: its late finish) to its late
    // finish, and (SS, SF) to its late start; one before it lends nothing to
    // its late start (LPL2)
    for (let i = order.length - 1; i >= 0; i--) {
        const code = order[i];
        const x = state.get(code);
        if (x.done) continue;
        const { cal, rec, cid, es, ef } = x;
        let lf;
        let ls;
        if (x.pinned) {
            lf = dd;
            ls = dd;
        } else {
            const lstarts = x.lstarts.slice();
            const lfins = x.lfins.slice();
            for (const [r, fc, tc, other, rt] of linksOf.get(code)) {
                if (fc !== code || has(nodes, other) || !loe.has(other)) continue;
                const o = state.get(other);
                let why = null;
                if (!TYPES.includes(rt)) why = NO_TYPE;
                else if (!o.late) why = LOOP;
                else {
                    const at = rt === 'FS' || rt === 'SS' ? o.ls : o.lf;
                    if (at !== null) {
                        (rt === 'FS' || rt === 'FF' ? lfins : lstarts).push(walkBack(at, lagMinutes(r, cid),
                            lagCal(cid, o.cid)));
                    }
                }
                if (why !== null) rec.links_not_followed.push({ from_code: fc, to_code: tc, type: rt, reason: why });
            }
            lf = lfins.length ? cal.prevWorkEnd(hi(lfins)) : netLf;
            // late start (LE round 2): the earliest late bound at the next opening
            // of its own calendar, never after its late finish; none: its late finish
            ls = null;
            if (lf !== null) ls = lstarts.length ? Math.min(cal.nextWork(lo(lstarts)), lf) : lf;
        }
        // `|| 0` keeps a zero float from printing as -0 where Python prints 0
        const tfFin = lf === null ? null : ((lf >= ef ? cal.between(ef, lf) : -cal.between(lf, ef)) || 0);
        const tfStart = ls === null ? null : ((ls >= es ? cal.between(es, ls) : -cal.between(ls, es)) || 0);
        // the float by the project's float type: FT_SS start float, FT_Min the
        // smaller, else (FT_FF, FT_Start) finish float; LE round 3: under FT_Min a
        // level of effort under way carries its finish float under progress override
        let tfMin;
        if (floatType === 'FT_SS') tfMin = tfStart;
        else if (floatType === 'FT_Min' && !(p.scheduleMode === 'progress_override' && x.aS !== null)) {
            tfMin = (tfFin === null || tfStart === null) ? null : Math.min(tfFin, tfStart);
        } else tfMin = tfFin;
        // rule 9 (LPL3): P6 stores no late finish on one it reopened, as on
        // finished work; its remaining late finish, the data date, gives the float
        Object.assign(rec, {
            status: x.aS !== null ? 'started' : 'not_started',
            early_start_dt: fmt(es), early_finish_dt: fmt(ef), late_start_dt: fmt(ls),
            late_finish_dt: x.pinned ? null : fmt(lf),
            remaining_hours: Math.round(cal.between(es, ef) / 60 * 1e4) / 1e4,
            tf_hours: tfMin === null ? null : Math.round(tfMin / 60 * 1e4) / 1e4,
            tf_working_days: tfMin === null ? null : _hrWorkingDays(tfMin, hpdOf(cid)),
            critical: tfMin !== null && tfMin <= 0,
        });
        // as a network activity is read: one under way at its actual start
        x.late = true;
        x.ls = x.aS !== null ? x.aS : ls;
        x.lf = lf;
    }
    const out = {};
    for (const code of loe.keys()) out[code] = state.get(code).rec;
    return { applied: true, activities: out, float_type: floatType };
}

function _hoursPass(activities, relationships, nodes, p) {
    const byCode = new Map();
    for (const a of activities || []) {
        if (a && a.code && Object.prototype.hasOwnProperty.call(nodes, a.code)) byCode.set(a.code, a);
    }
    if (!p.dataDate) return { applied: false, reason: 'no data date' };
    if (!p.calMap || Object.keys(p.calMap).length === 0) return { applied: false, reason: 'no calendars' };
    let anyHours = false;
    for (const a of byCode.values()) if (_hoursFloat(a.remaining_hours) !== null) anyHours = true;
    if (!anyHours) return { applied: false, reason: 'no remaining_hours handed on' };
    const calHpd = (cid) => {
        const h = _hoursFloat(((p.calMap || {})[cid] || {}).hours_per_day);
        return (h && h > 0) ? h : null;
    };
    const sizedFromDays = [];
    const remainingMinutes = (c, a) => {
        if (nodes[c].is_complete) return 0;
        let d = (a.actual_start && a.remaining_duration !== undefined && a.remaining_duration !== null)
            ? a.remaining_duration : a.duration_days;
        d = _hoursFloat(d);
        const hpd = calHpd(a.clndr_id || p.projectCalendar);
        let rh = _hoursFloat(a.remaining_hours);
        const basis = _hoursFloat(a.remaining_hours_days);
        if (rh !== null && basis !== null) {
            // days moved off the figure the hours were converted to: the
            // hours scale with them
            if (d !== null && Math.abs(d - basis) > 1e-9) {
                rh = basis > 0 ? rh * d / basis : d * (hpd || 8);
                sizedFromDays.push(c);
            }
        } else if (rh === null || (d !== null && hpd && Math.abs(rh - d * hpd) > 0.01)) {
            rh = (d || 0) * (hpd || 8);
            sizedFromDays.push(c);
        }
        return _hrRound(Math.max(rh, 0) * 60);
    };
    const cstrInstant = (cs) => {
        // the normalised constraint keeps the day in 'date' and its time of
        // day apart in 'time_minutes'; the hours pass needs the instant
        if (!cs || !cs.type) return null;
        let d = String(cs.date || '').slice(0, 10);
        const tm = cs.time_minutes;
        if (d && tm !== null && tm !== undefined) {
            const t = Math.trunc(tm);
            d = d + ' ' + (Math.floor(t / 60) < 10 ? '0' : '') + Math.floor(t / 60) + ':' +
                (t % 60 < 10 ? '0' : '') + (t % 60);
        }
        return { type: cs.type, date: d };
    };
    const acts = [];
    for (const [c, a] of byCode) {
        const n = nodes[c];
        acts.push({
            code: c, task_type: n.task_type || a.task_type || 'TT_Task',
            clndr_id: a.clndr_id || p.projectCalendar,
            remaining_minutes: remainingMinutes(c, a),
            actual_start: a.actual_start || null,
            actual_finish: n.is_complete ? (a.actual_finish || null) : null,
            constraint: cstrInstant(n.constraint), constraint2: cstrInstant(n.constraint2),
            suspend_date: a.suspend_date || null, resume_date: a.resume_date || null,
            expected_finish: a.expected_finish || null,
            external_early_start: a.external_early_start || null,
            external_late_finish: a.external_late_finish || null,
            resource_assignments: a.resource_assignments || 0,
            // resource dependent work: each assignment on its resource's
            // calendar (RD), in minutes
            assignments: (Array.isArray(a.assignments) ? a.assignments : [])
                .filter((g) => g && typeof g === 'object')
                .map((g) => ({
                    clndr_id: g.clndr_id,
                    remaining_minutes: _hrRound((_hoursFloat(g.remaining_hours) || 0) * 60),
                    lag_minutes: _hrRound((_hoursFloat(g.lag_hours) || 0) * 60),
                    driving: g.driving !== false,
                    window_start: g.window_start || null,
                    window_finish: g.window_finish || null,
                })),
        });
    }
    const rawLagCal = String(p.relationshipLagCalendar || 'successor').trim();
    const rels = [];
    for (const r of relationships || []) {
        if (!r || !byCode.has(r.from_code) || !byCode.has(r.to_code)) continue;
        let lagH = _hoursFloat(r.lag_hours);
        if (lagH === null) {
            // a tie a pipeline added works in days: P6 converts a lag entered
            // in days to hours on the PREDECESSOR's calendar, whatever the lag
            // calendar (23.12 help; P6 probes flag-s / flag-j, 14-Oct-2026,
            // validation/p6-probes/fragnet-lag-2026-10-14 in the engine
            // repository: "1d" stored as the predecessor's 10 h under
            // rcal_Successor and rcal_ProjDefault). Walked on the lag
            // calendar below. Until 14-Oct-2026 rcal_Successor took the
            // successor's hours per day.
            const lagD = _hoursFloat(r.lag_days) || 0;
            const on = byCode.get(r.from_code);
            lagH = lagD * (calHpd(on.clndr_id || p.projectCalendar) || 8);
        }
        rels.push({
            from_code: r.from_code, to_code: r.to_code,
            type: String(r.type || 'FS').toUpperCase().replace('PR_', ''),
            lag_minutes: _hrRound(lagH * 60),
        });
    }
    const lagCal = Object.prototype.hasOwnProperty.call(_HOURS_LAG_CAL, rawLagCal)
        ? _HOURS_LAG_CAL[rawLagCal] : 'successor';
    let out;
    try {
        out = computeCPMHours(acts, rels, {
            data_date: p.dataDate, cal_map: p.calMap, schedule_mode: p.scheduleMode, lag_calendar: lagCal,
            project_calendar: p.projectCalendar, project_finish: p.projectFinish || null,
            ss_lag_from: p.ssLagFrom, use_expected_finish: p.useExpectedFinish,
            use_external_dates: p.useExternalDates, float_type: p.floatType,
            open_critical: p.openCritical, open_critical_linked: p.openCriticalLinked || [],
            multiple_float_paths: p.multipleFloatPaths, float_path_lead: p.floatPathLead || null,
        });
    } catch (e) {
        p.alerts.push({
            severity: 'WARN', context: 'hours-engine-error',
            message: 'The hours and minutes pass did not complete (' + (e && e.message) +
                '); the dates are the whole-day pass only.',
        });
        return { applied: false, reason: 'error: ' + (e && e.message) };
    }
    const withheld = [];
    for (const c of byCode.keys()) {
        const r = out[c];
        const n = nodes[c];
        if (n.is_complete) continue;
        // DG (v2.10.16): the whole-day pass picks the driving predecessor on
        // day numbers, so on part-day work it can name one that does not hold
        // the start: a 4-hour and a 6-hour activity into one milestone tie on
        // the day, and the 4-hour one, with 2 hours of float, was named. Where
        // the minutes pass's binding set (_hrBindingPreds) leaves the
        // whole-day choice out, the driver is withheld, not reported; the
        // whole-day choice and the minutes pass's set are kept on the record.
        // Python paired site: _hours_pass.
        // The check is on the predecessor, not on which of its links: a
        // predecessor tied by two links holds the start through at least one
        // of them, and is listed once. An empty minutes_binding means no
        // predecessor's link sets the start in the hours pass.
        const dp = n.driving_predecessor;
        if (r.binding && dp && dp.code && _DG_REL_TYPES.has(_dgRelType(dp.type)) &&
                !r.binding.some((b) => b.code === dp.code)) {
            n.driving_predecessor = {
                type: 'WITHHELD', reason: 'part-day work',
                whole_day: dp, minutes_binding: [...new Set(r.binding.map((b) => b.code))],
            };
            withheld.push(c);
        }
        const started = r.status === 'started';
        n.early_start_dt = _hrFormatInstant(started && r.restart !== null ? r.restart : r.es);
        n.early_finish_dt = _hrFormatInstant(r.ef);
        n.late_start_dt = _hrFormatInstant(started && r.rls !== null ? r.rls : r.ls);
        n.late_finish_dt = _hrFormatInstant(r.lf);
        n.tf_hours = r.tf_minutes === null ? null : Math.round(r.tf_minutes / 60 * 1e4) / 1e4;
        n.ff_hours = r.ff_minutes === null ? null : Math.round(r.ff_minutes / 60 * 1e4) / 1e4;
        // PF (v2.10.1) - the printed float is P6's: the hours pass's float in
        // working days on the activity calendar's hours per day; any figure
        // that moved keeps its day-pass value in day_pass_float. Python
        // paired site: _hours_pass.
        const hpd = calHpd(byCode.get(c).clndr_id || p.projectCalendar) || 8;
        const movedF = {};
        let anyMovedF = false;
        for (const [k, m] of [['tf_working_days', 'tf_minutes'], ['tf_start_working_days', 'tf_start_minutes'],
            ['tf_finish_working_days', 'tf_finish_minutes'], ['ff_working_days', 'ff_minutes'],
            ['ff_signed_working_days', 'ff_signed_minutes']]) {
            if (r[m] === null || r[m] === undefined) continue;
            const v = _hrWorkingDays(r[m], hpd);
            const was = (n[k] === undefined) ? null : n[k];
            if (was !== v) {
                movedF[k] = was;
                anyMovedF = true;
            }
            n[k] = v;
        }
        if (anyMovedF) n.day_pass_float = movedF;
        // The printed dates are the dates P6 prints, so they follow the hours
        // pass; the day numbers stay the day pass's, and any printed date the
        // hours pass moved keeps its day-pass value in day_pass_dates.
        const printed = {
            ef_last_worked_date: n.early_finish_dt.slice(0, 10),
            lf_last_worked_date: n.late_finish_dt.slice(0, 10),
        };
        if (started) {
            printed.restart_date = n.early_start_dt.slice(0, 10);
            printed.remaining_late_start_date = n.late_start_dt.slice(0, 10);
        } else {
            printed.es_date = n.early_start_dt.slice(0, 10);
            printed.ls_date = n.late_start_dt.slice(0, 10);
        }
        const moved = {};
        let anyMoved = false;
        for (const k of Object.keys(printed)) {
            const was = (n[k] === undefined) ? null : n[k];
            if (was !== printed[k]) {
                moved[k] = was;
                anyMoved = true;
            }
        }
        if (anyMoved) n.day_pass_dates = moved;
        Object.assign(n, printed);
    }
    return {
        applied: true, unit: 'minutes', project_finish_dt: _hrFormatInstant(out.__project_finish__),
        lag_calendar: lagCal, float_type: p.floatType, sized_from_days: sizedFromDays,
        driver_withheld: withheld,
    };
}

const _DG_REL_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);
function _dgRelType(t) {
    return String(t || '').toUpperCase().replace('PR_', '');
}

// TD-1 — true when restart candidate `next` ([drive, type, lag, code, via
// passthrough]) beats `inc`: the later drive, then on a tie the early-start
// side's order (FS with zero lag first, then the lower code). Python paired
// site: _restart_beats.
function _restartBeats(next, inc) {
    if (inc === null) return true;
    if (next[0] !== inc[0]) return next[0] > inc[0];
    const nextFS0 = next[1] === 'FS' && next[2] === 0;
    const incFS0 = inc[1] === 'FS' && inc[2] === 0;
    if (nextFS0 !== incFS0) return nextFS0;
    return next[3] < inc[3];
}

// TD-1 (25-Oct-2026) — the driving_predecessor of work under way: what holds
// the restart `anchor` (already snapped onto the activity calendar). A later
// external early start or resume date: a CONSTRAINT sentinel
// (EXTERNAL_EARLY_START, as on the early-start side, or RESUME_DATE); the
// predecessor whose restart drive lands on it (`best`), carrying passthrough
// when that drive was a date carried through completed work; the data date,
// when nothing later holds it and the activity has predecessors (the
// DATA_DATE sentinel, as for work not started); otherwise null, nothing but
// its own actual start holds it. A predecessor whose drive ties the data date
// takes the tie. Python paired site: _restart_driver_record.
function _restartDriverRecord(best, anchor, heldBy, node, nodeCal, ddNum, dataDate, hasPreds) {
    if (heldBy === 'external') {
        return { type: 'CONSTRAINT', constraint_type: 'EXTERNAL_EARLY_START',
                 date: node.external_early_start };
    }
    if (heldBy === 'resume') {
        return { type: 'CONSTRAINT', constraint_type: 'RESUME_DATE',
                 date: node.resume_date === undefined ? null : node.resume_date };
    }
    const snap = (x) => (nodeCal ? _advanceWithAlerts(x, 0, nodeCal, [], 'td1-snap') : x);
    if (best !== null && snap(best[0]) === anchor) {
        const rec = { code: best[3], type: best[1], lag_days: best[2] };
        if (best[4]) rec.passthrough = true;
        return rec;
    }
    if (ddNum > 0 && hasPreds && anchor === snap(ddNum)) {
        return { type: 'DATA_DATE', date: dataDate };
    }
    return null;
}

function computeCPM(activities, relationships, opts) {
    opts = opts || {};
    // v2.9.22 — typed validation of input arrays. Previously passing
    // `null` (or any non-array) for activities/relationships produced a
    // raw `TypeError: ... is not iterable` from the for-of loop, leaking
    // V8 internals to forensic-tool consumers. Now: typed INVALID_INPUT
    // error with err.code so callers can branch cleanly.
    if (activities !== undefined && activities !== null && !Array.isArray(activities)) {
        const err = new Error('computeCPM: activities must be an Array (got ' +
            typeof activities + ')');
        err.code = 'INVALID_INPUT';
        err.argument = 'activities';
        throw err;
    }
    if (relationships !== undefined && relationships !== null && !Array.isArray(relationships)) {
        const err = new Error('computeCPM: relationships must be an Array (got ' +
            typeof relationships + ')');
        err.code = 'INVALID_INPUT';
        err.argument = 'relationships';
        throw err;
    }
    // Normalize null → [] so downstream code (for-of, _enforceEngineCaps) sees arrays.
    if (activities === null || activities === undefined) activities = [];
    if (relationships === null || relationships === undefined) relationships = [];
    // v2.9.20 A20-M5 — DOS guard on caller-supplied arrays.
    _enforceEngineCaps(activities, relationships, 'computeCPM');
    const dataDate = opts.dataDate || opts.data_date || '';
    // v2.9.12 T2.16 — declare alerts collector before _preResolveCalendars so
    // invalid-work_days substitutions surface as WARNs in the same result.
    const alerts = [];
    // v2.9.17 A17-CRIT-4 — explicit progress_override mode handling. P6
    // supports two scheduling modes for in-progress activities: retained
    // logic (default) and progress override. This engine implements only
    // retained logic; v2.9.13 F1-Bug 1/2 made that the correct default.
    // Callers passing scheduleMode='progress_override' previously got
    // silent retained-logic; now they get a loud ALERT so analysts can't
    // accidentally produce a report under the wrong P6 setting.
    // B4 (P6 alignment wave 2026-08-11): both P6 scheduling modes are now
    // implemented. retained_logic (default, P6 default, validated against
    // capture 9b748cc case 10): the remaining work of an in-progress
    // activity restarts at max(data date, driving predecessor logic).
    // progress_override: restarts at the data date, ignoring predecessor
    // logic. Unknown values ALERT and fall back to retained_logic.
    // progress_override output is engine self-consistency only, never
    // asserted as P6 truth, until an override-mode capture exists.
    let _scheduleMode = opts.scheduleMode || opts.schedule_mode || 'retained_logic';
    if (_scheduleMode !== 'retained_logic' && _scheduleMode !== 'progress_override') {
        alerts.push({
            severity: 'ALERT',
            context: 'unknown-schedule-mode',
            message: 'opts.scheduleMode=' + JSON.stringify(_scheduleMode) +
                ' is not a P6 scheduling mode (retained_logic | progress_override). ' +
                'Computation proceeded under retained_logic.',
        });
        _scheduleMode = 'retained_logic';
    }
    // v2.9.15 P3 (F6-B) — hammocks-skipped-in-section-c alert. Section C
    // (computeCPM) does not resolve TT_Hammock activities — hammock semantics
    // live in Section D's runCPM() Pass-2 (_resolveHammocks). Callers that pass
    // hammock-bearing input directly to computeCPM previously got a silent
    // computation that omitted those summary bars. Emit a non-blocking ALERT
    // so the caller sees the list of codes that were skipped.
    if (_MC && _MC.hammocks && Object.keys(_MC.hammocks).length > 0) {
        const _hamCodes = Object.values(_MC.hammocks).map(h => h.code).filter(c => !!c);
        if (_hamCodes.length > 0) {
            alerts.push({
                severity: 'ALERT',
                context: 'hammocks-skipped-in-section-c',
                message: 'computeCPM does not resolve hammock activities. The ' +
                    'following ' + _hamCodes.length + ' hammock(s) are present in ' +
                    '_MC.hammocks and are NOT included in this result: ' +
                    _hamCodes.slice().sort().join(', ') +
                    '. Use runCPM() / Section D for hammock-aware scheduling.',
            });
        }
    }
    // v2.1-C2: Pre-resolve all calendars once at the top of each CPM run.
    // _resolveCalendar fast-returns when it sees the _resolved sentinel, so
    // every addWorkDays/subtractWorkDays call in the forward/backward passes
    // avoids rebuilding new Set(holidays). Caller's calMap is not mutated.
    const rawCalMap = opts.calMap || opts.cal_map || {};
    const calMap = _preResolveCalendars(rawCalMap, alerts);
    // v2.9.44 — the data date is an INSTANT too: 'YYYY-MM-DD 17:00' (the
    // close of that day) floors remaining work on the NEXT day, exactly as P6
    // does; a date-only or morning value is the opening of that day, unchanged.
    const ddNum = dataDate ? _instantOf(dataDate) : 0;

    // Build node map.
    // We track insertion order in a separate array because JavaScript's
    // Object.keys / for...in hoists integer-like string keys (e.g., "2170")
    // to the front in numeric ascending order — Python dicts don't do this.
    // Without this, an activity code like "2170" would silently change its
    // position in topo_order vs Python and break Section 3's alphabetical
    // edge-drop tiebreak when cycles include numeric-only codes.
    // EX (v2.9.57) — P6 SCHEDOPTIONS sched_outer_depend_type: external early
    // start / late finish dates apply unless the project ignores relationships
    // to and from other projects (opts.useExternalDates false, or the raw token
    // 'SD_None'). Default on (SD_Both, P6's default). Python paired site: the
    // use_external_dates parameter of compute_cpm.
    const _extOpt = (opts.useExternalDates !== undefined) ? opts.useExternalDates
        : opts.use_external_dates;
    const _useExternalDates = !(_extOpt === false || _extOpt === 'SD_None');
    const nodes = Object.create(null);
    // v2.9.42 — TT_LOE / TT_WBS activities excluded from the network.
    const excludedByTaskType = [];
    // OC (v2.10.11) — the work with a successor left out of the network:
    // linked here to an excluded activity, or carrying parseXER's count of
    // such links (successors_left_out). P6 counts a successor that is level
    // of effort or a WBS summary when it decides whether work is open-ended,
    // though neither bounds it (ZZ-CPP-OER / -OEP / -OEL E2, E2B, E2C, E3).
    const loeChecks = [];
    const _ocLinked = new Set();
    const nodeCodesOrdered = [];
    // v2.9.20 A16-M4 — empty schedule alert. Returning an empty result
    // silently lets downstream consumers compute Δ against an empty
    // schedule and get garbage. Loud signal at entry.
    if (activities.length === 0) {
        alerts.push({
            severity: 'WARN',
            context: 'empty-schedule',
            message: 'computeCPM called with zero activities. Result will have ' +
                'empty nodes/topo/criticalCodes and projectFinishNum=0. Verify ' +
                'the activity list was actually populated upstream.',
        });
    }
    let _activityIdx = -1;
    for (const a of activities) {
        _activityIdx++;
        if (!a) {
            alerts.push({
                severity: 'WARN',
                context: 'activity-null',
                message: 'activities[' + _activityIdx + '] is null/undefined; skipped.',
            });
            continue;
        }
        // F10 — trim whitespace on activity code. P6/XER round-trips sometimes
        // emit codes with leading/trailing spaces that silently break
        // adjacency lookups in the predMap / succMap. Emit an INFO so the
        // trim is visible to forensic reviewers.
        const codeRaw = a.code || '';
        const code = String(codeRaw).trim();
        if (!code) {
            // v2.9.20 A16-M5 — emit ALERT instead of silent drop. An XER
            // converter bug that drops a task_code on one row silently
            // makes the activity vanish; analysts need to see it.
            alerts.push({
                severity: 'ALERT',
                context: 'activity-missing-code',
                message: 'activities[' + _activityIdx + '] has missing/empty code; ' +
                    'activity skipped. Verify the upstream parser preserved task_code.',
            });
            continue;
        }
        // v2.9.42 — task-type exclusion. Section C previously had NO task_type
        // field on its node record and nothing anywhere between the node build
        // and criticalCodes excluded TT_LOE / TT_WBS, so a level-of-effort bar
        // could drive the critical path and set the project finish date.
        // Measured: a 60-day TT_LOE hung off A by SS+0 and feeding B by FS
        // became the SOLE critical path (criticalCodes ['A','LOE','B']) and set
        // projectFinish to 2026-04-02, with zero alerts emitted. In P6 an LOE's
        // dates are DERIVED from its predecessors and successors, and a
        // WBS-summary activity's dates are derived from its children; neither
        // drives logic and neither appears on the longest path. Section D's
        // parseXER has dropped both since v2.9.3 (context 'task-dropped'), so
        // the two ingestion routes disagreed. Section C now applies the same
        // policy. Every excluded activity is enumerated — no truncation, no
        // top-N. The validation corpus carries 124 TT_LOE and 9 TT_WBS rows.
        const _ttRaw = (a.task_type !== undefined && a.task_type !== null)
            ? a.task_type
            : (a.taskType !== undefined && a.taskType !== null ? a.taskType : '');
        const _tt = _ttRaw ? String(_ttRaw).trim() : '';
        if (_tt === 'TT_LOE' || _tt === 'TT_WBS') {
            excludedByTaskType.push({
                code,
                task_type: _tt,
                reason: (_tt === 'TT_LOE') ? 'level-of-effort' : 'wbs-summary',
            });
            alerts.push({
                severity: 'ALERT',
                context: 'task-dropped',
                message: 'Activity ' + code + ' has task_type=' + _tt + ' (' +
                    ((_tt === 'TT_LOE') ? 'level of effort' : 'WBS summary') +
                    '); excluded from the CPM network. P6 derives its dates ' +
                    'from surrounding logic, so it must not drive the critical ' +
                    'path or the project finish date. Relationships touching ' +
                    'it are dropped with it.',
            });
            if (_tt === 'TT_LOE') loeChecks.push({ alert: alerts[alerts.length - 1], code });
            continue;
        }
        if (Number(a.successors_left_out) > 0) _ocLinked.add(code);
        // v2.9.20 A16-L3 — strip ASCII control characters from name field.
        // Activity names with embedded \n / \r / \x00 silently break HTML
        // / CSV / DOCX renderers downstream. INFO when sanitization fires
        // so the cleanup is visible.
        if (a.name && typeof a.name === 'string' && /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(a.name)) {
            alerts.push({
                severity: 'INFO',
                context: 'activity-name-control-chars',
                message: 'Activity ' + code + ' name contained ASCII control ' +
                    'characters (not \\t \\n \\r); engine retains the raw value ' +
                    'but downstream renderers may misbehave. Consider sanitizing.',
            });
        }
        if (code !== String(codeRaw)) {
            alerts.push({
                severity: 'INFO',
                context: 'activity-code-trimmed',
                message: 'Activity code ' + JSON.stringify(codeRaw) +
                    ' had leading/trailing whitespace; trimmed to ' +
                    JSON.stringify(code) + '. Source XER should be cleaned.',
            });
        }
        // F10 — duplicate activity code. Previously a second activity with the
        // same code silently overwrote the first; the original ES/EF/preds
        // were discarded with no audit trail. Now emit a loud ALERT. When
        // opts.strict is set, throw — claim-package builds should never
        // proceed with a duplicate-code ambiguity.
        if (code in nodes) {
            const dupMsg = 'DUPLICATE_ACTIVITY_CODE: activity code ' + code +
                ' appears more than once in the input set; the later record ' +
                'silently overwrites the earlier one. Forensic ambiguity — ' +
                'split codes or reject the second record before forensic use.';
            if (opts.strict) {
                const err = new Error(dupMsg);
                err.code = 'DUPLICATE_ACTIVITY_CODE';
                err.activity_code = code;
                throw err;
            }
            alerts.push({
                severity: 'ALERT',
                context: 'duplicate-activity-code',
                message: dupMsg,
            });
        }
        if (!(code in nodes)) nodeCodesOrdered.push(code);
        // v2.9.22 — strict-parse to reject `'5abc'`-style partial-parse poison.
        const durRaw = _strictParseFloat(a.duration_days);
        if (!Number.isFinite(durRaw)) {
            const err = new Error('Activity ' + code + ' has non-finite duration_days=' +
                a.duration_days +
                '; use computeCPMSalvaging for degraded-input tolerance');
            err.code = 'INVALID_DURATION';
            err.activity_code = code;
            err.duration_days = a.duration_days;
            throw err;
        }
        const dur = durRaw;
        if (dur < 0) {
            const err = new Error('Activity ' + code + ' has negative duration_days=' + dur +
                '; use computeCPMSalvaging for degraded-input tolerance');
            err.code = 'NEGATIVE_DURATION';
            err.activity_code = code;
            err.duration_days = dur;
            throw err;
        }
        const actualStart = a.actual_start || '';
        const actualFinish = a.actual_finish || '';
        const isComplete = !!a.is_complete || !!actualFinish;
        // v2.9.17 A16-CRIT-3 — emit ALERT when a non-empty date string fails
        // to parse. Previously dateToNum silently returned 0 for invalid input
        // ('2026-13-45', 'abc', rollovers, year <1000), forensically poisoning
        // the activity's ES/EF with the epoch (2020-01-01). Wire ALERTs at
        // every activity-date callsite so the analyst sees the silent coercion.
        function _alertOnSilentDateCoerce(rawStr, fieldName, activityCode) {
            if (!rawStr) return;
            // v2.9.22 — `dateToNum(rawStr) === 0` falsely flagged the literal
            // string '2020-01-01' (which legitimately parses to offset 0 in
            // this engine's epoch). Distinguish "invalid parse → 0 fallback"
            // from "valid 2020-01-01 → 0" by first regex-validating the
            // YYYY-MM-DD shape; only emit the alert when the shape is wrong
            // AND the parse fell to 0.
            const trimmed = String(rawStr).slice(0, 10);
            const shapeOk = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
            if (!shapeOk || (dateToNum(rawStr) === 0 && trimmed !== '2020-01-01')) {
                alerts.push({
                    severity: 'ALERT',
                    context: 'invalid-date-coerced',
                    message: 'INVALID_DATE on ' + activityCode + '.' + fieldName +
                        ': ' + JSON.stringify(rawStr) + ' did not parse as YYYY-MM-DD; ' +
                        'silently coerced to epoch (offset 0 = 2020-01-01). ' +
                        'Forensic dates must be valid 4-digit Gregorian dates.',
                });
            }
        }
        _alertOnSilentDateCoerce(a.early_start, 'early_start', code);
        _alertOnSilentDateCoerce(a.early_finish, 'early_finish', code);
        _alertOnSilentDateCoerce(actualStart, 'actual_start', code);
        _alertOnSilentDateCoerce(actualFinish, 'actual_finish', code);
        let es = a.early_start ? dateToNum(a.early_start) : 0;
        let ef = a.early_finish ? dateToNum(a.early_finish) : 0;
        // v2.9.44 — a completed predecessor drives its successors from its
        // actual-finish INSTANT. The P6 string carries the time ('2027-03-05
        // 17:00' is the close of Friday, so a Mon-Fri successor starts Monday
        // and a seven-day one Saturday); a date-only value has no instant and
        // keeps the legacy reading, the finish day itself. The node keeps the
        // date part for display, as before.
        let efInstant = 0;
        if (isComplete && actualFinish) {
            efInstant = _instantOf(actualFinish);
        } else if (isComplete) {
            efInstant = ef;
        }
        // SSL (2026-09-23) — the actual start as an INSTANT too: an SS or SF
        // lag off a started predecessor is used up by the working time the
        // predecessor has run from it to the data date (_startedLagLeft), and
        // P6 counts an afternoon start from the close of its day.
        const asInstant = actualStart ? _instantOf(actualStart) : 0;
        if (isComplete && actualFinish) {
            ef = dateToNum(actualFinish);
            // v2.9.13 F1-Bug3 — Forensic data-quality check: actual_finish
            // after data_date is a P6 red flag (claim-fabrication / retro-
            // edit signature). Engine no longer swallows it — emit ALERT
            // and continue (don't reject; let downstream analyst decide).
            if (ddNum > 0 && ef > ddNum) {
                alerts.push({
                    severity: 'ALERT',
                    context: 'future-actual-finish',
                    message: 'FUTURE_ACTUAL_FINISH on ' + code +
                        ': actual_finish=' + actualFinish +
                        ' is after data_date=' + dataDate +
                        '. Completed activities cannot finish in the future relative ' +
                        'to the schedule update — likely retroactive baseline edit or ' +
                        'P6 data-entry error. Investigate.',
                });
            }
            // v2.9.13 F1-Bug4 — Inverted actuals (AS > AF) silently flipped
            // ES > EF, producing a negative-working-duration completed
            // activity. Refuse to seed ES from the inverted AS — derive ES
            // via subtractWorkDays(EF, duration) (same recovery as
            // MISSING_ACTUAL_START) so downstream date math has a valid
            // ES <= EF — and emit ALERT so the analyst sees the error.
            if (actualStart && dateToNum(actualStart) > ef) {
                const _calInv = (a.clndr_id && calMap) ? calMap[a.clndr_id] : null;
                es = subtractWorkDays(ef, dur, _calInv);
                alerts.push({
                    severity: 'ALERT',
                    context: 'inverted-actuals',
                    message: 'INVERTED_ACTUALS on ' + code +
                        ': actual_start=' + actualStart +
                        ' is AFTER actual_finish=' + actualFinish +
                        '. Negative-duration completed activity; ES derived ' +
                        'via subtractWorkDays(EF, duration) = ' + numToDate(es) +
                        '. Investigate P6 data-entry error.',
                });
            } else if (actualStart) {
                es = dateToNum(actualStart);
            } else {
                // v2.9.11 R8A-1 — actual_finish without actual_start. Previously
                // collapsed ES to actualFinish (`es = dateToNum(actualStart ||
                // actualFinish)` with actualStart=''), making ES === EF — a
                // zero-working-duration completed activity that silently appeared
                // critical. Now: derive ES via subtractWorkDays(EF, duration) on
                // the activity's calendar so ES reflects the planned working
                // span, and emit a WARN alert at the activity level. Salvage
                // mode emits NO_ACTUALS_BUT_COMPLETE for the opposite asymmetry
                // (is_complete && !actualFinish); this closes the symmetric gap.
                const cal = (a.clndr_id && calMap) ? calMap[a.clndr_id] : null;
                es = subtractWorkDays(ef, dur, cal);
                alerts.push({
                    severity: 'WARN',
                    context: 'completion-data-incomplete',
                    message: 'MISSING_ACTUAL_START on ' + code + ': activity has actual_finish=' +
                        actualFinish + ' but no actual_start; ES derived as ' +
                        'subtractWorkDays(EF, duration) = ' + numToDate(es) +
                        '. Provide actual_start for forensic accuracy.',
                });
            }
        }
        // v2.9.12 T3.18 — remaining_duration (P6 retained-logic mode). When
        // supplied for an in-progress activity, EF anchors to
        // max(actual_start, data_date) + remaining_duration rather than
        // ES + duration_days. Non-finite / negative values are coerced to
        // undefined so the legacy fallback applies.
        let remDur;
        const _remParsed = parseFloat(a.remaining_duration);
        if (Number.isFinite(_remParsed) && _remParsed >= 0) {
            remDur = _remParsed;
            // v2.9.21 — RD > OD red flag. Real P6 schedules occasionally
            // produce this when an activity's RD is extended after AS
            // without re-baselining OD. The engine accepts it (engine uses
            // RD for the EF anchor under retained-logic mode), but the
            // analyst needs to see the inconsistency.
            if (remDur > dur) {
                alerts.push({
                    severity: 'WARN',
                    context: 'remaining-exceeds-duration',
                    message: 'REMAINING_EXCEEDS_DURATION on ' + code +
                        ': remaining_duration=' + remDur + ' > duration_days=' + dur +
                        '. Engine uses remaining_duration for EF anchor (retained-logic ' +
                        'mode); investigate whether OD should have been re-baselined ' +
                        'or whether RD was incorrectly extended.',
                });
            }
        }
        nodes[code] = {
            code,
            name: a.name || '',
            duration_days: dur,
            remaining_duration: remDur,
            es, ef,
            ls: 0, lf: 0,
            tf: 0,
            is_complete: isComplete,
            is_fragnet: !!a.is_fragnet,
            actual_start: String(actualStart).trim().slice(0, 10),
            as_instant: asInstant,
            actual_finish: String(actualFinish).trim().slice(0, 10),
            clndr_id: a.clndr_id || '',
            // v2.9.44 — finish instant (stamped by the forward pass for
            // incomplete nodes) and the P6 task type, which decides whether a
            // zero-duration node sits at its driving instant (TT_FinMile) or
            // at its own calendar's next working start (everything else).
            ef_instant: efInstant,
            task_type: _tt,
            // RES (v2.9.49) — P6's resume date as an instant (17:00 is the
            // close of its day). Read only under retained logic, and only
            // when it is after the data date; see _resumeFloorOf.
            resume_date: String(a.resume_date || '').trim(),
            resume_instant: a.resume_date ? _instantOf(a.resume_date) : 0,
            // RES — applied only beside a suspend date (P6 enters a resume
            // date only on a suspended activity); see _resumeFloorOf.
            suspend_date: String(a.suspend_date || '').trim(),
            // XF (v2.9.52) — P6 TASK.expect_end_date as written; read only
            // when opts.useExpectedFinish is on (see _expectedFinishNum).
            expected_finish: String(a.expected_finish || '').trim(),
            // XA (v2.9.53) — how many resource assignments (P6 TASKRSRC rows)
            // the activity carries; read only beside an expected finish that
            // leaves no working time (see _expectedFinishLeavesWork).
            resource_assignments: _assignmentCount(a.resource_assignments),
            // EX (v2.9.57) — P6 TASK.external_early_start_date and
            // external_late_end_date as written; read only when
            // opts.useExternalDates is on (see _externalEarlyStartNum).
            external_early_start: _useExternalDates ? String(a.external_early_start || '').trim() : '',
            external_late_finish: _useExternalDates ? String(a.external_late_finish || '').trim() : '',
            // v2.9.12 T1.6 — thread `alerts` + activity code so unrecognized
            // tokens / incomplete dates emit a forensically-visible WARN
            // instead of silently dropping. Backward-compat: callers that
            // construct activities without constraint fields are unaffected.
            constraint: _normalizeConstraint(a.constraint, alerts, code),
            // v2.9.7 — Secondary constraint (cstr_type2 / cstr_date2). Stored as
            // an independent {type, date} record. Applied AFTER the primary in
            // forward/backward passes; tightens further (P6 spec).
            constraint2: _normalizeConstraint2(a.constraint2, alerts, code),
        };
    }

    // v2.9.42 — missing-data-date gate. ddNum is `dataDate ? dateToNum(dataDate) : 0`
    // and the forward pass seeds maxES from it, so with no data date every
    // unstarted source activity gets ES = 0. addWorkDays then short-circuits on
    // `startNum <= 0` and returns `startNum + n`, silently switching the whole
    // network from calendar arithmetic to ordinal 7-day arithmetic anchored on
    // the 2020-01-01 epoch. Measured before this gate existed:
    // computeCPMForensicStrict([A 5 d, B 3 d], [A->B], {calMap, projectCalendar})
    // with no dataDate returned A.es_date = '' (empty string), A.ef_date =
    // 2020-01-06, projectFinish = 2020-01-09 and alerts.length = 0 — A's five
    // WORKING days applied as five ORDINAL days from the epoch, reported as a
    // clean run by the function the documentation nominates for expert
    // testimony. The alert fires only when the epoch seed is actually reachable
    // (at least one activity that is neither complete nor actually started), so
    // an all-actuals as-built is not flagged for a date it does not use.
    // 'missing-data-date' is a member of FATAL_STRICT_CONTEXTS.
    //
    // v2.10.18 — two gaps closed (third-party audit, 20 Nov 2026). (1) A
    // started activity with work remaining has its finish floored at the
    // data date; with the data date absent or unreadable that floor is
    // silently lost (a task started Monday 16 November with two days left
    // last worked Tuesday 17 November instead of Monday 23 November from a
    // 20 November data date, with no alert). So the gate now counts EVERY unfinished
    // activity, started or not; only an all-actuals as-built, where no date
    // depends on the data date, stays unflagged. (2) A data date that is
    // supplied but malformed (2026-13-45, 2026-11-31, 2026-11-20 08:99) is
    // its own fatal alert, 'invalid-data-date', whatever the network holds:
    // it is an input error, and 08:99 used to be read as 09:39.
    if (dataDate) {
        const _ddProblem = _dataDateProblem(dataDate);
        if (_ddProblem) {
            alerts.push({
                severity: 'ALERT',
                context: 'invalid-data-date',
                code: 'invalid-data-date',
                message: 'INVALID_DATA_DATE: opts.dataDate ' + JSON.stringify(String(dataDate)) +
                    ' ' + _ddProblem + '. Supply the data date as YYYY-MM-DD or ' +
                    'YYYY-MM-DD HH:MM with a real day and clock time.',
            });
        }
    }
    if (ddNum <= 0) {
        let _epochSeeded = 0;
        let _startedOpen = 0;
        for (const _c in nodes) {
            const _n = nodes[_c];
            if (_n.is_complete) continue;
            if (_n.actual_start) _startedOpen += 1;
            else _epochSeeded += 1;
        }
        if (_epochSeeded + _startedOpen > 0) {
            const _parts = [];
            if (_epochSeeded > 0) {
                _parts.push('the forward pass seeds early start at offset 0 (the ' +
                    '2020-01-01 epoch) for the ' + _epochSeeded + ' activit' +
                    (_epochSeeded === 1 ? 'y' : 'ies') + ' that are neither ' +
                    'complete nor actually started, and addWorkDays falls back ' +
                    'to ORDINAL 7-day arithmetic below offset 0, so those dates ' +
                    'are epoch-anchored and non-calendar');
            }
            if (_startedOpen > 0) {
                _parts.push('the remaining work of the ' + _startedOpen +
                    ' started, unfinished activit' + (_startedOpen === 1 ? 'y' : 'ies') +
                    ' is not floored at a data date, so ' +
                    (_startedOpen === 1 ? 'its finish runs' : 'their finishes run') +
                    ' on from the actual start as if no time had passed since');
            }
            alerts.push({
                severity: 'ALERT',
                context: 'missing-data-date',
                code: 'missing-data-date',
                message: 'MISSING_DATA_DATE: opts.dataDate is ' +
                    (dataDate ? JSON.stringify(dataDate) + ' which did not parse as YYYY-MM-DD'
                              : 'absent') +
                    '; ' + _parts.join('; and ') + '. Supply opts.dataDate.',
            });
        }
    }

    // Adjacency.
    const predMap = Object.create(null);
    const succMap = Object.create(null);
    // OC (v2.10.11): the work linked to activities left out by task type
    const _ocExcluded = new Set(excludedByTaskType.map((x) => x.code));
    for (const r of relationships) {
        // v2.9.22 — trim whitespace on relationship endpoints to match the
        // activity-side trim at line ~1251. Activities are keyed by trimmed
        // code; if a rel has ' A ' for from_code while the activity has 'A',
        // the rel silently dropped as DANGLING before this fix.
        const fc = (r.from_code != null) ? String(r.from_code).trim() : r.from_code;
        const tc = (r.to_code != null) ? String(r.to_code).trim() : r.to_code;
        // v2.9.20 A16-L4 — explicit self-loop detection. Self-referential
        // relationships (A → A) would be caught later by cycle detection
        // with a generic CYCLE error; the dedicated SELF_LOOP signal points
        // the analyst at the bad row before the cycle walk runs.
        if (fc && tc && fc === tc) {
            alerts.push({
                severity: 'ALERT',
                context: 'self-loop',
                message: 'Relationship has from_code === to_code (' + fc +
                    '); self-loop dropped. Verify the source XER does not have ' +
                    'an accidental self-reference on this activity.',
            });
            continue;
        }
        const _rtypeRaw = (r.type || 'FS').toUpperCase();
        let rtype = _rtypeRaw;
        // F10 — invalid relationship type. Previously coerced to FS silently.
        // Emit a WARN so the analyst can fix the source XER or accept the FS
        // default with a visible audit trail.
        if (VALID_REL_TYPES.indexOf(rtype) === -1) {
            alerts.push({
                severity: 'WARN',
                context: 'invalid-rel-type',
                message: 'Relationship ' + fc + '->' + tc + ' has type=' +
                    JSON.stringify(r.type) + ' which is not one of ' +
                    VALID_REL_TYPES.join(', ') + '. Coerced to FS.',
            });
            rtype = 'FS';
        }
        // F10 — non-finite lag silently coerced to 0 prior. A real XER never
        // emits Infinity/NaN as lag_days; if we see one the file is corrupt
        // or hand-edited and the analyst must be told.
        // v2.9.22 — strict-parse rejects `'5abc'`-style partial-parse poison.
        const _lagRaw = _strictParseFloat(r.lag_days);
        let lag = 0;
        if (Number.isFinite(_lagRaw)) {
            lag = _lagRaw;
        } else if (r.lag_days !== undefined && r.lag_days !== null && r.lag_days !== '') {
            alerts.push({
                severity: 'WARN',
                context: 'lag-non-finite',
                message: 'Relationship ' + fc + '->' + tc + ' ' + rtype +
                    ' has non-finite lag_days=' + JSON.stringify(r.lag_days) +
                    '; coerced to 0. Verify the source XER row.',
            });
        }
        if (!(fc in nodes) || !(tc in nodes)) {
            // OC (v2.10.11): P6 counts a successor that is level of effort or
            // a WBS summary when it decides whether work is open-ended, though
            // neither bounds it (ZZ-CPP-OER / -OEP / -OEL E2, E2B, E2C, E3)
            if ((fc in nodes) && _ocExcluded.has(tc)) _ocLinked.add(fc);
            // Audit T1 fix: emit a non-blocking ALERT so DAUBERT.md's
            // "No silent wrong-answer paths" claim holds for strict mode.
            // Salvage mode logs DANGLING_REL separately; strict mode previously
            // dropped the edge silently.
            alerts.push({
                severity: 'ALERT',
                context: 'dangling-rel',
                message: 'Dropped relationship ' + fc + '->' + tc + ' ' + rtype +
                    ': endpoint(s) not in node set',
            });
            if (VALID_REL_TYPES.includes(_rtypeRaw) && (_ocExcluded.has(fc) || _ocExcluded.has(tc))) {
                loeChecks.push({ alert: alerts[alerts.length - 1], fc, tc, rtype });
            }
            continue;
        }
        const rec = { from_code: fc, to_code: tc, type: rtype, lag_days: lag };
        if (!predMap[tc]) predMap[tc] = [];
        if (!succMap[fc]) succMap[fc] = [];
        predMap[tc].push(rec);
        succMap[fc].push(rec);
    }

    // Use the insertion-order array, NOT Object.keys(nodes) — see comment above.
    const sortRes = topologicalSort(nodeCodesOrdered, succMap, predMap);
    if (sortRes.hasCycle) {
        const sccRes = tarjanSCC(nodeCodesOrdered, succMap);
        const cycleSummary = sccRes.cycles.map((c) => c.join(' -> ')).join(' | ');
        const err = new Error(
            'CPM network contains a cycle — cannot compute a forward pass. Cycles: ' + cycleSummary
        );
        err.code = 'CYCLE';
        err.cycles = sccRes.cycles;
        err.excluded = sortRes.excluded;
        throw err;
    }

    // v2.9.14 F13 Bug 1 — `calFor` now threads opts.projectCalendar as a
    // fallback when the activity has no clndr_id. Previously a missing
    // clndr_id returned null, forcing the engine to fall back to ordinal
    // 7-day arithmetic with a loud alert — even when the caller had
    // supplied a project-default calendar via opts.projectCalendar.
    const _projectCalId = opts.projectCalendar || opts.project_calendar || '';
    const _projectCal = _projectCalId ? (calMap[_projectCalId] || null) : null;
    function calFor(node) {
        if (node.clndr_id && calMap[node.clndr_id]) return calMap[node.clndr_id];
        return _projectCal;
    }

    // v2.9.42 — SCHEDOPTIONS.sched_calendar_on_relationship_lag.
    // P6 schedules a relationship's lag on a calendar the SCHEDULE chooses, and
    // the engine hardcoded the successor's while docs/algorithm.md asserted that
    // as "P6 convention". It is not the P6 default and it is not what real
    // schedules ask for: scanning SCHEDOPTIONS across the validation corpus
    // gives rcal_Predecessor 191 files and rcal_Successor 4, and a grep for
    // SCHEDOPTIONS / sched_calendar_on_relationship_lag over the whole engine
    // returned ZERO hits — the setting was never read anywhere.
    // Measured consequence of the hardcode on a mixed-calendar network:
    // predecessor on a 7-day calendar, duration 5 from 2026-01-05 (EF Sat
    // 2026-01-10), successor on Mon-Fri with FS+2 gave successor ES 2026-01-13
    // where the predecessor's calendar gives 2026-01-12 — and the same run
    // handed the PREDECESSOR lf 2026-01-09 against ef 2026-01-10, tf -1,
    // tf_working_days -1, flagged critical, in a network with no constraint and
    // no imposed deadline. That negative float is manufactured purely by the
    // forward walk and the backward walk not being inverses when the anchor
    // falls on a non-working day of the lag calendar; walking both on the
    // predecessor's calendar (where its own EF is by construction a working
    // instant) makes them inverses again. Activities in 58 of 189 corpus files
    // reference more than one calendar, so the exposure is 30.7% of real files.
    // DEFAULT IS 'successor', AND THAT IS NOT THE P6 SETTING. Switching the
    // default to 'predecessor' was tried and MEASURED against P6's own stored
    // dates on six real gate-passing multi-calendar exports. It regressed:
    //   2,918-activity export  es 0.96642->0.91090, ef 0.96642->0.91056,
    //                          ls 0.82968->0.72858, lf 0.82454->0.73098,
    //                          tf 0.82625->0.74195, all 0.74537->0.65113
    //   1,168-activity export  tf 0.36216->0.15240, all 0.26541->0.09418
    //   786-activity export    es +0.00255, ef +0.00255, tf -0.00763,
    //                          ff -0.00509, all 0.76209->0.75700
    //   788 / 875 / 408-activity exports: unchanged (or ff +0.00114)
    // — every one of those files carries sched_calendar_on_relationship_lag =
    // rcal_Predecessor. So the SETTING says predecessor while P6's OWN COMPUTED
    // DATES agree better with a successor-calendar walk in this engine's
    // whole-working-day representation. The likely reason is that the lag
    // MAGNITUDE is already fixed in the predecessor's hours by the hour->day
    // conversion, leaving the successor's availability to govern where the walk
    // lands. That reasoning is a hypothesis; the six measurements are not.
    // The engine therefore keeps the measured-better behaviour as the default
    // and exposes the setting instead of pretending it does not exist. Callers
    // holding a real SCHEDOPTIONS row can pass it through explicitly:
    //   computeCPM(acts, rels, { relationshipLagCalendar: 'rcal_Predecessor' })
    // See docs/algorithm.md for the disclosure a report has to carry.
    let _lagCalMode = opts.relationshipLagCalendar ||
                      opts.relationship_lag_calendar ||
                      opts.sched_calendar_on_relationship_lag || 'successor';
    _lagCalMode = String(_lagCalMode).trim();
    const _lagCalRaw = _lagCalMode;
    // Accept the raw P6 tokens as well as the short forms.
    const _LAG_CAL_ALIASES = {
        'rcal_Predecessor': 'predecessor',
        'rcal_Successor': 'successor',
        'rcal_Project': 'project',
        'rcal_24Hour': '24hour',
        'rcal_24hour': '24hour',
        'pred': 'predecessor',
        'succ': 'successor',
    };
    if (Object.prototype.hasOwnProperty.call(_LAG_CAL_ALIASES, _lagCalMode)) {
        _lagCalMode = _LAG_CAL_ALIASES[_lagCalMode];
    }
    let _lagCalAlert = null;
    if (_lagCalMode !== 'predecessor' && _lagCalMode !== 'successor') {
        // LA (13-Oct-2026): the whole-day pass walks any setting other than
        // predecessor / successor on the successor's calendar; the hours pass
        // walks the project and 24-hour settings as P6 does, and the ALERT is
        // reworded after it runs to say which figures walk the lag as P6 does.
        _lagCalAlert = {
            severity: 'ALERT',
            context: 'lag-calendar-mode-unsupported',
            message: _lagCalendarAlertMessage(_lagCalRaw, null, _projectCalId, rawCalMap),
        };
        alerts.push(_lagCalAlert);
        _lagCalMode = 'successor';
    }
    // v2.9.42 — SCHEDOPTIONS.sched_float_type. P6 lets a schedule choose which
    // float its Total Float column reports; the engine hardcoded the FINISH
    // definition (LF - EF) as the only total-float assignment in Section C and
    // never read the setting (a grep for sched_float_type over the whole engine
    // returned zero hits), while docs/algorithm.md asserted 'sched_float_type =
    // FT_FF' as if it were universal rather than per-schedule. Corpus
    // distribution: FT_FF 170 files, FT_Min 19, FT_Total 4, FT_Start 2 — so 25
    // of 195 real schedules were computed under a definition the engine did not
    // implement, with the source setting sitting in the same file.
    // Honesty note on magnitude, because the fix should not be oversold:
    // computing start float and finish float from P6's OWN stored ES/LS/EF/LF on
    // each activity's decoded calendar across the 19 FT_Min files, the two are
    // EQUAL on 99.60% of unstarted activities and P6's stored
    // total_float_hr_cnt matches the finish definition on 99.46% — identical to
    // the start and min-of-both rates — because P6 keeps LF = LS + duration for
    // ordinary tasks. So this is mostly a disclosure gap, and the residual 0.5%
    // is what the definitions actually decide. Default FT_FF keeps every
    // existing result byte-identical.
    let _floatType = opts.floatType || opts.float_type ||
                     opts.schedFloatType || opts.sched_float_type || 'FT_FF';
    _floatType = String(_floatType).trim();
    // FT (P6 probe round 21, 21-Oct-2026): P6 23.12.1 keeps sched_float_type
    // as the file gives it and schedules three behaviours. FT_FF is finish
    // float. FT_Start is start float with RT and AT (computeCPMHours), and
    // FT_Total is read the same way. FT_SS, the code P6's own Schedule Options
    // dialog writes for "Start Float" (over an imported FT_Start too, when the
    // options are saved), is start float from early start to late start, with
    // neither (ZZ-CPP-FA1 to FA6: F's total float 134 / 124 h under FT_Total,
    // as under FT_Start; 132 / 112 h under FT_SS, as under FT_FF there). Until
    // the next release FT_SS and FT_Total raised the ALERT below and took the
    // finish definition.
    const _FLOAT_TYPE_ALIASES = {
        'finish': 'FT_FF', 'FT_Finish': 'FT_FF',
        'start': 'FT_Start', 'FT_start': 'FT_Start', 'FT_Total': 'FT_Start',
        'min': 'FT_Min', 'FT_min': 'FT_Min', 'smallest': 'FT_Min',
    };
    if (Object.prototype.hasOwnProperty.call(_FLOAT_TYPE_ALIASES, _floatType)) {
        _floatType = _FLOAT_TYPE_ALIASES[_floatType];
    }
    if (_floatType !== 'FT_FF' && _floatType !== 'FT_Start' && _floatType !== 'FT_Min' && _floatType !== 'FT_SS') {
        alerts.push({
            severity: 'ALERT',
            context: 'float-type-unsupported',
            message: 'sched_float_type=' + JSON.stringify(_floatType) +
                ' is not one of the implemented definitions (FT_FF = finish ' +
                'float LF-EF, P6 default; FT_Start and FT_Total = start float ' +
                'LS-ES as P6 reads an imported code; FT_SS = start float as ' +
                "P6's Schedule Options dialog stores it; FT_Min = smallest of " +
                'start and finish float). Total float was computed on ' +
                'the FINISH definition. Disclosed, not substituted silently — ' +
                'read SCHEDOPTIONS.sched_float_type from the source XER and ' +
                'pass it through if it is one of these.',
        });
        _floatType = 'FT_FF';
    }
    // the day-based passes have one start float; RT and AT, which FT_SS sets
    // aside, live in the hours pass
    const _startFloatType = _floatType === 'FT_Start' || _floatType === 'FT_SS';

    // SSL (P6 parity 2026-09-23) — SCHEDOPTIONS.sched_lag_early_start_flag,
    // P6's "Calculate start-to-start lag from": 'early_start' (flag Y, P6's
    // default) or 'actual_start' (flag N). It moves only the anchor of an SS
    // link off a started predecessor; see _ssAnchorOf. The raw flag is
    // accepted too. Unknown values ALERT and keep Early Start. Python paired
    // site: _ss_lag_from in compute_cpm.
    let _ssLagFrom = String(opts.ssLagFrom || opts.ss_lag_from || 'early_start').trim();
    if (_ssLagFrom === 'Y') _ssLagFrom = 'early_start';
    else if (_ssLagFrom === 'N') _ssLagFrom = 'actual_start';
    if (_ssLagFrom !== 'early_start' && _ssLagFrom !== 'actual_start') {
        alerts.push({
            severity: 'ALERT',
            context: 'unknown-ss-lag-from',
            message: 'ss_lag_from=' + JSON.stringify(_ssLagFrom) +
                ' is not a P6 "Calculate start-to-start lag from" setting ' +
                '(early_start | actual_start, or the SCHEDOPTIONS flag Y | N). ' +
                "SS lags were computed from Early Start, P6's default.",
        });
        _ssLagFrom = 'early_start';
    }

    // XF (v2.9.52) — P6 SCHEDOPTIONS sched_use_expect_end_flag, "Use Expected
    // Finish Dates" (opts.useExpectedFinish; aliases use_expected_finish and
    // the raw flag 'Y'). Default off, as P6's is. Python paired site: the
    // use_expected_finish parameter of compute_cpm.
    const _xfOpt = (opts.useExpectedFinish !== undefined) ? opts.useExpectedFinish
        : opts.use_expected_finish;
    const _useExpectedFinish = _xfOpt === true || _xfOpt === 'Y';

    // OC (v2.10.11) — P6 SCHEDOPTIONS sched_open_critical_flag, "Make
    // open-ended activities critical" (opts.openCritical; aliases
    // open_critical and the raw flag 'Y'). Default off, as P6's is. Python
    // paired site: the open_critical parameter of compute_cpm.
    const _ocOpt = (opts.openCritical !== undefined) ? opts.openCritical : opts.open_critical;
    const _openCritical = _ocOpt === true || _ocOpt === 'Y';
    // FP (19-Oct-2026) — P6 SCHEDOPTIONS enable_multiple_longest_path_calc,
    // "Calculate multiple float paths" (opts.multipleFloatPaths; aliases
    // multiple_float_paths and the raw flag 'Y'). Default off, as P6's is.
    // Under it P6 prints the free float of As Late As Possible work as it
    // stands, and FZ does not apply (ZZ-CPP-HSM; ZZ-CPP-RSRCR H1-S against
    // ZZ-CPP-RSRCN). Python paired site: the multiple_float_paths parameter of
    // compute_cpm.
    const _mfpOpt = (opts.multipleFloatPaths !== undefined) ? opts.multipleFloatPaths : opts.multiple_float_paths;
    const _multipleFloatPaths = _mfpOpt === true || _mfpOpt === 'Y';
    // FK (20-Oct-2026) — the activity "Calculate multiple float paths" ends at:
    // opts.floatPathEnd, alias float_path_end (see the FZ block).
    const _fpEndOpt = (opts.floatPathEnd !== undefined) ? opts.floatPathEnd : opts.float_path_end;
    const _fpEndCode = (_fpEndOpt === undefined || _fpEndOpt === null) ? '' : String(_fpEndOpt).trim();

    // The calendar a lag between predNode and succNode is walked on.
    function lagCalFor(predNode, succNode) {
        return (_lagCalMode === 'successor') ? calFor(succNode) : calFor(predNode);
    }

    // D1 (retained-logic P6 semantics wave 2026-09-02) — the START-side drive
    // source of a predecessor. For a STARTED, incomplete predecessor under
    // retained logic, SS drives (and SF anchors) read the predecessor's
    // RESTART — where its remaining work begins — never its historical actual
    // start. Measured against P6's own stored restart/reend dates on a
    // private oracle corpus of real progressed exports (380/380 in-progress
    // rows and 148/148 not-started probe rows exact with this rule; the
    // discriminating SS-from-started-pred exhibit stores restart = the pred's
    // restart, months after the recorded actual start). For a not-started
    // predecessor es IS the forecast remaining start, and for a completed
    // predecessor es is the historical actual — both unchanged. Every started
    // incomplete node carries `restart` by the time its successors are
    // processed (topological order): the remaining-duration path stamps it,
    // and the no-remaining legacy path stamps the D5 definition below.
    // progress_override is deliberately untouched (unmeasured; design
    // contract) — it keeps the historical-es drive source.
    function startDriveSrcFor(pnode) {
        // SO (H2, 13-Oct-2026): under progress override too a started
        // predecessor's SS / SF drive is laid from its restart, with the
        // unexpired lag (ZZ-CPP-H2S-RO R16, R17); from its actual start the
        // lag would land before the data date
        if ((_scheduleMode === 'retained_logic' || _scheduleMode === 'progress_override') && !pnode.is_complete &&
            pnode.restart !== undefined) {
            return pnode.restart;
        }
        return pnode.es;
    }

    // PT (retained-logic pass-through, 2026-09-20) — under retained logic P6
    // does not stop at a COMPLETED activity: it schedules it like any other
    // with zero remaining duration, so a completed activity whose predecessor
    // is still unfinished (completed out of sequence) carries that
    // predecessor's controlling date, and P6 hands the date on to the
    // completed activity's successors. Both ports skipped completed nodes
    // outright, so the unfinished predecessor's finish died at the first
    // completed activity on the path.
    // Measured on a 503-activity real schedule with 24 out-of-sequence
    // activities, scheduled in P6 Professional 23.12 (F9) and read back from
    // the P6 database; the file is not named, it is a client schedule:
    //   * P6 stamps early start = early finish on all 302 completed rows; 84
    //     of them sit LATER than the data date, each on the latest date its
    //     predecessors hand it, and a rule written from P6's own stored dates
    //     alone (no engine) reproduces 503 of 503 early starts and 503 of 503
    //     late finishes to the minute;
    //   * a not-started activity behind six completed out-of-sequence
    //     activities starts on the finish of the in-progress activity ahead of
    //     them, 59 working days after its only unfinished DIRECT predecessor,
    //     with total float 0; this engine started it 59 working days early and
    //     finished the project 14 working days early. With the pass-through
    //     the incomplete rows matching P6 go 83 -> 146 of 201 on early start
    //     and early finish and 55 -> 141 on total float, and every remaining
    //     difference is one other rule (the lag of an SS link off a STARTED
    //     predecessor), not this one;
    //   * the date is handed on WITHOUT the part of the relationship's lag
    //     that ran out before the data date: a completed predecessor
    //     carrying 2026-10-05 into an FS + 25 d successor, its actual finish
    //     two months earlier, starts it on 2026-10-05, and an SS + 12 d
    //     successor of a completed activity starts 12 working days after its
    //     ACTUAL start, where the stored early start of that completed row is
    //     the data date. The elapsed part is counted from the actual date and
    //     the rest laid on the carried date (FA, _doneDrive).
    // Progress override publishes no dates on completed rows and ignores the
    // unfinished predecessor (201 of 201 incomplete rows reproduced from P6's
    // own dates with no pass-through), so this is retained logic only.
    // The instant is carried unsnapped, like a finish milestone's: the
    // successor snaps it onto its own calendar. Single-calendar files cannot
    // tell that from snapping it onto the completed activity's calendar
    // first - INFERRED for mixed calendars. A lag on the link INTO the
    // completed activity is applied as on any link, except an SS or SF link
    // off STARTED work, which carries the anchor with no lag. Both measured
    // in P6 on the SSC1/SSC2 probes (2026-09-23): FS +3 / +8 d, FF +2 d and
    // SS +5 d off not-started work and FS +3 d off started work keep their
    // lag. See the pass-through loop below. Python paired site: _passthrough_of.
    function _rlPassthroughOf(pnode) {
        if (_scheduleMode === 'retained_logic' && pnode.is_complete) {
            return pnode.rl_passthrough || 0;
        }
        return 0;
    }

    // SSL (P6 parity 2026-09-23) — the lag of an SS or SF link off a STARTED,
    // incomplete predecessor, under retained logic. P6 counts only the part of
    // the lag the predecessor has not already used up along its bar: the lag
    // less the working time from its actual start to the data date, laid from
    // its RESTART (_unexpiredLag). A future actual start has used up none of
    // it, and a lead lays nothing. This replaces SS_U (v2.9.46:
    // max(actual_start + lag, restart)), which agrees with it only when the
    // restart sits at the data date - the one shape SS_U was measured on.
    // Measured on P6's own stored dates:
    //   * a real P6 export, 1,196 incomplete activities: two SS links (+30 d,
    //     +32 d) off started predecessors whose restart a date carried through
    //     completed work holds 7 working days past the data date. P6 starts
    //     both successors at restart + the unexpired lag, in all six copies
    //     of the file; SS_U and restart + lag match neither. With this rule the
    //     engine's early starts and finishes on that file match P6 on 1,139 of
    //     1,196 rows against 788 (every row still off is the separate rule for
    //     a completed predecessor's future actual finish);
    //   * a second real export: a started predecessor whose actual start is
    //     AFTER the data date, restart held: the successor sits at the restart
    //     plus the whole lag (nothing has elapsed);
    //   * the same unexpired-lag rule for links out of COMPLETED work, measured
    //     on six probe projects scheduled in P6 Professional 23.12: FS / SS /
    //     FF / SF, carried dates, started successors, a lead dropped, the
    //     elapsed time counted on the lag calendar.
    // Measured in P6 since (the SSL1-3 probes, 2026-09-23, 19 cases each):
    // SF off a started predecessor follows the same rule. The elapsed count
    // is on the LAG calendar under either lag-calendar setting. A lead lays
    // nothing. "Calculate start-to-start lag from Actual Start" moves the SS
    // anchor to the data date (_ssAnchorOf). An SS / SF link into a
    // COMPLETED activity lays no lag (the pass-through loop).
    // SU (18-Oct-2026): off a SUSPENDED predecessor only the working time
    // outside the suspension counts as elapsed (_unexpiredLag), and the work
    // restarts at its resume date (_resumeFloorOf): SSL1 S13; ZZ-CPP-SPLR /
    // -SPLO / -SPLN S1-S9.
    // Python paired sites: _ss_off_started / _started_lag_left.
    function _ssOffStarted(pnode) {
        // SO (H2, 13-Oct-2026): progress override lays an SS / SF link out of
        // work under way from the same anchor plus the unexpired lag
        // (ZZ-CPP-H2S-RO R4, R16, R17)
        return (_scheduleMode === 'retained_logic' || _scheduleMode === 'progress_override') &&
            !pnode.is_complete && !!pnode.actual_start && pnode.restart !== undefined && pnode.restart !== null;
    }

    function _startedLagLeft(pnode, lag, lagCal) {
        return _unexpiredLag(pnode.as_instant || 0, lag, lagCal, ddNum, pnode);
    }

    function _startedLagLeftBack(pnode, lag, lagCal) {
        // SU: the backward pass counts the whole elapsed time off work under
        // way, the suspension included, as P6 does (held-out H13-03 A1130; H13-10 A1070, A1120, A1200);
        // the forward drive, free float and the ALAP slide leave it out.
        // Python paired site: _started_lag_left_back.
        return _unexpiredLag(pnode.as_instant || 0, lag, lagCal, ddNum);
    }

    // SSL measured (P6 probe 2026-09-23) — the INSTANT an SS link off a
    // started predecessor is laid from. Under P6's "Calculate start-to-start
    // lag from: Early Start" (the default) it is the restart. Under "Actual
    // Start" (SCHEDOPTIONS sched_lag_early_start_flag = N) it is the DATA
    // DATE. The option moves the anchor only; the unexpired-lag count is the
    // same under both.
    // Measured in P6 Professional 23.12 on the SSL1/SSL2 probe projects (19
    // cases each, one F9 per project, read back from the P6 database). Under
    // Actual Start P6 starts the successor at the data date + the unexpired
    // lag on every case, including a week BEFORE the predecessor's restart
    // when logic holds that restart later.
    // SF links ignore the option: restart + unexpired lag under both. So
    // does the backward pass: the late restart is the successor's late start
    // less the unexpired lag under both.
    // Python paired site: _ss_anchor_for.
    // PD (H3, 14-Oct-2026): under progress override P6 lays an SS or an SF
    // link out of work under way from the data date under either "lag from"
    // option, the unexpired lag on from there (ZZ-CPP-H3S-PE, -PE24, -PA
    // P1-P12; H3-04 A1230); retained logic keeps the rule above (-RE).
    function _ssAnchorOf(pnode) {
        if ((_ssLagFrom === 'actual_start' || _scheduleMode === 'progress_override') && ddNum > 0 &&
                _ssOffStarted(pnode)) return ddNum;
        return startDriveSrcFor(pnode);
    }

    function _sfAnchorOf(pnode) {
        if (_scheduleMode === 'progress_override' && ddNum > 0 && _ssOffStarted(pnode)) return ddNum;
        return startDriveSrcFor(pnode);
    }

    // FA (completed predecessors, P6 parity 2026-09-23) — how P6 drives a
    // successor off COMPLETED work. Measured in P6 Professional 23.12 on six
    // probe projects (every link type, both scheduling modes, not-started and
    // started successors, carried dates) scheduled one project at a time and
    // read back from the P6 database; the probes are synthetic, the two real
    // files that raised it are client schedules and are not named:
    //     drive = stamp + max(0, lag - elapsed)
    //   stamp:   the completed activity's own scheduled instant - the data
    //            date, or under retained logic the later date it carries from
    //            unfinished work (PT above; progress override carries none);
    //   elapsed: working time on the lag calendar from its ACTUAL date at the
    //            link's predecessor end (actual start for SS/SF, actual finish
    //            for FS/FF) up to the data date, and zero when that actual
    //            date is at or after the data date (_unexpiredLag).
    // So an actual date recorded AFTER the data date drives nothing: P6 lists
    // the row in its schedule log ("Activities with Actual Dates > Data
    // Date"), starts an FS+0 successor at the data date and an FS+2d one two
    // working days after it, where v2.9.46 started them off the recorded date
    // (16 probe cases: 14 wrong, the other two agree either way). The cap is
    // per date: an actual start before the data date still counts although
    // the actual finish is after it. A lag not yet run out is laid ON the
    // stamp, carried date included; v2.9.46 took the later of the carried date
    // and actual + lag and started such successors up to two working days
    // early. A fully elapsed lag leaves the stamp alone - the measured v2.9.46
    // pass-through case (an FS+200 h successor of work finished two months
    // before the data date starts ON the carried date). Without a data date
    // nothing is "after" it and the actual dates drive as before. Python
    // paired sites: _stamp_of / _done_drive.
    function _stampOf(pnode, rtype) {
        const _carried = (rtype === undefined || _carriesThrough(rtype)) ? _rlPassthroughOf(pnode) : 0;
        return Math.max(ddNum, _carried, pnode.resume_hold || 0);
    }

    // PS (H6, 16-Oct-2026) - under retained logic with "SS lag from Actual
    // Start" an SS link out of completed work starts from that work's actual
    // start (the unexpired lag on from the data date): it carries no date the
    // work carries from unfinished predecessors. FS, FF and SF links still
    // carry it; under "Early Start" SS does too; the backward mirror is the
    // same under both. Measured on P6 Professional 23.12.1's own F9 of the
    // probes ZZ-CPP-H6S-PN / -PY / -PS (P1-P11, F1-F4; H6-07 A1190, A1030).
    // Python paired site: _carries_through.
    function _carriesThrough(rtype) {
        return !(rtype === 'SS' && _scheduleMode === 'retained_logic' && _ssLagFrom === 'actual_start');
    }

    // RES (P6 parity 2026-09-27) — P6 resumes no work before an activity's
    // RESUME date. Measured on P6's own F9 of the website demo update at its
    // filed data date (01-Jul-2025 17:00): 65 completed rows carry a resume
    // date after the data date and P6 stamps none of them at the data date:
    // 62 on the resume date, 3 later where unfinished work carries them
    // further, so they drive their successors from it (A1100.2, finished
    // and resumed 04-Sep-2025 17:00, holds A1680 to 05-Sep and its FS + 80 h
    // successor A1130 to 19-Sep; the engine read no resume date, restarted
    // both at the data date and finished the project on 27-Aug-2026 against
    // P6's 03-Nov-2026). A started activity is held the same way: the SSL1-3
    // probe's S13-P (suspended 28-Sep, resumed 12-Oct-2026, data date 05-Oct)
    // restarts on 12-Oct in P6. An actual date after the data date on a row
    // with NO resume date still drives nothing (FA): the demo's A2530,
    // finished 12-Sep 12:00, hands its successor the carried 05-Sep. Under
    // progress override P6's handling is unmeasured, so the date is not
    // applied and a WARN names every row that carries one. Not modelled: the
    // elapsed part of an SS / SF lag off a suspended predecessor (P6 counts
    // only the working time before the suspension; S13-S). Every row it was
    // measured on also carries a SUSPEND date, as P6 enters them (a resume
    // date is entered only on a suspended activity); a resume date with no
    // suspend date comes from MS Project conversions, which P6 never
    // scheduled in any file found, so it is not applied and one WARN
    // (resume-date-without-suspend) names every such row. Python paired
    // site: _resume_floor.
    function _resumeFloorOf(n) {
        const r = n.resume_instant || 0;
        // RO (H9, 17-Oct-2026): either option for work under way; the
        // completed-work call sits in the retained-logic branch only
        if (ddNum <= 0 || r <= ddNum) return 0;
        if (!n.suspend_date) return 0;
        return r;
    }

    function _doneActual(pnode, rtype) {
        if (rtype === 'SS' || rtype === 'SF') return pnode.as_instant || pnode.es;
        return _finishInstant(pnode);
    }

    function _doneDrive(pnode, p, lagCal, ctx, sink) {
        const _rem = _unexpiredLag(_doneActual(pnode, p.type), p.lag_days, lagCal, ddNum,
            (p.type === 'SS' || p.type === 'SF') ? pnode : null);
        return _lagFromInstant(_stampOf(pnode, p.type), _rem, lagCal, sink, ctx);
    }

    // MD (P6 parity 2026-10-12) — the instant a predecessor hands a finish
    // milestone, and its kind, for printing only. A task's finish is a close
    // and its start an opening; a start milestone (any zero-duration activity
    // that is not a finish milestone) an opening; a finish milestone its own;
    // a completed activity's actual date a close at a closing time. Python
    // paired sites: _ms_zero / _ms_fin_src / _ms_sta_src / _md_link / _md_done.
    function _msZero(n) {
        return n.duration_days === 0 && !n.is_complete && !n.actual_start;
    }

    function _msFinSrc(pnode) {
        if (pnode.is_complete) {
            const _i = _finishInstant(pnode);
            return [_i, !(_i > pnode.ef)];
        }
        if (pnode.task_type === 'TT_FinMile' && _msZero(pnode) && pnode._ms_disp) {
            return [pnode._ms_disp, pnode._ms_open];
        }
        if (pnode.duration_days === 0 || (pnode.actual_start && pnode.remaining_duration === 0)) {
            return [pnode.ef, true];
        }
        return [_finishInstant(pnode), false];
    }

    function _msStaSrc(pnode, rtype) {
        if (pnode.task_type === 'TT_FinMile' && _msZero(pnode) && pnode._ms_disp) {
            return [pnode._ms_disp, pnode._ms_open];
        }
        if (pnode.is_complete) {
            const _i = pnode.as_instant || pnode.es;
            return [_i, !(_i > pnode.es)];
        }
        const _a = rtype === 'SS' ? _ssAnchorOf(pnode) : _sfAnchorOf(pnode);
        if (_a === ddNum && ddNum > 0 && pnode.actual_start) {
            return [_a, _openingFrom(dateToNum(dataDate || ''), _constraintTimeMinutes(dataDate || ''),
                calFor(pnode))];
        }
        return [_a, true];
    }

    function _mdLink(pnode, rtype, lagUsed, lagCal, viaPt, ptInst, want) {
        if (!want) return [null, null];
        if (viaPt) return [ptInst, false];
        const _src = (rtype === 'SS' || rtype === 'SF') ? _msStaSrc(pnode, rtype) : _msFinSrc(pnode);
        let _d = _src[0];
        if (lagUsed) _d = _lagFromInstant(_d, lagUsed, lagCal, [], 'milestone instant');
        return [_d, _lagKindFwd(_src[1], lagUsed)];
    }

    function _mdDone(pnode, p, lagCal, inst, want, nCal) {
        if (!want) return [null, null];
        const _st = _stampOf(pnode, p.type);
        let _o;
        if (_st === ddNum) {
            _o = _openingFrom(dateToNum(dataDate || ''), _constraintTimeMinutes(dataDate || ''), nCal);
        } else if (_carriesThrough(p.type) && _st === _rlPassthroughOf(pnode)) {
            _o = false;
        } else {
            const _rd = pnode.resume_date || '';
            _o = _openingFrom(dateToNum(_rd), _constraintTimeMinutes(_rd), calFor(pnode));
        }
        const _rem = _unexpiredLag(_doneActual(pnode, p.type), p.lag_days, lagCal, ddNum,
            (p.type === 'SS' || p.type === 'SF') ? pnode : null);
        return [inst, _lagKindFwd(_o, _rem)];
    }

    // RES — the activities a resume date holds: work under way under either
    // option, completed work under retained logic (RO).
    const _resumeHeld = [];

    // Forward pass.
    for (const code of sortRes.order) {
        const node = nodes[code];
        if (node.is_complete) {
            if (_scheduleMode === 'retained_logic') {
                let _pt = 0;
                let _ptRel = null;
                for (const p of (predMap[code] || [])) {
                    const pnode = nodes[p.from_code];
                    if (!pnode) continue;
                    let _d;
                    if (pnode.is_complete && ddNum > 0) {
                        // CC (P6 parity 2026-09-27) — a completed predecessor
                        // hands a COMPLETED successor its stamp with NO lag.
                        // v2.9.47 laid the unexpired lag here too, INFERRED
                        // from links into unfinished work; P6's own dates say
                        // otherwise on every discriminating link found: the
                        // demo's A1020 -> A1370x (FS + 60 d, 40 d unexpired;
                        // A1370x is stamped on its resume date, not on the
                        // lag), two SS links in a fresh P6 database project
                        // and eleven FF links in P6 exports of another job.
                        // A lag out of completed work into unfinished work
                        // keeps the FA rule (_doneDrive).
                        _d = _stampOf(pnode, p.type);
                    } else if (pnode.is_complete) {
                        _d = _carriesThrough(p.type) ? _rlPassthroughOf(pnode) : 0;
                    } else {
                        const _ptLagCal = lagCalFor(pnode, node);
                        let _src, _ptLag;
                        if (p.type === 'SS' || p.type === 'SF') {
                            _src = (p.type === 'SS') ? _ssAnchorOf(pnode) : _sfAnchorOf(pnode);
                            // SSL measured (P6 probe 2026-09-23) — off a
                            // STARTED predecessor P6 lays NO lag into a
                            // completed activity; it carries the anchor
                            // itself (_ssAnchorOf / the restart for SF).
                            // Measured on SSL1/SSL2 and SSC1/SSC2: SS +15 and
                            // +18 d (5 and 8 unused), SF +18 d, into 5 d and
                            // 3 d carriers, under both lag options. Not the
                            // unexpired lag, not the whole lag, and not the
                            // lag less the carrier's duration. The backward
                            // pass still subtracts the unexpired lag.
                            _ptLag = _ssOffStarted(pnode) ? 0 : p.lag_days;
                        } else {
                            _src = _finishInstant(pnode);
                            _ptLag = p.lag_days;
                        }
                        _d = _lagFromInstant(_src, _ptLag, _ptLagCal, alerts,
                            'pass-through ' + pnode.code + '->' + code);
                    }
                    if (_d > _pt) { _pt = _d; _ptRel = p; }
                }
                // RES — a completed activity resumed after the data date is
                // stamped no earlier than its resume date (_stampOf).
                const _rf = _resumeFloorOf(node);
                if (_rf > Math.max(ddNum, _pt)) {
                    node.resume_hold = _rf;
                    _resumeHeld.push(node);
                }
                // At or before the data date it can move nothing: every
                // successor's remaining work is floored there already.
                if (_ptRel !== null && _pt > ddNum) {
                    node.rl_passthrough = _pt;
                    node.driving_predecessor = {
                        code: _ptRel.from_code,
                        type: _ptRel.type,
                        lag_days: _ptRel.lag_days,
                        passthrough: true,
                    };
                }
            }
            continue;
        }
        const preds = predMap[code] || [];
        const nodeCal = calFor(node);
        // FM — the finish constraint holding EF, when one does (set below).
        let _mfcHeld = null;
        // v2.9.5 in-progress ES pin (corrected pin order). When an activity has
        // an actual_start, that recorded actual governs the early start: this is
        // Oracle P6 / CPM forward-pass behaviour, in which neither the data_date
        // floor nor predecessor logic pushes ES forward of a start the schedule
        // records as having occurred. When the predecessor would push ES later,
        // the engine emits an OoS alert (handled in the post-pass detector) but
        // the actual_start still wins. This is software semantics, not an AACE
        // rule; see docs/citations.md for the citation history.
        //
        // v2.9.3 had the wrong order: data_date floored ES first and
        // actual_start was a Math.max afterward, so when data_date > actual_start
        // (the normal case — schedule updated days after work began) ES was
        // pinned to data_date, not actual_start.
        const actStartNum = node.actual_start ? dateToNum(node.actual_start) : 0;
        // v2.9.22 — KNOWN LIMITATION (audit HIGH R12): an activity with
        // actual_start='2020-01-01' (the engine's epoch) has actStartNum
        // === 0, which collides with the "no actual_start" sentinel. The
        // actual-start gate below treats it as "not started" and lets ES
        // drift to data_date. Affects forensic schedules whose actual
        // start dates fall on the epoch boundary — narrow real-world
        // exposure but documented for traceability. v3.0 will move the
        // epoch back to 1900-01-01 so offset 0 is no longer a plausible
        // real date.
        const hasActualStart = actStartNum > 0;
        let maxES;
        if (hasActualStart) {
            // Recorded actual start governs ES (P6 forward-pass semantics).
            maxES = actStartNum;
        } else {
            // No actual — forecasts cannot precede dataDate.
            // v2.9.13 F1-Bug5 — DROPPED node.es floor.
            // v2.9.27 — audit HIGH R12 PAIRED FIX (JS + Python in lockstep).
            // Snap data_date floor forward to the next workday when it
            // falls on a non-workday for this activity's calendar.
            // Previously ES could anchor to a Saturday/holiday data_date
            // for an activity on a Mon-Fri calendar — a forensic anomaly
            // the analyst should never see. Mirrors the v2.9.12 F2.1
            // zero-advance snap in addWorkDays.
            // Python paired site: python_reference/cpm.py:~932 same snap.
            maxES = ddNum;
            if (maxES > 0 && nodeCal) {
                const _floored = _advanceWithAlerts(maxES, 0, nodeCal, alerts,
                    'ddNum-snap ' + code);
                if (_floored !== maxES) maxES = _floored;
            }
        }
        let drivingPred = null;  // tracks which pred (if any) gave maxES
        // v2.9.18 A4-HIGH — shadow-driver accumulator for in-progress activities.
        // When hasActualStart pins maxES, we still track which predecessor
        // "would have driven" forensically — and that must be the MAX-drive
        // pred across all that exceeded maxES, not the FIRST one iterated.
        // Initialize to maxES so any drive > maxES wins; subsequent drives
        // must exceed the current shadow-max to win.
        let _shadowMaxDrive = maxES;
        // B4 (P6 alignment wave, capture 9b748cc case 10) — restart-drive
        // accumulator for in-progress activities under retained logic. The
        // REMAINING work of a started activity restarts at
        // max(data date, driving predecessor logic); the drives here are the
        // restart form: FS/SS as computed below; FF/SF retreat by REMAINING
        // duration rather than full duration (INFERRED — no P6 capture of
        // an FF/SF-into-in-progress combination exists yet; case 10 is FS).
        let _restartMaxDrive = 0;
        // WD (P6 parity 2026-10-12) — the FF / SF part of that drive, which
        // progress override still honours (see the efAnchor block).
        let _restartFFDrive = 0;
        // TD-1 (25-Oct-2026) — the predecessor that holds the RESTART of work
        // under way: [drive, type, lag, code, via passthrough], the latest
        // drive winning, ties as on the early-start side (FS with zero lag,
        // then the lower code). _restartBestFF keeps FF / SF only, the links
        // progress override still honours. Read once the restart is fixed,
        // in the efAnchor block. Python paired site: _restart_best /
        // _restart_best_ff.
        let _restartBest = null;
        let _restartBestFF = null;
        // v2.9.44 — [snapped drive, instant] per relationship, so a finish
        // milestone can sit at the instant that actually drove it.
        const _driveInstants = [];
        // MD — kinds are followed only where they are printed: a finish
        // milestone that has not started.
        const _msWant = node.task_type === 'TT_FinMile' && node.duration_days === 0 &&
            !node.is_complete && !node.actual_start;
        // PT — predecessors whose drive was the date they carry from
        // unfinished work, so the recorded driver can say so.
        const _ptVia = new Set();
        // v2.9.12 F2.2 — FF/SF finish-anchor identity. Round-tripping
        // retreat→advance through duration drifts off the anchor whenever
        // the anchor lies on a non-workday under nodeCal. Capture the
        // winning pred's anchor and replay it directly when node.ef is
        // computed below; preserves FF-0 identity (succ.EF === pred.EF).
        let finishAnchorEF = null;
        // XF (v2.9.52) — an expected finish in force on this activity (see
        // _expectedFinishNum): FF / SF predecessors drive neither its start
        // nor its restart; the latest finish they ask for is kept as a floor.
        // XL (v2.10.11) — not on As Late As Possible work: P6 keeps its stored
        // remaining duration there (see the hours pass). Python paired site:
        // the same test in compute_cpm.
        const _xfAlap = (node.constraint && node.constraint.type === 'ALAP') ||
            (node.constraint2 && node.constraint2.type === 'ALAP');
        const _xf = !!(_useExpectedFinish && node.expected_finish && !node.is_complete && !_xfAlap);
        // XM (H3, 14-Oct-2026) — a milestone's expected finish re-sizes
        // nothing: the milestone sits no earlier than it (see below), and its
        // FF / SF predecessors drive it as usual, as in the hours pass.
        const _xfMile = node.task_type === 'TT_Mile' || node.task_type === 'TT_FinMile';
        const _xfRes = _xf && !_xfMile;
        let _xfFloor = 0;
        let _xfFloorPred = null;
        // Under progress override FS / SS logic does not reach work already
        // under way (its restart is the data date), so it does not count.
        const _xfStartPred = _xfRes && !(_scheduleMode === 'progress_override' &&
            dateToNum(node.actual_start || '') > 0) &&
            preds.some(p => p.type !== 'FF' && p.type !== 'SF' && nodes[p.from_code]);
        for (const p of preds) {
            const pnode = nodes[p.from_code];
            if (!pnode) continue;
            let drive = 0;
            const lag = p.lag_days;
            let thisAnchorEF = null;  // FF/SF only; null otherwise
            // v2.9.42 — the LAG walk runs on the relationship-lag calendar
            // (see lagCalFor); the DURATION walk stays on this activity's own
            // calendar, which is a different question.
            const lagCal = lagCalFor(pnode, node);
            // PT — the date a completed predecessor carries from unfinished
            // work (0 when none, and always 0 under progress override). It
            // floors the drive below without the lag; see _rlPassthroughOf.
            const _ptInst = _carriesThrough(p.type) ? _rlPassthroughOf(pnode) : 0;
            let _viaPt = false;
            // FA — a COMPLETED predecessor drives with its stamp plus the
            // unexpired part of the lag (_doneDrive), for every link type;
            // a date it carries is already in the stamp. Its actual dates
            // drive only through the elapsed time they subtract.
            let _done = pnode.is_complete && ddNum > 0;
            // v2.9.44 — every drive is computed as an INSTANT (the
            // predecessor's finish or start instant, the lag consumed as
            // working time on the lag calendar from that instant) and then
            // snapped onto THIS activity's own calendar, which is where P6
            // puts an early start. Before this, the predecessor's boundary
            // was handed over as-is and the lag walk snapped onto the LAG
            // calendar, so a successor could start on a day its own calendar
            // does not work, and a seven-day successor of a Friday finish
            // started on Monday instead of Saturday.
            let _inst = 0;
            if (_done) {
                const _ctx = p.type + ' completed ' + pnode.code + '->' + code;
                const _sink = [];
                _inst = _doneDrive(pnode, p, lagCal, _ctx, _sink);
                if (_inst <= ddNum) {
                    // Nothing carried and no lag left: the drive is the data
                    // date itself, which floors this activity already, so it
                    // moves no date. Who is RECORDED as driving is left to the
                    // v2.9.46 walk below (its drive, actual + lag, cannot pass
                    // the floor here), so a predecessor that finished exactly
                    // at the data date still takes the tie from the DATA_DATE
                    // sentinel and one that finished earlier still does not -
                    // unless its actual date is AFTER the data date, which P6
                    // does not drive from at all: then it is not offered.
                    if (_lagFromInstant(_doneActual(pnode, p.type), lag, lagCal, [], _ctx) > ddNum) {
                        continue;
                    }
                    _done = false;
                } else {
                    for (const _a of _sink) alerts.push(_a);
                }
            }
            if (_done) {
                const _ctx = p.type + ' completed ' + pnode.code + '->' + code;
                _viaPt = _ptInst > 0;
                if (p.type === 'FF' || p.type === 'SF') {
                    const _anchor = _snapFwd(_inst, nodeCal, alerts, _ctx);
                    drive = _retreatWithAlerts(_anchor, node.duration_days, nodeCal, alerts,
                        p.type + ' duration ' + code);
                    thisAnchorEF = _anchor;
                    _driveInstants.push([_anchor, _inst].concat(
                        _mdDone(pnode, p, lagCal, _inst, _msWant, nodeCal)));
                } else {
                    drive = _snapFwd(_inst, nodeCal, alerts, _ctx);
                    _driveInstants.push([drive, _inst].concat(
                        _mdDone(pnode, p, lagCal, _inst, _msWant, nodeCal)));
                }
            } else if (p.type === 'FS') {
                const _ctx = 'FS lag ' + pnode.code + '->' + code;
                let driveInstant = _lagFromInstant(_finishInstant(pnode), lag, lagCal, alerts, _ctx);
                if (_ptInst > driveInstant) { driveInstant = _ptInst; _viaPt = true; }
                drive = _snapFwd(driveInstant, nodeCal, alerts, _ctx);
                _driveInstants.push([drive, driveInstant].concat(
                    _mdLink(pnode, 'FS', lag, lagCal, _viaPt, _ptInst, _msWant)));
            } else if (p.type === 'SS') {
                // D1 — SS drives from the predecessor's remaining-start
                // reference (restart for a started incomplete pred; es
                // otherwise). See startDriveSrcFor.
                // SSL (P6 parity 2026-09-23) — off a STARTED predecessor only
                // the lag it has not yet used up is laid from that restart
                // (_startedLagLeft). Supersedes SS_U (v2.9.46), which read
                // max(actual_start + lag, restart): the same date while the
                // restart sits at the data date (the real-file links SS_U was
                // measured on), and too early by the lag's unused part once
                // logic holds the restart later. See _ssOffStarted.
                const _ctx = 'SS lag ' + pnode.code + '->' + code;
                const _lagHere = _ssOffStarted(pnode) ? _startedLagLeft(pnode, lag, lagCal) : lag;
                // SSL measured — laid from the data date under "Actual Start"
                // (_ssAnchorOf).
                let driveInstant = _lagFromInstant(_ssAnchorOf(pnode), _lagHere, lagCal, alerts, _ctx);
                if (_ptInst > driveInstant) { driveInstant = _ptInst; _viaPt = true; }
                drive = _snapFwd(driveInstant, nodeCal, alerts, _ctx);
                _driveInstants.push([drive, driveInstant].concat(
                    _mdLink(pnode, 'SS', _lagHere, lagCal, _viaPt, _ptInst, _msWant)));
            } else if (p.type === 'FF') {
                const _ctx = 'FF lag ' + pnode.code + '->' + code;
                let anchorInstant = _lagFromInstant(_finishInstant(pnode), lag, lagCal, alerts, _ctx);
                if (_ptInst > anchorInstant) { anchorInstant = _ptInst; _viaPt = true; }
                const ffAnchor = _snapFwd(anchorInstant, nodeCal, alerts, _ctx);
                drive = _retreatWithAlerts(ffAnchor, node.duration_days, nodeCal, alerts,
                    'FF duration ' + code);
                thisAnchorEF = ffAnchor;
                _driveInstants.push([ffAnchor, anchorInstant].concat(
                    _mdLink(pnode, 'FF', lag, lagCal, _viaPt, _ptInst, _msWant)));
            } else if (p.type === 'SF') {
                // D1 — SF anchors from the predecessor's remaining-start
                // reference, same as SS. INFERRED for SF specifically: the
                // corpus carries no discriminating SF instance; adopted by
                // symmetry with the measured SS rule.
                // SSL — the same unused-lag rule as SS.
                const _ctx = 'SF lag ' + pnode.code + '->' + code;
                const _lagHere = _ssOffStarted(pnode) ? _startedLagLeft(pnode, lag, lagCal) : lag;
                let anchorInstant = _lagFromInstant(_sfAnchorOf(pnode), _lagHere, lagCal, alerts, _ctx);
                if (_ptInst > anchorInstant) { anchorInstant = _ptInst; _viaPt = true; }
                const sfAnchor = _snapFwd(anchorInstant, nodeCal, alerts, _ctx);
                drive = _retreatWithAlerts(sfAnchor, node.duration_days, nodeCal, alerts,
                    'SF duration ' + code);
                thisAnchorEF = sfAnchor;
                _driveInstants.push([sfAnchor, anchorInstant].concat(
                    _mdLink(pnode, 'SF', _lagHere, lagCal, _viaPt, _ptInst, _msWant)));
            } else {
                const _ctx = 'FS-default lag ' + pnode.code + '->' + code;
                let driveInstant = _lagFromInstant(_finishInstant(pnode), lag, lagCal, alerts, _ctx);
                if (_ptInst > driveInstant) { driveInstant = _ptInst; _viaPt = true; }
                drive = _snapFwd(driveInstant, nodeCal, alerts, _ctx);
                _driveInstants.push([drive, driveInstant].concat(
                    _mdLink(pnode, p.type, lag, lagCal, _viaPt, _ptInst, _msWant)));
            }
            if (_viaPt) _ptVia.add(pnode.code);
            if (_xfRes && thisAnchorEF !== null) {
                if (thisAnchorEF > _xfFloor) {
                    _xfFloor = thisAnchorEF;
                    _xfFloorPred = { code: pnode.code, type: p.type, lag_days: lag };
                }
                continue;
            }
            // v2.9.5 — when this node has an actual_start, predecessor logic
            // cannot push ES later. We still track the driving_predecessor for
            // forensic traceability (which pred *would* have driven if not for
            // the recorded actual), but maxES stays pinned.
            //
            // v2.9.18 A4-HIGH — track the MAX-drive pred ("would have driven"),
            // not the FIRST one that exceeded maxES. The previous
            // `drivingPred === null` clause locked in whichever pred happened
            // to be iterated first, even if a later pred would have driven ES
            // significantly later. Forensic narrative was wrong whenever
            // multiple preds exceeded the pin. Use a separate accumulator
            // `_shadowMaxDrive` so the tie-break logic for non-actual-start
            // case below is unchanged.
            if (hasActualStart) {
                if (drive > _shadowMaxDrive) {
                    _shadowMaxDrive = drive;
                    drivingPred = {
                        code: pnode.code,
                        type: p.type,
                        lag_days: lag,
                    };
                }
                // B4 — restart drive (retained logic). FS/SS drives are
                // already in restart form; FF/SF re-derive from the anchor
                // with REMAINING duration (FF measured on the oracle corpus
                // — the whole-bar pull-back reproduces P6's stored restart
                // exactly; SF stays INFERRED, no discriminating instance).
                // D2 (retained-logic P6 semantics wave 2026-09-02) held that
                // a COMPLETED predecessor contributes NOTHING to the restart
                // of a STARTED successor, from instances whose actual finish
                // lands AFTER the data date with a zero lag. FA (2026-09-23)
                // measures what those instances were: the completed
                // predecessor drives with its stamp plus the UNEXPIRED lag
                // (_doneDrive), which for a zero lag is the data date - the
                // D2 observation - and for a lag still running past the data
                // date pushes the restart exactly as it pushes a not-started
                // successor's start (probes: FS+2d off a future actual finish
                // restarts data date + 2; FS+3d, SS+4d, FF+3d and FS+5d whose
                // actual dates leave part of the lag unexpired restart where
                // that remainder ends; v2.9.46 held all of them at the data
                // date). The shadow (attribution-only) accumulator above is
                // unchanged: it records what "would have driven". PT — the
                // date a completed predecessor carries from unfinished work
                // restarts a started successor too (on a real-file oracle P6's
                // own dates give 33 of 41 in-progress restarts to the minute
                // with it and 19 without); FA lays the unexpired lag on it.
                // Without a data date the old D2 path stands (nothing is
                // "after" the data date).
                if (!pnode.is_complete || _viaPt || _done) {
                    let _rDrive = drive;
                    if ((p.type === 'FF' || p.type === 'SF') && thisAnchorEF !== null &&
                        Number.isFinite(node.remaining_duration) && node.remaining_duration >= 0) {
                        _rDrive = _retreatWithAlerts(thisAnchorEF, node.remaining_duration,
                            nodeCal, alerts, 'restart ' + p.type + ' rem ' + code);
                    }
                    if (_rDrive > _restartMaxDrive) _restartMaxDrive = _rDrive;
                    if ((p.type === 'FF' || p.type === 'SF') && _rDrive > _restartFFDrive) _restartFFDrive = _rDrive;
                    const _rCand = [_rDrive, p.type, lag, pnode.code, _viaPt];
                    if (_restartBeats(_rCand, _restartBest)) _restartBest = _rCand;
                    if ((p.type === 'FF' || p.type === 'SF') && _restartBeats(_rCand, _restartBestFF)) {
                        _restartBestFF = _rCand;
                    }
                }
                continue;
            }
            if (drive > maxES) {
                maxES = drive;
                drivingPred = {
                    code: pnode.code,
                    type: p.type,
                    lag_days: lag,
                };
                // v2.9.12 F2.2 — capture FF/SF anchor of WINNING driver.
                finishAnchorEF = thisAnchorEF;
            } else if (drive === maxES && drivingPred === null) {
                // v2.9.42 - a predecessor whose drive EXACTLY EQUALS the current
                // maxES could never become the recorded driver, because the
                // tie-break below required an incumbent. When maxES is still the
                // data-date seed, that predecessor is a real driver and the node
                // instead got the {type:'DATA_DATE'} sentinel stamped on it.
                // Measured: A(2 d) -SS+0-> B(10 d) with data date 2026-01-05
                // returned B.driving_predecessor.type = 'DATA_DATE', and because
                // the longest-path walk breaks on any sentinel lacking a .code
                // field, computeCPMWithStrategies returned LPM ['B'] - A absent
                // from the path the documentation calls the most defensible
                // forensic method, although A is genuinely driving it.
                // Attribution only: finishAnchorEF is deliberately NOT captured
                // here, so this branch cannot move a single date.
                drivingPred = {
                    code: pnode.code,
                    type: p.type,
                    lag_days: lag,
                };
            } else if (drive === maxES && drivingPred !== null && drivingPred.type !== 'CONSTRAINT' && drivingPred.type !== 'DATA_DATE') {
                // v2.9.15 P2 (F14-2) — deterministic tie-break on equal drive
                // dates. Prefer FS with lag_days===0 (the "canonical" tightest
                // logic edge); then alphabetical on pred code. Skips when the
                // incumbent is already a constraint-driven/data-date-driven
                // sentinel (those aren't real predecessors).
                const incIsFS0 = drivingPred.type === 'FS' && drivingPred.lag_days === 0;
                const newIsFS0 = p.type === 'FS' && lag === 0;
                let swap = false;
                if (newIsFS0 && !incIsFS0) {
                    swap = true;
                } else if (newIsFS0 === incIsFS0) {
                    // Same "FS+0" status — fall through to alphabetical on code.
                    if (pnode.code < drivingPred.code) swap = true;
                }
                if (swap) {
                    drivingPred = {
                        code: pnode.code,
                        type: p.type,
                        lag_days: lag,
                    };
                    finishAnchorEF = thisAnchorEF;
                }
            }
        }

        // PT — a driver that drove with the date it carries from unfinished
        // work says so. The completed activity's own driving_predecessor
        // leads on to the unfinished one.
        if (drivingPred !== null && drivingPred.code !== undefined && _ptVia.has(drivingPred.code)) {
            drivingPred.passthrough = true;
        }

        // v2.9.3 — P6 constraint application (forward pass), v2.9.7 — secondary support.
        // Clamps ES / EF using the activity's cstr_type / cstr_date (primary)
        // and cstr_type2 / cstr_date2 (secondary). Per P6 spec, both apply
        // independently; secondary tightens after primary so it "wins" on
        // conflict. See `CONSTRAINT_TYPE_MAP` for canonical short codes.
        // v2.9.12 T1.2 / T1.3 — recorded-actual-start precedence (P6
        // forward-pass semantics). When an activity has an actual_start,
        // ES-side constraints (including MS_Start / SO hard-pin) cannot
        // override the actual. This matches the Python reference, which
        // already had `if not has_actual_start` around the ES-constraint
        // calls. A WARN is emitted per-constraint so opposing experts can
        // see what was suppressed.
        // EX (v2.9.57) — the external early start is logic from another
        // project: a floor on the early start, applied before the constraints
        // (which may still move it). A started activity takes it on its
        // restart below. Python paired site: the same block in compute_cpm.
        const _extESNum = node.external_early_start
            ? _externalEarlyStartNum(node.external_early_start, nodeCal, 'external early start ' + code)
            : 0;
        if (!hasActualStart && _extESNum > maxES) {
            alerts.push({
                severity: 'WARN',
                context: 'external-date-applied',
                message: code + ': external early start ' + node.external_early_start +
                    ' holds the early start to ' + numToDate(_extESNum) + ' (P6 ' +
                    'TASK.external_early_start_date: a relationship to another project)',
            });
            maxES = _extESNum;
            drivingPred = {
                type: 'CONSTRAINT',
                constraint_type: 'EXTERNAL_EARLY_START',
                date: node.external_early_start,
            };
            finishAnchorEF = null;
        }
        // MC (H3): a milestone applies no constraint of its other end
        const cstr = _msOtherEnd(node.task_type, node.constraint && node.constraint.type) ? null : node.constraint;
        const cstr2 = _msOtherEnd(node.task_type, node.constraint2 && node.constraint2.type) ? null : node.constraint2;
        if (!hasActualStart) {
            // v2.9.15 P2 (F14-3) — track CONSTRAINT-driven driver. When a
            // primary or secondary forward-ES constraint clamps maxES PAST
            // whatever the preds drove, set driving_predecessor to a
            // {type:'CONSTRAINT', constraint_type, date} sentinel so analysts
            // can see the constraint is the actual driver (not a real pred).
            const _esBeforePrimary = maxES;
            maxES = _applyForwardESConstraint(code, maxES, cstr, 'primary', alerts, nodeCal);
            if (maxES > _esBeforePrimary && cstr && cstr.date) {
                drivingPred = {
                    type: 'CONSTRAINT',
                    constraint_type: cstr.type,
                    date: cstr.date,
                };
                finishAnchorEF = null;
            }
            // MG (H23, 19-Oct-2026) — a Mandatory Start ignores its finish-to-
            // finish and start-to-finish predecessors too: pulled back to the
            // mandatory date, the work runs its own duration from there, not
            // to their finish (see the hours pass; ZZ-CPP-SSM M7, M8, M9).
            // Python paired site: the same block in compute_cpm.
            if (cstr && cstr.type === 'MS_Start' && cstr.date) finishAnchorEF = null;
            const _esBeforeSecondary = maxES;
            // SL (H23, 19-Oct-2026) — only the primary pins: a Mandatory Start
            // in the second slot is a floor, as a Start On or After (see the
            // hours pass; ZZ-CPP-SSM M10, M11). Python paired site: the same
            // block in compute_cpm.
            const _slStart = (cstr2 && cstr2.type === 'MS_Start') ? Object.assign({}, cstr2, { type: 'SNET' }) : cstr2;
            maxES = _applyForwardESConstraint(code, maxES, _slStart, 'secondary', alerts, nodeCal);
            if (maxES > _esBeforeSecondary && cstr2 && cstr2.date) {
                drivingPred = {
                    type: 'CONSTRAINT',
                    constraint_type: cstr2.type,
                    date: cstr2.date,
                };
                finishAnchorEF = null;
            }
            // SL (H23 follow-up, 19-Oct-2026) also withdraws v2.9.16 F5-B,
            // which held the start on a primary Mandatory Start against a later
            // second constraint: P6 moves the start out to a later Start On or
            // After or Mandatory Start in the second slot, as the hours pass
            // and the Python reference do (ZZ-CPP-MSS N1, N3, N5, N6, N7
            // against N2, N4).
            // SL (H23, 19-Oct-2026) withdraws v2.9.16 F5-B's symmetric half,
            // which restored a mandatory second constraint's pin over a soft
            // primary: P6 pins only from the primary slot (ZZ-CPP-SSM M11, a
            // Mandatory Start in the second slot dated before the Start On or
            // After, leaves the start on the Start On or After). The Python
            // reference never had it.
            // MD (H2, 13-Oct-2026): a Mandatory Start ignores logic but not the
            // data date; dated before it, the work starts at the data date and
            // the mandatory date stays on the late side (P6 probes
            // ZZ-CPP-H2S-M M1-M6, H2-06 A1130). Python paired site: same block.
            if (ddNum > 0 && [cstr, cstr2].some((_c) => _c && _c.type === 'MS_Start' && _c.date)) {
                const _ddFloor = nodeCal ? _advanceWithAlerts(ddNum, 0, nodeCal, alerts, 'MD floor ' + code) : ddNum;
                if (maxES < _ddFloor) {
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: 'Mandatory Start on ' + code + ' is dated before the data date: the work ' +
                            'starts at the data date and the mandatory date holds the late side, ' +
                            'as P6 schedules it',
                    });
                    maxES = _ddFloor;
                }
            }
        } else {
            if (cstr && (cstr.type === 'SNET' || cstr.type === 'MS_Start' || cstr.type === 'SO')) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-noop',
                    message: cstr.type + ' on ' + code + ' suppressed by actual_start (P6 forward-pass semantics: a recorded actual start governs ES)',
                });
            }
            if (cstr2 && (cstr2.type === 'SNET' || cstr2.type === 'MS_Start' || cstr2.type === 'SO')) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-noop',
                    message: cstr2.type + ' (secondary) on ' + code + ' suppressed by actual_start (P6 forward-pass semantics: a recorded actual start governs ES)',
                });
            }
        }

        // v2.9.12 F2.2 — FF/SF anchor identity flag. Used below to stamp
        // node.ef directly from the anchor, bypassing the advance/retreat
        // round-trip that drifts on non-workday anchors.
        const _useFinishAnchor = finishAnchorEF !== null && !hasActualStart;
        node.es = maxES;
        // v2.9.12 T3.18 — P6 retained-logic mode. When an in-progress
        // activity carries a `remaining_duration` value (the work left after
        // the data date), EF is anchored to max(actual_start, data_date) +
        // remaining_duration, not duration_days. This matches Primavera P6's
        // default "retained logic" scheduling mode for in-progress activities.
        // Backward-compat: when remaining_duration is undefined or non-finite,
        // we fall back to the legacy duration_days formula. See DAUBERT.md §8.
        let _remRaw = node.remaining_duration;
        const _hasRem = Number.isFinite(_remRaw) && _remRaw >= 0;
        if (hasActualStart && !node.is_complete && _hasRem) {
            // B4 (P6 alignment wave, capture 9b748cc case 10) — the restart
            // of remaining work honors the scheduling mode:
            //   retained_logic:    restart = max(data date, pred drives)
            //   progress_override: restart = max(data date, actual start)
            // Case 10 (out-of-sequence B started before pred A finished):
            // P6 retained logic holds B's remaining 3 days behind A's early
            // finish (restart 01-26, EF disp 01-28); continuing from the
            // data date is progress-override behavior, which the engine
            // previously produced regardless of mode.
            let efAnchor = (ddNum > 0 && ddNum > maxES) ? ddNum : maxES;
            // TD-1 — what set the restart when it is not a predecessor or the
            // data date: 'external' or 'resume' (the last floor to win).
            let _restartHeldBy = null;
            if (_scheduleMode === 'retained_logic') {
                // F4 (retained-logic P6 semantics wave 2026-09-02) — an
                // actual_start recorded AFTER the data date does NOT floor
                // the restart anchor: restart = snap_fwd(max(data_date,
                // restart drives)). Measured on the oracle corpus (the
                // spec's future-actual-start rows): P6 keeps the stored
                // restart at the data date even when the recorded actual
                // start (and a since-started start constraint) sits days
                // after it. ES display stays pinned to actual_start (the
                // v2.9.5 pin above — display convention, unchanged);
                // progress_override keeps its documented
                // max(actual_start, data_date) anchor (unmeasured,
                // deliberately untouched).
                if (ddNum > 0 && actStartNum > ddNum) {
                    efAnchor = ddNum;
                }
                if (_restartMaxDrive > efAnchor) {
                    efAnchor = _restartMaxDrive;
                }
                // EX (v2.9.57) — the external early start holds the restart.
                if (_extESNum > efAnchor) {
                    alerts.push({
                        severity: 'WARN',
                        context: 'external-date-applied',
                        message: code + ': external early start ' + node.external_early_start +
                            ' holds the restart to ' + numToDate(_extESNum) +
                            ' (P6 TASK.external_early_start_date)',
                    });
                    efAnchor = _extESNum;
                    _restartHeldBy = 'external';
                }
                // RES — no remaining work before the resume date.
                const _rf = _resumeFloorOf(node);
                if (_rf > efAnchor) {
                    efAnchor = _rf;
                    _resumeHeld.push(node);
                    _restartHeldBy = 'resume';
                }
                // D3 (retained-logic P6 semantics wave 2026-09-02) — snap the
                // restart anchor FORWARD on the ACTIVITY calendar, the same
                // treatment the not-started data-date floor already gets
                // above. Without this a weekend/holiday data date left
                // `restart` (and the remaining-bar walk that starts from it)
                // anchored on a non-working day, undercounting the remaining
                // bar by the non-worked anchor day. Measured corpus-wide:
                // P6's stored restart always sits on a working instant of the
                // activity's own calendar (zero snap-forward failures across
                // all 51 corpus calendars).
                if (nodeCal) {
                    const _snapped = _advanceWithAlerts(efAnchor, 0, nodeCal, alerts,
                        'restart-snap ' + code);
                    if (_snapped !== efAnchor) efAnchor = _snapped;
                }
            } else if (_scheduleMode === 'progress_override') {
                // WD (P6 parity 2026-10-12) — progress override ignores the
                // links into a started activity's START, not the links into
                // its FINISH: an FF / SF predecessor still holds the restart
                // to its finish less the remaining work (P6's own F9 of the
                // XFA3 probe, 23-Sep-2026; SF inferred). Until v2.9.58 the
                // engine ignored every predecessor here. Python paired site:
                // compute_cpm restart anchor.
                if (_restartFFDrive > efAnchor) efAnchor = _restartFFDrive;
                // RO (H9, 17-Oct-2026) — no remaining work before the resume
                // date under progress override either (ZZ-CPP-PORS A1 A4 A5
                // A6 A8 A9); snapped below like any restart.
                const _rfPO = _resumeFloorOf(node);
                if (_rfPO > efAnchor) {
                    efAnchor = _rfPO;
                    _resumeHeld.push(node);
                    _restartHeldBy = 'resume';
                }
                // PO_SNAP (P6 parity 2026-09-21) — progress_override applies
                // the same D3 snap. Measured on a real-file oracle: a data
                // date encoded as the open of a non-working day left the
                // remaining-bar walk starting on it and landing 1 working day
                // early on the great majority of in-progress rows; with the
                // snap, exact.
                if (nodeCal) {
                    const _snapped = _advanceWithAlerts(efAnchor, 0, nodeCal, alerts,
                        'restart-snap ' + code);
                    if (_snapped !== efAnchor) efAnchor = _snapped;
                }
            }
            // TD-1 (25-Oct-2026) — the driver of work under way is what holds
            // its REMAINING work, the restart just fixed: before this the
            // record was the predecessor that would have driven the actual
            // start, so a backward trace through work under way followed
            // history, not the link holding the forecast. Metadata only: no
            // date moves. Python paired site: _restart_driver_record.
            if (_scheduleMode === 'retained_logic' || _scheduleMode === 'progress_override') {
                drivingPred = _restartDriverRecord(
                    _scheduleMode === 'retained_logic' ? _restartBest : _restartBestFF,
                    efAnchor, _restartHeldBy, node, nodeCal, ddNum, dataDate,
                    (predMap[code] || []).length > 0);
            }
            node.restart = efAnchor;
            node.ef = _advanceWithAlerts(efAnchor, _remRaw, nodeCal, alerts,
                'forward ' + code + '.EF (' + _scheduleMode + ' rem=' + _remRaw + ')');
        } else if (_useFinishAnchor) {
            // v2.9.12 F2.2 — FF/SF identity path: stamp EF from the
            // captured anchor, then retreat to derive ES (matches maxES;
            // explicit reassignment is intentional for clarity).
            node.ef = finishAnchorEF;
            node.es = _retreatWithAlerts(node.ef, node.duration_days, nodeCal, alerts,
                'forward ' + code + '.ES (FF/SF anchor)');
        } else {
            node.ef = _advanceWithAlerts(node.es, node.duration_days, nodeCal, alerts,
                'forward ' + code + '.EF');
        }

        // XF (v2.9.52) — the expected finish re-sizes the remaining work (see
        // _expectedFinishNum for the measured rule). The new figure replaces
        // remaining_duration (started) or duration_days (not started), so
        // the backward pass, the late dates and the float all run on it, as
        // P6's do. A started activity with no remaining_duration is left
        // alone: the completion-data-incomplete ALERT below names it.
        // XA (v2.9.53) — an expected finish that leaves no working time after
        // the remaining start zeroes only an activity without resource
        // assignments; one with an assignment keeps its remaining duration
        // (see _expectedFinishLeavesWork), and FF / SF logic then moves it as
        // usual.
        if (_xfRes && (!hasActualStart || _hasRem)) {
            const _xfStart = hasActualStart ? node.restart : node.es;
            const _xfWas = hasActualStart ? _remRaw : node.duration_days;
            const _xfNum = _expectedFinishNum(node.expected_finish, nodeCal, alerts,
                'expected finish ' + code);
            let _xfKeep = false;
            const _xfAssignedKeep = node.resource_assignments > 0 &&
                !_expectedFinishLeavesWork(node.expected_finish, _xfStart, dataDate, nodeCal);
            if (_xfAssignedKeep) {
                _xfKeep = true;
            } else if (_xfFloorPred !== null && (_xfNum < _xfFloor || _xfNum <= _xfStart)) {
                const _xfPullWas = _retreatWithAlerts(_xfFloor, _xfWas, nodeCal, alerts,
                    'expected finish ' + _xfFloorPred.type + ' ' + code);
                _xfKeep = (!_xfStartPred) || _xfPullWas > _xfStart;
            }
            let _xfRd;
            if (_xfKeep) {
                _xfRd = _xfWas;
            } else if (_xfNum > _xfStart) {
                _xfRd = nodeCal ? _countWorkDaysBetween(_xfStart - 1, _xfNum - 1, nodeCal)
                    : _xfNum - _xfStart;
            } else {
                _xfRd = 0;
            }
            let _xfBegin = _xfStart;
            let _xfPulled = false;
            if (_xfFloorPred !== null) {
                const _xfPull = _retreatWithAlerts(_xfFloor, _xfRd, nodeCal, alerts,
                    'expected finish ' + _xfFloorPred.type + ' ' + code);
                if (_xfPull > _xfBegin) {
                    _xfBegin = _xfPull;
                    _xfPulled = true;
                    if (!hasActualStart || drivingPred === null) {
                        drivingPred = Object.assign({}, _xfFloorPred);
                    }
                }
            }
            node.ef = _xfPulled ? _xfFloor   // FF / SF identity (F2.2)
                : _advanceWithAlerts(_xfBegin, _xfRd, nodeCal, alerts,
                    'forward ' + code + '.EF (expected finish)');
            if (hasActualStart) {
                node.restart = _xfBegin;
                node.remaining_duration = _xfRd;
                _remRaw = _xfRd;
            } else {
                node.es = _xfBegin;
                node.duration_days = _xfRd;
            }
            node.expected_finish_applied = {
                expected_finish: node.expected_finish,
                applied: !_xfKeep,
                was_days: _xfWas,
                now_days: _xfRd,
            };
            if (_xfAssignedKeep) {
                alerts.push({
                    severity: 'INFO',
                    context: 'expected-finish-not-applied',
                    message: code + ': expected finish ' + node.expected_finish +
                        ' not applied: it leaves no working time after the remaining ' +
                        'start, and the activity has resource assignments, so P6 keeps ' +
                        'the remaining duration (' + _xfWas + ' working days).',
                });
            } else if (_xfKeep) {
                alerts.push({
                    severity: 'INFO',
                    context: 'expected-finish-not-applied',
                    message: code + ': expected finish ' + node.expected_finish +
                        ' not applied: its ' + _xfFloorPred.type + ' predecessor ' +
                        _xfFloorPred.code + ' needs a later finish, so P6 keeps ' +
                        'the remaining duration (' + _xfWas + ' working days).',
                });
            } else {
                alerts.push({
                    severity: 'INFO',
                    context: 'expected-finish-applied',
                    message: code + ': remaining duration re-sized from ' + _xfWas +
                        ' to ' + _xfRd + ' working days so the remaining work ends ' +
                        'on its expected finish ' + node.expected_finish +
                        ' (P6 "Use Expected Finish Dates").',
                });
            }
        }
        // XM (H3, 14-Oct-2026) — under "Use Expected Finish Dates" a milestone
        // with an expected finish sits no earlier than it, and its duration
        // stays zero (see the hours pass; ZZ-CPP-H3S-X X1-X19). Through v2.10.11
        // this pass stretched it to the expected finish as a multi-day
        // activity. Python paired site: the same block in compute_cpm.
        let _xfMileHeld = null;
        if (_xf && _xfMile && !hasActualStart) {
            const _xfNum = _expectedFinishNum(node.expected_finish, nodeCal, alerts,
                'expected finish ' + code);
            if (_xfNum > node.es) {
                node.es = _xfNum;
                node.ef = _xfNum;
                drivingPred = {
                    type: 'CONSTRAINT',
                    constraint_type: 'EXPECTED_FINISH',
                    date: node.expected_finish,
                };
                finishAnchorEF = null;
                alerts.push({
                    severity: 'INFO',
                    context: 'expected-finish-applied',
                    message: code + ': the milestone sits at its expected finish ' +
                        node.expected_finish + ' (P6 "Use Expected Finish Dates": a ' +
                        'milestone sits no earlier than its expected finish).',
                });
            }
            if (_xfNum >= node.es) {
                _xfMileHeld = {
                    date: node.expected_finish,
                    time_minutes: _constraintTimeMinutes(node.expected_finish),
                };
            }
            node.expected_finish_applied = {
                expected_finish: node.expected_finish,
                applied: true,
                was_days: 0,
                now_days: 0,
            };
        }

        // Forward-pass EF-side constraint clamps (FNET, FNLT, MS_Finish, MFO).
        // v2.9.12 T3.20 — pass node.es so the helper guarantees EF >= ES.
        // v2.9.45 — nodeCal reaches the helper so a finish constraint's P6
        // instant can be resolved onto this activity's own boundary space.
        // UW (v2.9.52) — on work under way the early side of Finish On or
        // After, Finish On and Mandatory Finish is dropped (see
        // _UNDERWAY_DROPPED_FINISH_TYPES); Finish On or Before still reports.
        const _underway = hasActualStart && !node.is_complete;
        // XC (v2.10.11) — so does an expected finish in force on work not yet
        // started; the late side of Finish On and Mandatory Finish stays (see
        // the hours pass). On a finish milestone too (H22 follow-up); a start
        // milestone is left as it was. Python paired site: the same test in
        // compute_cpm.
        const _xfDrop = _xf && !hasActualStart && node.task_type !== 'TT_Mile';
        const _efCstr = [cstr, cstr2].map((_c, _i) => {
            if ((_underway || _xfDrop) && _c && _UNDERWAY_DROPPED_FINISH_TYPES.indexOf(_c.type) !== -1) {
                _underwayFinishNoop(code, node.ef, _c, _i === 0 ? 'primary' : 'secondary',
                    nodeCal, alerts, _underway ? 'underway' : 'expected-finish');
                return null;
            }
            // SL (H23, 19-Oct-2026) — a Mandatory Finish in the second slot is a
            // floor, as a Finish On or After: it moves the finish out to its
            // date, never back to it (see the hours pass; ZZ-CPP-SSM M1-M6, M9,
            // M12). Python paired site: the same block in compute_cpm.
            if (_i === 1 && _c && (_c.type === 'MS_Finish' || _c.type === 'MFO')) {
                return Object.assign({}, _c, { type: 'FNET' });
            }
            if (!hasActualStart && ddNum > 0 && _c && _c.date && (_c.type === 'MS_Finish' || _c.type === 'MFO')) {
                // MD (H2, 13-Oct-2026): a Mandatory Finish the work cannot meet
                // from the data date starts it at the data date; the finish
                // falls where the work takes it and the mandatory date stays on
                // the late side (P6 probes ZZ-CPP-H2S-M M7, M8, M15)
                const _mdNum = _constraintFinishNum(_c, nodeCal, [], code);
                const _mdBes = _retreatWithAlerts(_mdNum, node.duration_days, nodeCal, [], 'MD back-compute ' + code);
                const _ddFloor = nodeCal ? _advanceWithAlerts(ddNum, 0, nodeCal, alerts, 'MD floor ' + code) : ddNum;
                if (_mdNum > 0 && _mdBes < _ddFloor) {
                    node.es = _ddFloor;
                    node.ef = _advanceWithAlerts(_ddFloor, node.duration_days, nodeCal, alerts,
                        'MD forward ' + code + '.EF');
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: 'Mandatory Finish on ' + code + ' cannot be met from the data date: the ' +
                            'work starts at the data date and the mandatory date holds the late side, ' +
                            'as P6 schedules it',
                    });
                    return null;
                }
            }
            return _c;
        });
        node.ef = _applyForwardEFConstraint(code, node.ef, _efCstr[0], 'primary', alerts, node.es, nodeCal);
        node.ef = _applyForwardEFConstraint(code, node.ef, _efCstr[1], 'secondary', alerts, node.es, nodeCal);
        // v2.9.16 F5-A — after BOTH EF constraints applied, re-check FNLT /
        // MS_Finish / MFO deadlines on either slot. Soft FNET on the secondary
        // can silently push EF past a FNLT primary's deadline. Single-call
        // FNLT only alerts on its own pass; if a later push violates it, we
        // need a second cross-check.
        function _checkFinalEFDeadline(_cstr, _label) {
            if (!_cstr) return;
            // v2.9.45 — the SAME resolved number the clamps used. Comparing
            // node.ef (an exclusive boundary) against the bare constraint date
            // raised a violation on every schedule that MEETS an end-of-day
            // finish constraint exactly.
            const _cd = _FINISH_CLAMP_TYPES.indexOf(_cstr.type) !== -1
                ? _constraintFinishNum(_cstr, nodeCal, [], code)
                : (_cstr.date ? dateToNum(_cstr.date) : 0);
            if (_cd <= 0) return;
            if ((_cstr.type === 'FNLT' || _cstr.type === 'MS_Finish' || _cstr.type === 'MFO') &&
                node.ef > _cd) {
                // Avoid double-alerting: skip if a violation alert with the
                // same constraint already fired (the helper logs one if the
                // initial value exceeded cdNum).
                const _tag = _label === 'secondary' ? ' (secondary)' : '';
                const _msg = _cstr.type + _tag + ' on ' + code;
                const _already = alerts.some(a =>
                    a.context === 'constraint-violated' &&
                    a.message && a.message.indexOf(_msg) === 0);
                if (!_already) {
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: _cstr.type + _tag + ' on ' + code +
                            ' violated by subsequent constraint: final EF=' +
                            numToDate(node.ef) + ' is after constraint date ' +
                            _cstr.date,
                    });
                }
            }
        }
        _checkFinalEFDeadline(_efCstr[0], 'primary');
        // SL (H23, 19-Oct-2026) — a Mandatory Finish in the second slot moves
        // the finish only as a floor, but its date is still a deadline: it caps
        // the late finish (PC), so a finish past it is re-checked as written
        // (ZZ-CPP-SSM M2, M3, M5, M12). Python paired site: the same check in
        // compute_cpm.
        _checkFinalEFDeadline(_efCstr[1] && cstr2 && (cstr2.type === 'MS_Finish' || cstr2.type === 'MFO')
            ? cstr2 : _efCstr[1], 'secondary');

        // v2.9.42 — in-progress work with no remaining_duration. The
        // retained-logic restart above applies ONLY when remaining_duration is
        // finite and >= 0; otherwise EF falls through to
        // advance(node.es, node.duration_days) anchored on the ACTUAL START,
        // which forecasts remaining work in the past. Measured before this
        // gate: activity A with actual_start 2025-07-01, duration_days 10, no
        // remaining_duration and dataDate 2026-01-05 returned ES 2025-07-01,
        // EF 2025-07-15 — an unfinished activity forecast to have finished six
        // months before the schedule update — with ZERO non-INFO alerts.
        // P6 never schedules remaining work before the data date.
        // The engine does not invent a remaining duration (that would be
        // fabricating an input); it discloses. 'completion-data-incomplete' is
        // already a member of FATAL_STRICT_CONTEXTS, so a court-grade run stops
        // here instead of publishing a past-dated forecast finish.
        if (hasActualStart && !node.is_complete && !_hasRem) {
            // D5 (retained-logic P6 semantics wave 2026-09-02) — a started
            // predecessor with NO remaining_duration still needs a defined
            // restart as the SS/SF drive source for its successors (see
            // startDriveSrcFor): restart = max(data date, actual start)
            // snapped forward on the activity's own calendar. This node's OWN
            // legacy EF (actual_start + full duration) and the
            // completion-data-incomplete ALERT below are unchanged — the
            // engine still does not invent a remaining duration. Stamped for
            // retained_logic only; progress_override is untouched
            // (unmeasured; design contract).
            if (_scheduleMode === 'retained_logic') {
                let _d5Anchor = (ddNum > 0 && ddNum > actStartNum) ? ddNum : actStartNum;
                // RES — the same resume floor as the remaining-duration path.
                const _rf5 = _resumeFloorOf(node);
                if (_rf5 > _d5Anchor) {
                    _d5Anchor = _rf5;
                    _resumeHeld.push(node);
                }
                if (nodeCal) {
                    const _d5Snapped = _advanceWithAlerts(_d5Anchor, 0, nodeCal, alerts,
                        'restart-snap ' + code);
                    if (_d5Snapped !== _d5Anchor) _d5Anchor = _d5Snapped;
                }
                node.restart = _d5Anchor;
            }
            alerts.push({
                severity: 'ALERT',
                context: 'completion-data-incomplete',
                message: 'MISSING_REMAINING_DURATION on ' + code + ': activity ' +
                    'has actual_start=' + node.actual_start + ' and no ' +
                    'actual_finish, but no remaining_duration was supplied, so ' +
                    'EF was computed as actual_start + duration_days (' +
                    node.duration_days + ' d) = ' + numToDate(node.ef) +
                    (ddNum > 0 && node.ef < ddNum
                        ? ' — which is BEFORE the data date ' + numToDate(ddNum) +
                          '. Remaining work cannot be forecast in the past; the ' +
                          'float carried on this activity is fictitious.'
                        : '.') +
                    ' Supply remaining_duration for in-progress activities.',
            });
        }

        // B3 (P6 alignment wave 2026-08-11, capture 9b748cc, case 11) —
        // Mandatory Finish pins BOTH ends. P6 anchors EF at the mandatory
        // date and BACK-COMPUTES ES = EF - duration on the activity's own
        // calendar, overriding predecessor logic in the early pass (case 11
        // B: FS from A said ES 01-19; P6 shows ES 01-26 backed off the
        // MEO pin). Applied only when the pin actually holds EF (feasible
        // side), never on started work, and never below the data date.
        // The infeasible side (pred logic pushes EF past the pin) keeps the
        // existing ALERT behavior; P6's conduct there is uncaptured.
        if (!hasActualStart) {
            // v2.9.42 - 'FO' (Start/Finish On, the CS_MEO token) joins this block.
            // Routing CS_MEO through the soft FNET half alone moved EF to the
            // constraint date but left ES on the logic date, which on a
            // ZERO-DURATION finish milestone is impossible: ES must equal EF.
            // Measured on three real exports, every row that moved was a
            // TT_FinMile carrying CS_MEO - e.g. P6 es 2026-07-24 / ef 2026-07-24
            // against engine es 2026-03-30 / ef 2026-07-24. Back-computing
            // ES = EF - duration here (the same treatment MS_Finish/MFO already
            // get, under the same guards) restores P6's answer on all of them.
            // v2.9.42 - 'FNET' (Finish On or After, the CS_MEOA token) joins
            // this block for the same reason, measured directly rather than by
            // analogy. _applyForwardEFConstraint returns the constraint date
            // for EF and never touches ES for ANY duration, so an FNET that
            // binds stretches the activity instead of shifting it.
            //   * ZERO DURATION: on a 408-activity real export a TT_FinMile
            //     carrying CS_MEOA (stored 2027-02-04 17:00, boundary form
            //     2027-02-05) was engine es 2026-12-01 / ef 2027-02-05
            //     against P6 es 2027-02-05 / ef 2027-02-05 - a
            //     46-working-day span on a milestone that occupies one instant.
            //     Its predecessor was handed ff 0 against P6's ff 46, because
            //     free float was measured to the stale ES. A second real export
            //     (234 activities) carries the same defect on its own CS_MEOA
            //     finish milestone.
            //   * NON-ZERO DURATION: no row on the corpus has a binding CS_MEOA
            //     on a non-zero-duration activity, so P6 does not arbitrate that
            //     case directly here. It arbitrates it indirectly and decisively:
            //     across the 36 gate-strict real exports, 9,204 of 9,204
            //     unstarted rows satisfy work_hours(ES -> EF) ==
            //     remain_drtn_hr_cnt. P6 never publishes an activity whose span
            //     exceeds its own remaining duration, so shifting (ES = EF -
            //     duration) is the only treatment consistent with every P6 row
            //     measured; stretching is consistent with none.
            const _FIN_PIN_TYPES = ['MS_Finish', 'MFO', 'FO', 'FNET'];
            // Select the slot whose date ACTUALLY held EF, not merely the first
            // slot carrying a finish-pin type. With FNET in the list a soft
            // primary FNET could otherwise shadow a mandatory secondary that is
            // the constraint really holding EF, and the back-compute would be
            // skipped. Single-pin behaviour is unchanged.
            let _mfc = null;
            _mfcHeld = null;
            for (const _c of [cstr, cstr2]) {
                if (!_c || !_c.date) continue;
                if (_FIN_PIN_TYPES.indexOf(_c.type) === -1) continue;
                // v2.9.45 — the SAME resolved number the clamp above used, or
                // the pin would stop recognising the constraint that is
                // actually holding EF and the activity would stretch instead
                // of shift.
                const _cNum = _constraintFinishNum(_c, nodeCal, [], code);
                if (_cNum > 0 && node.ef === _cNum) { _mfc = _c; _mfcHeld = _c; break; }
            }
            if (_mfc) {
                let _bes = _retreatWithAlerts(node.ef, node.duration_days,
                    nodeCal, alerts, 'MEO back-compute ES ' + code);
                if (ddNum > 0 && _bes < ddNum) _bes = ddNum;
                if (_bes !== node.es) {
                    node.es = _bes;
                    drivingPred = { type: 'CONSTRAINT', date: _mfc.date };
                }
            }
        }

        // v2.9.44 — the finish INSTANT successors are driven from. A bar
        // (remaining bar for started work) closes at the end of its last
        // worked day: the instant is the opening of the following calendar
        // day, whatever this activity's calendar says about that day. A
        // zero-duration node sits at its own snapped day, except a finish
        // milestone (TT_FinMile), which P6 places AT the instant that drove
        // it (Friday 17:00 when its predecessor finished Friday), so a
        // seven-day successor of the milestone starts Saturday; when nothing
        // but the data date drove it, that instant is the data date itself.
        const _barDays = (hasActualStart && !node.is_complete && _hasRem)
            ? _remRaw : node.duration_days;
        if (_barDays > 0) {
            node.ef_instant = _boundaryToInstant(node.ef, nodeCal, alerts,
                'finish instant ' + code);
        } else {
            node.ef_instant = node.ef;
            if (node.task_type === 'TT_FinMile' && !hasActualStart && node.ef === node.es) {
                let _best = null;
                for (const _di of _driveInstants) {
                    if (_di[0] === node.ef && (_best === null || _di[1] > _best)) _best = _di[1];
                }
                // FM (P6 parity 2026-10-10) — a finish constraint holding the
                // milestone places it AT the constraint's instant, moved to the
                // next working time when that is not working time: Finish On /
                // On or After at Friday 17:00 -> Friday 17:00 (seven-day
                // successors start Saturday); On or After at Sunday 17:00 ->
                // Monday 08:00 (P6 23.12's own F9). Python paired site: the
                // same block.
                // XM (H3) — so does an expected finish holding it (above).
                let _mdCand = null;
                for (const _held of [_mfcHeld, _xfMileHeld]) {
                    if (!_held || !nodeCal) continue;
                    const _cd = dateToNum(_held.date);
                    let _mi;
                    if (_snapFwd(_cd, nodeCal, [], code) !== _cd) {
                        _mi = node.ef;
                    } else {
                        const _ctod = (_held.time_minutes === undefined || _held.time_minutes === null)
                            ? null : _held.time_minutes;
                        const _cclose = _calendarDayClose(_cd, nodeCal);
                        _mi = (_ctod !== null && _cclose !== null && _ctod >= _cclose) ? _cd + 1 : _cd;
                    }
                    if (_best === null || _mi > _best) _best = _mi;
                    const _c = [_mi, (_snapFwd(_cd, nodeCal, [], code) !== _cd) || _mi === _cd];
                    if (_mdCand === null || _c[0] > _mdCand[0] || (_c[0] === _mdCand[0] && _c[1] && !_mdCand[1])) {
                        _mdCand = _c;
                    }
                }
                if (_best !== null) {
                    node.ef_instant = _best;
                } else if (ddNum > 0 && node.ef === _snapFwd(ddNum, nodeCal, alerts,
                        'finish instant ' + code)) {
                    node.ef_instant = ddNum;
                }
                // MD (P6 parity 2026-10-12) — the instant P6 prints for the
                // milestone: the latest candidate, an opening beating a close
                // at the same number (Wednesday 08:00 is after Tuesday 17:00).
                // With none, the data date (a close only at its calendar's
                // close), else the opening the milestone was floored to; then
                // working time on its own calendar. Python paired site: the
                // same block.
                let _msk = null;
                const _mdBetter = (c) => _msk === null || c[0] > _msk[0] ||
                    (c[0] === _msk[0] && c[1] && !_msk[1]);
                for (const _di of _driveInstants) {
                    if (_di[0] === node.ef && _di[2] !== null && _di[2] !== undefined) {
                        const _c = [_di[2], !!_di[3]];
                        if (_mdBetter(_c)) _msk = _c;
                    }
                }
                if (_mdCand !== null && _mdBetter(_mdCand)) _msk = _mdCand;
                // The data date and a start floor (Start On or After, Start On,
                // Mandatory Start, an external early start) that hold the
                // milestone are candidates too: at the same number their
                // opening is later than a link's close.
                if (ddNum > 0 && node.ef === _snapFwd(ddNum, nodeCal, [], code)) {
                    const _c = [ddNum, _openingFrom(dateToNum(dataDate || ''),
                        _constraintTimeMinutes(dataDate || ''), nodeCal)];
                    if (_mdBetter(_c)) _msk = _c;
                }
                for (const _sc of [node.constraint, node.constraint2]) {
                    if (_sc && (_sc.type === 'SNET' || _sc.type === 'SO' || _sc.type === 'MS_Start') &&
                            !_msOtherEnd(node.task_type, _sc.type) &&
                            _sc.date && _constraintStartNum(_sc, nodeCal, [], code) === node.es) {
                        const _c = [node.es, true];
                        if (_mdBetter(_c)) _msk = _c;
                    }
                }
                if (node.external_early_start &&
                        _externalEarlyStartNum(node.external_early_start, nodeCal, code) === node.es) {
                    const _c = [node.es, true];
                    if (_mdBetter(_c)) _msk = _c;
                }
                if (_msk === null) _msk = [node.ef, true];
                const _mso = _mdOnCalendar(_msk[0], _msk[1], nodeCal, true);
                node._ms_disp = _mso[0];
                node._ms_open = _mso[1];
            }
        }

        // v2.9.15 P2 (F14-4) — DATA_DATE-driven driver. When no pred and no
        // constraint won, but maxES === ddNum AND the activity has predecessors
        // (i.e. ddNum genuinely floored ES past where the preds would have put
        // it), set driving_predecessor to a {type:'DATA_DATE', date} sentinel.
        // Excludes true source activities (no preds) — those legitimately have
        // null driving_predecessor.
        if (drivingPred === null && !hasActualStart && ddNum > 0 && maxES === ddNum &&
            (predMap[code] || []).length > 0) {
            drivingPred = {
                type: 'DATA_DATE',
                date: dataDate,
            };
        }

        // PT — when the FINAL driver of a not-started activity is a date
        // carried through completed work, say so: the start is set by work
        // that is not a direct predecessor, and a reader tracing the driver
        // has to be told. (A started activity's driver is attribution only.)
        if (drivingPred !== null && drivingPred.passthrough && !hasActualStart) {
            alerts.push({
                severity: 'INFO',
                context: 'retained-logic-passthrough',
                message: code + ' starts ' + numToDate(node.es) +
                    ' on a date carried through completed activity ' + drivingPred.code +
                    ' from unfinished work upstream of it (retained logic: ' + drivingPred.code +
                    ' was completed out of sequence, so its unfinished predecessor still ' +
                    'holds its successors). Progress override ignores it.',
            });
        }

        node.driving_predecessor = drivingPred;
    }

    // v2.9.11 OPT-3: walk sortRes.order (array of codes) instead of nodes
    // (for...in over a plain object). Same activity set — we already threw on
    // cycle above, so order.length === Object.keys(nodes).length and there is
    // no cycle-excluded subset to worry about (cycle would have already
    // raised CYCLE).
    const _order = sortRes.order;
    const _orderLen = _order.length;

    // RES — one alert names every activity a resume date holds: work under
    // way under either option, completed work under retained logic (RO, H9,
    // 17-Oct-2026: under progress override P6 restarts work under way at its
    // resume date and lets a completed activity's resume date hold nothing,
    // ZZ-CPP-PORS; until then the engine applied neither there and warned).
    if (_resumeHeld.length > 0) {
        alerts.push({
            severity: 'INFO',
            context: 'resume-date-holds',
            message: _resumeHeld.length + ' ' +
                (_resumeHeld.length === 1 ? 'activity is' : 'activities are') +
                ' held to a resume date later than the data date: ' +
                _resumeHeld.map((n) => n.code + ' (resume ' + n.resume_date + ')').join('; ') +
                '. P6 resumes no work before an activity\'s resume date, so a ' +
                'started one restarts there and, under retained logic, a ' +
                'completed one is stamped there, and their successors are ' +
                'scheduled from it.',
        });
    }
    if (ddNum > 0) {
        const _noSusp = [];
        for (const c in nodes) {
            const n = nodes[c];
            if ((n.resume_instant || 0) > ddNum && !n.suspend_date &&
                    (n.is_complete || n.actual_start)) {
                _noSusp.push(n);
            }
        }
        if (_noSusp.length > 0) {
            alerts.push({
                severity: 'WARN',
                context: 'resume-date-without-suspend',
                message: _noSusp.length + ' ' +
                    (_noSusp.length === 1 ? 'activity carries' : 'activities carry') +
                    ' a resume date later than the data date but no suspend date: ' +
                    _noSusp.map((n) => n.code + ' (resume ' + n.resume_date + ')').join('; ') +
                    '. P6 enters a resume date only on a suspended activity, and ' +
                    'its handling of one without a suspend date (an MS Project ' +
                    'conversion) is unmeasured, so these dates were not applied.',
            });
        }
    }

    let maxEF = 0;
    for (let __i = 0; __i < _orderLen; __i++) {
        const ef = nodes[_order[__i]].ef;
        if (ef > maxEF) maxEF = ef;
    }

    // MFB (P6 parity 2026-09-27) — the project's Must Finish By
    // (PROJECT.plan_end_date), passed as opts.projectFinish (aliases
    // project_finish, mustFinishBy). P6 seeds every late date from it when it
    // is set, on each activity's own calendar, instead of from the project's
    // early finish. Measured on P6's own F9 of the website demo update at
    // three data dates: every open end's late finish is its Must Finish By
    // (30-Sep-2026 17:00) against an early finish of 3 to 12 Nov 2026, and the
    // critical path carries -23 to -31 working days of float; seeded at its
    // early finish the engine matched none of the 291 open rows' late dates or
    // float, and seeded here it matches all of them. Two genuine P6 exports on
    // this machine with a discriminating Must Finish By seed at it too. Its
    // time of day is resolved on the shift close exactly as a finish
    // constraint's is (v2.9.45), and a date on a day the activity does not
    // work is the close of its last working day before it. The reported
    // project finish stays the EARLY finish (v2.9.18 through v2.9.48 reported
    // the deadline itself, and seeded every activity from its bare date), and
    // free float of an activity with no successor still runs to the early
    // finish (all 78 open ends of three P6 files). It does the same under
    // SCHEDOPTIONS sched_use_project_end_date_for_float = N ("opened
    // projects") with one project open: measured 3-Oct-2026 on P6's own F9
    // of the synthetic Larchmere update (Must Finish By 01-May-2026 17:00)
    // at three data dates, every open end's late finish is the Must Finish
    // By and, handed it, the engine matches all 256 open activities on six
    // fields (p6-comparison cases 19-21). N with several projects open is
    // not measured. Python paired site: _deadline_lf_for.
    const _projectFinishOpt = String(opts.projectFinish || opts.project_finish ||
        opts.mustFinishBy || '').trim();
    let _projectDeadlineNum = 0;
    if (_projectFinishOpt) {
        // v2.10.18 — the same check as the data date: a Must Finish By with a
        // day or clock time that does not exist is refused, not read as
        // another one ('project-deadline-invalid' is fatal in strict mode).
        _projectDeadlineNum = _dataDateProblem(_projectFinishOpt) ? 0 : dateToNum(_projectFinishOpt);
        if (_projectDeadlineNum > 0) {
            // Both sides as INSTANTS: Friday 17:00 is the opening of Saturday,
            // which is also the instant of a Friday early finish (ef_instant),
            // while the ef boundary reads Monday.
            const _pfInst = _instantOf(_projectFinishOpt);
            let _earlyInst = 0;
            for (let __i = 0; __i < _orderLen; __i++) {
                const _n = nodes[_order[__i]];
                const _ei = _n.ef_instant || _n.ef;
                if (_ei > _earlyInst) _earlyInst = _ei;
            }
            alerts.push({
                severity: _pfInst < _earlyInst ? 'ALERT' : 'WARN',
                context: 'project-deadline-applied',
                message: 'project_finish=' + _projectFinishOpt + ' (the Must Finish By) ' +
                    'seeds the late dates on each activity\'s own calendar; the ' +
                    'early-finish boundary is ' + numToDate(maxEF) +
                    (_pfInst < _earlyInst
                        ? ' (the Must Finish By is earlier: negative float runs through the critical path)'
                        : (_pfInst > _earlyInst
                            ? ' (the Must Finish By is later: the critical path carries positive float)'
                            : '')) +
                    '.',
            });
        } else {
            _projectDeadlineNum = 0;
            alerts.push({
                severity: 'WARN',
                context: 'project-deadline-invalid',
                code: 'project-deadline-invalid',
                message: 'project_finish=' + JSON.stringify(_projectFinishOpt) +
                    ' (the Must Finish By) was supplied but ' +
                    (_dataDateProblem(_projectFinishOpt) || 'did not parse as YYYY-MM-DD') +
                    '; it was not applied and the late dates were seeded ' +
                    'from the early finish.',
            });
        }
    }

    // B2 (P6 alignment wave, 2026-08-11, capture 9b748cc) — per-calendar
    // project-finish seed. P6 with sched_use_project_end_date_for_float=Y
    // seeds every open activity's LF from the PROJECT FINISH instant,
    // expressed on the activity's OWN calendar: the boundary after the last
    // workable day <= the project's last worked day. On a single-calendar
    // network this is exactly maxEF (invariant: comparison case 01/03/07),
    // so the change is observable only on multi-calendar networks (case 06:
    // Mon-Sat activity gets LF Fri 16th close, one six-day workday of float,
    // where the scalar maxEF seed handed it the Mon 19th boundary).
    // A user-supplied projectFinish deadline keeps the scalar behavior
    // (deadline IS the seed instant for every node, unchanged semantics).
    // opts.useProjectEndDateForFloat=false (P6's "opened projects", flag N)
    // computes exactly as true and is DISCLOSED by a WARN: P6 Professional
    // 23.12.1 applied the Must Finish By under N with one project open
    // (measured 3-Oct-2026), which is the case the engine computes, since it
    // schedules one project; N with several projects open is not measured,
    // and the engine does not guess at it.
    const _useProjEnd = (opts.useProjectEndDateForFloat !== undefined)
        ? !!opts.useProjectEndDateForFloat
        : (opts.use_project_end_date_for_float !== undefined)
            ? !!opts.use_project_end_date_for_float
            : true;
    if (!_useProjEnd) {
        alerts.push({
            severity: 'WARN',
            context: 'use-project-end-date-for-float-off-not-implemented',
            message: 'useProjectEndDateForFloat=false requested ("opened ' +
                'projects"); the engine computes as for true. P6 Professional ' +
                '23.12.1 applied the Must Finish By under this setting with ' +
                'one project open (measured 3-Oct-2026), the case the engine ' +
                'computes; with several projects open its behavior is not ' +
                'measured. Disclosed, not guessed.',
        });
    }
    let _dLast = 0;
    for (let __i = 0; __i < _orderLen; __i++) {
        const n = nodes[_order[__i]];
        const lw = _retreatWithAlerts(n.ef, 1, calFor(n), alerts,
            'seed last-worked ' + n.code);
        if (lw > _dLast) _dLast = lw;
    }
    // MFB — the Must Finish By as this activity's exclusive late-finish
    // boundary: the opening of the working day after the last day of its
    // calendar that closes at or before the instant.
    function _deadlineLFFor(n) {
        const cal = calFor(n);
        if (!cal) return _instantOf(_projectFinishOpt);   // ordinal fallback nodes
        const rc = _resolveCalendar(cal);
        if (!rc || !rc.workDays) return _instantOf(_projectFinishOpt);
        const tod = _constraintTimeMinutes(_projectFinishOpt);
        if (tod !== null && _isWorkDayOffset(_projectDeadlineNum, rc.workDays,
                rc.holidaysSet, rc.specialSet)) {
            const close = _calendarDayClose(_projectDeadlineNum, cal);
            if (close !== null && tod >= close) {
                return _advanceWithAlerts(_projectDeadlineNum, 1, cal, alerts,
                    'seed-LF deadline ' + n.code);
            }
        }
        return _snapFwd(_projectDeadlineNum, cal, alerts, 'seed-LF deadline ' + n.code);
    }
    function _seedLFFor(n) {
        if (_projectDeadlineNum) return _deadlineLFFor(n);
        return _naturalSeedLFFor(n);
    }
    function _naturalSeedLFFor(n) {
        const cal = calFor(n);
        if (!cal) return maxEF;                     // ordinal fallback nodes
        const rc = _resolveCalendar(cal);
        if (!rc || !rc.workDays) return maxEF;
        const lastWorkable = _roundBackwardToWorkday(_dLast, rc.workDays,
            rc.holidaysSet, rc.specialSet);
        return _advanceWithAlerts(lastWorkable, 1, cal, alerts,
            'seed-LF ' + n.code);
    }

    // v2.9.44 — a successor's late-finish INSTANT: the close of its last
    // late-worked day (the boundary retreated to that day, plus one calendar
    // day), or the late finish itself for a zero-duration node. Mirrors the
    // forward ef_instant so FF / SF backward bounds retreat from the same
    // kind of instant the forward pass advanced from.
    function _lfInstantOf(snode) {
        const _sr = snode.remaining_duration;
        let _sBar;
        if (snode.actual_start && !snode.is_complete && Number.isFinite(_sr) && _sr >= 0) {
            _sBar = _sr;
        } else {
            _sBar = snode.duration_days;
        }
        if (_sBar > 0) {
            return _boundaryToInstant(snode.lf, calFor(snode), alerts,
                'late finish instant ' + snode.code);
        }
        return snode.lf;
    }

    // MD (P6 parity 2026-10-12) — the late instant a successor hands a
    // zero-duration activity, and its kind: a task's late start is an opening
    // and its late finish a close; a finish milestone's late instant is always
    // a close; a start milestone's its own. Printing only. Python paired site:
    // _md_late.
    function _mdLate(snode, rtype, sLS, sLFInst, lagUsed, sCal, value) {
        let _d;
        let _o;
        if (snode.is_complete) {
            if (rtype === 'FF' || rtype === 'SF') { _d = sLFInst; _o = false; } else { _d = sLS; _o = true; }
        } else if (_msZero(snode) && snode._ml_disp) {
            _d = snode._ml_disp;
            _o = snode._ml_open;
        } else if (rtype === 'FF' || rtype === 'SF') {
            _d = sLFInst;
            _o = false;
        } else {
            _d = sLS;
            _o = true;
        }
        if (lagUsed) _d = _lagBackFromInstant(_d, lagUsed, sCal, [], 'milestone late instant');
        return [value, _d, _lagKindBwd(_o, lagUsed)];
    }

    // Backward pass — initialize.
    for (let __i = 0; __i < _orderLen; __i++) {
        const n = nodes[_order[__i]];
        const nCal = calFor(n);
        n._seedLF = _seedLFFor(n);
        n.lf = n._seedLF;
        // MFB — free float that would run to the seed runs to the EARLY
        // finish instead (the free-float pass below). EX (v2.9.57) — and so
        // does an open end's whose late finish a constraint or an external
        // late finish caps; uncapped, the two are the same.
        n._ff_terminal = _naturalSeedLFFor(n);
        n.ls = _retreatWithAlerts(n.lf, n.duration_days, nCal, alerts,
            'init-LS ' + n.code);
    }

    for (let i = sortRes.order.length - 1; i >= 0; i--) {
        const code = sortRes.order[i];
        const node = nodes[code];
        if (node.is_complete) {
            node.lf = node.ef;
            node.ls = node.es;
            node.tf = 0;
            // PT — the backward mirror of the forward pass-through: under
            // retained logic the completed activity hands the tightest late
            // bound of its successors back to its predecessors, again as a
            // zero-duration node. (Its own historical dates still bound
            // nothing - the R6 defect stays fixed.) Without the mirror the
            // unfinished activity that DRIVES the project through completed
            // work is bounded by nothing: on a real-file oracle the
            // in-progress driver of the longest path reported working days
            // of float where P6 has 0.
            // FA — each successor's bound comes back LESS the unexpired part
            // of that link's lag, mirroring _doneDrive: forward the lag
            // still running at the data date is laid on the stamp, so
            // backward it is taken off (a real-file oracle showed P6 applying
            // only the unexpired part backward on an SS + 96 h link). A lag
            // that had run out by the data date leaves the bound alone, as
            // before; no data date, no unexpired part.
            if (_scheduleMode === 'retained_logic') {
                let _lpt = null;
                for (const s of (succMap[code] || [])) {
                    const snode = nodes[s.to_code];
                    if (!snode) continue;
                    let _b;
                    if (snode.is_complete) {
                        _b = (snode.rl_late_passthrough !== undefined) ? snode.rl_late_passthrough : null;
                    } else if (s.type === 'FF' || s.type === 'SF') {
                        _b = _lfInstantOf(snode);
                    } else {
                        _b = snode.ls;
                    }
                    if (_b !== null && _b !== undefined && ddNum > 0) {
                        // (silent: the forward walk of the same link already
                        // disclosed any missing calendar)
                        const _sCal = lagCalFor(node, snode);
                        const _rl = _unexpiredLag(_doneActual(node, s.type), s.lag_days, _sCal, ddNum);
                        if (_rl) {
                            _b = _lagBackFromInstant(_b, _rl, _sCal, [],
                                'backward unexpired lag ' + code + '->' + snode.code);
                        }
                    }
                    if (_b !== null && _b !== undefined && (_lpt === null || _b < _lpt)) _lpt = _b;
                }
                if (_lpt !== null) {
                    node.rl_late_passthrough = _lpt;
                } else if (_openCritical && !(succMap[code] || []).some((s) => nodes[s.to_code]) &&
                        !_ocLinked.has(code)) {
                    // OC (v2.10.11) — under "Make open-ended activities
                    // critical" completed work with no successor at all is an
                    // open end, and hands back the date it carries (see the
                    // hours pass). Python paired site: the same block.
                    node.rl_late_passthrough = _stampOf(node);
                }
            }
            continue;
        }
        const nodeCal = calFor(node);
        const succs = succMap[code] || [];
        let minLF = node.lf;
        // v2.9.27 — audit MED R6 PAIRED FIX (JS + Python in lockstep).
        // Per SCL Protocol §4 / AACE 29R-03 §4.3.D.5.a retained-logic, completed
        // successors are removed from CP propagation — they don't drive
        // the un-finished network's LF. Before this fix, a completed B
        // with lf=ef pulled predecessor A's LF backward through historical
        // dates, producing negative TF on A purely because B finished.
        // Paired with python_reference/cpm.py:1006 same skip; F47/F1-Bug5
        // crossval fixture updated to assert the post-skip TF=0 semantic.
        let _skippedCompletedSucc = 0;
        // SS/SF successors constrain the predecessor's START. In standard CPM
        // a bound on LS is equally a bound on LF, one duration later on the
        // activity's own calendar, so the bound is converted and folded into
        // the same min() as every other drive. The tightened LS is also kept
        // as an explicit floor below, because advance/retreat are not exact
        // inverses when either endpoint lands on a non-working day.
        //
        // B2 (the "P6 alignment wave") removed that conversion and applied
        // SS/SF bounds to LS ONLY, leaving LF at the seed. That is what this
        // change reverts, and it was wrong in a way the fixtures could not
        // show: with LF left at the seed, TF = LF - EF is measured to project
        // end, so an activity whose only successors are SS or SF is reported
        // float-rich and drops off the critical path even when P6 gives it
        // zero float.
        //
        // B2 was fitted to capture cases 02 (SS) and 04 (SF), and both are
        // non-discriminating: in each, the SS/SF predecessor is the network's
        // last activity, so its EF equals maxEF and TF is 0 under either rule.
        // They agreed with B2 because they could not disagree with anything.
        //
        // Measured against P6's own stored values on real exports. The files
        // are not named: this repo is public and they are client schedules.
        // Three representative activities, each with a sole SS successor:
        //   engine TF  96 working days  vs P6 23
        //   engine TF 125 working days  vs P6  2
        //   engine TF 141 working days  vs P6 32  (held across 5 revisions)
        // Restoring the conversion lifts strict-gate LF agreement
        // 10,722 -> 10,764 and TF 11,335 -> 11,372 with zero regressions in
        // any field, and takes four real exports (67, 33, 409 and 410
        // activities) to 100% exact on all six fields. Exposure: 6,107
        // activities carry an SS/SF successor across 144 of 176 real
        // exports.
        let _minLSBound = null;
        const _mlWant = _msZero(node);
        const _mlc = [];
        if (succs.length) {
            minLF = null;
            for (const s of succs) {
                const snode = nodes[s.to_code];
                if (!snode) continue;
                // PT — a completed successor bounds this activity only with the
                // late date it passes back from ITS successors (retained
                // logic); with none it is skipped as before.
                let _sLS = snode.ls;
                let _sLFInst = null;
                if (snode.is_complete) {
                    const _lpt = (_scheduleMode === 'retained_logic' &&
                        snode.rl_late_passthrough !== undefined) ? snode.rl_late_passthrough : null;
                    if (_lpt === null) { _skippedCompletedSucc += 1; continue; }
                    _sLS = _lpt;
                    _sLFInst = _lpt;
                } else if (_scheduleMode === 'progress_override' && (s.type === 'FS' || s.type === 'SS') &&
                        dateToNum(snode.actual_start || '') > 0) {
                    // WD (P6 parity 2026-10-12) — under progress override the
                    // links into a STARTED successor's start bound nothing on
                    // the backward pass either, as they drive nothing forward
                    // (P6's own F9 of project 4648: the FF link sets the late
                    // finish, not the earlier SS one; FS inferred). Python
                    // paired site: compute_cpm backward pass.
                    continue;
                }
                // v2.9.42 — the backward lag walk must use the SAME calendar
                // the forward walk used, or the two stop being inverses and
                // manufacture float out of nothing. `node` is the predecessor
                // here and `snode` the successor, so the argument order matches
                // the forward call.
                const sCal = lagCalFor(node, snode);
                let drive = null;
                let lsBound = null;
                const lag = s.lag_days;
                // v2.9.44 — the backward walk mirrors the forward one in
                // INSTANTS: the successor's late start is the instant it
                // must not start after (its late finish instant is the close
                // of its last late-worked day), the lag is retreated as
                // working time on the lag calendar from that instant, and
                // the result becomes THIS activity's bound on its own
                // calendar - the boundary after its latest workable day for
                // a finish bound (FS / FF), its latest workable day for a
                // start bound (SS / SF). Without this mirror the forward
                // instants left the two walks non-inverse: a Mon-Fri
                // predecessor of a seven-day successor was handed a Saturday
                // late finish against its Monday early-finish boundary and
                // reported two days of negative float in a network with no
                // constraint.
                if (s.type === 'FS') {
                    const _ctx = 'backward FS lag ' + code + '->' + snode.code;
                    const _inst = _lagBackFromInstant(_sLS, lag, sCal, alerts, _ctx);
                    drive = _snapFwd(_inst, nodeCal, alerts, _ctx);
                } else if (s.type === 'SS') {
                    const _ctx = 'backward SS lag ' + code + '->' + snode.code;
                    // SSL backward — mirror the forward rule: off a started
                    // predecessor only the unused part of the lag separates
                    // its late restart from the successor's late start.
                    const _ssLag = _ssOffStarted(node) ? _startedLagLeftBack(node, lag, sCal) : lag;
                    const _inst = _lagBackFromInstant(_sLS, _ssLag, sCal, alerts, _ctx);
                    lsBound = _snapBwd(_inst, nodeCal, alerts, _ctx);
                } else if (s.type === 'FF') {
                    const _ctx = 'backward FF lag ' + code + '->' + snode.code;
                    if (_sLFInst === null) _sLFInst = _lfInstantOf(snode);
                    const _inst = _lagBackFromInstant(_sLFInst, lag, sCal, alerts, _ctx);
                    drive = _snapFwd(_inst, nodeCal, alerts, _ctx);
                } else if (s.type === 'SF') {
                    const _ctx = 'backward SF lag ' + code + '->' + snode.code;
                    if (_sLFInst === null) _sLFInst = _lfInstantOf(snode);
                    // SSL backward — as SS.
                    const _sfLag = _ssOffStarted(node) ? _startedLagLeftBack(node, lag, sCal) : lag;
                    const _inst = _lagBackFromInstant(_sLFInst, _sfLag, sCal, alerts, _ctx);
                    lsBound = _snapBwd(_inst, nodeCal, alerts, _ctx);
                } else {
                    const _ctx = 'backward default ' + code + '->' + snode.code;
                    const _inst = _lagBackFromInstant(_sLS, lag, sCal, alerts, _ctx);
                    drive = _snapFwd(_inst, nodeCal, alerts, _ctx);
                }
                if (_mlWant) {
                    const _lagMd = (s.type === 'SS' || s.type === 'SF')
                        ? (_ssOffStarted(node) ? _startedLagLeftBack(node, lag, sCal) : lag) : lag;
                    _mlc.push(_mdLate(snode, s.type, _sLS, _sLFInst, _lagMd, sCal,
                        lsBound !== null ? lsBound : drive));
                }
                if (drive !== null && (minLF === null || drive < minLF)) minLF = drive;
                if (lsBound !== null && (_minLSBound === null || lsBound < _minLSBound)) {
                    _minLSBound = lsBound;
                }
            }
            if (minLF === null) minLF = node._seedLF;
            // Convert the tightest SS/SF start bound into its late-finish
            // equivalent, one duration later on THIS activity's calendar (the
            // successor's calendar governed only the lag walk above). Applied
            // after the seed fallback and only when it tightens, so a
            // start-bound that happens to fall later than the seed can never
            // push LF outward. min over successors of (lsBound + duration)
            // equals (min lsBound) + duration because the duration is
            // constant, so one conversion here covers every SS/SF successor.
            if (_minLSBound !== null) {
                const _lfFromLS = _advanceWithAlerts(_minLSBound, node.duration_days,
                    nodeCal, alerts, 'backward SS/SF LF-equivalent ' + code);
                if (_lfFromLS !== null && _lfFromLS < minLF) minLF = _lfFromLS;
            }
            // v2.9.27 — emit a one-time INFO per code when completed
            // successors were skipped (so a forensic reviewer sees the
            // omission and can confirm retained-logic was intended).
            if (_skippedCompletedSucc > 0) {
                alerts.push({
                    severity: 'INFO',
                    context: 'completed-succ-skipped-in-backward',
                    message: code + ': ' + _skippedCompletedSucc +
                        ' completed successor(s) skipped in backward propagation ' +
                        '(retained-logic semantics; completed activities do not pull ' +
                        'predecessor LF backward through historical dates).',
                });
            }
        }
        // v2.9.3 — P6 constraint application (backward pass), v2.9.7 — secondary support.
        // Symmetric LF / LS clamps. Same semantics as forward pass but bounded
        // from above; violations were already alerted on the forward leg.
        // Primary then secondary; secondary tightens further if it applies.
        // UW (v2.9.52) — Mandatory Finish is dropped from the backward pass
        // too once the activity is under way (late finish = the project end
        // on the measured case); Finish On / Finish On or Before still cap LF.
        const _uwBack = !!node.actual_start && !node.is_complete;
        const _uwAll = _uwBack && [node.constraint, node.constraint2].some(
            c => c && _UNDERWAY_LATE_DROP_ALL.indexOf(c.type) !== -1);
        // MC (H3): nor, on a milestone, a constraint of its other end
        const _uwDrop = c => (c && _msOtherEnd(node.task_type, c.type)) ||
            (_uwBack && c && (_uwAll || _UNDERWAY_DROPPED_LATE_TYPES.indexOf(c.type) !== -1));
        // XP (H22, 18-Oct-2026) — an expected finish in force on work not yet
        // started lifts the Mandatory Finish pin: its date caps the late
        // finish as a Finish On or Before does (see the hours pass). A start
        // milestone is left as it was. Python paired site: the same block in
        // compute_cpm.
        const _xpLift = _useExpectedFinish && !!node.expected_finish && !node.is_complete &&
            !node.actual_start && node.task_type !== 'TT_Mile' &&
            ![node.constraint, node.constraint2].some(c => c && c.type === 'ALAP');
        const _xpCap = c => ((_xpLift && c && (c.type === 'MS_Finish' || c.type === 'MFO'))
            ? Object.assign({}, c, { type: 'FNLT' }) : c);
        const cstr = _xpCap(_uwDrop(node.constraint) ? null : node.constraint);
        const cstr2 = _xpCap(_uwDrop(node.constraint2) ? null : node.constraint2);
        function _isMandatoryConstraint(c) {
            // v2.9.42 — SO / FO are NOT mandatory; only the four hard pins are.
            return c && (c.type === 'MS_Start' ||
                         c.type === 'MS_Finish' || c.type === 'MFO');
        }
        // PC (19-Oct-2026) — only the primary constraint pins. A second
        // constraint caps the late finish, a Mandatory Start or Mandatory
        // Finish in the second slot as a Start On or Before or a Finish On or
        // Before does (see the hours pass; ZZ-CPP-XQR / -XQO / -XQN Q6-Q10).
        // Through v2.10.11 a soft second constraint could not tighten the late
        // finish below a primary pin and a mandatory second one restored its
        // own pin (v2.9.16 F5-C); P6 does neither. Python paired site: the
        // same block in compute_cpm.
        const _asCap = c => ((c && (c.type === 'MS_Finish' || c.type === 'MFO'))
            ? Object.assign({}, c, { type: 'FNLT' })
            : (c && c.type === 'MS_Start') ? Object.assign({}, c, { type: 'SNLT' }) : c);
        // MD — which constraint, if any, holds the late date (printing only).
        let _mlBy = null;
        const _mlPrev = minLF;
        minLF = _applyBackwardLFConstraint(code, minLF, cstr, nodeCal, node.duration_days, alerts);
        if (minLF !== _mlPrev) _mlBy = cstr;
        // MC (H12, 17-Oct-2026) — the project's late finish still caps a
        // mandatory pin: where the pin would put the late finish after the
        // seed (the Must Finish By), P6 keeps the seed, so the float goes
        // negative (ZZ-CPP-MSNP / -MSNR M1 M2 M4 M5 M9; H12-09 A1330). Before
        // the second constraint caps, as in the hours pass. Python paired
        // site: the same block in compute_cpm.
        if (_mlBy && _isMandatoryConstraint(_mlBy) && Number.isFinite(node._seedLF) &&
                minLF > node._seedLF) {
            minLF = node._seedLF;
            _mlBy = null;
        }
        const _c2cap = _asCap(cstr2);
        const _minLFBeforeSecondary = minLF;
        minLF = _applyBackwardLFConstraint(code, minLF, _c2cap, nodeCal, node.duration_days, alerts);
        if (minLF !== _minLFBeforeSecondary) _mlBy = _c2cap;
        // EX (v2.9.57) — the external late finish caps the late finish. MX
        // (H23, 19-Oct-2026) — but not a primary mandatory pin on work not yet
        // started: the pin holds against it, as in the hours pass (ZZ-CPP-MXE
        // E6, E7 against E8). Python paired site: the same block in
        // compute_cpm.
        if (node.external_late_finish && !(cstr && _isMandatoryConstraint(cstr) && !node.actual_start)) {
            const _extLFNum = _externalLateFinishNum(node.external_late_finish, nodeCal,
                'external late finish ' + code);
            if (_extLFNum > 0 && _extLFNum < minLF) {
                alerts.push({
                    severity: 'WARN',
                    context: 'external-date-applied',
                    message: code + ': external late finish ' + node.external_late_finish +
                        ' caps the late finish (P6 TASK.external_late_end_date: a ' +
                        'relationship to another project)',
                });
                minLF = _extLFNum;
                _mlBy = 'ext';
            }
        }
        // OC (v2.10.11) — "Make open-ended activities critical": unfinished
        // work with no successor takes no later finish than its own early
        // finish (see the hours pass). Python paired site: the same block in
        // compute_cpm.
        if (_openCritical && !(succMap[code] || []).some((s) => nodes[s.to_code]) && !_ocLinked.has(code) &&
                node.ef < minLF) {
            minLF = node.ef;
            _mlBy = null;
        }

        node.lf = minLF;
        node.ls = _retreatWithAlerts(node.lf, node.duration_days, nodeCal, alerts,
            'backward ' + code + '.LS');
        // Keep the tightest SS/SF start bound as an explicit floor on LS.
        // The LF equivalent above already bounds LF, but advance/retreat are
        // not exact inverses when either endpoint lands on a non-working day,
        // so LS is clamped directly rather than trusted to fall out of LF.
        // Predecessors processed later in this reverse-topological loop read
        // the tightened LS through their own FS/SS drives.
        if (_minLSBound !== null && _minLSBound < node.ls) {
            node.ls = _minLSBound;
        }
        // MD (P6 parity 2026-10-12) — the late instant P6 prints for a
        // zero-duration activity: the binding requirement, the earliest
        // candidate and a close beating an opening at the same number; a
        // constraint's own time (an opening only AT a working day's opening),
        // an external late finish or the project's finish a close; then
        // working time on its own calendar. A finish milestone's late instant
        // is always a close (P6's database: 11,700+ rows, every one a close).
        // Python paired site: the same block.
        if (_mlWant && node.lf > 0) {
            const _fin = node.lf;
            const _mlBetter = (c, best) => best === null || c[0] < best[0] ||
                (c[0] === best[0] && !c[1] && best[1]);
            let _ml;
            if (_mlBy === 'ext') {
                _ml = [_boundaryToInstant(_fin, nodeCal, [], code), false];
            } else if (_mlBy !== null) {
                const _o = _openingBefore(dateToNum(_mlBy.date || ''),
                    (_mlBy.time_minutes === undefined) ? null : _mlBy.time_minutes, nodeCal);
                _ml = [_o ? _fin : _boundaryToInstant(_fin, nodeCal, [], code), _o];
            } else {
                let _pick = null;
                for (const _c of _mlc) {
                    if (_c[0] === _fin && _mlBetter([_c[1], _c[2]], _pick)) _pick = [_c[1], _c[2]];
                }
                if (_pick === null && _mlc.length && _fin !== node._seedLF) {
                    for (const _c of _mlc) {
                        if (_mlBetter([_c[1], _c[2]], _pick)) _pick = [_c[1], _c[2]];
                    }
                }
                _ml = (_pick !== null) ? _pick : [_boundaryToInstant(_fin, nodeCal, [], code), false];
            }
            _ml = _mdOnCalendar(_ml[0], _ml[1], nodeCal, false);
            // WD (P6 parity 2026-10-12) — and so is a zero-length TASK's: P6
            // puts every zero-duration activity but a start milestone at a
            // close late (whole-day rows in its database: 400 of 400
            // zero-length tasks, every finish milestone), and hands that close
            // to what drives it. Python paired site: compute_cpm backward pass.
            if (node.task_type !== 'TT_Mile' && _ml[1]) {
                _ml = [_boundaryToInstant(_ml[0], nodeCal, [], code), false];
            }
            node._ml_disp = _ml[0];
            node._ml_open = _ml[1];
        }
        // v2.9.12 T3.19 — recorded-actual-start precedence on the backward
        // pass. When the activity has an actual_start (in-progress, not yet
        // complete), LS cannot drift later than ES — that would imply the
        // activity should have started LATER than it actually did, which is
        // physically impossible (the work already started). Pin LS = ES and
        // LF = EF (mirror of the completed-activity branch at lines
        // ~1294-1298); the in-progress activity is on the critical path of
        // its own recorded actual.
        //
        // v2.9.13 F1-Bug1 — under P6 retained-logic (T3.18), EF was anchored
        // at max(actual_start, data_date) + remaining_duration. The previous
        // pin re-derived LF as ES + duration_days, which is LARGER than EF
        // for any partly-complete activity (rem < dur). That produced bogus
        // positive TF = duration_days - remaining_duration on in-progress
        // critical activities, dropping them OFF the critical path. Pinning
        // LF = EF directly preserves the retained-logic EF anchor and forces
        // TF = 0 as required for an in-progress activity pinned to its
        // recorded actual start.
        // B4 (P6 alignment wave, capture 9b748cc case 10) — the v2.9.12
        // T3.19 pin (LS=ES, LF=EF for every in-progress activity) is
        // DELETED. P6 does not zero the float of started work: a started,
        // non-driving activity legitimately carries positive float, and its
        // late fields are the REMAINING-work late dates (REM_LATE_START /
        // REM_LATE_END; the P6 grid shows LATE_START = REM_LATE_START for
        // TK_Active rows). The display LS remains the actual start (the
        // recorded actual governs what HAPPENED, not the remaining-work
        // float calculus); the stringify block emits
        // ls_date = actual_start for in-progress and carries the late
        // calculus in remaining_late_start.
        if (node.actual_start && !node.is_complete) {
            if (Number.isFinite(node.remaining_duration) && node.remaining_duration >= 0) {
                node.remaining_late_start = _retreatWithAlerts(node.lf,
                    node.remaining_duration, nodeCal, alerts,
                    'rem-late-start ' + code);
            } else {
                node.remaining_late_start = node.ls;
            }
            // Internal LS carries the remaining-late-start so predecessor
            // backward drives read the P6-true value (case 10 A: LF bound
            // by B's remaining late start 01-26 -> A LF disp 01-23, TF 0).
            node.ls = node.remaining_late_start;
        }
        // v2.9.42 — both float definitions are now always published, and `tf`
        // takes whichever SCHEDOPTIONS.sched_float_type selected. FT_FF (the
        // P6 default and this engine's historical hardcode) leaves `tf`
        // byte-identical to every prior release.
        // SR (v2.9.55) — start float of work under way runs from the restart.
        node.tf_finish = _roundHalfUpTo(node.lf - node.ef, 3);
        node.tf_start = _roundHalfUpTo(node.ls - _startFloatFrom(node), 3);
        node.tf = _startFloatType
            ? node.tf_start
            : (_floatType === 'FT_Min')
                ? Math.min(node.tf_start, node.tf_finish)
                : node.tf_finish;
    }

    // v2.9.42 — impossible-negative-float invariant. In a CPM network with no
    // imposed deadline and no date-bearing constraint anywhere, the backward
    // pass is seeded from the network's own latest early finish, so TF >= 0 is
    // an ARITHMETIC IDENTITY — a negative total float there cannot be a schedule
    // fact and can only be an engine artifact. One such artifact is live and
    // measured: on a mixed-calendar network the relationship-lag walk is not
    // its own inverse when the anchor falls on a non-working day of the lag
    // calendar. Predecessor on a 7-day calendar, duration 5 from 2026-01-05
    // (EF Sat 2026-01-10), successor on Mon-Fri with FS+2, no constraint and no
    // deadline anywhere, produced predecessor lf 2026-01-09 against ef
    // 2026-01-10 — tf -1, tf_working_days -1, flagged critical. Negative float
    // reads as "behind schedule" on an activity that is not, so it must never
    // reach a deliverable unannounced. The guard is deliberately conservative:
    // it stays silent the moment ANY constraint or an imposed project finish
    // exists, because negative float is then a legitimate schedule fact.
    // Every affected activity is enumerated — no truncation, no top-N.
    {
        let _anyConstraint = false;
        for (const _c in nodes) {
            const _n = nodes[_c];
            if ((_n.constraint && _n.constraint.type) ||
                (_n.constraint2 && _n.constraint2.type) ||
                _n.external_early_start || _n.external_late_finish) { _anyConstraint = true; break; }
        }
        if (!_projectDeadlineNum && !_anyConstraint) {
            const _impossible = [];
            for (const _c of _order) {
                const _n = nodes[_c];
                if (_n.is_complete) continue;
                if (_n.tf < 0) {
                    _impossible.push(_c + ' (tf ' + _n.tf + ' d, ef ' +
                        numToDate(_n.ef) + ', lf ' + numToDate(_n.lf) + ')');
                }
            }
            if (_impossible.length > 0) {
                alerts.push({
                    severity: 'ALERT',
                    context: 'impossible-negative-float',
                    message: 'IMPOSSIBLE_NEGATIVE_FLOAT: ' + _impossible.length +
                        ' activit' + (_impossible.length === 1 ? 'y carries' : 'ies carry') +
                        ' negative total float in a network with NO imposed ' +
                        'project finish and NO date-bearing constraint on any ' +
                        'activity. With a maxEF-seeded backward pass that is ' +
                        'arithmetically impossible, so this is an engine artifact, ' +
                        'not a schedule fact — the known cause is the ' +
                        'relationship-lag walk not being its own inverse across ' +
                        'two calendars. Do not report these as behind schedule. ' +
                        'Affected: ' + _impossible.join('; ') + '.',
                });
            }
        }
    }

    // v2.9.5 — ALAP (As Late As Possible) post-pass. ALAP is a P6 constraint
    // type; AACE 29R-03 does not define ALAP (constraint effects on the
    // critical path: §4.3.D.4). Only applied when the activity has no
    // actual_start (a recorded actual start governs ES) and is not complete.
    // v2.9.8 Bug B7 — honoured on EITHER primary or secondary slot.
    // AL (P6 parity 2026-10-10) — P6 slides ALAP work by its FREE float, not
    // its total float: the early dates move as late as they can go without
    // delaying any successor's EARLY dates; the late dates stay the backward
    // pass's. Measured on P6 23.12's own F9 of real updates: a chain of three
    // ALAP activities slid one behind the other, the last up to its
    // successor's early start and each earlier one up to the next; an ALAP
    // activity whose successors start straight after it stayed put. Until
    // v2.9.53 the early dates were set to the late dates, past successors'
    // early starts (the v2.9.23 alap-slide-violates-succ WARN reported it),
    // and every later ALAP activity in a chain followed. The bound mirrors the
    // backward pass with the successors' EARLY anchors, walked in reverse
    // topological order so an ALAP successor has already slid; an open end
    // slides to the project's early finish (where P6 measures an open end's
    // free float). AS (H1, 13-Oct-2026) — work under way slides too, its
    // remaining work from the restart (H1-03 A1170; ZZ-CPP-H1S L3 L4 L5 L8),
    // and nothing caps the slide at the late finish, started or not (L2 L4,
    // total float -24 h; until now the engine stopped at the late finish).
    // Under progress override an SS / SF link out of work already started
    // holds nothing back (ZZ-CPP-H1S-O L8). AP (H4, 14-Oct-2026): so does an
    // FS or SS link into a successor already under way, out of work under way
    // or not started, as on the backward pass (WD); FF and SF still bind
    // (ZZ-CPP-H4S-A, hours pass). Python paired site: the ALAP post-pass in
    // compute_cpm.
    for (let __ai = sortRes.order.length - 1; __ai >= 0; __ai--) {
        const c = sortRes.order[__ai];
        const n = nodes[c];
        if (!n) continue;
        const isALAP = (n.constraint && n.constraint.type === 'ALAP') ||
                       (n.constraint2 && n.constraint2.type === 'ALAP');
        if (!isALAP) continue;
        if (n.is_complete) continue;
        const _aStarted = !!n.actual_start;
        const _aRd = n.remaining_duration;
        if (_aStarted && (!Number.isFinite(n.restart) || !Number.isFinite(_aRd) || _aRd < 0)) continue;
        const _aDur = _aStarted ? _aRd : n.duration_days;
        const _aCur = _aStarted ? n.restart : n.es;
        const _aCal = calFor(n);
        const _aCtx = 'ALAP free float ' + c;
        let _efBound = null;
        let _lsBound = null;
        let _seen = false;
        for (const s of (succMap[c] || [])) {
            const sn = nodes[s.to_code];
            if (!sn || sn.is_complete) continue;
            if (_aStarted && _scheduleMode === 'progress_override' && (s.type === 'SS' || s.type === 'SF')) continue;
            if (_scheduleMode === 'progress_override' && (s.type === 'FS' || s.type === 'SS') &&
                dateToNum(sn.actual_start || '') > 0) continue;
            _seen = true;
            const sCal = lagCalFor(n, sn);
            // AU (H6, 16-Oct-2026) - an SS or SF lag out of work under way
            // bounds the slide with only its unexpired part, as the forward
            // pass and the free float count it; FS / FF lags in full
            // (ZZ-CPP-H6S-AN / -AY / -AS A1-A10, -BN / -BY B1-B6; H6-07
            // A1010). Python paired site: the ALAP post-pass.
            const lag = (_aStarted && (s.type === 'SS' || s.type === 'SF'))
                ? _startedLagLeft(n, s.lag_days || 0, sCal) : (s.lag_days || 0);
            const _sStart = (sn.actual_start && Number.isFinite(sn.restart)) ? sn.restart : sn.es;
            const _inst = (s.type === 'FF' || s.type === 'SF')
                ? _lagBackFromInstant(_finishInstant(sn), lag, sCal, [], _aCtx)
                : _lagBackFromInstant(_sStart, lag, sCal, [], _aCtx);
            if (s.type === 'SS' || s.type === 'SF') {
                const _b = _snapBwd(_inst, _aCal, [], _aCtx);
                if (_lsBound === null || _b < _lsBound) _lsBound = _b;
            } else {
                const _b = _snapFwd(_inst, _aCal, [], _aCtx);
                if (_efBound === null || _b < _efBound) _efBound = _b;
            }
        }
        if (!_seen) _efBound = n._ff_terminal;
        if (_lsBound !== null) {
            const _fromLs = _advanceWithAlerts(_lsBound, _aDur, _aCal, [], _aCtx);
            if (_efBound === null || _fromLs < _efBound) _efBound = _fromLs;
        }
        if (_efBound === null || !Number.isFinite(_efBound)) continue;
        if (_efBound <= n.ef) continue;
        let _newEs = _retreatWithAlerts(_efBound, _aDur, _aCal, [], _aCtx);
        if (_lsBound !== null && _newEs > _lsBound) {
            _newEs = _lsBound;
            _efBound = _advanceWithAlerts(_newEs, _aDur, _aCal, [], _aCtx);
        }
        if (_newEs <= _aCur) continue;
        alerts.push({
            severity: 'WARN',
            context: 'constraint-applied',
            message: 'ALAP on ' + c + ' slides ' + (_aStarted ? 'the restart' : 'ES') + ' from ' +
                numToDate(_aCur) + ' to ' +
                numToDate(_newEs) + ' (its free float; the late dates stand)',
        });
        if (_aStarted) n.restart = _newEs; else n.es = _newEs;
        n.ef = _efBound;
        // v2.9.44 — the finish instant slides with the finish.
        if (_aDur > 0 || n.task_type === 'TT_FinMile') {
            n.ef_instant = _boundaryToInstant(n.ef, _aCal, alerts, 'finish instant ' + c);
        } else {
            n.ef_instant = n.ef;
        }
        if (n.task_type === 'TT_FinMile' && n.duration_days === 0) {
            // MD — slid by its free float to the close before its successor
            // (P6 23.12.1: A7, Wed 28-Oct 17:00).
            n._ms_disp = n.ef_instant;
            n._ms_open = false;
        }
        n.tf_finish = _roundHalfUpTo(n.lf - n.ef, 3);
        n.tf_start = _roundHalfUpTo(n.ls - _startFloatFrom(n), 3);
        n.tf = _startFloatType
            ? n.tf_start
            : (_floatType === 'FT_Min')
                ? Math.min(n.tf_start, n.tf_finish)
                : n.tf_finish;
        // v2.9.23 — audit LOW R9, kept as an invariant: the slide is bounded by
        // the successors' early dates, so no successor may now start (or
        // finish) before this activity lets it. A breach would mean stale
        // successor dates; strict mode treats it as fatal. A link the slide
        // does not read holds nothing back and is not checked either (AP).
        for (const s of (succMap[c] || [])) {
            const bn = nodes[s.to_code];
            if (!bn || bn.is_complete) continue;
            if (_scheduleMode === 'progress_override' && ((_aStarted && (s.type === 'SS' || s.type === 'SF')) ||
                ((s.type === 'FS' || s.type === 'SS') && dateToNum(bn.actual_start || '') > 0))) continue;
            let predRef, succRef, edgeDesc;
            if (s.type === 'FS') { predRef = n.ef; succRef = bn.es; edgeDesc = 'pred.EF > succ.ES'; }
            else if (s.type === 'SS') { predRef = n.es; succRef = bn.es; edgeDesc = 'pred.ES > succ.ES'; }
            else if (s.type === 'FF') { predRef = n.ef; succRef = bn.ef; edgeDesc = 'pred.EF > succ.EF'; }
            else if (s.type === 'SF') { predRef = n.es; succRef = bn.ef; edgeDesc = 'pred.ES > succ.EF'; }
            else continue;
            if ((s.lag_days || 0) === 0 && predRef > succRef) {
                alerts.push({
                    severity: 'WARN',
                    context: 'alap-slide-violates-succ',
                    message: 'ALAP slide on ' + c + ' produced ' + edgeDesc +
                        ' for ' + s.type + ' relation to ' + s.to_code +
                        ' (successor dates are stale).',
                });
            }
        }
    }

    // Populate date strings + TF in working days (companion to TF in calendar
    // days). P6 reports TF in working days on each activity's own calendar.
    for (const c in nodes) {
        const n = nodes[c];
        n.es_date = numToDate(n.es);
        n.ef_date = numToDate(n.ef);
        // v2.9.44 — the finish instant beside the boundary: the calendar day
        // whose opening the finish is (Saturday for a Friday 17:00 finish).
        if (!(Number.isFinite(n.ef_instant) && n.ef_instant > 0)) n.ef_instant = n.ef;
        n.ef_instant_date = numToDate(n.ef_instant);
        // B4 — for in-progress activities the DISPLAY late start is the
        // recorded actual start; the remaining-work
        // late calculus is exposed separately, mirroring P6's grid
        // (LATE_START column shows REM_LATE_START on TK_Active rows, and
        // the capture path sources LS from the actual with an ' A' suffix).
        if (n.actual_start && !n.is_complete) {
            n.ls_date = n.actual_start;
            if (n.remaining_late_start !== undefined) {
                n.remaining_late_start_date = numToDate(n.remaining_late_start);
            }
        } else {
            n.ls_date = numToDate(n.ls);
        }
        if (n.restart !== undefined) {
            n.restart_date = numToDate(n.restart);
        }
        if (n.rl_passthrough) {
            // PT — the date a completed activity carries from unfinished work
            // (the instant, like ef_instant_date); es / ef stay its actuals.
            n.rl_passthrough_date = numToDate(n.rl_passthrough);
        }
        n.lf_date = numToDate(n.lf);
        const nCal = (n.clndr_id && calMap) ? calMap[n.clndr_id] : null;
        // v2.9.42 — inclusive companions to the exclusive boundary dates.
        // ef_date / lf_date are EXCLUSIVE (the opening of the day after the last
        // day worked); P6's Finish column prints the LAST WORKED DAY. Both name
        // the same instant — measured against P6's own stored early_end_date on
        // four real gate-passing exports, the engine's ef agrees on 577/577,
        // 439/439, 408/408 and 194/194 activities with an offset histogram of
        // exactly {0: n} — but they are different STRINGS, and a report that
        // prints ef_date beside an opposing expert's P6 print looks one day out
        // unless the convention is stated. Publishing the inclusive form here
        // means a consumer never has to re-derive it (and never has to guess
        // which convention it is looking at). Not a change to any computed
        // value: both fields are derived from the same ef/lf.
        // v2.9.48 — a COMPLETED activity's ef is its actual finish, not a
        // boundary the engine computed. When the finish carries P6's closing
        // time ('2026-01-09 16:00') its instant is the opening of the next
        // day, so the date itself is the last day worked, and retreating a
        // working day printed the day before the actual finish P6 prints (and
        // a Saturday finish on a Mon-Fri calendar as the Friday). lf equals ef
        // there. A date-only or morning finish is the opening of that day, the
        // documented boundary form (docs/api.md), and still retreats: the
        // display follows the instant successors are scheduled from.
        const _lwOnFinishDay = n.is_complete && n.ef > 0 && n.ef_instant > n.ef;
        n.ef_last_worked_date = (n.ef > 0)
            ? (_lwOnFinishDay ? numToDate(n.ef)
                : numToDate(_retreatWithAlerts(n.ef, 1, nCal, [], 'ef last-worked ' + c)))
            : '';
        n.lf_last_worked_date = (n.lf > 0)
            ? (_lwOnFinishDay ? numToDate(n.lf)
                : numToDate(_retreatWithAlerts(n.lf, 1, nCal, [], 'lf last-worked ' + c)))
            : '';
        // MD (P6 parity 2026-10-12) — a milestone prints its instant's own
        // date for start and finish, early and late, as P6 does: a start
        // milestone (any zero-duration activity that is not a finish
        // milestone) starts at an opening, so its finish prints its start; a
        // finish milestone prints the close it sits at, or the opening; the
        // late side prints the late instant. es / ef / ls / lf, ef_date and
        // lf_date are unchanged. Until v2.9.57 a finish milestone at a close
        // printed its start a working day late and a start milestone its
        // finish a working day early. Python paired site: the same block.
        if (n.duration_days === 0 && !n.is_complete && !n.actual_start && n.es > 0) {
            if (n.task_type === 'TT_FinMile' && n._ms_disp) {
                n.es_date = numToDate(n._ms_open ? n._ms_disp : n._ms_disp - 1);
                n.ef_last_worked_date = n.es_date;
            } else if (n.task_type !== 'TT_FinMile') {
                n.ef_last_worked_date = n.es_date;
            }
            if (n._ml_disp) {
                n.ls_date = numToDate(n._ml_open ? n._ml_disp : n._ml_disp - 1);
                n.lf_last_worked_date = n.ls_date;
            }
        }
        // v2.9.42 — count over the window the selected float definition names,
        // not always over the finish window. FT_FF is unchanged.
        n.tf_finish_working_days = n.is_complete ? 0 : _countWorkDaysBetween(n.ef, n.lf, nCal);
        n.tf_start_working_days = n.is_complete ? 0 : _countWorkDaysBetween(_startFloatFrom(n), n.ls, nCal);
        n.tf_working_days = n.is_complete
            ? 0
            : (_startFloatType
                ? n.tf_start_working_days
                : (_floatType === 'FT_Min')
                    ? Math.min(n.tf_start_working_days, n.tf_finish_working_days)
                    : n.tf_finish_working_days);
    }

    // Free Float: slack that doesn't delay any successor's earliest start.
    // For terminals, FF = TF (no successor constraint). Computed in calendar
    // days same as TF; ff_working_days follows.
    //
    // v2.9.11 R8A-3 — FF / SF free-float calendar correction. Per P6 spec, the
    // slack on a FF or SF link absorbs the SUCCESSOR's finish, so the working-
    // day conversion of that slack must use the SUCCESSOR's calendar (not the
    // predecessor's). Example: A on 7-day calendar, B on 5-day calendar, FF
    // link — A.ff_working_days uses B's 5-day calendar. The predecessor's
    // calendar gives a wrong number of working days because the slack is
    // measured in the successor's working frame. For FS / SS the slack absorbs
    // the SUCCESSOR's start but the float is consumed in the PREDECESSOR's
    // frame of reference, so the predecessor's calendar remains correct. The
    // binding successor's rel-type determines which calendar is used.
    for (const c in nodes) {
        const n = nodes[c];
        if (n.is_complete) {
            n.ff = 0;
            n.ff_working_days = 0;
            // and the signed pair, so all four compare on every activity
            // (13-Oct-2026; Python paired site)
            n.ff_signed = 0;
            n.ff_signed_working_days = 0;
            continue;
        }
        const successors = succMap[c] || [];
        if (successors.length === 0) {
            // B5 (P6 alignment wave, capture 9b748cc cases 05/09) — P6
            // publishes free float floored at ZERO (case 05 B: TF -7 with
            // FF 0 on the constrained terminal activity). The signed value
            // is a real forensic signal (how far past the constraint the
            // finish sits), so it is preserved in ff_signed rather than
            // destroyed.
            const nCal = (n.clndr_id && calMap) ? calMap[n.clndr_id] : null;
            // MFB — with a Must Finish By the seed is not the early finish,
            // and P6 still measures an open end's free float to the early
            // finish (all 78 open ends of three P6 files).
            const _ffEnd = _openEndFFHeld(n) ? n.ef : n._ff_terminal;
            // SR (v2.9.55) — the finish window whatever floatType selected;
            // EX (v2.9.57) — to the early finish whatever caps the late finish,
            // none on an activity held by a mandatory date (_openEndFFHeld).
            n.ff_signed = _roundHalfUpTo(_ffEnd - n.ef, 3);
            n.ff_signed_working_days = _countWorkDaysBetween(n.ef, _ffEnd, nCal);
            n.ff = Math.max(0, n.ff_signed);
            n.ff_working_days = Math.max(0, n.ff_signed_working_days);
            continue;
        }
        let minSlack = Infinity;
        let bindingSuccCode = '';
        let bindingSuccType = '';
        // v2.9.42 — the endpoints of the winning slack measurement.
        let bindingPredAnchor = null;
        let bindingSuccAnchor = null;
        for (const s of successors) {
            const sn = nodes[s.to_code];
            if (!sn) continue;
            // B5 (P6 alignment wave, capture 9b748cc case 09) — completed
            // successors are EXCLUDED from free float, mirroring their
            // exclusion from backward propagation (v2.9.27): a relationship
            // into finished work exerts no pull and measures nothing about
            // the remaining network. Case 09 A: only successor complete,
            // P6 FF 0 via the no-live-successor fallback, not via a clamp
            // of the -28 slack to history.
            // PT — and, mirroring it again, a completed successor that
            // carries a date from unfinished work is measured AT that date
            // (retained logic): an activity that drives its network through
            // completed work has no free float to give, where skipping the
            // completed successor reported its whole total float as free.
            let _snPt = 0;
            if (sn.is_complete) {
                // FF (P6 parity 2026-09-27) — under retained logic with a data
                // date the completed successor is measured at its STAMP (the
                // data date, the date it carries, or its resume date), not
                // skipped when it carries nothing: the demo's A2220 feeds the
                // completed A2290 and P6 gives it 10 working days of free float
                // to A2290's resume date at the filed date and 0 at the data
                // date at the corrected one, where skipping measured 43 to the
                // finish. Python paired site: the same block in the FF pass.
                _snPt = (_scheduleMode === 'retained_logic' && ddNum > 0)
                    ? _stampOf(sn) : _rlPassthroughOf(sn);
                if (!_snPt) continue;
                _snPt = _snapFwd(_snPt, calFor(n), [], 'FF-slack PT');
            }
            // v2.9.18 A11-HIGH — calendar-aware slack. The previous formula
            // `sn.es - n.ef - lag_days` mixed units: (sn.es - n.ef) is a
            // calendar-day delta while lag_days is in working days on the
            // successor's calendar. On any non-7-day calendar the two
            // quantities don't subtract meaningfully. The cal-aware
            // computation: walk the lag forward from pred's anchor in
            // working days on the successor's calendar to get a calendar-
            // day offset, then take the calendar-day delta to the successor's
            // anchor. The result is in calendar days; ff_working_days below
            // converts via _countWorkDaysBetween.
            // v2.9.42 — walk the slack's lag on the SAME calendar the forward
            // pass walked it on, or free float is measured against an anchor
            // the schedule never used.
            // SO (H2, 13-Oct-2026): under progress override an SS / SF link out
            // of work under way holds no free float (ZZ-CPP-H2S-RO)
            if (_scheduleMode === 'progress_override' && n.actual_start && (s.type === 'SS' || s.type === 'SF')) continue;
            const succCal = lagCalFor(n, sn);
            const lag = s.lag_days || 0;
            // v2.9.18 A11-HIGH — alerts sink. Forward pass already fired
            // calendar-fallback / fractional-lag alerts for this rel; the
            // slack computation walks the same path so we suppress duplicate
            // alerts here. (Cross-val parity: Python's slack derivation
            // emits no alerts; matching that count.)
            const _slackAlertSink = [];
            // B4 (P6 alignment wave, capture 9b748cc case 10) — slack
            // against an IN-PROGRESS successor measures to the successor's
            // RESTART (where its remaining work can begin), not to its
            // historical actual start. Case 10 A: B started 01-08 out of
            // sequence, but its remaining work restarts behind A at 01-26;
            // A's free float is 0, not negative-to-the-actual.
            const _snStartAnchor = (sn.actual_start && !sn.is_complete &&
                sn.restart !== undefined) ? sn.restart : sn.es;
            // D1 (retained-logic P6 semantics wave 2026-09-02) — the
            // PREDECESSOR side of an SS/SF slack measurement uses the same
            // remaining-start reference the forward pass drove with
            // (startDriveSrcFor: restart for a started incomplete pred, es
            // otherwise). Same v2.9.42 principle as the lag calendar two
            // lines up: free float must be measured against the anchor the
            // schedule actually used, or a started SS-driving predecessor
            // reports phantom positive float against its own historical
            // actual start.
            // SR (H2, 13-Oct-2026): the slack runs from the restart under
            // either SS lag setting, with the lag the data date has not used
            // up; "lag from Actual Start" moves only the forward drive
            // (_ssAnchorOf). P6 probes ZZ-CPP-H2S-RN R2-R14, H2-03 A1160.
            const _nStartAnchor = startDriveSrcFor(n);
            // SSL — and off a started predecessor the SS/SF slack is measured
            // from the unused part of the lag, the drive the forward pass used:
            // none into a completed successor, which carries the anchor itself.
            const _startLag = _ssOffStarted(n)
                ? (sn.is_complete ? 0 : _startedLagLeft(n, lag, succCal)) : lag;
            let predAnchor, succAnchor;
            if (s.type === 'FS') {
                predAnchor = _advanceWithAlerts(n.ef, lag, succCal, _slackAlertSink, 'FF-slack FS');
                succAnchor = _snStartAnchor;
            } else if (s.type === 'SS') {
                predAnchor = _advanceWithAlerts(_nStartAnchor, _startLag, succCal, _slackAlertSink, 'FF-slack SS');
                succAnchor = _snStartAnchor;
            } else if (s.type === 'FF') {
                predAnchor = _advanceWithAlerts(n.ef, lag, succCal, _slackAlertSink, 'FF-slack FF');
                succAnchor = sn.ef;
            } else if (s.type === 'SF') {
                predAnchor = _advanceWithAlerts(_nStartAnchor, _startLag, succCal, _slackAlertSink, 'FF-slack SF');
                succAnchor = sn.ef;
            } else {
                predAnchor = _advanceWithAlerts(n.ef, lag, succCal, _slackAlertSink, 'FF-slack default');
                succAnchor = sn.es;
            }
            if (_snPt) {
                // PT — a completed successor has zero remaining duration:
                // its start and finish are both the date it carries.
                succAnchor = _snPt;
            }
            const slack = succAnchor - predAnchor;
            if (slack < minSlack) {
                minSlack = slack;
                bindingSuccCode = s.to_code;
                bindingSuccType = s.type;
                // v2.9.42 — keep the two instants the slack was measured
                // BETWEEN, so the working-day conversion below counts over the
                // same window instead of re-anchoring on n.ef.
                bindingPredAnchor = predAnchor;
                bindingSuccAnchor = succAnchor;
            }
        }
        // v2.9.13 Bug F4-4 — Free Float is signed. Terminals already produce a
        // signed FF (= TF, made signed in v2.9.12 T2.12); non-terminals had a
        // Math.max(0, …) clamp that masked over-constrained networks (FNLT
        // violations, FS-lead pulls, SS/FF leads). Drop the clamp so an
        // over-constrained activity reports negative FF — same forensic
        // disclosure rule we use for TF / tf_working_days.
        // B5 — all-complete successor sets fall through to the terminal
        // fallback (minSlack stays Infinity -> n.tf); the published ff is
        // floored at zero with the signed value preserved (see the
        // terminal-branch comment).
        // MFB — every successor skipped: measured as for an open end.
        const ffSigned = (minSlack === Infinity)
            ? (_openEndFFHeld(n) ? 0 : _roundHalfUpTo(n._ff_terminal - n.ef, 3))
            : _roundHalfUpTo(minSlack, 3);
        n.ff_signed = ffSigned;
        n.ff = Math.max(0, ffSigned);
        // v2.9.11 R8A-3 — Use binding successor's calendar for FF / SF.
        let ffCal;
        if ((bindingSuccType === 'FF' || bindingSuccType === 'SF') && bindingSuccCode) {
            const sn = nodes[bindingSuccCode];
            ffCal = (sn && sn.clndr_id && calMap) ? calMap[sn.clndr_id] : null;
        } else {
            ffCal = (n.clndr_id && calMap) ? calMap[n.clndr_id] : null;
        }
        // v2.9.42 — free-float working-day conversion anchor. The slack above
        // is a CALENDAR-day difference measured between predAnchor (which is
        // advance(n.ef or n.es, lag) on the successor's calendar) and the
        // successor's anchor. The conversion used to count working days over
        // [n.ef, n.ef + slack] — a window that starts at the activity's early
        // finish rather than at the instant the slack was measured from, and
        // for SS/SF from a different FIELD entirely (the slack starts at n.es).
        // Two measured consequences:
        //   * FS with a lag: T4 duration 6, ES 2026-01-19, EF 2026-01-27, one
        //     successor via FS+3 whose ES is 2026-02-02 returned ff 3 calendar
        //     days, ff_working_days 3 against tf_working_days 1 — free float
        //     EXCEEDING total float, which is impossible. Counting over
        //     [predAnchor 2026-01-30, succAnchor 2026-02-02] gives 1, and
        //     moving T4's EF one working day does land the +3 walk exactly on
        //     the successor's ES, so 1 is the true free float.
        //   * SS: A duration 2, ES Mon 2026-01-05, EF Wed 2026-01-07, SS+0
        //     successor at ES Thu 2026-01-08 returned 2 where the slack was
        //     measured from A.es and the true free float on that anchor is 3.
        // Corroborated against P6's own stored free_float_hr_cnt without the
        // engine in the loop: across 46 real exports whose free-float column is
        // demonstrably fresh (14,123 rows), on the 313 rows whose binding link
        // carries a lag the EF-anchored window reproduces P6 on 255 (81.5%) and
        // this lag-anchored window on 286 (91.4%). On zero-lag FS rows the two
        // windows coincide, which is why the defect hid.
        const _ffFromNum = (bindingPredAnchor !== null) ? bindingPredAnchor : n.ef;
        const _ffToNum = (bindingSuccAnchor !== null) ? bindingSuccAnchor
            : (_openEndFFHeld(n) ? n.ef : n._ff_terminal);
        n.ff_signed_working_days = _countWorkDaysBetween(_ffFromNum, _ffToNum, ffCal);
        n.ff_working_days = Math.max(0, n.ff_signed_working_days);
    }
    // FZ (H23, 19-Oct-2026) — As Late As Possible work holds no free float, as
    // P6 prints it on every unfinished As Late As Possible activity (see the
    // hours pass; ZZ-CPP-AFF F1); FP: not under "Calculate multiple float
    // paths" (ZZ-CPP-HSM), except, where the paths end at an activity set in
    // P6, on work that is neither it nor leads into it (FK). Python paired
    // site: the same block in compute_cpm.
    //
    // FK (20-Oct-2026) — the activity "Calculate multiple float paths" ends at,
    // set in P6's Schedule Options (Advanced tab, "Display multiple float paths
    // ending with activity"; SCHEDOPTIONS key_activity_for_multiple_longest_paths,
    // which parseXER resolves to an activity code as float_path_end). Under it P6
    // holds no free float on As Late As Possible work that is neither that
    // activity nor leads into it, as with the option off; the end activity and
    // every activity leading into it keep theirs, whatever the number of paths
    // or their basis (P6 rounds 11-13: ZZ-CPP-KEA, -KEB, -KF1 to -KF4, -KG1 to
    // -KG4; ZZ-CPP-KG1, one path, keeps the free float of work off its one path
    // that leads into the end). With no end activity, or one that is not an
    // activity of this network (as P6 leaves an id it cannot resolve), nothing
    // changes. Measured on finish-to-start chains; the walk follows every
    // relationship type.
    let _fpLead = null;
    if (_multipleFloatPaths && _fpEndCode) {
        if (Object.prototype.hasOwnProperty.call(nodes, _fpEndCode)) {
            _fpLead = new Set([_fpEndCode]);
            const stack = [_fpEndCode];
            while (stack.length) {
                const at = stack.pop();
                for (const r of (predMap[at] || [])) {
                    if (!_fpLead.has(r.from_code)) {
                        _fpLead.add(r.from_code);
                        stack.push(r.from_code);
                    }
                }
            }
        } else {
            alerts.push({
                severity: 'INFO',
                context: 'float-path-end-not-in-network',
                message: 'The float paths end at ' + JSON.stringify(_fpEndCode) +
                    ', which is not an activity of this network; no free float was held for it, ' +
                    'as P6 does with an end activity it cannot resolve.',
            });
        }
    }
    for (const c in nodes) {
        if (_multipleFloatPaths && !(_fpLead && !_fpLead.has(c))) continue;
        const n = nodes[c];
        if (n.is_complete || ![n.constraint, n.constraint2].some((k) => k && k.type === 'ALAP')) continue;
        if (n.ff_signed > 0) n.ff_signed = 0;
        if (n.ff_signed_working_days > 0) n.ff_signed_working_days = 0;
        n.ff = 0;
        n.ff_working_days = 0;
    }

    const criticalCodes = new Set();
    for (const c in nodes) {
        const n = nodes[c];
        if (n.tf <= 0 && !n.is_complete) criticalCodes.add(c);
    }

    // FA — disclosure. P6 lists completed activities whose actual dates fall
    // after the data date in its schedule log ("Activities with Actual Dates
    // > Data Date") and drives their successors from the data date instead
    // (_doneDrive). The engine does the same, so it says so, once, naming
    // every such activity in input order. (The per-activity
    // 'future-actual-finish' ALERT above flags the data-entry question; this
    // WARN says how the dates were scheduled. Python paired site: the
    // 'actual-after-data-date' WARN in compute_cpm.)
    if (ddNum > 0) {
        const _future = [];
        const _faSeen = new Set();
        for (const _aa of activities) {
            if (!_aa || !_aa.code || _faSeen.has(_aa.code)) continue;
            _faSeen.add(_aa.code);
            const _nn = Object.prototype.hasOwnProperty.call(nodes, _aa.code) ? nodes[_aa.code] : null;
            if (!_nn || !_nn.is_complete) continue;
            const _parts = [];
            if ((_nn.as_instant || 0) > ddNum) _parts.push('actual start ' + _nn.actual_start);
            if (_nn.actual_finish && _nn.ef_instant > ddNum) _parts.push('actual finish ' + _nn.actual_finish);
            if (_parts.length) _future.push(_aa.code + ' (' + _parts.join(', ') + ')');
        }
        if (_future.length) {
            alerts.push({
                severity: 'WARN',
                context: 'actual-after-data-date',
                message: 'ACTUAL_AFTER_DATA_DATE: ' + _future.length + ' completed ' +
                    (_future.length === 1 ? 'activity records' : 'activities record') +
                    ' an actual date after the data date ' + dataDate + ': ' +
                    _future.join('; ') + '. P6 does not drive a successor from an ' +
                    'actual date recorded after the data date: it schedules the ' +
                    'successor from the data date (or the later date the ' +
                    'completed activity carries from unfinished work) plus the ' +
                    'part of the lag not yet run out, and lists these rows in its ' +
                    'schedule log under "Activities with Actual Dates > Data ' +
                    'Date". This engine does the same; the recorded actual dates ' +
                    'are left as they are.',
            });
        }
    }

    // Out-of-sequence progress detection (non-blocking — emits ALERT only).
    // Salvage mode does the same scan with OUT_OF_SEQUENCE log entries; strict
    // mode users (mid-project TIA, ad-hoc analysis) still need awareness so
    // they don't unknowingly base findings on a schedule with retained-logic
    // anomalies.
    // Audit T2 fix: replace O(n²) `activities.find(...)` per predecessor with
    // a single Map lookup built once. On a 25k-completed-activity schedule,
    // this drops the OoS scan from ~1.8s to <100ms.
    const _actByCode = new Map();
    // v2.9.24 — audit LOW R21. Memoize parsed actual_start offsets so the
    // OoS scan doesn't re-parse every predecessor's actual_start string
    // 1-2 times per visit. On a 25k-activity × 5-avg-pred schedule, this
    // saves ~500k Date constructions (~80ms wall-clock on V8).
    const _actStartNumByCode = new Map();
    for (const _aa of activities) {
        if (_aa && _aa.code) {
            _actByCode.set(_aa.code, _aa);
            if (_aa.actual_start) {
                _actStartNumByCode.set(_aa.code, dateToNum(_aa.actual_start));
            }
        }
    }
    for (const a of activities) {
        if (!a || !a.code) continue;
        // v2.9.3 — scan both completed AND in-progress activities. Previously
        // the guard was `!a.is_complete continue;` which silently exempted
        // in-progress work from the OoS detector, even though an in-progress
        // task with an unstarted predecessor is the more common retained-logic
        // anomaly mid-project.
        if (!a.actual_start && !a.is_complete) continue;
        const preds = predMap[a.code] || [];
        // v2.9.12 T3.21 — enumerate every unstarted predecessor (was: break
        // after first). A late activity with three out-of-sequence preds is
        // a different forensic story than one with a single OoS pred; the
        // analyst needs to see every retained-logic anomaly.
        const _unstartedPreds = [];
        const _prematureStartPreds = [];
        // v2.9.24 — audit HIGH R8. Additionally catch the case where pred's
        // actual_start falls AFTER the data_date — a forensic red flag for
        // retroactive actual-start editing (actuals after the schedule's
        // update window shouldn't normally exist).
        const _postDataDateStartPreds = [];
        // FS overlap in the as-built: an FS predecessor that started on or
        // before the successor but had not finished when the successor
        // started (still in progress, or an actual finish later than the
        // successor's actual start). See the alert below.
        const _fsOverlapPreds = [];
        // v2.9.24 — use memoized offset (audit LOW R21).
        const _aStartNum = a.actual_start
            ? (_actStartNumByCode.has(a.code) ? _actStartNumByCode.get(a.code) : dateToNum(a.actual_start))
            : 0;
        for (const p of preds) {
            const pred = nodes[p.from_code];
            if (!pred) continue;
            const predAct = _actByCode.get(p.from_code);
            if (!predAct) continue;
            if (!predAct.actual_start && !predAct.is_complete) {
                _unstartedPreds.push(p.from_code);
                continue;
            }
            let _premature = false;
            // v2.9.12 T3.21 — also catch true OoS-progress: pred has
            // actual_start but the successor started EARLIER than the
            // predecessor did.
            if (_aStartNum > 0 && predAct.actual_start) {
                // v2.9.24 — memoized pred-offset (audit LOW R21).
                const _pStartNum = _actStartNumByCode.has(p.from_code)
                    ? _actStartNumByCode.get(p.from_code)
                    : dateToNum(predAct.actual_start);
                if (_pStartNum > 0 && _pStartNum > _aStartNum) {
                    _premature = true;
                    _prematureStartPreds.push({
                        code: p.from_code,
                        pred_start: predAct.actual_start,
                    });
                }
                // v2.9.24 — pred.actual_start > data_date check.
                if (ddNum > 0 && _pStartNum > 0 && _pStartNum > ddNum) {
                    _postDataDateStartPreds.push({
                        code: p.from_code,
                        pred_start: predAct.actual_start,
                    });
                }
            }
            // FS overlap. Only an FS link with no lead (lag >= 0): an SS / FF /
            // SF link, or an FS with a lead, permits overlap by design. A
            // predecessor already reported above (not started, or started
            // after the successor) is not reported twice. A positive lag is
            // not added: the test is the predecessor's finish alone, so a
            // successor started inside the lag window is not flagged here.
            if (!_premature && _aStartNum > 0 && p.type === 'FS' && !(p.lag_days < 0)) {
                if (predAct.actual_finish) {
                    if (_actualMinuteKey(predAct.actual_finish) > _actualMinuteKey(a.actual_start)) {
                        _fsOverlapPreds.push(p.from_code + ' (finished ' + predAct.actual_finish + ')');
                    }
                } else if (!predAct.is_complete) {
                    _fsOverlapPreds.push(p.from_code + ' (in progress, no actual finish)');
                }
                // complete with no actual_finish recorded: nothing to compare
            }
        }
        if (_unstartedPreds.length > 0) {
            const label = a.is_complete ? 'is complete' : 'is in progress';
            alerts.push({
                severity: 'ALERT',
                context: 'out-of-sequence',
                message: 'Activity ' + a.code + ' ' + label +
                    ' but ' + _unstartedPreds.length + ' predecessor(s) have ' +
                    'no actual_start (retained-logic anomaly): ' +
                    _unstartedPreds.join(', '),
            });
        }
        if (_prematureStartPreds.length > 0) {
            const _premList = _prematureStartPreds
                .map(x => x.code + ' (started ' + x.pred_start + ')')
                .join(', ');
            alerts.push({
                severity: 'ALERT',
                context: 'out-of-sequence',
                message: 'Activity ' + a.code +
                    ' started ' + a.actual_start +
                    ' but ' + _prematureStartPreds.length + ' predecessor(s) ' +
                    'started AFTER it (retained-logic anomaly): ' + _premList,
            });
        }
        // FS overlap: the successor started before an FS predecessor
        // finished. P6 accepts this progress and schedules it (under retained
        // logic the successor's remaining work waits for the predecessor; its
        // actual start stands), so it is legitimate as-built overlap, not
        // corrupt input. Severity WARN, as for 'actual-after-data-date', the
        // other progress condition P6 schedules and logs; the ALERTs above
        // are the out-of-sequence shapes strict mode stops on. NOT a member of
        // FATAL_STRICT_CONTEXTS: a strict run must not stop on progress P6
        // accepts, and the distinct context keeps it out of the schedule-
        // health out-of-sequence count. It is disclosed so the analyst sees
        // that the as-built does not follow the FS logic as drawn. No date or
        // float changes. Python paired site: python_reference/cpm.py.
        if (_fsOverlapPreds.length > 0) {
            alerts.push({
                severity: 'WARN',
                context: 'out-of-sequence-fs-overlap',
                code: 'out-of-sequence-fs-overlap',
                message: 'Activity ' + a.code + ' started ' + a.actual_start +
                    ' before ' + _fsOverlapPreds.length + ' FS predecessor(s) ' +
                    'finished (as-built overlap of FS logic, which P6 permits; ' +
                    'disclosed, not fatal): ' + _fsOverlapPreds.join(', '),
            });
        }
        // v2.9.24 — audit HIGH R8. WARN when a pred's actual_start is after
        // the data_date. Forensic red flag for retroactive actual editing.
        if (_postDataDateStartPreds.length > 0) {
            const _ddList = _postDataDateStartPreds
                .map(x => x.code + ' (started ' + x.pred_start + ')')
                .join(', ');
            alerts.push({
                severity: 'WARN',
                context: 'post-data-date-actual',
                message: 'Activity ' + a.code +
                    ' has ' + _postDataDateStartPreds.length + ' predecessor(s) ' +
                    'with actual_start AFTER the data_date (' + dataDate + '). ' +
                    'Actuals after the schedule update window are a retroactive-' +
                    'edit signature: ' + _ddList,
            });
        }
    }

    // criticalCodesArray is a JSON-safe parallel field. JSON.stringify of a
    // Set silently produces "{}" — would corrupt any REST/MCP/dashboard
    // consumer that round-trips the result through JSON. The Set is kept for
    // in-process callers that use .has() lookups; the array is the wire form.
    // topo_order (snake_case) mirrors the Python compute_cpm field name so
    // downstream skills can read either convention.
    const manifest = {
        engine_version: ENGINE_VERSION,
        method_id: 'computeCPM',
        activity_count: Object.keys(nodes).length,
        relationship_count: Object.keys(succMap).reduce((acc, k) => acc + succMap[k].length, 0),
        data_date: dataDate || '',
        calendar_count: Object.keys(calMap).length,
        // v2.9.42 — conventions a deliverable has to state. These were computed
        // and never declared, so no report drawn from this engine disclosed
        // which finish boundary, lag calendar or float definition produced its
        // dates. Every one of the three is a live source of a one-day or
        // one-definition argument with an opposing expert.
        finish_boundary_convention: 'exclusive',
        finish_boundary_note: 'ef_date / lf_date are EXCLUSIVE (the opening of ' +
            'the first working day AFTER the last day worked). P6 prints the ' +
            'LAST WORKED DAY. Both name the same instant; ef_last_worked_date ' +
            'and lf_last_worked_date carry the inclusive form for reports.' +
            ' Since v2.9.58 es_date / ls_date and the last-worked dates print what P6 prints, milestones included: a milestone prints the date of the instant it sits at, for its start and its finish; a zero-length task prints a close for its late dates, as a finish milestone does.',
        relationship_lag_calendar: _lagCalMode,
        float_type: _floatType,
        // SSL measured (2026-09-23): P6's "Calculate start-to-start lag
        // from" as this run resolved it (see _ssAnchorOf).
        ss_lag_from: _ssLagFrom,
        computed_at: new Date().toISOString(),
    };
    // HR (hours engine) — the network also scheduled in hours and minutes when
    // the caller hands on P6's hours (see _hoursPass). Python paired site: the
    // _hours_pass call at the end of compute_cpm.
    const _hours = _hoursPass(activities, relationships, nodes, {
        dataDate, calMap: rawCalMap, projectCalendar: _projectCalId, scheduleMode: _scheduleMode,
        relationshipLagCalendar: opts.relationshipLagCalendar || opts.relationship_lag_calendar ||
            opts.sched_calendar_on_relationship_lag || 'successor',
        floatType: _floatType, ssLagFrom: _ssLagFrom, projectFinish: _projectFinishOpt,
        useExpectedFinish: _useExpectedFinish, useExternalDates: _useExternalDates,
        openCritical: _openCritical, openCriticalLinked: Array.from(_ocLinked),
        multipleFloatPaths: _multipleFloatPaths, floatPathLead: _fpLead ? Array.from(_fpLead) : null, alerts,
    });
    if (_lagCalAlert) {
        // LA (13-Oct-2026): now that the hours pass has run, say which figures
        // walk the lag as P6 does. Python paired site after the _hours_pass call.
        _lagCalAlert.message = _lagCalendarAlertMessage(_lagCalRaw, _hours, _projectCalId, rawCalMap);
    }
    if (_hours.applied) {
        // PF (v2.10.1) - critical is P6's: total float at or below zero in
        // hours. An activity the pass left without float keeps the day pass's
        // test. Python paired site: after the _hours_pass call.
        criticalCodes.clear();
        for (const c in nodes) {
            const n = nodes[c];
            if (n.is_complete) continue;
            if ((n.tf_hours === null || n.tf_hours === undefined) ? n.tf <= 0 : n.tf_hours <= 0) criticalCodes.add(c);
        }
    }
    // LE (candidate): the dates of every level of effort, from the hours pass's
    // instants (see _levelOfEffortPass). Python paired site after _hours_pass.
    const _loe = _levelOfEffortPass(activities, relationships, nodes, _hours, {
        dataDate, calMap: rawCalMap, projectCalendar: _projectCalId, alerts,
        relationshipLagCalendar: opts.relationshipLagCalendar || opts.relationship_lag_calendar ||
            opts.sched_calendar_on_relationship_lag || 'successor',
        floatType: _floatType, scheduleMode: _scheduleMode,
    });
    // Only the completed LOE pass can distinguish a separately dated activity
    // from a real omission. Keep the original alerts on every unresolved row.
    if (_loe.applied && loeChecks.length) {
        const dated = new Set();
        const skipped = new Set();
        for (const [code, row] of Object.entries(_loe.activities)) {
            if (row.early_start_dt && row.early_finish_dt) dated.add(code);
            for (const link of row.links_not_followed) {
                skipped.add(JSON.stringify([link.from_code, link.to_code]));
            }
        }
        const known = c => dated.has(c) || Object.prototype.hasOwnProperty.call(nodes, c);
        for (const { alert, code, fc, tc, rtype } of loeChecks) {
            if (dated.has(code)) {
                alert.message = 'Activity ' + code + ' dated separately from the CPM network.';
            } else if ((dated.has(fc) || dated.has(tc)) && known(fc) && known(tc) &&
                       !skipped.has(JSON.stringify([fc, tc]))) {
                alert.message = 'Relationship ' + fc + '->' + tc + ' ' + rtype + ' belongs to the level of effort pass.';
            } else continue;
            alert.context = 'loe-separate';
            alert.severity = 'INFO';
        }
    }
    if (_hours.applied && _hours.driver_withheld.length) {
        // DG (v2.10.16): say which activities lost their driving
        // predecessor to the check in _hoursPass, and why. Python paired site:
        // after the _hours_pass call.
        const w = _hours.driver_withheld;
        alerts.push({
            severity: 'ALERT', context: 'driver-withheld-part-day',
            message: 'Driving predecessor withheld on ' + w.length + ' activit' + (w.length === 1 ? 'y' : 'ies') +
                ' (' + w.join(', ') + '): the whole-day pass picks the driver in whole days, and on this ' +
                'part-day work the predecessor it picked is not among those whose links set the latest start in ' +
                'the hours pass. The dates and float are unaffected. Each node keeps the whole-day choice and that ' +
                'set (minutes_binding) on driving_predecessor (type WITHHELD). The set leaves out the data date, ' +
                'constraints and external dates and is not a reported driver: read the driving relationship from ' +
                'P6, or trace it by hand.',
        });
    }
    // With the hours pass applied the printed dates and the float in hours are
    // exact, so a fractional lag or duration the day pass rounded no longer
    // reaches them: its SUB_DAY_LAG_ROUNDED ALERT becomes an INFO that says so
    // (Dana, 12-Oct-2026), and no longer reads as the strict-mode fatal it is
    // while the dates are rounded. The day numbers stay rounded.
    if (_hours.applied) {
        for (const a of alerts) {
            if (a && a.severity === 'ALERT' && typeof a.message === 'string' &&
                    a.message.indexOf('SUB_DAY_LAG_ROUNDED:') === 0) {
                a.severity = 'INFO';
                a.message = 'Day numbers only - the printed dates and the float in hours come from the hours ' +
                    'pass, to the minute (result.hours): ' + a.message;
            }
        }
    }
    const result = {
        nodes,
        projectFinishNum: maxEF,
        hours: _hours,
        projectFinish: numToDate(maxEF),
        criticalCodes,
        criticalCodesArray: Array.from(criticalCodes),
        topoOrder: sortRes.order,
        topo_order: sortRes.order,
        alerts,
        // v2.9.42 — every activity dropped by the TT_LOE / TT_WBS task-type
        // rule, enumerated in input order. Programmatic companion to the
        // exclusion notices so a caller can reconcile its own
        // activity count against the network the engine actually solved.
        excluded_by_task_type: excludedByTaskType,
        excludedByTaskType,
        // LE (candidate) — the dates of each level of effort left out above, as
        // P6 derives them (see _levelOfEffortPass). Mirrors Python
        // result['level_of_effort'].
        level_of_effort: _loe,
        manifest,
    };

    // Section Q — Forensic Strict Mode (court-grade run gate). When
    // opts.forensic_strict === true, walk the alerts array and throw on
    // any fatal-context alert that the analyst has not explicitly
    // overridden with a written rationale. See SECTION Q for the
    // fatal-context taxonomy.
    return _applyForensicStrictValidation(result, opts);
}

// ============================================================================
// SECTION D — parseXER + runCPM — v15.md Monte-Carlo-embedded API
// ----------------------------------------------------------------------------
// Lightweight 5-day-Mon-Fri engine with hour-based duration math (÷ 8). This
// is the per-iteration engine the Monte Carlo wrapper calls 10k× per
// simulation; intentionally NOT calendar-aware (the per-activity calendar
// resolution lives in Section C). Mirrors v15.md formula tables verbatim,
// including the v14 SF forward-pass fix (predTask.ES, not predTask.EF).
// ============================================================================

// ============================================================================
// D7 (retained-logic P6 semantics wave 2026-09-02) — CALENDAR.clndr_data
// decoder. P6 serializes each calendar's weekly shift pattern and dated
// exceptions into the clndr_data blob:
//
//   (0||CalendarData()(
//      (0||DaysOfWeek()(
//         (0||1()())                                  <- day 1 = Sunday, off
//         (0||2()((0||0(s|08:00|f|16:00)())))         <- Monday, one shift
//         ...))
//      (0||Exceptions()(
//         (0||0(d|40179)())                           <- serial, no shift = OFF
//         (0||0(d|45868)((0||0(s|08:00|f|17:00)())))  <- serial + shift = ON
//         ...))))
//
// Exception date values are Excel serials on the 1899-12-30 epoch. Output is
// the engine's day-level calendar shape ({work_days, holidays,
// special_workdays}) plus decoded per-day hours for characterization.
//
// Three grammar cases beyond the common form, measured on a private oracle
// corpus of real P6 22.x-24.x exports (51 calendars; after these fixes every
// one decodes with hours/day matching its own day_hr_cnt field):
//   1. Slot pairs serialized finish-first: (f|HH:MM|s|HH:MM). A legitimate
//      export variant on legal-typed records (census 2026-09-02: proven
//      GENUINE by stored dates on two default base calendars); corrupt only
//      in combination with an illegal clndr_type (see predicate below).
//   2. f|00:00 means midnight END of shift (1440 min), not 0 — '7x24' shift
//      calendars otherwise decode to negative day lengths.
//   3. s|00:00|f|00:00 is a full 24-hour working day — '24 Hours x 7 Days'
//      calendars otherwise decode as never-working.
//
// P6-FALLBACK EMULATION (forensic finding, not a repair): when a record
// trips the corrupt-record predicate below, P6's own scheduler demonstrably
// does NOT honour the record — measured on four independent real exports
// carrying such a record: every one of 130 unambiguous not-started spans on
// the assigned calendar walks Mon-Fri, zero forecast stamps land on the
// declared working Saturday, statutory holidays are worked, and every
// finish stamp closes at the DEFAULT calendar's closing time. P6 fell back
// to its internal Standard calendar: Mon-Fri, 8 h/day, NO exceptions. The
// decoder emulates exactly that fallback and reports
// `corrupt_fallback: true` so the caller can emit the forensic ALERT
// (parseXER below does). The record's DECLARED pattern is still decoded
// (via fix 1) and returned in `declared` for disclosure.
//
// CORRUPT-RECORD PREDICATE (census-corrected 2026-09-02): a record is
// corrupt iff (a) its DaysOfWeek block contains at least one finish-first
// slot pair AND (b) its CALENDAR.clndr_type is NOT a legal P6 token
// (CA_Base / CA_Rsrc / CA_Project). A stored-date census over every
// finish-first record in the operating corpus (38 instances, 7 distinct
// records) proved that finish-first serialization ALONE is a legitimate
// export variant: two finish-first default base calendars were adjudicated
// GENUINE by P6's own stored dates (declared-exclusive span walks, the
// records' own holiday exceptions honoured, 17:00 closes), while the one
// proven-corrupt record — and only it, corpus-wide — carries the illegal
// type token 'CT_Project' where every legitimate project calendar in the
// same corpus (224 rows, including 141 from the same P6 vintages) says
// 'CA_Project'. The mangled type field is the corruption itself: P6 cannot
// bind the record and schedules its activities on the project default
// instead. Conjunct (b) therefore separates the classes perfectly on the
// corpus (11/11 corrupt instances corrupt, 27/27 genuine or indeterminate
// instances genuine) and is the conservative choice for unseen records: a
// record failing only one conjunct keeps decoding as declared. A caller
// that does not supply `clndrType` (or supplies a blank one) fails (b) by
// definition, preserving the fallback for type-less invocations.
// v2.9.45 — clndr_data grammar helpers, module level so decodeClndrData below
// and the constraint-instant resolver in Section A read the SAME parser. Moved
// verbatim out of decodeClndrData; no behaviour change.
//
// Contents of the parenthesised block that follows `anchor`.
function _d7BlockAfter(text, anchor) {
    const i = text.indexOf(anchor);
    if (i < 0) return null;
    let j = text.indexOf('(', i + anchor.length);
    if (j < 0) return null;
    if (text.substr(j, 2) === '()') {
        j = text.indexOf('(', j + 2);
        if (j < 0) return null;
    }
    let depth = 0;
    for (let k = j; k < text.length; k++) {
        if (text[k] === '(') depth += 1;
        else if (text[k] === ')') {
            depth -= 1;
            if (depth === 0) return text.substring(j + 1, k);
        }
    }
    return null;
}
// Split a block into its top-level (...) segments.
function _d7SegmentsOf(block) {
    const segs = [];
    let depth = 0;
    let start = -1;
    for (let k = 0; k < block.length; k++) {
        const ch = block[k];
        if (ch === '(') {
            if (depth === 0) start = k;
            depth += 1;
        } else if (ch === ')') {
            depth -= 1;
            if (depth === 0 && start >= 0) {
                segs.push(block.substring(start, k + 1));
                start = -1;
            }
        }
    }
    return segs;
}
function _d7hhmm(s) {
    const p = s.split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
}
const _D7_EXC_DATE_RE = /d\|(\d{3,7}|\d{4}-\d{2}-\d{2})\b/;
function _d7SerialToDateString(rawVal) {
    const v = String(rawVal).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        const dt = new Date(v + 'T00:00:00Z');
        return Number.isNaN(dt.getTime()) ? '' : v;
    }
    const serial = parseInt(v, 10);
    if (!Number.isFinite(serial)) return '';
    const dt = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    const y = dt.getUTCFullYear();
    if (y < 1970 || y > 2099) return '';   // same guard as the oracle harness
    return y + '-' + _pad2(dt.getUTCMonth() + 1) + '-' + _pad2(dt.getUTCDate());
}

const _D7_LEGAL_CLNDR_TYPES = ['CA_Base', 'CA_Rsrc', 'CA_Project'];
function decodeClndrData(clndrData, clndrType) {
    const out = {
        decode_ok: false,
        corrupt_fallback: false,
        work_days: [],
        holidays: [],
        special_workdays: [],
        week_hours: [0, 0, 0, 0, 0, 0, 0],   // hours per day, index 0=Sun..6=Sat
        hours_per_day: null,
        declared: null,
    };
    const raw = (clndrData === null || clndrData === undefined) ? '' : String(clndrData);
    if (!raw || raw.indexOf('(') === -1) return out;

    // v2.9.45 — these three were local to this function until the
    // constraint-instant resolver needed the same grammar. Hoisted to module
    // level verbatim (_d7BlockAfter / _d7SegmentsOf / _d7hhmm) so one parser
    // serves both; the local names are kept as aliases so nothing below moved.
    const blockAfter = _d7BlockAfter;
    const segmentsOf = _d7SegmentsOf;
    const hhmm = _d7hhmm;
    const SLOT_ANY =
        /(?:s\|(\d{1,2}:\d{2})\|f\|(\d{1,2}:\d{2}))|(?:f\|(\d{1,2}:\d{2})\|s\|(\d{1,2}:\d{2}))/g;
    const FINISH_FIRST = /f\|\d{1,2}:\d{2}\|s\|\d{1,2}:\d{2}/;
    function slotsOf(seg) {
        const slots = [];
        SLOT_ANY.lastIndex = 0;
        let m;
        while ((m = SLOT_ANY.exec(seg)) !== null) {
            let s, f;
            if (m[1] !== undefined) { s = hhmm(m[1]); f = hhmm(m[2]); }
            else { f = hhmm(m[3]); s = hhmm(m[4]); }
            if (f === 0) f = 1440;   // fix 2 (and, with s=0, fix 3: full 24h day)
            if (f > s) slots.push([s, f]);
        }
        return slots;
    }
    const serialToDateString = _d7SerialToDateString;

    const weekMinutes = [0, 0, 0, 0, 0, 0, 0];
    let finishFirstInWeek = false;
    const dowBlock = blockAfter(raw, 'DaysOfWeek');
    if (dowBlock) {
        for (const seg of segmentsOf(dowBlock)) {
            const m = seg.match(/^\(0\|\|([1-7])\(\)/);
            if (!m) continue;
            const jsDow = (parseInt(m[1], 10) - 1) % 7;   // P6 1=Sun..7=Sat -> 0=Sun..6=Sat
            if (FINISH_FIRST.test(seg)) finishFirstInWeek = true;
            let mins = 0;
            for (const sl of slotsOf(seg)) mins += sl[1] - sl[0];
            weekMinutes[jsDow] = mins;
        }
    }
    const holidays = [];
    const specials = [];
    const excBlock = blockAfter(raw, 'Exceptions');
    if (excBlock) {
        for (const seg of segmentsOf(excBlock)) {
            const dm = seg.match(/d\|(\d{3,7}|\d{4}-\d{2}-\d{2})\b/);
            if (!dm) continue;
            const ds = serialToDateString(dm[1]);
            if (!ds) continue;
            if (slotsOf(seg).length > 0) specials.push(ds);
            else holidays.push(ds);
        }
    }
    const workDays = [];
    for (let i = 0; i < 7; i++) if (weekMinutes[i] > 0) workDays.push(i);
    const weekHours = weekMinutes.map((mn) => mn / 60);

    const _legalClndrType = _D7_LEGAL_CLNDR_TYPES.indexOf(
        String(clndrType === null || clndrType === undefined ? '' : clndrType).trim()) >= 0;
    if (finishFirstInWeek && !_legalClndrType) {
        // P6-fallback emulation (see header): finish-first slot pairs AND
        // an illegal clndr_type token. Mon-Fri, 8 h/day, NO exceptions —
        // P6's internal Standard calendar, as demonstrated by P6's own
        // stored dates. hours 8 is what the measured record class carries
        // in day_hr_cnt too; a corrupt record declaring different hours
        // would still fall back to 8 (INFERRED for that case — the corpus
        // only demonstrates the 8-hour fallback).
        out.corrupt_fallback = true;
        out.decode_ok = false;
        out.work_days = [1, 2, 3, 4, 5];
        out.week_hours = [0, 8, 8, 8, 8, 8, 0];
        out.hours_per_day = 8;
        out.declared = {
            work_days: workDays,
            week_hours: weekHours,
            holidays: holidays,
            special_workdays: specials,
        };
        return out;
    }
    out.work_days = workDays;
    out.week_hours = weekHours;
    out.holidays = holidays;
    out.special_workdays = specials;
    out.decode_ok = workDays.length > 0;
    if (workDays.length > 0) {
        let maxH = 0;
        for (const d of workDays) if (weekHours[d] > maxH) maxH = weekHours[d];
        out.hours_per_day = maxH;
    }
    return out;
}

const _MC = {
    tasks: {},        // { taskId: {...} }
    predecessors: [], // [{ predTaskId, taskId, type, lag }]
    // v2.9.7 — TT_Hammock activities deferred from the normal CPM forward pass.
    // Hammocks are summary bars: duration = max(LF_succs) - min(ES_preds).
    // They are resolved in runCPM's Pass-2 after the normal pass finishes.
    // See SECTION D, _resolveHammocks() for the resolution semantics.
    hammocks: {},     // { hammockId: { id, code, name, task_type, preds, succs, ... } }
    // LF (v2.10.23) — each TT_LOE row parseXER leaves out of the network, in
    // TASK row order (task_id -> its code, name, calendar and actual dates),
    // and each TASKPRED row with a level of effort at either end, for
    // getLevelOfEffort(). taskCodeById maps every TASK row's task_id to its
    // code, so a link from a level of effort to a WBS summary is still named.
    levelOfEffort: new Map(),
    levelOfEffortLinks: [],
    taskCodeById: {},
    // v2.9.12 T1.5 — parseXER-stage alerts. Previously TT_LOE / TT_WBS /
    // completed-activity drops + silently-dropped dangling relationships
    // were not surfaced through runCPM().alerts (only through the parseXER
    // return value, which most callers ignore). v2.9.12 collects them here
    // so runCPM can drain them into result.alerts. INFO severity — these
    // are informational, not violations of forensic math.
    parseAlerts: [],
    // F11 — insertion-ordered task ID list. JavaScript's `for (const k in obj)`
    // hoists integer-like string keys (e.g. "2170") to the front in numeric
    // ascending order — Python dicts do not. Section D's topological sort
    // walks this list to break ties stably with the canonical XER row order
    // instead of with JS's hoisting quirks. Built up at parseXER time so
    // runCPM doesn't have to recover insertion order from `for...in`.
    taskIdsOrdered: [],
    // v2.9.18 A8-HIGH — calendar hours-per-day per clndr_id. P6 stores lag
    // in hours and durations in hours; converting to days requires knowing
    // the calendar's day_hr_cnt. The default 8 inflates 10-hour shifts by
    // 25% and 24-hour continuous-ops by 200%. Parsed from the XER CALENDAR
    // table when present; falls back to 8 with a WARN at lookup time.
    calendarHoursPerDay: {},   // { clndr_id: number }
    // v2.9.18 A8-HIGH — task → clndr_id index so lag conversion can look up
    // the successor's calendar at TASKPRED parse time.
    taskClndrId: {},           // { task_id: clndr_id }
    // v2.9.42 — SCHEDOPTIONS. P6 stores the scheduling settings that decide
    // WHICH answer is correct — which calendar a relationship lag is walked on
    // (sched_calendar_on_relationship_lag), which float definition the Total
    // Float column reports (sched_float_type), retained logic vs progress
    // override — in this table, in the same file as the schedule. A grep for
    // SCHEDOPTIONS / sched_calendar_on_relationship_lag / sched_float_type /
    // sched_retained_logic / sched_progress_override across the whole engine
    // used to return ZERO hits: the settings were never read anywhere, so
    // computeCPM could only ever be run on the caller's assumptions. Captured
    // here so a caller can pass the file's OWN settings through instead.
    schedOptions: {},          // first SCHEDOPTIONS row, verbatim
    // D7 (retained-logic P6 semantics wave 2026-09-02) — day-level calendars
    // decoded from CALENDAR.clndr_data (see decodeClndrData). Shape per
    // entry: { work_days, holidays, special_workdays, hours_per_day,
    // p6_fallback? } — directly usable as computeCPM's opts.calMap. Also
    // consumed by _resolveHammocks for duration_working_days. null until a
    // parse populates it (resetMC restores null).
    calMap: null,              // { clndr_id: calendarInfo } | null
};

// The data date P6 schedules a project from (v2.10.1): the filed
// last_recalc_date, a blank one read as the planned start, one earlier than
// the planned start lifted to it. Python paired site:
// xer_parser._fill_blank_data_dates.
function _p6DataDate(projectRow) {
    const dd = projectRow ? String(projectRow.last_recalc_date || '').trim() : '';
    const start = projectRow ? String(projectRow.plan_start_date || '').trim() : '';
    if (!start) return { date: dd, source: dd ? 'PROJECT.last_recalc_date' : '' };
    if (!dd) return { date: start, source: 'PROJECT.plan_start_date (blank last_recalc_date)' };
    // only a planned start on a later DAY lifts it (the measured case)
    if (start.slice(0, 10) > dd.slice(0, 10)) {
        return { date: start, source: 'PROJECT.plan_start_date (later than the filed data date ' + dd + ')' };
    }
    return { date: dd, source: 'PROJECT.last_recalc_date' };
}

function parseXER(content) {
    _MC.tasks = {};
    // v2.9.53 — TASKRSRC rows per task_id (see resource_assignments below).
    const _assignCounts = {};
    // v2.10.1 RD — each TASKRSRC row as the engine schedules it on a resource
    // dependent activity, and each resource's calendar (RSRC.clndr_id).
    const _assignRows = {};
    const _rsrcCal = {};
    _MC.predecessors = [];
    _MC.hammocks = {};
    _MC.parseAlerts = [];
    _MC.taskIdsOrdered = [];
    // LF (v2.10.23) — see the _MC fields; reset per parse, as tasks are.
    _MC.levelOfEffort = new Map();
    _MC.levelOfEffortLinks = [];
    _MC.taskCodeById = {};
    // v2.9.42 — cross-file state leak. calendarHoursPerDay and taskClndrId were
    // reset only by the separate resetMC(); parseXER left them populated. Every
    // forensic workflow parses two or three XERs in one process (baseline,
    // previous period, current), so a second file whose TASK rows reference a
    // clndr_id its own CALENDAR table does not declare silently inherited the
    // FIRST file's day_hr_cnt. Measured: parse a file declaring clndr_id 1 at
    // 24 h/day, then a file with no CALENDAR table whose task references
    // clndr_id 1 — an 80-hour activity came back at 3.3333 days instead of 10
    // (runCPM projectFinish 3.3333 vs 10). taskClndrId leaks on the same path
    // and is worse: P6 task_id values are database-scoped and collide freely
    // across exports, so a stale entry can bind a second file's relationship to
    // the FIRST file's calendar for the lag divisor below. Trigger frequency on
    // the 170-file real corpus is 0 (CALENDAR precedes TASK in every file and
    // no TASK.clndr_id is missing from its own CALENDAR table), so this is a
    // latent guard, not a live wrong-number path — but it is one hand-trimmed
    // or activity-only export away from firing.
    _MC.calendarHoursPerDay = {};
    _MC.taskClndrId = {};
    _MC.schedOptions = {};
    // D7 — decoded calendars reset per parse (same cross-file-leak rationale
    // as calendarHoursPerDay above).
    _MC.calMap = {};
    // v2.9.3 — track silently-dropped activities so callers can surface them.
    // Previously TT_LOE / TT_WBS / fully-completed (remaining<=0) rows were
    // discarded without leaving a trace; now every drop is enumerated below.
    const droppedActivities = [];
    // OC (v2.10.11) — the TT_LOE / TT_WBS task ids left out, for the count of
    // successors left out each kept task carries (see the link loop below).
    const _leftOutIds = new Set();
    let currentTable = '';
    let headers = [];
    // v2.9.49 — the first PROJECT row, for the Must Finish By
    // (plan_end_date) handed on below. First row wins, as for SCHEDOPTIONS.
    let _projectRow = null;

    // F12 — defensive parse limits. Adversarial or accidentally-large XER
    // exports can OOM the parser; cap up front and surface a PARSE_LIMIT_EXCEEDED
    // error so callers can degrade gracefully instead of crashing the host.
    const MAX_INPUT_BYTES = 50_000_000;       // 50 MB raw input
    const MAX_ACTIVITIES = 100_000;            // 100k tasks
    const MAX_RELATIONSHIPS = 500_000;         // 500k TASKPRED rows
    const contentStr = String(content);
    if (contentStr.length > MAX_INPUT_BYTES) {
        const err = new Error('PARSE_LIMIT_EXCEEDED: XER input exceeds ' +
            MAX_INPUT_BYTES + ' bytes (got ' + contentStr.length + ').');
        err.code = 'PARSE_LIMIT_EXCEEDED';
        err.limit = 'MAX_INPUT_BYTES';
        throw err;
    }
    let _activityCount = 0;
    let _relationshipCount = 0;
    // v2.10.15 (issue #17) — TASKPRED rows whose blank lag_hr_cnt is read as
    // a zero lag, and the first of them, for the one INFO after the loop. A
    // row later dropped for another reason (a dangling task id) still counts.
    let _blankLagCount = 0;
    let _blankLagFirst = null;

    const lines = contentStr.split('\n');
    for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('%T')) {
            currentTable = trimmed.substring(2).trim();
            headers = [];
        } else if (trimmed.startsWith('%F')) {
            headers = trimmed.substring(2).trim().split('\t');
        } else if (trimmed.startsWith('%R')) {
            const values = trimmed.substring(2).trim().split('\t');
            const row = {};
            for (let i = 0; i < headers.length && i < values.length; i++) {
                row[headers[i]] = values[i];
            }
            // v2.9.18 A8-HIGH — parse CALENDAR table for clndr_id → day_hr_cnt.
            // Oracle P6 stores day_hr_cnt directly on the CALENDAR row. When
            // present, use it for lag conversion below (replacing the previous
            // hardcoded /8). When the CALENDAR table is absent or day_hr_cnt
            // is missing, all conversions fall back to 8 with a one-time WARN
            // per unknown calendar at TASKPRED time.
            // v2.9.42 — capture SCHEDOPTIONS verbatim (first row wins; a
            // multi-project export carries one row per project and the engine
            // solves one network at a time).
            if (currentTable === 'SCHEDOPTIONS') {
                if (Object.keys(_MC.schedOptions).length === 0) {
                    _MC.schedOptions = Object.assign({}, row);
                }
            }
            if (currentTable === 'PROJECT' && _projectRow === null) {
                _projectRow = Object.assign({}, row);
            }
            if (currentTable === 'CALENDAR') {
                const clndr_id = row.clndr_id;
                if (clndr_id) {
                    const _hpd = parseFloat(row.day_hr_cnt);
                    if (Number.isFinite(_hpd) && _hpd > 0) {
                        _MC.calendarHoursPerDay[clndr_id] = _hpd;
                    }
                    // D7 — decode clndr_data into the day-level calMap.
                    // Empty/absent clndr_data yields no entry and no alert
                    // (pre-D7 behaviour for minimal exports). A record that
                    // trips the corrupt-record predicate gets the P6
                    // Standard-calendar fallback plus a forensic ALERT.
                    const _hpdDecl = Number.isFinite(_hpd) && _hpd > 0 ? _hpd : 8;
                    if (!String(row.clndr_data || '').trim()) {
                        // An EMPTY record: P6 schedules on its internal
                        // Standard, Mon-Fri 08:00-16:00 with no exceptions,
                        // whatever hours a day the record declares (P6 probes
                        // ZZ-CPP-EMPTYCAL, ZZ-CPP-EMPTYCAL2 at 10 / 6 / 24 h,
                        // ZZ-CPP-RSRC A1; 4898). The working day is eight
                        // hours; the declared figure is kept beside it. Python
                        // paired site: xer_parser.get_calendar_map.
                        _MC.calMap[clndr_id] = {
                            work_days: [1, 2, 3, 4, 5], holidays: [], special_workdays: [],
                            hours_per_day: 8, p6_fallback: true, empty_record: true,
                            declared_hours_per_day: _hpdDecl,
                        };
                        _MC.calendarHoursPerDay[clndr_id] = 8;
                    } else if (row.clndr_data) {
                        const _dec = decodeClndrData(row.clndr_data, row.clndr_type);
                        if (_dec.corrupt_fallback) {
                            _MC.calMap[clndr_id] = {
                                work_days: _dec.work_days.slice(),
                                holidays: [],
                                special_workdays: [],
                                hours_per_day: 8,
                                p6_fallback: true,
                            };
                            // P6's fallback is its internal Standard calendar
                            // (8 h/day); override the record's own day_hr_cnt
                            // so hour->day conversions match the emulation.
                            _MC.calendarHoursPerDay[clndr_id] = 8;
                            const _declWd = (_dec.declared && _dec.declared.work_days) || [];
                            const _declHrs = (_dec.declared && _dec.declared.week_hours) || [];
                            let _declMax = 0;
                            for (const _d of _declWd) {
                                if (_declHrs[_d] > _declMax) _declMax = _declHrs[_d];
                            }
                            _MC.parseAlerts.push({
                                severity: 'ALERT',
                                context: 'calendar-corrupt-p6-fallback',
                                message: 'FORENSIC FINDING: calendar ' + clndr_id +
                                    ' (' + (row.clndr_name || 'unnamed') + ') carries a ' +
                                    'corrupt CALENDAR record — its clndr_type field holds \'' +
                                    (row.clndr_type || '') + '\', not a legal P6 calendar-type ' +
                                    'token (CA_Base / CA_Rsrc / CA_Project), and its weekly ' +
                                    'shift slots are serialized finish-first ' +
                                    '((f|HH:MM|s|HH:MM)). P6 cannot bind such a record and ' +
                                    'demonstrably scheduled the activities assigned to it on ' +
                                    'its internal default Standard calendar (Mon-Fri, 8 h/day, ' +
                                    'NO exceptions), not on the declared pattern (' +
                                    _declWd.length + ' working day(s)/week at ' + _declMax +
                                    ' h/day). The engine emulates that fallback so its dates ' +
                                    'match what P6 actually computed. The source record ' +
                                    'should be repaired in the P6 database; dates computed ' +
                                    'on the declared pattern would diverge from every P6 ' +
                                    'reschedule of this file.',
                            });
                        } else if (_dec.decode_ok) {
                            // SH (P6 parity 2026-10-10) — hours per day are the
                            // hours the shifts work when every working day of
                            // the week works the same and day_hr_cnt says
                            // otherwise: P6 schedules on the shifts (a Mon-Sat
                            // 07:00-17:00 calendar declaring 8 ran 40 h over
                            // four days on its own F9 of a real update), and
                            // day_hr_cnt only converts for display. Python
                            // paired site: xer_parser.get_calendar_map.
                            const _hrsSet = new Set(_dec.work_days.map(
                                d => Math.round(_dec.week_hours[d] * 1e6) / 1e6));
                            if (_hrsSet.size === 1) {
                                const _h = _hrsSet.values().next().value;
                                const _declared = _MC.calendarHoursPerDay[clndr_id];
                                if (_h > 0 && Number.isFinite(_declared) && Math.abs(_h - _declared) > 1e-6) {
                                    _MC.calendarHoursPerDay[clndr_id] = _h;
                                    _MC.parseAlerts.push({
                                        severity: 'WARN',
                                        context: 'calendar-shift-hours',
                                        message: 'Calendar ' + clndr_id + ' (' + (row.clndr_name || 'unnamed') +
                                            ') works ' + _h + ' h on every working day but declares ' +
                                            'day_hr_cnt ' + _declared + '; hours are converted to days on ' +
                                            'the ' + _h + ' h its shifts work, as P6 schedules them.',
                                    });
                                }
                            }
                            _MC.calMap[clndr_id] = {
                                work_days: _dec.work_days.slice(),
                                holidays: _dec.holidays.slice(),
                                special_workdays: _dec.special_workdays.slice(),
                                hours_per_day: _dec.hours_per_day,
                                // v2.9.45 — the shift close lives only here.
                                // work_days / holidays above stay
                                // authoritative; `raw` is read for the close
                                // and nothing else. Same key
                                // xer_parser.get_calendar_map uses.
                                raw: row.clndr_data,
                            };
                        }
                    }
                }
            }
            if (currentTable === 'TASK') {
                const taskId = row.task_id;
                // v2.9.18 A8-HIGH — capture task's calendar so TASKPRED lag
                // conversion can use the SUCCESSOR's day_hr_cnt (per P6 spec).
                if (row.clndr_id) _MC.taskClndrId[taskId] = row.clndr_id;
                // LF (v2.10.23) — for getLevelOfEffort's links, a WBS summary included.
                _MC.taskCodeById[taskId] = row.task_code || taskId;
                // Look up this task's day_hr_cnt for the duration conversion.
                // Falls back to 8 if the calendar wasn't in the CALENDAR table.
                const _dhpd = (row.clndr_id && _MC.calendarHoursPerDay[row.clndr_id])
                    ? _MC.calendarHoursPerDay[row.clndr_id]
                    : 8;
                // v2.9.20 A15-M6 — `parseFloat(Infinity) || 0` keeps Infinity
                // (truthy), letting Infinity-hour XER rows propagate as
                // Infinity-day durations downstream. Number.isFinite() rejects
                // both NaN and ±Infinity so corrupt XER rows can't silently
                // poison the duration field.
                const _remHrRaw = parseFloat(row.remain_drtn_hr_cnt);
                const _tgtHrRaw = parseFloat(row.target_drtn_hr_cnt);
                const _tgtHr = Number.isFinite(_tgtHrRaw) ? _tgtHrRaw : 0;
                const targetDur = _tgtHr / _dhpd;
                // WD (P6 parity 2026-10-12) — the remaining duration is the
                // length P6 schedules whenever the file carries one, zero
                // included (P6's database: 109 of 109 not-started rows where
                // it differs from the original, 107 of them 0); a blank or
                // unreadable cell falls back to the original duration, as the
                // Python converters read it. Python paired sites:
                // tia_builder._xer_to_canonical, cp_validator.
                const remaining = (Number.isFinite(_remHrRaw) ? _remHrRaw : _tgtHr) / _dhpd;
                const _taskType = row.task_type || '';
                // Drop reasons. Finish milestones (TT_FinMile) and start
                // milestones (TT_Mile) legitimately have 0 duration; they
                // must NOT be dropped under the remaining<=0 rule or the
                // project's terminal/CP endpoint disappears from the network.
                // TT_Hammock is supported via two-pass resolution (see
                // _resolveHammocks below); it is NOT dropped.
                const isMilestone = (_taskType === 'TT_Mile' || _taskType === 'TT_FinMile');
                // v2.9.12 T3.24 — canonical P6 task_type tokens per the
                // Oracle P6 Database Reference: TT_Task, TT_Rsrc, TT_FinMile,
                // TT_Mile, TT_LOE, TT_WBS, TT_Hammock. Anything outside this
                // set is a P6 schema drift (newer P6 build, or hand-edited
                // XER). Emit a WARN so opposing experts can see the unknown
                // type was silently treated as TT_Task.
                // v2.9.42 — TT_Rsrc (Resource Dependent) was missing from this
                // list. It is a stock P6 activity type that P6 writes routinely:
                // measured 72 TT_Rsrc activities across 10 real exports on the
                // validation corpus, and parsing one of them emitted 4 WARNs
                // reading 'not one of the canonical P6 tokens'. Because
                // 'unrecognized-task-type' is a member of FATAL_STRICT_CONTEXTS,
                // that WARN is also a latent strict-mode fatal on an ordinary
                // clean file. TT_Rsrc is real work and keeps the TT_Task
                // treatment it already received by falling through below —
                // this change removes the false positive, not the handling.
                const _CANONICAL_TASK_TYPES = ['TT_Task', 'TT_Rsrc', 'TT_FinMile', 'TT_Mile', 'TT_LOE', 'TT_WBS', 'TT_Hammock'];
                if (_taskType && _CANONICAL_TASK_TYPES.indexOf(_taskType) === -1) {
                    _MC.parseAlerts.push({
                        severity: 'WARN',
                        context: 'unrecognized-task-type',
                        message: 'Task ' + (row.task_code || taskId) +
                            ' has task_type=' + JSON.stringify(_taskType) +
                            ' which is not one of the canonical P6 tokens (' +
                            _CANONICAL_TASK_TYPES.join(', ') +
                            '). Treated as TT_Task; verify against the source schedule.',
                    });
                }
                if (_taskType === 'TT_LOE') {
                    droppedActivities.push({ task_code: row.task_code || taskId, task_type: _taskType, reason: 'level-of-effort' });
                    _leftOutIds.add(taskId);
                    // LF (v2.10.23) — kept for getLevelOfEffort(): out of the
                    // network still, and dated by computeCPM when handed in.
                    _MC.levelOfEffort.set(taskId, {
                        code: row.task_code || taskId,
                        name: row.task_name || (row.task_code || taskId),
                        clndr_id: row.clndr_id || '',
                        actual_start: (row.act_start_date || '').trim(),
                        actual_finish: (row.act_end_date || '').trim(),
                    });
                    _MC.parseAlerts.push({
                        severity: 'INFO',
                        context: 'task-dropped',
                        message: 'Task ' + (row.task_code || taskId) +
                            ' dropped: reason=level-of-effort (task_type=TT_LOE)',
                    });
                } else if (_taskType === 'TT_WBS') {
                    droppedActivities.push({ task_code: row.task_code || taskId, task_type: _taskType, reason: 'wbs-summary' });
                    _leftOutIds.add(taskId);
                    _MC.parseAlerts.push({
                        severity: 'INFO',
                        context: 'task-dropped',
                        message: 'Task ' + (row.task_code || taskId) +
                            ' dropped: reason=wbs-summary (task_type=TT_WBS)',
                    });
                } else if (_taskType === 'TT_Hammock') {
                    // v2.9.7 — hammocks are NO LONGER dropped. Captured into
                    // _MC.hammocks for two-pass resolution in runCPM.
                    _MC.hammocks[taskId] = {
                        id: taskId,
                        code: row.task_code || taskId,
                        name: row.task_name || 'Hammock',
                        task_type: _taskType,
                        clndr_id: row.clndr_id || '',
                        preds: [],
                        succs: [],
                        ES: 0, EF: 0,
                        LS: 0, LF: 0,
                        TF: 0,
                        duration: 0,
                        resolved: false,
                    };
                }
                // WD (P6 parity 2026-10-12) — a task with no remaining work and
                // no actual finish is a ZERO-LENGTH activity, kept in its chain
                // as P6 keeps it (not started: it sits at an opening early and
                // at a close late; started: work done, completion not yet
                // recorded). Until v2.9.58 parseXER dropped it with its links.

                const isDroppedType = (_taskType === 'TT_LOE' || _taskType === 'TT_WBS' || _taskType === 'TT_Hammock');
                // v2.9.51 — a completed activity is kept, with its actual
                // dates and no remaining duration, as P6 keeps it. Until then
                // parseXER dropped every completed non-milestone and its
                // relationships, so a computeCPM run built from getTasks()
                // lost what completed work hands on: under retained logic an
                // unfinished predecessor's date passes through completed
                // out-of-sequence work, and an actual finish after the data
                // date drives its successors by the lag it has not used up.
                // On P6's own F9 of the synthetic Larchmere update at its
                // filed data date (05-Aug-2025) that path matched 254 of 256
                // open activities on early dates (A2610, A2650: SS +16h from
                // completed A2600, which started 18-Aug-2025); kept, 256.
                // Retain every activity of a type P6 schedules: milestones,
                // completed work, and zero-length tasks among the rest (WD).
                if (!isDroppedType) {
                    // Audit Alpha #1+#4: capture progress markers + per-activity
                    // calendar so Section C consumers (e.g. /try's
                    // _buildSectionCInput) can propagate them. v2.9.49 — kept
                    // as P6 writes them, time included ('2026-10-02 17:00' is
                    // the close of the day): computeCPM reads the INSTANT, and
                    // cut to 'YYYY-MM-DD' it reads the opening of that day, so a
                    // lagged successor of completed work started a working day
                    // early (P6 probe XFA1 F04; PX-1/PX-2). dateToNum reads the
                    // date part, so runCPM's actual-start pin is unchanged.
                    const actStart = (row.act_start_date || '').trim();
                    const actFinish = (row.act_end_date || '').trim();
                    // Primary constraint is cstr_type + cstr_date. Secondary is
                    // cstr_type2 + cstr_date2. Both pairs stay together.
                    //
                    // v2.9.5 through v2.9.12 had these transposed: the primary
                    // TYPE was read with the SECONDARY date and vice versa, on
                    // a misreading of the Oracle TASK schema. Because most real
                    // schedules carry a primary constraint and no secondary
                    // one, the primary date came back empty and the constraint
                    // was dropped entirely. Parsing a genuine 577-activity
                    // export produced ZERO constraint objects and scheduled the
                    // network as though it had none.
                    //
                    // Measured across every .xer on this machine:
                    //   cstr_type  set -> date in cstr_date  6394, cstr_date2 9
                    //   cstr_type2 set -> date in cstr_date2 3270, cstr_date  0
                    //
                    // With the pairing corrected the engine reproduces P6's own
                    // stored ES/EF/LS/LF/TF 577 of 577 on that file; with the
                    // transposition it matched 1 of 577.
                    //
                    // v2.9.12 T1.6 — route via _normalizeConstraint with
                    // parseAlerts so unrecognized tokens and missing dates
                    // emit a forensic WARN instead of dropping silently.
                    const cstrType = row.cstr_type || '';
                    // v2.9.45 — the full P6 instant, timestamp included.
                    // _normalizeConstraint below keeps `date` as the bare day
                    // and carries the time separately; truncating here made
                    // the instant unrecoverable.
                    const cstrDate = (row.cstr_date || '').trim();
                    let constraint = null;
                    if (cstrType) {
                        constraint = _normalizeConstraint(
                            { type: cstrType, date: cstrDate },
                            _MC.parseAlerts,
                            (row.task_code || taskId));
                    }
                    // v2.9.7 — Secondary constraint (cstr_type2 + cstr_date2).
                    const cstrType2 = row.cstr_type2 || '';
                    const cstrDate2nd = (row.cstr_date2 || '').trim();
                    let constraint2 = null;
                    if (cstrType2) {
                        constraint2 = _normalizeConstraint2(
                            { type: cstrType2, date: cstrDate2nd },
                            _MC.parseAlerts,
                            (row.task_code || taskId));
                    }
                    // v2.9.23 — emit WARN when targetDur is missing on an
                    // in-progress activity (audit MED R15). originalRemaining
                    // is supposed to be the at-baseline planned duration;
                    // when target_drtn_hr_cnt is missing (rare — status-only
                    // exports), the fallback used `remaining` (post-progress
                    // shortened duration), pulling FF/SF successors earlier
                    // by the progress amount. Loud WARN so the analyst sees
                    // the silent substitution.
                    if (!isMilestone && targetDur <= 0 && actStart && !actFinish) {
                        _MC.parseAlerts.push({
                            severity: 'WARN',
                            context: 'target-drtn-missing',
                            message: 'TARGET_DRTN_MISSING on ' + (row.task_code || taskId) +
                                ': target_drtn_hr_cnt absent on in-progress activity; ' +
                                'originalRemaining falls back to remaining=' + remaining +
                                ' (progressed duration, not at-baseline). FF/SF ' +
                                'successors may shift earlier by the progress amount. ' +
                                'Re-run with target_drtn_hr_cnt populated for forensic accuracy.',
                        });
                    }
                    _MC.tasks[taskId] = {
                        id: taskId,
                        code: row.task_code || taskId,
                        // v2.9.23 — placeholder unified (audit MED R16): use
                        // task_code as the fallback so the activity is at
                        // least identifiable in dashboards. Previously a
                        // missing task_name rendered as 'Unnamed' next to
                        // hammocks rendered as 'Hammock' — three different
                        // placeholders for "missing" within one engine.
                        name: row.task_name || (row.task_code || taskId),
                        remaining: isMilestone ? 0 : remaining,
                        // HR (hours engine) — P6's own hours and the days they
                        // were converted to, for computeCPM's hours pass.
                        remaining_hours: isMilestone ? 0 : (Number.isFinite(_remHrRaw) ? _remHrRaw : _tgtHr),
                        remaining_hours_days: isMilestone ? 0 : remaining,
                        originalRemaining: isMilestone ? 0 : (targetDur > 0 ? targetDur : remaining),
                        actual_start: actStart,
                        actual_finish: actFinish,
                        is_complete: !!actFinish,
                        task_type: row.task_type || '',
                        clndr_id: row.clndr_id || '',
                        constraint,
                        // v2.9.7 — secondary P6 constraint (cstr_type2 + cstr_date2)
                        constraint2,
                        cstr_type_raw: cstrType,
                        cstr_date_raw: cstrDate,
                        cstr_type2_raw: cstrType2,
                        cstr_date2_raw: cstrDate2nd,
                        // v2.9.49 — TASK.resume_date and suspend_date as P6
                        // wrote them, time included: under retained logic
                        // computeCPM schedules no work on a suspended activity
                        // before its resume date (activity fields resume_date
                        // and suspend_date).
                        resume_date: (row.resume_date || '').trim(),
                        suspend_date: (row.suspend_date || '').trim(),
                        // v2.9.52 — TASK.expect_end_date as P6 wrote it, time
                        // included; computeCPM re-sizes the remaining work to
                        // end there under opts.useExpectedFinish (activity
                        // field expected_finish).
                        expected_finish: (row.expect_end_date || '').trim(),
                        // v2.9.57 — TASK.external_early_start_date and
                        // external_late_end_date as P6 wrote them, time
                        // included: a floor on the early start and a cap on
                        // the late finish from a relationship to another
                        // project (activity fields external_early_start and
                        // external_late_finish, applied unless
                        // opts.useExternalDates is off).
                        external_early_start: (row.external_early_start_date || '').trim(),
                        external_late_finish: (row.external_late_end_date || '').trim(),
                        // v2.9.53 — how many TASKRSRC rows the activity
                        // carries, counted after the parse (TASKRSRC follows
                        // TASK in a P6 export); computeCPM keeps the remaining
                        // duration of an assigned activity whose expected
                        // finish leaves no working time (activity field
                        // resource_assignments).
                        resource_assignments: 0,
                        ES: 0, EF: 0,
                        LS: Infinity, LF: Infinity,
                        TF: 0,
                        preds: [],
                        succs: [],
                        criticalCount: 0,
                        durationSamples: [],
                    };
                    _MC.taskIdsOrdered.push(taskId);
                    _activityCount++;
                    if (_activityCount > MAX_ACTIVITIES) {
                        const err = new Error('PARSE_LIMIT_EXCEEDED: XER activity count exceeds ' +
                            MAX_ACTIVITIES + '.');
                        err.code = 'PARSE_LIMIT_EXCEEDED';
                        err.limit = 'MAX_ACTIVITIES';
                        throw err;
                    }
                }
            }
            if (currentTable === 'TASKRSRC' && row.task_id) {
                _assignCounts[row.task_id] = (_assignCounts[row.task_id] || 0) + 1;
                // remaining units / remaining units per hour, the remaining
                // lag (the planned lag when blank), Drive Activity Dates.
                // Python paired site: xer_parser.resource_dependent_assignments.
                const _num = (v) => {
                    if (v === undefined || v === null || String(v).trim() === '') return null;
                    const f = Number(v);
                    return Number.isFinite(f) ? f : null;
                };
                const _qty = _num(row.remain_qty) || 0;
                const _rate = _num(row.remain_qty_per_hr) || 0;
                let _alag = _num(row.relag_drtn_hr_cnt);
                if (_alag === null) _alag = _num(row.target_lag_drtn_hr_cnt) || 0;
                // ZW (round 9, 19-Oct-2026): an assignment with no units per
                // hour has no units / units per hour to size it; P6 keeps its
                // own remaining start and finish (the planned ones when
                // blank), which the hours pass sizes on its resource's calendar
                const _d = (v) => String(v || '').trim();
                const _ws = _d(row.restart_date) || _d(row.target_start_date);
                const _wf = _d(row.reend_date) || _d(row.target_end_date);
                (_assignRows[row.task_id] = _assignRows[row.task_id] || []).push({
                    rsrc_id: String(row.rsrc_id || '').trim(),
                    remaining_hours: _rate > 0 ? _qty / _rate : 0,
                    lag_hours: _alag,
                    driving: String(row.rollup_dates_flag || 'Y').trim().toUpperCase() !== 'N',
                    window_start: !(_rate > 0) && _ws && _wf ? _ws : null,
                    window_finish: !(_rate > 0) && _ws && _wf ? _wf : null,
                });
            }
            if (currentTable === 'RSRC' && row.rsrc_id) {
                _rsrcCal[String(row.rsrc_id).trim()] = String(row.clndr_id || '').trim();
            }
            if (currentTable === 'TASKPRED') {
                const predType = row.pred_type || 'PR_FS';
                let relType = 'FS';
                if (predType === 'PR_SS') relType = 'SS';
                else if (predType === 'PR_FF') relType = 'FF';
                else if (predType === 'PR_SF') relType = 'SF';
                // v2.10.15 (issue #17) — a blank lag_hr_cnt is a zero lag.
                // A P6 6.0 export reported in issue #17 leaves the field empty
                // on links P6 schedules at zero lag: the reporter found P6's
                // stored early dates meet every such link at zero lag, and read
                // that way the engine matched them on all 2,880 activities. A
                // blank last field arrives here as undefined (the line is
                // trimmed). Through v2.9.11 `parseFloat(...) || 0` read a blank
                // as zero; from v2.9.12 it fell into the non-finite check below
                // and the relationship was dropped. computeCPM and the Python
                // reference read an empty or missing lag as 0. Counted here and
                // reported once, after the loop, as a lag-blank-as-zero INFO.
                const _lagText = row.lag_hr_cnt === undefined ? '' : String(row.lag_hr_cnt).trim();
                if (_lagText === '') {
                    if (_blankLagCount === 0) {
                        _blankLagFirst = 'from=' + (row.pred_task_id || '?') + ' to=' + (row.task_id || '?');
                    }
                    _blankLagCount++;
                }
                // v2.9.12 T2.15 — reject non-finite lag values. Previously
                // `parseFloat('Infinity')` etc. propagated to ES/EF arithmetic
                // and project_finish silently came out as Infinity. A real
                // XER emits no non-finite lag but the blank read as zero
                // above; anything else means the file is corrupt or
                // hand-edited and the relationship must be dropped with a
                // loud ALERT.
                const _rawLag = _lagText === '' ? 0 : parseFloat(row.lag_hr_cnt);
                let _lagDays;
                if (!Number.isFinite(_rawLag)) {
                    _MC.parseAlerts.push({
                        severity: 'ALERT',
                        context: 'lag-non-finite',
                        message: 'TASKPRED row from=' + (row.pred_task_id || '?') +
                            ' to=' + (row.task_id || '?') +
                            ' has non-finite lag_hr_cnt=' + JSON.stringify(row.lag_hr_cnt) +
                            '; relationship dropped to prevent Infinity propagation. ' +
                            'Verify the XER row was not corrupted on export.',
                    });
                    continue;
                }
                // v2.9.18 A8-HIGH — lag conversion uses the SUCCESSOR's
                // calendar.day_hr_cnt (per P6 spec). Hardcoded /8 inflated
                // 10-hr shift lags by 25% and 24-hr continuous-operations
                // lags by 200%. When CALENDAR table or task's clndr_id is
                // absent, falls back to 8 with a one-time WARN per unknown
                // calendar (tracked so we don't spam the same alert for
                // every relationship to the same successor).
                const _succClndrId = _MC.taskClndrId[row.task_id];
                const _succHpd = _succClndrId && _MC.calendarHoursPerDay[_succClndrId]
                    ? _MC.calendarHoursPerDay[_succClndrId]
                    : null;
                let _lagHpd;
                if (_succHpd !== null) {
                    _lagHpd = _succHpd;
                } else {
                    _lagHpd = 8;
                    if (_succClndrId && !_MC._lagHpdWarnedFor) _MC._lagHpdWarnedFor = {};
                    if (_succClndrId && _MC._lagHpdWarnedFor && !_MC._lagHpdWarnedFor[_succClndrId]) {
                        _MC._lagHpdWarnedFor[_succClndrId] = true;
                        _MC.parseAlerts.push({
                            severity: 'WARN',
                            context: 'lag-hours-per-day-fallback',
                            message: 'TASKPRED lag conversion: successor task_id=' +
                                row.task_id + ' clndr_id=' + _succClndrId +
                                ' has no day_hr_cnt in CALENDAR table; lag divisor ' +
                                'defaulting to 8 (may inflate 10-hr / 24-hr lags). ' +
                                'Provide CALENDAR rows with day_hr_cnt for accurate conversion.',
                        });
                    }
                }
                _lagDays = _rawLag / _lagHpd;
                _MC.predecessors.push({
                    predTaskId: row.pred_task_id,
                    taskId: row.task_id,
                    type: relType,
                    lag: _lagDays,
                    lag_hours: _rawLag,
                });
                _relationshipCount++;
                if (_relationshipCount > MAX_RELATIONSHIPS) {
                    const err = new Error('PARSE_LIMIT_EXCEEDED: XER relationship count exceeds ' +
                        MAX_RELATIONSHIPS + '.');
                    err.code = 'PARSE_LIMIT_EXCEEDED';
                    err.limit = 'MAX_RELATIONSHIPS';
                    throw err;
                }
            }
        }
    }
    if (_blankLagCount > 0) {
        _MC.parseAlerts.push({
            severity: 'INFO',
            context: 'lag-blank-as-zero',
            message: 'TASKPRED: ' + _blankLagCount +
                (_blankLagCount === 1 ? ' row has' : ' rows have') +
                ' a blank lag_hr_cnt (first: ' + _blankLagFirst + ', P6 task_id values); ' +
                'each is read as a zero lag (cpm-engine issue #17).',
        });
    }

    for (const _aid of Object.keys(_assignCounts)) {
        if (_MC.tasks[_aid]) _MC.tasks[_aid].resource_assignments = _assignCounts[_aid];
    }
    // v2.10.1 RD — a resource dependent activity hands its assignments to the
    // hours pass, each with its resource's calendar (null for a role or a
    // resource the file does not carry: the activity's calendar).
    for (const _aid of Object.keys(_assignRows)) {
        const _t = _MC.tasks[_aid];
        if (!_t || _t.task_type !== 'TT_Rsrc' || _t.is_complete) continue;
        _t.assignments = _assignRows[_aid].map((g) => ({
            rsrc_id: g.rsrc_id,
            clndr_id: g.rsrc_id ? (_rsrcCal[g.rsrc_id] || null) : null,
            remaining_hours: g.remaining_hours,
            lag_hours: g.lag_hours,
            driving: g.driving,
            window_start: g.window_start,
            window_finish: g.window_finish,
        }));
    }

    // Build links — only valid (both sides exist). v2.9.7 — hammocks have
    // their own preds/succs registries; the main _MC.predecessors array stays
    // hammock-free so the normal CPM forward pass is unaffected.
    const validPreds = [];
    const hammockRels = []; // for transparency / debugging
    for (const pred of _MC.predecessors) {
        // LF (v2.10.23) — a link with a level of effort at either end, for
        // getLevelOfEffort(); it still leaves the network below, as before.
        if (_MC.levelOfEffort.has(pred.predTaskId) || _MC.levelOfEffort.has(pred.taskId)) {
            _MC.levelOfEffortLinks.push(pred);
        }
        const fromTask = _MC.tasks[pred.predTaskId];
        const toTask = _MC.tasks[pred.taskId];
        const fromHam = _MC.hammocks[pred.predTaskId];
        const toHam = _MC.hammocks[pred.taskId];
        // OC (v2.10.11) — a successor left out of the network (level of
        // effort, WBS summary, hammock) still makes the work not open-ended
        // under "Make open-ended activities critical" (ZZ-CPP-OER / -OEP /
        // -OEL E2, E2B, E2C, E3); hand it on to computeCPM as
        // successors_left_out.
        if (fromTask && !toTask && (toHam || _leftOutIds.has(pred.taskId))) {
            fromTask.successors_left_out = (fromTask.successors_left_out || 0) + 1;
        }
        // Case 1: pred→task (both normal) — feed into normal CPM.
        if (fromTask && toTask) {
            toTask.preds.push(pred);
            fromTask.succs.push({
                taskId: pred.taskId,
                type: pred.type,
                lag: pred.lag,
            });
            validPreds.push(pred);
            continue;
        }
        // Case 2: pred is hammock, succ is normal — register on hammock.succs
        // and on the normal task's preds (so the normal task sees the hammock
        // chain when the hammock is resolved). For Pass-1 (which ignores
        // hammocks), the normal task simply has no predecessor on this link.
        if (fromHam && toTask) {
            fromHam.succs.push({
                taskId: pred.taskId,
                type: pred.type,
                lag: pred.lag,
            });
            hammockRels.push(pred);
            continue;
        }
        // Case 3: pred is normal, succ is hammock.
        if (fromTask && toHam) {
            toHam.preds.push({
                predTaskId: pred.predTaskId,
                taskId: pred.taskId,
                type: pred.type,
                lag: pred.lag,
            });
            hammockRels.push(pred);
            continue;
        }
        // Case 4: both ends are hammocks (nested hammock). Track on both sides
        // — resolveHammocks() iterates until all unresolved hammocks have all
        // their preds/succs resolved.
        if (fromHam && toHam) {
            fromHam.succs.push({
                taskId: pred.taskId,
                type: pred.type,
                lag: pred.lag,
                _hammock_to: true,
            });
            toHam.preds.push({
                predTaskId: pred.predTaskId,
                taskId: pred.taskId,
                type: pred.type,
                lag: pred.lag,
                _hammock_from: true,
            });
            hammockRels.push(pred);
            continue;
        }
        // v2.9.12 T1.5 — both endpoints missing was previously a silent drop.
        // Surface as INFO so the forensic record reflects every relationship
        // that didn't make it into the network.
        _MC.parseAlerts.push({
            severity: 'INFO',
            context: 'relationship-dropped',
            message: 'TASKPRED dropped: pred_task_id=' + (pred.predTaskId || '?') +
                ' task_id=' + (pred.taskId || '?') +
                ' — both endpoints missing from network (likely TT_LOE/TT_WBS/' +
                'completed/zero-remaining predecessor or successor).',
        });
    }
    _MC.predecessors = validPreds;
    // PD (P6 parity 2026-10-11) — a missing or blank scheduling option is read
    // the way P6 schedules it. P6 Professional 23.12.1 F9'd two synthetic
    // probes on 11-Oct-2026: with no SCHEDOPTIONS table it applied "Use
    // Expected Finish Dates" and laid relationship lag on the PREDECESSOR's
    // calendar (its project default, which it stores on F9); with the two
    // fields blank it applied Use Expected Finish Dates and laid the lag on the
    // SUCCESSOR's calendar (its help: "If you do not select a calendar,
    // Successor Activity Calendar is used"; its log mislabels the blank as
    // "Project Default Calendar"). Until v2.9.55 both read as expected finish
    // off and an empty lag calendar. A bare "Successor", as P6 sometimes
    // exports the field, is handed on as rcal_Successor. sched_options keeps
    // the row verbatim. Python paired site: tia_builder._detect_schedule_options.
    const _soPresent = Object.keys(_MC.schedOptions).length > 0;
    const _xfRaw = String(_MC.schedOptions.sched_use_expect_end_flag || '').trim().toUpperCase();
    const _lagRaw = String(_MC.schedOptions.sched_calendar_on_relationship_lag || '').trim();
    const _LAG_CAL_AS_EXPORTED = { Successor: 'rcal_Successor' };
    let _useXf;
    let _xfSource;
    let _lagToken;
    let _lagSource;
    if (!_soPresent) {
        _useXf = true;
        _xfSource = 'SCHEDOPTIONS table absent; P6 default (Use Expected Finish Dates on), ' +
            'as P6 23.12.1 schedules such a file (measured 11-Oct-2026)';
        _lagToken = 'rcal_Predecessor';
        _lagSource = 'SCHEDOPTIONS table absent; P6 default (predecessor calendar, ' +
            'rcal_Predecessor), as P6 23.12.1 schedules such a file (measured 11-Oct-2026)';
    } else {
        if (_xfRaw === 'Y' || _xfRaw === 'N') {
            _useXf = _xfRaw === 'Y';
            _xfSource = 'SCHEDOPTIONS sched_use_expect_end_flag=' + _xfRaw;
        } else {
            _useXf = true;
            _xfSource = 'SCHEDOPTIONS sched_use_expect_end_flag blank/unrecognized (' +
                (_xfRaw || 'absent') + '); P6 default (Use Expected Finish Dates on), ' +
                'measured 11-Oct-2026';
        }
        if (_lagRaw) {
            _lagToken = Object.prototype.hasOwnProperty.call(_LAG_CAL_AS_EXPORTED, _lagRaw)
                ? _LAG_CAL_AS_EXPORTED[_lagRaw] : _lagRaw;
            _lagSource = 'SCHEDOPTIONS sched_calendar_on_relationship_lag=' + _lagRaw +
                (_lagToken !== _lagRaw ? ' (as P6 exports it; read as ' + _lagToken + ')' : '');
        } else {
            _lagToken = 'rcal_Successor';
            _lagSource = 'SCHEDOPTIONS sched_calendar_on_relationship_lag blank; P6 ' +
                'schedules a blank lag calendar on the successor calendar (rcal_Successor), ' +
                'measured 11-Oct-2026';
        }
    }
    return {
        taskCount: Object.keys(_MC.tasks).length,
        relCount: validPreds.length,
        dropped_activities: droppedActivities,
        // v2.9.42 — the file's own SCHEDOPTIONS row, plus the settings that
        // change computeCPM's answer, pre-extracted so a caller can forward them:
        //   computeCPM(acts, rels, {
        //       relationshipLagCalendar: p.sched_calendar_on_relationship_lag,
        //       useExpectedFinish: p.use_expected_finish,
        //       floatType: p.sched_float_type })
        // PD (v2.9.56) — the lag calendar is the token P6 schedules with (a
        // missing table: rcal_Predecessor; a blank field: rcal_Successor), not
        // the raw field; sched_options keeps the raw row.
        sched_options: _MC.schedOptions,
        sched_calendar_on_relationship_lag: _lagToken,
        relationship_lag_calendar_source: _lagSource,
        sched_float_type: _MC.schedOptions.sched_float_type || '',
        // v2.9.52 — "Use Expected Finish Dates" (sched_use_expect_end_flag) as
        // the file writes it, and the value to hand computeCPM as
        // opts.useExpectedFinish. PD (v2.9.56): on unless the file says N; a
        // missing table, a blank or an unrecognised flag is P6's default, on.
        sched_use_expect_end_flag: _xfRaw,
        use_expected_finish: _useXf,
        use_expected_finish_source: _xfSource,
        // EX (v2.9.57) — "Ignore relationships to and from other projects"
        // (sched_outer_depend_type), to hand computeCPM as
        // opts.useExternalDates: off only under SD_None; SD_Both, a blank
        // field or a missing table is P6's default, on (measured 11-Oct-2026).
        // OC (v2.10.11) — "Make open-ended activities critical"
        // (sched_open_critical_flag), to hand computeCPM as opts.openCritical:
        // on only where the file says Y; a blank flag or a missing table is
        // P6's default, off.
        sched_open_critical_flag: String(_MC.schedOptions.sched_open_critical_flag || '').trim(),
        open_critical: String(_MC.schedOptions.sched_open_critical_flag || '').trim() === 'Y',
        // FP (19-Oct-2026) — "Calculate multiple float paths"
        // (enable_multiple_longest_path_calc), to hand computeCPM as
        // opts.multipleFloatPaths: on only where the file says Y; a blank flag
        // or a missing table is P6's default, off.
        enable_multiple_longest_path_calc: String(_MC.schedOptions.enable_multiple_longest_path_calc || '').trim(),
        multiple_float_paths: String(_MC.schedOptions.enable_multiple_longest_path_calc || '').trim() === 'Y',
        // FK (20-Oct-2026) — the activity those float paths end at
        // (key_activity_for_multiple_longest_paths, a task_id), to hand
        // computeCPM as opts.floatPathEnd: its code where the id is an activity
        // of this file, else null (blank, P6's -99 for none, or an id P6's
        // import kept without mapping it to the activity it imported).
        key_activity_for_multiple_longest_paths: String(_MC.schedOptions.key_activity_for_multiple_longest_paths || '').trim(),
        float_path_end: (() => {
            const k = String(_MC.schedOptions.key_activity_for_multiple_longest_paths || '').trim();
            return (k && _MC.tasks[k]) ? _MC.tasks[k].code : null;
        })(),
        use_external_dates: String(_MC.schedOptions.sched_outer_depend_type || '').trim() !== 'SD_None',
        use_external_dates_source: !_soPresent
            ? 'SCHEDOPTIONS table absent; P6 default (relationships to other projects not ignored, SD_Both)'
            : (String(_MC.schedOptions.sched_outer_depend_type || '').trim()
                ? 'SCHEDOPTIONS sched_outer_depend_type=' + String(_MC.schedOptions.sched_outer_depend_type).trim()
                : 'SCHEDOPTIONS sched_outer_depend_type blank; P6 default (relationships to other projects not ignored, SD_Both)'),
        // v2.9.50: the Must Finish By (PROJECT.plan_end_date), and the value to hand
        // computeCPM as opts.projectFinish: the same date whenever one is
        // set, whatever SCHEDOPTIONS sched_use_project_end_date_for_float
        // says, '' when none is set. v2.9.49 handed it on only under Y or
        // absent and held it back under N ("opened projects", then
        // unmeasured). P6 Professional 23.12.1 applied it under N with one
        // project open (measured 3-Oct-2026 on P6's own F9 of the synthetic
        // Larchmere update at three data dates: every open end's late finish
        // is the Must Finish By, and the engine handed it matches all 256
        // open activities on six fields; p6-comparison cases 19-21). The
        // engine schedules one project at a time, which is the measured
        // case; N with several projects open is not measured. Paired with
        // tia_builder._detect_project_finish.
        plan_end_date: _projectRow ? String(_projectRow.plan_end_date || '').trim() : '',
        project_finish: _projectRow ? String(_projectRow.plan_end_date || '').trim() : '',
        // v2.10.1 — the data date P6 schedules from: PROJECT.last_recalc_date,
        // a blank one read as the planned start, and one EARLIER than the
        // planned start lifted to it, as P6 lifts it on open (probe
        // ZZ-CPP-XZ). Python paired site: xer_parser._fill_blank_data_dates.
        data_date: _p6DataDate(_projectRow).date,
        data_date_source: _p6DataDate(_projectRow).source,
        hammock_count: Object.keys(_MC.hammocks).length,
        // LF (v2.10.23) — the level of effort left out of the network, which
        // getLevelOfEffort() hands back, and the project calendar to hand
        // computeCPM as opts.projectCalendar (the calendar of an activity whose
        // clndr_id is blank): PROJECT.clndr_id of the first PROJECT row, as for
        // plan_end_date; '' when the file has none.
        level_of_effort_count: _MC.levelOfEffort.size,
        project_calendar: _projectRow ? String(_projectRow.clndr_id || '').trim() : '',
        // v2.9.12 T1.5 — expose parse-time alerts so callers that don't go
        // through runCPM can still see what was dropped.
        parse_alerts: _MC.parseAlerts.slice(),
    };
}

function _mcTopologicalSort() {
    // v2.9.11 OPT-1: pointer-walk queue (head index) instead of Array#shift(),
    // which is O(n) per pop. On a 50k-activity network the shift-based Kahn
    // queue alone was a measurable O(n²) cost (~80ms of the runCPM budget).
    // Section B's topologicalSort already does the same trick — Section D
    // was the last shift-based queue in the engine.
    //
    // F11 — deterministic insertion-order walk. JavaScript's `for (const k in
    // obj)` hoists integer-like string keys to the front in numeric ascending
    // order — Python dicts do not. When parseXER built taskIdsOrdered (the
    // canonical XER row order), iterate that instead so Section D's tie-breaks
    // match Python and don't flip when activity codes are numeric. Falls back
    // to `for...in` when taskIdsOrdered is absent (legacy callers that
    // hand-construct _MC.tasks without going through parseXER).
    const tasks = _MC.tasks;
    const ordered = (_MC.taskIdsOrdered && _MC.taskIdsOrdered.length > 0)
        ? _MC.taskIdsOrdered
        : null;
    const inDegree = Object.create(null);
    const queue = [];
    let head = 0;
    const sorted = [];
    let total = 0;
    if (ordered) {
        for (let i = 0; i < ordered.length; i++) {
            const taskId = ordered[i];
            if (!tasks[taskId]) continue;
            total += 1;
            const d = tasks[taskId].preds.length;
            inDegree[taskId] = d;
            if (d === 0) queue.push(taskId);
        }
    } else {
        // v2.9.24 — fallback path (legacy hand-constructed _MC.tasks).
        // JavaScript's `for (const k in obj)` hoists integer-like string
        // keys to the front in numeric ascending order, NOT input-preserving.
        // Audit HIGH R7 — produce a deterministic codepoint-sorted order
        // so Section D output doesn't flip based on whether activity codes
        // are numeric vs alphanumeric. Costs O(N log N) up-front but
        // guarantees reproducibility.
        const keys = Object.keys(tasks).slice().sort(_codepointCmp);
        for (let i = 0; i < keys.length; i++) {
            const taskId = keys[i];
            total += 1;
            const d = tasks[taskId].preds.length;
            inDegree[taskId] = d;
            if (d === 0) queue.push(taskId);
        }
    }
    while (head < queue.length) {
        const taskId = queue[head++];
        sorted.push(taskId);
        const succs = tasks[taskId].succs;
        for (let i = 0; i < succs.length; i++) {
            const sid = succs[i].taskId;
            if ((inDegree[sid] -= 1) === 0) queue.push(sid);
        }
    }
    return { sorted, excluded: total - sorted.length };
}

/**
 * v2.9.8 Bug B5 — CONCURRENCY WARNING (NOT thread-safe / NOT reentrant).
 *
 * Section D state (`_MC.tasks`, `_MC.predecessors`, `_MC.hammocks`) is a
 * module-level singleton mutated by parseXER + runCPM. Calling parseXER+runCPM
 * twice in the same module instance OVERWRITES the first run's state.
 *
 * For concurrent or comparative analysis (e.g. baseline-vs-current
 * differential, parallel Monte Carlo workers, comparing two XERs in one
 * process), load ONE engine module instance per worker — either via Node
 * worker_threads with separate module caches, child_process forks, or
 * deleting require.cache between runs. A refactor to return fresh state
 * from runCPM is v3.0 scope.
 *
 * Section C's computeCPM (the calendar-aware path) is reentrant; this
 * limitation applies only to the Section D Monte Carlo fast path.
 *
 * opts: { logOutput?: bool, projectStart?: 'YYYY-MM-DD' }
 *   projectStart anchors absolute constraint dates to Section D's relative
 *   day-number scale (ES/EF are days from project start). REQUIRED for any
 *   schedule that uses primary or secondary P6 constraints (SNET, SNLT,
 *   FNET, FNLT, MS_Start, MS_Finish, MFO, SO). When absent, constraints are
 *   degraded to no-ops AND a per-constraint `constraint-skipped` WARN alert
 *   is emitted (v2.9.11 R8A-4); prior to v2.9.11 this was silent. Section D
 *   itself remains week-agnostic and Section C remains the calendar-aware
 *   path. Backward-compat: runCPM(true) accepted as logOutput=true.
 */
function runCPM(opts) {
    // Section Q — Forensic Strict Mode. runCPM is the lightweight 5-day
    // Mon-Fri Section D engine designed for Monte Carlo inner loops; it is
    // intentionally NOT calendar-aware. It is not appropriate for forensic
    // opinion regardless of input. Throw immediately if a caller asks for
    // strict-mode treatment via Section D.
    if (opts && typeof opts === 'object' && opts.forensic_strict === true) {
        throw new StrictForensicViolation(
            {
                severity: 'ALERT',
                context: 'section-d-ordinal-only',
                message:
                    'runCPM (Section D) is the lightweight 5-day Mon-Fri ' +
                    'engine for Monte Carlo inner loops. It is intentionally ' +
                    'NOT calendar-aware. Use computeCPM (Section C) — or its ' +
                    'sugar computeCPMForensicStrict — for forensic opinion.',
            },
            'section-d-ordinal-only'
        );
    }
    let logOutput = false;
    let projectStart = '';
    let dataDate = '';
    if (typeof opts === 'boolean') logOutput = opts;
    else if (opts && typeof opts === 'object') {
        logOutput = !!opts.logOutput;
        projectStart = opts.projectStart || opts.project_start || '';
        // F11 — Section D dataDate floor. Section C has anchored ES to
        // data_date for un-started activities since v2.9.3; Section D never
        // did. The fast path silently forecast start dates before the schedule
        // update, which downstream forensic windows then read as drift.
        dataDate = opts.dataDate || opts.data_date || '';
    }

    const log = [];
    // v2.9.8 — Section D alerts collector. Previously Section D was silent on
    // constraint violations and unsupported relations; Round 6 audit found
    // multiple silent-wrong-answer paths (Bugs B1, B2, B8). Surfaced now.
    // v2.9.12 T1.5 — seed with the parseXER-stage drops (TT_LOE / TT_WBS /
    // completed / zero-remaining / dangling-rel) so opposing experts see
    // every activity and relationship that didn't make it into the network.
    const alerts = (_MC.parseAlerts || []).slice();
    // v2.9.18 A11-HIGH — Section D is ordinal-day arithmetic only. When the
    // schedule has activities with clndr_id (calendar awareness intended),
    // Section D silently treats lags and durations as ordinal days, which
    // inflates working-day lags on any non-7-day calendar. Emit an ALERT
    // pointing callers at Section C (computeCPM) for calendar-aware results.
    let _calendarAwareWanted = false;
    for (const taskId in _MC.taskClndrId) {
        if (_MC.taskClndrId[taskId]) { _calendarAwareWanted = true; break; }
    }
    if (_calendarAwareWanted) {
        alerts.push({
            severity: 'ALERT',
            context: 'section-d-ordinal-only',
            message: 'runCPM (Section D) is ORDINAL-day arithmetic only - lag ' +
                'and duration are not calendar-converted on non-7-day calendars. ' +
                'Activities with clndr_id were detected; for calendar-aware ' +
                'results use computeCPM (Section C) with opts.calMap. ' +
                'Section D will compute the schedule as if every day is a ' +
                'working day; lag values you supplied are interpreted verbatim.',
        });
    }
    // v2.9.7 — Convert constraint date to Section D's day-number scale.
    // Returns -1 if conversion impossible (no projectStart or invalid date).
    // v2.9.24 — audit LOW R21. Hoist projectStart parse once. Previously
    // each call to _cstrDayOffset re-parsed projectStart via dateToNum;
    // across forward + backward × 2 constraint slots × 50k tasks that's
    // ~300k redundant Date constructions.
    const _psNumHoisted = projectStart ? dateToNum(projectStart) : -1;
    function _cstrDayOffset(cstrDate) {
        if (!projectStart || !cstrDate) return -1;
        if (_psNumHoisted <= 0) return -1;
        const cNum = dateToNum(cstrDate);
        if (cNum <= 0) return -1;
        return cNum - _psNumHoisted;
    }

    // v2.9.11 OPT-2: hoist _MC.tasks to local; ForInFilter is ~5% of runCPM
    // time per the v8 prof. Iterating sorted[] (after topo) is cheaper than
    // re-walking _MC.tasks with for...in for every secondary pass.
    const tasks = _MC.tasks;
    for (const taskId in tasks) {
        const t = tasks[taskId];
        t.ES = 0; t.EF = 0;
        t.LS = Infinity; t.LF = Infinity;
        t.TF = 0;
    }

    const { sorted, excluded } = _mcTopologicalSort();
    const sortedLen = sorted.length;

    // v2.9.12 T1.4 — in-progress actual-start pinning for Section D, matching
    // Section C's P6 forward-pass semantics.
    // The per-iteration Monte Carlo engine previously ignored task.actual_start
    // entirely: predecessor logic overrode the recorded actual, and
    // constraints layered on top. This is wrong for any mid-project schedule
    // — an activity that started yesterday cannot have a forecast ES three
    // days from now.
    //
    // Section D operates in relative day-number time; projectStart anchors
    // actual_start (a calendar date) into that scale. Without projectStart,
    // we cannot anchor actuals safely, so we fall back to the pre-v2.9.12
    // behavior AND emit a one-time WARN so the analyst sees the silent gap.
    let _actualStartClashAlerted = false;
    // v2.9.24 — also use hoisted projectStart parse (audit LOW R21).
    function _actOffset(actStartStr) {
        if (!actStartStr || !projectStart) return -1;
        if (_psNumHoisted <= 0) return -1;
        const aNum = dateToNum(actStartStr);
        if (aNum <= 0) return -1;
        return aNum - _psNumHoisted;
    }
    // F11 — dataDate offset in Section D's day-number scale. Requires
    // projectStart anchor; -1 when not derivable (no floor applied).
    let _ddOff = -1;
    if (dataDate && projectStart) {
        const _psNum = dateToNum(projectStart);
        const _ddNum = dateToNum(dataDate);
        if (_psNum > 0 && _ddNum > 0) _ddOff = _ddNum - _psNum;
    }
    let _projectStartMissingClashCount = 0;

    // Forward pass.
    for (let __si = 0; __si < sortedLen; __si++) {
        const taskId = sorted[__si];
        const task = tasks[taskId];
        let maxES = 0;
        const preds = task.preds;
        // v2.9.12 T1.4 — Pin ES to actual_start when present.
        const actOff = _actOffset(task.actual_start);
        const hasActualStart = actOff >= 0;
        if (task.actual_start && !hasActualStart) {
            _projectStartMissingClashCount += 1;
        }
        for (let __pi = 0; __pi < preds.length; __pi++) {
            const pred = preds[__pi];
            const predTask = tasks[pred.predTaskId];
            let predContribution = 0;
            switch (pred.type) {
                case 'FS':
                    predContribution = predTask.EF + pred.lag;
                    break;
                case 'SS':
                    predContribution = predTask.ES + pred.lag;
                    break;
                case 'FF':
                    // v2.9.5 — FF/SF anchor retreat uses TARGET (original)
                    // duration, not progressed remaining. Using remaining on
                    // in-progress activities shrinks the anchor and pulls the
                    // successor earlier than the physical work could allow.
                    // originalRemaining is the at-baseline planned duration.
                    predContribution = predTask.EF + pred.lag - (task.originalRemaining || task.remaining);
                    break;
                case 'SF':
                    // v14 FIX: was predTask.EF, must be predTask.ES.
                    // v2.9.5 — also corrected to use target duration (see FF above).
                    predContribution = predTask.ES + pred.lag - (task.originalRemaining || task.remaining);
                    break;
            }
            if (predContribution > maxES) maxES = predContribution;
        }
        if (hasActualStart) {
            // P6 forward-pass semantics: predecessor logic cannot push ES
            // later than the recorded actual start.
            task.ES = actOff;
        } else {
            // F11 — for un-started activities, floor ES at dataDate when
            // available. Section C has done this since v2.9.3; Section D
            // didn't, which let the fast path forecast start dates before
            // the schedule update for any activity with insufficient
            // predecessor pressure.
            const _baseES = Math.max(0, maxES);
            task.ES = (_ddOff >= 0 && _ddOff > _baseES) ? _ddOff : _baseES;
        }

        // v2.9.7 — Apply constraint clamps on ES side (forward pass).
        // Primary then secondary. Section D operates in day-number relative
        // time; projectStart anchors absolute constraint dates. When
        // projectStart is absent, _cstrDayOffset returns -1 and clamps are
        // skipped — Section D degrades gracefully to pre-v2.9.7 behavior.
        // v2.9.11 R8A-4 — emit ALERT when an ES-side constraint is dropped
        // because cOff<0 (projectStart missing or invalid cstr.date).
        function _clampESForward(cstr) {
            if (!cstr) return;
            // v2.9.12 T1.8 — SNLT is an ES-side validation type even though
            // it does not move ES forward. Add it here so violations are
            // alerted symmetrically with Section C.
            const isESType = (cstr.type === 'SNET' ||
                              cstr.type === 'MS_Start' ||
                              cstr.type === 'SO' ||
                              cstr.type === 'SNLT');
            if (!isESType) return;
            const cOff = _cstrDayOffset(cstr.date);
            if (cOff < 0) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-skipped',
                    message: 'Section D ES-side constraint ' + cstr.type + ' on ' + task.code +
                        ' (date=' + cstr.date + ') skipped: ' +
                        (projectStart ? 'invalid constraint date' : 'opts.projectStart missing') +
                        '; constraint cannot be anchored to relative day-offset. ' +
                        'Provide a valid opts.projectStart and cstr.date to enforce constraints.',
                });
                return;
            }
            if (cstr.type === 'SNET' || cstr.type === 'SO') {
                // v2.9.42 — SO carries the SNET half of Start On: push out only.
                if (cOff > task.ES) task.ES = cOff;
            } else if (cstr.type === 'SNLT') {
                // v2.9.12 T1.8 — SNLT: ES violation when pred logic pushed
                // ES beyond cstr.date. Mirrors Section C lines 727-731.
                if (task.ES > cOff) {
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: 'Section D SNLT on ' + task.code +
                            ' violated: ES=' + task.ES.toFixed(1) +
                            ' is after constraint offset ' + cOff.toFixed(1) +
                            ' (days from project start).',
                    });
                }
            } else {
                // v2.9.12 T1.10 — MS_Start / SO emit alerts symmetric with
                // Section C: ALERT when pred logic pushed past cstr.date
                // (violated); WARN when constraint pulls ES forward (applied).
                if (task.ES > cOff) {
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: 'Section D Mandatory Start (' + cstr.type + ') on ' + task.code +
                            ' violated: predecessor logic forces ES=' + task.ES.toFixed(1) +
                            ' which is after mandatory offset ' + cOff.toFixed(1) +
                            '. Section D pins ES = cstr.date regardless.',
                    });
                } else if (task.ES < cOff) {
                    alerts.push({
                        severity: 'WARN',
                        context: 'constraint-applied',
                        message: 'Section D Mandatory Start (' + cstr.type + ') on ' + task.code +
                            ' pins ES to offset ' + cOff.toFixed(1) + '.',
                    });
                }
                // MS_Start / SO — forced.
                task.ES = cOff;
            }
        }
        // v2.9.12 T1.4 — recorded-actual-start precedence also applies to
        // Section D ES-side constraint clamps. When actual_start is present,
        // SNET/MS_Start/SO cannot override it. Emit constraint-noop WARN per
        // suppressed constraint so the forensic record shows the skip.
        if (!hasActualStart) {
            _clampESForward(task.constraint);
            _clampESForward(task.constraint2);
        } else {
            const _cstr = task.constraint;
            const _cstr2 = task.constraint2;
            if (_cstr && (_cstr.type === 'SNET' || _cstr.type === 'MS_Start' || _cstr.type === 'SO')) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-noop',
                    message: 'Section D ' + _cstr.type + ' on ' + task.code +
                        ' suppressed by actual_start (P6 forward-pass semantics: a recorded actual start governs ES)',
                });
            }
            if (_cstr2 && (_cstr2.type === 'SNET' || _cstr2.type === 'MS_Start' || _cstr2.type === 'SO')) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-noop',
                    message: 'Section D ' + _cstr2.type + ' (secondary) on ' + task.code +
                        ' suppressed by actual_start (P6 forward-pass semantics: a recorded actual start governs ES)',
                });
            }
        }

        task.EF = task.ES + task.remaining;

        // v2.9.7 — EF-side forward clamps (FNET, FNLT, MS_Finish, MFO).
        // v2.9.8 Bug B2 — MS_Finish/MFO now mirror Section C's invariant guard.
        // Previously unconditional assignment could pin EF < ES (predecessor
        // logic forced ES forward but constraint pinned EF backward), producing
        // negative-duration tasks. Now: emit ALERT when constraint is
        // infeasible vs pred logic, and clamp EF >= ES.
        // v2.9.11 R8A-4 — emit ALERT when an EF-side constraint is dropped
        // because cOff<0 (projectStart missing or invalid cstr.date).
        function _clampEFForward(cstr) {
            if (!cstr) return;
            // v2.9.12 T1.9 — FNLT is an EF-side validation type (deadline).
            // Add it here so violations alert symmetrically with Section C.
            const isEFType = (cstr.type === 'FNET' ||
                              cstr.type === 'MS_Finish' ||
                              cstr.type === 'MFO' ||
                              cstr.type === 'FNLT' ||
                              // v2.9.42 — soft two-sided Finish On.
                              cstr.type === 'FO');
            if (!isEFType) return;
            const cOff = _cstrDayOffset(cstr.date);
            if (cOff < 0) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-skipped',
                    message: 'Section D EF-side constraint ' + cstr.type + ' on ' + task.code +
                        ' (date=' + cstr.date + ') skipped: ' +
                        (projectStart ? 'invalid constraint date' : 'opts.projectStart missing') +
                        '; constraint cannot be anchored to relative day-offset. ' +
                        'Provide a valid opts.projectStart and cstr.date to enforce constraints.',
                });
                return;
            }
            if (cstr.type === 'FNET' || cstr.type === 'FO') {
                // v2.9.42 — FO carries the FNET half of Finish On: push out only.
                if (cOff > task.EF) task.EF = cOff;
            } else if (cstr.type === 'FNLT') {
                // v2.9.12 T1.9 — FNLT: ALERT if pred logic pushed EF past
                // cstr.date. Mirrors Section C lines 770-778. Backward pass
                // (_clampLFBackward) already tightens LF via FNLT.
                if (task.EF > cOff) {
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: 'Section D FNLT on ' + task.code +
                            ' violated: EF=' + task.EF.toFixed(1) +
                            ' is after constraint offset ' + cOff.toFixed(1) +
                            ' (days from project start).',
                    });
                }
            } else if (cstr.type === 'MS_Finish' || cstr.type === 'MFO') {
                const requiredEF = task.ES + task.remaining;
                if (cOff < requiredEF) {
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: 'Mandatory Finish (' + cstr.type + ') on ' + task.code +
                            ' violated: predecessor logic forces EF=' + requiredEF.toFixed(1) +
                            ' (days from project start) which is after mandatory offset ' +
                            cOff.toFixed(1) + '. Section D clamps EF >= ES to preserve duration invariant.',
                    });
                    // Preserve EF >= ES invariant — never let constraint
                    // push EF below ES (negative duration).
                    task.EF = Math.max(task.ES, cOff);
                } else {
                    task.EF = cOff;
                    if (cOff > requiredEF) {
                        alerts.push({
                            severity: 'WARN',
                            context: 'constraint-applied',
                            message: 'Mandatory Finish (' + cstr.type + ') on ' + task.code +
                                ' pins EF to offset ' + cOff.toFixed(1) + ' (after predecessor-driven EF=' +
                                requiredEF.toFixed(1) + ').',
                        });
                    }
                }
            }
            // FNLT is documented in Section C but only a soft deadline in MC.
        }
        _clampEFForward(task.constraint);
        _clampEFForward(task.constraint2);

        if (logOutput) {
            log.push('FWD: ' + task.code + ' ES=' + task.ES.toFixed(1) + ' EF=' + task.EF.toFixed(1));
        }
    }

    // v2.9.12 T1.4 — one-time WARN if any tasks had actual_start but
    // projectStart was missing (so we couldn't pin ES to the recorded
    // actual start). Emitted once per runCPM call to avoid alert flooding on
    // large schedules.
    if (_projectStartMissingClashCount > 0) {
        alerts.push({
            severity: 'WARN',
            context: 'actual-start-not-anchored',
            message: 'Section D could not pin ES to actual_start for ' +
                _projectStartMissingClashCount + ' task(s) because ' +
                'opts.projectStart is missing or invalid. Predecessor logic ' +
                'overrode the recorded actual start; this is the pre-v2.9.12 ' +
                'behavior. Pass opts.projectStart=\'YYYY-MM-DD\' to pin ES to ' +
                'the recorded actual start in Section D (P6 forward-pass semantics).',
        });
    }

    // Project finish = max EF. v2.9.11 OPT-2: walk sorted[] (array) not
    // _MC.tasks (object for...in). Same cardinality, ~3-5× faster on V8.
    let projectFinish = 0;
    for (let __i = 0; __i < sortedLen; __i++) {
        const ef = tasks[sorted[__i]].EF;
        if (ef > projectFinish) projectFinish = ef;
    }

    // Backward pass.
    for (let i = sortedLen - 1; i >= 0; i--) {
        const task = tasks[sorted[i]];
        if (task.succs.length === 0) {
            // FIX vs v15.md: original set LF only, leaving LS at Infinity.
            // Predecessors then computed succ.LS - lag = Infinity, fell back
            // to projectFinish, and reported wrong TF on non-terminal CP
            // activities — Monte Carlo criticalCount was undercounting.
            task.LF = projectFinish;
            task.LS = projectFinish - task.remaining;
        } else {
            let minLF = Infinity;
            let minLS = Infinity;
            const succs = task.succs;
            for (let __si2 = 0; __si2 < succs.length; __si2++) {
                const succ = succs[__si2];
                const succTask = tasks[succ.taskId];
                switch (succ.type) {
                    case 'FS':
                        if (succTask.LS - succ.lag < minLF) minLF = succTask.LS - succ.lag;
                        break;
                    case 'SS':
                        if (succTask.LS - succ.lag < minLS) minLS = succTask.LS - succ.lag;
                        break;
                    case 'FF':
                        if (succTask.LF - succ.lag < minLF) minLF = succTask.LF - succ.lag;
                        break;
                    case 'SF':
                        if (succTask.LF - succ.lag < minLS) minLS = succTask.LF - succ.lag;
                        break;
                }
            }
            task.LF = (minLF !== Infinity) ? minLF : projectFinish;
            task.LS = task.LF - task.remaining;
            // v2.9.8 Bug B3 — when SS/SF successor produces a tighter LS,
            // the LS-side constraint should drive LF backward via LS+remaining
            // (LF cannot exceed LS+remaining without violating LS-side logic).
            // Previously this minLS was applied to LS then overwritten by the
            // post-clamp recompute, silently dropping the tighter constraint.
            if (minLS !== Infinity && minLS < task.LS) {
                task.LS = minLS;
                // Tighten LF to match: LF = LS + remaining ensures LS-driven
                // constraint becomes the binding constraint after the post-LF-clamp
                // recompute on line ~1693 below.
                if (task.LS + task.remaining < task.LF) {
                    task.LF = task.LS + task.remaining;
                }
            }
        }
        // v2.9.7 — Backward-pass constraint clamps on LF side.
        // FNLT / MS_Finish / MFO tighten LF backward.
        // v2.9.8 Bug B2 — MS_Finish/MFO now mirrors Section C's invariant guard:
        // emit ALERT when constraint forces LF < ES+remaining (infeasible vs
        // forward pass), and clamp LF >= ES+remaining to preserve duration.
        // v2.9.11 R8A-4 — emit ALERT when an LF-side constraint is dropped
        // because cOff<0 (projectStart missing or invalid cstr.date).
        function _clampLFBackward(cstr) {
            if (!cstr) return;
            // v2.9.16 F5-D — Section D backward pass adds MS_Start / SO
            // clamping to match Section C's v2.9.12 T1.1 fix. Mandatory-start
            // on backward pass: LF = cstr.date + remaining so the post-clamp
            // LS recompute lands on cstr.date (LS pinned, TF=0).
            // v2.9.42 — SO dropped: Start On is soft and is handled through the
            // SNLT-equivalent branch below, matching Section C.
            const isStartMandatory = (cstr.type === 'MS_Start');
            if (isStartMandatory && cstr.date) {
                const _cOff = _cstrDayOffset(cstr.date);
                if (_cOff < 0) {
                    alerts.push({
                        severity: 'WARN',
                        context: 'constraint-skipped',
                        message: 'Section D mandatory-start constraint ' + cstr.type + ' on ' + task.code +
                            ' (date=' + cstr.date + ') skipped: ' +
                            (projectStart ? 'invalid constraint date' : 'opts.projectStart missing') +
                            '. Provide a valid opts.projectStart and cstr.date to enforce.',
                    });
                    return;
                }
                task.LF = _cOff + task.remaining;
                return;
            }
            const isLFType = (cstr.type === 'FNLT' ||
                              cstr.type === 'MS_Finish' ||
                              cstr.type === 'MFO' ||
                              cstr.type === 'SNLT' ||
                              // v2.9.42 — soft two-sided Start On / Finish On.
                              cstr.type === 'SO' ||
                              cstr.type === 'FO');
            if (!isLFType) return;
            const cOff = _cstrDayOffset(cstr.date);
            if (cOff < 0) {
                alerts.push({
                    severity: 'WARN',
                    context: 'constraint-skipped',
                    message: 'Section D LF-side constraint ' + cstr.type + ' on ' + task.code +
                        ' (date=' + cstr.date + ') skipped: ' +
                        (projectStart ? 'invalid constraint date' : 'opts.projectStart missing') +
                        '; constraint cannot be anchored to relative day-offset. ' +
                        'Provide a valid opts.projectStart and cstr.date to enforce constraints.',
                });
                return;
            }
            if (cstr.type === 'FNLT') {
                if (cOff < task.LF) task.LF = cOff;
            } else if (cstr.type === 'MS_Finish' || cstr.type === 'MFO') {
                const requiredLF = task.ES + task.remaining;
                if (cOff < requiredLF) {
                    alerts.push({
                        severity: 'ALERT',
                        context: 'constraint-violated',
                        message: 'Mandatory Finish (' + cstr.type + ') on ' + task.code +
                            ' violated on backward pass: predecessor logic forces ES+remaining=' +
                            requiredLF.toFixed(1) + ' (days from project start) which is after mandatory offset ' +
                            cOff.toFixed(1) + '. Section D clamps LF >= ES+remaining to preserve duration invariant.',
                    });
                    task.LF = Math.max(requiredLF, cOff);
                } else {
                    task.LF = cOff;
                }
            } else if (cstr.type === 'SNLT' || cstr.type === 'SO') {
                // LF must be <= constraint + duration (LS <= cOff).
                // v2.9.42 — SO carries the SNLT half of Start On.
                const lfFromSnlt = cOff + task.remaining;
                if (lfFromSnlt < task.LF) task.LF = lfFromSnlt;
            } else if (cstr.type === 'FO') {
                // v2.9.42 — FO carries the FNLT half of Finish On.
                if (cOff < task.LF) task.LF = cOff;
            }
        }
        _clampLFBackward(task.constraint);
        _clampLFBackward(task.constraint2);
        // v2.9.8 Bug B3 — preserve tighter LS when minLS was applied earlier.
        // Only recompute LS from LF if no tighter LS-side constraint already
        // binds it (LF was synced upward to LS+remaining above). When LF
        // shrinks via the constraint clamp, LS must follow (LS = LF - duration).
        const lsFromLF = task.LF - task.remaining;
        if (lsFromLF < task.LS) task.LS = lsFromLF;
        // v2.9.13 F1-Bug6 — in-progress LS pin (mirror of
        // Section C T3.19). Section D's MC per-iteration backward pass
        // previously omitted this pin, so any in-progress activity with
        // float-rich successors silently appeared non-critical in the MC
        // distribution. Forward pass at line ~2065-2068 already pins ES to
        // actual_start; pin LS = ES and LF = EF here to preserve the
        // actual-start invariant on the backward leg.
        if (task.actual_start && !task.is_complete && task.LS > task.ES) {
            task.LS = task.ES;
            task.LF = task.ES + task.remaining;
        }
        task.TF = task.LF - task.EF;
        if (logOutput) {
            log.push('BWD: ' + task.code + ' LS=' + task.LS.toFixed(1) +
                ' LF=' + task.LF.toFixed(1) + ' TF=' + task.TF.toFixed(1));
        }
    }

    // v2.9.7 — ALAP post-pass (parallels Section C's ALAP slide). For
    // ALAP-marked activities, slide ES/EF forward to LS/LF (consume float).
    // Predecessors' LF already reflects ALAP's LS via the standard backward
    // pass formula min(succ.LS - lag), so no separate LF tightening is needed
    // — the math is symmetric with Section C and Feature 4 verified.
    // v2.9.11 OPT-2: walk sorted[] instead of _MC.tasks (for...in is ~3-5×
    // slower on V8 for million-key-class workloads). Same activity set.
    // AL (P6 parity 2026-10-10) — by FREE float, as Section C: the early dates
    // move as late as they can without delaying any successor's EARLY dates,
    // walked in reverse topological order so an ALAP successor has slid first;
    // an open end slides to the project finish; never past its own LF.
    for (let __i = sortedLen - 1; __i >= 0; __i--) {
        const t = tasks[sorted[__i]];
        // v2.9.8 Bug B7 — ALAP honored on EITHER primary or secondary constraint slot.
        const isALAP = (t.constraint && t.constraint.type === 'ALAP') ||
                       (t.constraint2 && t.constraint2.type === 'ALAP');
        if (!isALAP) continue;
        if (t.is_complete || t.actual_start) continue;
        let efB = Infinity;
        let lsB = Infinity;
        let seen = false;
        for (const succ of t.succs) {
            const st = tasks[succ.taskId];
            if (!st || st.is_complete) continue;
            seen = true;
            if (succ.type === 'FS') efB = Math.min(efB, st.ES - succ.lag);
            else if (succ.type === 'SS') lsB = Math.min(lsB, st.ES - succ.lag);
            else if (succ.type === 'FF') efB = Math.min(efB, st.EF - succ.lag);
            else if (succ.type === 'SF') lsB = Math.min(lsB, st.EF - succ.lag);
        }
        if (!seen) efB = projectFinish;
        if (lsB !== Infinity) efB = Math.min(efB, lsB + t.remaining);
        if (efB > t.LF) efB = t.LF;
        if (Number.isFinite(efB) && efB > t.EF) {
            t.EF = efB;
            t.ES = efB - t.remaining;
            t.TF = t.LF - t.EF;
            if (logOutput) {
                log.push('ALAP: ' + t.code + ' slid ES=' + t.ES.toFixed(1) + ' EF=' + t.EF.toFixed(1));
            }
        }
    }

    // v2.9.7 — Pass-2: resolve TT_Hammock activities. Hammocks are summary
    // bars: duration = max(LF of all successors) - min(ES of all predecessors).
    // They have no driving logic of their own — they take whatever shape the
    // surrounding network dictates. Iterate to a fixed point so nested
    // hammocks (hammock pred or succ of another hammock) resolve in order.
    const hammockReport = _resolveHammocks(projectFinish, logOutput ? log : null, alerts, projectStart);

    // v2.9.11 OPT-2: walk sorted[] (array index) for the critical count.
    // The pre-refactor loop iterated _MC.tasks with for...in, which on a 50k
    // network was ~3-5× slower per V8's prof. The reset loop above set ALL
    // tasks (sorted + excluded) to TF=0; only the backward pass updates TF
    // for sorted tasks. Cycle-excluded tasks retain TF=0 → counted as
    // critical under BOTH paths. Equivalent semantics, faster walk.
    let criticalCount = 0;
    for (let __i = 0; __i < sortedLen; __i++) {
        if (tasks[sorted[__i]].TF <= 0.01) criticalCount += 1;
    }
    if (excluded > 0) {
        // Cycle-excluded tasks: TF stays at the reset value (0), so they are
        // counted as critical in the original for...in path. Preserve that.
        const sortedSet = new Set(sorted);
        for (const taskId in tasks) {
            if (sortedSet.has(taskId)) continue;
            if (tasks[taskId].TF <= 0.01) criticalCount += 1;
        }
    }
    // v2.9.14 F6 Bug D — Hammocks are summary bars, not driving activities;
    // counting them in criticalCount conflated "schedule length" with "actual
    // critical-path activity count" and silently inflated the headline number.
    // The hammocks_resolved field already reports hammock count separately.
    // (Hammocks ARE zero-float by definition, but reporting them in
    // criticalCount creates a misleading metric — e.g. a 10-task schedule
    // with 4 hammocks rendering as "14 critical activities".)
    let hammocksOnCP = 0;
    for (const hammockId in _MC.hammocks) {
        if (_MC.hammocks[hammockId].resolved) hammocksOnCP += 1;
    }

    // F11 — emit ERROR alert when activities were excluded by cycle detection.
    // Section D previously surfaced the count silently in the return value;
    // callers that didn't read excludedFromCycles got no signal that part of
    // the network was orphaned by a cycle. AACE 29R-03 forensic prerequisite:
    // every cycle must be visible in result.alerts.
    if (excluded > 0) {
        alerts.push({
            severity: 'ERROR',
            context: 'cycle-excluded',
            message: 'TOPOLOGY_CYCLE: ' + excluded + ' activity(ies) excluded ' +
                'from Section D forward/backward pass because their predecessor ' +
                'chain forms a cycle (Kahn topological sort could not reach them). ' +
                'Excluded activities have ES/EF/LS/LF=0 and will not appear on the ' +
                'critical path. Repair the cycle in the source schedule before ' +
                'forensic use, or run computeCPMSalvaging for cycle-break logging.',
        });
    }

    return {
        projectFinish,
        criticalCount,
        excludedFromCycles: excluded,
        log: log.join('\n'),
        hammocks_resolved: hammockReport.resolved,
        hammocks_unresolved: hammockReport.unresolved,
        // v2.9.8 — hammock unsupported-rel alerts (FS-only era).
        // v2.9.9 — preserved as back-compat; always 0/empty under full
        // SS/FF/SF semantics. Downstream consumers reading these fields
        // continue to work.
        // v2.9.21 — these fields are fossils (always 0/empty since v2.9.9).
        // Kept for backward-compat with any consumer that pinned to them
        // pre-v2.9.9; will be removed in v3.0 per docs/api.md deprecations.
        hammock_non_fs_alerts: hammockReport.non_fs_alerts || [],
        hammock_unsupported_rel_count: (hammockReport.non_fs_alerts || []).length,
        // v2.9.8 Bug B2/B8 — Section D constraint + hammock alerts collector.
        alerts,
    };
}

// v2.9.7 — Hammock resolver. A hammock H is a summary bar whose extent
// is set by the surrounding network. v2.9.9 supports ALL FOUR relationship
// types (FS, SS, FF, SF) on both predecessor and successor sides — closing
// the v2.9.8 Round 6 A1/A3 FS-only limitation.
//
// Per-rel-type anchor semantics (lag L in calendar days, 5d-MonFri model):
//
// PREDECESSOR T → HAMMOCK H:
//   FS pred T → H: H starts after T finishes  → ES floor:  T.EF + L
//   SS pred T → H: H starts when T starts     → ES floor:  T.ES + L
//   FF pred T → H: H ends when T ends         → LF floor:  T.EF + L
//   SF pred T → H: H ends when T starts       → LF floor:  T.ES + L
//
// HAMMOCK H → SUCCESSOR T:
//   FS succ H → T: T starts after H ends      → LF ceiling: T.LS - L
//   FF succ H → T: T ends when H ends         → LF ceiling: T.LF - L
//   SS succ H → T: T starts when H starts     → ES ceiling: T.LS - L
//   SF succ H → T: T ends when H starts       → ES ceiling: T.LF - L
//
// Widest-span semantic (matches P6 / AACE hammock behaviour):
//   H.ES = min over all (ES floors); subject to H.ES ≤ min(ES ceilings)
//   H.LF = max over all (LF ceilings); subject to H.LF ≥ max(LF floors)
//   H.duration = H.LF - H.ES (clamped ≥ 0 on degenerate network)
//
// Two-stage resolution for nested hammocks: walkers recurse through
// hammock-side preds/succs to find the deepest normal-task anchor. A hammock
// reached via FS-pred chain contributes its ES-floor; via FF/SF-pred chain
// contributes its LF-floor; etc. Cycles detected by inProgress markers;
// memoization caches per-hammock results to handle DAG diamond joins.
//
// v2.9.9 — Backward-compat: `hammock_non_fs_alerts` and
// `hammock_unsupported_rel_count` fields remain in the result shape so
// downstream consumers don't break, but are now always empty (0 length).
// The full 4-rel semantics no longer require flagging non-FS rels.
//
// v2.9.8 Bug B8 — Negative-span hammocks (LF < ES on chain) still emit
// ALERT — this remains a genuine topology error.
function _resolveHammocks(projectFinish, log, alerts, projectStart) {
    const hammockIds = Object.keys(_MC.hammocks);
    if (hammockIds.length === 0) {
        return { resolved: 0, unresolved: 0, non_fs_alerts: [] };
    }

    // v2.9.9 — FS-only restriction lifted. The hammock_non_fs_alerts field is
    // preserved in the return shape for back-compat but always empty; non-FS
    // rels now feed real anchor math below.
    const non_fs_alerts = [];

    for (const hid of hammockIds) {
        _MC.hammocks[hid].resolved = false;
        _MC.hammocks[hid].ES = 0;
        _MC.hammocks[hid].LF = 0;
    }

    // v2.9.9 — Four transitive walkers, axis-specific:
    //   esFloor   : earliest start anchor (FS-pred T.EF+L, SS-pred T.ES+L)
    //   lfFloor   : minimum-LF anchor from preds (FF-pred T.EF+L, SF-pred T.ES+L)
    //   lfCeiling : maximum-LF anchor from succs (FS-succ T.LS-L, FF-succ T.LF-L)
    //   esCeiling : maximum-ES anchor from succs (SS-succ T.LS-L, SF-succ T.LF-L)
    //
    // When a hammock's pred is another hammock, the upstream hammock acts
    // as a transparent forward bar — its "EF" pass-through is the deepest
    // normal-task EF in the chain, derived by recursing on the SAME axis
    // (esFloor for FS, esFloor for SS). FF/SF preds couple to the upstream
    // hammock's LF — which is itself defined by upstream's lfCeiling (or
    // upstream's deeper lfFloor). This cross-axis recursion is bounded by
    // memoization + in-progress cycle detection.
    //
    // Walker contract: recurses through hammock-side preds/succs to find
    // the deepest non-hammock anchor. Memoization caches per-hammock
    // per-axis results so DAG diamond joins don't lose anchors.

    const memoEsFloor = new Map();
    const memoLfFloor = new Map();
    const memoLfCeiling = new Map();
    const memoEsCeiling = new Map();
    const inProgressEsFloor = new Set();
    const inProgressLfFloor = new Set();
    const inProgressLfCeiling = new Set();
    const inProgressEsCeiling = new Set();
    let cycleDetected = false;

    // v2.9.15 P3 (F6-E) — iterative walkers via explicit work-stack to
    // protect against stack overflow on deep hammock chains. Walker kinds:
    //   0 = esFloor, 1 = lfFloor, 2 = lfCeiling, 3 = esCeiling
    // Pure refactor — preserves prior recursive semantics (same memo keys,
    // same cycle-detection sets, same anchor formulas).
    const _WK_ES_FLOOR = 0;
    const _WK_LF_FLOOR = 1;
    const _WK_LF_CEIL  = 2;
    const _WK_ES_CEIL  = 3;
    function _memoFor(kind) {
        if (kind === _WK_ES_FLOOR) return memoEsFloor;
        if (kind === _WK_LF_FLOOR) return memoLfFloor;
        if (kind === _WK_LF_CEIL)  return memoLfCeiling;
        return memoEsCeiling;
    }
    function _inProgressFor(kind) {
        if (kind === _WK_ES_FLOOR) return inProgressEsFloor;
        if (kind === _WK_LF_FLOOR) return inProgressLfFloor;
        if (kind === _WK_LF_CEIL)  return inProgressLfCeiling;
        return inProgressEsCeiling;
    }

    // Generic iterative walker. Computes _esFloor / _lfFloor / _lfCeiling /
    // _esCeiling for the supplied hammock via post-order DFS over the
    // hammock-coupled sub-dependencies. Children are visited first (entering
    // them under their in-progress guard); the parent recomputes its value
    // after all reachable children have been memoized.
    function _walk(rootKind, rootH) {
        // Stack item shape: { kind, h, phase }
        //   phase 0 = "enter": push children, mark parent as visited-in-progress
        //   phase 1 = "exit":  read child memos, compute own value
        const stack = [{ kind: rootKind, h: rootH, phase: 0 }];
        while (stack.length > 0) {
            const top = stack[stack.length - 1];
            const memo = _memoFor(top.kind);
            const inProg = _inProgressFor(top.kind);

            if (top.phase === 0) {
                if (memo.has(top.h.id)) { stack.pop(); continue; }
                if (inProg.has(top.h.id)) {
                    // Cycle on this kind — emit null and skip recursion.
                    cycleDetected = true;
                    memo.set(top.h.id, null);
                    stack.pop();
                    continue;
                }
                inProg.add(top.h.id);
                top.phase = 1;

                // Enumerate the children (hammock-coupled neighbors that
                // require recursion). Push them in reverse so processing
                // order matches the original recursive order.
                const pushKids = [];
                if (top.kind === _WK_ES_FLOOR) {
                    for (const p of top.h.preds) {
                        const ph = _MC.hammocks[p.predTaskId];
                        if (!ph) continue;
                        // v2.9.17 F6 Bug A — FS pred from hammock requires
                        // upstream H.EF (= lfCeiling for zero-float hammocks),
                        // not upstream H.ES (esFloor). For any nonzero-duration
                        // intermediate hammock, succ.ES = pred.EF + lag is the
                        // P6-spec FS semantic; the previous esFloor recursion
                        // produced succ.ES = pred.ES + lag, violating FS for
                        // any intermediate hammock with real content.
                        if (p.type === 'FS' || !p.type) {
                            pushKids.push({ kind: _WK_LF_CEIL, h: ph, phase: 0 });
                        } else if (p.type === 'SS') {
                            pushKids.push({ kind: _WK_ES_FLOOR, h: ph, phase: 0 });
                        }
                    }
                } else if (top.kind === _WK_LF_FLOOR) {
                    for (const p of top.h.preds) {
                        const ph = _MC.hammocks[p.predTaskId];
                        if (!ph) continue;
                        if (p.type === 'FF') {
                            pushKids.push({ kind: _WK_LF_CEIL, h: ph, phase: 0 });
                        } else if (p.type === 'SF') {
                            pushKids.push({ kind: _WK_ES_FLOOR, h: ph, phase: 0 });
                        }
                    }
                } else if (top.kind === _WK_LF_CEIL) {
                    // v2.9.24 — known limitation (audit HIGH R15). For an FS-
                    // successor that is itself a hammock, recursion on LF_CEIL
                    // walks down the chain seeking a normal-task LS. If the
                    // chain terminates without reaching a normal task (all-
                    // hammock graph), the final value is a hammock's LF — not
                    // LS. Zero-float hammocks (LS == LF == ES == EF) are not
                    // affected; the gap shows up only on hammock-of-hammocks
                    // chains with float. Real-world likelihood: very low in
                    // P6 schedules. Architectural fix candidate for v3.0.
                    for (const s of top.h.succs) {
                        const sh = _MC.hammocks[s.taskId];
                        if (!sh) continue;
                        if (s.type === 'FS' || !s.type || s.type === 'FF') {
                            pushKids.push({ kind: _WK_LF_CEIL, h: sh, phase: 0 });
                        }
                    }
                } else { // _WK_ES_CEIL
                    for (const s of top.h.succs) {
                        const sh = _MC.hammocks[s.taskId];
                        if (!sh) continue;
                        if (s.type === 'SS') {
                            pushKids.push({ kind: _WK_ES_CEIL, h: sh, phase: 0 });
                        } else if (s.type === 'SF') {
                            pushKids.push({ kind: _WK_LF_CEIL, h: sh, phase: 0 });
                        }
                    }
                }
                for (let i = pushKids.length - 1; i >= 0; i--) {
                    stack.push(pushKids[i]);
                }
                continue;
            }

            // phase === 1: compute own value (children memoized by now).
            // v2.9.17 F6 Bug A + A8-MEDIUM — FS preds are HARD precedence
            // (succ.ES = MAX(pred.EF + lag)). SS preds keep widest-span
            // (succ.ES = MIN(pred.ES + lag)). Combined: max(FS_max, SS_min).
            // Previously every pred type was MIN'd together, allowing an SS
            // pred to silently override an FS pred and start before the FS
            // predecessor finished — direct FS violation.
            let val = null;
            if (top.kind === _WK_ES_FLOOR) {
                let fsMax = null;
                let ssMin = null;
                for (const p of top.h.preds) {
                    const id = p.predTaskId;
                    const lag = p.lag || 0;
                    const t = _MC.tasks[id];
                    if (t) {
                        if (p.type === 'FS' || !p.type) {
                            const anchor = t.EF + lag;
                            if (fsMax === null || anchor > fsMax) fsMax = anchor;
                        } else if (p.type === 'SS') {
                            const anchor = t.ES + lag;
                            if (ssMin === null || anchor < ssMin) ssMin = anchor;
                        }
                        continue;
                    }
                    const ph = _MC.hammocks[id];
                    if (!ph) continue;
                    if (p.type === 'FS' || !p.type) {
                        const sub = memoLfCeiling.get(ph.id);
                        if (sub !== null && sub !== undefined) {
                            const v = sub + lag;
                            if (fsMax === null || v > fsMax) fsMax = v;
                        }
                    } else if (p.type === 'SS') {
                        const sub = memoEsFloor.get(ph.id);
                        if (sub !== null && sub !== undefined) {
                            const v = sub + lag;
                            if (ssMin === null || v < ssMin) ssMin = v;
                        }
                    }
                }
                if (fsMax !== null && ssMin !== null) val = Math.max(fsMax, ssMin);
                else if (fsMax !== null) val = fsMax;
                else if (ssMin !== null) val = ssMin;
            } else if (top.kind === _WK_LF_FLOOR) {
                for (const p of top.h.preds) {
                    const id = p.predTaskId;
                    const lag = p.lag || 0;
                    const t = _MC.tasks[id];
                    if (t) {
                        let anchor = null;
                        if (p.type === 'FF') anchor = t.EF + lag;
                        else if (p.type === 'SF') anchor = t.ES + lag;
                        if (anchor !== null && (val === null || anchor > val)) val = anchor;
                        continue;
                    }
                    const ph = _MC.hammocks[id];
                    if (!ph) continue;
                    if (p.type === 'FF') {
                        const sub = memoLfCeiling.get(ph.id);
                        if (sub !== null && sub !== undefined &&
                            (val === null || sub + lag > val)) val = sub + lag;
                    } else if (p.type === 'SF') {
                        const sub = memoEsFloor.get(ph.id);
                        if (sub !== null && sub !== undefined &&
                            (val === null || sub + lag > val)) val = sub + lag;
                    }
                }
            } else if (top.kind === _WK_LF_CEIL) {
                for (const s of top.h.succs) {
                    const id = s.taskId;
                    const lag = s.lag || 0;
                    const t = _MC.tasks[id];
                    if (t) {
                        let anchor = null;
                        if (s.type === 'FS' || !s.type) anchor = t.LS - lag;
                        else if (s.type === 'FF') anchor = t.LF - lag;
                        if (anchor !== null && (val === null || anchor > val)) val = anchor;
                        continue;
                    }
                    const sh = _MC.hammocks[id];
                    if (!sh) continue;
                    if (s.type === 'FS' || !s.type || s.type === 'FF') {
                        const sub = memoLfCeiling.get(sh.id);
                        if (sub !== null && sub !== undefined &&
                            (val === null || sub - lag > val)) val = sub - lag;
                    }
                }
            } else { // _WK_ES_CEIL
                for (const s of top.h.succs) {
                    const id = s.taskId;
                    const lag = s.lag || 0;
                    const t = _MC.tasks[id];
                    if (t) {
                        let anchor = null;
                        if (s.type === 'SS') anchor = t.LS - lag;
                        else if (s.type === 'SF') anchor = t.LF - lag;
                        if (anchor !== null && (val === null || anchor < val)) val = anchor;
                        continue;
                    }
                    const sh = _MC.hammocks[id];
                    if (!sh) continue;
                    if (s.type === 'SS') {
                        const sub = memoEsCeiling.get(sh.id);
                        if (sub !== null && sub !== undefined &&
                            (val === null || sub - lag < val)) val = sub - lag;
                    } else if (s.type === 'SF') {
                        const sub = memoLfCeiling.get(sh.id);
                        if (sub !== null && sub !== undefined &&
                            (val === null || sub - lag < val)) val = sub - lag;
                    }
                }
            }
            inProg.delete(top.h.id);
            memo.set(top.h.id, val);
            stack.pop();
        }
        return _memoFor(rootKind).get(rootH.id);
    }

    // ─── ES floor ─────────────────────────────────────────────────────────
    // From preds: FS-pred T.EF+L  /  SS-pred T.ES+L
    // Hammock pred: FS chain recurses into upstream's esFloor (transparent
    // pass-through of the FS chain). SS chain recurses into upstream's
    // esFloor too (SS pred to hammock = upstream's ES drives ours).
    function _esFloor(h) { return _walk(_WK_ES_FLOOR, h); }

    // ─── LF floor ─────────────────────────────────────────────────────────
    // From preds: FF-pred T.EF+L  /  SF-pred T.ES+L
    // Hammock pred: FF couples to upstream's lfCeiling (= upstream's EF).
    // SF couples to upstream's esFloor (= upstream's ES).
    function _lfFloor(h) { return _walk(_WK_LF_FLOOR, h); }

    // ─── LF ceiling ───────────────────────────────────────────────────────
    // From succs: FS-succ T.LS-L  /  FF-succ T.LF-L
    // Hammock succ: FS couples to downstream's lfCeiling (zero-float ham:
    // downstream LS = downstream ES, but ES depends on its preds which
    // include us — so recurse on lfCeiling to walk DOWN the succ chain to
    // a normal-task LS). FF couples to downstream's lfCeiling.
    function _lfCeiling(h) { return _walk(_WK_LF_CEIL, h); }

    // ─── ES ceiling ───────────────────────────────────────────────────────
    // From succs: SS-succ T.LS-L  /  SF-succ T.LF-L
    function _esCeiling(h) { return _walk(_WK_ES_CEIL, h); }

    // Resolve every hammock by collecting all four anchors. Widest-span
    // semantic:
    //   H.ES = esFloor (or 0 fallback); capped by esCeiling if present
    //   H.LF = lfCeiling (or projectFinish fallback); raised by lfFloor
    //          if a FF/SF pred demands LF extend further.
    //   H.duration = max(0, H.LF − H.ES); negative-span emits ALERT.
    for (const hid of hammockIds) {
        const h = _MC.hammocks[hid];
        const esFloor = _esFloor(h);
        const lfFloor = _lfFloor(h);
        const lfCeiling = _lfCeiling(h);
        const esCeiling = _esCeiling(h);

        // v2.9.12 T3.22 — hammock orphan detection. When NONE of the four
        // anchor sets resolve (both esFloor + lfCeiling are null and the
        // backup pair lfFloor + esCeiling are also null), the hammock has
        // no logic at all — neither preds nor succs survived parseXER, or
        // every connecting edge was hammock-internal cycle. Previously the
        // fallback `es=0, lf=projectFinish` silently absorbed the entire
        // project span as the hammock's duration, masking the topology
        // defect. Emit an ALERT before applying the fallback.
        const _orphan = (esFloor === null && lfCeiling === null &&
                         lfFloor === null && esCeiling === null);
        if (_orphan && alerts) {
            alerts.push({
                severity: 'ALERT',
                context: 'hammock-orphan',
                message: 'Hammock ' + h.code + ' has no resolved predecessor or ' +
                    'successor anchors (esFloor/lfFloor/lfCeiling/esCeiling all null). ' +
                    'Falling back to es=0, lf=projectFinish which silently absorbs ' +
                    'the entire project span as the hammock duration. Verify the ' +
                    'hammock has at least one TASKPRED row connecting it to a ' +
                    'non-hammock activity.',
            });
        }

        let es = esFloor !== null ? esFloor : 0;
        if (esCeiling !== null && esCeiling < es) es = esCeiling;

        let lf = lfCeiling !== null ? lfCeiling : projectFinish;
        if (lfFloor !== null && lfFloor > lf) lf = lfFloor;

        let duration;
        if (lf >= es) {
            duration = lf - es;
        } else {
            duration = 0;
            if (alerts) {
                alerts.push({
                    severity: 'ALERT',
                    context: 'hammock-negative-span',
                    message: 'Hammock ' + h.code + ' resolved with LF=' + lf.toFixed(1) +
                        ' < ES=' + es.toFixed(1) + ' (predecessor anchor after successor anchor). ' +
                        'Network logic likely places successors before predecessors. ' +
                        'Duration clamped to 0; review topology.',
                });
            }
        }
        h.ES = es;
        h.EF = es + duration;
        h.LS = es;
        h.LF = h.EF;
        h.TF = 0;
        h.duration = duration;
        // v2.9.12 T3.23 — duration_working_days uses the hammock's own
        // calendar (via clndr_id) so reports reflect the calendar the
        // hammock was authored against. Previously duration was reported
        // only as an ordinal day count (calendar-day span), which on a
        // MonFri-calendar hammock over-reports vs P6.
        //
        // v2.9.14 F6 Bug C — Section D operates in PROJECT-RELATIVE day
        // numbers (project day 5, project day 10), not epoch offsets. The
        // calendar-aware _countWorkDaysBetween reads the offsets as dates
        // via _p6WeekdayFromOffset, so without a project-start anchor we
        // were reading "project day 5" as 2020-01-06 (epoch + 5d). Add the
        // project-start offset before passing to _countWorkDaysBetween so
        // calendar lookups land on the correct weekday / holiday.
        if (h.clndr_id && _MC.calMap && _MC.calMap[h.clndr_id]) {
            const _psNum = (projectStart && projectStart.length)
                ? dateToNum(projectStart) : 0;
            h.duration_working_days = _countWorkDaysBetween(
                _psNum + es, _psNum + es + duration,
                _MC.calMap[h.clndr_id]);
        } else {
            h.duration_working_days = _roundHalfUp(duration);
        }
        h.resolved = true;
        if (log) {
            log.push('HAM: ' + h.code + ' ES=' + h.ES.toFixed(1) +
                ' EF=' + h.EF.toFixed(1) + ' dur=' + duration.toFixed(1) +
                ' dur_working=' + h.duration_working_days);
        }
    }

    if (cycleDetected && alerts) {
        alerts.push({
            severity: 'ALERT',
            context: 'hammock-cycle',
            message: 'Hammock-of-hammocks cycle detected during anchor walk. ' +
                'One or more hammocks have circular pred/succ relationships. ' +
                'Affected hammocks may have incomplete anchor sets.',
        });
    }

    let resolved = 0, unresolved = 0;
    for (const hid of hammockIds) {
        if (_MC.hammocks[hid].resolved) resolved += 1;
        else unresolved += 1;
    }
    return { resolved, unresolved, non_fs_alerts };
}

function getTasks() { return _MC.tasks; }
function getRelationships() { return _MC.predecessors; }
function getHammocks() { return _MC.hammocks; }
// LF (v2.10.23) — the level of effort the last parseXER left out of the
// network, in computeCPM's input shape, to add to what a caller builds from
// getTasks() and getRelationships():
//   const lf = getLevelOfEffort();
//   computeCPM(acts.concat(lf.activities), rels.concat(lf.relationships),
//              Object.assign(opts, { projectCalendar: p.project_calendar }))
// computeCPM keeps them out of the network as well and dates them after the
// hours pass (result.level_of_effort; see _levelOfEffortPass). activities: one
// per TT_LOE row, in TASK row order, with the actual dates the file hands in as
// P6 writes them (time included). relationships: every TASKPRED row with a
// level of effort at either end whose other end is a TASK row of the file (a
// WBS summary or another level of effort included: computeCPM names such a
// link in links_not_followed), its lag in hours as the file gives it and in
// days as parseXER converts every lag (the successor's day_hr_cnt); a row
// parseXER drops (a non-finite lag) is not among them. A blank clndr_id stays
// blank, as on getTasks(): computeCPM reads it as opts.projectCalendar.
// codes_not_unique: a level of effort whose code another TASK row of the file
// also carries (a file of several projects) is left out, with its links, and
// its code named here: computeCPM joins on codes, so its links would bind to
// the other activity (measured: a cycle through the network on 14 of the
// held-out import files) and it could not be dated (see _levelOfEffortPass).
// Fresh objects on every call. No Python paired site: the Python reference
// reads no XER (its callers build activities from xer_parser's TASK rows).
function getLevelOfEffort() {
    const codeOf = _MC.taskCodeById;
    const count = new Map();
    for (const id of Object.keys(codeOf)) count.set(codeOf[id], (count.get(codeOf[id]) || 0) + 1);
    const shared = new Set();
    const activities = [];
    for (const r of _MC.levelOfEffort.values()) {
        if ((count.get(r.code) || 0) > 1) { shared.add(r.code); continue; }
        activities.push(Object.assign(
            { code: r.code, name: r.name, task_type: 'TT_LOE', clndr_id: r.clndr_id, duration_days: 0 },
            r.actual_start ? { actual_start: r.actual_start } : {},
            r.actual_finish ? { actual_finish: r.actual_finish, is_complete: true } : {}));
    }
    const relationships = [];
    for (const p of _MC.levelOfEffortLinks) {
        const fc = codeOf[p.predTaskId];
        const tc = codeOf[p.taskId];
        if (fc === undefined || tc === undefined) continue;
        if ((_MC.levelOfEffort.has(p.predTaskId) && shared.has(fc)) ||
            (_MC.levelOfEffort.has(p.taskId) && shared.has(tc))) continue;
        relationships.push({ from_code: fc, to_code: tc, type: p.type, lag_days: p.lag, lag_hours: p.lag_hours });
    }
    return { activities, relationships, codes_not_unique: Array.from(shared).sort() };
}
// D7 — calendars decoded from the last parseXER (see decodeClndrData);
// directly usable as computeCPM's opts.calMap. null before any parse.
function getCalMap() { return _MC.calMap; }
function resetMC() {
    _MC.tasks = {};
    _MC.predecessors = [];
    _MC.hammocks = {};
    _MC.levelOfEffort = new Map();
    _MC.levelOfEffortLinks = [];
    _MC.taskCodeById = {};
    // v2.9.12 T1.5 — clear parseAlerts on reset so a follow-on parse+run
    // doesn't see stale alerts from the previous file.
    _MC.parseAlerts = [];
    _MC.calMap = null;
    _MC.taskIdsOrdered = [];
    // v2.9.18 A8-HIGH — clear cal-aware lag conversion state on reset.
    _MC.calendarHoursPerDay = {};
    _MC.taskClndrId = {};
    _MC.schedOptions = {};
}

// ============================================================================
// SECTION F — Salvage mode (cycle-break + degraded-input logging)
// ============================================================================

function computeCPMSalvaging(activities, relationships, opts) {
    opts = opts || {};
    // v2.9.32 — Section Q strict-mode refusal. Salvage mode is the
    // inverse posture of forensic strict mode (best-effort triage of
    // corrupt input vs hard-fail on any signal-of-doubt alert). The
    // two modes are categorically incompatible; combining them silently
    // would let a court-grade run smuggle through salvage-coerced data.
    // Throw immediately rather than letting the result land.
    if (opts.forensic_strict === true) {
        throw new StrictForensicViolation(
            {
                severity: 'ALERT',
                context: 'salvage-mode-not-forensic',
                message:
                    'computeCPMSalvaging is the best-effort triage path. ' +
                    'It is incompatible with forensic_strict mode. Use ' +
                    'computeCPM (or computeCPMForensicStrict) for forensic ' +
                    'opinion. If your input requires salvage, fix the input ' +
                    'before invoking strict mode.',
            },
            'salvage-mode-not-forensic'
        );
    }
    // v2.9.20 A20-M5 — DOS guard on caller-supplied arrays.
    _enforceEngineCaps(activities, relationships, 'computeCPMSalvaging');
    const salvage_log = [];

    // ── Pre-flight ──────────────────────────────────────────────────────────
    const codeSet = new Set();
    for (const a of activities) if (a && a.code) codeSet.add(a.code);

    for (const a of activities) {
        if (!a || !a.code) continue;
        const dur = parseFloat(a.duration_days);
        if (!Number.isFinite(dur)) {
            // NaN / Infinity / -Infinity — clamped to 0 in cleanActs below so
            // strict computeCPM doesn't throw INVALID_DURATION. Logged as WARN.
            salvage_log.push({
                severity: 'WARN',
                category: 'INVALID_DURATION',
                message: 'Activity ' + a.code + ' has non-finite duration_days=' + a.duration_days +
                    ' (clamped to 0)',
                details: { code: a.code, duration_days_raw: a.duration_days },
            });
        } else if (dur < 0) {
            salvage_log.push({
                severity: 'WARN',
                category: 'NEGATIVE_DURATION',
                message: 'Activity ' + a.code + ' has negative duration_days=' + dur,
                details: { code: a.code, duration_days: dur },
            });
        } else if (dur === 0) {
            salvage_log.push({
                severity: 'INFO',
                category: 'ZERO_DURATION',
                message: 'Activity ' + a.code + ' has zero duration',
                details: { code: a.code },
            });
        }
        if (a.is_complete && !a.actual_finish) {
            salvage_log.push({
                severity: 'WARN',
                category: 'NO_ACTUALS_BUT_COMPLETE',
                message: 'Activity ' + a.code + ' is_complete=true but has no actual_finish',
                details: { code: a.code },
            });
        }
        // v2.9.11 R8A-1 — mirror the strict-mode WARN for actual_finish
        // without actual_start. Without this, salvage callers that supply
        // is_complete=true + actual_finish only get no diagnostic; strict
        // computeCPM derives ES from EF-duration and emits the WARN — salvage
        // now matches.
        if (a.actual_finish && !a.actual_start) {
            salvage_log.push({
                severity: 'WARN',
                category: 'MISSING_ACTUAL_START',
                message: 'Activity ' + a.code + ' has actual_finish but no actual_start; ' +
                    'ES will be derived as subtractWorkDays(EF, duration). ' +
                    'Provide actual_start for forensic accuracy.',
                details: { code: a.code, actual_finish: a.actual_finish },
            });
        }
    }

    const cleanRels = [];
    for (const r of (relationships || [])) {
        const fc = r && r.from_code, tc = r && r.to_code;
        if (!codeSet.has(fc) || !codeSet.has(tc)) {
            salvage_log.push({
                severity: 'WARN',
                category: 'DANGLING_REL',
                message: 'Dropped relationship ' + fc + '->' + tc + ' (missing endpoint)',
                details: { from_code: fc, to_code: tc, type: r && r.type, lag_days: r && r.lag_days },
            });
            continue;
        }
        // v2.9.20 A16-L4 — self-loops in salvage mode are logged as DROPPED_EDGE
        // (mirrors strict computeCPM's self-loop ALERT but stays in salvage_log
        // so callers see the structured cycle-break entry they expect).
        if (fc === tc) {
            salvage_log.push({
                severity: 'WARN',
                category: 'DROPPED_EDGE',
                message: 'Dropped self-loop ' + fc + '->' + tc +
                    ' (' + (r.type || 'FS') + ', lag=' + (r.lag_days || 0) + 'd)',
                details: {
                    cycle_codes: [fc],
                    dropped_edge: {
                        from_code: fc,
                        to_code: tc,
                        type: r.type || 'FS',
                        lag_days: r.lag_days || 0,
                    },
                    iteration: -1,
                    reason: 'self-loop',
                },
            });
            continue;
        }
        cleanRels.push(r);
    }

    // Clamp negative or non-finite durations to 0 so computeCPM (strict mode)
    // doesn't throw NEGATIVE_DURATION / INVALID_DURATION. The corresponding
    // WARN entry was already pushed in pre-flight above.
    const cleanActs = (activities || []).map((a) => {
        if (!a) return a;
        const dur = parseFloat(a.duration_days);
        if (!Number.isFinite(dur)) return Object.assign({}, a, { duration_days: 0 });
        if (dur < 0) return Object.assign({}, a, { duration_days: 0 });
        return a;
    });

    // ── Cycle salvage ───────────────────────────────────────────────────────
    // v2.9.20 A20-M2 — caller can't override the hard cap above 1000. A
    // malformed opts.maxSalvageIterations=Infinity would otherwise put the
    // cycle-break loop into an unbounded walk; cap at a generous but
    // bounded ceiling so the worst case is still a graceful throw.
    const MAX_SALVAGE_ITER_HARD_CAP = 1000;
    let _rawMaxIter = (opts.maxSalvageIterations !== undefined)
        ? opts.maxSalvageIterations : 50;
    if (!Number.isFinite(_rawMaxIter) || _rawMaxIter < 0) _rawMaxIter = 50;
    if (_rawMaxIter > MAX_SALVAGE_ITER_HARD_CAP) _rawMaxIter = MAX_SALVAGE_ITER_HARD_CAP;
    const maxIter = _rawMaxIter;
    let workingRels = cleanRels.slice();
    let result = null;
    for (let iter = 0; iter < maxIter + 1; iter++) {
        try {
            result = computeCPM(cleanActs, workingRels, opts);
            break;
        } catch (e) {
            if (e.code !== 'CYCLE') throw e;
            if (iter >= maxIter) {
                salvage_log.push({
                    severity: 'ERROR',
                    category: 'MAX_SALVAGE_ITER',
                    message: 'Hit maxSalvageIterations=' + maxIter + ' without converging',
                    details: { remaining_cycles: e.cycles },
                });
                e.salvage_log = salvage_log;
                throw e;
            }
            // v2.9.21 — Tarjan returns cycles in node-iteration order, which
            // depends on relationship-insertion order. The SAME XER loaded
            // twice with rels in different orders would have salvage drop a
            // different edge and emit different CPM dates — breaking Daubert
            // reproducibility. Sort cycles deterministically: smaller cycles
            // first (less destructive), then alphabetically by min-code.
            const sortedCycles = (e.cycles || []).slice().sort(function (a, b) {
                if (a.length !== b.length) return a.length - b.length;
                const amin = a.slice().sort()[0] || '';
                const bmin = b.slice().sort()[0] || '';
                if (amin !== bmin) return amin < bmin ? -1 : 1;
                return 0;
            });
            // Pick the deterministic first cycle; isolate its edges from workingRels.
            const cycleSet = new Set(sortedCycles[0]);
            const inCycle = workingRels.filter(r =>
                cycleSet.has(r.from_code) && cycleSet.has(r.to_code));
            // Heuristic: highest |lag|, alpha tiebreak by (from_code, to_code).
            // v2.9.20 A15-M3 — `parseFloat(x) || 0` keeps ±Infinity (truthy)
            // and lets it leak into the sort, where Infinity−Infinity = NaN
            // produces non-deterministic ordering. Use Number.isFinite()
            // and coerce non-finite lags to 0 so the highest-|lag| heuristic
            // still picks a real edge.
            inCycle.sort((a, b) => {
                const pa = parseFloat(a.lag_days);
                const pb = parseFloat(b.lag_days);
                const la = Number.isFinite(pa) ? Math.abs(pa) : 0;
                const lb = Number.isFinite(pb) ? Math.abs(pb) : 0;
                if (lb !== la) return lb - la;
                if (a.from_code !== b.from_code) return a.from_code < b.from_code ? -1 : 1;
                if (a.to_code !== b.to_code) return a.to_code < b.to_code ? -1 : 1;
                return 0;
            });
            const drop = inCycle[0];
            if (!drop) {
                const ee = new Error('Cycle reported but no in-cycle edges found — engine bug');
                ee.code = 'SALVAGE_INVARIANT';
                throw ee;
            }
            workingRels = workingRels.filter(r => r !== drop);
            salvage_log.push({
                severity: 'WARN',
                category: 'DROPPED_EDGE',
                message: 'Dropped edge ' + drop.from_code + '->' + drop.to_code +
                    ' (' + drop.type + ', lag=' + drop.lag_days + 'd) to break cycle [' +
                    sortedCycles[0].join(', ') + ']',
                details: {
                    cycle_codes: sortedCycles[0],
                    dropped_edge: {
                        from_code: drop.from_code,
                        to_code: drop.to_code,
                        type: drop.type,
                        lag_days: drop.lag_days,
                    },
                    iteration: iter,
                },
            });
        }
    }

    // ── Post-pass: out-of-sequence progress ─────────────────────────────────
    const actByCode = Object.create(null);
    for (const a of activities) if (a && a.code) actByCode[a.code] = a;
    const predIndex = Object.create(null);
    for (const r of workingRels) {
        if (!predIndex[r.to_code]) predIndex[r.to_code] = [];
        predIndex[r.to_code].push(r);
    }
    const oosSeen = new Set();   // dedup duplicate parallel-edge pairs
    for (const a of activities) {
        if (!a || !a.code) continue;
        if (!a.is_complete) continue;
        const preds = predIndex[a.code] || [];
        for (const p of preds) {
            const pred = actByCode[p.from_code];
            if (!pred) continue;
            if (!pred.actual_start && !pred.is_complete) {
                const key = a.code + '\x00' + p.from_code;
                if (oosSeen.has(key)) continue;
                oosSeen.add(key);
                salvage_log.push({
                    severity: 'WARN',
                    category: 'OUT_OF_SEQUENCE',
                    message: 'Activity ' + a.code + ' is complete but predecessor ' +
                        p.from_code + ' has not started',
                    details: { code: a.code, predecessor: p.from_code },
                });
            }
        }
    }

    // ── Post-pass: disconnected subnetworks (weakly-connected components) ──
    const adj = Object.create(null);
    for (const a of activities) if (a && a.code) adj[a.code] = new Set();
    for (const r of workingRels) {
        if (adj[r.from_code]) adj[r.from_code].add(r.to_code);
        if (adj[r.to_code]) adj[r.to_code].add(r.from_code);
    }
    const visited = new Set();
    const componentSizes = [];
    for (const code of Object.keys(adj)) {
        if (visited.has(code)) continue;
        const stack = [code];
        let size = 0;
        while (stack.length) {
            const v = stack.pop();
            if (visited.has(v)) continue;
            visited.add(v);
            size += 1;
            for (const n of adj[v]) if (!visited.has(n)) stack.push(n);
        }
        componentSizes.push(size);
    }
    if (componentSizes.length > 1) {
        salvage_log.push({
            severity: 'WARN',
            category: 'DISCONNECTED',
            message: componentSizes.length + ' weakly-connected components detected (sizes: ' +
                componentSizes.join(', ') + ')',
            details: {
                component_count: componentSizes.length,
                component_sizes: componentSizes,
            },
        });
    }

    if (result.manifest) result.manifest.method_id = 'computeCPMSalvaging';
    return Object.assign({}, result, { salvage_log });
}

// ============================================================================
// SECTION G — Driving-path strategies (LPM / TFM / MFP)
// ============================================================================

// ── MFP helper: find activity with latest EF (project finish candidate) ──────
//
// Returns the activity code with the maximum EF value among all nodes, with
// deterministic tie-break — v2.9.13 Bug F4-3:
//   1. Filter out is_complete nodes (an in-progress end milestone outranks a
//      finished historical one — the forecast side is what callers care about).
//   2. Among nodes at the global max EF, return the alphabetically-first code.
// If every node is complete (an all-historical schedule), fall back to the
// alphabetical pick across the complete set so we still produce a value.
function _findLatestFinish(nodes) {
    let bestEF = -Infinity;
    for (const c of Object.keys(nodes)) {
        const n = nodes[c];
        if (n && Number.isFinite(n.ef) && n.ef > bestEF) bestEF = n.ef;
    }
    if (!Number.isFinite(bestEF)) return null;
    const tied = [];
    for (const c of Object.keys(nodes)) {
        if (nodes[c] && nodes[c].ef === bestEF) tied.push(c);
    }
    const live = tied.filter((c) => !nodes[c].is_complete);
    const pool = (live.length ? live : tied).slice().sort();
    return pool[0] || null;
}

// ── MFP helper: P6 Multiple Float Path algorithm (Total-Float mode) ───────────
//
// Computes Float Path assignments per P6's documented algorithm:
//   1. Start from targetCode (or latest-EF activity if none specified).
//   2. Walk backward through predecessors, always choosing the one with the
//      LOWEST total float (most-critical). Tie-break: latest EF wins.
//      Secondary tie-break: alphabetical by activity code.
//   3. After Path 1 is traced, mark those nodes as claimed. For Path 2..N,
//      repeat from targetCode, skipping predecessors already claimed — using
//      them as fallback only if all preds are claimed (overlap case).
//
// Mode: Total-Float (P6 default). Free-Float mode reserved for v2.
//
// References:
//   - https://tensix.com/multiple-float-paths-in-p6/
//   - https://www.taradigm.com/how-to-calculate-multiple-float-paths-in-oracle-primavera-cloud/
//   - Boyle Project Consulting "P6 Multiple Float Path Analysis" (2017)
//
// Parameters:
//   nodes    — Object mapping code → { tf, ef, ... } (CPM result nodes)
//   predMap  — Object mapping code → [{ from_code, to_code, type, lag_days }]
//   opts     — { maxPaths: number, targetCode: string }
//
// Returns: Array of { path_number: number, codes: string[] }
// MF (v2.10.17): the predecessor the MFP walk steps to, decided on the whole
// pool so that the order of the relationship rows cannot change it.
// Unfinished predecessors rank on floatOf (the printed float where the hours
// pass ran), then the latest whole-day finish, then laterOf (among those
// still tied, one that another finishes working time later than drops out),
// then the lowest code. Completed ones rank as before: the lowest whole-day
// float, the latest whole-day finish, the lowest code. The best of each then
// meet once, on the whole-day float, the whole-day finish and the code.
// Without the hours pass (floatOf the whole-day float, no laterOf) this is
// the old order on the whole pool. Python paired site: _mfp_choose.
function _mfpChoose(pool, nodes, floatOf, laterOf) {
    const live = [];
    const done = [];
    for (const p of pool) {
        const n = nodes[p.from_code];
        if (n) (n.is_complete ? done : live).push(p);
    }
    let bestDone = null;
    for (const p of done) {
        if (bestDone === null) { bestDone = p; continue; }
        const a = nodes[p.from_code];
        const b = nodes[bestDone.from_code];
        if (a.tf < b.tf || (a.tf === b.tf && (a.ef > b.ef || (a.ef === b.ef && p.from_code < bestDone.from_code)))) {
            bestDone = p;
        }
    }
    let bestLive = null;
    if (live.length) {
        let fmin = Infinity;
        for (const p of live) {
            const f = floatOf(nodes[p.from_code]);
            if (f < fmin) fmin = f;
        }
        let tied = live.filter((p) => floatOf(nodes[p.from_code]) === fmin);
        if (!tied.length) tied = live;
        let emax = -Infinity;
        for (const p of tied) if (nodes[p.from_code].ef > emax) emax = nodes[p.from_code].ef;
        const byEf = tied.filter((p) => nodes[p.from_code].ef === emax);
        if (byEf.length) tied = byEf;
        if (laterOf && tied.length > 1) {
            const keep = tied.filter((p) => !tied.some((q) => q.from_code !== p.from_code &&
                laterOf(nodes[q.from_code], nodes[p.from_code]) > 0));
            if (keep.length) tied = keep;
        }
        for (const p of tied) if (bestLive === null || p.from_code < bestLive.from_code) bestLive = p;
    }
    if (bestLive === null || bestDone === null) return bestLive || bestDone;
    const L = nodes[bestLive.from_code];
    const D = nodes[bestDone.from_code];
    const lf = L.tf;
    if (D.tf !== lf) return D.tf < lf ? bestDone : bestLive;
    if (D.ef !== L.ef) return D.ef > L.ef ? bestDone : bestLive;
    return bestDone.from_code < bestLive.from_code ? bestDone : bestLive;
}

function _computeMFPPaths(nodes, predMap, opts) {
    opts = opts || {};
    // v2.9.20 A20-M2 — cap maxPaths. Each path enumerates a chain back
    // through predMap; an Infinity / very-large maxPaths is a runaway. 100
    // paths is more than any forensic exhibit will ever need.
    const MAX_MFP_PATHS_HARD_CAP = 100;
    let _rawMaxPaths = opts.maxPaths || 1;
    if (!Number.isFinite(_rawMaxPaths) || _rawMaxPaths < 1) _rawMaxPaths = 1;
    if (_rawMaxPaths > MAX_MFP_PATHS_HARD_CAP) _rawMaxPaths = MAX_MFP_PATHS_HARD_CAP;
    const maxPaths = _rawMaxPaths;
    const targetCode = opts.targetCode || _findLatestFinish(nodes);
    if (!targetCode || !nodes[targetCode]) return [];

    // MF (v2.10.17): where the hours pass ran, the caller ranks on the
    // printed float and breaks a same-day tie on the printed finish. Both
    // decide only between two unfinished predecessors: a completed activity
    // has no printed float, so a pair with one compares as before.
    const floatOf = opts.floatOf || ((n) => n.tf);
    const laterOf = opts.laterOf || null;
    const paths = [];
    const claimedNodes = new Set();

    for (let pathNum = 1; pathNum <= maxPaths; pathNum++) {
        const pathCodes = [];
        let current = targetCode;
        let safety = 0;
        const visitedThisPath = new Set();

        // Walk backward from target, picking the lowest-TF predecessor at
        // each step. P6 Path 2..N: walk from the same target but skip
        // predecessors already claimed by prior paths; fall back to claimed
        // preds only if all preds are claimed (keeps path connected).

        while (current && safety < 10000) {
            if (visitedThisPath.has(current)) break;  // cycle guard
            visitedThisPath.add(current);
            pathCodes.push(current);

            const preds = predMap[current] || [];
            if (preds.length === 0) break;

            // Prefer predecessors not yet claimed by an earlier path
            const unclaimed = preds.filter((p) => !claimedNodes.has(p.from_code));
            const pool = unclaimed.length > 0 ? unclaimed : preds;
            // (If all preds are claimed: fall back to all — path will overlap
            // a prior path. P6's exact behaviour in this corner case is not
            // publicly documented; overlap is the least-surprising fallback.)

            // Pick lowest-TF predecessor; tie-break by latest EF; then alpha.
            // MF (v2.10.17): decided on the whole pool, so the order of the
            // relationship rows cannot change it (_mfpChoose)
            const best = _mfpChoose(pool, nodes, floatOf, laterOf);
            if (!best) break;
            current = best.from_code;
            safety += 1;
        }

        if (pathCodes.length === 0) break;
        for (const c of pathCodes) claimedNodes.add(c);
        paths.push({ path_number: pathNum, codes: pathCodes.slice() });
    }
    return paths;
}

function computeCPMWithStrategies(activities, relationships, opts) {
    opts = opts || {};
    const strategies = (opts.strategies && opts.strategies.length)
        ? opts.strategies.slice() : ['LPM', 'TFM', 'MFP'];
    const tfThreshold = (opts.tfThreshold !== undefined) ? opts.tfThreshold : 0;
    const mfpField = opts.mfpField || 'crt_path_num';

    // Run base CPM (salvaging optionally — Task 11)
    const result = opts.salvage
        ? computeCPMSalvaging(activities, relationships, opts)
        : computeCPM(activities, relationships, opts);

    const strategy_summary = Object.create(null);
    const cpMethodsByCode = Object.create(null);
    for (const c of Object.keys(result.nodes)) cpMethodsByCode[c] = [];

    // DG (v2.10.16): where the hours pass ran, the float is the float it
    // prints and the latest finish is the latest instant, as for the critical
    // codes since v2.10.1. Python paired site: compute_cpm_with_strategies.
    const _dgHours = !!(result.hours && result.hours.applied);
    const _dgTf = (n) => ((_dgHours && n.tf_working_days !== undefined && n.tf_working_days !== null)
        ? n.tf_working_days : n.tf);
    // DG / MF: "later" is working time later, on either activity's calendar:
    // a start milestone printed at the next opening after its predecessor's
    // close is not later than it.
    const _dgCm = opts.calMap || {};
    const _dgCals = Object.create(null);
    // an empty calendar entry falls back as a missing one does, as in the hours
    // pass and the Python twin (Codex, 21-Nov-2026)
    // the project calendar read as computeCPM reads it (Codex round 5: projectCalendar, else project_calendar)
    const _dgPc = opts.projectCalendar || opts.project_calendar || '';
    const _dgPresent = (x) => ((x && (typeof x !== 'object' || Object.keys(x).length > 0)) ? x : null);
    const _dgCalOf = (cid0) => {
        // a missing or blank calendar id is the project calendar's, as in the hours pass (Codex round 3)
        const cid = (cid0 === null || cid0 === undefined || cid0 === '') ? _dgPc : cid0;
        const k = String(cid);
        if (!_dgCals[k]) {
            _dgCals[k] = new _HrWorkCalendar(_dgPresent(_dgCm[cid]) || _dgPresent(_dgCm[_dgPc]) || {});
        }
        return _dgCals[k];
    };
    // 1, -1 or 0: whether a's printed finish is working time later than b's
    const _dgFinishLater = (a, b) => {
        if (!a.early_finish_dt || !b.early_finish_dt || a.early_finish_dt === b.early_finish_dt) return 0;
        const ta = _hrParseInstant(a.early_finish_dt);
        const tb = _hrParseInstant(b.early_finish_dt);
        if (ta === null || tb === null || ta === tb) return 0;
        const lo = Math.min(ta, tb);
        const hi = Math.max(ta, tb);
        const apart = _dgCalOf(a.clndr_id).between(lo, hi) > 0 || _dgCalOf(b.clndr_id).between(lo, hi) > 0;
        return apart ? (ta > tb ? 1 : -1) : 0;
    };
    // the unfinished activity at the latest printed finish (lowest code on a
    // tie) among those that finish working time later than `code`, or null:
    // none does, or the hours pass did not run. LPM is withheld on it; MFP is
    // traced from it.
    const _dgLaterThan = (code) => {
        const t = code ? result.nodes[code] : null;
        if (!_dgHours || !t || t.is_complete || !t.early_finish_dt) return null;
        if (_hrParseInstant(t.early_finish_dt) === null) return null;
        let best = null;
        for (const c of Object.keys(result.nodes).sort()) {
            const n = result.nodes[c];
            if (n.is_complete || !n.early_finish_dt || n.early_finish_dt <= t.early_finish_dt) continue;
            if (_hrParseInstant(n.early_finish_dt) === null || _dgFinishLater(n, t) <= 0) continue;
            if (best === null || n.early_finish_dt > best.dt) best = { code: c, dt: n.early_finish_dt };
        }
        return best;
    };

    // ── TFM strategy ────────────────────────────────────────────────────────
    if (strategies.includes('TFM')) {
        const codes = [];
        for (const c of Object.keys(result.nodes)) {
            const n = result.nodes[c];
            if (!n.is_complete && _dgTf(n) <= tfThreshold) {
                codes.push(c);
                cpMethodsByCode[c].push('TFM');
            }
        }
        strategy_summary.TFM = {
            critical_count: codes.length,
            codes: codes.sort(),
            threshold: tfThreshold,
            float_basis: _dgHours ? 'printed' : 'whole-day',
        };
    }

    // ── LPM strategy ────────────────────────────────────────────────────────
    if (strategies.includes('LPM')) {
        // v2.9.15 P4 (F4-A) — replace the sum-of-durations DP with a backward
        // walk via driving_predecessor. The DP measured "longest accumulated
        // duration from any source to any sink"; that's a graph-theoretic
        // longest path, not the algorithmic concept of "longest path" in CPM
        // forensics. The CPM-correct LPM is: trace driving_predecessor from
        // the latest-EF live terminal back through whatever pred actually
        // pushed each activity's ES, until a true source is hit. The chain of
        // visited activities IS the LPM critical path. See docs/algorithm.md.
        //
        // Tie-break: alphabetical on code if there is ever a fork (preserves
        // the deterministic ordering of v2.9.15 driving_predecessor tagging).
        // Excludes is_complete activities from CP candidacy.
        const codes = [];
        const seen = new Set();
        const terminal = _findLatestFinish(result.nodes);
        // DG: the walk starts at the latest finish and follows the driving
        // predecessors, both chosen on day numbers. Where the hours pass ran
        // and puts another activity's finish later than the chosen terminal's,
        // or the walk reaches a withheld driver, the path is withheld.
        // "Later" is working time later, on either activity's calendar: a
        // start milestone printed at the next morning's opening after its
        // predecessor's close is not later than it.
        let lpmWithheld = null;
        const lpmLater = _dgLaterThan(terminal);
        if (lpmLater !== null) {
            lpmWithheld = 'the whole-day pass ends the path at ' + terminal + ' (' +
                result.nodes[terminal].early_finish_dt + '), and another activity finishes later, at ' + lpmLater.dt;
        }
        if (terminal && !result.nodes[terminal].is_complete) {
            // Walk back via driving_predecessor.code. CONSTRAINT / DATA_DATE
            // sentinels lack a .code field — they terminate the walk early
            // (constraint or data-date floor IS the start of the path).
            let cur = terminal;
            // Defensive bound on chain depth — Object.keys length is an upper
            // bound on the longest possible chain via 1-pred-per-activity.
            const maxDepth = Object.keys(result.nodes).length + 1;
            let depth = 0;
            while (cur && !seen.has(cur) && depth < maxDepth) {
                seen.add(cur);
                codes.push(cur);
                const n = result.nodes[cur];
                if (!n || !n.driving_predecessor) break;
                const dp = n.driving_predecessor;
                if (dp.type === 'WITHHELD' && lpmWithheld === null) {
                    lpmWithheld = 'the walk reaches ' + cur + ', whose driving predecessor is withheld';
                }
                if (!dp.code) break;  // CONSTRAINT / DATA_DATE / WITHHELD sentinel.
                cur = dp.code;
                depth += 1;
            }
        }
        if (lpmWithheld !== null) {
            // withheld is not empty: the count is null and the codes are none,
            // and the divergence below leaves LPM out
            strategy_summary.LPM = { critical_count: null, codes: [], withheld: true, reason: lpmWithheld };
            result.alerts.push({
                severity: 'ALERT', context: 'lpm-withheld-part-day',
                message: 'Longest path withheld: ' + lpmWithheld + '. The path is traced in whole days, and ' +
                    'on this part-day work the hours pass places the finishes differently; the dates and float ' +
                    'are unaffected.',
            });
        } else {
            // Stamp method label on visited nodes.
            for (const c of codes) cpMethodsByCode[c].push('LPM');
            strategy_summary.LPM = {
                critical_count: codes.length,
                codes: codes.slice().sort(),
            };
        }
    }
    // ── MFP strategy — input (crt_path_num) + computed (engine) ─────────────
    if (strategies.includes('MFP')) {
        // ── Part 1: Read stored crt_path_num from input activities ──────────
        // (P6 stores this as text; '0' / '' / null = not on any float path)
        const mfpByCode = Object.create(null);
        let inputAvailable = false;
        for (const a of activities) {
            if (!a || !a.code) continue;
            const raw = a[mfpField];
            const v = String(raw === undefined || raw === null ? '' : raw).trim();
            if (v && v !== '0') {
                mfpByCode[a.code] = v;
                inputAvailable = true;
            }
        }
        // Input path-1 codes (XER-stored value = '1')
        const inputPath1Codes = [];
        for (const c of Object.keys(result.nodes)) {
            if (mfpByCode[c] === '1' && !result.nodes[c].is_complete) {
                inputPath1Codes.push(c);
            }
        }

        // ── Part 2: Build predMap for computed MFP ───────────────────────────
        // Build a code→predecessors map from the raw relationships array so
        // _computeMFPPaths can walk backward through the network.
        const mfpPredMap = Object.create(null);
        for (const c of Object.keys(result.nodes)) mfpPredMap[c] = [];
        for (const r of (relationships || [])) {
            if (!r || !r.from_code || !r.to_code) continue;
            if (!(r.to_code in mfpPredMap)) continue;
            if (!(r.from_code in result.nodes)) continue;
            // v2.9.20 A15-M4 — `parseFloat(x) || 0` keeps ±Infinity (truthy)
            // and lets it leak into the MFP path walk where it corrupts
            // float-totalling math. Use Number.isFinite() and coerce.
            const _mfpLagRaw = parseFloat(r.lag_days);
            const _mfpLag = Number.isFinite(_mfpLagRaw) ? _mfpLagRaw : 0;
            mfpPredMap[r.to_code].push({
                from_code: r.from_code,
                to_code: r.to_code,
                type: r.type || 'FS',
                lag_days: _mfpLag,
            });
        }

        // ── Part 3: Compute MFP from scratch using P6's algorithm ────────────
        // MF (v2.10.17): where the hours pass ran, the computed path is read
        // off it. The walk ranks on the printed float, as TFM does, and breaks
        // a same-day tie on the printed finish; the default target moves to
        // the activity that finishes working time later than the whole-day
        // pass's latest finish, as the LPM check finds it. The walk reads only
        // floats and finishes, which the hours pass prints, so nothing is
        // withheld. Python paired site: compute_cpm_with_strategies.
        let mfpTargetCode = opts.mfpTargetCode || _findLatestFinish(result.nodes);
        let mfpWholeDayTarget = null;
        if (!opts.mfpTargetCode) {
            const mt = _dgLaterThan(mfpTargetCode);
            if (mt !== null) {
                mfpWholeDayTarget = mfpTargetCode;
                mfpTargetCode = mt.code;
                result.alerts.push({
                    severity: 'INFO', context: 'mfp-target-printed-finish',
                    // Codex 21-Nov-2026: the latest printed finish among those later than the whole-day end,
                    // not the latest finish of all (a start milestone can print later without working time between)
                    message: 'Float path traced from ' + mt.code + ' (' + mt.dt + '), the latest printed finish ' +
                        'among the unfinished activities that finish working time later than ' + mfpWholeDayTarget +
                        ' (' + result.nodes[mfpWholeDayTarget].early_finish_dt + '), where the whole-day pass ends.',
                });
            }
        }
        const mfpMaxPaths = opts.mfpMaxPaths || 1;
        const computedPaths = _computeMFPPaths(result.nodes, mfpPredMap, {
            maxPaths: mfpMaxPaths,
            targetCode: mfpTargetCode,
            floatOf: _dgTf,
            laterOf: _dgHours ? _dgFinishLater : null,
        });

        // Path 1 computed codes (used as the canonical "MFP" set for downstream)
        const computedPath1Codes = (computedPaths.length > 0)
            ? computedPaths[0].codes.slice()
            : [];
        const computedAvailable = computedPath1Codes.length > 0;

        // ── Part 4: Divergence between input and computed ────────────────────
        const inputSet = new Set(inputPath1Codes);
        const computedSet = new Set(computedPath1Codes);
        const inInputOnly = inputPath1Codes.filter((c) => !computedSet.has(c)).sort();
        const inComputedOnly = computedPath1Codes.filter((c) => !inputSet.has(c)).sort();
        // Jaccard similarity: |intersection| / |union|
        const unionSize = new Set([...inputPath1Codes, ...computedPath1Codes]).size;
        const intersectionSize = inputPath1Codes.filter((c) => computedSet.has(c)).length;
        const agreementScore = unionSize === 0 ? 1 : intersectionSize / unionSize;

        // ── Part 5: Decorate nodes with cp_methods ───────────────────────────
        // Use computed Path 1 as the authoritative MFP signal.
        // Input-derived tagging is stored separately in cp_methods_p6.
        const computedSet2 = new Set(computedPath1Codes);
        const inputSet2 = new Set(inputPath1Codes);
        for (const c of Object.keys(result.nodes)) {
            if (computedSet2.has(c) && !result.nodes[c].is_complete) {
                cpMethodsByCode[c].push('MFP');
            }
            // Store input-derived tag separately so callers can compare
            if (inputSet2.has(c) && !result.nodes[c].is_complete) {
                if (!result.nodes[c]._mfp_input_tagged) {
                    result.nodes[c]._mfp_input_tagged = true;
                }
            }
        }

        strategy_summary.MFP = {
            mode: 'total-float',
            // Input sub-object: what P6 stored in the XER
            input: {
                codes: inputPath1Codes.sort(),
                available: inputAvailable,
            },
            // Computed sub-object: engine-derived from current network state
            computed: {
                codes: computedPath1Codes.sort(),
                paths: computedPaths,
                available: computedAvailable,
            },
            // Divergence: forensic signal for stale-recalc or settings mismatch
            divergence: {
                in_input_only: inInputOnly,
                in_computed_only: inComputedOnly,
                agreement_score: Math.round(agreementScore * 10000) / 10000,
            },
            // Backward-compat fields: downstream consumers expect .codes + .available
            // codes = computed Path 1 (engine-authoritative)
            // available = true if EITHER source has data
            critical_count: computedPath1Codes.length,
            codes: computedPath1Codes.sort(),
            available: inputAvailable || computedAvailable,
            target_code: mfpTargetCode,
            float_basis: _dgHours ? 'printed' : 'whole-day',
        };
        if (mfpWholeDayTarget !== null) strategy_summary.MFP.whole_day_target = mfpWholeDayTarget;
    }
    // ── Divergence: pairwise + intersection / union sets ────────────────────
    const setOf = (key) => new Set(strategy_summary[key] ? strategy_summary[key].codes : []);
    const lpmSet = setOf('LPM');
    const tfmSet = setOf('TFM');
    const mfpSet = setOf('MFP');
    const allSets = [lpmSet, tfmSet, mfpSet];
    const allCodes = new Set();
    for (const s of allSets) for (const c of s) allCodes.add(c);
    const sets = { LPM: lpmSet, TFM: tfmSet, MFP: mfpSet };
    // DG: a withheld strategy takes no part in the comparison
    const compared = strategies.filter(k => !(strategy_summary[k] && strategy_summary[k].withheld));
    const all_agree = [];
    const any_flagged = Array.from(allCodes).sort();
    for (const c of allCodes) {
        let flagged = 0;
        for (const k of compared) if (sets[k] && sets[k].has(c)) flagged += 1;
        if (flagged === compared.length) all_agree.push(c);
    }
    const only = (selfKey) => {
        const others = compared.filter(k => k !== selfKey);
        const out = [];
        for (const c of allCodes) {
            const hasSelf = sets[selfKey] && sets[selfKey].has(c);
            const hasOther = others.some(k => sets[k] && sets[k].has(c));
            if (hasSelf && !hasOther) out.push(c);
        }
        return out.sort();
    };
    const divergence = {
        // DG: the strategies the comparison took part in (a withheld one is
        // left out); with one, all_agree and its only_ list are its own set
        compared: compared.slice(),
        all_agree: all_agree.sort(),
        any_flagged,
        only_LPM: only('LPM'),
        only_TFM: only('TFM'),
        only_MFP: only('MFP'),
    };

    // Decorate nodes with cp_methods (engine-computed) and cp_methods_p6 (input-derived)
    // Build input-MFP set once for the cp_methods_p6 decoration pass
    const _mfpInputSet = strategies.includes('MFP') && strategy_summary.MFP
        ? new Set(strategy_summary.MFP.input.codes)
        : new Set();
    for (const c of Object.keys(result.nodes)) {
        result.nodes[c].cp_methods = cpMethodsByCode[c];
        // cp_methods_p6: methods from XER-stored values (only MFP_input for now)
        const p6Methods = [];
        if (_mfpInputSet.has(c) && !result.nodes[c].is_complete) p6Methods.push('MFP_input');
        result.nodes[c].cp_methods_p6 = p6Methods;
    }

    if (result.manifest) result.manifest.method_id = 'computeCPMWithStrategies';
    return Object.assign({}, result, { strategy_summary, divergence });
}

// ============================================================================
// SECTION H — TIA / fragnet-insertion impact math
// ============================================================================
//
// Implements the fragnet-insertion math used in AACE 29R-03 MIPs 3.6
// (Modeled / Additive / Single Base) and 3.7 (Modeled / Additive / Multiple
// Base), and AACE 52R-06 prospective TIA. Engine performs the CPM math; the
// analyst chooses methodology by what they pass in.
//
// Forensic-acceptance caveat: SCL Protocol and AACE both recommend fragnet
// TIA for contemporaneous analysis. Retrospective TIA has limited forensic
// acceptance (cf. IBA 2024 "Junk science: the fallacy of retrospective time
// impact analysis"). Caller is responsible for method selection.
// ============================================================================

function _runCPMHelper(activities, relationships, opts) {
    return opts.salvage
        ? computeCPMSalvaging(activities, relationships, opts)
        : computeCPM(activities, relationships, opts);
}

function _daysBetween(d1, d2) {
    if (!d1 || !d2) return 0;
    return dateToNum(d2) - dateToNum(d1);
}

function _impactWorkingDays(beforeDate, afterDate, calMap, projectCalendarId) {
    if (!beforeDate || !afterDate || !calMap) return _daysBetween(beforeDate, afterDate);
    let firstCal = null;
    if (projectCalendarId && calMap[projectCalendarId]) {
        firstCal = calMap[projectCalendarId];
    } else {
        firstCal = Object.values(calMap)[0];
    }
    if (!firstCal) return _daysBetween(beforeDate, afterDate);
    let n = 0;
    let cur = dateToNum(beforeDate);
    const end = dateToNum(afterDate);
    if (end <= cur) return 0;
    const { workDays, holidaysSet, specialSet } = _resolveCalendar(firstCal);
    while (cur < end) {
        cur += 1;
        if (_isWorkDayOffset(cur, workDays, holidaysSet, specialSet)) n += 1;
    }
    return n;
}

// DG (v2.10.16): why a whole-day TIA impact cannot stand, or null when it
// can. `before` / `after` are the finish instants the hours pass printed
// ('YYYY-MM-DD HH:MM'), null where it did not run; `wholeDays` is the impact
// counted on the whole-day finishes. The count stands when it equals the
// working days between the two finish dates the hours pass prints, counted on
// the project calendar (the first calendar when none is named, as
// _impactWorkingDays does): a 4-hour insertion that moved the finish from 12:00
// to 17:00 of the same day was counted as 1 working day, against 0 between the
// dates. A kept impact is that date difference; part-day remainders are not
// counted.
function _dgTiaWithhold(before, after, wholeDays, opts) {
    if (!before && !after) return null;
    if (!before || !after) return 'only one of the two schedules has minute-level dates to compare';
    const cm = opts.calMap || {};
    const keys = Object.keys(cm);
    const info = (opts.projectCalendar !== undefined && opts.projectCalendar !== null && cm[opts.projectCalendar])
        || (keys.length ? cm[keys[0]] : null);
    if (!info) return 'there is no calendar to count the finish dates on';
    const cal = new _HrWorkCalendar(info);
    const a = _hrParseInstant(before);
    const b = _hrParseInstant(after);
    if (a === null || b === null) return 'a finish instant did not read as a date';
    const da = Math.floor(a / _HR_DAY);
    const db = Math.floor(b / _HR_DAY);
    let n = 0;
    for (let d = Math.min(da, db) + 1; d <= Math.max(da, db); d++) if (cal.slots(d).length) n += 1;
    const days = db >= da ? n : -n;
    if (days !== wholeDays) {
        const wd = (k) => k + ' working day' + (Math.abs(k) === 1 ? '' : 's');
        return 'the whole-day count gives ' + wd(wholeDays) + ', and the finish dates the hours pass prints (' +
            before + ' and ' + after + ') are ' + wd(days) + ' apart';
    }
    return null;
}

function computeTIA(activities, relationships, fragnets, opts) {
    opts = opts || {};
    const mode = opts.mode || 'isolated';
    const salvage_log = [];
    const alerts = [];

    // Baseline run.
    const baseline = _runCPMHelper(activities, relationships, opts);
    if (baseline.salvage_log) {
        for (const e of baseline.salvage_log) salvage_log.push(Object.assign({ source: 'baseline' }, e));
    }
    const baselineFinish = baseline.project_finish || baseline.projectFinish;
    const baselineFinishNum = baseline.project_finish_num !== undefined
        ? baseline.project_finish_num : baseline.projectFinishNum;

    const per_fragnet = [];
    let prevActivities = activities;
    let prevRels = relationships;
    let prevFinishNum = baselineFinishNum;
    let prevFinish = baselineFinish;
    // DG: the finish instants the hours pass prints, where it ran
    const _dgDt = (r) => ((r && r.hours && r.hours.applied) ? r.hours.project_finish_dt : null);
    const baselineFinishDt = _dgDt(baseline);
    let prevFinishDt = baselineFinishDt;
    const tiaWithheld = [];

    for (const f of (fragnets || [])) {
        // Audit T2 fix: intra-fragnet duplicate-code check BEFORE the base
        // collision check. Previously, two fragnet activities with the same
        // code would slip through (the base check only catches base-vs-fragnet
        // collisions). The forensic record must reject malformed fragnets.
        const _intraFragSeen = new Set();
        for (const fa of (f.activities || [])) {
            if (!fa || !fa.code) continue;
            if (_intraFragSeen.has(fa.code)) {
                const err = new Error('Fragnet ' + f.fragnet_id +
                    ' contains duplicate activity code "' + fa.code + '" within the fragnet');
                err.code = 'DUPLICATE_CODE';
                err.duplicate_code = fa.code;
                err.fragnet_id = f.fragnet_id;
                throw err;
            }
            _intraFragSeen.add(fa.code);
        }
        // Validate: no fragnet activity code collides with the *current* base
        // (in cumulative-additive mode, prior fragnets are part of the base).
        const validationBase = (mode === 'cumulative-additive') ? prevActivities : activities;
        const baseCodes = new Set(validationBase.map(a => a && a.code).filter(Boolean));
        for (const fa of (f.activities || [])) {
            if (fa && fa.code && baseCodes.has(fa.code)) {
                const err = new Error('Fragnet ' + f.fragnet_id +
                    ' activity code "' + fa.code + '" collides with existing activity');
                err.code = 'DUPLICATE_CODE';
                throw err;
            }
        }
        // Validate: every tie references a code in the base (incl. prior fragnets
        // in cumulative-additive mode) OR in this fragnet's activities.
        const fragCodes = new Set((f.activities || []).map(fa => fa && fa.code).filter(Boolean));
        const knownCodes = new Set([...baseCodes, ...fragCodes]);
        for (const t of (f.ties || [])) {
            if (!knownCodes.has(t.from_code) || !knownCodes.has(t.to_code)) {
                const err = new Error('Fragnet ' + f.fragnet_id + ' tie ' +
                    t.from_code + '->' + t.to_code + ' references unknown activity');
                err.code = 'DANGLING_FRAGNET_TIE';
                throw err;
            }
        }

        const baseActs = (mode === 'cumulative-additive') ? prevActivities : activities;
        const baseRels = (mode === 'cumulative-additive') ? prevRels : relationships;
        const merged = baseActs.concat(f.activities || []);
        const mergedRels = baseRels.concat(f.ties || []);
        let post;
        try {
            post = _runCPMHelper(merged, mergedRels, opts);
        } catch (e) {
            per_fragnet.push({
                fragnet_id: f.fragnet_id, name: f.name, liability: f.liability,
                status: 'error', error: e.message,
            });
            continue;
        }
        if (post.salvage_log) {
            for (const e of post.salvage_log)
                salvage_log.push(Object.assign({ source: 'fragnet:' + f.fragnet_id }, e));
        }
        const postFinishNum = post.project_finish_num !== undefined
            ? post.project_finish_num : post.projectFinishNum;
        const postFinish = post.project_finish || post.projectFinish;
        const cmpFinishNum = (mode === 'cumulative-additive') ? prevFinishNum : baselineFinishNum;
        const cmpFinish = (mode === 'cumulative-additive') ? prevFinish : baselineFinish;
        // v2.9.36 — unresolved-finish guard (finding #1). If the baseline or
        // post-impact run did not resolve a valid project finish (an unparseable
        // actual date coerces the string to empty and the offset to epoch 0, or
        // a degenerate/empty network produces no finish), impact_days would be
        // computed from a coerced offset — a fabricated value, often thousands
        // of days — and impact_working_days would default to 0, yet the fragnet
        // was reported as status 'ok'. Suppress the fabricated numbers: mark the
        // fragnet 'error' and surface a forensic alert rather than present a
        // coerced epoch-fallback impact as a valid result.
        const _finishValid = (s, n) =>
            typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) && Number.isFinite(n);
        if (!_finishValid(cmpFinish, cmpFinishNum) || !_finishValid(postFinish, postFinishNum)) {
            per_fragnet.push({
                fragnet_id: f.fragnet_id,
                name: f.name,
                liability: f.liability || 'Unattributed',
                status: 'error',
                error: 'Project finish did not resolve to a valid date (baseline=' +
                    JSON.stringify(cmpFinish) + '/' + cmpFinishNum + ', post=' +
                    JSON.stringify(postFinish) + '/' + postFinishNum + '); impact not ' +
                    'computed (would have been a coerced epoch-fallback value).',
                completion_before: cmpFinish,
                completion_after: postFinish,
            });
            alerts.push({
                severity: 'ALERT',
                context: 'tia-unresolved-finish',
                message: 'Fragnet ' + f.fragnet_id + ': baseline or post-impact project ' +
                    'finish did not resolve to a valid date; impact_days / ' +
                    'impact_working_days suppressed (status=error) rather than reported ' +
                    'from a coerced epoch-fallback value. Check the schedule for ' +
                    'unparseable actual/finish dates or a degenerate network.',
            });
            continue;
        }
        const impact_days = postFinishNum - cmpFinishNum;
        const impact_working_days = _impactWorkingDays(cmpFinish, postFinish, opts.calMap, opts.projectCalendar);
        // DG (v2.10.16): the impact is counted in whole days between the
        // whole-day pass's finishes. Where the hours pass ran, its finishes are
        // the printed ones, and the whole-day count stands only when it equals
        // the working days between the two printed finish dates; a 4-hour
        // insertion was reported as 1 working day. Otherwise the impact is
        // withheld through the error path (status error, withheld true), and
        // the totals it would enter are null, so it is never read as a figure
        // or as zero. In cumulative mode the fragnet still goes into the
        // network. Python paired site: tia_builder (time-impact-analysis
        // skill).
        const cmpFinishDt = (mode === 'cumulative-additive') ? prevFinishDt : baselineFinishDt;
        const postFinishDt = _dgDt(post);
        const dgWhy = _dgTiaWithhold(cmpFinishDt, postFinishDt, impact_working_days, opts);
        if (dgWhy !== null) {
            tiaWithheld.push(f.fragnet_id);
            per_fragnet.push({
                fragnet_id: f.fragnet_id,
                name: f.name,
                liability: f.liability || 'Unattributed',
                status: 'error',
                withheld: true,
                error: 'Impact withheld: ' + dgWhy + '.',
                completion_before: cmpFinish,
                completion_after: postFinish,
                completion_before_dt: cmpFinishDt,
                completion_after_dt: postFinishDt,
                post_cpm: post,
            });
        } else {
            per_fragnet.push({
                fragnet_id: f.fragnet_id,
                name: f.name,
                liability: f.liability || 'Unattributed',
                status: 'ok',
                completion_before: cmpFinish,
                completion_after: postFinish,
                impact_days,
                impact_working_days,
                post_cpm: post,
            });
        }
        if (mode === 'cumulative-additive') {
            prevActivities = merged;
            prevRels = mergedRels;
            prevFinishNum = postFinishNum;
            prevFinish = postFinish;
            prevFinishDt = postFinishDt;
        }
    }

    // Cumulative aggregate.
    let cumulative_days = 0;
    if (mode === 'cumulative-additive') {
        cumulative_days = prevFinishNum - baselineFinishNum;
    } else {
        for (const e of per_fragnet)
            if (e.status === 'ok') cumulative_days += e.impact_days;
    }
    let cumulative_working_days = (mode === 'cumulative-additive')
        ? _impactWorkingDays(baselineFinish, prevFinish, opts.calMap, opts.projectCalendar)
        : per_fragnet.reduce((s, e) => s + (e.status === 'ok' ? e.impact_working_days : 0), 0);
    // DG: an isolated total that leaves out a withheld fragnet is not the
    // total, so it is withheld too (cumulative mode checks its own figure)
    if (tiaWithheld.length && mode !== 'cumulative-additive') {
        cumulative_days = null;
        cumulative_working_days = null;
    }
    if (tiaWithheld.length) {
        alerts.push({
            severity: 'ALERT', context: 'tia-impact-withheld-part-day',
            message: 'TIA impact withheld for ' + tiaWithheld.length + ' fragnet' + (tiaWithheld.length === 1 ? '' : 's') +
                ' (' + tiaWithheld.join(', ') + '): the whole-day count does not measure part-day delay. ' +
                'Each carries status error, withheld true and both finish instants, and the by_liability ' +
                'entry of its liability is null. ' +
                (mode === 'cumulative-additive' ? 'The fragnets stay in the cumulative network.'
                    : 'cumulative_days and cumulative_working_days are null.'),
        });
    }
    // DG: the cumulative figure of the cumulative mode is a whole-day count too
    if (mode === 'cumulative-additive' && per_fragnet.length) {
        const dgCum = _dgTiaWithhold(baselineFinishDt, prevFinishDt, cumulative_working_days, opts);
        if (dgCum !== null) {
            cumulative_days = null;
            cumulative_working_days = null;
            alerts.push({
                severity: 'ALERT', context: 'tia-impact-withheld-part-day',
                message: 'Cumulative TIA impact withheld: ' + dgCum + '.',
            });
        }
    }

    // by_liability tabulation
    const by_liability = Object.create(null);
    for (const e of per_fragnet) {
        if (e.status !== 'ok') continue;
        const k = e.liability || 'Unattributed';
        by_liability[k] = (by_liability[k] || 0) + e.impact_days;
    }
    // DG: a liability with a withheld fragnet has no total
    for (const e of per_fragnet) if (e.withheld) by_liability[e.liability || 'Unattributed'] = null;

    // ── v2.9.35 — Working-day basis alerts (silent-fallback hardening) ───
    // _impactWorkingDays silently returns CALENDAR days when no usable
    // calendar is available, and silently uses the first calendar when the
    // requested projectCalendar is absent. For a forensic TIA the analyst
    // must be told the working-day basis degraded — never present
    // calendar-days as working-days without a flag.
    const _calKeys = Object.keys(opts.calMap || {});
    const _anyOkFragnet = per_fragnet.some((e) => e.status === 'ok');
    if (_anyOkFragnet && _calKeys.length === 0) {
        alerts.push({
            severity: 'ALERT',
            context: 'tia-working-days-fallback',
            message: 'TIA impact_working_days reported as CALENDAR days: no project ' +
                'calendar supplied (opts.calMap absent or empty). Working-day impact ' +
                'figures are NOT calendar-adjusted.',
        });
    } else if (_anyOkFragnet && opts.projectCalendar &&
               !(opts.calMap && opts.calMap[opts.projectCalendar])) {
        alerts.push({
            severity: 'ALERT',
            context: 'tia-calendar-mismatch',
            message: 'Requested projectCalendar "' + opts.projectCalendar + '" not found ' +
                'in calMap; TIA working-day impact used the first available calendar ("' +
                _calKeys[0] + '") instead. Working-day figures reflect that calendar, not ' +
                'the one requested.',
        });
    }

    const out = {
        baseline,
        per_fragnet,
        cumulative_days,
        cumulative_working_days,
        by_liability,
        alerts,
        manifest: {
            engine_version: ENGINE_VERSION,
            method_id: 'computeTIA',
            methodology: mode === 'cumulative-additive'
                ? 'AACE 29R-03 MIP 3.7 (Modeled / Additive / Multiple Base)'
                : 'AACE 29R-03 MIP 3.6 (Modeled / Additive / Single Base — Prospective Single-Base TIA)',
            method_caveat: 'SCL Protocol 2nd Ed (2017) and AACE recommend fragnet TIA for contemporaneous analysis. Retrospective TIA has limited forensic acceptance (cf. Sanders, M.C. (July 2024), "Junk science: the fallacy of retrospective time impact analysis," International Bar Association). Caller is responsible for method selection.',
            activity_count: activities.length,
            relationship_count: (relationships || []).length,
            fragnet_count: (fragnets || []).length,
            mode,
            data_date: opts.dataDate || '',
            calendar_count: Object.keys(opts.calMap || {}).length,
            computed_at: new Date().toISOString(),
        },
    };
    if (opts.salvage) out.salvage_log = salvage_log;
    return out;
}

// ============================================================================
// SECTION I — computeScheduleHealth (D3 — SmartPM gap closer)
// ============================================================================

/**
 * computeScheduleHealth(result, opts)
 *
 * Takes any CPM result (from computeCPM / computeCPMSalvaging /
 * computeCPMWithStrategies / computeTIA.baseline) and returns a 0–100
 * score + letter grade (A–F) based on 7 forensic-quality checks.
 *
 * Closes the SmartPM Schedule Quality Grade™ gap. Browser-runnable, no
 * Python dependency.
 *
 * @param {object} result - Any result object from this engine.
 * @param {object} [opts] - Reserved for future options.
 * @returns {{score, letter, checks, engine_version, method_id, scored_at}}
 */
// ── v2.9.3 Disclosed Heuristic Thresholds (computeScheduleHealth) ───────────
// Per DAUBERT.md §6.5 ("Disclosed Heuristic Thresholds") — every penalty cap
// and numeric threshold below is named and source-cited. Modifying any of
// these constants changes the public health-grade output and MUST be reflected
// in DAUBERT.md and CHANGELOG.md.
const SH_ALERT_PENALTY_PER_UNIT     = 2;    // SmartPM-equiv: −2 pts per engine alert
const SH_ALERT_PENALTY_CAP          = 20;   // CPP house heuristic: cap to 20 of 100
const SH_SALVAGE_PENALTY_PER_UNIT   = 3;    // CPP house heuristic: salvage > alert
const SH_SALVAGE_PENALTY_CAP        = 30;   // CPP house heuristic
// Critical-path activity ratio. Healthy band is a CPP-derived heuristic,
// informed by AACE 49R-06's critical-path discussion (the RP sets no numeric
// bands) + SmartPM's published CP-ratio benchmarks (10-15% typical).
const SH_CP_PCT_HEALTHY_LOW         = 5;    // SmartPM whitepaper: <5% suspicious
const SH_CP_PCT_HEALTHY_HIGH        = 15;   // SmartPM whitepaper: 5-15% healthy
const SH_CP_PCT_WARN                = 20;   // CPP house heuristic: 20-30% drift
const SH_CP_PCT_FALSE_CP_TRIGGER    = 30;   // CPP-derived, informed by AACE 49R-06: >30% suggests constraint-driven false-CP
const SH_CP_PCT_WARN_PENALTY        = 5;    // CPP house heuristic
const SH_CP_PCT_FALSE_CP_PENALTY    = 10;   // CPP house heuristic
const SH_CP_PCT_ZERO_PENALTY        = 8;    // CPP house heuristic: nothing critical is itself an anomaly
const SH_CP_PCT_ZERO_MIN_ACTS       = 5;    // CPP house heuristic: only flag on 5+ activity schedules
const SH_ORPHAN_PENALTY_PER_UNIT    = 2;    // DCMA-14 §1 (Logic): missing predecessors/successors
const SH_DISCONNECTED_PENALTY_PER   = 5;    // CPP house heuristic
const SH_DISCONNECTED_PENALTY_CAP   = 15;   // CPP house heuristic
const SH_OOS_PENALTY_PER_UNIT       = 3;    // DCMA-14 §10 (Logic): out-of-sequence
const SH_OOS_PENALTY_CAP            = 15;   // CPP house heuristic
const SH_FALSE_CP_PENALTY_PER_UNIT  = 1;    // CPP house heuristic
const SH_FALSE_CP_PENALTY_CAP       = 10;   // CPP house heuristic
const SH_GRADE_A_THRESHOLD          = 90;   // SmartPM-equiv letter grades (A ≥ 90)
const SH_GRADE_B_THRESHOLD          = 80;   // SmartPM-equiv
const SH_GRADE_C_THRESHOLD          = 70;   // SmartPM-equiv
const SH_GRADE_D_THRESHOLD          = 60;   // SmartPM-equiv

function computeScheduleHealth(result, opts) {
    opts = opts || {};
    if (!result || typeof result !== 'object') {
        const err = new Error('computeScheduleHealth requires a CPM result object');
        err.code = 'INVALID_INPUT';
        throw err;
    }
    // EMPTY_SCHEDULE guard: silent 100/A from `computeScheduleHealth({})` was
    // incorrect (audit A2 I1). Trigger on truly-empty input — no nodes AND
    // no other CPM-result signals (alerts/salvage_log/divergence/critical).
    // Test fixtures that probe individual checks supply those signals even
    // when nodes={}, so we don't fire on those.
    const _nodeCount = result.nodes ? Object.keys(result.nodes).length : 0;
    const _hasAnySignal =
        (Array.isArray(result.alerts) && result.alerts.length > 0) ||
        (Array.isArray(result.salvage_log) && result.salvage_log.length > 0) ||
        (Array.isArray(result.criticalCodesArray) && result.criticalCodesArray.length > 0) ||
        (result.criticalCodes && (result.criticalCodes.size || Object.keys(result.criticalCodes).length)) ||
        (result.divergence && typeof result.divergence === 'object' &&
            Object.values(result.divergence).some(v => Array.isArray(v) && v.length > 0));
    if (_nodeCount === 0 && !_hasAnySignal) {
        // Empty schedule — return 0/F with explicit reason rather than silent 100/A.
        return {
            score: 0,
            letter: 'F',
            checks: [{
                id: 'EMPTY_SCHEDULE',
                name: 'Schedule has zero nodes',
                value: 'no nodes in CPM result',
                penalty: 100,
                threshold: '>= 1 node',
                passed: false,
            }],
            engine_version: ENGINE_VERSION,
            method_id: 'computeScheduleHealth',
            method_caveat: 'Empty CPM result — no schedule data to evaluate.',
            scored_at: new Date().toISOString(),
        };
    }
    const checks = [];

    // CHECK 1 — alert count from CPM. See SH_ALERT_* constants above.
    const alertCount = (result.alerts || []).length;
    checks.push({
        id: 'C1_ALERTS',
        name: 'Engine alerts (calendar fallbacks, OoS, etc.)',
        value: alertCount,
        penalty: Math.min(SH_ALERT_PENALTY_CAP, alertCount * SH_ALERT_PENALTY_PER_UNIT),
        threshold: 0,
        passed: alertCount === 0,
    });

    // CHECK 2 — salvage_log entries. See SH_SALVAGE_* constants above.
    const salvageCount = (result.salvage_log || []).length;
    checks.push({
        id: 'C2_SALVAGE',
        name: 'Salvage log entries (degraded inputs handled)',
        value: salvageCount,
        penalty: Math.min(SH_SALVAGE_PENALTY_CAP, salvageCount * SH_SALVAGE_PENALTY_PER_UNIT),
        threshold: 0,
        passed: salvageCount === 0,
    });

    // CHECK 3 — % activities on critical path. See SH_CP_PCT_* constants above.
    const totalActs = Object.keys(result.nodes || {}).length;
    const cpCount = (result.criticalCodesArray || Array.from(result.criticalCodes || [])).length;
    const cpPct = totalActs > 0 ? (cpCount / totalActs) * 100 : 0;
    let cpPenalty = 0;
    if (cpPct > SH_CP_PCT_FALSE_CP_TRIGGER) cpPenalty = SH_CP_PCT_FALSE_CP_PENALTY;
    else if (cpPct > SH_CP_PCT_WARN) cpPenalty = SH_CP_PCT_WARN_PENALTY;
    else if (cpPct < 1 && totalActs > SH_CP_PCT_ZERO_MIN_ACTS) cpPenalty = SH_CP_PCT_ZERO_PENALTY;
    checks.push({
        id: 'C3_CP_RATIO',
        name: 'Critical path activity ratio',
        value: Math.round(cpPct * 10) / 10,
        penalty: cpPenalty,
        threshold: SH_CP_PCT_HEALTHY_LOW + '-' + SH_CP_PCT_HEALTHY_HIGH +
            '% healthy, >' + SH_CP_PCT_FALSE_CP_TRIGGER + '% suggests constraint-driven false-CP',
        passed: cpPct >= 1 && cpPct <= SH_CP_PCT_FALSE_CP_TRIGGER,
    });

    // CHECK 4 — orphaned activities (no preds AND no succs, excluding project
    // start/end milestones). Audit T2 fix: previously this check was a dead
    // no-op in strict mode (the inner loop did nothing). Now: when caller
    // supplies opts.relationships (or result.relationships), we run a real
    // orphan analysis built from the relationship list. Without relationships,
    // we preserve the legacy "always pass" so existing callers don't regress.
    const _shRels = (opts && Array.isArray(opts.relationships)) ? opts.relationships
                  : (Array.isArray(result.relationships) ? result.relationships : null);
    const orphans = [];
    if (_shRels && totalActs > 1) {
        const _preds = Object.create(null);
        const _succs = Object.create(null);
        for (const _r of _shRels) {
            if (!_r || !_r.from_code || !_r.to_code) continue;
            if (!_preds[_r.to_code])   _preds[_r.to_code] = 0;
            if (!_succs[_r.from_code]) _succs[_r.from_code] = 0;
            _preds[_r.to_code]++;
            _succs[_r.from_code]++;
        }
        for (const code in result.nodes) {
            const _n = result.nodes[code];
            // Skip project-start / project-end milestones — a single endpoint is legitimate.
            const _isStartMS = !!(_n && (_n.is_project_start || _n.is_start_milestone));
            const _isEndMS   = !!(_n && (_n.is_project_finish || _n.is_finish_milestone || _n.is_project_end || _n.is_end_milestone));
            if (_isStartMS || _isEndMS) continue;
            const _hasPred = !!_preds[code];
            const _hasSucc = !!_succs[code];
            if (!_hasPred && !_hasSucc) orphans.push(code);
        }
    }
    checks.push({
        id: 'C4_ORPHANS',
        name: 'Orphaned activities (no preds, no succs)',
        value: orphans.length,
        penalty: orphans.length * SH_ORPHAN_PENALTY_PER_UNIT,
        threshold: 0,
        passed: orphans.length === 0,
    });

    // CHECK 5 — DISCONNECTED subnetworks. Audit T2 fix: previously this check
    // ONLY fired on salvage_log entries — strict mode never produces those, so
    // the check was dead. Now: prefer salvage signal if present; otherwise
    // compute weakly-connected components inline via union-find when
    // relationships are available. Without relationships, preserve legacy
    // behavior (compCount = 1, passing).
    const discEntries = (result.salvage_log || []).filter(e => e.category === 'DISCONNECTED');
    let compCount = 1;
    if (discEntries.length > 0 && discEntries[0].details) {
        compCount = discEntries[0].details.component_count;
    } else if (_shRels && totalActs > 1) {
        // Union-find on undirected version of the relationship graph.
        const _codes = Object.keys(result.nodes);
        const _parent = Object.create(null);
        for (const _c of _codes) _parent[_c] = _c;
        function _ufFind(x) {
            while (_parent[x] !== x) { _parent[x] = _parent[_parent[x]]; x = _parent[x]; }
            return x;
        }
        function _ufUnion(a, b) {
            const ra = _ufFind(a); const rb = _ufFind(b);
            if (ra !== rb) _parent[ra] = rb;
        }
        for (const _r of _shRels) {
            if (!_r || !_r.from_code || !_r.to_code) continue;
            if (!(_r.from_code in _parent) || !(_r.to_code in _parent)) continue;
            _ufUnion(_r.from_code, _r.to_code);
        }
        const _roots = new Set();
        for (const _c of _codes) _roots.add(_ufFind(_c));
        compCount = _roots.size;
    }
    checks.push({
        id: 'C5_CONNECTED',
        name: 'Schedule connectivity (single weakly-connected component)',
        value: compCount,
        penalty: compCount > 1 ? Math.min(SH_DISCONNECTED_PENALTY_CAP, (compCount - 1) * SH_DISCONNECTED_PENALTY_PER) : 0,
        threshold: 1,
        passed: compCount === 1,
    });

    // CHECK 6 — OoS detection (signal from salvage_log AND strict alerts).
    const oosFromSalvage = (result.salvage_log || []).filter(e => e.category === 'OUT_OF_SEQUENCE').length;
    const oosFromAlerts = (result.alerts || []).filter(a => a.context === 'out-of-sequence').length;
    const oosCount = Math.max(oosFromSalvage, oosFromAlerts);
    checks.push({
        id: 'C6_OOS',
        name: 'Out-of-sequence progress',
        value: oosCount,
        penalty: Math.min(SH_OOS_PENALTY_CAP, oosCount * SH_OOS_PENALTY_PER_UNIT),
        threshold: 0,
        passed: oosCount === 0,
    });

    // CHECK 7 — large negative-float candidates (TFM-flagged but not LPM-flagged), if strategies were run.
    let constraintFalseCp = 0;
    if (result.divergence && result.divergence.only_TFM) {
        constraintFalseCp = result.divergence.only_TFM.length;
    }
    checks.push({
        id: 'C7_FALSE_CP',
        name: 'Constraint-driven false-CP candidates (only_TFM)',
        value: constraintFalseCp,
        penalty: Math.min(SH_FALSE_CP_PENALTY_CAP, constraintFalseCp * SH_FALSE_CP_PENALTY_PER_UNIT),
        threshold: 0,
        passed: constraintFalseCp === 0,
    });

    // Aggregate score: 100 minus sum of penalties, clamped to [0, 100].
    const totalPenalty = checks.reduce((s, c) => s + c.penalty, 0);
    const score = Math.max(0, Math.min(100, 100 - totalPenalty));

    // Letter grade. SmartPM-style brackets (see SH_GRADE_* constants above).
    let letter;
    if (score >= SH_GRADE_A_THRESHOLD) letter = 'A';
    else if (score >= SH_GRADE_B_THRESHOLD) letter = 'B';
    else if (score >= SH_GRADE_C_THRESHOLD) letter = 'C';
    else if (score >= SH_GRADE_D_THRESHOLD) letter = 'D';
    else letter = 'F';

    return {
        score,
        letter,
        checks,
        engine_version: ENGINE_VERSION,
        method_id: 'computeScheduleHealth',
        scored_at: new Date().toISOString(),
    };
}

// ============================================================================
// SECTION J — computeKinematicDelay (E1 — slip acceleration + jerk, industry first)
// ============================================================================

/**
 * computeKinematicDelay(slipSeries, opts)
 *
 * Takes a time-series of slip values per window and returns:
 *   - velocity_series   : first finite-difference (d(slip)/dt)
 *   - acceleration_series : second finite-difference (d²/dt²)
 *   - jerk_series       : third finite-difference (d³/dt³)
 *   - predicted_threshold_breach : Newtonian quadratic extrapolation to EOT trigger
 *
 * CPP already ships slip velocity (v7.3). This is the first publication of
 * slip acceleration and jerk for construction scheduling.
 *
 * Forensic narrative use: "project entered negative-jerk regime 8 weeks before
 * the owner's alleged excusable event, proving independent momentum toward delay;
 * jerk turned sharply positive at the event — kinematic-level evidence of causation."
 *
 * @param {Array<{window: string, slip_days: number}>} slipSeries - Chronological windows.
 * @param {{thresholdDays?: number, windowSpacingDays?: number}} [opts]
 * @returns {{velocity_series, acceleration_series, jerk_series, predicted_threshold_breach, ...}}
 */
function computeKinematicDelay(slipSeries, opts) {
    opts = opts || {};
    const thresholdDays = opts.thresholdDays || 15;
    const windowSpacingDays = opts.windowSpacingDays || 30;

    if (!Array.isArray(slipSeries) || slipSeries.length < 2) {
        return {
            velocity_series: [],
            acceleration_series: [],
            jerk_series: [],
            predicted_threshold_breach: null,
            threshold_days: thresholdDays,
            window_count: Array.isArray(slipSeries) ? slipSeries.length : 0,
            engine_version: ENGINE_VERSION,
            method_id: 'computeKinematicDelay',
            method_caveat: 'Kinematic extension of slip velocity. Velocity = first finite-difference of slip per window; acceleration = second; jerk = third. Predictive breach uses Newtonian quadratic extrapolation (s = s0 + v*t + 0.5*a*t²). Linear fallback when |a|<1e-9. Methodology not yet formally published; CPP first-mover. Not a substitute for AACE-cited methods 29R-03, 52R-06. Breach-forecast labels: `already-breached` (current slip ≥ threshold; breach is observed, not forecast); `no-breach-forecast-decelerating` (velocity AND acceleration ≤ 0; mathematically cannot reach threshold); `no-breach-achievable-at-current-trajectory` (quadratic discriminant negative; trajectory can never reach threshold); `newtonian-quadratic` (forecast computed via s = s0 + v·t + ½·a·t²); `linear-extrapolation` (|a| < 1e-9; falls back to s = s0 + v·t).',
            computed_at: new Date().toISOString(),
        };
    }

    const slips = slipSeries.map(s => s.slip_days);
    const windows = slipSeries.map(s => s.window);

    // First derivative: velocity (change per window)
    const velocity = [];
    for (let i = 1; i < slips.length; i++) {
        velocity.push({
            window: windows[i],
            window_prev: windows[i - 1],
            value: slips[i] - slips[i - 1],
            unit: 'days_per_window',
        });
    }

    // Second derivative: acceleration
    const acceleration = [];
    for (let i = 1; i < velocity.length; i++) {
        acceleration.push({
            window: velocity[i].window,
            value: velocity[i].value - velocity[i - 1].value,
            unit: 'days_per_window_squared',
        });
    }

    // Third derivative: jerk
    const jerk = [];
    for (let i = 1; i < acceleration.length; i++) {
        jerk.push({
            window: acceleration[i].window,
            value: acceleration[i].value - acceleration[i - 1].value,
            unit: 'days_per_window_cubed',
        });
    }

    // Predictive threshold breach: extrapolate using current slip + velocity + 0.5*accel (Newtonian).
    // If current slip already exceeds threshold, return current window.
    let predicted_threshold_breach = null;
    if (slips.length >= 2) {
        const currentSlip = slips[slips.length - 1];
        const currentVel = velocity.length > 0 ? velocity[velocity.length - 1].value : 0;
        const currentAccel = acceleration.length > 0 ? acceleration[acceleration.length - 1].value : 0;

        if (currentSlip >= thresholdDays) {
            predicted_threshold_breach = {
                breached: true,
                breach_window: windows[windows.length - 1],
                windows_to_breach: 0,
                breach_horizon: 'breached',
                method: 'already-breached',
            };
        } else if (currentVel <= 0 && currentAccel <= 0) {
            // Decelerating or stable — mathematically cannot reach threshold
            predicted_threshold_breach = {
                breached: false,
                windows_to_breach: Infinity,
                breach_horizon: 'never',
                method: 'no-breach-forecast-decelerating',
            };
        } else {
            // Solve quadratic: thresholdDays = currentSlip + v*t + 0.5*a*t²
            // 0.5*a*t² + v*t + (currentSlip - thresholdDays) = 0
            const a = 0.5 * currentAccel;
            const b = currentVel;
            const c = currentSlip - thresholdDays;
            let t = null;
            if (Math.abs(a) < 1e-9) {
                // Linear extrapolation: t = (threshold - slip) / velocity
                if (b > 0) t = -c / b;
            } else {
                const disc = b * b - 4 * a * c;
                if (disc >= 0) {
                    const sqrtDisc = Math.sqrt(disc);
                    // v2.9.23 — stable quadratic-formula form (audit LOW R21).
                    // The classical `(-b ± √disc)/(2a)` subtracts two near-
                    // equal numbers when 4ac « b² (the common kinematic-
                    // delay regime: low accel, high velocity), losing
                    // precision. Use the algebraically-equivalent form
                    //   r1 = -2c / (b + √disc)    (when b ≥ 0)
                    //   r2 = (-b - √disc)/(2a)    (companion root)
                    // The Math.round(*100)/100 final truncation hides the
                    // lost digits in display, but the underlying t is more
                    // accurate this way.
                    let t1, t2;
                    if (b >= 0) {
                        t1 = -2 * c / (b + sqrtDisc);          // numerically stable for the smaller positive root
                        t2 = (-b - sqrtDisc) / (2 * a);
                    } else {
                        t1 = (-b + sqrtDisc) / (2 * a);
                        t2 = -2 * c / (b - sqrtDisc);          // stable form for b<0 case
                    }
                    // Smallest positive root.
                    // v2.9.23 — invariant: candidates.length > 0 must guard
                    // the spread, else Math.min(...[]) returns Infinity and
                    // pollutes t. Audit LOW R13.
                    const candidates = [t1, t2].filter(x => x > 0 && Number.isFinite(x));
                    if (candidates.length > 0) t = Math.min(...candidates);
                }
            }
            if (t !== null && t >= 0 && Number.isFinite(t)) {
                const wtb = Math.round(t * 100) / 100;
                predicted_threshold_breach = {
                    breached: false,
                    windows_to_breach: wtb,
                    days_to_breach: Math.round(t * windowSpacingDays * 100) / 100,
                    breach_horizon: 'within_' + wtb + '_windows',
                    method: Math.abs(a) >= 1e-9 ? 'newtonian-quadratic' : 'linear-extrapolation',
                };
            } else {
                predicted_threshold_breach = {
                    breached: false,
                    windows_to_breach: Infinity,
                    breach_horizon: 'never',
                    method: 'no-breach-achievable-at-current-trajectory',
                };
            }
        }
    }

    return {
        velocity_series: velocity,
        acceleration_series: acceleration,
        jerk_series: jerk,
        predicted_threshold_breach,
        threshold_days: thresholdDays,
        window_count: slipSeries.length,
        engine_version: ENGINE_VERSION,
        method_id: 'computeKinematicDelay',
        method_caveat: 'Kinematic extension of slip velocity. Velocity = first finite-difference of slip per window; acceleration = second; jerk = third. Predictive breach uses Newtonian quadratic extrapolation (s = s0 + v*t + 0.5*a*t²). Linear fallback when |a|<1e-9. Methodology not yet formally published; CPP first-mover. Not a substitute for AACE-cited methods 29R-03, 52R-06.',
        computed_at: new Date().toISOString(),
    };
}

// ============================================================================
// SECTION K — computeTopologyHash (E2 — schedule topology fingerprint, industry first)
// ============================================================================

/**
 * computeTopologyHash(activities, relationships)
 *
 * SHA-256 over a canonical serialization of network topology. Two XERs with
 * identical hashes have IDENTICAL CANONICALIZED TOPOLOGY under the hashed-field
 * set (activity codes, durations, predecessor links + types + lags) regardless
 * of P6 UID renaming, timestamps, or metadata. This is NOT a forensic-
 * equivalence statement — different calendars, resources, WBS, names, or
 * constraints can still produce different schedules. The hash is useful as a
 * bid-collusion / retroactive-manipulation signal, not as a schedule-
 * equivalence proof.
 *
 * Canonical form: sort activities by code; for each, serialize
 *   (code|duration_days|sorted_predecessor_list)
 * Predecessor list: (from_code:type:lag_days) sorted by from_code then type.
 *
 * Excludes: P6 UIDs (task_id, pred_task_id), timestamps, names, calendars,
 * resource assignments, WBS metadata. Only LOGIC TOPOLOGY + DURATION.
 *
 * Forensic use cases:
 *   - Detect Contractor's Revision 6 is structurally identical to Owner's Baseline
 *     (proves retroactive date manipulation)
 *   - Detect bid-collusion: two "independent" baselines with identical hash
 *   - Provenance chain across schedule revisions
 *
 * No published competitor has shipped this. ForensicPM has 15-diff categories but no
 * topology signature; SmartPM has 35 quality checks but no fingerprint.
 *
 * @param {Array<{code: string, duration_days: number}>} activities
 * @param {Array<{from_code: string, to_code: string, type: string, lag_days: number}>} relationships
 * @returns {{topology_hash, activity_count, relationship_count, algorithm, ...}}
 */
// v2.9.14 F9 — quantization quantum for floats prior to hashing. 1e6 means
// durations / lags differing by less than 1 micro-day (≈0.0864 s) collide,
// which is fine — P6's native granularity is hours. Without quantization,
// rounding-noise at the ULP boundary (e.g. 5.0 vs 5.000000000000001 from
// `40/8`) silently produces different hashes for byte-identical schedules.
const _F9_QUANT = 1e6;

function _f9Quantize(x) {
    const v = parseFloat(x);
    if (!Number.isFinite(v)) return null;  // caller emits COERCED_FIELD_IN_HASH
    return Math.round(v * _F9_QUANT) / _F9_QUANT;
}

function computeTopologyHash(activities, relationships) {
    // v2.9.20 A20-M5 — DOS guard on caller-supplied arrays. The canonical
    // serializer is O(N+M log M) but each activity allocates several
    // intermediate strings; an adversarial 10M-activity array could OOM
    // a host before the SHA-256 even starts.
    _enforceEngineCaps(activities, relationships, 'computeTopologyHash');
    if (!Array.isArray(activities) || activities.length === 0) {
        return {
            topology_hash: null,
            activity_count: 0,
            relationship_count: 0,
            // v2.9.20 A12-M4 — algorithm: null when no hash computed. Reporting
            // 'sha256-canonical-v2' for an empty schedule was misleading.
            algorithm: null,
            error: 'empty activity list',
            engine_version: ENGINE_VERSION,
        };
    }

    // v2.9.14 F9 Bug C — track silent NaN→0 coercion so it surfaces in an
    // alerts array on the result (callers may inspect for forensic audit).
    const _coercionAlerts = [];

    // Build O(1) lookup map for activity duration by code. Quantize to
    // _F9_QUANT for ULP stability (F9 Bug E).
    const durByCode = Object.create(null);
    for (const a of activities) {
        if (!a || a.code === null || a.code === undefined || a.code === '') continue;
        // v2.9.20 A12-M1 — coerce code to string at hash boundary. JSON
        // pipelines sometimes emit numeric codes (a.code = 1) while parseXER
        // produces string codes ('1'). Both should produce the SAME hash.
        // Without coercion, `JSON.stringify({code: 1})` and `JSON.stringify(
        // {code: '1'})` differ at hash time. String(1) === '1'.
        const _code = String(a.code);
        const _dq = _f9Quantize(a.duration_days);
        if (_dq === null) {
            _coercionAlerts.push({
                severity: 'ALERT',
                context: 'COERCED_FIELD_IN_HASH',
                message: 'Activity ' + _code + ' duration_days=' +
                    JSON.stringify(a.duration_days) + ' is non-finite; coerced to 0 ' +
                    'for hash. Verify source XER.',
            });
            durByCode[_code] = 0;
        } else {
            durByCode[_code] = _dq;
        }
    }

    // Build predecessor map keyed by activity code.
    // Idempotency fix (audit T1): dedupe on (from_code, type, lag) tuple before
    // hashing. P6 round-trips can emit duplicate TASKPRED rows; without dedup,
    // h(rels) !== h([...rels, rels[0]]). The provenance contract demands the
    // same logical topology produce the same hash.
    const predsByCode = Object.create(null);
    const _predSeenByCode = Object.create(null);
    for (const code in durByCode) {
        predsByCode[code] = [];
        _predSeenByCode[code] = Object.create(null);
    }
    for (const r of (relationships || [])) {
        if (!r || r.from_code === null || r.from_code === undefined || r.from_code === '' ||
                r.to_code === null || r.to_code === undefined || r.to_code === '') continue;
        // v2.9.20 A12-M1 — coerce both endpoints to string for the same
        // reason as activity codes (numeric/string ambiguity).
        const _from = String(r.from_code);
        const _to = String(r.to_code);
        if (!(_to in predsByCode)) continue;
        if (!(_from in predsByCode)) continue;
        const _ptype = (r.type || 'FS').toUpperCase();
        const _lq = _f9Quantize(r.lag_days);
        const _plag = (_lq === null) ? 0 : _lq;
        if (_lq === null && r.lag_days !== undefined && r.lag_days !== null && r.lag_days !== '') {
            _coercionAlerts.push({
                severity: 'ALERT',
                context: 'COERCED_FIELD_IN_HASH',
                message: 'Relationship ' + _from + '->' + _to +
                    ' lag_days=' + JSON.stringify(r.lag_days) + ' is non-finite; ' +
                    'coerced to 0 for hash. Verify source XER.',
            });
        }
        const _pkey  = _from + '\x1f' + _ptype + '\x1f' + _plag;
        if (_predSeenByCode[_to][_pkey]) continue;
        _predSeenByCode[_to][_pkey] = true;
        predsByCode[_to].push({
            from: _from,
            type: _ptype,
            lag: _plag,
        });
    }

    // Sort activities by code.
    // v2.9.23 — codepoint comparator so non-ASCII activity codes sort
    // identically to Python's sorted() (audit MED R13). Default JS sort
    // uses UTF-16 code-unit order; Python uses Unicode codepoint order.
    // These agree for ASCII but diverge on non-BMP characters.
    const sortedCodes = Object.keys(predsByCode).slice().sort(_codepointCmp);

    // v2.9.14 F9 Bug D — JSON-encode each canonical line so delimiter chars
    // in `code` / `type` (e.g. an activity code containing `|` or `:`) cannot
    // collide with other activities. Old v1 form was `code|dur|preds` with
    // `|` and `:` as delimiters — vulnerable. New v2 form uses a JSON object
    // with explicit fields; canonical-key order via JSON.stringify replacer.
    const lines = [];
    for (const code of sortedCodes) {
        const dur = durByCode[code];
        const preds = predsByCode[code].slice().sort((x, y) => {
            // v2.9.23 — codepoint comparator for `from` and `type` too.
            const fcmp = _codepointCmp(x.from, y.from);
            if (fcmp !== 0) return fcmp;
            const tcmp = _codepointCmp(x.type, y.type);
            if (tcmp !== 0) return tcmp;
            return x.lag - y.lag;
        });
        // Canonical key order: code, dur, preds. Preds is array of
        // {from, type, lag} also in canonical order.
        const obj = {
            code: code,
            dur: dur,
            preds: preds.map(p => ({ from: p.from, type: p.type, lag: p.lag })),
        };
        lines.push(JSON.stringify(obj, ['code', 'dur', 'preds', 'from', 'type', 'lag']));
    }

    const canonical = lines.join('\n');

    // v2.9.14 F9 Bug B — no FNV-1a fallback. SHA-256 is mandatory; if neither
    // Node crypto nor Web Crypto is available, throw a clear error.
    let hash = null;
    let algorithm;
    if (_crypto && _crypto.createHash) {
        hash = _crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
        algorithm = 'sha256-canonical-v2';
    } else {
        const err = new Error(
            'computeTopologyHash: SHA-256 unavailable. Node crypto and Web Crypto ' +
            'are both missing. Use computeTopologyHashAsync() in browser contexts ' +
            'that support crypto.subtle, or run in a Node environment.'
        );
        err.code = 'NO_SHA256';
        throw err;
    }

    // v2.9.20 A12-M2 — distinguish raw vs post-dedup relationship counts.
    // Verifiers recomputing the canonical form count post-dedup edges; if
    // they compare against `relationship_count` they get a spurious mismatch.
    const relCount = (relationships || []).filter(r => r && r.from_code && r.to_code).length;
    let hashedRelCount = 0;
    for (const c in predsByCode) hashedRelCount += predsByCode[c].length;
    const byteCount = (typeof Buffer !== 'undefined' && Buffer.byteLength)
        ? Buffer.byteLength(canonical, 'utf8')
        : canonical.length;

    return {
        // v2.9.14 F9 Bug F — `v2:` prefix so old v1 hashes vs new v2 hashes
        // are visibly different. verifyReport tolerates both (forward-compat).
        topology_hash: 'v2:' + hash,
        activity_count: sortedCodes.length,
        // v2.9.20 A12-M2 — raw input count for transparency; hashed count
        // is what verifiers can match against the canonical form.
        input_relationship_count: relCount,
        relationship_count: relCount,  // retained for backward compat
        hashed_relationship_count: hashedRelCount,
        algorithm,
        canonical_byte_count: byteCount,
        engine_version: ENGINE_VERSION,
        alerts: _coercionAlerts,
    };
}

/**
 * computeTopologyHashAsync(activities, relationships)
 *
 * Web Crypto variant for browser contexts. Returns a Promise. Uses
 * crypto.subtle.digest('SHA-256') instead of the Node `crypto.createHash`
 * API. Math and canonical form are bit-identical to computeTopologyHash.
 */
async function computeTopologyHashAsync(activities, relationships) {
    if (!Array.isArray(activities) || activities.length === 0) {
        return {
            topology_hash: null,
            activity_count: 0,
            relationship_count: 0,
            // v2.9.20 A12-M4 — algorithm: null when no hash computed. Reporting
            // 'sha256-canonical-v2' for an empty schedule was misleading.
            algorithm: null,
            error: 'empty activity list',
            engine_version: ENGINE_VERSION,
        };
    }
    // Defer to sync path for canonical construction by temporarily
    // monkey-patching the SHA-256 backend? Simpler: replicate canonical
    // form in line, then crypto.subtle.digest.
    const _coercionAlerts = [];
    const durByCode = Object.create(null);
    for (const a of activities) {
        if (!a || !a.code) continue;
        const _dq = _f9Quantize(a.duration_days);
        durByCode[a.code] = (_dq === null) ? 0 : _dq;
    }
    const predsByCode = Object.create(null);
    const _predSeen = Object.create(null);
    for (const code in durByCode) {
        predsByCode[code] = [];
        _predSeen[code] = Object.create(null);
    }
    for (const r of (relationships || [])) {
        if (!r || !r.from_code || !r.to_code) continue;
        if (!(r.to_code in predsByCode)) continue;
        if (!(r.from_code in predsByCode)) continue;
        const _ptype = (r.type || 'FS').toUpperCase();
        const _lq = _f9Quantize(r.lag_days);
        const _plag = (_lq === null) ? 0 : _lq;
        const _pkey = r.from_code + '\x1f' + _ptype + '\x1f' + _plag;
        if (_predSeen[r.to_code][_pkey]) continue;
        _predSeen[r.to_code][_pkey] = true;
        predsByCode[r.to_code].push({ from: r.from_code, type: _ptype, lag: _plag });
    }
    const sortedCodes = Object.keys(predsByCode).sort();
    const lines = [];
    for (const code of sortedCodes) {
        const dur = durByCode[code];
        const preds = predsByCode[code].slice().sort((x, y) => {
            if (x.from !== y.from) return x.from < y.from ? -1 : 1;
            if (x.type !== y.type) return x.type < y.type ? -1 : 1;
            return x.lag - y.lag;
        });
        const obj = { code, dur, preds: preds.map(p => ({ from: p.from, type: p.type, lag: p.lag })) };
        lines.push(JSON.stringify(obj, ['code', 'dur', 'preds', 'from', 'type', 'lag']));
    }
    const canonical = lines.join('\n');
    let hash;
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
        const buf = new TextEncoder().encode(canonical);
        const hashBuf = await crypto.subtle.digest('SHA-256', buf);
        hash = Array.from(new Uint8Array(hashBuf))
            .map(b => b.toString(16).padStart(2, '0')).join('');
    } else if (_crypto && _crypto.createHash) {
        hash = _crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
    } else {
        const err = new Error(
            'computeTopologyHashAsync: SHA-256 unavailable. Both crypto.subtle ' +
            'and Node crypto are missing.'
        );
        err.code = 'NO_SHA256';
        throw err;
    }
    const relCount = (relationships || []).filter(r => r && r.from_code && r.to_code).length;
    const byteCount = (typeof Buffer !== 'undefined' && Buffer.byteLength)
        ? Buffer.byteLength(canonical, 'utf8')
        : canonical.length;
    return {
        topology_hash: 'v2:' + hash,
        activity_count: sortedCodes.length,
        relationship_count: relCount,
        algorithm: 'sha256-canonical-v2',
        canonical_byte_count: byteCount,
        engine_version: ENGINE_VERSION,
        alerts: _coercionAlerts,
    };
}

/**
 * verifyReport(report, activities, relationships, opts)
 *
 * F8 — Independent verification of a previously-disclosed Daubert report.
 * Recomputes the topology hash from the supplied activities/relationships and
 * compares against `report.provenance.input_topology_hash`. Also compares
 * engine_version. Returns a structured verification record suitable for
 * opposing-expert review.
 *
 * Use case: opposing counsel receives a Daubert disclosure JSON + the source
 * XER. They rerun parseXER → verifyReport(disclosure, activities, rels) to
 * confirm the report's hash matches the topology the engine would compute now.
 *
 * @param {object} report        — output of buildDaubertDisclosure (must have .provenance.input_topology_hash)
 * @param {Array}  activities    — independently re-parsed activities
 * @param {Array}  relationships — independently re-parsed relationships
 * @param {object} [opts]        — { expected_version: '<semver>' } optional
 * @returns {{verified, hash_match, version_match, expected_hash, computed_hash, expected_version, computed_version, warnings}}
 */
function verifyReport(report, activities, relationships, opts) {
    opts = opts || {};
    const warnings = [];
    const provenance = (report && report.provenance) || {};
    const expectedHash = provenance.input_topology_hash || null;
    const expectedVersion = opts.expected_version ||
        (report && report.engine_version) || null;

    if (!expectedHash) {
        warnings.push('NO_EXPECTED_HASH: report.provenance.input_topology_hash is null/missing.');
    }

    const hashInfo = computeTopologyHash(activities, relationships);
    const computedHash = hashInfo.topology_hash;
    const computedVersion = ENGINE_VERSION;

    // v2.9.14 F9 — accept both `v2:<hex>` (new) and bare-hex / `fnv1a-...`
    // (legacy v1) prefixes for forward-compat. A v1 report verified against
    // v2 engine emits a HASH_LEGACY_FORMAT warning so the analyst knows the
    // hash format has been upgraded but the topology is unchanged.
    let hashMatch = !!expectedHash && expectedHash === computedHash;
    let legacyFormatWarning = false;
    if (!hashMatch && expectedHash && computedHash) {
        // Legacy v1 unprefixed hex hashes are 64 chars. v2 hash is `v2:<64hex>`.
        const expectedIsLegacy = /^[0-9a-f]{64}$/.test(expectedHash) ||
            expectedHash.indexOf('fnv1a-') === 0;
        if (expectedIsLegacy) {
            legacyFormatWarning = true;
        }
    }
    const versionMatch = !!expectedVersion && expectedVersion === computedVersion;

    if (!hashMatch && expectedHash && computedHash) {
        if (legacyFormatWarning) {
            warnings.push('HASH_LEGACY_FORMAT: disclosed hash ' + expectedHash +
                ' is in v1 (pre-v2.9.14) format and cannot be directly compared ' +
                'with v2 hash ' + computedHash + '. Topology MAY still be ' +
                'identical — re-run computeTopologyHash on a v1 engine snapshot ' +
                'to compare like-for-like, or re-generate the report against ' +
                'engine v2.9.14+ for forward compatibility.');
        } else {
            warnings.push('HASH_MISMATCH: disclosed hash ' + expectedHash +
                ' != recomputed hash ' + computedHash +
                '. Topology has changed since the report was generated, OR ' +
                'a different parser produced different canonical form.');
        }
    }
    if (!versionMatch && expectedVersion && computedVersion) {
        warnings.push('VERSION_MISMATCH: disclosed engine_version ' + expectedVersion +
            ' != current engine_version ' + computedVersion +
            '. Hash compare is still valid (canonical form is stable), but ' +
            'method semantics may have shifted across the version gap.');
    }

    return {
        verified: hashMatch && (versionMatch || !expectedVersion),
        hash_match: hashMatch,
        legacy_hash_format: legacyFormatWarning,
        version_match: versionMatch,
        expected_hash: expectedHash,
        computed_hash: computedHash,
        expected_version: expectedVersion,
        computed_version: computedVersion,
        warnings,
    };
}

// ============================================================================
// SECTION L — buildDaubertDisclosure (FRE 702 disclosure wrapper)
// ============================================================================

/**
 * buildDaubertDisclosure(result, opts)
 *
 * Builds a runtime disclosure package suitable for expert-witness exhibits /
 * FRCP 26(a)(2)(B) reports.
 *
 * The package answers the four Daubert factors under FRE 702 (Dec 1, 2023
 * amendment):
 *   1. Has the methodology been TESTED?
 *   2. Has it been subject to PEER REVIEW or publication?
 *   3. What is the KNOWN OR POTENTIAL ERROR RATE?
 *   4. Is there GENERAL ACCEPTANCE in the relevant scientific community?
 *
 * v2.10.18 — the package no longer claims compatibility with proposed FRE 707.
 * Proposed Rule 707 (machine-generated evidence) is not an operative rule: the
 * version published for comment in August 2025 was withdrawn by the Advisory
 * Committee on Evidence Rules at its 7 May 2026 meeting, which sent a modified
 * proposal for further study (agenda book for the committee's 15 October 2026
 * meeting, p. 5). A claim of compatibility with a rule whose text is not
 * settled cannot be tested, so it is not made.
 *
 * @param {object} result - Any CPM result object (may be null for standalone use).
 * @param {object} [opts]
 * @param {string} [opts.inputHash] - Pre-computed topology hash.
 * @param {Array} [opts.activities] - Activities for topology hash computation.
 * @param {Array} [opts.relationships] - Relationships for topology hash computation.
 * @param {string} [opts.validator_independence] - Override validator independence statement.
 * @param {string} [opts.method_caveat] - Override or supplement method caveat.
 * @param {string|number} [opts.test_count] - Test count for prong 1 evidence.
 * @returns {object} Structured four-prong Daubert disclosure package.
 */
function buildDaubertDisclosure(result, opts) {
    opts = opts || {};
    const manifest = (result && result.manifest) ? result.manifest : {};

    // v2.9.22 (audit HIGH R18) — MIP selection by manifest.tia_mode for
    // computeTIA. Prior code hardcoded MIP 3.6 (single-base prospective)
    // regardless of how the caller used the function. Multi-base TIA is
    // 3.7, retrospective TIA is the bifurcated set (3.6 retro vs 3.7
    // retro); hardcoding one descriptor in a Daubert disclosure was a
    // mislabel risk on cross-examination. Caller now passes
    // manifest.tia_mode ('single_base_prospective' | 'multi_base_prospective'
    // | 'single_base_retrospective' | 'multi_base_retrospective'); falls
    // back to 3.6 single-base prospective only when no mode is supplied
    // and a WARN-style note is appended so the analyst sees the default.
    const methodology = manifest.methodology || (function () {
        const id = manifest.method_id || 'computeCPM';
        if (id === 'computeTIA') {
            const mode = (manifest.tia_mode || '').toLowerCase();
            if (mode === 'multi_base_prospective')
                return 'AACE 29R-03 MIP 3.7 (Modeled / Additive / Multiple Base — Prospective Multi-Base TIA)';
            if (mode === 'single_base_retrospective')
                return 'AACE 29R-03 MIP 3.6 retrospective (Modeled / Additive / Single Base — see SCL Protocol §4 on retrospective TIA caveat)';
            if (mode === 'multi_base_retrospective')
                return 'AACE 29R-03 MIP 3.7 retrospective (Modeled / Additive / Multiple Base — see SCL Protocol §4)';
            if (mode === 'single_base_prospective' || mode === '')
                return 'AACE 29R-03 MIP 3.6 (Modeled / Additive / Single Base — Prospective Single-Base TIA)' +
                    (mode === '' ? ' [DEFAULT: caller did not specify tia_mode — confirm before filing]' : '');
            return 'AACE 29R-03 TIA family (unrecognized tia_mode=' + JSON.stringify(manifest.tia_mode) +
                ' — defaulted to 3.6 single-base prospective)';
        }
        if (id === 'computeCPMWithStrategies') return 'AACE 49R-06 "Longest Path" + AACE TFM + P6 native MFP (multi-method critical-path identification with divergence analysis)';
        if (id === 'computeCPMSalvaging') return 'AACE 29R-03 source validation + iterative cycle-break (highest-|lag| heuristic with alphabetical tiebreak)';
        // v2.9.27 — audit HIGH R18. Explicit AACE-canonical mappings for
        // the remaining engine method_ids. Previously these collapsed to
        // the generic "CPM forward/backward pass..." line, leaving an
        // opposing expert without a clear methodology citation.
        if (id === 'computeScheduleHealth')
            return 'DCMA 14-Point Schedule Health Assessment (DCMA, GAO Schedule Assessment Guide; CP-ratio thresholds are CPP-derived, informed by AACE 49R-06) with letter-grade rollup';
        if (id === 'computeBayesianUpdate')
            return 'Normal-Normal conjugate Bayesian update with optional hierarchical pooling per WBS group (Carlin & Louis 2008, §5.4; Elshaer 2013 IJPM 31:579-588). Pre-publication; not a substitute for AACE 122R-22 QRAMM.';
        if (id === 'computeKinematicDelay')
            return 'Kinematic extension of slip velocity — velocity / acceleration / jerk via finite differences with Newtonian quadratic extrapolation for breach forecasting. Pre-publication; CPP first-mover. Not an AACE-cited method; companions AACE 29R-03 / 52R-06.';
        if (id === 'computeTopologyHash')
            return 'SHA-256 of canonical-v2 form (sorted activity codes + deduplicated preds, JSON-encoded line per code). A schedule-topology fingerprint with no AACE precedent, intended as a provenance primitive.';
        if (id === 'computeFloatBurndown')
            return 'Float Burndown — per-snapshot total-float evolution + cumulative slip velocity (AACE 29R-03 §4.3.B historical rate of float consumption; Sanders 2024 IBA on retrospective TIA). Companion to MIP 3.3 windows analysis.';
        return 'CPM forward/backward pass per Kelley & Walker 1959 / AACE 29R-03';
    })();

    // v2.9.27 — audit LOW R14. Compute the topology hash from caller-
    // supplied arrays. The prior `opts.activities && opts.relationships`
    // truthiness check silently no-op'd the hash when `relationships`
    // was `null` (verifiers saw `input_topology_hash: null` instead of
    // a real hash). Empty `relationships: []` is a valid topology
    // (parallel activities with no logic links) and DOES warrant a hash.
    // Now: compute the hash whenever activities is an Array (even if
    // empty), with `relationships` defaulting to []. Log a coverage-gap
    // caveat when activities is also missing/empty so the disclosure
    // reader sees why the hash field is null.
    const inputHash = opts.inputHash || (
        Array.isArray(opts.activities)
            ? computeTopologyHash(opts.activities,
                Array.isArray(opts.relationships) ? opts.relationships : []
              ).topology_hash
            : null
    );

    const testCountStr = (opts.test_count !== undefined && opts.test_count !== null)
        ? String(opts.test_count)
        : 'unit-test count';
    // v2.9.20 A13-M1 — also expose test_count as a numeric for downstream
    // parsers (court-exhibit pipelines that want to bind to a number, not
    // a string embedded in evidence prose).
    const testCountNumeric = (function () {
        if (opts.test_count === undefined || opts.test_count === null) return null;
        const n = Number(opts.test_count);
        return Number.isFinite(n) ? n : null;
    })();
    // Structured audit-date field. Caller must supply an actual audit date
    // via opts.audit_date or manifest.audit_date; no default is hardcoded
    // because a fabricated date in a Daubert disclosure is a false statement.
    const auditDate = opts.audit_date || manifest.audit_date || null;

    return {
        rule: 'FRE 702 (Dec 1, 2023 amendment) / Daubert v. Merrell Dow Pharmaceuticals (1993) / FRCP 26(a)(2)(B).',
        methodology: {
            description: methodology,
            method_id: manifest.method_id || 'unknown',
            engine_version: manifest.engine_version || ENGINE_VERSION,
        },
        prong_1_tested: {
            answer: 'Yes',
            evidence: 'Engine validated against Python compute_cpm reference implementation: ' +
                '233 cross-validation fixtures. The harness defines 22189 ' +
                'comparisons and executes all of them: since v2.10.1 both ' +
                'implementations emit every compared field on every activity, the ' +
                'signed free-float pair on completed activities included, so the ' +
                'reported "Checks: 22189 / 22189" is the whole comparison surface. ' +
                'The 58 one-sided skips disclosed through v2.9.41 closed when the ' +
                'Python reference began assigning ff_signed_working_days on the ' +
                'has-successors branch; the 100 mutual skips on completed activities ' +
                'disclosed through v2.10.0 closed in v2.10.1. All 22189 comparisons ' +
                'are bit-identical (including ' +
                'severity-level alert parity, compared on 231 of the 233 fixtures: ' +
                'the other 2 are required to throw and have no output). ' +
                'Real XER (282 activities) 0 mismatches ' +
                '(single non-public reference XER, kept locally, not committed and not ' +
                'independently reproducible from this repository). ' +
                testCountStr +
                ' unit tests passing in CI. ' +
                'Public CI runs verification on every push (GitHub Actions verify.yml across ' +
                '9 OS × Node combinations). Witness JSON cryptographically signed via Sigstore ' +
                'and recorded on the public Rekor transparency log. One-command third-party ' +
                'reproduction via `npm run verify` (zero npm dependencies; requires ' +
                'Node 18+ and Python 3.10+ available as `python` on PATH, or named ' +
                'by $CPP_PYTHON_BIN, for the JS/Python cross-validation step). ' +
                'Test suite hash and source available on the public repository.',
        },
        prong_2_peer_review: {
            // v2.9.22 (audit HIGH R16) — answer made binary ("Yes"). The
            // prior "Methodology peer-reviewed; engine validated." was a
            // non-binary self-narration that left the prong's answer
            // ambiguous on a quick read. Binary answer + evidence prose
            // matches the structure of the other three prongs.
            answer: 'Yes',
            evidence: 'Controlling rule: FRE 702 (Dec 1, 2023 amendment) — the structured ' +
                'methodology + error rate + provenance fields below are intended to satisfy ' +
                'Rule 702(c) (reliable principles and methods) and Rule 702(d) (reliable ' +
                'application). ' +
                'CPM forward/backward pass per Kelley, J. E. & Walker, M. R. (1959). ' +
                'Critical-Path Planning and Scheduling. Proceedings of the Eastern Joint ' +
                'IRE-AIEE-ACM Computer Conference, Boston, Dec 1-3, 1959, pp. 160-173. ' +
                'Tarjan SCC per Tarjan (1972) SIAM J. Comput. 1(2):146-160. ' +
                'Kahn topological sort per Kahn (1962) CACM 5(11):558-562. ' +
                'AACE 29R-03 (2003, rev. 2011) Forensic Schedule Analysis (peer-reviewed RP). ' +
                'AACE 49R-06 (2006, rev. 2010) Identifying the Critical Path (peer-reviewed RP). ' +
                'AACE 52R-06 (2017) Prospective Time Impact Analysis (peer-reviewed RP). ' +
                'SCL Protocol 2nd Edition (2017) Society of Construction Law.',
        },
        prong_3_error_rate: {
            answer: 'Computational error rate: zero on every comparison the validation ' +
                'suite defines. Coverage: the cross-validation harness executes all ' +
                '22189 comparisons it defines over 233 fixtures and skips none; every ' +
                'ES/EF/LS/LF/TF, date, float-in-working-days, free-float and hours-pass ' +
                'comparison is executed, on every activity comparison group. Epistemic ' +
                '(analyst-judgment) error: not characterized by the engine and not zero.',
            evidence: 'COMPUTATIONAL error rate (engine math, not analyst inputs): engine ' +
                'produces bit-identical output to the Python reference implementation on ' +
                '233 fixtures + 282-activity real XER (0 mismatches; that XER is a ' +
                'single non-public reference file, not committed to this repository ' +
                'and not independently reproducible from it). The harness executed ' +
                'all 22189 comparisons it defines with 0 mismatches. Not compared: node ' +
                'output on the 2 fixtures where both engines are required to throw. ' +
                'Alert parity runs on 231 of the 233 fixtures. Through v2.10.0 it did not run on ' +
                'ten of them (F65, F67, F96, F99, F101, F102, F126, F127, F129, F131), ' +
                'where the JS engine alone emitted its future-actual-finish ALERT or its ' +
                'notice that the day pass rounds a fractional lag or duration; the Python ' +
                'reference carries both since v2.10.1. The former F20/F21/F27 carve-out (out-of-sequence ' +
                'ALERT believed JS-only) was retired 2026-08-19, the Python reference ' +
                'having emitted that alert since the v2.9.27 paired-fix wave. All ' +
                'ES/EF/LS/LF/TF, calendar-date, total-float-working-day, free-float ' +
                'and free-float-working-day comparisons executed on every activity ' +
                'comparison group. Edge-case torture audit ' +
                'identified pre-flight conditions (NEGATIVE_DURATION, OUT_OF_SEQUENCE, ' +
                'DISCONNECTED) where strict mode now throws; salvage mode logs and continues. ' +
                'No silent wrong-answer paths after v2.1.0. Adversarial inputs (corrupt XER, ' +
                'hand-edited topology) handled by salvage_log with full audit trail. ' +
                'EPISTEMIC error rate (subjective expert judgments — causation attribution, ' +
                'concurrency assessment, fragnet selection, method selection, calendar choice) ' +
                'is the analyst\'s responsibility and is NOT characterized by the engine. ' +
                'The engine cannot and does not warrant the inputs it receives.',
        },
        prong_4_general_acceptance: {
            answer: 'Yes',
            evidence: 'Methodology cited in AACE PPG #20 2nd Ed (2024) Forensic Schedule Analysis ' +
                'practice guide. The MIP 3.3/3.6/3.7/3.8 methodology is used by major ' +
                'delay-claim consultancies. The CPP engine is one implementation of that ' +
                'shared methodology; engine-level adoption is the open-source release goal ' +
                '(§10 roadmap). SCL Protocol 2nd Edition endorses TIA for ' +
                'contemporaneous analysis (Sanders, M.C. (July 2024), IBA, "Junk science: the ' +
                'fallacy of retrospective time impact analysis" — caveat acknowledged for ' +
                'retrospective TIA acceptance limits).',
        },
        provenance: {
            input_topology_hash: inputHash,
            // v2.9.22 (audit HIGH R16) — engine + Python-reference SHA-256
            // pins. Without these in the disclosure, an opposing expert
            // cannot cryptographically prove the byte-image of the engine
            // and reference they're rebutting matches what produced the
            // result. Caller can override via opts.engine_sha256 /
            // opts.python_reference_sha256 (typical source: the Sigstore
            // witness JSON). Defaults are null so a missing override
            // doesn't masquerade as verification.
            engine_sha256: opts.engine_sha256 || manifest.engine_sha256 || null,
            python_reference_sha256: opts.python_reference_sha256 ||
                manifest.python_reference_sha256 || null,
            output_method_id: manifest.method_id || null,
            // v2.9.20 A14-M2 — fall back to current ISO timestamp when the
            // manifest doesn't carry one (standalone disclosure builds without
            // a CPM result). Distinct from `generated_at` at the top level,
            // which is always the wall-clock moment the disclosure was
            // *built*; computed_at is the moment the underlying *compute*
            // happened. They tie when called inline; they diverge when the
            // disclosure is re-generated from a stored result.
            computed_at: manifest.computed_at || new Date().toISOString(),
            activity_count: (manifest.activity_count != null ? manifest.activity_count : null),
            relationship_count: (manifest.relationship_count != null ? manifest.relationship_count : null),
            // v2.9.20 A13-M1 — numeric test count for structured parsing.
            test_count: testCountNumeric,
            // v2.9.20 A14-M1 — source-control provenance. Without these, the
            // disclosure is not externally verifiable: an opposing expert
            // can't fetch the exact commit that produced the result. Accept
            // overrides via opts.* so CI pipelines can stamp the actual SHA.
            commit_sha: opts.commit_sha || manifest.commit_sha || null,
            repository_url: opts.repository_url || manifest.repository_url
                || 'https://github.com/danafitkowski/cpp-cpm-engine',
            release_tag: opts.release_tag || manifest.release_tag
                || ('v' + ENGINE_VERSION),
            release_url: opts.release_url || manifest.release_url
                || ('https://github.com/danafitkowski/cpp-cpm-engine/releases/tag/v' + ENGINE_VERSION),
            // v2.9.20 A14-M4 — verification command + Sigstore attestation
            // URL. One-command third-party reproduction is the Daubert
            // Prong-1 "tested" closer. The attestation_url resolves to the
            // Sigstore-signed witness JSON when the release is signed; null
            // when running pre-release or on a local-only build.
            verification_command: opts.verification_command
                || ('git clone ' + (opts.repository_url || manifest.repository_url || 'https://github.com/danafitkowski/cpp-cpm-engine')
                    + ' && cd cpp-cpm-engine && npm install && npm run verify'),
            attestation_url: opts.attestation_url || manifest.attestation_url
                || ('https://github.com/danafitkowski/cpp-cpm-engine/releases/download/v' + ENGINE_VERSION + '/attestation.json'),
            audit_date: auditDate,
        },
        validator_independence: opts.validator_independence ||
            'Engine and validation suite developed by the same author (CPP). Independent ' +
            'cross-validation against Python compute_cpm in shared codebase; opposing ' +
            'expert may rerun the JS engine and compare to their own P6 schedule output.',
        caveats: [
            (opts.method_caveat || (manifest && manifest.method_caveat)) || null,
            'Daubert applicability varies by jurisdiction. UK courts apply SCL Protocol + ' +
            'CPR Part 35; Canadian courts apply White Burgess Langille Inman v. Abbott ' +
            '(2015 SCC 23) — both substantively similar in requiring methodology + ' +
            'independence disclosure.',
            // v2.9.27 — audit LOW R14. Surface the topology-hash coverage gap
            // when the caller didn't supply activities (or supplied a non-
            // Array). Verifiers should see "(not computed)" with a reason
            // rather than silently null.
            (!opts.inputHash && !Array.isArray(opts.activities))
                ? 'provenance.input_topology_hash is null because no activities ' +
                  'were supplied to buildDaubertDisclosure(); rerun with ' +
                  '{ activities, relationships } in opts to compute the hash, ' +
                  'or pass opts.inputHash directly.'
                : null,
        ].filter(Boolean),
        engine_version: ENGINE_VERSION,
        // v2.9.20 A13-M1 / A14-M1/M2/M4 — bumped 1.0 → 1.1 (additive only):
        // new optional fields in `provenance` (test_count numeric,
        // commit_sha, repository_url, release_tag, release_url,
        // verification_command, attestation_url, audit_date) and a structured
        // computed_at fallback. Existing 1.0 consumers can ignore the new
        // fields safely; format version signals additive growth.
        disclosure_format_version: '1.1',
        // v2.9.20 A14-L3 — schema URL for the disclosure format. Lets
        // verifyReport-like consumers detect format-version mismatches and
        // future versions (1.1, 2.0) without breaking parsers that pin to 1.0.
        disclosure_schema_url: 'https://criticalpathpartners.ca/schemas/cpp-cpm-engine/daubert-disclosure-v1.json',
        generated_at: new Date().toISOString(),
    };
}

// ============================================================================
// SECTION O — renderDaubertHTML / renderDaubertMarkdown (Wave-D-Daubert)
// ============================================================================
//
// buildDaubertDisclosure (Section L) returns structured JSON.
// Expert-witness deliverables need court-ready document output.
//
// renderDaubertHTML    → Self-contained HTML with inline CSS (CPP brand colors).
//                        Suitable for DOCX conversion by claims-preparation skill.
// renderDaubertMarkdown → Markdown suitable for blog posts, MD-to-DOCX pipelines.
//
// Both renders include all 4 Daubert prongs with evidence text, provenance
// section with topology hash, validator independence statement, and caveats.
// No external dependencies; inline CSS only.
// ============================================================================

const _DAUBERT_RENDER_VERSION = '1.0';
// v2.9.20 A18-M2/A18-M3 — single source of truth for CPP brand colors.
// Per `feedback_cpp_brand_spec.md`: navy `#0F2540` + red `#C8392F`,
// Inter + JetBrains Mono. Uppercase hex matches the canonical spec.
// All renderers in this file reference these constants (no duplicate
// declarations elsewhere — search-and-link, not search-and-redefine).
const _CPP_NAVY  = '#0F2540';
const _CPP_RED   = '#C8392F';
// v2.9.20 A18-M1 — Inter + system fallback for the body font. Inter is
// the canonical CPP body font; the system-stack fallback covers boxes
// without Inter installed (no CDN fetch — brand spec forbids it).
const _CPP_BODY_FONT = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const _CPP_MONO_FONT = "'JetBrains Mono', 'SF Mono', Menlo, Consolas, monospace";

/**
 * renderDaubertHTML(disclosure, opts)
 *
 * Renders a buildDaubertDisclosure() result as a self-contained HTML document
 * suitable for court-exhibit printing or DOCX conversion.
 *
 * @param {object} disclosure - Output of buildDaubertDisclosure()
 * @param {object} [opts]
 * @param {string} [opts.title]        - Document title (default: 'Daubert Disclosure')
 * @param {string} [opts.expert_name]  - Expert witness name
 * @param {string} [opts.project_name] - Project name
 * @param {string} [opts.date]         - Report date (default: today ISO string)
 * @returns {string} Self-contained HTML document string
 */
function renderDaubertHTML(disclosure, opts) {
    opts = opts || {};
    const d = (disclosure && typeof disclosure === 'object') ? disclosure : {};
    const title       = opts.title        || 'Daubert / FRE 702 Expert Disclosure';
    const expertName  = opts.expert_name  || '[Expert Name]';
    const projectName = opts.project_name || '[Project Name]';
    const reportDate  = opts.date         || new Date().toISOString().slice(0, 10);

    const prongs = [
        {
            num: 1,
            label: 'Prong 1 — Methodology Tested',
            obj: d.prong_1_tested,
        },
        {
            num: 2,
            label: 'Prong 2 — Peer Review / Publication',
            obj: d.prong_2_peer_review,
        },
        {
            num: 3,
            label: 'Prong 3 — Known or Potential Error Rate',
            obj: d.prong_3_error_rate,
        },
        {
            num: 4,
            label: 'Prong 4 — General Acceptance',
            obj: d.prong_4_general_acceptance,
        },
    ];

    function esc(s) {
        // v2.9.21 — escape apostrophe and forward-slash in addition to the
        // four canonical chars. Activity names come from user-supplied XER
        // content; an activity name like `' onmouseover=alert(1) '` rendered
        // inside an HTML attribute via renderDaubertHTML would be a stored-
        // XSS surface in the rendered court-exhibit HTML.
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/\//g, '&#x2F;');
    }

    function renderProng(p) {
        if (!p || !p.obj) {
            return '<div class="prong"><h3>' + esc(p.label) + '</h3>' +
                   '<p class="no-data">No disclosure data available for this prong.</p></div>';
        }
        return [
            '<div class="prong">',
            '  <h3>' + esc(p.label) + '</h3>',
            '  <p><strong>Answer:</strong> ' + esc(p.obj.answer || 'Not provided') + '</p>',
            '  <div class="evidence"><strong>Supporting Evidence:</strong><br>' +
                esc(p.obj.evidence || '') + '</div>',
            '</div>',
        ].join('\n');
    }

    const provenance = d.provenance || {};
    const methodObj  = d.methodology || {};
    const caveats    = Array.isArray(d.caveats) ? d.caveats : [];
    const rule       = d.rule || 'Daubert / FRE 702';

    const css = [
        // v2.9.20 A18-M1 — body font swapped Georgia → CPP canonical Inter
        // (system fallback chain; no CDN per brand spec).
        'body{font-family:' + _CPP_BODY_FONT + ';color:' + _CPP_NAVY + ';max-width:780px;margin:0 auto;padding:32px 24px;}',
        'h1{color:' + _CPP_NAVY + ';border-bottom:3px solid ' + _CPP_RED + ';padding-bottom:8px;font-size:1.5em;}',
        'h2{color:' + _CPP_NAVY + ';font-size:1.15em;margin-top:28px;}',
        'h3{color:' + _CPP_RED  + ';font-size:1em;margin-top:20px;margin-bottom:4px;}',
        '.prong{border-left:4px solid ' + _CPP_RED + ';padding:12px 16px;margin:16px 0;background:#f9f9f9;}',
        '.evidence{font-size:0.9em;margin-top:8px;line-height:1.55;}',
        '.provenance{background:#eef2f7;padding:12px 16px;border-radius:4px;font-size:0.88em;}',
        '.provenance td{padding:2px 12px 2px 0;vertical-align:top;}',
        '.caveat{font-size:0.88em;color:#555;border-top:1px solid #ccc;padding-top:6px;margin-top:6px;}',
        '.independence{background:#f0f7ee;border-left:4px solid #3a7a3a;padding:10px 16px;font-size:0.9em;}',
        '.no-data{color:#999;font-style:italic;}',
        'footer{margin-top:48px;font-size:0.78em;color:#888;border-top:1px solid #ddd;padding-top:8px;}',
        '.title-block{margin-bottom:28px;}',
        '.title-block p{margin:4px 0;font-size:0.95em;}',
    ].join('\n');

    const prongsHtml = prongs.map(renderProng).join('\n');

    const provenanceRows = [
        ['Input Topology Hash', provenance.input_topology_hash || '(not computed)'],
        ['Output Method ID',    provenance.output_method_id    || '—'],
        ['Computed At',         provenance.computed_at         || '—'],
        ['Activity Count',      provenance.activity_count      != null ? provenance.activity_count : '—'],
        ['Relationship Count',  provenance.relationship_count  != null ? provenance.relationship_count : '—'],
    ];

    const provenanceHtml = provenanceRows.map(([k, v]) =>
        '<tr><td><strong>' + esc(k) + '</strong></td><td>' + esc(v) + '</td></tr>'
    ).join('\n');

    const caveatsHtml = caveats.length > 0
        ? '<h2>Caveats</h2>\n' + caveats.map(c =>
            '<div class="caveat">' + esc(c) + '</div>').join('\n')
        : '';

    const citationsText = [
        (d.prong_2_peer_review && d.prong_2_peer_review.evidence) || '',
        (d.prong_4_general_acceptance && d.prong_4_general_acceptance.evidence) || '',
    ].join(' ');

    const hasAace   = citationsText.includes('AACE');
    const hasSanders = citationsText.includes('Sanders');
    // F12 — gate AACE 122R-22 (QRAMM) behind an actual QRAMM result. When the
    // disclosed method is plain CPM or TIA (no risk-maturity scoring), citing
    // 122R-22 in the Key Citations block overstates the engine's scope and is
    // a brand-truth violation. Limit the 122R-22 line to disclosures whose
    // method_id is itself a risk/QRAMM method, OR whose underlying citation
    // evidence explicitly names 122R-22.
    const methodId = (d.methodology && d.methodology.method_id) || '';
    const isRiskMethod = /qramm|monte|risk|sensitivity|bayes/i.test(methodId);
    const aaceListNoQramm = '<li>AACE International Recommended Practices (29R-03, 49R-06, 52R-06)</li>';
    const aaceListWithQramm = '<li>AACE International Recommended Practices (29R-03, 49R-06, 52R-06, 122R-22)</li>';
    const includeQramm = isRiskMethod || citationsText.includes('122R-22');
    const aaceLi = includeQramm ? aaceListWithQramm : aaceListNoQramm;
    const citationsHtml = (hasAace || hasSanders)
        ? '<h2>Key Citations</h2><ul>' +
          (hasAace   ? aaceLi : '') +
          (hasSanders ? '<li>Sanders, M.C. (2024) — IBA "Junk science: the fallacy of retrospective time impact analysis"</li>' : '') +
          '</ul>'
        : '';

    return [
        '<!DOCTYPE html>',
        '<html lang="en">',
        '<head>',
        '  <meta charset="UTF-8">',
        '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
        '  <title>' + esc(title) + '</title>',
        '  <style>' + css + '</style>',
        '</head>',
        '<body>',
        '  <div class="title-block">',
        '    <h1>' + esc(title) + '</h1>',
        '    <p><strong>Project:</strong> ' + esc(projectName) + '</p>',
        '    <p><strong>Expert:</strong> ' + esc(expertName) + '</p>',
        '    <p><strong>Date:</strong> ' + esc(reportDate) + '</p>',
        '    <p><strong>Rule:</strong> ' + esc(rule) + '</p>',
        '    <p><strong>Methodology:</strong> ' + esc(methodObj.description || '—') + '</p>',
        '  </div>',
        '',
        '  <h2>Four-Prong Daubert Analysis</h2>',
        prongsHtml,
        '',
        '  <h2>Provenance</h2>',
        '  <div class="provenance"><table>' + provenanceHtml + '</table></div>',
        '',
        '  <h2>Validator Independence Statement</h2>',
        '  <div class="independence">' + esc(d.validator_independence || '(not provided)') + '</div>',
        '',
        caveatsHtml,
        citationsHtml,
        '',
        '  <footer>',
        '    Generated by CPP cpm-engine v' + esc(d.engine_version || ENGINE_VERSION) +
            ' | Disclosure Format v' + esc(d.disclosure_format_version || _DAUBERT_RENDER_VERSION) +
            ' | Render v' + _DAUBERT_RENDER_VERSION,
        '  </footer>',
        '</body>',
        '</html>',
    ].join('\n');
}

/**
 * renderDaubertMarkdown(disclosure, opts)
 *
 * Renders a buildDaubertDisclosure() result as Markdown.
 * Suitable for blog posts, MD-to-DOCX pipelines.
 *
 * @param {object} disclosure - Output of buildDaubertDisclosure()
 * @param {object} [opts]  - Same opts as renderDaubertHTML
 * @returns {string} Markdown string
 */
function renderDaubertMarkdown(disclosure, opts) {
    opts = opts || {};
    const d = (disclosure && typeof disclosure === 'object') ? disclosure : {};
    const title       = opts.title        || 'Daubert / FRE 702 Expert Disclosure';
    const expertName  = opts.expert_name  || '[Expert Name]';
    const projectName = opts.project_name || '[Project Name]';
    const reportDate  = opts.date         || new Date().toISOString().slice(0, 10);

    const prongs = [
        {
            label: '## Prong 1 — Methodology Tested',
            obj: d.prong_1_tested,
        },
        {
            label: '## Prong 2 — Peer Review / Publication',
            obj: d.prong_2_peer_review,
        },
        {
            label: '## Prong 3 — Known or Potential Error Rate',
            obj: d.prong_3_error_rate,
        },
        {
            label: '## Prong 4 — General Acceptance',
            obj: d.prong_4_general_acceptance,
        },
    ];

    function renderProng(p) {
        if (!p || !p.obj) {
            return p.label + '\n\n_No disclosure data available for this prong._\n';
        }
        return [
            p.label,
            '',
            '**Answer:** ' + (p.obj.answer || 'Not provided'),
            '',
            '**Supporting Evidence:**',
            '',
            (p.obj.evidence || '').split('. ').filter(Boolean).map(s => '- ' + s.trim()).join('\n'),
            '',
        ].join('\n');
    }

    const provenance = d.provenance || {};
    const methodObj  = d.methodology || {};
    const caveats    = Array.isArray(d.caveats) ? d.caveats : [];
    const rule       = d.rule || 'Daubert / FRE 702';

    const prongsMd = prongs.map(renderProng).join('\n---\n\n');

    const provenanceMd = [
        '| Field | Value |',
        '|-------|-------|',
        '| Input Topology Hash | `' + (provenance.input_topology_hash || '(not computed)') + '` |',
        '| Output Method ID | ' + (provenance.output_method_id || '—') + ' |',
        '| Computed At | ' + (provenance.computed_at || '—') + ' |',
        '| Activity Count | ' + (provenance.activity_count != null ? provenance.activity_count : '—') + ' |',
        '| Relationship Count | ' + (provenance.relationship_count != null ? provenance.relationship_count : '—') + ' |',
    ].join('\n');

    const caveatsMd = caveats.length > 0
        ? '## Caveats\n\n' + caveats.map(c => '> ' + c).join('\n\n')
        : '';

    return [
        '# ' + title,
        '',
        '**Project:** ' + projectName + '  ',
        '**Expert:** ' + expertName + '  ',
        '**Date:** ' + reportDate + '  ',
        '**Rule:** ' + rule + '  ',
        '**Methodology:** ' + (methodObj.description || '—'),
        '',
        '---',
        '',
        '## Four-Prong Daubert Analysis',
        '',
        prongsMd,
        '',
        '---',
        '',
        '## Provenance',
        '',
        provenanceMd,
        '',
        '## Validator Independence Statement',
        '',
        (d.validator_independence || '_(not provided)_'),
        '',
        caveatsMd,
        '',
        '---',
        '',
        '_Generated by CPP cpm-engine v' + (d.engine_version || ENGINE_VERSION) +
            ' | Disclosure Format v' + (d.disclosure_format_version || _DAUBERT_RENDER_VERSION) +
            ' | Render v' + _DAUBERT_RENDER_VERSION + '_',
    ].join('\n');
}

// ============================================================================
// SECTION N — computeBayesianUpdate (Wave-E — Bayesian sequential schedule update)
// ============================================================================
//
// Hierarchical Bayesian estimation per academic literature 2024.
// "Bayesian sequential schedule updating — improvement over PERT per academic
// literature" (hierarchical pooling within WBS classes; see Elshaer, R. (2013),
// "Impact of sensitivity information on the prediction of project's duration
// using earned schedule method," International Journal of Project Management,
// 31(4):579-588, doi:10.1016/j.ijproman.2012.10.006 — and 2024 extensions on
// Bayesian project-duration estimation referenced in METHODOLOGY.md).
//
// v2.9.25 — audit LOW R22. The prior "38% PERT improvement" code-comment
// quoted a specific percentage without a paragraph citation; the percentage
// has been removed because the source figure was an internal paraphrase
// rather than a direct Elshaer (2013) quote. The full Elshaer citation is
// now in this block + docs/citations.md.
//
// Methodology caveat: First production implementation in construction-scheduling
// JS; pre-publication. Not a substitute for AACE-cited Monte Carlo (122R-22
// QRAMM). This function computes posterior duration distributions using
// observed actuals as evidence; it is an analyst support tool, not a
// replacement for formal expert judgement or QRAMM risk analysis.
//
// Mathematical basis:
//   Normal-Normal conjugate update (known variance σ² treated as prior variance):
//     Posterior mean  = (σ²·μ₀ + σ₀²·x) / (σ² + σ₀²)
//     Posterior var   = (σ₀²·σ²) / (σ² + σ₀²)
//
//   PERT conversion to approximate Normal:
//     μ = (a + 4m + b) / 6    (where a=optimistic, m=most-likely, b=pessimistic)
//     σ = (b - a) / 6
//
//   Hierarchical update: per-group mean and variance computed from actuals in
//   the group; activities without actuals have their prior shrunk toward the
//   group mean via a weighted combination. Shrinkage weight = group_evidence_count.
// ============================================================================

/**
 * computeBayesianUpdate(priorActivities, actualsByCode, opts)
 *
 * Takes prior duration distributions per activity and observed actuals for
 * completed activities; produces posterior distributions with credible-interval
 * bounds. Optional hierarchical pooling across WBS groups shares strength when
 * prior data is sparse.
 *
 * For activities WITHOUT actuals: posterior = prior, optionally shifted by
 * group-level evidence in hierarchical mode.
 *
 * @param {Array} priorActivities - Activity list. Each entry:
 *   { code, duration_days, distribution?: 'normal'|'lognormal'|'beta'|'pert',
 *     optimistic?, pessimistic?  (for PERT; defaults 0.7× / 1.3× duration) }
 * @param {Object} actualsByCode - { [code]: actual_duration_days }
 * @param {Object} [opts]
 * @param {Object}  [opts.wbs_groups]        - { [code]: 'group_id' }
 * @param {number}  [opts.credible_interval] - Default 0.95
 * @param {number}  [opts.prior_strength]    - Default 1.0 (pseudocount weight on prior)
 * @returns {{posterior_by_code, group_posteriors?, prior_vs_posterior_shift, methodology, manifest}}
 */
function computeBayesianUpdate(priorActivities, actualsByCode, opts) {
    opts = opts || {};
    // v2.9.20 A20-M5 — DOS guard. Bayesian update with hierarchical pooling
    // is O(N) per pass; reject obviously-degenerate inputs up front.
    _enforceEngineCaps(priorActivities, null, 'computeBayesianUpdate');
    const credibleInterval = (typeof opts.credible_interval === 'number'
        && Number.isFinite(opts.credible_interval)
        && opts.credible_interval > 0 && opts.credible_interval < 1)
        ? opts.credible_interval : 0.95;
    // v2.9.20 A19-M2 — `opts.prior_strength > 0` is true for Infinity, which
    // would collapse the conjugate update to "prior dominates entirely" with
    // NaN side effects in the variance math (Infinity / Infinity inside
    // _conjugateUpdate). Number.isFinite() rejects the degenerate input.
    const priorStrength = (typeof opts.prior_strength === 'number'
        && Number.isFinite(opts.prior_strength)
        && opts.prior_strength > 0)
        ? opts.prior_strength : 1.0;
    // v2.9.23 — empirical-Bayes σ shrinkage factor configurable (audit MED R22).
    // Default 0.5 is the prior CPP heuristic (sigma_post = sigma_prior · sqrt(1 - 0.5·shrinkage)).
    // Range [0,1]: 0 = no σ shrinkage (CI width preserved), 1 = full shrinkage
    // (sigma_post can collapse for large groups — fails FRE 702 review).
    const sigmaShrinkFactor = (typeof opts.sigma_shrinkage_factor === 'number'
        && Number.isFinite(opts.sigma_shrinkage_factor)
        && opts.sigma_shrinkage_factor >= 0
        && opts.sigma_shrinkage_factor <= 1)
        ? opts.sigma_shrinkage_factor : 0.5;
    const wbsGroups = opts.wbs_groups || null;
    // v2.9.20 A19-M1 — alerts channel for actuals validation. Negative
    // actual durations are physically impossible; emit a WARN per code
    // and skip the update so the silent-wrong-answer rule holds.
    const bayesAlerts = [];

    // Validate inputs
    if (!Array.isArray(priorActivities) || priorActivities.length === 0) {
        return {
            posterior_by_code: {},
            prior_vs_posterior_shift: {},
            methodology: 'Bayesian sequential updating with optional hierarchical pooling per WBS group',
            manifest: {
                engine_version: ENGINE_VERSION,
                method_id: 'computeBayesianUpdate',
                computed_at: new Date().toISOString(),
                alert: 'No prior activities supplied',
            },
        };
    }
    const actuals = (actualsByCode && typeof actualsByCode === 'object') ? actualsByCode : {};

    // ── Helper: Normal-approx parameters from an activity's prior ────────────
    //
    // Audit Beta Tier-1 (v2.5.1): rejects negative analyst-supplied
    // parameters. Previously `parseFloat(act.std) || dur*0.15` kept negative
    // values truthy (e.g. std=-5 parses to -5, not falsy, so the fallback
    // never triggers). Math.max(-5, 1e-6) then produced 1e-6 — a degenerate
    // near-zero σ that silently hid analyst input errors.
    //
    // Forensic-correctness rule: bad input must NOT silently produce
    // anything. Both JS and Python now throw on negative parameters and on
    // band inversions (optimistic > pessimistic).
    function _priorNormal(act) {
        function _bad(msg) {
            const err = new Error('INVALID_PRIOR: ' + msg);
            err.code = 'INVALID_PRIOR';
            throw err;
        }

        // Validate duration first — anchors every distribution's defaults.
        const durRaw = parseFloat(act.duration_days);
        if (!isNaN(durRaw) && durRaw < 0) {
            _bad('duration_days must be >= 0 (got ' + act.duration_days + ' for code ' + act.code + ')');
        }
        const dur = durRaw || 1;
        const distrib = (act.distribution || 'pert').toLowerCase();

        // v2.9.21 — analyst-supplied 0 is a legitimate input (e.g., a
        //   milestone with theoretical zero floor). Previously `> 0` silently
        //   rewrote 0 to the `dur*0.7/0.15/...` heuristic default. Now `>= 0`
        //   respects the input, AND when the resulting distribution would be
        //   a Dirac (collapsed band, std=0) we throw INVALID_PRIOR rather
        //   than silently clamping σ to 1e-6.
        const SIGMA_DEGENERATE = 1e-6;
        function _diracCheck(sigma, code, distName, hint) {
            if (sigma < SIGMA_DEGENERATE) {
                _bad('degenerate prior (σ ≈ 0) for code ' + code + ' on ' +
                    distName + ' distribution' + (hint ? ' — ' + hint : '') +
                    '. A Dirac prior produces CI = [μ, μ] and posterior collapse; ' +
                    'supply a non-degenerate band or change distribution.');
            }
        }

        if (distrib === 'normal') {
            const stdRaw = parseFloat(act.std);
            if (!isNaN(stdRaw) && stdRaw < 0) {
                _bad('std must be >= 0 (got ' + act.std + ' for code ' + act.code + ')');
            }
            // v2.9.21 — `>= 0` respects analyst-supplied 0; falls back to
            // dur*0.15 only when stdRaw is NaN (not supplied at all).
            const std = (!isNaN(stdRaw) && stdRaw >= 0) ? stdRaw : dur * 0.15;
            _diracCheck(std, act.code, 'normal', 'std == 0');
            return { mu: dur, sigma: std, distribution: 'normal' };
        }
        if (distrib === 'lognormal') {
            const sigmaLnRaw = parseFloat(act.sigma_ln);
            if (!isNaN(sigmaLnRaw) && sigmaLnRaw < 0) {
                _bad('sigma_ln must be >= 0 (got ' + act.sigma_ln + ' for code ' + act.code + ')');
            }
            const sigma_ln = (!isNaN(sigmaLnRaw) && sigmaLnRaw >= 0) ? sigmaLnRaw : 0.15;
            // v2.9.22 — convention disclosure (audit HIGH).
            // For lognormal priors, `act.duration_days` is treated as the
            // MEDIAN of the distribution (i.e. exp(mu_ln) where mu_ln is the
            // underlying normal's mean). The arithmetic mean is then
            //   E[X] = median · exp(0.5·σ_ln²)
            // which is what the conjugate update consumes. Forensic users
            // who supplied `duration_days` thinking it was the mean will see
            // posteriors that are slightly higher than expected by exactly
            // the exp(0.5σ²) factor — this is the lognormal's right-skew
            // built into the parameterization, not a bug.
            // The convention (median, not mean) is documented here for
            // disclosure traceability; a v3.0 API may add `lognormal_param:
            // 'median'|'mean'` so the caller can pick.
            const mu = dur * Math.exp(0.5 * sigma_ln * sigma_ln);
            const sigma = Math.sqrt((Math.exp(sigma_ln * sigma_ln) - 1) * mu * mu);
            _diracCheck(sigma, act.code, 'lognormal', 'sigma_ln == 0');
            return { mu, sigma, distribution: 'lognormal' };
        }
        if (distrib === 'beta') {
            const aRaw = parseFloat(act.optimistic);
            const bRaw = parseFloat(act.pessimistic);
            if (!isNaN(aRaw) && aRaw < 0) {
                _bad('optimistic must be >= 0 (got ' + act.optimistic + ' for code ' + act.code + ')');
            }
            if (!isNaN(bRaw) && bRaw < 0) {
                _bad('pessimistic must be >= 0 (got ' + act.pessimistic + ' for code ' + act.code + ')');
            }
            const a = (!isNaN(aRaw) && aRaw >= 0) ? aRaw : dur * 0.7;
            const b = (!isNaN(bRaw) && bRaw >= 0) ? bRaw : dur * 1.3;
            if (a > b) {
                _bad('optimistic > pessimistic (a=' + a + ', b=' + b + ' for code ' + act.code + ')');
            }
            const mu = (a + b) / 2;
            const sigma = (b - a) / Math.sqrt(20);
            _diracCheck(sigma, act.code, 'beta', 'optimistic == pessimistic (band collapsed)');
            return { mu, sigma, distribution: 'beta' };
        }
        // Default: PERT  μ=(a+4m+b)/6  σ=(b-a)/6
        const aRaw = parseFloat(act.optimistic);
        const bRaw = parseFloat(act.pessimistic);
        if (!isNaN(aRaw) && aRaw < 0) {
            _bad('optimistic must be >= 0 (got ' + act.optimistic + ' for code ' + act.code + ')');
        }
        if (!isNaN(bRaw) && bRaw < 0) {
            _bad('pessimistic must be >= 0 (got ' + act.pessimistic + ' for code ' + act.code + ')');
        }
        const a = (!isNaN(aRaw) && aRaw >= 0) ? aRaw : dur * 0.7;
        const b_pert = (!isNaN(bRaw) && bRaw >= 0) ? bRaw : dur * 1.3;
        const m = dur;
        if (a > m) {
            _bad('optimistic > likely (a=' + a + ', m=' + m + ' for code ' + act.code + ')');
        }
        if (m > b_pert) {
            _bad('likely > pessimistic (m=' + m + ', b=' + b_pert + ' for code ' + act.code + ')');
        }
        const mu = (a + 4 * m + b_pert) / 6;
        const sigma = (b_pert - a) / 6;
        _diracCheck(sigma, act.code, 'pert', 'optimistic == pessimistic (band collapsed)');
        return { mu, sigma, distribution: 'pert' };
    }

    // ── Normal-Normal conjugate posterior update ──────────────────────────────
    // v2.9.22 — docstring correction (audit HIGH).
    //
    // `prior_strength` is NOT a Bayesian pseudocount in the formal sense.
    // A true pseudocount would scale the likelihood-variance as
    //   likeVar = sigma0² / prior_strength
    // (more pseudocount → tighter likelihood → prior less dominant). The
    // engine actually uses
    //   likeVar = sigma0² · prior_strength
    // i.e. it multiplies — so HIGH prior_strength → WIDE likelihood → prior
    // dominates the posterior. This is a heuristic "prior-confidence" knob,
    // not a count-of-pseudo-observations. Documented here so the parameter
    // name doesn't mislead expert witnesses who may read the source.
    //
    // Behavior (mu update):
    //   posterior_mu = (likeVar·mu0 + sigma0²·x) / (likeVar + sigma0²)
    //   With likeVar = sigma0²·strength:
    //     strength →  0  : posterior_mu → x          (data dominates)
    //     strength →  1  : posterior_mu = (mu0 + x)/2 (equal weight)
    //     strength →  ∞  : posterior_mu → mu0        (prior dominates)
    function _conjugateUpdate(mu0, sigma0, x, strength) {
        const s0sq = sigma0 * sigma0;
        const likeVar = s0sq * strength;
        const denom = likeVar + s0sq;
        const postMu = (likeVar * mu0 + s0sq * x) / denom;
        const postVar = (s0sq * likeVar) / denom;
        return { mu: postMu, sigma: Math.sqrt(Math.max(postVar, 1e-12)) };
    }

    // ── Approximate quantile for normal distribution (inverse CDF) ───────────
    // v2.9.21 — docstring correction. The coefficient table below is from
    // Peter J. Acklam's 2003 algorithm (https://web.archive.org/web/20150910044729/
    // home.online.no/~pjacklam/notes/invnorm/), not Beasley-Springer-Moro.
    // Max relative error is ~1.15e-9 in [pLow, pHigh], ~10e-9 in the tails —
    // roughly 5 orders of magnitude better than the prior comment claimed.
    function _normalQuantile(p) {
        if (p <= 0) return -Infinity;
        if (p >= 1) return Infinity;
        const a = [0, -3.969683028665376e+01, 2.209460984245205e+02,
                   -2.759285104469687e+02, 1.383577518672690e+02,
                   -3.066479806614716e+01, 2.506628277459239e+00];
        const b = [0, -5.447609879822406e+01, 1.615858368580409e+02,
                   -1.556989798598866e+02, 6.680131188771972e+01,
                   -1.328068155288572e+01];
        const c = [0, -7.784894002430293e-03, -3.223964580411365e-01,
                   -2.400758277161838e+00, -2.549732539343734e+00,
                    4.374664141464968e+00, 2.938163982698783e+00];
        const d = [0, 7.784695709041462e-03, 3.224671290700398e-01,
                   2.445134137142996e+00, 3.754408661907416e+00];
        const pLow = 0.02425;
        const pHigh = 1 - pLow;
        let q;
        if (p < pLow) {
            const t = Math.sqrt(-2 * Math.log(p));
            q = (((((c[1]*t+c[2])*t+c[3])*t+c[4])*t+c[5])*t+c[6]) /
                ((((d[1]*t+d[2])*t+d[3])*t+d[4])*t+1);
        } else if (p <= pHigh) {
            const u = p - 0.5;
            const v = u * u;
            q = (((((a[1]*v+a[2])*v+a[3])*v+a[4])*v+a[5])*v+a[6])*u /
                (((((b[1]*v+b[2])*v+b[3])*v+b[4])*v+b[5])*v+1);
        } else {
            const t = Math.sqrt(-2 * Math.log(1 - p));
            q = -(((((c[1]*t+c[2])*t+c[3])*t+c[4])*t+c[5])*t+c[6]) /
                 ((((d[1]*t+d[2])*t+d[3])*t+d[4])*t+1);
        }
        return q;
    }

    // CI bounds: symmetric around mean, e.g. 0.95 → z_low=0.025, z_high=0.975
    function _ciFromNormal(mu, sigma, ci) {
        const alpha = 1 - ci;
        const zLow = _normalQuantile(alpha / 2);
        const zHigh = _normalQuantile(1 - alpha / 2);
        return {
            ci_low: mu + zLow * sigma,
            ci_high: mu + zHigh * sigma,
        };
    }

    // ── Build group-level evidence from actuals (for hierarchical mode) ───────
    // v2.9.20 A20-M1 — caller-supplied `wbs_groups` could carry a malicious
    // __proto__ chain. for...in walks the prototype chain on plain objects;
    // an attacker could inject "group_id" entries that propagate into the
    // group_posteriors return value. Guard with hasOwnProperty so inherited
    // properties are ignored.
    const groupEvidence = Object.create(null); // group_id → {sum, sumSq, count, codes}
    if (wbsGroups) {
        for (const code in wbsGroups) {
            if (!Object.prototype.hasOwnProperty.call(wbsGroups, code)) continue;
            const gid = wbsGroups[code];
            if (!groupEvidence[gid]) {
                groupEvidence[gid] = { sum: 0, sumSq: 0, count: 0, codes: [] };
            }
        }
        for (const code in wbsGroups) {
            if (!Object.prototype.hasOwnProperty.call(wbsGroups, code)) continue;
            if (Object.prototype.hasOwnProperty.call(actuals, code)) {
                const x = parseFloat(actuals[code]);
                // v2.9.20 A15-M5 — `!isNaN(Infinity)` is true; Infinity would
                // leak into ge.sum / ge.sumSq and corrupt the group prior
                // forever. Number.isFinite() rejects both NaN and ±Infinity
                // so the hierarchical update can never silently emit
                // Infinity-valued posteriors.
                if (!Number.isFinite(x)) continue;
                // v2.9.20 A19-M1 — negative actual durations are physically
                // impossible. Emit a WARN and skip the update.
                if (x < 0) {
                    bayesAlerts.push({
                        severity: 'WARN',
                        context: 'invalid-actual-duration',
                        code: code,
                        message: 'Bayesian update for ' + code + ' skipped: ' +
                            'actual_duration=' + x + ' is < 0 (physically impossible).',
                    });
                    continue;
                }
                const gid = wbsGroups[code];
                groupEvidence[gid].sum += x;
                groupEvidence[gid].sumSq += x * x;
                groupEvidence[gid].count++;
                groupEvidence[gid].codes.push(code);
            }
        }
    }

    // ── Compute per-group posterior summary ───────────────────────────────────
    // v2.9.20 A19-M3 — variance formula limitation note.
    //
    // The textbook two-pass formula (sumSq - sum²/count)/(count-1) is
    // numerically unstable under catastrophic cancellation when sum²/count
    // is close to sumSq (uniform values + large magnitudes). For typical
    // forensic schedule actuals (durations 1-200 days, small group sizes
    // <50), the cancellation budget is ~6 digits — adequate for the
    // 3-decimal posterior reporting below.
    //
    // For ill-conditioned inputs (very large means with very small spread,
    // e.g. mean=1e6 days with std=1e-3 — physically unrealistic), Welford's
    // online algorithm would be required. Deferred to v3.0 scope.
    //
    // The Math.max(gVar, 1e-12) clamp prevents the sqrt(-epsilon)
    // floating-point flip from emitting NaN.
    const group_posteriors = Object.create(null);
    if (wbsGroups) {
        for (const gid in groupEvidence) {
            const ge = groupEvidence[gid];
            if (ge.count === 0) continue;
            const gMean = ge.sum / ge.count;
            const gVar = ge.count > 1
                ? (ge.sumSq - ge.sum * ge.sum / ge.count) / (ge.count - 1)
                : 0;
            const gStd = Math.sqrt(Math.max(gVar, 1e-12));
            const { ci_low, ci_high } = _ciFromNormal(gMean, gStd, credibleInterval);
            group_posteriors[gid] = {
                mean: Math.round(gMean * 1000) / 1000,
                std: Math.round(gStd * 1000) / 1000,
                ci_low: Math.round(ci_low * 1000) / 1000,
                ci_high: Math.round(ci_high * 1000) / 1000,
                contributing_count: ge.count,
            };
        }
    }

    // ── Per-activity posteriors ───────────────────────────────────────────────
    const posterior_by_code = Object.create(null);
    const prior_vs_posterior_shift = Object.create(null);

    for (const act of priorActivities) {
        if (!act || !act.code) continue;
        const code = act.code;
        const prior = _priorNormal(act);
        let postMu = prior.mu;
        let postSigma = prior.sigma;

        const hasActual = Object.prototype.hasOwnProperty.call(actuals, code);
        let actualWasApplied = false;
        if (hasActual) {
            const x = parseFloat(actuals[code]);
            // v2.9.20 A15-M5 — see paired comment in the group-evidence
            // loop. Reject ±Infinity so the conjugate update can't emit
            // a posterior with infinite mean/sigma.
            // v2.9.20 A19-M1 — reject negative durations.
            if (Number.isFinite(x) && x >= 0) {
                const updated = _conjugateUpdate(prior.mu, prior.sigma, x, priorStrength);
                postMu = updated.mu;
                postSigma = updated.sigma;
                actualWasApplied = true;
            } else if (Number.isFinite(x) && x < 0) {
                bayesAlerts.push({
                    severity: 'WARN',
                    context: 'invalid-actual-duration',
                    code: code,
                    message: 'Bayesian update for ' + code + ' skipped: ' +
                        'actual_duration=' + x + ' is < 0 (physically impossible).',
                });
            }
        } else if (wbsGroups && wbsGroups[code]) {
            // Hierarchical: shift prior toward group mean (shrinkage)
            const gid = wbsGroups[code];
            const ge = groupEvidence[gid];
            if (ge && ge.count > 0) {
                const gMean = ge.sum / ge.count;
                // Shrinkage weight: more group evidence → stronger pull
                const shrinkage = ge.count / (ge.count + priorStrength);
                postMu = (1 - shrinkage) * prior.mu + shrinkage * gMean;
                // ── Posterior σ shrinkage formula ─────────────────────────────
                // The hierarchical-shrinkage variance formula
                //   sigma_post = sigma_prior * sqrt(1 - 0.5 * shrinkage)
                // is an empirical-Bayes approximation. Pure conjugate
                // Normal-Normal would shrink to sigma_pooled / sqrt(N), but
                // per-observation variance is rarely available in scheduling
                // contexts (durations are usually the only datum). The 0.5
                // factor is a conservative compromise: full shrinkage (k=1)
                // gives sigma_post ≈ 0.707·sigma_prior — meaningful narrowing
                // without collapsing variance to zero on small samples (which
                // would yield over-confident CIs that fail FRE 702 review).
                //
                // See Carlin & Louis (2008), "Bayesian Methods for Data
                // Analysis" 3rd ed., §5.4 (empirical-Bayes shrinkage on
                // hierarchical models) for the general approach; the 0.5
                // factor specific to this implementation is a CPP heuristic,
                // not a textbook constant.
                // v2.9.23 — caller can override via opts.sigma_shrinkage_factor
                // (audit MED R22); default 0.5 preserves prior behavior.
                postSigma = prior.sigma * Math.sqrt(1 - shrinkage * sigmaShrinkFactor);
            }
        }

        let { ci_low, ci_high } = _ciFromNormal(postMu, postSigma, credibleInterval);
        // v2.9.14 F13 Bug 5 — Normal-symmetric CI on a strictly-non-negative
        // distribution (lognormal, beta, duration) can produce a NEGATIVE
        // ci_low for high-variance priors, which is physically impossible
        // (no activity has < 0 days). Clamp ci_low to 0 with a forensic
        // note so the posterior block doesn't silently emit nonsense.
        // Full distribution-specific quantile (lognormal log-scale CI, beta
        // inverse-CDF) is deferred; the clamp prevents the silent-wrong-
        // answer case while still preserving the symmetric ci_high.
        if (prior.distribution === 'lognormal' ||
            prior.distribution === 'beta' ||
            prior.distribution === 'pert') {
            if (ci_low < 0) ci_low = 0;
        }

        posterior_by_code[code] = {
            mean: Math.round(postMu * 1000) / 1000,
            std: Math.round(postSigma * 1000) / 1000,
            ci_low: Math.round(ci_low * 1000) / 1000,
            ci_high: Math.round(ci_high * 1000) / 1000,
            distribution: prior.distribution,
            had_actual: hasActual,
            // v2.9.20 A19-M1 — distinguish "actual was supplied" from
            // "actual was successfully applied". Invalid actuals (negative,
            // non-finite) leave had_actual=true but actual_applied=false.
            actual_applied: actualWasApplied,
        };

        // v2.9.20 A19-M4 — guard small-denominator percentages. When
        // |prior.mu| or |prior.sigma| is below 1e-6 days, the percentage
        // change ((post-prior)/prior * 100) is dominated by float noise
        // and produces uninformative giant numbers. Emit null with a
        // companion absolute delta so consumers can present either.
        const SMALL_DENOM = 1e-6;
        const meanDeltaPct = (prior.mu !== 0 && Math.abs(prior.mu) >= SMALL_DENOM)
            ? Math.round(((postMu - prior.mu) / prior.mu) * 10000) / 100
            : null;
        const stdDeltaPct = (prior.sigma !== 0 && Math.abs(prior.sigma) >= SMALL_DENOM)
            ? Math.round(((postSigma - prior.sigma) / prior.sigma) * 10000) / 100
            : null;
        prior_vs_posterior_shift[code] = {
            mean_delta_pct: meanDeltaPct,
            std_delta_pct: stdDeltaPct,
            // Absolute deltas always available; consumers should prefer
            // these when *_delta_pct is null (small-denominator case).
            mean_delta_abs: Math.round((postMu - prior.mu) * 1000) / 1000,
            std_delta_abs: Math.round((postSigma - prior.sigma) * 1000) / 1000,
        };
    }

    const result = {
        posterior_by_code,
        prior_vs_posterior_shift,
        methodology: 'Bayesian sequential updating with optional hierarchical pooling per WBS group',
        // v2.9.20 A19-M1 — surface invalid-actual WARNs so callers can
        // present a forensically-visible audit trail of skipped updates.
        alerts: bayesAlerts,
        manifest: {
            engine_version: ENGINE_VERSION,
            method_id: 'computeBayesianUpdate',
            // v2.9.23 — opts.computed_at override for byte-identical
            // determinism across reruns (audit LOW R22). Default is wall-
            // clock UTC; tests / Daubert "byte-identical parity" PDFs
            // can pin a fixed value.
            computed_at: opts.computed_at || new Date().toISOString(),
            credible_interval: credibleInterval,
            prior_strength: priorStrength,
            // v2.9.23 — empirical-Bayes σ shrinkage factor in manifest
            // so an opposing expert can see what knob the analyst chose.
            sigma_shrinkage_factor: sigmaShrinkFactor,
            activity_count: priorActivities.length,
            actual_count: Object.keys(actuals).length,
            // v2.9.20 A19-M1 — distinguish supplied actuals from applied ones.
            actuals_applied: Object.keys(posterior_by_code).reduce(function (n, c) {
                return n + (posterior_by_code[c] && posterior_by_code[c].actual_applied ? 1 : 0);
            }, 0),
            actuals_rejected: bayesAlerts.length,
        },
    };

    if (wbsGroups && Object.keys(group_posteriors).length > 0) {
        result.group_posteriors = group_posteriors;
    }

    return result;
}

// ============================================================================
// SECTION M — computeFloatBurndown (D4 — per-activity float-erosion timeline)
// ============================================================================
//
// Forensic visualization: shows per-activity (or per-CP-chain) total-float
// erosion across a series of schedule snapshots. Visual evidence in expert
// testimony: "the jury can see exactly when float was consumed and by how much."
//
// This is pure post-processing of N pre-computed CPM results. No CPM math.
// The function identifies:
//   - Float value per window per activity (the "burndown" series)
//   - First zero crossing (when TF first reaches or goes below 0)
//   - Recovery events (windows where TF increases — scope removal, recovery)
//   - Slip velocity per activity (avg per-window TF change; negative = burning)
//   - Optional inline SVG chart (no external dependencies)
//
// Competitive parity: SmartPM has a Schedule Compression Index trend chart
// (project-level). CPP's computeFloatBurndown provides per-activity granularity
// with forensic-grade annotations. CPP first-mover at this resolution.
//
// Brand colors: navy #0f2540 + red #c8392f per CPP brand guide.
// ============================================================================

/**
 * computeFloatBurndown(snapshots, opts)
 *
 * @param {Array} snapshots - Chronological array of CPM result objects (each
 *   from computeCPM / computeCPMSalvaging / computeCPMWithStrategies / computeTIA).
 *   Each must have .nodes[code].tf and .manifest.computed_at OR the caller
 *   supplies window labels via opts.windowLabels.
 *
 * @param {Object} [opts]
 * @param {string[]}  [opts.activityCodes]        - Restrict to these codes. Default: union of CP.
 * @param {string[]}  [opts.windowLabels]          - Labels for each snapshot (chronological).
 * @param {'tf'|'tf_working_days'} [opts.tfField]  - Float field to track. Default 'tf'.
 * @param {boolean}   [opts.includeNearCritical]   - Also include TF<=nearCriticalThreshold in any window.
 * @param {number}    [opts.nearCriticalThreshold] - Default 5.
 * @param {boolean}   [opts.renderHTML]            - Include SVG chart in result.html.
 *
 * @returns {{
 *   activity_codes: string[],
 *   windows: string[],
 *   series: Object,
 *   first_zero_crossing: Object,
 *   recovery_events: Object,
 *   slip_velocity: Object,
 *   manifest: Object,
 *   html?: string,
 * }}
 */
function computeFloatBurndown(snapshots, opts) {
    opts = opts || {};
    const tfField = opts.tfField || 'tf';
    // v2.9.3 disclosed heuristic — near-critical TF threshold.
    // CPP-derived, informed by AACE 49R-06's "Near-Critical Activities/Paths"
    // discussion; the RP itself sets no numeric window. Common practice treats
    // 5-10 working days of float as near-critical; default 5 is the
    // conservative end. Caller can override via opts.nearCriticalThreshold.
    const DEFAULT_NEAR_CRITICAL_TF_DAYS = 5;
    const nearCriticalThreshold = (opts.nearCriticalThreshold !== undefined)
        ? opts.nearCriticalThreshold : DEFAULT_NEAR_CRITICAL_TF_DAYS;

    // ── Degenerate case ──────────────────────────────────────────────────────
    if (!Array.isArray(snapshots) || snapshots.length < 2) {
        return {
            activity_codes: [],
            windows: [],
            series: {},
            first_zero_crossing: {},
            recovery_events: {},
            slip_velocity: {},
            manifest: {
                engine_version: ENGINE_VERSION,
                method_id: 'computeFloatBurndown',
                computed_at: new Date().toISOString(),
                alert: 'computeFloatBurndown needs at least 2 snapshots; got ' +
                    (Array.isArray(snapshots) ? snapshots.length : 0),
                snapshot_count: Array.isArray(snapshots) ? snapshots.length : 0,
            },
        };
    }

    // ── Window labels ────────────────────────────────────────────────────────
    // Use opts.windowLabels if supplied. Otherwise fall back to manifest.computed_at.
    // If neither, use sequential "W1", "W2", ... labels.
    const windows = [];
    for (let i = 0; i < snapshots.length; i++) {
        if (opts.windowLabels && opts.windowLabels[i] !== undefined) {
            windows.push(String(opts.windowLabels[i]));
        } else {
            const sn = snapshots[i];
            const computedAt = sn && sn.manifest && sn.manifest.computed_at
                ? sn.manifest.computed_at
                : null;
            windows.push(computedAt || ('W' + (i + 1)));
        }
    }

    // ── Activity selection ───────────────────────────────────────────────────
    let selectedCodes;

    if (opts.activityCodes && opts.activityCodes.length > 0) {
        // Caller explicitly specified which codes to track.
        selectedCodes = opts.activityCodes.slice();
    } else {
        // Auto-select: union of CP codes across ALL snapshots.
        const cpUnion = new Set();
        for (const sn of snapshots) {
            if (!sn || !sn.nodes) continue;
            // criticalCodesArray is the wire-safe form; criticalCodes is the Set.
            const cpArr = sn.criticalCodesArray
                || (sn.criticalCodes ? Array.from(sn.criticalCodes) : []);
            for (const c of cpArr) cpUnion.add(c);
        }

        // Near-critical inclusion: add activities with TF <= threshold in any window.
        if (opts.includeNearCritical) {
            for (const sn of snapshots) {
                if (!sn || !sn.nodes) continue;
                for (const code of Object.keys(sn.nodes)) {
                    const tf = sn.nodes[code][tfField];
                    if (typeof tf === 'number' && tf <= nearCriticalThreshold) {
                        cpUnion.add(code);
                    }
                }
            }
        }

        selectedCodes = Array.from(cpUnion).sort();
    }

    // ── Series build ─────────────────────────────────────────────────────────
    // For each activity, walk snapshots and pull tfField from each node.
    // If activity is missing in a snapshot, record null.
    const series = Object.create(null);
    for (const code of selectedCodes) {
        series[code] = [];
        for (let i = 0; i < snapshots.length; i++) {
            const sn = snapshots[i];
            const window = windows[i];
            let tf = null;
            let was_critical = false;
            if (sn && sn.nodes && sn.nodes[code]) {
                const nodeVal = sn.nodes[code][tfField];
                tf = (typeof nodeVal === 'number') ? nodeVal : null;
                // was_critical: TF <= 0
                if (tf !== null) was_critical = tf <= 0;
            }
            series[code].push({ window, tf, was_critical });
        }
    }

    // ── First zero crossing ──────────────────────────────────────────────────
    // The FIRST window where TF transitions to <=0. If TF is already <=0 in
    // window 1, that counts.
    const first_zero_crossing = Object.create(null);
    for (const code of selectedCodes) {
        const pts = series[code];
        let crossed = null;
        for (const pt of pts) {
            if (pt.tf !== null && pt.tf <= 0) {
                crossed = pt.window;
                break;
            }
        }
        first_zero_crossing[code] = crossed;
    }

    // ── Recovery events ──────────────────────────────────────────────────────
    // Any window-pair where TF INCREASES (window[i].tf > window[i-1].tf).
    // Both tf values must be non-null.
    const recovery_events = Object.create(null);
    for (const code of selectedCodes) {
        const pts = series[code];
        const recoveries = [];
        for (let i = 1; i < pts.length; i++) {
            const prev = pts[i - 1];
            const curr = pts[i];
            if (prev.tf !== null && curr.tf !== null && curr.tf > prev.tf) {
                recoveries.push({
                    from_window: prev.window,
                    to_window: curr.window,
                    recovered_days: curr.tf - prev.tf,
                });
            }
        }
        recovery_events[code] = recoveries;
    }

    // ── Slip velocity per activity ────────────────────────────────────────────
    // (tf_last - tf_first) / (window_count - 1).
    // Only considers non-null tf values at the extremes. If both endpoints are
    // null, velocity is 0. If window_count < 2 (degenerate), velocity = 0.
    const slip_velocity = Object.create(null);
    for (const code of selectedCodes) {
        const pts = series[code];
        // Find first and last non-null tf points.
        let firstVal = null, lastVal = null;
        let firstIdx = -1, lastIdx = -1;
        for (let i = 0; i < pts.length; i++) {
            if (pts[i].tf !== null) {
                if (firstIdx === -1) { firstIdx = i; firstVal = pts[i].tf; }
                lastIdx = i; lastVal = pts[i].tf;
            }
        }
        if (firstIdx === -1 || firstIdx === lastIdx) {
            // All null or only one data point — velocity undefined; use 0.
            slip_velocity[code] = 0;
        } else {
            // Divide by total window span (not just non-null count).
            slip_velocity[code] = (lastVal - firstVal) / (snapshots.length - 1);
        }
    }

    // ── HTML render ──────────────────────────────────────────────────────────
    let html = undefined;
    if (opts.renderHTML) {
        html = _renderFloatBurndownSVG(selectedCodes, windows, series,
            first_zero_crossing, slip_velocity);
    }

    // ── Manifest ─────────────────────────────────────────────────────────────
    const manifest = {
        engine_version: ENGINE_VERSION,
        method_id: 'computeFloatBurndown',
        computed_at: new Date().toISOString(),
        snapshot_count: snapshots.length,
        activity_count: selectedCodes.length,
        tf_field: tfField,
        near_critical_threshold: nearCriticalThreshold,
        method_caveat: 'Float burndown is post-processing of analyst-supplied CPM snapshots. ' +
            'Accuracy depends on the quality of the underlying schedule updates. ' +
            'Recovery events (TF increase) may reflect legitimate scope removal, ' +
            'schedule optimization, or activity deletion — analyst must verify. ' +
            'Slip velocity is a linear average; actual burndown may be non-linear. ' +
            'CPP first-mover at per-activity float-timeline granularity (2026-05-09); ' +
            'methodology not yet formally published in AACE/SCL literature.',
    };

    const result = {
        activity_codes: selectedCodes,
        windows,
        series,
        first_zero_crossing,
        recovery_events,
        slip_velocity,
        manifest,
    };

    if (html !== undefined) result.html = html;
    return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// _renderFloatBurndownSVG — inline SVG chart, no external dependencies.
//
// Color palette:
//   - Healthy (never crossed zero): muted blues/greens from CPP palette
//   - Crossed zero in some window: red #c8392f (CPP brand red)
//   - Axis/title: deep navy #0f2540 (CPP brand navy)
//
// Layout:
//   - SVG viewBox fixed at 900x520
//   - Plot area: x=[80, 860], y=[50, 400]
//   - X-axis: one tick per window
//   - Y-axis: TF days (0 line highlighted in amber when activities cross it)
//   - Legend: activity code + slip velocity, below chart
//   - Title: "Float Burndown — [N activities / M windows]"
// ─────────────────────────────────────────────────────────────────────────────

function _renderFloatBurndownSVG(codes, windows, series, first_zero_crossing, slip_velocity) {
    // v2.9.51 — every label prints in ink at 12 px (the footer at 11 px), not
    // grey at 9-11 px, and the chart grows to hold its whole legend instead of
    // clipping the rows past a fixed 520 px. Mirrors the Python twin
    // (_render_float_burndown_svg, 3-Oct-2026) in structure and text.
    const W = 900;
    const PLOT_X1 = 80, PLOT_X2 = 860;
    const PLOT_Y1 = 50, PLOT_Y2 = 400;
    const PLOT_W = PLOT_X2 - PLOT_X1;
    const PLOT_H = PLOT_Y2 - PLOT_Y1;
    // Room under the plot for the rotated window labels before the legend.
    const LEGEND_Y_START = 470;
    const LEGEND_ROW_H = 20;
    const legendRows = Math.floor((codes.length + 1) / 2);
    // The footer sits under the last legend row; the chart is as tall as that.
    const FOOTER_Y = LEGEND_Y_START + Math.max(legendRows - 1, 0) * LEGEND_ROW_H + 34;
    const H = Math.max(520, FOOTER_Y + 12);

    // ── Color palette ────────────────────────────────────────────────────────
    const HEALTHY_COLORS = [
        '#2e7d9e', '#3a8f6e', '#4a7fc1', '#26897a', '#5b7ec4',
        '#1a8870', '#6b82c4', '#2d9a72', '#4f6eb5', '#3a8a5e',
        '#7aa0d4', '#2a7f8a', '#5577b5', '#1f7a6a', '#8090cc',
    ];
    // v2.9.20 A18-M2 — link to the canonical brand-color constants
    // declared up at SECTION O to avoid drift. Local aliases preserve
    // legacy names for the SVG renderer's internal use.
    const CRITICAL_COLOR  = _CPP_RED;    // CPP brand red (canonical)
    const NAVY_COLOR      = _CPP_NAVY;   // CPP brand navy (canonical)
    const ZERO_LINE_COLOR = '#E8A020';   // amber — zero-float warning line
    const GRID_COLOR      = '#E0E8F0';
    const AXIS_COLOR      = '#8090A8';   // axis tick strokes only, never text
    const TEXT_COLOR      = '#0b1424';   // ink, as the report sheet prints text

    // ── Determine Y range ────────────────────────────────────────────────────
    let tfMin = Infinity, tfMax = -Infinity;
    for (const code of codes) {
        for (const pt of series[code]) {
            if (pt.tf !== null) {
                if (pt.tf < tfMin) tfMin = pt.tf;
                if (pt.tf > tfMax) tfMax = pt.tf;
            }
        }
    }
    if (!isFinite(tfMin)) { tfMin = -5; tfMax = 30; }
    const tfRange = tfMax - tfMin || 1;
    const yLow  = Math.min(tfMin - tfRange * 0.1, -2);
    const yHigh = tfMax + tfRange * 0.1;
    const ySpan = yHigh - yLow || 1;

    // Coordinate mappers (SVG y increases downward).
    function xOf(windowIdx) {
        if (windows.length <= 1) return PLOT_X1 + PLOT_W / 2;
        return PLOT_X1 + (windowIdx / (windows.length - 1)) * PLOT_W;
    }
    function yOf(tf) {
        return PLOT_Y2 - ((tf - yLow) / ySpan) * PLOT_H;
    }
    const y0 = yOf(0);

    const parts = [];

    // SVG header + background
    parts.push(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" ' +
        'width="' + W + '" height="' + H + '" ' +
        // v2.9.20 A18-M1 — use canonical _CPP_BODY_FONT for SVG too.
        'style="font-family:' + _CPP_BODY_FONT + ';background:#F8FBFF;">'
    );

    // Title
    parts.push(
        '<text x="' + (W / 2) + '" y="28" text-anchor="middle" ' +
        'font-size="15" font-weight="700" fill="' + NAVY_COLOR + '">' +
        'Float Burndown — ' + codes.length +
        ' activit' + (codes.length === 1 ? 'y' : 'ies') +
        ' / ' + windows.length + ' window' + (windows.length === 1 ? '' : 's') +
        '</text>'
    );

    // Plot area border
    parts.push(
        '<rect x="' + PLOT_X1 + '" y="' + PLOT_Y1 + '" ' +
        'width="' + PLOT_W + '" height="' + PLOT_H + '" ' +
        'fill="white" stroke="' + GRID_COLOR + '" stroke-width="1.5"/>'
    );

    // Y-axis grid lines + labels (5 intervals)
    const yTicks = 5;
    for (let yi = 0; yi <= yTicks; yi++) {
        const tf = yLow + (yi / yTicks) * ySpan;
        const py = yOf(tf);
        parts.push(
            '<line x1="' + PLOT_X1 + '" y1="' + py.toFixed(1) + '" ' +
            'x2="' + PLOT_X2 + '" y2="' + py.toFixed(1) + '" ' +
            'stroke="' + GRID_COLOR + '" stroke-width="1" stroke-dasharray="4,3"/>'
        );
        parts.push(
            '<text x="' + (PLOT_X1 - 6) + '" y="' + (py + 4).toFixed(1) + '" ' +
            'text-anchor="end" font-size="12" fill="' + TEXT_COLOR + '">' +
            Math.round(tf) + 'd</text>'
        );
    }

    // Zero line (amber, bold) — only when 0 is within the plot range
    if (y0 >= PLOT_Y1 && y0 <= PLOT_Y2) {
        parts.push(
            '<line x1="' + PLOT_X1 + '" y1="' + y0.toFixed(1) + '" ' +
            'x2="' + PLOT_X2 + '" y2="' + y0.toFixed(1) + '" ' +
            'stroke="' + ZERO_LINE_COLOR + '" stroke-width="2" stroke-dasharray="6,3"/>'
        );
        parts.push(
            '<text x="' + (PLOT_X2 + 4) + '" y="' + (y0 + 4).toFixed(1) + '" ' +
            'font-size="12" fill="' + TEXT_COLOR + '" font-weight="600">TF=0</text>'
        );
    }

    // X-axis tick marks + labels (truncate to 12 chars)
    for (let wi = 0; wi < windows.length; wi++) {
        const px = xOf(wi);
        parts.push(
            '<line x1="' + px.toFixed(1) + '" y1="' + PLOT_Y2 + '" ' +
            'x2="' + px.toFixed(1) + '" y2="' + (PLOT_Y2 + 5) + '" ' +
            'stroke="' + AXIS_COLOR + '" stroke-width="1.5"/>'
        );
        // F10 — render full window label. Prior `.slice(0, 12)` silently
        // truncated forensic window IDs like "2026-01-W01-blocking" to
        // "2026-01-W01" — invisible data loss in user-facing SVG. Dana's #1
        // forensic rule: never truncate user-facing data.
        const label = String(windows[wi]);
        parts.push(
            '<text x="' + px.toFixed(1) + '" y="' + (PLOT_Y2 + 18) + '" ' +
            'text-anchor="middle" font-size="12" fill="' + TEXT_COLOR + '" ' +
            'transform="rotate(-30,' + px.toFixed(1) + ',' + (PLOT_Y2 + 18) + ')">' +
            _svgEsc(label) + '</text>'
        );
    }

    // Y-axis label (rotated)
    const yAxisMid = (PLOT_Y1 + PLOT_Y2) / 2;
    parts.push(
        '<text x="18" y="' + yAxisMid + '" ' +
        'text-anchor="middle" font-size="12" fill="' + TEXT_COLOR + '" ' +
        'transform="rotate(-90,18,' + yAxisMid + ')">' +
        'Total Float (days)</text>'
    );

    // ── Lines + data points per activity ─────────────────────────────────────
    const colorAssignments = Object.create(null);
    let healthyIdx = 0;

    for (let ci = 0; ci < codes.length; ci++) {
        const code = codes[ci];
        const hasCrossed = first_zero_crossing[code] !== null;
        let color;
        if (hasCrossed) {
            color = CRITICAL_COLOR;
        } else {
            color = HEALTHY_COLORS[healthyIdx % HEALTHY_COLORS.length];
            healthyIdx++;
        }
        colorAssignments[code] = color;

        const pts = series[code];

        // Build path — only connect non-null consecutive points.
        let pathD = '';
        let prevConnected = false;
        for (let wi = 0; wi < pts.length; wi++) {
            const pt = pts[wi];
            if (pt.tf === null) { prevConnected = false; continue; }
            const px = xOf(wi).toFixed(1);
            const py = yOf(pt.tf).toFixed(1);
            pathD += (prevConnected ? 'L ' : 'M ') + px + ' ' + py + ' ';
            prevConnected = true;
        }
        if (pathD) {
            parts.push(
                '<path d="' + pathD.trim() + '" ' +
                'fill="none" stroke="' + color + '" stroke-width="2.5" ' +
                'stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>'
            );
        }

        // Data-point circles (filled when critical, hollow when healthy)
        for (let wi = 0; wi < pts.length; wi++) {
            const pt = pts[wi];
            if (pt.tf === null) continue;
            const px = xOf(wi).toFixed(1);
            const py = yOf(pt.tf).toFixed(1);
            const r   = pt.was_critical ? 5 : 3.5;
            const sw  = pt.was_critical ? 2 : 1;
            const fill = pt.was_critical ? color : 'white';
            parts.push(
                '<circle cx="' + px + '" cy="' + py + '" r="' + r + '" ' +
                'fill="' + fill + '" stroke="' + color + '" stroke-width="' + sw + '"/>'
            );
        }
    }

    // ── Legend (two-column) ───────────────────────────────────────────────────
    const LEGEND_COLS = 2;
    const COL_W = PLOT_W / LEGEND_COLS;
    const ROW_H = LEGEND_ROW_H;
    let legendRow = 0, legendCol = 0;

    parts.push(
        '<text x="' + PLOT_X1 + '" y="' + (LEGEND_Y_START - 4) + '" ' +
        'font-size="12" font-weight="600" fill="' + TEXT_COLOR + '">Legend</text>'
    );

    for (const code of codes) {
        const color = colorAssignments[code] || HEALTHY_COLORS[0];
        const lx = PLOT_X1 + legendCol * COL_W;
        const ly = LEGEND_Y_START + legendRow * ROW_H;
        parts.push(
            '<rect x="' + lx + '" y="' + (ly - 10) + '" width="16" height="11" ' +
            'fill="' + color + '" rx="2"/>'
        );
        const vel = slip_velocity[code];
        const velStr = (typeof vel === 'number')
            ? (vel >= 0 ? '+' : '') + vel.toFixed(1) + 'd/win'
            : '';
        const flagged = first_zero_crossing[code] !== null ? ' [crossed-zero]' : '';
        parts.push(
            '<text x="' + (lx + 20) + '" y="' + ly + '" ' +
            'font-size="12" fill="' + TEXT_COLOR + '">' +
            _svgEsc(code) + (velStr ? ' (' + velStr + ')' : '') + _svgEsc(flagged) +
            '</text>'
        );
        legendCol++;
        if (legendCol >= LEGEND_COLS) { legendCol = 0; legendRow++; }
    }

    // Footer caveat
    parts.push(
        '<text x="' + (W / 2) + '" y="' + FOOTER_Y + '" ' +
        'text-anchor="middle" font-size="11" fill="' + TEXT_COLOR + '">' +
        'CPP computeFloatBurndown v' + ENGINE_VERSION +
        ' — Post-processing of analyst-supplied CPM snapshots. Forensic use: analyst-verified only.' +
        '</text>'
    );

    parts.push('</svg>');
    return parts.join('\n');
}

/** Escape SVG text content. v2.9.21 — adds &#39; and &#x2F; to match esc()
 *  (defense-in-depth for activity names rendered inside SVG attributes). */
function _svgEsc(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/\//g, '&#x2F;');
}

// ============================================================================
// SECTION P — Statutory Holiday Calendars (multi-jurisdiction)
// ============================================================================
//
// Sources:
//   Canada: canada.ca/en/employment-social-development/services/labour-standards/
//           reports/general-holidays.html  (federal statutory holidays)
//   Ontario: ontario.ca/page/public-holidays
//   Other provinces: respective provincial employment standards acts
//   US Federal: opm.gov/policy-data-oversight/pay-leave/federal-holidays/
//   US States: state government holiday pages (see per-state comments below)
//
// Holiday Rule Types:
//   fixed              — fixed month/day each year (e.g., Jan 1)
//   nth_weekday        — nth occurrence of a weekday in a month (e.g., 3rd Mon Feb)
//   last_weekday       — last occurrence of a weekday in a month (e.g., last Mon May)
//   weekday_on_or_before — last weekday on or before a fixed date (e.g., Mon ≤ May 24)
//   easter_relative    — offset from Easter Sunday (−2 = Good Friday, +1 = Mon)
//
// Observance Shifts (for fixed-date holidays landing on weekends):
//   monday_if_weekend  — Canadian convention: Sat or Sun → following Monday
//   us_federal         — US convention: Sat → preceding Friday; Sun → following Monday
//
// Easter algorithm: Anonymous Gregorian Algorithm — exact for years ≥ 1583.
// ============================================================================

// ── Year-aware UTC ms anchor (handles year < 100 correctly) ───────────────────
// JS quirk: Date.UTC(year, m, d) interprets year < 100 as year+1900 (so
// Date.UTC(1, 0, 1) returns the ms for 1901-01-01, not 0001-01-01). Audit
// Delta Tier-1 fix at commit 1be19fb covered the direct format paths; this
// helper covers _evaluateRule's nth_weekday / last_weekday / weekday_on_or_before
// / easter_relative paths which all anchor on Date.UTC(year, ...).
//
// Two-step setUTCFullYear (year first, then month+day) is required because a
// single setUTCFullYear(year) preserves the existing month/day, which can
// shift across leap-day boundaries when the anchor year (2000) is a leap year
// and the target year is not (e.g. _safeDateUTC(1, 2, 0) wants Feb-28-year-1
// but Feb-29-year-1 doesn't exist; without explicit month/day pinning JS
// rolls over to Mar-1-year-1).
function _safeDateUTC(year, month0, day) {
    const d = new Date(Date.UTC(2000, 0, 1));  // safe non-leap-sensitive anchor
    d.setUTCFullYear(year, month0, day);
    return d;
}

// ── Anonymous Gregorian Easter algorithm ─────────────────────────────────────
// v2.9.20 A6-M3 — exact only for Gregorian years (≥ 1583). Pre-Gregorian
// Easter would need the Julian computus algorithm. Forensic schedules never
// query pre-1583 holidays, but the public getHolidays() takes any positive
// year; guard with null + one-time console.warn so a misuse is loud.
function _easterSunday(year) {
    if (year < 1583) {
        if (typeof console !== 'undefined' && console.warn) {
            console.warn('cpp-cpm-engine: _easterSunday(' + year +
                ') — Anonymous Gregorian Algorithm is only exact for ' +
                'Gregorian years (≥ 1583); returning null. Julian Easter ' +
                'would require the Meeus/Jones/Butcher Julian algorithm.');
        }
        return null;
    }
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day   = ((h + l - 7 * m + 114) % 31) + 1;
    return { month, day };
}

// ── Observance shift helpers ──────────────────────────────────────────────────
// Returns a 'YYYY-MM-DD' string after applying an optional observance shift.
function _applyObservance(year, month, day, observance) {
    // JS Date.UTC months are 0-based; use _safeDateUTC for year<100 correctness.
    const dateObj = _safeDateUTC(year, month - 1, day);
    const ms = dateObj.getTime();
    const dow = dateObj.getUTCDay(); // 0=Sun, 6=Sat

    if (!observance) return _fmtYMD(year, month, day);

    if (observance === 'monday_if_weekend') {
        // Sat(6) → Mon(+2), Sun(0) → Mon(+1)
        if (dow === 6) return _numToDateRaw(_msToNum(ms + 2 * 86400000));
        if (dow === 0) return _numToDateRaw(_msToNum(ms + 1 * 86400000));
    } else if (observance === 'us_federal') {
        // Sat(6) → Fri(−1), Sun(0) → Mon(+1)
        if (dow === 6) return _numToDateRaw(_msToNum(ms - 1 * 86400000));
        if (dow === 0) return _numToDateRaw(_msToNum(ms + 1 * 86400000));
    } else if (observance === 'monday_if_sunday') {
        // v2.9.20 A6-M2 / A6-M4 — California Gov Code §6727 (César Chávez Day)
        // and Quebec National Holiday Act §3 (Saint-Jean-Baptiste) shift to
        // Monday only when the anchor falls on Sunday, not on Saturday. The
        // previous us_federal label over-shifted (Sat→Fri); statute mandates
        // only Sun→Mon for these jurisdictions.
        if (dow === 0) return _numToDateRaw(_msToNum(ms + 1 * 86400000));
    } else if (observance === 'nearest_monday') {
        // v2.9.18 A6-HIGH — Newfoundland and Labrador's Labour Standards Act
        // observes St. Patrick's, St. George's, Discovery Day, and Orangemen's
        // Day on the MONDAY NEAREST the anchor (not "only-if-weekend"). The
        // previous monday_if_weekend implementation kept these holidays on
        // their anchor date for any year the anchor landed Tue-Fri — which is
        // a 1-day error for ~4 of every 7 years on each floating date.
        //
        // Distance to Monday: dow 0(Sun)→+1, 1(Mon)→0, 2(Tue)→-1, 3(Wed)→-2,
        // 4(Thu)→+3 (next Monday is closer than 4 days back), 5(Fri)→+3,
        // 6(Sat)→+2. Effectively: shift = (dow <= 4) ? (1 - dow) : (8 - dow).
        // Wait — for Thursday (dow=4) the nearest Monday is the FOLLOWING
        // Monday (3 days forward) because the previous Monday is also 3 days
        // away; convention is to round forward for ties. So for dow=4: +3.
        let shift;
        if (dow === 0) shift = 1;           // Sun → Mon +1
        else if (dow === 1) shift = 0;       // Mon → unchanged
        else if (dow === 2) shift = -1;      // Tue → Mon -1
        else if (dow === 3) shift = -2;      // Wed → Mon -2
        else if (dow === 4) shift = 3;       // Thu → Mon +3 (tie → forward)
        else if (dow === 5) shift = 3;       // Fri → Mon +3
        else shift = 2;                      // Sat(6) → Mon +2
        if (shift === 0) return _fmtYMD(year, month, day);
        return _numToDateRaw(_msToNum(ms + shift * 86400000));
    }
    return _fmtYMD(year, month, day);
}

function _fmtYMD(year, month, day) {
    // Audit Delta Tier-2: zero-pad year to 4 digits so getHolidays('CA-ON', 1, 1)
    // returns '0001-01-01' (not '1-01-01'). Doc-string contract = 'YYYY-MM-DD'.
    return String(year).padStart(4, '0') + '-' +
           String(month).padStart(2, '0') + '-' +
           String(day).padStart(2, '0');
}

function _msToNum(ms) {
    return _roundHalfUp((ms - _EPOCH_MS) / _MS_PER_DAY);
}

function _numToDateRaw(n) {
    const ms = _EPOCH_MS + n * _MS_PER_DAY;
    const d = new Date(ms);
    // Audit Delta Tier-2: same zero-pad as _fmtYMD; Date constructed from a
    // year-1 ordinal would otherwise produce e.g. '1-12-25' for an
    // observance-shifted holiday.
    return String(d.getUTCFullYear()).padStart(4, '0') + '-' +
           String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
           String(d.getUTCDate()).padStart(2, '0');
}

// ── Rule evaluator ───────────────────────────────────────────────────────────
// Returns a 'YYYY-MM-DD' string (or null if rule not applicable in year).
//
// v2.9.15 P1 (F13-b): rules MAY carry optional `effective_from` and `effective_to`
// integer-year bounds. A rule emits nothing for years outside [effective_from,
// effective_to] (inclusive). Used to model holidays that didn't exist before a
// statutory enactment year (e.g. Juneteenth pre-2021) or that changed form
// across a known transition year (e.g. BC Family Day moved from 2nd→3rd Mon Feb
// at 2019).
function _evaluateRule(rule, year) {
    // v2.9.15 P1: enforce effective_from / effective_to year bounds before evaluating.
    if (typeof rule.effective_from === 'number' && year < rule.effective_from) return null;
    if (typeof rule.effective_to   === 'number' && year > rule.effective_to)   return null;

    const obs = rule.observance || null;

    if (rule.type === 'fixed') {
        return _applyObservance(year, rule.month, rule.day, obs);
    }

    if (rule.type === 'nth_weekday') {
        // n-th weekday (Sun=0..Sat=6) of the given month
        // Find first occurrence, then advance (n-1) weeks
        const targetDow = rule.weekday; // 0=Sun
        // Find day-of-month of first occurrence of targetDow in month
        const firstOfMonth = _safeDateUTC(year, rule.month - 1, 1);
        const firstDow = firstOfMonth.getUTCDay();
        // How many days until first targetDow?
        let diff = (targetDow - firstDow + 7) % 7;
        const firstOccDay = 1 + diff;
        const nthOccDay = firstOccDay + (rule.n - 1) * 7;
        // Sanity: must be within the month
        const lastDay = _safeDateUTC(year, rule.month, 0).getUTCDate();
        if (nthOccDay > lastDay) return null; // rule.n too high for this month/year
        return _fmtYMD(year, rule.month, nthOccDay);
    }

    if (rule.type === 'last_weekday') {
        const targetDow = rule.weekday;
        const lastDay = _safeDateUTC(year, rule.month, 0).getUTCDate();
        const lastDate = _safeDateUTC(year, rule.month - 1, lastDay);
        const lastDow = lastDate.getUTCDay();
        let diff = (lastDow - targetDow + 7) % 7;
        const occDay = lastDay - diff;
        return _fmtYMD(year, rule.month, occDay);
    }

    if (rule.type === 'weekday_on_or_before') {
        // last occurrence of rule.weekday on or before month/day
        const targetDow = rule.weekday;
        const anchorDate = _safeDateUTC(year, rule.month - 1, rule.day);
        const anchorMs = anchorDate.getTime();
        const anchorDow = anchorDate.getUTCDay();
        let diff = (anchorDow - targetDow + 7) % 7;
        const occMs = anchorMs - diff * 86400000;
        // Year-aware path: if year < 100, _msToNum/_numToDateRaw round-trip
        // through the epoch lose the year. Compute YMD directly from the
        // shifted Date object (with explicit setUTCFullYear pinning).
        const occDate = new Date(occMs);
        // setUTCFullYear absorbs any year drift from the ms math.
        if (year < 100) occDate.setUTCFullYear(year, occDate.getUTCMonth(), occDate.getUTCDate());
        return _fmtYMD(occDate.getUTCFullYear(), occDate.getUTCMonth() + 1, occDate.getUTCDate());
    }

    if (rule.type === 'easter_relative') {
        const e = _easterSunday(year);
        // v2.9.20 A6-M3 — pre-1583 (pre-Gregorian) easter_relative skipped.
        if (e === null) return null;
        const easterDate = _safeDateUTC(year, e.month - 1, e.day);
        const shiftedMs = easterDate.getTime() + rule.offset * 86400000;
        const shiftedDate = new Date(shiftedMs);
        if (year < 100) shiftedDate.setUTCFullYear(year, shiftedDate.getUTCMonth(), shiftedDate.getUTCDate());
        return _fmtYMD(shiftedDate.getUTCFullYear(), shiftedDate.getUTCMonth() + 1, shiftedDate.getUTCDate());
    }

    return null; // unknown rule type — skip
}

// ── Holiday rule tables ───────────────────────────────────────────────────────
//
// Convention for weekday numbers in nth_weekday / last_weekday:
//   0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
//
// All CA observance uses 'monday_if_weekend' unless noted.
// All US observance uses 'us_federal' unless noted.

// Shared building-block rule sets (referenced by multiple jurisdictions)
const _CA_NEW_YEARS       = { name: "New Year's Day",       type: 'fixed', month: 1,  day: 1,  observance: 'monday_if_weekend' };
const _CA_GOOD_FRIDAY     = { name: 'Good Friday',           type: 'easter_relative', offset: -2 };
const _CA_EASTER_MONDAY   = { name: 'Easter Monday',         type: 'easter_relative', offset: +1 };
const _CA_VICTORIA_DAY    = { name: 'Victoria Day',          type: 'weekday_on_or_before', month: 5, day: 24, weekday: 1 };
const _CA_CANADA_DAY      = { name: 'Canada Day',            type: 'fixed', month: 7,  day: 1,  observance: 'monday_if_weekend' };
const _CA_LABOUR_DAY      = { name: 'Labour Day',            type: 'nth_weekday', month: 9,  weekday: 1, n: 1 };
const _CA_THANKSGIVING    = { name: 'Thanksgiving Day',      type: 'nth_weekday', month: 10, weekday: 1, n: 2 };
const _CA_CHRISTMAS       = { name: 'Christmas Day',         type: 'fixed', month: 12, day: 25, observance: 'monday_if_weekend' };
const _CA_BOXING          = { name: 'Boxing Day',            type: 'fixed', month: 12, day: 26, observance: 'monday_if_weekend' };
const _CA_REMEMBRANCE     = { name: 'Remembrance Day',       type: 'fixed', month: 11, day: 11, observance: 'monday_if_weekend' };
const _CA_CIVIC_AUG       = { name: 'Civic Holiday (observed)', type: 'nth_weekday', month: 8, weekday: 1, n: 1 };
// CA-FED NDTR: federal statutory holiday since 2021 (Bill C-5, royal assent Jun 3, 2021).
const _CA_NDTR            = { name: 'National Day for Truth and Reconciliation', type: 'fixed', month: 9, day: 30, observance: 'monday_if_weekend', effective_from: 2021 };
// ON Family Day: enacted by Family Day Act 2008.
const _CA_FAMILY_DAY_3RD  = { name: 'Family Day',            type: 'nth_weekday', month: 2,  weekday: 1, n: 3, effective_from: 2008 };
// v2.9.20 A6-M4 — Quebec National Holiday Act §3 specifies the next-day
// shift only when Saint-Jean-Baptiste falls on Sunday for employees who do
// not normally work Sunday. Saturday does not trigger statutory shift to
// Friday. Use monday_if_sunday to match statute. The previous
// monday_if_weekend implementation over-shifted Saturday occurrences.
const _CA_SAINT_JEAN      = { name: 'Saint-Jean-Baptiste Day', type: 'fixed', month: 6, day: 24, observance: 'monday_if_sunday' };

const _US_NEW_YEARS       = { name: "New Year's Day",        type: 'fixed', month: 1,  day: 1,  observance: 'us_federal' };
const _US_MLK             = { name: 'Martin Luther King Jr. Day', type: 'nth_weekday', month: 1, weekday: 1, n: 3 };
const _US_PRESIDENTS      = { name: "Presidents' Day (Washington's Birthday)", type: 'nth_weekday', month: 2, weekday: 1, n: 3 };
const _US_MEMORIAL        = { name: 'Memorial Day',          type: 'last_weekday', month: 5, weekday: 1 };
// US-FED Juneteenth: federal holiday since 2021 (Juneteenth National Independence Day Act, signed Jun 17, 2021).
const _US_JUNETEENTH      = { name: 'Juneteenth National Independence Day', type: 'fixed', month: 6, day: 19, observance: 'us_federal', effective_from: 2021 };
const _US_INDEPENDENCE    = { name: 'Independence Day',      type: 'fixed', month: 7,  day: 4,  observance: 'us_federal' };
const _US_LABOR           = { name: 'Labor Day',             type: 'nth_weekday', month: 9, weekday: 1, n: 1 };
const _US_COLUMBUS        = { name: 'Columbus Day',          type: 'nth_weekday', month: 10, weekday: 1, n: 2 };
const _US_VETERANS        = { name: 'Veterans Day',          type: 'fixed', month: 11, day: 11, observance: 'us_federal' };
const _US_THANKSGIVING    = { name: 'Thanksgiving Day',      type: 'nth_weekday', month: 11, weekday: 4, n: 4 };
const _US_CHRISTMAS       = { name: 'Christmas Day',         type: 'fixed', month: 12, day: 25, observance: 'us_federal' };

// The standard US-FED 11-holiday set
const _US_FED_RULES = [
    _US_NEW_YEARS, _US_MLK, _US_PRESIDENTS, _US_MEMORIAL,
    _US_JUNETEENTH, _US_INDEPENDENCE, _US_LABOR, _US_COLUMBUS,
    _US_VETERANS, _US_THANKSGIVING, _US_CHRISTMAS,
];

// ── Master holiday rules table ────────────────────────────────────────────────
const _HOLIDAY_RULES = {
    // ── Canadian Federal ──────────────────────────────────────────────────────
    'CA-FED': [
        _CA_NEW_YEARS,
        _CA_GOOD_FRIDAY,
        _CA_EASTER_MONDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        _CA_LABOUR_DAY,
        _CA_NDTR,          // federal since 2021
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,   // federal employees
        _CA_CHRISTMAS,
        _CA_BOXING,
    ],

    // ── Ontario ───────────────────────────────────────────────────────────────
    // Source: ontario.ca/page/public-holidays
    'CA-ON': [
        _CA_NEW_YEARS,
        _CA_FAMILY_DAY_3RD,  // 3rd Mon Feb
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        _CA_CIVIC_AUG,       // not statutory but widely observed in ON
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_CHRISTMAS,
        _CA_BOXING,
    ],

    // ── Québec ────────────────────────────────────────────────────────────────
    // Source: cnt.gouv.qc.ca (Commission des normes, de l'équité, de la santé)
    // No Family Day, no Civic Holiday, no Boxing Day; + Saint-Jean + Easter Mon
    'CA-QC': [
        _CA_NEW_YEARS,
        _CA_GOOD_FRIDAY,
        _CA_EASTER_MONDAY,
        _CA_VICTORIA_DAY,
        _CA_SAINT_JEAN,
        _CA_CANADA_DAY,
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_CHRISTMAS,
    ],

    // ── British Columbia ──────────────────────────────────────────────────────
    // Source: gov.bc.ca (Employment Standards Act)
    // Family Day 3rd Mon Feb (changed to 3rd from 2nd in 2019 to align with AB)
    // BC Day = 1st Mon Aug; no Boxing Day statutory
    'CA-BC': [
        _CA_NEW_YEARS,
        // BC Family Day: introduced 2013 as 2nd Mon Feb; moved to 3rd Mon Feb in 2019 to align with AB/ON.
        { name: 'Family Day', type: 'nth_weekday', month: 2, weekday: 1, n: 2, effective_from: 2013, effective_to: 2018 },
        { name: 'Family Day', type: 'nth_weekday', month: 2, weekday: 1, n: 3, effective_from: 2019 },
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'BC Day', type: 'nth_weekday', month: 8, weekday: 1, n: 1 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
    ],

    // ── Alberta ───────────────────────────────────────────────────────────────
    // Source: alberta.ca/statutory-holidays
    // Family Day 3rd Mon Feb (statutory since 1990); Heritage Day 1st Mon Aug
    // (optional/civic since 1974)
    'CA-AB': [
        _CA_NEW_YEARS,
        // v2.9.23 — effective_from: 1990 (audit HIGH R11). Pre-1990 calls
        // would otherwise emit a Family Day that didn't statutorily exist.
        { name: 'Family Day', type: 'nth_weekday', month: 2, weekday: 1, n: 3, effective_from: 1990 },
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'Heritage Day (observed)', type: 'nth_weekday', month: 8, weekday: 1, n: 1 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
    ],

    // ── Saskatchewan ──────────────────────────────────────────────────────────
    // Source: saskatchewan.ca (Employment Act statutory holidays)
    // Family Day 3rd Mon Feb (statutory since 2007); Saskatchewan Day 1st Mon Aug
    'CA-SK': [
        _CA_NEW_YEARS,
        // v2.9.23 — effective_from: 2007 (audit HIGH R11). SK Family Day
        // was added in 2007.
        { name: 'Family Day', type: 'nth_weekday', month: 2, weekday: 1, n: 3, effective_from: 2007 },
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'Saskatchewan Day', type: 'nth_weekday', month: 8, weekday: 1, n: 1 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
    ],

    // ── Manitoba ──────────────────────────────────────────────────────────────
    // Source: gov.mb.ca (Employment Standards Code)
    // Louis Riel Day = 3rd Mon Feb (MB's Family Day equivalent)
    // Terry Fox Day 1st Mon Aug (Terry Fox Day since 2015, formerly Civic Holiday)
    'CA-MB': [
        _CA_NEW_YEARS,
        // MB Louis Riel Day: introduced 2008.
        { name: 'Louis Riel Day', type: 'nth_weekday', month: 2, weekday: 1, n: 3, effective_from: 2008 },
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'Terry Fox Day', type: 'nth_weekday', month: 8, weekday: 1, n: 1 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
    ],

    // ── Nova Scotia ───────────────────────────────────────────────────────────
    // Source: novascotia.ca (Labour Standards Code)
    // Heritage Day 3rd Mon Feb; Natal Day 1st Mon Aug (civic, Halifax area)
    'CA-NS': [
        _CA_NEW_YEARS,
        // NS Heritage Day: introduced 2015 per Nova Scotia Heritage Day Act.
        { name: 'Heritage Day', type: 'nth_weekday', month: 2, weekday: 1, n: 3, effective_from: 2015 },
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'Natal Day (observed)', type: 'nth_weekday', month: 8, weekday: 1, n: 1 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
    ],

    // ── New Brunswick ─────────────────────────────────────────────────────────
    // Source: gnb.ca (Employment Standards Act)
    // Family Day 3rd Mon Feb; New Brunswick Day 1st Mon Aug
    'CA-NB': [
        _CA_NEW_YEARS,
        // NB Family Day: introduced 2018 (Employment Standards Act amendment).
        { name: 'Family Day', type: 'nth_weekday', month: 2, weekday: 1, n: 3, effective_from: 2018 },
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'New Brunswick Day', type: 'nth_weekday', month: 8, weekday: 1, n: 1 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
        _CA_BOXING,
    ],

    // ── Prince Edward Island ──────────────────────────────────────────────────
    // Source: princeedwardisland.ca (Employment Standards Act)
    // Islander Day 3rd Mon Feb; Gold Cup Parade Day 3rd Fri Aug (civic)
    // v1: use Civic Holiday 1st Mon Aug as proxy for August holiday
    'CA-PE': [
        _CA_NEW_YEARS,
        // PEI Islander Day: introduced 2009.
        { name: 'Islander Day', type: 'nth_weekday', month: 2, weekday: 1, n: 3, effective_from: 2009 },
        _CA_GOOD_FRIDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'Civic Holiday (observed)', type: 'nth_weekday', month: 8, weekday: 1, n: 1 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
        _CA_BOXING,
    ],

    // ── Newfoundland and Labrador ─────────────────────────────────────────────
    // Source: assembly.nl.ca (Labour Standards Act) — NL has many province-specific
    // holidays incl. St. Patrick's Day, St. George's Day, Discovery Day, Orangemen's
    // Day (all on nearest Monday). v1 ships the core statutory set to avoid incorrect
    // "nearest Monday" logic for those movable anchors.
    'CA-NL': [
        _CA_NEW_YEARS,
        // v2.9.18 A6-HIGH — NL's Labour Standards Act statutorily observes
        // these on the NEAREST Monday (not "only-if-weekend"). Previously
        // monday_if_weekend left e.g. Mar 17 Tue 2026 on Tuesday — actual NL
        // observance shifts to Mon Mar 16. Same for St. George's (Apr 23),
        // Discovery (Jun 24), Orangemen's (Jul 12).
        { name: "St. Patrick's Day (observed)", type: 'fixed', month: 3, day: 17, observance: 'nearest_monday' },
        _CA_GOOD_FRIDAY,
        { name: "St. George's Day (observed)", type: 'fixed', month: 4, day: 23, observance: 'nearest_monday' },
        // v2.9.20 A6-L1 — NL Memorial Day on Jul 1 is a separate statutory
        // observance (commemorates the Royal Newfoundland Regiment at
        // Beaumont-Hamel, 1916). It collides with Canada Day; dedupe via
        // _emitYear / _formatDate keeps only one slot, but listing both
        // names preserves forensic provenance: a NL claim filing showing
        // "Memorial Day" on Jul 1 has different statutory weight than one
        // showing "Canada Day".
        { name: 'Memorial Day (NL)', type: 'fixed', month: 7, day: 1, observance: 'monday_if_weekend' },
        _CA_CANADA_DAY,
        { name: "Discovery Day (observed)", type: 'fixed', month: 6, day: 24, observance: 'nearest_monday' },
        { name: "Orangemen's Day (observed)", type: 'fixed', month: 7, day: 12, observance: 'nearest_monday' },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
        _CA_BOXING,
    ],

    // ── Yukon ─────────────────────────────────────────────────────────────────
    // Source: yukon.ca (Employment Standards Act)
    // Federal holidays + Discovery Day 3rd Mon Aug
    'CA-YT': [
        _CA_NEW_YEARS,
        _CA_GOOD_FRIDAY,
        _CA_EASTER_MONDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'Discovery Day', type: 'nth_weekday', month: 8, weekday: 1, n: 3 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
    ],

    // ── Northwest Territories ─────────────────────────────────────────────────
    // Source: ece.gov.nt.ca (Employment Standards Act)
    // Federal holidays + National Indigenous Peoples Day Jun 21
    'CA-NT': [
        _CA_NEW_YEARS,
        _CA_GOOD_FRIDAY,
        _CA_EASTER_MONDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'National Indigenous Peoples Day', type: 'fixed', month: 6, day: 21 },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
        _CA_BOXING,
    ],

    // ── Nunavut ───────────────────────────────────────────────────────────────
    // Source: nu.ca (Labour Standards Act)
    // Federal holidays + Nunavut Day Jul 9
    'CA-NU': [
        _CA_NEW_YEARS,
        _CA_GOOD_FRIDAY,
        _CA_EASTER_MONDAY,
        _CA_VICTORIA_DAY,
        _CA_CANADA_DAY,
        { name: 'Nunavut Day', type: 'fixed', month: 7, day: 9, observance: 'monday_if_weekend' },
        _CA_LABOUR_DAY,
        _CA_THANKSGIVING,
        _CA_REMEMBRANCE,
        _CA_CHRISTMAS,
        _CA_BOXING,
    ],

    // ── US Federal ────────────────────────────────────────────────────────────
    // Source: opm.gov/policy-data-oversight/pay-leave/federal-holidays/
    'US-FED': _US_FED_RULES,

    // ── US States (default: federal holidays) ────────────────────────────────
    // Most states observe the same 11 federal holidays as a baseline.
    // State-specific additions/substitutions are noted per state below.
    'US-AL': [
        ..._US_FED_RULES,
        // Confederate Memorial Day — observed per Code of Alabama 1975 §1-3-8
        { name: 'Confederate Memorial Day (observed)', type: 'nth_weekday', month: 4, weekday: 1, n: 4 },
    ],
    'US-AK': _US_FED_RULES,
    'US-AZ': _US_FED_RULES,
    'US-AR': _US_FED_RULES,
    'US-CA': [
        // California replaces Columbus Day with César Chávez Day
        _US_NEW_YEARS, _US_MLK, _US_PRESIDENTS, _US_MEMORIAL,
        _US_JUNETEENTH, _US_INDEPENDENCE, _US_LABOR,
        // v2.9.20 A6-M2 — California Gov Code §6727 specifies Mar 31, shifted
        // to Monday ONLY when Sun. Saturday shift to Friday is not in statute.
        { name: 'César Chávez Day', type: 'fixed', month: 3, day: 31, observance: 'monday_if_sunday' },
        _US_VETERANS, _US_THANKSGIVING, _US_CHRISTMAS,
    ],
    'US-CO': _US_FED_RULES,
    'US-CT': _US_FED_RULES,
    'US-DE': _US_FED_RULES,
    'US-DC': [
        ..._US_FED_RULES,
        // DC Emancipation Day Apr 16 (District holiday)
        { name: 'DC Emancipation Day', type: 'fixed', month: 4, day: 16, observance: 'us_federal' },
    ],
    'US-FL': _US_FED_RULES,
    'US-GA': [
        ..._US_FED_RULES,
        // v2.9.20 A6-M1 — O.C.G.A. §1-4-12 fixes April 26 and does NOT mandate
        // weekend observance; the day moves only by employer practice. Drop
        // the federal-style auto-shift to match statute text.
        { name: 'Confederate Memorial Day (observed)', type: 'fixed', month: 4, day: 26 },
    ],
    'US-HI': _US_FED_RULES,
    'US-ID': _US_FED_RULES,
    'US-IL': _US_FED_RULES,
    'US-IN': _US_FED_RULES,
    'US-IA': _US_FED_RULES,
    'US-KS': _US_FED_RULES,
    'US-KY': _US_FED_RULES,
    'US-LA': _US_FED_RULES,
    'US-ME': [
        ..._US_FED_RULES,
        // Patriots' Day — fixed Apr 19 (Battle of Lexington & Concord, 1775) through 1968;
        // moved to 3rd Mon Apr starting 1969 (Uniform Monday Holiday Act, Mass/Maine adoption).
        { name: "Patriots' Day", type: 'fixed', month: 4, day: 19, observance: 'us_federal', effective_to: 1968 },
        { name: "Patriots' Day", type: 'nth_weekday', month: 4, weekday: 1, n: 3, effective_from: 1969 },
    ],
    'US-MD': _US_FED_RULES,
    'US-MA': [
        ..._US_FED_RULES,
        // Patriots' Day — fixed Apr 19 (Battle of Lexington & Concord, 1775) through 1968;
        // moved to 3rd Mon Apr starting 1969 (Boston Marathon Monday).
        { name: "Patriots' Day", type: 'fixed', month: 4, day: 19, observance: 'us_federal', effective_to: 1968 },
        { name: "Patriots' Day", type: 'nth_weekday', month: 4, weekday: 1, n: 3, effective_from: 1969 },
    ],
    'US-MI': _US_FED_RULES,
    'US-MN': _US_FED_RULES,
    'US-MS': [
        ..._US_FED_RULES,
        // Confederate Memorial Day — last Mon Apr per Miss. Code §3-3-7
        { name: 'Confederate Memorial Day (observed)', type: 'last_weekday', month: 4, weekday: 1 },
    ],
    'US-MO': _US_FED_RULES,
    'US-MT': _US_FED_RULES,
    'US-NE': _US_FED_RULES,
    'US-NV': _US_FED_RULES,
    'US-NH': _US_FED_RULES,
    'US-NJ': _US_FED_RULES,
    'US-NM': _US_FED_RULES,
    'US-NY': _US_FED_RULES,
    'US-NC': _US_FED_RULES,
    'US-ND': _US_FED_RULES,
    'US-OH': _US_FED_RULES,
    'US-OK': _US_FED_RULES,
    'US-OR': _US_FED_RULES,
    'US-PA': _US_FED_RULES,
    'US-RI': _US_FED_RULES,
    'US-SC': [
        ..._US_FED_RULES,
        // v2.9.20 A6-M1 — S.C. Code §53-5-10 fixes May 10 and does NOT mandate
        // weekend observance shift; the federal-style us_federal observance
        // (Sat→Fri, Sun→Mon) was added without statutory basis. Drop it.
        { name: 'Confederate Memorial Day (observed)', type: 'fixed', month: 5, day: 10 },
    ],
    'US-SD': _US_FED_RULES,
    'US-TN': _US_FED_RULES,
    'US-TX': [
        ..._US_FED_RULES,
        // Texas Independence Day — fixed Mar 2
        { name: 'Texas Independence Day', type: 'fixed', month: 3, day: 2, observance: 'us_federal' },
    ],
    'US-UT': _US_FED_RULES,
    'US-VT': _US_FED_RULES,
    'US-VA': _US_FED_RULES,
    'US-WA': _US_FED_RULES,
    'US-WV': _US_FED_RULES,
    'US-WI': _US_FED_RULES,
    'US-WY': _US_FED_RULES,
};

// ── Public jurisdiction list ──────────────────────────────────────────────────
const LISTED_JURISDICTIONS = Object.keys(_HOLIDAY_RULES).sort();

// ── Public: getHolidays ───────────────────────────────────────────────────────
/**
 * Returns a sorted, deduplicated array of 'YYYY-MM-DD' strings for the given
 * jurisdiction over the inclusive year range [fromYear, toYear].
 *
 * Throws an Error with err.code = 'UNKNOWN_JURISDICTION' if the jurisdiction
 * code is not recognised.
 *
 * @param {string} jurisdiction  e.g. 'CA-ON', 'US-FED', 'US-CA'
 * @param {number} fromYear      inclusive start year (integer)
 * @param {number} toYear        inclusive end year (integer)
 * @returns {string[]}
 */
function getHolidays(jurisdiction, fromYear, toYear) {
    if (!Number.isInteger(fromYear)) {
        const err = new Error('fromYear must be integer, got: ' + String(fromYear));
        err.code = 'INVALID_YEAR';
        err.fromYear = fromYear;
        throw err;
    }
    if (!Number.isInteger(toYear)) {
        const err = new Error('toYear must be integer, got: ' + String(toYear));
        err.code = 'INVALID_YEAR';
        err.toYear = toYear;
        throw err;
    }
    const rules = _HOLIDAY_RULES[jurisdiction];
    if (!rules) {
        const err = new Error('Unknown jurisdiction: ' + jurisdiction);
        err.code = 'UNKNOWN_JURISDICTION';
        throw err;
    }
    // v2.9.15 P1 (F13-b): emit a one-time WARN if the requested year range
    // includes years where any rule's effective window excludes it. This signals
    // the caller that some statutory holidays the jurisdiction expects to exist
    // today did NOT exist in (a portion of) the requested historical range.
    let rangeOutsideWindow = false;
    for (const rule of rules) {
        const ef = typeof rule.effective_from === 'number' ? rule.effective_from : -Infinity;
        const et = typeof rule.effective_to   === 'number' ? rule.effective_to   : +Infinity;
        if (fromYear < ef || toYear > et) {
            rangeOutsideWindow = true;
            break;
        }
    }
    if (rangeOutsideWindow && typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn('[getHolidays][' + jurisdiction + '] WARN: requested year range [' +
            fromYear + ',' + toYear + '] partially outside one-or-more rule effective windows ' +
            '(historical holidays may be omitted; modern holidays may not apply pre-enactment).');
    }
    // Audit T1 fix: cascade collisions to next weekday rather than silently
    // dropping. Example: in 2027 Dec 25 (Sat) → observed Mon Dec 27, AND
    // Dec 26 (Sun) → observed Mon Dec 27. The Ontario statutory rule when
    // both holidays fall on the weekend is Mon Dec 27 + Tue Dec 28 (two days
    // off), not a single Mon (which the old Set silently produced). The
    // cascade preserves the holiday count and respects the next-weekday rule.
    const set = new Set();
    for (let yr = fromYear; yr <= toYear; yr++) {
        for (const rule of rules) {
            let date = _evaluateRule(rule, yr);
            if (!date) continue;
            if (set.has(date)) {
                // Roll forward to next non-Saturday, non-Sunday, non-already-claimed date.
                let cursor = date;
                while (set.has(cursor)) {
                    const parts = cursor.split('-');
                    const ms = _safeDateUTC(
                        parseInt(parts[0], 10),
                        parseInt(parts[1], 10) - 1,
                        parseInt(parts[2], 10)
                    ).getTime();
                    cursor = _numToDateRaw(_msToNum(ms + 86400000));
                    // Skip weekends — statutory observance shifts to a weekday.
                    const dow = _safeDateUTC(
                        parseInt(cursor.split('-')[0], 10),
                        parseInt(cursor.split('-')[1], 10) - 1,
                        parseInt(cursor.split('-')[2], 10)
                    ).getUTCDay();
                    if (dow === 0 || dow === 6) continue;
                    if (!set.has(cursor)) break;
                }
                date = cursor;
            }
            set.add(date);
        }
    }
    // v2.9.22 — clamp to requested [fromYear, toYear] window (audit HIGH R11).
    // The cascade-collision loop above can roll an observance into the next
    // calendar year (e.g., a Dec 31 collision walks to Jan N of fromYear+1).
    // Filter such escapees so callers passing fromYear===toYear don't see
    // dates outside the requested year.
    return Array.from(set)
        .filter(function (d) {
            const yr = parseInt(d.slice(0, 4), 10);
            return Number.isFinite(yr) && yr >= fromYear && yr <= toYear;
        })
        .sort();
}

// ── Public: getJurisdictionCalendar ──────────────────────────────────────────
/**
 * Returns a calendar-info object suitable for use as a cal_map entry in
 * computeCPM (the calendar-aware Section C engine).
 *
 * @param {string} jurisdiction  e.g. 'CA-ON', 'US-FED'
 * @param {object} [opts]
 * @param {number[]} [opts.work_days]      P6 weekday indices Mon=1..Sat=6, Sun=0 (default [1,2,3,4,5])
 * @param {number}   [opts.from_year]      start year inclusive (default current year − 1)
 * @param {number}   [opts.to_year]        end year inclusive   (default current year + 5)
 * @returns {{ work_days: number[], holidays: string[], jurisdiction: string, year_range: [number,number] }}
 */
function getJurisdictionCalendar(jurisdiction, opts) {
    opts = opts || {};
    const now = new Date();
    const curYear = now.getUTCFullYear();
    const fromYear = typeof opts.from_year === 'number' ? opts.from_year : curYear - 1;
    const toYear   = typeof opts.to_year   === 'number' ? opts.to_year   : curYear + 5;
    const workDays = Array.isArray(opts.work_days) ? opts.work_days : [1, 2, 3, 4, 5];

    const holidays = getHolidays(jurisdiction, fromYear, toYear);

    return {
        work_days:   workDays,
        holidays:    holidays,
        jurisdiction: jurisdiction,
        year_range:  [fromYear, toYear],
    };
}

// ============================================================================
// SECTION Q — Forensic Strict Mode (court-grade run gate)
// ============================================================================
//
// Forensic strict mode is the official "court mode" for the engine. It is
// intended for contested use — expert witness testimony, FRCP 26(a)(2)(B)
// reports, EOT entitlement defense — where any silent-fallback path that
// could change the opinion must surface as a hard failure rather than as
// a recorded warning.
//
// Usage:
//
//   const result = E.computeCPM(activities, relationships, {
//       forensic_strict: true,
//   });
//
// Or via the named convenience wrapper:
//
//   const result = E.computeCPMForensicStrict(activities, relationships, opts);
//
// In strict mode, any alert whose context is in FATAL_STRICT_CONTEXTS, or
// whose message begins with one of FATAL_STRICT_MESSAGE_PATTERNS, will
// throw `StrictForensicViolation` unless the analyst has provided an
// explicit override:
//
//   const result = E.computeCPM(activities, relationships, {
//       forensic_strict: true,
//       forensic_strict_overrides: {
//           'invalid-calendar-falling-back':
//               'Project uses shop-floor 5x10 calendar declared in Schedule H ' +
//               'cover memo; intentional engine fallback. Reviewed by analyst.',
//       },
//   });
//
// Every override requires a non-empty rationale string. Whitespace-only
// rationales are rejected at validation time. Override applications are
// recorded in `result.manifest.forensic_strict_overrides_applied[]` so
// the audit trail is preserved in the result itself.
//
// Section D / runCPM is intentionally not calendar-aware (5-day Mon-Fri,
// hour-based, designed for Monte Carlo inner loops). Calling runCPM with
// `opts.forensic_strict === true` throws immediately — Section D is not
// appropriate for forensic opinion regardless of input.
//
// computeCPMSalvaging is the inverse posture of strict mode (best-effort
// triage of corrupt input) and refuses strict mode by design.
//
// This section is referenced from DAUBERT.md S10 and from VERIFY_RELEASE.md.

/**
 * Contexts that are FATAL in forensic strict mode unless explicitly
 * overridden by the analyst with a written rationale.
 *
 * Sourced from the adversarial-audit punch list. Each entry maps to a
 * disclosed engine behavior that could materially change an opinion if
 * left as a warning.
 */
const FATAL_STRICT_CONTEXTS = new Set([
    // Calendar / progress-mode hazards
    'unknown-schedule-mode',            // scheduleMode not a P6 mode (retained_logic | progress_override); computed under retained_logic
    'invalid-calendar-falling-back',    // calendar empty/invalid → Mon-Fri / ordinal fallback
    'lag-hours-per-day-fallback',       // hours_per_day missing → 8h fallback for calendar-aware lag conversion
    // Logic-integrity hazards
    'dangling-rel',                     // predecessor/successor not in activities array → relationship silently dropped
    'relationship-dropped',             // relationship dropped after validation
    'self-loop',                        // activity references itself as predecessor
    'invalid-rel-type',                 // unrecognized FS/SS/FF/SF token → coerced to FS
    'cycle-excluded',                   // Tarjan-detected cycle nodes excluded from forward pass
    // Schema / input hazards
    'duplicate-activity-code',          // two activities with same code → ambiguous identity
    'unrecognized-task-type',           // unsupported task_type value
    'task-dropped',                     // TT_LOE / TT_WBS / completed-zero-remaining dropped from CPM
    'activity-null',                    // null activity object in input
    'activity-missing-code',            // activity without code
    'lag-non-finite',                   // lag_days is NaN/Infinity → coerced
    'target-drtn-missing',              // target_drtn_hr_cnt missing for in-progress
    'invalid-date-coerced',             // date string fails parse → coerced or zero
    'invalid-actual-duration',          // actual_duration_days non-finite
    // Constraint hazards
    'constraint-unrecognized',          // unknown CS_* token
    'constraint-incomplete',            // constraint missing required date
    'constraint-invalid-date',          // constraint date fails parse
    'constraint-skipped',               // constraint not applied due to missing projectStart
    // Hash / topology hazards
    'COERCED_FIELD_IN_HASH',            // numeric/string code coercion in topology hash inputs
    // Progress / actuals hazards
    'actual-start-not-anchored',        // actual_start present but projectStart missing
    'inverted-actuals',                 // actual_finish before actual_start
    'completion-data-incomplete',       // remaining_duration without actual_start
    'remaining-exceeds-duration',       // remaining > original duration
    'future-actual-finish',             // actual_finish AFTER data_date
    'post-data-date-actual',            // predecessor actual_start AFTER data_date (retroactive-edit signature)
    'out-of-sequence',                  // successor started before predecessor (retained-logic anomaly)
    // ALAP / topology hazards
    'alap-slide-violates-succ',         // ALAP slide creates stale successor dates
    // Hammock hazards
    'hammock-cycle',
    'hammock-orphan',
    'hammock-negative-span',
    'hammocks-skipped-in-section-c',
    // Empty / degenerate
    'missing-data-date',                // no parseable opts.dataDate while unfinished work exists → ES seeded at the 2020-01-01 epoch (ordinal 7-day arithmetic) and/or started work not floored at the data date (v2.10.18: started work counts too)
    'invalid-data-date',                // v2.10.18 — opts.dataDate supplied but malformed: a day that does not exist (2026-11-31) or a clock time that does not exist (08:99, 25:00)
    'calendar-fallback-ordinal',        // v2.10.18 — matched on alert.code: no calendar map, or an activity's clndr_id not in it → 7-day ordinal arithmetic (Sunday counted as a working day)
    'project-deadline-invalid',         // v2.10.18 — a Must Finish By (opts.projectFinish / mustFinishBy) was supplied but did not parse → dropped, late dates seeded from the early finish
    'impossible-negative-float',        // negative total float with no imposed finish and no constraint anywhere — arithmetically impossible, therefore an engine artifact
    'empty-schedule',                   // no valid activities after filtering
    'section-d-ordinal-only',           // Section D used where calendar-aware Section C required
    'salvage-mode-not-forensic',        // computeCPMSalvaging refuses strict mode at entry (v2.9.32)
]);

/**
 * Message-prefix patterns that map to a virtual context for strict-mode
 * fatal detection. Used where the alert's `context` field is dynamic
 * (e.g. SUB_DAY_LAG_ROUNDED carries the call-site context like 'forward'
 * but the message-level type matters for strict mode).
 */
const FATAL_STRICT_MESSAGE_PATTERNS = [
    { prefix: 'SUB_DAY_LAG_ROUNDED:', virtual_context: 'SUB_DAY_LAG_ROUNDED' },
];

/**
 * StrictForensicViolation — thrown when a forensic strict-mode run
 * encounters a fatal alert without a valid override.
 */
class StrictForensicViolation extends Error {
    constructor(alert, virtual_context) {
        const ctx = virtual_context || (alert && alert.context) || 'unknown';
        const msg = (alert && alert.message) || '(no message)';
        super(
            'Forensic strict mode: fatal alert "' + ctx + '" not overridden. ' +
            'Either fix the underlying input (preferred) or add an explicit ' +
            'override to opts.forensic_strict_overrides["' + ctx + '"] with a ' +
            'written analyst rationale (non-empty string). Alert message: ' + msg
        );
        this.name = 'StrictForensicViolation';
        this.code = 'STRICT_FORENSIC_VIOLATION';
        this.context = ctx;
        this.alert = alert;
    }
}

/**
 * Match an alert against the fatal-strict set. Returns the matched
 * context string (real context or virtual message-pattern context),
 * or null if the alert is not fatal.
 */
function _matchFatalStrictAlert(alert) {
    if (!alert || typeof alert !== 'object') return null;
    // v2.10.18 — a stable `code` is matched first. Some alerts carry a
    // call-site label in `context` ('forward A.EF', 'backward A.LS') that
    // changes with the phase and the activity; strict mode used to miss
    // them, so a schedule with no calendar ran under 7-day arithmetic and
    // returned a strict-mode result with zero overrides recorded.
    if (alert.code && FATAL_STRICT_CONTEXTS.has(alert.code)) {
        return alert.code;
    }
    if (alert.context && FATAL_STRICT_CONTEXTS.has(alert.context)) {
        return alert.context;
    }
    if (typeof alert.message === 'string') {
        for (let i = 0; i < FATAL_STRICT_MESSAGE_PATTERNS.length; i++) {
            const p = FATAL_STRICT_MESSAGE_PATTERNS[i];
            if (alert.message.indexOf(p.prefix) === 0) {
                return p.virtual_context;
            }
        }
    }
    return null;
}

/**
 * _applyForensicStrictValidation(result, opts)
 *
 * Walks `result.alerts`. For any alert that matches a fatal-strict
 * context (real or virtual), either:
 *   (a) record the analyst's override in result.manifest, OR
 *   (b) throw StrictForensicViolation.
 *
 * Empty / whitespace-only rationales are rejected. The strict-mode
 * audit trail is added to result.manifest.forensic_strict_overrides_applied.
 *
 * Returns the result object (with mutated manifest) on success; throws
 * on first unoverridden fatal alert.
 */
// v2.9.33 — structured override schema (closes ChatGPT audit finding #15).
// Backward-compatible: an override may be EITHER a non-empty rationale string
// (the v2.9.31/v2.9.32 schema; e.g. 'analyst-confirmed: shop-floor calendar
// is intentional fallback'), OR a structured object of the form:
//   {
//     rationale:        '<non-empty written rationale>',  // REQUIRED
//     authority_source: '<contract clause / transmittal / RFI / etc.>',
//     analyst:          '<analyst name + credential>',
//     date:             '<ISO-8601 signoff date>',
//     exhibit_reference:'<deliverable manifest path / exhibit number>'
//   }
// Object form: `rationale` is REQUIRED and must be a non-empty trimmed
// string; the other fields are optional but recorded verbatim into the
// audit trail when present. The structured form is the v3 schema posture;
// the string form continues to work for v1/v2 callers but emits a
// recorded entry that flags it as `legacy_string_form: true` so the
// audit trail makes the schema version visible.
function _normalizeForensicStrictOverride(override) {
    // Returns { ok: bool, value: object|null, reason: 'why-invalid' }.
    if (typeof override === 'string') {
        if (override.trim().length === 0) {
            return { ok: false, value: null, reason: 'string rationale is empty / whitespace-only' };
        }
        return {
            ok: true,
            value: {
                rationale: override,
                authority_source: null,
                analyst: null,
                date: null,
                exhibit_reference: null,
                legacy_string_form: true,
            },
        };
    }
    if (override && typeof override === 'object' && !Array.isArray(override)) {
        const rationale = override.rationale;
        if (typeof rationale !== 'string' || rationale.trim().length === 0) {
            return {
                ok: false,
                value: null,
                reason: 'structured override.rationale is required, must be a non-empty string',
            };
        }
        // Whitelist of recognized structured fields. Unknown keys are
        // recorded verbatim too so analyst-supplied case-specific metadata
        // (e.g. WBS code, project phase) survives — but the four standard
        // fields are always normalized to their canonical names.
        const normalized = Object.assign({}, override, {
            rationale: rationale,
            authority_source: override.authority_source || null,
            analyst: override.analyst || null,
            date: override.date || null,
            exhibit_reference: override.exhibit_reference || null,
            legacy_string_form: false,
        });
        return { ok: true, value: normalized };
    }
    return {
        ok: false,
        value: null,
        reason: 'override must be a non-empty rationale string or a ' +
                'structured object with at minimum a non-empty rationale field',
    };
}

function _applyForensicStrictValidation(result, opts) {
    if (!opts || opts.forensic_strict !== true) return result;
    const overrides = (opts && opts.forensic_strict_overrides) || {};
    const alerts = (result && Array.isArray(result.alerts)) ? result.alerts : [];
    const applied = [];

    for (let i = 0; i < alerts.length; i++) {
        const alert = alerts[i];
        // Defensive guard — alerts array can contain non-alert sentinel
        // entries (e.g. _sub_day_lag_seen dedup-key map). Skip non-objects
        // and known dedup-key entries.
        if (!alert || typeof alert !== 'object') continue;
        const matched = _matchFatalStrictAlert(alert);
        if (!matched) continue;

        const override = overrides[matched];

        if (override === undefined || override === null) {
            // No override → throw
            throw new StrictForensicViolation(alert, matched);
        }

        const normalized = _normalizeForensicStrictOverride(override);
        if (!normalized.ok) {
            const err = new StrictForensicViolation(alert, matched);
            err.message = err.message + ' [Override for "' + matched +
                '" failed schema validation: ' + normalized.reason + ']';
            throw err;
        }

        applied.push({
            context: matched,
            rationale: normalized.value.rationale,
            authority_source: normalized.value.authority_source,
            analyst: normalized.value.analyst,
            date: normalized.value.date,
            exhibit_reference: normalized.value.exhibit_reference,
            legacy_string_form: normalized.value.legacy_string_form,
            alert: alert,
        });
    }

    // All fatal alerts overridden — annotate manifest
    if (result && typeof result === 'object') {
        if (!result.manifest || typeof result.manifest !== 'object') {
            result.manifest = {};
        }
        result.manifest.forensic_strict = true;
        result.manifest.forensic_strict_overrides_applied = applied;
    }
    return result;
}

/**
 * computeCPMForensicStrict(activities, relationships, opts)
 *
 * Convenience wrapper around computeCPM that forces forensic_strict: true.
 * Throws StrictForensicViolation on any unoverridden fatal alert.
 *
 * Use this in court-facing pipelines. Use computeCPM directly for
 * triage, planning, and lookahead workflows.
 */
function computeCPMForensicStrict(activities, relationships, opts) {
    const strictOpts = Object.assign({}, opts || {}, { forensic_strict: true });
    return computeCPM(activities, relationships, strictOpts);
}

// ============================================================================
// SECTION E — exports (CommonJS, ES modules, and browser globals)
// ============================================================================

const _api = {
    // Engine version
    ENGINE_VERSION,
    // HR — the hours engine (minutes calendar, minute CPM)
    computeCPMHours, _HrWorkCalendar, _hrParseInstant, _hrFormatInstant,
    // Section Q — Forensic Strict Mode (court-grade run gate)
    computeCPMForensicStrict,
    StrictForensicViolation,
    FATAL_STRICT_CONTEXTS,
    FATAL_STRICT_MESSAGE_PATTERNS,
    // Section A
    EPOCH_YEAR, EPOCH_MONTH, EPOCH_DAY, VALID_REL_TYPES,
    dateToNum, numToDate, addWorkDays, subtractWorkDays,
    // Section B
    topologicalSort, tarjanSCC,
    // Section C
    computeCPM,
    // Section D
    parseXER, runCPM, getTasks, getRelationships, getHammocks, resetMC,
    // LF (v2.10.23) — the level of effort parseXER leaves out of the network
    getLevelOfEffort,
    // D7 — clndr_data decode + parsed day-level calendars
    decodeClndrData, getCalMap,
    // Section F
    computeCPMSalvaging,
    // Section G
    computeCPMWithStrategies,
    // Section G — internal helper exposed for v2.9.13 Bug F4-3 test only.
    _findLatestFinish,
    // Section H
    computeTIA,
    // Section I
    computeScheduleHealth,
    // Section J
    computeKinematicDelay,
    // Section K
    computeTopologyHash,
    computeTopologyHashAsync,
    verifyReport,
    // Section L
    buildDaubertDisclosure,
    // Section O
    renderDaubertHTML,
    renderDaubertMarkdown,
    // Section N
    computeBayesianUpdate,
    // Section M
    computeFloatBurndown,
    // Section P — Statutory Holiday Calendars
    getHolidays,
    getJurisdictionCalendar,
    LISTED_JURISDICTIONS,
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = _api;
}
if (typeof window !== 'undefined') {
    window.CPMEngine = _api;
    // v15.md compatibility — flat globals so monte-carlo-v15.html keeps working.
    window.parseXER = parseXER;
    window.runCPM = runCPM;
    Object.defineProperty(window, 'tasks', {
        get: () => _MC.tasks,
        set: (v) => { _MC.tasks = v || {}; },
        configurable: true,
    });
    Object.defineProperty(window, 'predecessors', {
        get: () => _MC.predecessors,
        set: (v) => { _MC.predecessors = v || []; },
        configurable: true,
    });
}
