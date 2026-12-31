"""Rendez-vous : disponibilités du médecin, demandes des patients, décisions et historique."""
import datetime as dt
import json
import sqlite3
from typing import List, Literal

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from api.clinic import current_ophthalmologist, db, now, router
from api.portal import ready_patient

with db() as _c:
    _c.executescript("""
CREATE TABLE IF NOT EXISTS slots(id INTEGER PRIMARY KEY, doctor_id INTEGER NOT NULL REFERENCES doctors(id), day TEXT NOT NULL, hour TEXT NOT NULL,
  UNIQUE(doctor_id, day, hour));
CREATE TABLE IF NOT EXISTS appointments(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id), day TEXT NOT NULL, hour TEXT NOT NULL, reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_booking ON appointments(doctor_id, day, hour) WHERE status IN ('pending','accepted');
CREATE TABLE IF NOT EXISTS availability(doctor_id INTEGER PRIMARY KEY REFERENCES doctors(id), config TEXT NOT NULL);""")
    for _t in ("slots", "appointments"):      # ajout sans perte : durée de chaque créneau et rendez-vous
        if "minutes" not in [r["name"] for r in _c.execute(f"PRAGMA table_info({_t})")]:
            _c.execute(f"ALTER TABLE {_t} ADD COLUMN minutes INTEGER NOT NULL DEFAULT 30")

HORIZON = 60      # jours publiés à l'avance
END = "strftime('%H:%M', {0}.hour, '+' || {0}.minutes || ' minutes')"

OK_DOCTOR = "d.role='doctor' AND d.status='approved' AND d.verified_at IS NOT NULL AND d.verified_specialty='Ophtalmologie'"
# un créneau est libre si aucun rendez-vous actif du médecin ne le chevauche
FREE = ("NOT EXISTS (SELECT 1 FROM appointments a WHERE a.doctor_id=s.doctor_id AND a.day=s.day AND a.status IN ('pending','accepted') "
        f"AND a.hour < {END.format('s')} AND s.hour < {END.format('a')})")


def _min(h):
    return int(h[:2]) * 60 + int(h[3:])


def generate(c, doctor_id=None):
    """Complète les créneaux à partir de la configuration enregistrée (sans doublon)."""
    today = dt.date.today()
    for r in c.execute("SELECT * FROM availability WHERE ? IS NULL OR doctor_id=?", (doctor_id, doctor_id)).fetchall():
        cfg, rows = json.loads(r["config"]), []
        step = cfg["duration"]
        for n in range(HORIZON):
            d = today + dt.timedelta(days=n)
            if d.weekday() not in cfg["days"] or d.isoformat() in cfg["off"]:
                continue
            t = _min(cfg["start"])
            while t + step <= _min(cfg["end"]):
                hit = [_min(p["end"]) for p in cfg["breaks"] if t < _min(p["end"]) and _min(p["start"]) < t + step]
                if hit:
                    t = max(hit)      # reprise à la fin de la pause
                    continue
                rows.append((r["doctor_id"], d.isoformat(), f"{t // 60:02d}:{t % 60:02d}", step))
                t += step
        c.executemany("INSERT OR IGNORE INTO slots(doctor_id,day,hour,minutes) VALUES (?,?,?,?)", rows)


def _now():
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M")


HOUR = r"^([01]\d|2[0-3]):[0-5]\d$"


class Break(BaseModel):
    start: str = Field(pattern=HOUR)
    end: str = Field(pattern=HOUR)


class Availability(BaseModel):
    days: List[int] = Field(min_length=1, max_length=7)
    start: str = Field(pattern=HOUR)
    end: str = Field(pattern=HOUR)
    duration: Literal[15, 20, 30, 60]
    breaks: List[Break] = Field(default=[], max_length=5)
    off: List[dt.date] = Field(default=[], max_length=100)


class Booking(BaseModel):
    slot_id: int
    reason: str = Field(min_length=3, max_length=300)
    replace_id: int | None = None


@router.get("/portal/rdv")
def patient_rdv(a=Depends(ready_patient)):
    with db() as c:
        generate(c)
        slots = c.execute(f"SELECT s.id, s.day, s.hour, s.doctor_id, d.name AS doctor FROM slots s JOIN doctors d ON d.id=s.doctor_id "
                          f"WHERE {OK_DOCTOR} AND s.day||' '||s.hour > ? AND {FREE} ORDER BY s.day, s.hour", (_now(),)).fetchall()
        doctors = c.execute(f"SELECT d.id, d.name FROM doctors d WHERE {OK_DOCTOR} ORDER BY d.name").fetchall()
        mine = c.execute("SELECT a.id, a.day, a.hour, a.reason, a.status, d.name AS doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id "
                         "WHERE a.patient_id=? ORDER BY a.day DESC, a.hour DESC", (a["patient_id"],)).fetchall()
    with db() as c:
        waiting = [r[0] for r in c.execute("SELECT doctor_id FROM waitlist WHERE patient_id=?", (a["patient_id"],))]
    return dict(waiting=waiting, doctors=[dict(r) for r in doctors], slots=[dict(r) for r in slots], mine=[dict(r, past=f"{r['day']} {r['hour']}" <= _now()) for r in mine])


@router.post("/portal/rdv")
def book(body: Booking, a=Depends(ready_patient)):
    with db() as c:
        c.execute("BEGIN IMMEDIATE")      # deux réservations simultanées passent l'une après l'autre
        if body.replace_id and not c.execute("UPDATE appointments SET status='cancelled' WHERE id=? AND patient_id=? AND status IN ('pending','accepted') "
                                             "AND day||' '||hour > ?", (body.replace_id, a["patient_id"], _now())).rowcount:
            raise HTTPException(409, "Ce rendez-vous ne peut plus être reprogrammé.")
        s = c.execute(f"SELECT s.* FROM slots s JOIN doctors d ON d.id=s.doctor_id WHERE s.id=? AND {OK_DOCTOR} AND s.day||' '||s.hour > ? AND {FREE}",
                      (body.slot_id, _now())).fetchone()
        if s is None:
            raise HTTPException(409, "Ce créneau n'est plus disponible.")
        if c.execute("SELECT COUNT(*) FROM appointments WHERE patient_id=? AND status IN ('pending','accepted') AND day||' '||hour > ?",
                     (a["patient_id"], _now())).fetchone()[0] >= 3:
            raise HTTPException(409, "Vous avez déjà 3 rendez-vous à venir.")
        if c.execute(f"SELECT 1 FROM appointments x WHERE x.patient_id=? AND x.day=? AND x.status IN ('pending','accepted') "
                     f"AND x.hour < strftime('%H:%M', ?, ?) AND ? < {END.format('x')}",
                     (a["patient_id"], s["day"], s["hour"], f"+{s['minutes']} minutes", s["hour"])).fetchone():
            raise HTTPException(409, "Vous avez déjà un rendez-vous à cet horaire.")
        try:
            c.execute("INSERT INTO appointments(patient_id,doctor_id,day,hour,minutes,reason,created_at) VALUES (?,?,?,?,?,?,?)",
                      (a["patient_id"], s["doctor_id"], s["day"], s["hour"], s["minutes"], body.reason.strip(), now()))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Ce créneau vient d'être réservé.")
    return dict(ok=True)


@router.post("/portal/rdv/{rid}/cancel")
def cancel(rid: int, a=Depends(ready_patient)):
    with db() as c:
        if not c.execute("UPDATE appointments SET status='cancelled' WHERE id=? AND patient_id=? AND status IN ('pending','accepted') "
                         "AND day||' '||hour > ?", (rid, a["patient_id"], _now())).rowcount:
            raise HTTPException(409, "Ce rendez-vous ne peut plus être annulé.")
    return dict(ok=True)


def _reset(c, doctor_id):
    """Retire les créneaux à venir ; les rendez-vous, eux, ne sont jamais supprimés."""
    c.execute("DELETE FROM slots WHERE doctor_id=? AND day||' '||hour > ?", (doctor_id, _now()))


@router.get("/rdv")
def doctor_rdv(doc=Depends(current_ophthalmologist)):
    with db() as c:
        generate(c, doc["id"])
        cfg = c.execute("SELECT config FROM availability WHERE doctor_id=?", (doc["id"],)).fetchone()
        slots = c.execute(f"SELECT s.id, s.day, s.hour, NOT ({FREE}) AS taken FROM slots s WHERE s.doctor_id=? AND s.day||' '||s.hour > ? "
                          "ORDER BY s.day, s.hour", (doc["id"], _now())).fetchall()
        asks = c.execute("SELECT a.id, a.day, a.hour, a.reason, a.status, COALESCE(p.name, p.code) AS patient FROM appointments a "
                         "JOIN patients p ON p.id=a.patient_id WHERE a.doctor_id=? ORDER BY a.day DESC, a.hour DESC", (doc["id"],)).fetchall()
    return dict(config=json.loads(cfg["config"]) if cfg else None, slots=[dict(r) for r in slots],
                requests=[dict(r, past=f"{r['day']} {r['hour']}" <= _now()) for r in asks])


@router.put("/rdv/availability")
def save_availability(body: Availability, doc=Depends(current_ophthalmologist)):
    if body.start >= body.end or any(p.start >= p.end for p in body.breaks) or any(d not in range(7) for d in body.days):
        raise HTTPException(400, "Vérifiez les jours et les heures : le début doit précéder la fin.")
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        c.execute("INSERT OR REPLACE INTO availability VALUES (?,?)", (doc["id"], body.model_dump_json()))
        _reset(c, doc["id"])
        generate(c, doc["id"])
        outside = c.execute("SELECT COUNT(*) FROM appointments a WHERE a.doctor_id=? AND a.status IN ('pending','accepted') AND a.day||' '||a.hour > ? "
                            "AND NOT EXISTS (SELECT 1 FROM slots s WHERE s.doctor_id=a.doctor_id AND s.day=a.day AND s.hour=a.hour AND s.minutes=a.minutes)",
                            (doc["id"], _now())).fetchone()[0]
    return dict(ok=True, outside=outside)


@router.delete("/rdv/availability")
def delete_availability(doc=Depends(current_ophthalmologist)):
    with db() as c:
        c.execute("DELETE FROM availability WHERE doctor_id=?", (doc["id"],))
        _reset(c, doc["id"])
    return dict(ok=True)


@router.post("/rdv/{rid}/{action}")
def decide_rdv(rid: int, action: str, doc=Depends(current_ophthalmologist)):
    moves = {"accept": ("accepted", ("pending",)), "refuse": ("refused", ("pending",)), "cancel": ("cancelled", ("accepted",))}
    if action not in moves:
        raise HTTPException(404, "Action inconnue.")
    new, old = moves[action]
    with db() as c:
        if not c.execute("UPDATE appointments SET status=? WHERE id=? AND doctor_id=? AND status=? AND day||' '||hour > ?",
                         (new, rid, doc["id"], old[0], _now())).rowcount:
            raise HTTPException(409, "Ce rendez-vous ne peut plus être modifié.")
    return dict(ok=True)


# ------------------------------------------------------------------ liste d'attente du patient
with db() as _c:
    _c.execute("CREATE TABLE IF NOT EXISTS waitlist(patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE, "
               "doctor_id INTEGER NOT NULL REFERENCES doctors(id), PRIMARY KEY(patient_id, doctor_id))")


@router.post("/portal/waitlist/{did}")
def join_waitlist(did: int, a=Depends(ready_patient)):
    with db() as c:
        if c.execute(f"SELECT 1 FROM doctors d WHERE d.id=? AND {OK_DOCTOR}", (did,)).fetchone() is None:
            raise HTTPException(404, "Praticien indisponible.")
        c.execute("INSERT OR IGNORE INTO waitlist VALUES (?,?)", (a["patient_id"], did))
    return dict(ok=True)


@router.delete("/portal/waitlist/{did}")
def leave_waitlist(did: int, a=Depends(ready_patient)):
    with db() as c:
        c.execute("DELETE FROM waitlist WHERE patient_id=? AND doctor_id=?", (a["patient_id"], did))
    return dict(ok=True)
