/*
 * Laufwerk Run Engine
 * Training logic shared by the Laufwerk UI and server.
 * Plain JS, no dependencies. Works as a browser global (window.RunEngine) and as CommonJS.
 *
 * Sections:
 *   1. Utils (dates, pace formatting)
 *   2. Performance model (critical speed, race predictions, VDOT)
 *   3. Individual zones (LT1/LT2/CS anchored, not fixed-percentage bands)
 *   4. Load model (rTSS/hrTSS, CTL/ATL/TSB, ACWR, monotony, intensity distribution)
 *   5. History analysis (recovery debt, carry-over fitness, detraining)
 *   6. Workout DSL (parse/format/estimate)
 *   7. Plan helpers (plans themselves are written by the AI)
 *   8. Export: FIT workout encoder, ZWO, ICS, ZIP
 *   9. Import: Strava CSV, Garmin CSV, FIT activity decoder, GPX
 *  10. Readiness from check-ins
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- 1. Utils
  const DAY = 86400000;
  const DOW_DE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function round(x, d = 0) { const f = Math.pow(10, d); return Math.round(x * f) / f; }
  function mean(a) { return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0; }
  function sd(a) { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) * (v - m)))); }

  /** ISO date string (YYYY-MM-DD) in local time */
  function isoDate(d) {
    const x = d instanceof Date ? d : new Date(d);
    const m = String(x.getMonth() + 1).padStart(2, '0');
    const day = String(x.getDate()).padStart(2, '0');
    return `${x.getFullYear()}-${m}-${day}`;
  }
  function parseDate(s) {
    if (s instanceof Date) return new Date(s.getFullYear(), s.getMonth(), s.getDate());
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(s);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function addDays(d, n) { const x = parseDate(d); x.setDate(x.getDate() + n); return x; }
  function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / DAY); }
  /** Monday=0 … Sunday=6 */
  function dowMon(d) { return (parseDate(d).getDay() + 6) % 7; }
  function mondayOf(d) { return addDays(d, -dowMon(d)); }

  /** seconds per km -> "4:35" */
  function fmtPace(secPerKm) {
    if (!isFinite(secPerKm) || secPerKm <= 0) return '–';
    let m = Math.floor(secPerKm / 60), s = Math.round(secPerKm - m * 60);
    if (s === 60) { m += 1; s = 0; }
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  /** seconds -> "1:23:45" or "23:45" */
  function fmtTime(sec) {
    if (!isFinite(sec) || sec <= 0) return '–';
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }
  /** "1:23:45" | "23:45" | "45" (minutes) -> seconds */
  function parseTime(str) {
    if (typeof str === 'number') return str;
    const p = String(str).trim().split(':').map(Number);
    if (p.some(isNaN)) return NaN;
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
    if (p.length === 2) return p[0] * 60 + p[1];
    return p[0] * 60;
  }
  /** Race time for a distance: "2:55" for a marathon means h:mm, not mm:ss (faster than 2:30/km is impossible) */
  function parseRaceTime(str, distance) {
    const t = parseTime(str);
    return String(str).trim().split(':').length === 2 && distance > 0 && t / (distance / 1000) < 150 ? t * 60 : t;
  }
  function paceToSpeed(secPerKm) { return 1000 / secPerKm; }
  function speedToPace(mps) { return 1000 / mps; }

  const DISTANCES = { '5k': 5000, '10k': 10000, 'hm': 21097.5, 'm': 42195 };
  const DIST_LABEL = { 5000: '5 km', 10000: '10 km', 21097.5: 'Halbmarathon', 42195: 'Marathon' };
  function distLabel(m) {
    if (DIST_LABEL[m]) return DIST_LABEL[m];
    if (Math.abs(m - 21097.5) < 200) return 'Halbmarathon';
    if (Math.abs(m - 42195) < 300) return 'Marathon';
    return m >= 1000 ? `${round(m / 1000, 1)} km` : `${m} m`;
  }
  function distClass(m) {
    if (m >= 45000) return 'ultra';
    if (m >= 30000) return 'm';
    if (m >= 15000) return 'hm';
    if (m >= 7500) return '10k';
    return '5k';
  }

  // ------------------------------------------------- 2. Performance model
  /**
   * Critical speed from best efforts using the linear distance–time model
   * d = CS * t + D'. Efforts between ~2 and ~40 min are used for the fit
   * (Jones & Vanhatalo 2017; Smyth & Muniz-Pumares 2020 for marathon relation).
   * With a single effort we fall back to Riegel-projection to a 2nd point.
   */
  function fitCriticalSpeed(efforts) {
    const pts = (efforts || [])
      .filter(e => e && e.distance > 0 && e.time > 0)
      .map(e => ({ d: +e.distance, t: +e.time }))
      .filter(e => e.t >= 120 && e.t <= 3 * 3600);
    if (!pts.length) return null;
    let use = pts.filter(p => p.t <= 40 * 60);
    // Longer efforts only: project the best one down to a ~20 min equivalent via Riegel.
    if (!use.length) {
      const best = pts.slice().sort((a, b) => (b.d / b.t) - (a.d / a.t))[0];
      const d20 = 5000, t20 = best.t * Math.pow(d20 / best.d, 1.06);
      const d40 = 10000, t40 = best.t * Math.pow(d40 / best.d, 1.06);
      use = [{ d: d20, t: t20 }, { d: d40, t: t40 }];
    }
    if (use.length === 1) {
      const p = use[0];
      // project to a second duration with Riegel (1.06) to get a slope
      const d2 = p.t < 15 * 60 ? p.d * 2.2 : p.d / 2.2;
      const t2 = p.t * Math.pow(d2 / p.d, 1.06);
      use = [p, { d: d2, t: t2 }];
    }
    // keep best effort per duration bucket to avoid easy runs dragging the fit
    const n = use.length;
    const mt = mean(use.map(p => p.t)), md = mean(use.map(p => p.d));
    let num = 0, den = 0;
    use.forEach(p => { num += (p.t - mt) * (p.d - md); den += (p.t - mt) * (p.t - mt); });
    let cs = den > 0 ? num / den : md / mt;
    let dPrime = md - cs * mt;
    // physiological sanity: D' typically 100–400 m for runners
    if (!(dPrime > 50 && dPrime < 600)) {
      dPrime = clamp(dPrime, 80, 450);
      cs = mean(use.map(p => (p.d - dPrime) / p.t));
    }
    return { cs, dPrime, n };
  }

  /** Daniels & Gilbert VDOT from a race */
  function vdot(distance, timeSec) {
    const t = timeSec / 60, v = distance / t; // m/min
    const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v;
    const pct = 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
    return vo2 / pct;
  }

  /**
   * Race prediction. Short events (<= ~CS-dominated range) from the CS/D' model,
   * longer events with a fatigue exponent that depends on aerobic durability
   * (weekly volume): high-volume runners hold a larger fraction of CS.
   */
  function predictRace(distance, perf, weeklyKm, efforts) {
    if (!perf) return null;
    const g = (efforts || []).find(e => e.source === 'garmin' && e.distance === distance);
    if (g) return g.time;
    const { cs, dPrime } = perf;
    const t10 = (10000 - dPrime) / cs;
    if (distance <= 10000) return (distance - dPrime) / cs;
    const vol = clamp(weeklyKm || 40, 10, 140);
    const k = 1.08 - 0.03 * clamp((vol - 20) / 80, 0, 1); // 1.08 (low vol) … 1.05 (high vol)
    const model = t10 * Math.pow(distance / 10000, k);
    // A real long effort near the target distance beats extrapolation from short races
    const near = (efforts || []).filter(e => e.distance >= 15000 && Math.abs(Math.log(e.distance / distance)) < Math.log(1.6))
      .map(e => ({ t: e.time * Math.pow(distance / e.distance, k), w: 1 / (0.1 + Math.abs(Math.log(e.distance / distance))) }));
    if (!near.length) return model;
    const tn = near.reduce((s, x) => s + x.t * x.w, 0) / near.reduce((s, x) => s + x.w, 0);
    return 0.7 * Math.min(tn, model * 1.15) + 0.3 * model;
  }

  // ------------------------------------------------------- 3. Zones
  /**
   * Individual zones anchored at physiological thresholds instead of equal
   * %-bands. Anchors:
   *  - CS: heavy/severe boundary (from race data)
   *  - LT2 (≈MLSS) ≈ 0.96·CS
   *  - LT1 as fraction of CS that depends on aerobic development (volume):
   *    0.78 (low volume) … 0.87 (high volume). Lab/field values override.
   *  - vVO2max-ish: speed sustainable ~6 min: CS + D'/360
   * The resulting zone widths are unequal and shift per athlete.
   */
  const ZONE_META = [
    { id: 'Z1', name: 'Regeneration', domain: 'moderat', color: '#7A8FA6', use: 'Auslaufen, Erholungsläufe' },
    { id: 'Z2', name: 'Grundlage', domain: 'moderat', color: '#3E8E7E', use: 'Der Großteil deines Umfangs, unter LT1' },
    { id: 'Z3', name: 'Stetig / Marathon', domain: 'schwer (unten)', color: '#B59A2B', use: 'Marathontempo, lange Tempoläufe' },
    { id: 'Z4', name: 'Schwelle', domain: 'schwer (oben)', color: '#D0782E', use: 'Schwellenintervalle bis CS' },
    { id: 'Z5', name: 'VO₂max', domain: 'schwerst', color: '#C4413A', use: '3–5 min Intervalle über CS' },
    { id: 'Z6', name: 'Speed / anaerob', domain: 'extrem', color: '#8B3A8F', use: 'Sprints, Steigerungen, Hügelsprints' }
  ];

  function lt1Fraction(weeklyKm) {
    return 0.78 + 0.09 * clamp(((weeklyKm || 30) - 20) / 80, 0, 1);
  }

  function computeZones(profile, perf, weeklyKm, hrEstimate) {
    if (!perf) return null;
    // a known threshold pace moves all zones, else a changed threshold would leave the zones and with them the plan as they were
    const cs = profile.lt2Pace ? paceToSpeed(profile.lt2Pace) / 0.96 : perf.cs;
    const lt2 = 0.96 * cs;
    const lt1 = profile.lt1Pace ? paceToSpeed(profile.lt1Pace) : lt1Fraction(weeklyKm) * cs;
    const vmax6 = cs + perf.dPrime / 360;
    const edges = [0, 0.88 * lt1, lt1, (lt1 + lt2) / 2, cs, vmax6, vmax6 * 1.25];
    // HR anchors
    const hr = hrZones(profile, hrEstimate, weeklyKm);
    const zones = ZONE_META.map((z, i) => {
      const lo = edges[i], hi = edges[i + 1];
      return Object.assign({}, z, {
        speedLow: lo, speedHigh: hi,
        paceSlow: lo > 0 ? speedToPace(lo) : null, // slower boundary
        paceFast: speedToPace(hi),
        hrLow: hr ? hr[i][0] : null, hrHigh: hr ? hr[i][1] : null,
        mid: lo > 0 ? speedToPace((lo + hi) / 2) : speedToPace(hi * 0.93)
      });
    });
    return {
      zones,
      anchors: {
        cs, dPrime: perf.dPrime, lt1, lt2, vmax6,
        lt1Pace: speedToPace(lt1), lt2Pace: speedToPace(lt2), csPace: speedToPace(cs),
        lt1Fraction: lt1 / cs, lthr: hr ? hr.lthr : null, lt1hr: hr ? hr.lt1hr : null
      },
      widths: zones.map(z => z.speedHigh - z.speedLow)
    };
  }

  function hrZones(profile, est, weeklyKm) {
    const max = profile.maxHR || null;
    const f = profile.hrZoneFloors; // Garmin's 5 zone floors: used as Z1–Z5, Z6 has no HR
    if (f && f.length === 5 && max) {
      const r = [[f[0], f[1]], [f[1], f[2]], [f[2], f[3]], [f[3], f[4]], [f[4], max], [null, null]];
      r.lthr = profile.lthr || f[3]; r.lt1hr = f[2];
      return r;
    }
    let lthr = profile.lthr || (est && est.lthr) || (max ? Math.round(max * 0.89) : null);
    if (!lthr) return null;
    const vf = clamp(((weeklyKm || 30) - 20) / 80, 0, 1);
    const lt1hr = profile.lt1hr || Math.round(lthr * (0.87 + 0.05 * vf));
    const top = max || Math.round(lthr / 0.89);
    const csHr = Math.round(lthr + (top - lthr) * 0.25);
    const r = [
      [Math.round(lt1hr * 0.85), Math.round(lt1hr * 0.93)],
      [Math.round(lt1hr * 0.93), lt1hr],
      [lt1hr, Math.round((lt1hr + lthr) / 2)],
      [Math.round((lt1hr + lthr) / 2), csHr],
      [csHr, top],
      [null, null] // HR is not meaningful for sprints
    ];
    r.lthr = lthr; r.lt1hr = lt1hr;
    return r;
  }

  /** Estimate LTHR from activities: hardest 20–70 min continuous efforts with HR */
  function estimateLTHR(activities, perf) {
    if (!perf) return null;
    const cands = activities.filter(a => a.hr && a.duration >= 20 * 60 && a.duration <= 70 * 60 && a.distance > 0)
      .map(a => ({ a, rel: (a.distance / a.duration) / perf.cs }))
      .filter(x => x.rel >= 0.93)
      .sort((x, y) => y.rel - x.rel).slice(0, 3);
    if (!cands.length) return null;
    const vals = cands.map(({ a }) => a.duration < 40 * 60 ? a.hr * 0.98 : a.hr);
    return { lthr: Math.round(mean(vals)), n: vals.length };
  }

  function zoneOfSpeed(zones, v) {
    if (!zones) return null;
    for (let i = zones.zones.length - 1; i >= 0; i--) if (v >= zones.zones[i].speedLow) return i;
    return 0;
  }

  // ------------------------------------------------------- 4. Load model
  /**
   * Training stress for one activity. Pace based (rTSS-like, relative to LT2)
   * with HR fallback (hrTSS). Non-running activities get a reduced weight.
   */
  function activityLoad(a, zones, profile) {
    const hrs = (a.duration || 0) / 3600;
    if (!hrs) return 0;
    let IF = null;
    if (a.sport === 'run' && a.distance > 0 && zones) {
      IF = (a.distance / a.duration) / zones.anchors.lt2;
    } else if (a.hr && zones && zones.anchors.lthr) {
      const rest = profile.restHR || 50;
      IF = (a.hr - rest) / (zones.anchors.lthr - rest);
    }
    if (IF == null) IF = a.sport === 'run' ? 0.75 : 0.6;
    IF = clamp(IF, 0.4, 1.3);
    let load = hrs * IF * IF * 100;
    if (a.sport !== 'run') load *= a.sport === 'bike' ? 0.6 : 0.5;
    return load;
  }

  /** Daily series of load + CTL (42d) / ATL (7d) / TSB and derived metrics */
  function loadSeries(activities, zones, profile, today, days = 180) {
    const end = parseDate(today || new Date());
    const start = addDays(end, -days - 60); // warm-up for EWMA
    const n = daysBetween(start, end) + 1;
    const daily = new Array(n).fill(0);
    const km = new Array(n).fill(0);
    activities.forEach(a => {
      const i = daysBetween(start, a.date);
      if (i < 0 || i >= n) return;
      daily[i] += a.load != null ? a.load : activityLoad(a, zones, profile);
      if (a.sport === 'run') km[i] += (a.distance || 0) / 1000;
    });
    const kc = 1 - Math.exp(-1 / 42), ka = 1 - Math.exp(-1 / 7);
    let ctl = 0, atl = 0;
    const out = [];
    for (let i = 0; i < n; i++) {
      const tsb = ctl - atl; // form = yesterday's fitness − yesterday's fatigue
      ctl += (daily[i] - ctl) * kc;
      atl += (daily[i] - atl) * ka;
      if (i >= n - days) out.push({ date: isoDate(addDays(start, i)), load: daily[i], km: km[i], ctl, atl, tsb });
    }
    return out;
  }

  function summaryMetrics(series) {
    if (!series.length) return {};
    const last = series[series.length - 1];
    const l7 = series.slice(-7).map(d => d.load), l28 = series.slice(-28).map(d => d.load);
    const acute = mean(l7), chronic = mean(l28);
    const monotony = sd(l7) > 0 ? mean(l7) / sd(l7) : 0;
    const km7 = series.slice(-7).reduce((s, d) => s + d.km, 0);
    const km28 = series.slice(-28).reduce((s, d) => s + d.km, 0);
    const km84 = series.slice(-84).reduce((s, d) => s + d.km, 0);
    return {
      ctl: last.ctl, atl: last.atl, tsb: last.tsb,
      acwr: chronic > 0 ? acute / chronic : null,
      monotony, strain: l7.reduce((s, v) => s + v, 0) * monotony,
      km7, kmWeekAvg4: km28 / 4, kmWeekAvg12: km84 / 12
    };
  }

  /** Weekly aggregates (Mon–Sun) */
  function weeklySeries(activities, today, weeks = 16) {
    const thisMon = mondayOf(today || new Date());
    const out = [];
    for (let w = weeks - 1; w >= 0; w--) {
      const s = addDays(thisMon, -7 * w), e = addDays(s, 7);
      const acts = activities.filter(a => { const d = parseDate(a.date); return d >= s && d < e; });
      const runs = acts.filter(a => a.sport === 'run');
      out.push({
        week: isoDate(s),
        km: runs.reduce((x, a) => x + a.distance / 1000, 0),
        hours: acts.reduce((x, a) => x + a.duration / 3600, 0),
        runs: runs.length,
        longest: runs.reduce((x, a) => Math.max(x, a.distance / 1000), 0)
      });
    }
    return out;
  }

  /** Share of running time per zone (by average pace — an approximation without streams) */
  function intensityDistribution(activities, zones, today, days = 28) {
    const from = addDays(today || new Date(), -days);
    const buckets = [0, 0, 0, 0, 0, 0];
    activities.filter(a => a.sport === 'run' && parseDate(a.date) >= from && a.distance > 0).forEach(a => {
      if (a.laps && a.laps.length) {
        a.laps.forEach(l => { if (l.distance > 0 && l.duration > 0) buckets[zoneOfSpeed(zones, l.distance / l.duration)] += l.duration; });
      } else {
        buckets[zoneOfSpeed(zones, a.distance / a.duration)] += a.duration;
      }
    });
    const tot = buckets.reduce((s, v) => s + v, 0) || 1;
    const low = (buckets[0] + buckets[1]) / tot, mid = buckets[2] / tot, high = (buckets[3] + buckets[4] + buckets[5]) / tot;
    return { buckets, share: buckets.map(b => b / tot), low, mid, high, totalSec: tot };
  }

  // ------------------------------------------------ 5. History analysis
  /** Recovery days after a race by distance class (full effort). Literature/coach consensus ranges. */
  const RECOVERY_DAYS = { '5k': 4, '10k': 7, 'hm': 12, 'm': 24, 'ultra': 35 };
  const RACE_NAME_RX = /(marathon|halbmarathon|wettkampf|\brace\b|rennen|parkrun|volkslauf|stadtlauf|citylauf|\bhm\b|\bpb\b|\bpr\b|\b(5|10|21|42) ?k\b)/i;

  function detectRaces(activities, perf) {
    return activities.filter(a => a.sport === 'run' && a.distance >= 3000).filter(a => {
      if (a.race) return true;
      const v = a.distance / a.duration;
      const fast = perf ? v >= (a.distance >= 30000 ? 0.78 : a.distance >= 15000 ? 0.86 : 0.92) * perf.cs : false;
      if (a.distance >= 40000 && (fast || RACE_NAME_RX.test(a.name || ''))) return true;
      return RACE_NAME_RX.test(a.name || '') && (fast || !perf);
    }).map(a => ({ date: isoDate(a.date), distance: a.distance, time: a.duration, name: a.name || distLabel(a.distance), source: 'activity' }));
  }

  /**
   * Looks at recent history and decides what the next plan must respect:
   *  - recovery debt after a race (reverse taper before any structured work)
   *  - carry-over fitness from a recently finished block (shorter/no base phase)
   *  - detraining after long gaps (longer base, lower start volume)
   */
  function analyzeHistory(activities, profile, perf, today, zones) {
    today = parseDate(today || new Date());
    const hist = (profile.history || []).map(h => Object.assign({ source: 'manual' }, h));
    const races = detectRaces(activities, perf).concat(hist.filter(h => h.kind === 'race' || h.kind === 'plan'))
      .filter(r => parseDate(r.date) <= today)
      .sort((a, b) => parseDate(b.date) - parseDate(a.date));
    const series = loadSeries(activities, zones || null, profile, today, 120);
    const ctl = series.length ? series[series.length - 1].ctl : 0;
    const peakCtl90 = series.slice(-90).reduce((m, d) => Math.max(m, d.ctl), 0);
    const runs = activities.filter(a => a.sport === 'run').sort((a, b) => parseDate(a.date) - parseDate(b.date));
    const lastRun = runs.length ? runs[runs.length - 1] : null;
    const gapDays = lastRun ? daysBetween(lastRun.date, today) : null;
    // longest gap in last 42 days
    let longestGap42 = 0, prev = addDays(today, -42);
    runs.filter(r => parseDate(r.date) >= addDays(today, -42)).forEach(r => { longestGap42 = Math.max(longestGap42, daysBetween(prev, r.date) - 1); prev = parseDate(r.date); });
    longestGap42 = Math.max(longestGap42, gapDays != null ? Math.min(gapDays, 42) : 42);
    const w = weeklySeries(activities, today, 12);
    const avg4 = mean(w.slice(-4).map(x => x.km)), avg12 = mean(w.map(x => x.km));
    const notes = [];
    let lastRace = null, daysSinceRace = null, recoveryDaysNeeded = 0, recoveryRemaining = 0;
    // most significant recent race: the one leaving the largest remaining recovery debt
    races.slice(0, 6).forEach(r => {
      const ds = daysBetween(r.date, today);
      const need = RECOVERY_DAYS[distClass(r.distance)] * (r.kind === 'plan' || r.source !== 'activity' || !perf ? 1 : clamp((r.distance / r.time) / (perf.cs * (r.distance >= 30000 ? 0.84 : 0.95)), 0.6, 1));
      const rem = Math.max(0, Math.round(need - ds));
      if (!lastRace || rem > recoveryRemaining) { lastRace = r; daysSinceRace = ds; recoveryDaysNeeded = Math.round(need); recoveryRemaining = rem; }
    });
    if (lastRace && recoveryRemaining > 0) {
      notes.push({ level: 'warn', text: `${distLabel(lastRace.distance)} vor ${daysSinceRace} Tagen: noch ca. ${recoveryRemaining} Tage Regeneration nötig. Der Plan startet mit einem umgekehrten Taper ohne intensive Einheiten.` });
    } else if (lastRace && daysSinceRace <= 70) {
      notes.push({ level: 'info', text: `Letzter Wettkampf: ${distLabel(lastRace.distance)} vor ${daysSinceRace} Tagen. Regeneration ist abgeschlossen.` });
    }
    // a "block" = race ≥ 10k or completed plan in the last 10 weeks with meaningful fitness still present
    const recentBlock = races.find(r => daysBetween(r.date, today) <= 70 && (r.kind === 'plan' || r.distance >= 10000)) || null;
    const ctlRetention = peakCtl90 > 0 ? ctl / peakCtl90 : 0;
    const detrained = (longestGap42 >= 14 && recoveryRemaining === 0) || (avg12 > 0 && avg4 < 0.5 * avg12 && (!lastRace || daysSinceRace > 28));
    if (recentBlock && !detrained) notes.push({ level: 'info', text: `Frischer Trainingsblock (${distLabel(recentBlock.distance)}, ${recentBlock.date}): Die aerobe Basis ist noch da, die Grundlagenphase wird verkürzt.` });
    if (detrained) notes.push({ level: 'warn', text: `Längere Pause oder deutlich weniger Umfang (${round(avg4)} km/Woche zuletzt vs. ${round(avg12)} im 12-Wochen-Schnitt). Die Grundlagenphase wird verlängert und der Umfang startet niedriger.` });
    if (!runs.length && !hist.length) notes.push({ level: 'info', text: 'Keine Trainingsdaten vorhanden. Der Plan basiert nur auf deinen Profilangaben.' });
    return {
      today: isoDate(today), lastRace, daysSinceRace, recoveryDaysNeeded, recoveryRemaining,
      recentBlock, ctl, peakCtl90, ctlRetention, gapDays, longestGap42, detrained,
      kmWeekAvg4: avg4, kmWeekAvg12: avg12,
      runsPerWeek8: runs.filter(r => parseDate(r.date) > addDays(today, -56)).length / 8,
      preRaceKm: lastRace ? preRaceVolume(activities, lastRace.date) : avg12,
      notes
    };
  }

  function preRaceVolume(activities, raceDate) {
    const end = addDays(raceDate, -14), start = addDays(end, -42);
    const km = activities.filter(a => a.sport === 'run' && parseDate(a.date) >= start && parseDate(a.date) < end).reduce((s, a) => s + a.distance / 1000, 0);
    return km / 6;
  }

  // ------------------------------------------------ 6. Workout DSL
  /*
   * Compact, human-writable workout notation used by the planner, the AI coach and exports:
   *   "WU 15min Z2; 5x(1000m Z5, 2min Z1); CD 10min Z1"
   *   "RUN 18km Z2; 6km RP"        RP = goal race pace
   *   "RUN 40min 5:10-5:30"        explicit pace range (min/km)
   *   "WU 10min Z2; 3x(8min Z4, 2min Z1); RUN lap Z1"   lap = until lap button
   */
  const LABEL_INTENSITY = { WU: 'warmup', EIN: 'warmup', CD: 'cooldown', AUS: 'cooldown', REC: 'recovery', RUN: 'active', LAUF: 'active' };

  function splitTop(str, sep) {
    const out = []; let depth = 0, cur = '';
    for (const ch of str) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out.map(s => s.trim()).filter(Boolean);
  }

  function parseDuration(tok) {
    tok = tok.toLowerCase().replace(',', '.');
    if (tok === 'lap' || tok === 'open' || tok === 'offen') return { type: 'open', value: 0 };
    let m = /^(\d+):(\d{2})(min)?$/.exec(tok);
    if (m) return { type: 'time', value: +m[1] * 60 + +m[2] };
    m = /^(\d+(?:\.\d+)?)(km|m|min|s|sek|h)$/.exec(tok);
    if (!m) return null;
    const v = parseFloat(m[1]);
    switch (m[2]) {
      case 'km': return { type: 'distance', value: v * 1000 };
      case 'm': return { type: 'distance', value: v };
      case 'min': return { type: 'time', value: v * 60 };
      case 's': case 'sek': return { type: 'time', value: v };
      case 'h': return { type: 'time', value: v * 3600 };
    }
    return null;
  }

  function parseTarget(tok) {
    if (!tok) return null;
    const t = tok.replace(/\/km$/i, '');
    let m = /^Z([1-6])$/i.exec(t);
    if (m) return { type: 'zone', zone: +m[1] };
    if (/^(RP|WK|RACE)$/i.test(t)) return { type: 'rp' };
    m = /^(\d+:\d{2})(?:-(\d+:\d{2}))?$/.exec(t);
    if (m) {
      const a = parseTime(m[1]), b = m[2] ? parseTime(m[2]) : a;
      return { type: 'pace', paceFast: Math.min(a, b), paceSlow: Math.max(a, b) };
    }
    m = /^HR(\d+)-(\d+)$/i.exec(t);
    if (m) return { type: 'hr', low: +m[1], high: +m[2] };
    return null;
  }

  function parseStep(seg, ctx) {
    const toks = seg.trim().split(/\s+/);
    let intensity = null, i = 0;
    if (LABEL_INTENSITY[toks[0].toUpperCase()]) { intensity = LABEL_INTENSITY[toks[0].toUpperCase()]; i = 1; }
    const dur = parseDuration(toks[i] || '');
    if (!dur) throw new Error(`Unbekannte Dauer in "${seg}"`);
    const target = parseTarget(toks[i + 1]) || { type: 'zone', zone: intensity === 'recovery' || intensity === 'cooldown' ? 1 : 2 };
    if (!intensity) {
      if (ctx.inRepeat && ctx.pos > 0 && target.type === 'zone' && target.zone <= 2) intensity = 'recovery';
      else intensity = 'active';
    }
    return { kind: 'step', intensity, dur, target };
  }

  function parseWorkout(dsl) {
    const segs = splitTop(String(dsl || ''), ';');
    return segs.map(seg => {
      const m = /^(\d+)\s*[x×]\s*\((.*)\)$/i.exec(seg);
      if (m) {
        const inner = splitTop(m[2], ',');
        return { kind: 'repeat', count: +m[1], steps: inner.map((s, pos) => parseStep(s, { inRepeat: true, pos })) };
      }
      return parseStep(seg, { inRepeat: false, pos: 0 });
    });
  }

  /** Half marathon (HMT) and marathon pace (MT) in s/km that match the goal: equal performance after Riegel */
  function racePaces(distance, rpPace) {
    const at = d => rpPace * Math.pow(d / distance, 0.06);
    return { HMT: at(21097.5), MT: at(42195) };
  }
  /** Writes HMT and MT out as pace ranges, so that watch, exports and estimates need not know them; the goal's own pace becomes RP */
  function expandPaces(dsl, distance, rpPace) {
    const p = racePaces(distance, rpPace);
    return String(dsl || '').replace(/\b(HMT|MT)\b/gi, (_, k) => { k = k.toUpperCase(); return Math.abs(p[k] - rpPace) < 0.5 ? 'RP' : fmtPace(p[k] * 0.985) + '-' + fmtPace(p[k] * 1.015); });
  }

  function validateDsl(dsl) {
    try { const s = parseWorkout(dsl); return s.length ? null : 'Leeres Workout'; } catch (e) { return e.message; }
  }

  /** Resolve a target to a pace range [fast, slow] in s/km */
  function resolveTarget(target, zones, rpPace) {
    if (!target || !zones) return null;
    if (target.type === 'pace') return { fast: target.paceFast, slow: target.paceSlow };
    if (target.type === 'rp' && rpPace) return { fast: rpPace * 0.985, slow: rpPace * 1.015 };
    if (target.type === 'zone') {
      const z = zones.zones[target.zone - 1];
      const slowSpeed = z.speedLow > 0 ? z.speedLow : z.speedHigh * 0.85;
      let fastSpeed = z.speedHigh;
      if (target.zone === 6) fastSpeed = z.speedLow * 1.12; // don't prescribe all-out
      return { fast: speedToPace(fastSpeed), slow: speedToPace(slowSpeed), zone: target.zone };
    }
    return null;
  }

  function flatten(steps) {
    const out = [];
    steps.forEach(s => { if (s.kind === 'repeat') { for (let k = 0; k < s.count; k++) s.steps.forEach(x => out.push(x)); } else out.push(s); });
    return out;
  }

  /** Duration, distance and load estimate of a workout */
  function estimateWorkout(dsl, zones, rpPace) {
    let steps; try { steps = parseWorkout(dsl); } catch (e) { return { durationSec: 0, distanceM: 0, load: 0, error: e.message }; }
    let T = 0, D = 0, L = 0;
    flatten(steps).forEach(s => {
      const r = resolveTarget(s.target, zones, rpPace);
      const pace = r ? (r.fast + r.slow) / 2 : 360;
      let t, d;
      if (s.dur.type === 'time') { t = s.dur.value; d = t / pace * 1000; }
      else if (s.dur.type === 'distance') { d = s.dur.value; t = d / 1000 * pace; }
      else { t = 300; d = t / pace * 1000; }
      T += t; D += d;
      const IF = zones ? clamp((1000 / pace) / zones.anchors.lt2, 0.4, 1.3) : 0.75;
      L += t / 3600 * IF * IF * 100;
    });
    return { durationSec: T, distanceM: D, load: L };
  }

  function fmtDur(d) {
    if (d.type === 'open') return 'bis Lap-Taste';
    if (d.type === 'distance') return d.value >= 1000 ? `${round(d.value / 1000, 2).toString().replace('.', ',')} km` : `${Math.round(d.value)} m`;
    const v = d.value;
    if (v < 120 && v % 60 !== 0) return `${v} s`;
    if (v % 60 === 0) return `${v / 60} min`;
    return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')} min`;
  }
  const INT_DE = { warmup: 'Einlaufen', cooldown: 'Auslaufen', recovery: 'Trabpause', active: 'Laufen' };

  function fmtTargetText(t, zones, rpPace) {
    const r = resolveTarget(t, zones, rpPace);
    const name = t.type === 'zone' ? `Z${t.zone}` : t.type === 'rp' ? 'Renntempo' : t.type === 'hr' ? `HF ${t.low}–${t.high}` : 'Pace';
    if (!r) return name;
    return `${name} (${fmtPace(r.fast)}–${fmtPace(r.slow)}/km)`;
  }

  /** Human readable lines (for notes, calendar descriptions, UI) */
  function describeWorkout(dsl, zones, rpPace) {
    let steps; try { steps = parseWorkout(dsl); } catch (e) { return [dsl]; }
    const line = s => `${INT_DE[s.intensity]} ${fmtDur(s.dur)} · ${fmtTargetText(s.target, zones, rpPace)}`;
    return steps.map(s => s.kind === 'repeat' ? `${s.count}× [ ${s.steps.map(line).join(' | ')} ]` : line(s));
  }

  // ------------------------------------- 7. Plan helpers (plans are written by the AI)
  const PHASE_LABEL = { recovery: 'Regeneration', base: 'Grundlage', build: 'Aufbau', specific: 'Wettkampfspezifisch', taper: 'Tapering' };

  function annotatePlan(plan, zones) {
    plan.weeks.forEach(w => {
      let km = 0, sec = 0, load = 0;
      w.days.forEach(d => {
        const e = estimateWorkout(d.dsl, zones, plan.rpPace);
        d.estKm = round(e.distanceM / 1000, 1); d.estMin = Math.round(e.durationSec / 60); d.estLoad = Math.round(e.load);
        d.error = e.error || null;
        km += e.distanceM / 1000; sec += e.durationSec; load += e.load;
      });
      w.estKm = round(km, 1); w.estHours = round(sec / 3600, 1); w.estLoad = Math.round(load);
    });
    return plan;
  }

  function planDayByDate(plan, date) {
    if (!plan) return null;
    const iso = isoDate(date);
    for (const w of plan.weeks) for (const d of w.days) if (d.date === iso) return { week: w, day: d };
    return null;
  }

  // --------------------------------------------------------- 8. Export
  const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z in unix seconds
  const FIT_CRC_TABLE = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
  function fitCrc(bytes, start = 0, end = bytes.length, crc = 0) {
    for (let i = start; i < end; i++) {
      const b = bytes[i];
      let tmp = FIT_CRC_TABLE[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ tmp ^ FIT_CRC_TABLE[b & 0xF];
      tmp = FIT_CRC_TABLE[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ tmp ^ FIT_CRC_TABLE[(b >> 4) & 0xF];
    }
    return crc;
  }
  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    return Uint8Array.from(Buffer.from(str, 'utf8'));
  }
  function asciiName(s) {
    return String(s).replace(/[ä]/g, 'ae').replace(/[ö]/g, 'oe').replace(/[ü]/g, 'ue').replace(/[Ä]/g, 'Ae').replace(/[Ö]/g, 'Oe').replace(/[Ü]/g, 'Ue').replace(/ß/g, 'ss').replace(/₂/g, '2').replace(/[^\x20-\x7E]/g, '');
  }

  function FitWriter() { this.b = []; }
  FitWriter.prototype.u8 = function (v) { this.b.push(v & 0xFF); };
  FitWriter.prototype.u16 = function (v) { this.u8(v); this.u8(v >>> 8); };
  FitWriter.prototype.u32 = function (v) { this.u16(v & 0xFFFF); this.u16((v >>> 16) & 0xFFFF); };
  FitWriter.prototype.str = function (s, n) {
    const e = utf8(asciiName(s)); for (let i = 0; i < n; i++) this.u8(i < Math.min(e.length, n - 1) ? e[i] : 0);
  };
  // field: [num, size, baseType]
  FitWriter.prototype.def = function (local, global, fields) {
    this.u8(0x40 | local); this.u8(0); this.u8(0); this.u16(global); this.u8(fields.length);
    fields.forEach(f => { this.u8(f[0]); this.u8(f[1]); this.u8(f[2]); });
  };

  const FIT_T = { enum: 0x00, uint8: 0x02, uint16: 0x84, uint32: 0x86, string: 0x07, uint32z: 0x8C };
  const FIT_INTENSITY = { active: 0, recovery: 1, warmup: 2, cooldown: 3 };

  /** Build FIT workout steps (with repeat steps) from DSL */
  function fitSteps(dsl, zones, rpPace) {
    const out = [];
    const one = s => {
      const r = resolveTarget(s.target, zones, rpPace);
      const st = {
        name: { warmup: 'Einlaufen', cooldown: 'Auslaufen', recovery: 'Trabpause', active: s.target.type === 'rp' ? 'Renntempo' : 'Laufen' }[s.intensity],
        durationType: s.dur.type === 'time' ? 0 : s.dur.type === 'distance' ? 1 : 5,
        durationValue: s.dur.type === 'time' ? Math.round(s.dur.value * 1000) : s.dur.type === 'distance' ? Math.round(s.dur.value * 100) : 0,
        targetType: 2, targetValue: 0, low: 0xFFFFFFFF, high: 0xFFFFFFFF,
        intensity: FIT_INTENSITY[s.intensity],
        notes: s.target.type === 'zone' ? `Z${s.target.zone}${r ? ' ' + fmtPace(r.fast) + '-' + fmtPace(r.slow) + '/km' : ''}` : (r ? `${fmtPace(r.fast)}-${fmtPace(r.slow)}/km` : '')
      };
      if (s.target.type === 'hr') { st.targetType = 1; st.low = s.target.low + 100; st.high = s.target.high + 100; }
      else if (r && !(s.intensity === 'recovery' && s.target.type === 'zone' && s.target.zone === 1)) {
        st.targetType = 0; st.low = Math.round(1000 / r.slow * 1000); st.high = Math.round(1000 / r.fast * 1000);
      }
      return st;
    };
    parseWorkout(dsl).forEach(s => {
      if (s.kind === 'repeat' && s.count > 1) {
        const from = out.length;
        s.steps.forEach(x => out.push(one(x)));
        out.push({ repeat: true, name: '', durationType: 6, durationValue: from, targetType: 0xFF, targetValue: s.count, low: 0xFFFFFFFF, high: 0xFFFFFFFF, intensity: 0xFF, notes: '' });
      } else if (s.kind === 'repeat') s.steps.forEach(x => out.push(one(x)));
      else out.push(one(s));
    });
    return out;
  }

  /** Encode one planned workout as a FIT workout file (Garmin/COROS compatible) */
  function encodeFitWorkout(day, zones, rpPace, opts = {}) {
    const steps = fitSteps(day.dsl, zones, rpPace);
    const w = new FitWriter();
    const now = Math.floor((opts.now || Date.now()) / 1000) - FIT_EPOCH;
    w.def(0, 0, [[0, 1, FIT_T.enum], [1, 2, FIT_T.uint16], [2, 2, FIT_T.uint16], [3, 4, FIT_T.uint32z], [4, 4, FIT_T.uint32]]);
    w.u8(0); w.u8(5); w.u16(255); w.u16(0); w.u32((opts.serial || (now & 0x7FFFFFFF)) >>> 0 || 1); w.u32(now >>> 0);
    w.def(1, 26, [[4, 1, FIT_T.enum], [6, 2, FIT_T.uint16], [8, 24, FIT_T.string]]);
    w.u8(1); w.u8(1); w.u16(steps.length); w.str(opts.name || day.title || 'Laufwerk', 24);
    w.def(2, 27, [[254, 2, FIT_T.uint16], [0, 16, FIT_T.string], [1, 1, FIT_T.enum], [2, 4, FIT_T.uint32], [3, 1, FIT_T.enum], [4, 4, FIT_T.uint32], [5, 4, FIT_T.uint32], [6, 4, FIT_T.uint32], [7, 1, FIT_T.enum], [8, 32, FIT_T.string]]);
    steps.forEach((s, i) => {
      w.u8(2); w.u16(i); w.str(s.name, 16); w.u8(s.durationType); w.u32(s.durationValue >>> 0); w.u8(s.targetType);
      w.u32(s.targetValue >>> 0); w.u32(s.low >>> 0); w.u32(s.high >>> 0); w.u8(s.intensity); w.str(s.notes || '', 32);
    });
    const data = w.b;
    const hdr = [14, 0x10, 0x5C, 0x08, 0, 0, 0, 0, 0x2E, 0x46, 0x49, 0x54, 0, 0]; // proto 1.0, profile 21.40
    const size = data.length;
    hdr[4] = size & 0xFF; hdr[5] = (size >> 8) & 0xFF; hdr[6] = (size >> 16) & 0xFF; hdr[7] = (size >>> 24) & 0xFF;
    const hc = fitCrc(hdr, 0, 12); hdr[12] = hc & 0xFF; hdr[13] = hc >> 8;
    const all = new Uint8Array(14 + size + 2);
    all.set(hdr, 0); all.set(data, 14);
    const c = fitCrc(all, 0, 14 + size); all[14 + size] = c & 0xFF; all[15 + size] = c >> 8;
    return all;
  }

  function xmlEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /**
   * ZWO (Zwift workout XML, sportType=run). TrainingPeaks imports .zwo into the
   * workout library; intensities are fractions of threshold pace (speed), so set
   * your TrainingPeaks threshold pace to LT2 from the dashboard.
   */
  function encodeZwo(day, zones, rpPace) {
    const lt2 = zones.anchors.lt2;
    const frac = s => { const r = resolveTarget(s.target, zones, rpPace); return r ? round((1000 / ((r.fast + r.slow) / 2)) / lt2, 3) : 0.7; };
    const secs = s => {
      if (s.dur.type === 'time') return Math.round(s.dur.value);
      const r = resolveTarget(s.target, zones, rpPace); const p = r ? (r.fast + r.slow) / 2 : 360;
      return s.dur.type === 'distance' ? Math.round(s.dur.value / 1000 * p) : 300;
    };
    const el = s => {
      const tag = s.intensity === 'warmup' ? 'Warmup' : s.intensity === 'cooldown' ? 'Cooldown' : 'SteadyState';
      const f = frac(s);
      return tag === 'SteadyState' ? `    <SteadyState Duration="${secs(s)}" Power="${f}"/>` : `    <${tag} Duration="${secs(s)}" PowerLow="${f}" PowerHigh="${f}"/>`;
    };
    const body = [];
    parseWorkout(day.dsl).forEach(s => {
      if (s.kind === 'repeat' && s.steps.length === 2) {
        const [on, off] = s.steps;
        body.push(`    <IntervalsT Repeat="${s.count}" OnDuration="${secs(on)}" OffDuration="${secs(off)}" OnPower="${frac(on)}" OffPower="${frac(off)}"/>`);
      } else if (s.kind === 'repeat') { for (let k = 0; k < s.count; k++) s.steps.forEach(x => body.push(el(x))); }
      else body.push(el(s));
    });
    const desc = describeWorkout(day.dsl, zones, rpPace).join('\n') + (day.notes ? '\n' + day.notes : '');
    return `<workout_file>\n  <author>Laufwerk</author>\n  <name>${xmlEsc(day.title)}</name>\n  <description>${xmlEsc(desc)}</description>\n  <sportType>run</sportType>\n  <tags><tag name="Laufwerk"/></tags>\n  <workout>\n${body.join('\n')}\n  </workout>\n</workout_file>\n`;
  }

  function icsEsc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function icsFold(line) { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); }
  function encodeIcs(plan, zones) {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Laufwerk//Trainingsplan//DE', 'CALSCALE:GREGORIAN'];
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    plan.weeks.forEach(w => w.days.forEach(d => {
      const dt = d.date.replace(/-/g, ''), nd = isoDate(addDays(d.date, 1)).replace(/-/g, '');
      L.push('BEGIN:VEVENT', `UID:${plan.id}-${dt}@laufwerk`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${dt}`, `DTEND;VALUE=DATE:${nd}`,
        icsFold(`SUMMARY:${icsEsc(`${d.title} · ${d.estKm || ''} km`)}`),
        icsFold(`DESCRIPTION:${icsEsc(describeWorkout(d.dsl, zones, plan.rpPace).join('\n') + (d.notes ? '\n\n' + d.notes : ''))}`), 'END:VEVENT');
    }));
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }

  // Minimal ZIP writer (store, no compression)
  const CRC32_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC32_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    const parts = [], central = []; let offset = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const le = (arr, v, n) => { for (let i = 0; i < n; i++) arr.push((v >>> (8 * i)) & 0xFF); };
    files.forEach(f => {
      const name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(data);
      const h = []; le(h, 0x04034b50, 4); le(h, 20, 2); le(h, 0x0800, 2); le(h, 0, 2); le(h, dosTime, 2); le(h, dosDate, 2);
      le(h, crc, 4); le(h, data.length, 4); le(h, data.length, 4); le(h, name.length, 2); le(h, 0, 2);
      const c = []; le(c, 0x02014b50, 4); le(c, 20, 2); le(c, 20, 2); le(c, 0x0800, 2); le(c, 0, 2); le(c, dosTime, 2); le(c, dosDate, 2);
      le(c, crc, 4); le(c, data.length, 4); le(c, data.length, 4); le(c, name.length, 2); le(c, 0, 2); le(c, 0, 2); le(c, 0, 2); le(c, 0, 2); le(c, 0, 4); le(c, offset, 4);
      parts.push(Uint8Array.from(h), name, data);
      central.push(Uint8Array.from(c), name);
      offset += h.length + name.length + data.length;
    });
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const e = []; le(e, 0x06054b50, 4); le(e, 0, 2); le(e, 0, 2); le(e, files.length, 2); le(e, files.length, 2); le(e, cdSize, 4); le(e, offset, 4); le(e, 0, 2);
    const all = parts.concat(central, [Uint8Array.from(e)]);
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let o = 0; all.forEach(p => { out.set(p, o); o += p.length; });
    return out;
  }

  function safeName(s) { return asciiName(s).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').slice(0, 60); }

  /** Export bundle: FIT per workout (Garmin), ICS, README */
  function exportBundle(plan, zones, filter) {
    const days = [];
    plan.weeks.forEach(w => w.days.forEach(d => { if (!filter || filter(d, w)) days.push(d); }));
    const files = [];
    days.forEach(d => {
      const base = `${d.date}_${safeName(d.title)}`;
      files.push({ name: `garmin-fit/${base}.fit`, data: encodeFitWorkout(d, zones, plan.rpPace, { name: `${d.date.slice(5)} ${d.title}` }) });
    });
    files.push({ name: 'kalender.ics', data: encodeIcs({ id: plan.id, rpPace: plan.rpPace, weeks: [{ days }] }, zones) });
    files.push({ name: 'LIESMICH.txt', data: [
      'Laufwerk Export',
      '',
      'garmin-fit/  Strukturierte Workouts: Uhr per USB verbinden, Dateien nach GARMIN/NewFiles kopieren.',
      'kalender.ics  Alle Einheiten für Google/Apple/Outlook-Kalender.'
    ].join('\r\n') });
    return zip(files);
  }

  // --------------------------------------------------------- 9. Import
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/, 1)[0];
    const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim() !== ''));
  }

  function sportOf(s) {
    s = String(s || '').toLowerCase();
    if (/run|lauf|jog|trail|treadmill|laufband|track/.test(s)) return 'run';
    if (/ride|rad|bike|cycl|velo|spinning/.test(s)) return 'bike';
    if (/swim|schwimm/.test(s)) return 'swim';
    return 'other';
  }
  function num(s) {
    if (s == null) return NaN;
    s = String(s).trim().replace(/\s/g, '');
    if (s === '' || s === '--') return NaN;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    return parseFloat(s);
  }
  function parseAnyDate(s) {
    s = String(s || '').trim();
    let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    const d = new Date(s.replace(/,(?=\s*\d{1,2}:)/, ''));
    return isNaN(d) ? null : d;
  }
  function durToSec(s) {
    if (s == null) return NaN;
    s = String(s).trim();
    if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    const p = s.split(':').map(x => parseFloat(x.replace(',', '.')));
    if (p.some(isNaN)) return NaN;
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : p[0];
  }

  /** Same run from two sources (Garmin, Strava, FIT …): same day and sport, distance within 3 %,
   *  duration within 5 %, start no more than 3 h apart (Strava CSV times may be off by the UTC offset). */
  function sameActivity(a, b) {
    if (a.date !== b.date || a.sport !== b.sport) return false;
    if (a.start && b.start && Math.abs(Date.parse(a.start) - Date.parse(b.start)) > 3 * 3600000) return false;
    return Math.abs((a.distance || 0) - (b.distance || 0)) <= 0.03 * Math.max(a.distance || 0, b.distance || 0) &&
      Math.abs(a.duration - b.duration) <= 0.05 * Math.max(a.duration, b.duration);
  }

  function importCsv(text) {
    const rows = parseCSV(text);
    if (rows.length < 2) return { format: 'unbekannt', activities: [] };
    const H = rows[0].map(h => h.trim().toLowerCase());
    const idx = (...names) => { for (const n of names) { const i = H.indexOf(n); if (i >= 0) return i; } return -1; };
    const idxAll = n => H.map((h, i) => h === n ? i : -1).filter(i => i >= 0);
    const acts = [];
    let format = 'generisch';
    if (H.includes('activity id') && H.includes('activity date')) {
      format = 'Strava';
      const iD = idx('activity date'), iN = idx('activity name'), iT = idx('activity type'), iWT = idx('workout type');
      const iDist = idxAll('distance'), iMov = idx('moving time'), iEl = idx('elapsed time'), iHr = idx('average heart rate'), iMax = idx('max heart rate');
      rows.slice(1).forEach(r => {
        const d = parseAnyDate(r[iD]); if (!d) return;
        let dist = NaN;
        if (iDist.length > 1 && !isNaN(num(r[iDist[1]]))) dist = num(r[iDist[1]]);
        else if (iDist.length) { const v = num(r[iDist[0]]); dist = v < 500 ? v * 1000 : v; }
        const dur = !isNaN(num(r[iMov])) && num(r[iMov]) > 0 ? num(r[iMov]) : num(r[iEl]);
        if (!(dur > 0)) return;
        const sport = sportOf(r[iT]);
        acts.push({ date: isoDate(d), start: d.toISOString(), sport, name: r[iN] || '', distance: dist > 0 ? dist : 0, duration: dur, hr: num(r[iHr]) || null, maxHr: num(r[iMax]) || null, race: sport === 'run' && String(r[iWT]).trim() === '1', source: 'strava-csv' });
      });
    } else if (H.includes('activity type') && H.includes('date') && (H.includes('title') || H.includes('titel'))) {
      format = 'Garmin';
      const iT = idx('activity type'), iD = idx('date'), iN = idx('title', 'titel'), iDist = idx('distance', 'distanz'), iTime = idx('moving time', 'time', 'zeit'), iHr = idx('avg hr', 'ø herzfrequenz'), iMax = idx('max hr', 'maximale herzfrequenz');
      rows.slice(1).forEach(r => {
        const d = parseAnyDate(r[iD]); if (!d) return;
        const sport = sportOf(r[iT]);
        let dist = num(r[iDist]);
        dist = sport === 'swim' ? dist : dist * 1000;
        const dur = durToSec(r[iTime]);
        if (!(dur > 0)) return;
        acts.push({ date: isoDate(d), start: d.toISOString(), sport, name: r[iN] || '', distance: dist > 0 ? dist : 0, duration: dur, hr: num(r[iHr]) || null, maxHr: num(r[iMax]) || null, race: false, source: 'garmin-csv' });
      });
    } else {
      const iD = H.findIndex(h => /date|datum/.test(h)), iDist = H.findIndex(h => /dist/.test(h)), iTime = H.findIndex(h => /time|dauer|zeit/.test(h) && !/date/.test(h));
      const iT = H.findIndex(h => /type|sport|typ/.test(h)), iHr = H.findIndex(h => /hr|herz|puls/.test(h));
      rows.slice(1).forEach(r => {
        const d = parseAnyDate(r[iD]); if (!d) return;
        let dist = num(r[iDist]); if (dist < 500) dist *= 1000;
        const dur = durToSec(r[iTime]); if (!(dur > 0)) return;
        acts.push({ date: isoDate(d), start: d.toISOString(), sport: iT >= 0 ? sportOf(r[iT]) : 'run', name: '', distance: dist > 0 ? dist : 0, duration: dur, hr: iHr >= 0 ? num(r[iHr]) || null : null, race: false, source: 'csv' });
      });
    }
    return { format, activities: acts };
  }

  /** Decode a FIT activity file: session summary + laps */
  function decodeFitActivity(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const hsize = u8[0];
    if (u8[8] !== 0x2E || u8[9] !== 0x46) throw new Error('Keine FIT-Datei');
    const dataSize = dv.getUint32(4, true);
    let p = hsize; const end = Math.min(hsize + dataSize, u8.length);
    const defs = {}; const sessions = [], laps = []; let fileType = null;
    const workoutSteps = []; let workoutName = null;
    const readVal = (pos, size, base, little) => {
      const bt = base & 0x1F;
      switch (bt) {
        case 0: case 2: case 10: case 13: return size === 1 ? u8[pos] : null;
        case 1: return dv.getInt8(pos);
        case 3: return dv.getInt16(pos, little);
        case 4: case 11: return dv.getUint16(pos, little);
        case 5: return dv.getInt32(pos, little);
        case 6: case 12: return dv.getUint32(pos, little);
        case 7: { let s = ''; for (let i = 0; i < size && u8[pos + i]; i++) s += String.fromCharCode(u8[pos + i]); return s; }
        default: return null;
      }
    };
    const INVALID = { 0: 0xFF, 2: 0xFF, 4: 0xFFFF, 6: 0xFFFFFFFF, 3: 0x7FFF, 5: 0x7FFFFFFF, 1: 0x7F };
    while (p < end) {
      const h = u8[p++];
      if (h & 0x80) { // compressed timestamp header
        const local = (h >> 5) & 0x3; const d = defs[local]; if (!d) throw new Error('FIT: fehlende Definition');
        p = readData(d, p);
      } else if (h & 0x40) {
        const local = h & 0x0F, dev = !!(h & 0x20);
        const little = u8[p + 1] === 0; const global = little ? dv.getUint16(p + 2, true) : dv.getUint16(p + 2, false);
        const nf = u8[p + 4]; p += 5;
        const fields = []; for (let i = 0; i < nf; i++) { fields.push({ num: u8[p], size: u8[p + 1], base: u8[p + 2] }); p += 3; }
        let devSize = 0; if (dev) { const nd = u8[p++]; for (let i = 0; i < nd; i++) { devSize += u8[p + 1]; p += 3; } }
        defs[local] = { global, fields, little, devSize };
      } else {
        const d = defs[h & 0x0F]; if (!d) throw new Error('FIT: fehlende Definition');
        p = readData(d, p);
      }
    }
    function readData(d, pos) {
      const vals = {};
      d.fields.forEach(f => {
        const v = readVal(pos, f.size, f.base, d.little);
        const inv = INVALID[f.base & 0x1F];
        vals[f.num] = (v === inv) ? null : v;
        pos += f.size;
      });
      pos += d.devSize;
      if (d.global === 0) fileType = vals[0];
      else if (d.global === 18) sessions.push(vals);
      else if (d.global === 19) laps.push(vals);
      else if (d.global === 26) workoutName = vals[8];
      else if (d.global === 27) workoutSteps.push(vals);
      return pos;
    }
    if (fileType === 5) return { kind: 'workout', name: workoutName, steps: workoutSteps };
    const s = sessions[0];
    if (!s) throw new Error('FIT: keine Session gefunden');
    const start = new Date((s[2] + FIT_EPOCH) * 1000);
    const sportMap = { 1: 'run', 2: 'bike', 5: 'swim', 11: 'other' };
    const spd = s[124] != null ? s[124] / 1000 : s[14] != null ? s[14] / 1000 : null;
    return {
      kind: 'activity',
      activity: {
        date: isoDate(start), start: start.toISOString(), sport: sportMap[s[5]] || 'other', name: '',
        distance: s[9] != null ? s[9] / 100 : 0, duration: s[8] != null ? s[8] / 1000 : (s[7] || 0) / 1000,
        hr: s[16] || null, maxHr: s[17] || null, avgSpeed: spd, race: false, source: 'fit',
        laps: laps.map(l => ({ duration: (l[8] != null ? l[8] : l[7] || 0) / 1000, distance: (l[9] || 0) / 100, hr: l[15] || null }))
      }
    };
  }

  function importGpx(text) {
    const pts = [];
    const rx = /<trkpt[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/trkpt>/g;
    let m;
    while ((m = rx.exec(text))) {
      const t = /<time>([^<]+)<\/time>/.exec(m[3]); const hr = /<(?:\w+:)?hr>(\d+)<\/(?:\w+:)?hr>/.exec(m[3]);
      pts.push({ lat: +m[1], lon: +m[2], t: t ? Date.parse(t[1]) : null, hr: hr ? +hr[1] : null });
    }
    if (pts.length < 2) throw new Error('GPX ohne Trackpunkte');
    const R = 6371000, rad = x => x * Math.PI / 180;
    let dist = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dl = rad(b.lat - a.lat), dn = rad(b.lon - a.lon);
      const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dn / 2) ** 2;
      dist += 2 * R * Math.asin(Math.sqrt(h));
    }
    const times = pts.filter(p => p.t).map(p => p.t), hrs = pts.filter(p => p.hr).map(p => p.hr);
    const start = new Date(times[0] || Date.now());
    const name = (/<name>([^<]*)<\/name>/.exec(text) || [])[1] || '';
    const type = (/<type>([^<]*)<\/type>/.exec(text) || [])[1] || 'running';
    return { date: isoDate(start), start: start.toISOString(), sport: sportOf(type), name, distance: dist, duration: times.length > 1 ? (times[times.length - 1] - times[0]) / 1000 : 0, hr: hrs.length ? Math.round(mean(hrs)) : null, maxHr: hrs.length ? Math.max.apply(null, hrs) : null, race: false, source: 'gpx' };
  }

  /** Compact row format for stored activities (server files and UI share it) */
  const ACT_FIELDS = ['date', 'sport', 'distance', 'duration', 'hr', 'maxHr', 'race', 'name', 'source', 'start'];
  function packAct(a) { return ACT_FIELDS.map(k => k === 'distance' || k === 'duration' ? Math.round(a[k] || 0) : a[k] == null ? null : a[k]); }
  function unpackAct(r) { const a = {}; ACT_FIELDS.forEach((k, i) => { a[k] = r[i]; }); return a; }

  function mergeActivities(existing, incoming) {
    const byDate = {};
    existing.forEach(a => { (byDate[a.date] = byDate[a.date] || []).push(a); });
    let added = 0, updated = 0;
    const out = existing.slice();
    // the same entry of the same source again: values corrected there (name, race, distance …) replace the stored ones
    const byStart = new Map(existing.filter(a => a.start && a.source === 'intervals').map(a => [a.start, a]));
    const FIELDS = ['date', 'sport', 'distance', 'duration', 'hr', 'maxHr', 'race', 'name'];
    const plain = (k, v) => k === 'distance' || k === 'duration' ? Math.round(v || 0) : k === 'race' ? !!v : v;
    incoming.forEach(a => {
      const same = a.source === 'intervals' && a.duration > 0 && byStart.get(a.start);
      if (same) {
        const diff = FIELDS.filter(k => a[k] != null && a[k] !== '' && plain(k, a[k]) !== plain(k, same[k]));
        diff.forEach(k => { same[k] = a[k]; }); if (diff.length) updated++;
        return;
      }
      const day = byDate[a.date] = byDate[a.date] || [];
      if (a.duration > 0 && !day.some(b => sameActivity(a, b))) { day.push(a); out.push(a); added++; }
    });
    out.sort((a, b) => (a.start || a.date) < (b.start || b.date) ? -1 : 1);
    return { activities: out, added, updated };
  }

  /** Best efforts for CS fitting from activity summaries (whole-activity only) */
  function bestEffortsFromActivities(activities, today, days = 120) {
    const from = addDays(today || new Date(), -days);
    const buckets = [[1500, 3500], [3500, 7000], [7000, 12000], [12000, 25000], [25000, 45000]];
    const eq = e => e.time * Math.pow(10000 / e.distance, 1.06); // Riegel-equivalent 10 km time
    const confirmFrom = addDays(from, -42); // older runs cannot confirm anything in the window
    const runs = activities.filter(a => a.sport === 'run' && a.distance >= 1500 && a.distance < 45000 && a.duration > 0 && parseDate(a.date) >= confirmFrom)
      .map(a => ({ a, t: eq({ time: a.duration, distance: a.distance }) }));
    // Trend instead of outliers: a run only counts as a performance marker when it is a race
    // or another run on a different day within ±6 weeks reached at least a similar level
    // (equivalent 10 km time no more than 2 % slower). A single unusually fast run
    // (GPS error, downhill, tailwind) therefore moves nothing until it is confirmed.
    const confirmed = r => r.a.race || runs.some(o => o.a.date !== r.a.date &&
      Math.abs(daysBetween(o.a.date, r.a.date)) <= 42 && o.t <= r.t * 1.02);
    const inWindow = runs.filter(r => parseDate(r.a.date) >= from);
    const pool = inWindow.filter(confirmed);
    const use = pool.length ? pool : inWindow; // too little data to confirm anything: use what exists
    const out = [];
    buckets.forEach(([lo, hi]) => {
      const c = use.filter(r => r.a.distance >= lo && r.a.distance < hi).sort((x, y) => x.t - y.t)[0];
      if (c) out.push({ distance: c.a.distance, time: c.a.duration, date: c.a.date, source: 'activity' });
    });
    // Only near-maximal efforts describe performance: an easy 3 km run is the "fastest"
    // in its bucket when no hard short effort exists and would drag CS down.
    // Keep efforts within 6 % of the best equivalent time.
    if (out.length > 1) {
      const best = Math.min.apply(null, out.map(eq));
      return out.filter(e => eq(e) <= best * 1.06);
    }
    return out;
  }

  /** Standard distances for best times; a run counts when its GPS distance is -1 %…+5 % of it */
  const PB_DISTANCES = [5000, 10000, 21097.5, 42195];
  const actKey = a => a.start || `${a.date}/${Math.round(a.distance)}`;

  /**
   * New best-time suggestions from activities: per standard distance the fastest run that beats
   * every best time already stored (efforts) and every rejected suggestion (dismissed: [{ act, distance, time }]).
   * So rejecting a suggestion only lets faster runs through later, not the next slower one.
   */
  function pbCandidates(activities, efforts, dismissed) {
    const known = (efforts || []).concat(dismissed || []);
    const used = new Set(known.map(e => e.act).filter(Boolean));
    const out = [];
    PB_DISTANCES.forEach(d => {
      const best = known.filter(e => Math.abs(e.distance - d) <= d * 0.05).reduce((m, e) => Math.min(m, e.time), Infinity);
      const a = activities.filter(x => x.sport === 'run' && x.duration > 0 && x.distance >= d * 0.99 && x.distance <= d * 1.05 && !used.has(actKey(x)))
        .sort((x, y) => x.duration - y.duration)[0];
      if (a && a.duration < best) out.push({ distance: d, time: a.duration, date: a.date, act: actKey(a), actDistance: a.distance, name: a.name || '' });
    });
    return out;
  }

  // ------------------------------------------------------ 10. Readiness
  function readiness(checkin, metrics, baselineRhr) {
    if (!checkin) return null;
    const n = (v, inv) => v == null ? 0.6 : inv ? (5 - v) / 4 : (v - 1) / 4;
    let s = 100 * (0.25 * n(checkin.sleep) + 0.25 * n(checkin.fatigue, true) + 0.2 * n(checkin.soreness, true) + 0.1 * n(checkin.stress, true) + 0.2 * n(checkin.motivation));
    const why = [];
    if (metrics && metrics.tsb < -25) { s -= 10; why.push(`Form (TSB) ${Math.round(metrics.tsb)}: hohe Ermüdung`); }
    if (metrics && metrics.acwr && metrics.acwr > 1.5) { s -= 10; why.push(`Belastungsverhältnis ${round(metrics.acwr, 2)} (über 1,5)`); }
    if (checkin.rhr && baselineRhr && checkin.rhr - baselineRhr >= 5) { s -= 10; why.push(`Ruhepuls +${checkin.rhr - baselineRhr} bpm`); }
    if (checkin.pain) { s = Math.min(s, 35); why.push('Schmerzen gemeldet'); }
    s = clamp(Math.round(s), 0, 100);
    const level = s >= 70 ? 'go' : s >= 50 ? 'caution' : 'rest';
    const advice = { go: 'Training wie geplant.', caution: 'Harte Einheit heute entschärfen oder um 1–2 Tage schieben, locker laufen ist okay.', rest: 'Ruhetag oder sehr lockere 20–30 min. Bei Schmerzen nicht laufen.' }[level];
    return { score: s, level, advice, why };
  }

  // ------------------------------------------------ 11. Plan checks and volume
  /** Calendar weeks N vs template weeks T: build-up weeks before the template, or the template week to start in */
  function templateWeekMap(N, T) {
    return { buildWeeks: Math.max(0, N - T), fromWeek: Math.max(1, T - N + 1) };
  }

  const AV_RANK = { much: 3, little: 1, none: 0 }; // not set = 2 (flexible)
  const avRank = (av, dow) => { const v = av && av[dow]; return v in AV_RANK ? AV_RANK[v] : 2; };

  /** Growth per week up to the volume the athlete has already tolerated (back) and beyond it (up), both faster for a
   *  confirmed ambitious goal (bold), relief week after three building weeks, shortest run in km. Practice values, tune here. */
  const RAMP = { back: 1.25, up: 1.15, bold: { back: 1.4, up: 1.25 }, relief: 0.75, reliefAfter: 3, minRun: 8 };

  /** Peak volume by race distance: [target time in min, km per week from, to, run days].
   *  From published plans (laufszene.de) and training literature, partly own estimates */
  const PEAK = {
    5000: [[18, 50, 70, '5–6'], [20, 35, 50, '4–5'], [25, 25, 35, '3–4'], [30, 20, 30, '3']],
    10000: [[36, 80, 90, '6'], [40, 65, 75, '5–6'], [46, 50, 60, '4–5'], [50, 30, 45, '3–4'], [60, 25, 35, '3']],
    21097.5: [[75, 100, 130, '6'], [80, 90, 100, '6'], [85, 80, 95, '6'], [90, 75, 90, '5'], [100, 50, 70, '5'], [105, 50, 60, '4'], [120, 35, 50, '3–4']],
    42195: [[160, 120, 140, '6'], [170, 100, 130, '6'], [180, 80, 110, '6'], [195, 75, 95, '5'], [210, 70, 90, '5'], [225, 60, 80, '4–5'], [240, 50, 70, '4'], [270, 45, 60, '4']]
  };
  /** Volume in the weeks before the race week, as a share of the peak */
  const TAPER = { 42195: [0.78, 0.6], 21097.5: [0.6] };
  const nearestRace = distance => Object.keys(PEAK).map(Number).sort((a, b) => Math.abs(Math.log(a / distance)) - Math.abs(Math.log(b / distance)))[0];

  /** Peak volume the target time needs, between two rows interpolated; other distances by the equal time on the nearest one */
  function peakVolume(distance, targetSec) {
    const ref = nearestRace(distance), rows = PEAK[ref];
    const min = clamp(targetSec / 60 * Math.pow(ref / distance, 1.06), rows[0][0], rows[rows.length - 1][0]);
    const i = Math.max(1, rows.findIndex(r => min <= r[0])), a = rows[i - 1], b = rows[i], f = (min - a[0]) / (b[0] - a[0]);
    return { low: Math.round(a[1] + f * (b[1] - a[1])), high: Math.round(a[2] + f * (b[2] - a[2])), days: (f < 0.5 ? a : b)[3] };
  }

  /** Where the athlete starts: the best of the last 4 weeks, the last 12 weeks and 60 % of the best 4 weeks in half a year. null = no runs known */
  function trainingBase(activities, today) {
    const full = weeklySeries(activities, today, 27).slice(0, -1); // without the current, unfinished week
    const avg4 = full.map((_, i) => i < 3 ? 0 : mean(full.slice(i - 3, i + 1).map(w => w.km)));
    const provenKm = Math.max(...avg4), last4 = avg4[avg4.length - 1];
    if (!(provenKm > 0)) return null;
    const from = isoDate(addDays(today, -30));
    const runs = activities.filter(a => a.sport === 'run' && a.date >= from && a.date <= isoDate(today)).map(a => ({ date: a.date, km: a.distance / 1000 }));
    // hardly any running for 4 weeks: start at half of the old level
    const weekKm = last4 < provenKm / 4 ? provenKm / 2 : Math.max(last4, mean(full.slice(-12).map(w => w.km)), 0.6 * provenKm);
    return { weekKm, provenKm, minKm: Math.min(RAMP.minRun, Math.round(weekKm / 2) / 2), runs, // shortest run: 8 km, less for low volumes
      longestKm: runs.length ? Math.max(...runs.map(r => r.km)) : Math.max(...full.map(w => w.longest)) / 2 };
  }

  const growKm = (base, c, r) => c * r.back <= base.provenKm ? c * r.back : Math.max(Math.min(c * r.back, base.provenKm), c * r.up);

  /** Target volume in km for each of n weeks: from the athlete's base up to the peak of the goal and held there, every
   *  4th week relief, then taper and race week. goal = { distance, peak: { low, high }, bold } */
  function volumeFrame(base, n, goal) {
    const { distance, peak, bold } = goal, taper = (TAPER[nearestRace(distance)] || []).slice(-Math.max(1, Math.floor((n - 1) / 3)));
    const build = Math.max(0, n - 1 - taper.length);
    let cap = base.weekKm;
    return Array.from({ length: n }, (_, i) => {
      if (i === n - 1) return { km: null, race: true };
      if (i >= build) return { km: Math.round(cap * taper[i - build]), taper: true };
      if (i % (RAMP.reliefAfter + 1) === RAMP.reliefAfter && i < build - 1) return { km: Math.round(cap * RAMP.relief), relief: true };
      if (cap < peak.low) cap = Math.min(peak.low, growKm(base, cap, bold ? RAMP.bold : RAMP));
      else if (cap < peak.high) cap = Math.min(peak.high, cap * 1.05);
      return { km: Math.round(cap) };
    });
  }

  /** Is the target time ambitious? gap = how much faster than the prediction, reachKm = peak with the normal increase */
  function goalCheck(goal, predicted, base, n) {
    const peak = peakVolume(goal.distance, goal.targetTime);
    const reachKm = base ? Math.max(...volumeFrame(base, n, { distance: goal.distance, peak }).map(f => f.km || 0)) : null;
    const gap = predicted ? 1 - goal.targetTime / predicted : 0;
    // shortcut: a rule of thumb for the possible progress (2 % + 0.25 % per week), tune when plans show otherwise
    const fast = gap > 0.02 + 0.0025 * n, far = reachKm != null && reachKm < peak.low * 0.9;
    return { peak, reachKm, gap, fast, far, hard: fast || far };
  }

  const EASY_START = /^((?:RUN\s+)?)(\S+)(\s+Z[12])$/i;
  /** Brings a week to its km: easy and long runs get longer or shorter in proportion, half a km at a time; sessions with
   *  pace stay. An easy run stays under 75 % of the longest (or grows by 15 %, for weeks without a long run), a long run under 35 km. Changes the days, returns the km reached */
  function fitWeek(days, targetKm, kmOf, minKm) {
    const runs = days.map(d => { const segs = splitTop(d.dsl, ';'), km = kmOf(d.dsl); return { d, segs, km, was: km, long: d.type === 'long', first: EASY_START.test(segs[0] || '') ? kmOf(segs[0]) : 0 }; });
    const free = runs.filter(r => r.first && ['easy', 'recovery', 'long'].includes(r.d.type));
    let left = targetKm - runs.reduce((s, r) => s + r.km, 0);
    const step = left > 0 ? 0.5 : -0.5, longest = () => Math.max(...runs.map(r => r.km));
    const can = r => step > 0 ? r.d.type !== 'recovery' && r.km + step <= (r.long ? Math.max(r.was, Math.min(35, r.was * 1.3)) : Math.max(r.was * 1.15, 0.75 * longest()))
      : r.km + step >= minKm && r.first + r.km - r.was + step >= 1;
    while (Math.abs(left) >= 0.5) {
      const r = free.filter(can).sort((a, b) => (a.km / a.was - b.km / b.was) * step)[0]; if (!r) break;
      r.km += step; left -= step;
    }
    free.filter(r => r.km !== r.was).forEach(r => {
      r.segs[0] = r.segs[0].replace(EASY_START, (_, label, dur, zone) => `${label}${Math.round((r.first + r.km - r.was) * 2) / 2}km${zone}`);
      r.d.dsl = r.segs.join('; ');
    });
    return round(days.reduce((s, d) => s + kmOf(d.dsl), 0), 1);
  }

  /** No run under minKm: an easy run or an easy first part gets longer, a bare interval session gets warm-up and cool-down */
  function fillShort(dsl, minKm, easy, kmOf) {
    const need = minKm - kmOf(dsl);
    if (need <= 0.1) return dsl;
    const segs = splitTop(dsl, ';');
    if (easy && segs.length === 1) return dsl.replace(/^((?:[A-Za-z]+\s+)?)\S+/, (_, label) => `${label}${minKm}km`);
    const first = /^((?:WU|RUN)\s+)(\d+(?:\.\d+)?)km(\s+Z[12])$/i.exec(segs[0]);
    if (first) return [`${first[1]}${Math.ceil((+first[2] + need) * 2) / 2}km${first[3]}`, ...segs.slice(1)].join('; ');
    const half = Math.max(1, Math.ceil(need) / 2);
    return `WU ${half}km Z2; ${dsl}; CD ${half}km Z1`;
  }

  /** At least one rest day per week: a week with 7 sessions loses its shortest easy run (on the day with the least time).
   *  Its km go into easy runs on days with more time, first the one furthest from hard days, up to 70 % of the longest run.
   *  Changes the weeks in place, returns the numbers of the changed weeks. */
  function ensureRestDay(weeks, av, kmOf) {
    const soft = d => d.type === 'easy' || d.type === 'recovery', km = d => kmOf(d.dsl), changed = [];
    weeks.forEach(w => {
      if (w.days.length < 7) return;
      const drop = w.days.filter(soft).sort((a, b) => avRank(av, a.dow) - avRank(av, b.dow) || km(a) - km(b))[0];
      if (!drop) return;
      let left = km(drop);
      w.days = w.days.filter(d => d !== drop);
      const cap = 0.7 * Math.max(...w.days.map(km));
      const hard = weeks.flatMap(x => x.days).filter(d => !soft(d)).map(d => d.date);
      const gap = d => Math.min(...hard.map(h => Math.abs(daysBetween(h, d.date))));
      w.days.filter(d => d.type === 'easy' && avRank(av, d.dow) > avRank(av, drop.dow)).sort((a, b) => gap(b) - gap(a) || km(a) - km(b)).forEach(d => {
        const old = km(d), to = Math.floor(Math.min(cap, old + left) * 2) / 2;
        if (to < old + 0.5) return;
        d.dsl = fillShort(d.dsl, to, true, kmOf);
        left -= km(d) - old;
        d.notes = `Verlängert: ${round(km(d), 1)} statt ${round(old, 1)} km, dafür ist ${DOW_DE[drop.dow]} frei. ${d.notes || ''}`.trim().slice(0, 300);
      });
      changed.push(w.index);
    });
    return changed;
  }

  /** Values from the watch (Intervals.icu, earlier directly from Garmin) replace the engine's own estimates:
   *  threshold pace and HR, max/rest HR, HR zones, race predictions (which then define CS and
   *  through it the pace zones) and VO2max. Only a threshold pace the athlete has set (profile) stays. */
  function applyGarmin(profile, g) {
    const p = Object.assign({}, profile);
    if (g.ltSpeed && !p.lt2Pace) p.lt2Pace = speedToPace(g.ltSpeed);
    if (g.ltHr) p.lthr = g.ltHr;
    if (g.maxHr) p.maxHR = g.maxHr;
    if (g.restHr) p.restHR = g.restHr;
    if (g.hrZoneFloors) p.hrZoneFloors = g.hrZoneFloors;
    const efforts = Object.keys(g.predictions || {}).filter(d => g.predictions[d] > 0)
      .map(d => ({ distance: +d, time: g.predictions[d], date: g.predictionsDate || null, source: 'garmin' }));
    return { profile: p, efforts };
  }

  /** One call that derives everything the UI needs from raw data; garmin = optional Garmin metrics */
  function computeState(activities, profile, today, garmin) {
    today = isoDate(today || new Date());
    const gm = garmin ? applyGarmin(profile, garmin) : null;
    if (gm) profile = gm.profile;
    // Best times the athlete entered or confirmed win; the automatic estimate only fills in when there are none
    const own = profile.efforts || [];
    const efforts = gm && gm.efforts.length ? gm.efforts : own.length ? own : bestEffortsFromActivities(activities, today);
    const perf = fitCriticalSpeed(efforts);
    const w = weeklySeries(activities, today, 12);
    const kmAvg4 = mean(w.slice(-4).map(x => x.km));
    const volForZones = Math.max(kmAvg4, mean(w.map(x => x.km)), profile.weeklyKm || 0);
    const lthrEst = estimateLTHR(activities, perf);
    const zones = computeZones(profile, perf, volForZones, lthrEst);
    const series = loadSeries(activities, zones, profile, today, 180);
    const metrics = summaryMetrics(series);
    const analysis = analyzeHistory(activities, profile, perf, today, zones);
    const dist = zones ? intensityDistribution(activities, zones, today, 28) : null;
    const predictions = perf ? [5000, 10000, 21097.5, 42195].map(d => ({ distance: d, time: predictRace(d, perf, volForZones, efforts) })) : [];
    return { today, perf, efforts, zones, series, metrics, analysis, dist, predictions, weekly: weeklySeries(activities, today, 16), lthrEst,
      vdot: garmin && garmin.vo2max ? garmin.vo2max : efforts.length ? Math.max.apply(null, efforts.map(e => vdot(e.distance, e.time))) : null,
      vo2Source: garmin && garmin.vo2max ? 'garmin' : 'vdot', garmin: garmin || null };
  }

  const api = {
    computeState,
    DAY, DOW_DE, DISTANCES, ZONE_META, PHASE_LABEL, RECOVERY_DAYS,
    clamp, round, mean, sd, isoDate, parseDate, addDays, daysBetween, dowMon, mondayOf,
    fmtPace, fmtTime, parseTime, parseRaceTime, paceToSpeed, speedToPace, distLabel, distClass,
    fitCriticalSpeed, vdot, predictRace, lt1Fraction, computeZones, hrZones, estimateLTHR, zoneOfSpeed,
    activityLoad, loadSeries, summaryMetrics, weeklySeries, intensityDistribution,
    detectRaces, analyzeHistory,
    parseWorkout, validateDsl, racePaces, expandPaces, resolveTarget, estimateWorkout, describeWorkout,
    annotatePlan, planDayByDate,
    fitCrc, encodeFitWorkout, encodeZwo, encodeIcs, zip, crc32, exportBundle, safeName,
    parseCSV, importCsv, decodeFitActivity, importGpx, mergeActivities, ACT_FIELDS, packAct, unpackAct, bestEffortsFromActivities, pbCandidates, sportOf,
    readiness, templateWeekMap, trainingBase, volumeFrame, peakVolume, goalCheck, fitWeek, fillShort, ensureRestDay
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RunEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
