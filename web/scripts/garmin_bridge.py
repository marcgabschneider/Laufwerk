"""Bridge between Laufwerk and the local garmin-mcp installation.

Run inside garmin-mcp's environment so its settings (.env), database and saved
Garmin token are used:

    uv run --directory ~/garmin-mcp python /path/to/garmin_bridge.py <command>

Commands (all print one JSON object on stdout; logs go to stderr):
    status       database, worker and write-switch state
    activities   every stored activity in a flat, Laufwerk-friendly shape
    sync         pull new activities from Garmin (through the worker if it runs)
    metrics      Garmin's VO2max, lactate threshold, HR zones and race predictions
    upload       read {"create": [...], "delete": [...]} from stdin, create and
                 schedule workouts, delete the ones Laufwerk created earlier
"""

from __future__ import annotations

import json
import sys
import time
from typing import Any


def out(obj: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(obj, default=str))
    sys.stdout.flush()


def fail(message: str, code: int = 1) -> None:
    out({"ok": False, "error": message})
    sys.exit(code)


def _read_conn(settings):
    """Read-only DuckDB connection, retrying while the worker holds the lock."""
    import duckdb

    last = None
    for attempt in range(12):
        try:
            return duckdb.connect(str(settings.db_path), read_only=True)
        except duckdb.IOException as exc:  # locked by the writer
            last = exc
            time.sleep(0.25 * (attempt + 1))
    raise RuntimeError(f"Datenbank ist gesperrt (Sync läuft?): {last}")


def cmd_status() -> None:
    from garmin_mcp.config import get_settings
    from garmin_mcp.ingest.worker import read_worker_status

    s = get_settings()
    worker = read_worker_status(s)
    info: dict[str, Any] = {
        "ok": True,
        "db": str(s.db_path),
        "dbExists": s.db_path.exists(),
        "writes": bool(s.enable_writes),
        "worker": {"alive": worker.alive, "lastSync": worker.last_sync, "detail": worker.detail},
        "tokenSaved": any(s.token_dir.glob("*.json")) if s.token_dir.exists() else False,
    }
    if s.db_path.exists():
        try:
            conn = _read_conn(s)
            row = conn.execute(
                "SELECT count(*), max(start_time_local) FROM activities WHERE parent_activity_id IS NULL"
            ).fetchone()
            conn.close()
            info["activities"] = row[0]
            info["latest"] = row[1]
        except Exception as exc:  # noqa: BLE001 - status must never crash
            info["dbError"] = str(exc)
    out(info)


def cmd_activities() -> None:
    from garmin_mcp.config import get_settings

    s = get_settings()
    if not s.db_path.exists():
        fail("Keine Garmin-Datenbank gefunden – zuerst `garmin-mcp setup` ausführen.")
    conn = _read_conn(s)
    rows = conn.execute(
        """
        SELECT activity_id, garmin_activity_id, sport, sub_sport, name,
               strftime(start_time_local, '%Y-%m-%dT%H:%M:%S') AS start_local,
               strftime(start_time_utc AT TIME ZONE 'UTC', '%Y-%m-%dT%H:%M:%SZ') AS start_utc,
               coalesce(total_timer_time_s, total_elapsed_time_s) AS duration_s,
               total_distance_m, avg_heart_rate, max_heart_rate, total_ascent_m
        FROM activities
        WHERE sport IS NULL OR sport NOT IN ('multisport', 'transition')
        ORDER BY start_time_utc
        """
    ).fetchall()
    conn.close()
    keys = ["id", "garminId", "sport", "subSport", "name", "startLocal", "startUtc",
            "duration", "distance", "hr", "maxHr", "ascent"]
    out({"ok": True, "activities": [dict(zip(keys, r)) for r in rows]})


def cmd_sync() -> None:
    from garmin_mcp.config import get_settings
    from garmin_mcp.ingest.worker import read_worker_status, request_sync

    s = get_settings()
    if read_worker_status(s).alive:
        result = request_sync(s, timeout_s=300)
        out({"ok": True, "via": "worker", "result": result})
        return

    from garmin_mcp.db.migrations import init_database
    from garmin_mcp.garmin.factory import resolve_source
    from garmin_mcp.ingest.pipeline import sync_from_garmin

    s.ensure_dirs()
    init_database(s)
    source, _status = resolve_source(s)
    try:
        report = sync_from_garmin(source, s)
    finally:
        source.close()
    out({"ok": True, "via": "direct", "summary": report.summary(),
         "imported": sum(1 for o in report.outcomes if o.status == "imported")})


def _spec_from(day: dict[str, Any]):
    from garmin_mcp.garmin.workouts import Repeat, Step, WorkoutSpec

    def step(b: dict[str, Any]) -> Step:
        return Step(
            kind=b["kind"],
            duration_s=b.get("duration_s"),
            distance_m=b.get("distance_m"),
            target_pace=b.get("target_pace"),
            pace_tolerance_s=int(b.get("pace_tolerance_s") or 5),
            alert=bool(b.get("alert", False)),
            note=b.get("note"),
        )

    blocks = []
    for b in day["blocks"]:
        if b.get("repeat"):
            blocks.append(Repeat(times=int(b["repeat"]), steps=[step(x) for x in b["steps"]]))
        else:
            blocks.append(step(b))
    return WorkoutSpec(name=day["name"][:80], blocks=blocks, sport="running",
                       description=day.get("description"))


def cmd_upload() -> None:
    from garmin_mcp.config import get_settings
    from garmin_mcp.garmin.workout_writer import create_workout, delete_workout, schedule_workout

    s = get_settings()
    if not s.enable_writes:
        fail("Schreiben nach Garmin ist aus. In ~/garmin-mcp/.env GARMIN_ENABLE_WRITES=true setzen.")
    req = json.load(sys.stdin)

    # Validate everything before touching the account.
    specs = []
    for day in req.get("create", []):
        spec = _spec_from(day)
        spec.validate()
        specs.append((day, spec))

    deleted, delete_errors = [], []
    for wid in req.get("delete", []):
        try:
            delete_workout(int(wid), s)
            deleted.append(wid)
        except Exception as exc:  # noqa: BLE001 - already gone is fine
            delete_errors.append({"workout_id": wid, "error": str(exc)})

    created, errors = [], []
    for day, spec in specs:
        try:
            cw = create_workout(spec, s)
            schedule_workout(cw.workout_id, day["date"], s)
            created.append({"date": day["date"], "workout_id": cw.workout_id, "hash": day.get("hash"),
                            "url": cw.url})
        except Exception as exc:  # noqa: BLE001 - report per day, keep going
            errors.append({"date": day["date"], "error": str(exc)})
    out({"ok": not errors, "created": created, "deleted": deleted, "errors": errors,
         "deleteErrors": delete_errors})


def cmd_detail() -> None:
    """One activity in full: every summary value, device laps, km splits, downsampled streams.

    argv[2] = start time (ISO, UTC); the activity starting within 90 s of it is used.
    """
    from garmin_mcp.config import get_settings

    if len(sys.argv) < 3:
        fail("usage: garmin_bridge.py detail <start-iso>", 2)
    s = get_settings()
    conn = _read_conn(s)
    start = sys.argv[2]
    row = conn.execute(
        """
        SELECT * EXCLUDE (extra, file_hash, ingested_at, device_serial, start_lat, start_lon)
        FROM activities
        WHERE (sport IS NULL OR sport NOT IN ('multisport', 'transition'))
          AND abs(epoch(start_time_utc) - epoch(CAST(? AS TIMESTAMPTZ))) < 90
        ORDER BY abs(epoch(start_time_utc) - epoch(CAST(? AS TIMESTAMPTZ)))
        LIMIT 1
        """,
        [start, start],
    ).fetchone()
    if row is None:
        conn.close()
        fail("Aktivität nicht in der Garmin-Datenbank gefunden")
    cols = [d[0] for d in conn.description]
    summary = {k: v for k, v in zip(cols, row) if v is not None}
    aid = summary["activity_id"]

    laps = [
        dict(zip(["index", "duration", "distance", "speed", "maxSpeed", "hr", "maxHr", "cadence",
                  "power", "ascent", "descent", "intensity"], r))
        for r in conn.execute(
            """SELECT lap_index, total_timer_time_s, total_distance_m, avg_speed_mps, max_speed_mps,
                      avg_heart_rate, max_heart_rate, avg_cadence, avg_power_w, total_ascent_m,
                      total_descent_m, intensity
               FROM laps WHERE activity_id = ? ORDER BY lap_index""",
            [aid],
        ).fetchall()
    ]

    recs = conn.execute(
        """SELECT elapsed_s, distance_m, speed_mps, heart_rate, altitude_m, cadence, power_w
           FROM records WHERE activity_id = ? ORDER BY elapsed_s""",
        [aid],
    ).fetchall()
    conn.close()

    # km splits from the distance stream
    splits = []
    if recs and any(r[1] for r in recs):
        # moving clock: gaps between samples longer than 10 s are pauses (auto-pause, traffic light)
        km, t0, d0, hr_sum, hr_n = 1, 0.0, 0.0, 0, 0
        alt0 = next((r[4] for r in recs if r[4] is not None), None)
        moving, prev_el, last = 0.0, None, None
        for el, dist, _sp, hr, alt, _cad, _pw in recs:
            if prev_el is not None and 0 < el - prev_el <= 10:
                moving += el - prev_el
            prev_el = el
            if hr:
                hr_sum += hr
                hr_n += 1
            if dist is not None and dist >= km * 1000:
                splits.append({"km": km, "duration": round(moving - t0, 1), "distance": dist - d0,
                               "hr": round(hr_sum / hr_n) if hr_n else None,
                               "elev": round(alt - alt0, 1) if alt is not None and alt0 is not None else None})
                km, t0, d0, hr_sum, hr_n, alt0 = km + 1, moving, dist, 0, 0, alt
            last = (moving, dist, alt)
        if last and last[1] is not None and last[1] - d0 > 50:
            splits.append({"km": round(last[1] / 1000, 2), "duration": round(last[0] - t0, 1), "distance": last[1] - d0,
                           "hr": round(hr_sum / hr_n) if hr_n else None,
                           "elev": round(last[2] - alt0, 1) if last[2] is not None and alt0 is not None else None,
                           "partial": True})

    # streams, averaged into at most ~600 buckets
    step = max(1, len(recs) // 600)
    series = []
    for i in range(0, len(recs), step):
        chunk = recs[i:i + step]

        def avg(idx, chunk=chunk):
            vals = [c[idx] for c in chunk if c[idx] is not None]
            return round(sum(vals) / len(vals), 2) if vals else None

        series.append({"t": chunk[0][0], "d": chunk[-1][1], "speed": avg(2), "hr": avg(3),
                       "alt": avg(4), "cad": avg(5), "pw": avg(6)})

    out({"ok": True, "summary": summary, "laps": laps, "splits": splits, "series": series})


def cmd_metrics() -> None:
    """Performance values Garmin computes for the runner (read-only).

    Garmin keeps running pace zones on the watch only, so they are not here;
    Laufwerk derives them from the threshold pace.
    """
    from datetime import date, datetime

    from garmin_mcp.config import get_settings
    from garmin_mcp.garmin.health_reader import _client

    c = _client(get_settings())
    today = date.today().isoformat()
    res: dict[str, Any] = {"ok": True, "fetchedAt": datetime.now().astimezone().isoformat(), "errors": []}

    def get(name, fn):
        try:
            return fn()
        except Exception as exc:  # noqa: BLE001 - one missing value must not drop the others
            res["errors"].append(f"{name}: {exc}"[:200])
            return None

    status = get("vo2max", lambda: c.get_training_status(today)) or {}
    vo2 = ((status.get("mostRecentVO2Max") or {}).get("generic")) or {}
    if vo2.get("vo2MaxPreciseValue") or vo2.get("vo2MaxValue"):
        res["vo2max"] = vo2.get("vo2MaxPreciseValue") or vo2.get("vo2MaxValue")
        res["vo2maxDate"] = vo2.get("calendarDate")

    lt = ((get("lactateThreshold", c.get_lactate_threshold) or {}).get("speed_and_heart_rate")) or {}
    if lt.get("speed"):
        res["ltSpeed"] = round(lt["speed"] * 10, 4)  # Garmin stores this speed in units of 10 m/s
    if lt.get("heartRate"):
        res["ltHr"] = lt["heartRate"]
    if lt.get("calendarDate"):
        res["ltDate"] = str(lt["calendarDate"])[:10]

    zones = get("hrZones", c.get_heart_rate_zones) or []
    z = next((x for x in zones if x.get("sport") == "RUNNING"), None) or next(
        (x for x in zones if x.get("sport") == "DEFAULT"), None)
    if z:
        res["maxHr"] = z.get("maxHeartRateUsed")
        res["restHr"] = z.get("restingHeartRateUsed")
        floors = [z.get(f"zone{i}Floor") for i in range(1, 6)]
        if all(floors):
            res["hrZoneFloors"] = floors
        res["hrZoneMethod"] = z.get("trainingMethod")

    rp = get("racePredictions", c.get_race_predictions) or {}
    preds = {d: rp.get(k) for d, k in (("5000", "time5K"), ("10000", "time10K"),
                                        ("21097.5", "timeHalfMarathon"), ("42195", "timeMarathon")) if rp.get(k)}
    if preds:
        res["predictions"] = preds
        res["predictionsDate"] = rp.get("calendarDate")
    out(res)


def cmd_login() -> None:
    """First line of stdin: {"email","password"}. Prints {"mfa": true} on its own line and waits for the code on stdin."""
    from garmin_mcp.config import Backend, get_settings
    from garmin_mcp.garmin import auth

    creds = json.loads(sys.stdin.readline())
    s = get_settings()
    s.ensure_dirs()

    def mfa() -> str:
        sys.stdout.write(json.dumps({"mfa": True}) + "\n")
        sys.stdout.flush()
        return sys.stdin.readline().strip()

    profile = auth.login(Backend.CFFI, s, email=creds["email"], password=creds["password"], mfa_prompt=mfa)
    out({"ok": True, "profile": profile})


COMMANDS = {"login": cmd_login, "status": cmd_status, "activities": cmd_activities, "sync": cmd_sync, "upload": cmd_upload,
            "detail": cmd_detail, "metrics": cmd_metrics}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        fail(f"usage: garmin_bridge.py {{{'|'.join(COMMANDS)}}}", 2)
    try:
        COMMANDS[sys.argv[1]]()
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001 - surface as JSON for the server
        fail(f"{type(exc).__name__}: {exc}")
