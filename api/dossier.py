"""Dossier médical de chaque patient : rempli par le patient ou le médecin, lu par l'assistant."""
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from api.clinic import current_doctor, db, now
from api.portal import ready_patient

router = APIRouter(prefix="/api")
LABELS = dict(sex="Sexe", diabetes_since="Diabète depuis (année)", hba1c="Dernière HbA1c (%)", blood_pressure="Tension artérielle",
              treatments="Traitements en cours", allergies="Allergies", history="Antécédents médicaux", eye_history="Antécédents des yeux")

with db() as _c:
    _c.execute("CREATE TABLE IF NOT EXISTS medical_files(patient_id INTEGER PRIMARY KEY REFERENCES patients(id) ON DELETE CASCADE, "
               "data TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)")


class MedicalFile(BaseModel):
    birth_year: int | None = Field(None, ge=1900, le=2100)
    diabetes: str = Field("", max_length=40)
    sex: str = Field("", max_length=20)
    diabetes_since: str = Field("", max_length=4)
    hba1c: str = Field("", max_length=10)
    blood_pressure: str = Field("", max_length=20)
    treatments: str = Field("", max_length=600)
    allergies: str = Field("", max_length=300)
    history: str = Field("", max_length=800)
    eye_history: str = Field("", max_length=800)
    last_eye_exam: str = Field("", pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    dr_history: str = Field("", max_length=40)
    eye_treatments: str = Field("", max_length=400)
    no_allergy: bool = False


def read(c, pid):
    p = c.execute("SELECT birth_year, diabetes FROM patients WHERE id=?", (pid,)).fetchone()
    if p is None:
        raise HTTPException(404, "Patient introuvable.")
    row = c.execute("SELECT * FROM medical_files WHERE patient_id=?", (pid,)).fetchone()
    data = json.loads(row["data"]) if row else {}
    return dict(data, birth_year=p["birth_year"], diabetes=p["diabetes"] or "",
                updated_at=row["updated_at"] if row else None, updated_by=row["updated_by"] if row else None)


def summary(c, pid):
    """Lignes destinées à l'assistant : uniquement les champs remplis."""
    d = read(c, pid)
    return "\n".join(f"{label} : {d[k]}" for k, label in LABELS.items() if d.get(k))


def write(pid, body, author):
    data = body.model_dump()
    birth, diabetes = data.pop("birth_year"), data.pop("diabetes")
    with db() as c:
        before = read(c, pid)
        c.execute("UPDATE patients SET birth_year=?, diabetes=? WHERE id=?", (birth, diabetes, pid))
        c.execute("INSERT OR REPLACE INTO medical_files VALUES (?,?,?,?)", (pid, json.dumps(data, ensure_ascii=False), now(), author))
        after = read(c, pid)
        changed = [NAMES.get(k, k) for k in body.model_dump() if (before.get(k) or "") != (after.get(k) or "")]
        if changed:
            c.execute("INSERT INTO medical_history(patient_id,at,by,fields) VALUES (?,?,?,?)", (pid, now(), author, ", ".join(changed)))
        return after


@router.get("/portal/file")
def my_file(a=Depends(ready_patient)):
    with db() as c:
        return read(c, a["patient_id"])


@router.put("/portal/file")
def save_my_file(body: MedicalFile, a=Depends(ready_patient)):
    return write(a["patient_id"], body, "le patient")


@router.get("/patients/{pid}/file")
def patient_file(pid: int, doc=Depends(current_doctor)):
    with db() as c:
        return read(c, pid)


@router.put("/patients/{pid}/file")
def save_patient_file(pid: int, body: MedicalFile, doc=Depends(current_doctor)):
    return write(pid, body, "le médecin")


# ------------------------------------------------------------------ historique des modifications
with db() as _c:
    _c.execute("CREATE TABLE IF NOT EXISTS medical_history(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE, "
               "at TEXT NOT NULL, by TEXT NOT NULL, fields TEXT NOT NULL)")

NAMES = dict(LABELS, birth_year="Année de naissance", diabetes="Type de diabète", last_eye_exam="Dernier fond d'œil",
             dr_history="Antécédent de rétinopathie", eye_treatments="Traitements oculaires", no_allergy="Aucune allergie connue")


def _history(c, pid):
    return [dict(r) for r in c.execute("SELECT at, by, fields FROM medical_history WHERE patient_id=? ORDER BY id DESC LIMIT 30", (pid,))]


@router.get("/portal/file/history")
def my_history(a=Depends(ready_patient)):
    with db() as c:
        return _history(c, a["patient_id"])


@router.get("/patients/{pid}/file/history")
def patient_history(pid: int, doc=Depends(current_doctor)):
    with db() as c:
        return _history(c, pid)
