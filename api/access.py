"""Médecin référent, autorisations d'accès et journal des dossiers."""
import time
from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field
from api.clinic import current_admin, current_doctor, db, now, router

DAYS = 30   # durée d'une autorisation accordée

with db() as _c:
    _c.executescript("""
CREATE TABLE IF NOT EXISTS access_requests(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id), reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL, decided_at TEXT, decided_by TEXT, expires REAL);
CREATE TABLE IF NOT EXISTS access_log(id INTEGER PRIMARY KEY, actor TEXT NOT NULL, patient_id INTEGER, action TEXT NOT NULL, at TEXT NOT NULL);""")
    if "referent_id" not in [r["name"] for r in _c.execute("PRAGMA table_info(patients)")]:
        _c.execute("ALTER TABLE patients ADD COLUMN referent_id INTEGER REFERENCES doctors(id)")
        _c.execute("UPDATE patients SET referent_id=created_by WHERE created_by IN (SELECT id FROM doctors WHERE role='doctor')")
    if "doctor_id" not in [r["name"] for r in _c.execute("PRAGMA table_info(exams)")]:
        _c.execute("ALTER TABLE exams ADD COLUMN doctor_id INTEGER REFERENCES doctors(id)")
        _c.execute("UPDATE exams SET doctor_id=(SELECT referent_id FROM patients WHERE id=exams.patient_id)")
    _c.executescript("""
CREATE TRIGGER IF NOT EXISTS patient_referent AFTER INSERT ON patients WHEN NEW.referent_id IS NULL BEGIN
  UPDATE patients SET referent_id=(SELECT id FROM doctors WHERE id=NEW.created_by AND role='doctor') WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS exam_doctor AFTER INSERT ON exams BEGIN
  UPDATE exams SET doctor_id=(SELECT referent_id FROM patients WHERE id=NEW.patient_id) WHERE id=NEW.id; END;""")


def level(c, doctor_id, pid):
    if c.execute("SELECT 1 FROM patients WHERE id=? AND referent_id=?", (pid, doctor_id)).fetchone():
        return "referent"
    if c.execute("SELECT 1 FROM access_requests WHERE patient_id=? AND doctor_id=? AND status='granted' AND expires>?",
                 (pid, doctor_id, time.time())).fetchone():
        return "granted"
    return None


def log(c, actor, pid, action):
    c.execute("INSERT INTO access_log(actor,patient_id,action,at) VALUES (?,?,?,?)",
              (f"{actor['name']} ({actor['username']})", pid, action, now()))


def enforce(request, doctor):
    """Appelé par current_doctor : contrôle toute route qui vise un patient ou un examen."""
    params = request.path_params
    if "pid" not in params and "eid" not in params:
        return
    method, path = request.method, request.url.path
    with db() as c:
        if "eid" in params:
            row = c.execute("SELECT patient_id FROM exams WHERE id=?", (params["eid"],)).fetchone()
            if row is None:
                raise HTTPException(404, "Examen introuvable.")
            pid = row["patient_id"]
        else:
            pid = int(params["pid"])
        lv = level(c, doctor["id"], pid)
        ok = lv == "referent" or (lv == "granted" and (method == "GET" and not path.endswith("/log") or path.endswith(("/comments", "/review"))))
        if "/image" not in path:
            log(c, doctor, pid, f"{'' if ok else 'REFUSÉ : '}{method} {path}")
    if not ok:
        raise HTTPException(403, "Accès non autorisé à ce dossier. Demandez une autorisation au médecin référent." if lv is None
                            else "Action réservée au médecin référent.")


class RequestIn(BaseModel):
    patient_id: int
    reason: str = Field(min_length=5, max_length=300)


@router.post("/access-requests")
def ask(body: RequestIn, doc=Depends(current_doctor)):
    with db() as c:
        if not c.execute("SELECT 1 FROM patients WHERE id=? AND referent_id IS NOT NULL", (body.patient_id,)).fetchone():
            raise HTTPException(409, "Ce patient n'a pas de médecin référent : contactez l'administrateur.")
        if level(c, doc["id"], body.patient_id) or c.execute("SELECT 1 FROM access_requests WHERE patient_id=? AND doctor_id=? AND status='pending'",
                                                            (body.patient_id, doc["id"])).fetchone():
            raise HTTPException(409, "Vous avez déjà un accès ou une demande en cours.")
        c.execute("INSERT INTO access_requests(patient_id,doctor_id,reason,created_at) VALUES (?,?,?,?)",
                  (body.patient_id, doc["id"], body.reason.strip(), now()))
        log(c, doc, body.patient_id, "Demande d'accès")
    return dict(ok=True)


@router.get("/access-requests")
def requests(doc=Depends(current_doctor)):
    with db() as c:
        rows = c.execute("""SELECT a.*, p.code, p.name AS patient, d.name AS doctor, p.referent_id=? AS mine FROM access_requests a
          JOIN patients p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id WHERE p.referent_id=? OR a.doctor_id=? ORDER BY a.id DESC""",
                         (doc["id"], doc["id"], doc["id"])).fetchall()
    return [dict(r) for r in rows]


@router.post("/access-requests/{rid}/{action}")
def answer(rid: int, action: str, doc=Depends(current_doctor)):
    new = {"grant": ("pending", "granted"), "refuse": ("pending", "refused"), "revoke": ("granted", "revoked")}.get(action)
    with db() as c:
        r = c.execute("SELECT a.* FROM access_requests a JOIN patients p ON p.id=a.patient_id WHERE a.id=? AND p.referent_id=?", (rid, doc["id"])).fetchone()
        if not new or not r or r["status"] != new[0]:
            raise HTTPException(403, "Décision réservée au médecin référent, sur une demande en cours.")
        c.execute("UPDATE access_requests SET status=?, decided_at=?, decided_by=?, expires=? WHERE id=?",
                  (new[1], now(), doc["name"], time.time() + DAYS * 86400, rid))
        log(c, doc, r["patient_id"], f"Autorisation : {new[1]} (demande {rid})")
    return dict(status=new[1])


@router.get("/patients/{pid}/log")
def patient_log(pid: int, doc=Depends(current_doctor)):
    with db() as c:
        return [dict(r) for r in c.execute("SELECT actor,action,at FROM access_log WHERE patient_id=? ORDER BY id DESC LIMIT 100", (pid,))]


@router.get("/admin/patients")
def admin_patients(admin=Depends(current_admin)):
    with db() as c:
        return [dict(r) for r in c.execute("SELECT id,code,name,referent_id FROM patients ORDER BY code")]


class ReferentIn(BaseModel):
    doctor_id: int


@router.post("/admin/patients/{pid}/referent")
def set_referent(pid: int, body: ReferentIn, admin=Depends(current_admin)):
    with db() as c:
        d = c.execute("SELECT name FROM doctors WHERE id=? AND role='doctor' AND status='approved' AND verified_at IS NOT NULL", (body.doctor_id,)).fetchone()
        if not d or not c.execute("SELECT 1 FROM patients WHERE id=?", (pid,)).fetchone():
            raise HTTPException(409, "Choisissez un patient existant et un médecin vérifié.")
        c.execute("UPDATE patients SET referent_id=? WHERE id=?", (body.doctor_id, pid))
        c.execute("UPDATE exams SET doctor_id=? WHERE patient_id=? AND doctor_id IS NULL", (body.doctor_id, pid))
        log(c, admin, pid, f"Médecin référent : {d['name']}")
    return dict(ok=True)


# ------------------------------------------------------------------ supervision : vue d'ensemble réservée à l'administrateur
@router.get("/admin/overview")
def admin_overview(admin=Depends(current_admin)):
    with db() as c:
        def rows(sql):
            return [dict(r) for r in c.execute(sql)]
        out = dict(
            doctors=rows("SELECT id, name, status, verified_specialty, "
                         "(SELECT COUNT(*) FROM patients p WHERE p.referent_id = d.id) AS patients, "
                         "(SELECT COUNT(*) FROM exams e WHERE e.reviewed_by = d.id) AS reviewed, "
                         "(SELECT COUNT(*) FROM exams e JOIN patients p ON p.id = e.patient_id "
                         "  WHERE p.referent_id = d.id AND e.status = 'pending') AS pending "
                         "FROM doctors d WHERE role = 'doctor' ORDER BY name"),
            patients=rows("SELECT p.id, p.code, p.name, d.name AS doctor, "
                          "(SELECT COUNT(*) FROM exams e WHERE e.patient_id = p.id) AS exams "
                          "FROM patients p LEFT JOIN doctors d ON d.id = p.referent_id ORDER BY p.code"),
            exams=rows("SELECT e.id, e.exam_date, e.eye, e.status, e.ai_detected, e.ai_grade, e.final_detected, e.final_grade, "
                       "e.reviewed_at, p.code, p.name, d.name AS doctor, v.name AS reviewer FROM exams e "
                       "JOIN patients p ON p.id = e.patient_id LEFT JOIN doctors d ON d.id = p.referent_id "
                       "LEFT JOIN doctors v ON v.id = e.reviewed_by ORDER BY e.exam_date DESC, e.id DESC"),
            log=rows("SELECT l.id, l.actor, l.action, l.at, p.code FROM access_log l "
                     "LEFT JOIN patients p ON p.id = l.patient_id ORDER BY l.id DESC LIMIT 200"),
        )
        log(c, admin, None, "Supervision : consultation de la vue d'ensemble")
    return out
