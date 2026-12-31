"""Signature et cachet : images fournies par le médecin lui-même, jamais générées."""
import base64

import cv2
import numpy as np
from fastapi import Depends, File, HTTPException, UploadFile

from api.clinic import current_doctor, current_ophthalmologist, db, now, router
from api.portal import ready_patient

with db() as _c:
    _c.execute("CREATE TABLE IF NOT EXISTS doctor_marks(doctor_id INTEGER NOT NULL REFERENCES doctors(id), kind TEXT NOT NULL, "
               "png BLOB NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(doctor_id, kind))")

KINDS = ("signature",)


def _marks(c, doctor_id):
    found = {r["kind"]: "data:image/png;base64," + base64.b64encode(r["png"]).decode()
             for r in c.execute("SELECT kind, png FROM doctor_marks WHERE doctor_id=?", (doctor_id,))}
    return {k: found.get(k) for k in KINDS}


def _validator(c, exam):
    if exam is None or exam["status"] == "pending" or exam["reviewed_by"] is None:
        raise HTTPException(404, "Examen validé introuvable.")
    d = c.execute("SELECT name, verified_specialty FROM doctors WHERE id=?", (exam["reviewed_by"],)).fetchone()
    return dict(name=d["name"], specialty=d["verified_specialty"], **_marks(c, exam["reviewed_by"]))


@router.get("/signature")
def my_marks(doc=Depends(current_ophthalmologist)):
    with db() as c:
        row = c.execute("SELECT updated_at FROM doctor_marks WHERE doctor_id=? AND kind='signature'", (doc["id"],)).fetchone()
        return dict(_marks(c, doc["id"]), updated_at=row["updated_at"] if row else None)


@router.put("/signature/{kind}")
async def save_mark(kind: str, file: UploadFile = File(...), doc=Depends(current_ophthalmologist)):
    data = await file.read(2_000_001)
    if kind not in KINDS:
        raise HTTPException(404, "Élément inconnu.")
    if len(data) > 2_000_000 or not data.startswith((b"\x89PNG", b"\xff\xd8\xff")):
        raise HTTPException(400, "Envoyez une image PNG ou JPG de 2 Mo au maximum.")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
    if img is None or img.std() < 1:
        raise HTTPException(400, "Image illisible ou vide.")
    scale = min(1.0, 800 / max(img.shape[:2]))
    if scale < 1:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    png = cv2.imencode(".png", img)[1].tobytes()
    with db() as c:
        c.execute("INSERT OR REPLACE INTO doctor_marks VALUES (?,?,?,?)", (doc["id"], kind, png, now()))
    return dict(ok=True)


@router.delete("/signature/{kind}")
def delete_mark(kind: str, doc=Depends(current_ophthalmologist)):
    with db() as c:
        c.execute("DELETE FROM doctor_marks WHERE doctor_id=? AND kind=?", (doc["id"], kind))
    return dict(ok=True)


@router.get("/exams/{eid}/validator")
def validator_for_doctor(eid: int, doc=Depends(current_doctor)):      # accès au dossier vérifié par current_doctor
    with db() as c:
        return _validator(c, c.execute("SELECT status, reviewed_by FROM exams WHERE id=?", (eid,)).fetchone())


@router.get("/portal/exams/{eid}/validator")
def validator_for_patient(eid: int, a=Depends(ready_patient)):
    with db() as c:
        return _validator(c, c.execute("SELECT status, reviewed_by FROM exams WHERE id=? AND patient_id=?", (eid, a["patient_id"])).fetchone())
