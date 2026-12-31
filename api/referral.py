"""Demandes de rattachement patient -> médecin référent : en attente, acceptée, refusée."""
from fastapi import Depends, HTTPException
from pydantic import BaseModel

from api.clinic import current_doctor, db, now, router
from api.portal import ready_patient

ELIGIBLE = "role='doctor' AND status='approved' AND verified_at IS NOT NULL AND verified_specialty='Ophtalmologie'"

with db() as _c:
    _c.executescript("""
    CREATE TABLE IF NOT EXISTS referral_requests(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      doctor_id INTEGER NOT NULL REFERENCES doctors(id), status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, decided_at TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending_referral ON referral_requests(patient_id) WHERE status='pending';
    """)


def state(c, pid):
    """Statut réel : none si aucune demande n'existe. Un référent déjà attribué vaut « acceptée »."""
    ref = c.execute("SELECT referent_id FROM patients WHERE id=?", (pid,)).fetchone()["referent_id"]
    last = c.execute("SELECT * FROM referral_requests WHERE patient_id=? ORDER BY id DESC LIMIT 1", (pid,)).fetchone()
    if ref:
        status, did, date = "accepted", ref, last["created_at"] if last and last["doctor_id"] == ref else None
    elif last and last["status"] != "accepted":
        status, did, date = last["status"], last["doctor_id"], last["created_at"]
    else:
        status, did, date = "none", None, None
    d = c.execute("SELECT name FROM doctors WHERE id=?", (did,)).fetchone() if did else None
    return dict(status=status, doctor_id=did, doctor_name=d["name"] if d else None, requested_at=date)


@router.get("/portal/doctors")
def doctors(a=Depends(ready_patient)):
    with db() as c:
        rows = c.execute(f"SELECT id, name, verified_specialty AS specialty, pro_number, verified_at FROM doctors WHERE {ELIGIBLE} ORDER BY name").fetchall()
        return dict(state(c, a["patient_id"]), doctors=[dict(r) for r in rows])


class Pick(BaseModel):
    doctor_id: int


@router.post("/portal/referral")
def request_referral(body: Pick, a=Depends(ready_patient)):
    pid = a["patient_id"]
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        current = state(c, pid)["status"]
        if current == "accepted":
            raise HTTPException(409, "Vous avez déjà un médecin référent.")
        if current == "pending":
            raise HTTPException(409, "Une demande est déjà en attente.")
        d = c.execute(f"SELECT name FROM doctors WHERE id=? AND {ELIGIBLE}", (body.doctor_id,)).fetchone()
        if d is None:
            raise HTTPException(409, "Ce médecin n'est pas disponible.")
        c.execute("INSERT INTO referral_requests(patient_id, doctor_id, created_at) VALUES (?,?,?)", (pid, body.doctor_id, now()))
        c.execute("INSERT INTO access_log(actor,patient_id,action,at) VALUES (?,?,?,?)",
                  (f"Patient ({a['username']})", pid, f"Demande de rattachement à {d['name']}", now()))
    return dict(ok=True)


@router.get("/referrals")
def received(doc=Depends(current_doctor)):
    """Informations essentielles seulement : ni image ni examen avant l'acceptation."""
    with db() as c:
        rows = c.execute("SELECT r.id, r.status, r.created_at, r.decided_at, p.code, p.name, p.birth_year, p.diabetes "
                         "FROM referral_requests r JOIN patients p ON p.id=r.patient_id WHERE r.doctor_id=? "
                         "AND (r.status!='pending' OR p.referent_id IS NULL) ORDER BY r.status='pending' DESC, r.id DESC LIMIT 100", (doc["id"],))
        return [dict(r) for r in rows]


@router.post("/referrals/{rid}/{action}")
def decide(rid: int, action: str, doc=Depends(current_doctor)):
    if action not in ("accept", "refuse"):
        raise HTTPException(404, "Action inconnue.")
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        r = c.execute("SELECT * FROM referral_requests WHERE id=? AND doctor_id=? AND status='pending'", (rid, doc["id"])).fetchone()
        if r is None:
            raise HTTPException(404, "Demande introuvable ou déjà traitée.")
        pid = r["patient_id"]
        if action == "accept":
            if not c.execute(f"SELECT 1 FROM doctors WHERE id=? AND {ELIGIBLE}", (doc["id"],)).fetchone():
                raise HTTPException(403, "Votre compte ne permet pas d'accepter de patient.")
            if not c.execute("UPDATE patients SET referent_id=? WHERE id=? AND referent_id IS NULL", (doc["id"], pid)).rowcount:
                raise HTTPException(409, "Ce patient a déjà un médecin référent.")
            c.execute("UPDATE exams SET doctor_id=? WHERE patient_id=? AND status='pending'", (doc["id"], pid))
        status = "accepted" if action == "accept" else "refused"
        c.execute("UPDATE referral_requests SET status=?, decided_at=? WHERE id=?", (status, now(), rid))
        c.execute("INSERT INTO access_log(actor,patient_id,action,at) VALUES (?,?,?,?)",
                  (doc["name"], pid, f"Rattachement {'accepté' if status == 'accepted' else 'refusé'}", now()))
    return dict(ok=True)
