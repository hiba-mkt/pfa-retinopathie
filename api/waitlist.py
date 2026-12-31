"""Liste d'attente quand un ophtalmologue n'a aucun créneau ouvert."""
from fastapi import Depends, HTTPException
from pydantic import BaseModel

from api.clinic import current_ophthalmologist, db, now, router
from api.portal import ready_patient
from api.rdv import END, FREE, _now

with db() as _c:
    _c.execute("""CREATE TABLE IF NOT EXISTS rdv_waitlist(patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        doctor_id INTEGER NOT NULL REFERENCES doctors(id), created_at TEXT NOT NULL, PRIMARY KEY(patient_id, doctor_id))""")


class Wait(BaseModel):
    doctor_id: int


class Accept(BaseModel):
    slot_id: int


def _remove(c, patient, doctor):
    for table in ("rdv_waitlist", "waitlist"):
        c.execute(f"DELETE FROM {table} WHERE patient_id=? AND doctor_id=?", (patient, doctor))


@router.post("/portal/rdv/waitlist")
def join(body: Wait, a=Depends(ready_patient)):
    with db() as c:
        if not c.execute("SELECT 1 FROM doctors WHERE id=? AND status='approved' AND verified_specialty='Ophtalmologie'", (body.doctor_id,)).fetchone():
            raise HTTPException(409, "Ce médecin n'est pas disponible.")
        c.execute("INSERT OR IGNORE INTO rdv_waitlist VALUES (?,?,?)", (a["patient_id"], body.doctor_id, now()))
    return dict(ok=True)


@router.get("/rdv/waitlist")
def waiting(doc=Depends(current_ophthalmologist)):
    with db() as c:      # réunit les deux listes (ancienne et nouvelle page patient)
        rows = c.execute("SELECT p.id, COALESCE(p.name, p.code) AS patient, MIN(w.created_at) AS created_at FROM "
                         "(SELECT patient_id, created_at FROM rdv_waitlist WHERE doctor_id=? "
                         " UNION ALL SELECT patient_id, NULL FROM waitlist WHERE doctor_id=?) w "
                         "JOIN patients p ON p.id=w.patient_id GROUP BY p.id ORDER BY created_at", (doc["id"], doc["id"])).fetchall()
    return [dict(r) for r in rows]


@router.post("/rdv/waitlist/{patient}/accept")
def accept(patient: int, body: Accept, doc=Depends(current_ophthalmologist)):
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        if not c.execute("SELECT 1 FROM rdv_waitlist WHERE patient_id=? AND doctor_id=? UNION SELECT 1 FROM waitlist WHERE patient_id=? AND doctor_id=?",
                         (patient, doc["id"], patient, doc["id"])).fetchone():
            raise HTTPException(404, "Ce patient n'est plus sur votre liste d'attente.")
        s = c.execute(f"SELECT s.* FROM slots s WHERE s.id=? AND s.doctor_id=? AND s.day||' '||s.hour > ? AND {FREE}",
                      (body.slot_id, doc["id"], _now())).fetchone()
        if s is None:
            raise HTTPException(409, "Ce créneau n'est plus disponible.")
        if c.execute(f"SELECT 1 FROM appointments x WHERE x.patient_id=? AND x.day=? AND x.status IN ('pending','accepted') "
                     f"AND x.hour < strftime('%H:%M', ?, ?) AND ? < {END.format('x')}",
                     (patient, s["day"], s["hour"], f"+{s['minutes']} minutes", s["hour"])).fetchone():
            raise HTTPException(409, "Ce patient a déjà un rendez-vous à cet horaire.")
        c.execute("INSERT INTO appointments(patient_id,doctor_id,day,hour,minutes,reason,status,created_at) VALUES (?,?,?,?,?,?,'accepted',?)",
                  (patient, doc["id"], s["day"], s["hour"], s["minutes"], "Contrôle du fond d'œil", now()))
        _remove(c, patient, doc["id"])
    return dict(ok=True)


@router.post("/rdv/waitlist/{patient}/done")
def done(patient: int, doc=Depends(current_ophthalmologist)):
    with db() as c:
        _remove(c, patient, doc["id"])
    return dict(ok=True)
