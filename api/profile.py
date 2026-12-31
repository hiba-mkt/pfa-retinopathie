"""« Mon profil » : données de compte (jamais de données cliniques) pour chaque rôle."""
import hashlib, re, secrets
from datetime import date
from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, Field
from api.accounts import check_pw, hash_pw
from api.clinic import COOKIE, _hash, _session_user, db, now, router
from api.portal import COOKIE as PCOOKIE, ready_patient

with db() as _c:
    _c.execute("""CREATE TABLE IF NOT EXISTS profiles(owner TEXT PRIMARY KEY, phone TEXT, birth_date TEXT, emergency_name TEXT,
        emergency_phone TEXT, workplace TEXT, notify_email INTEGER NOT NULL DEFAULT 1, notify_appointments INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT)""")


def account(role: str, request: Request):
    """L'identité vient uniquement de la session : aucun identifiant n'est accepté du navigateur."""
    if role == "patient":
        a = ready_patient(_patient(request))
        return dict(role=role, id=a["patient_id"], owner=f"p:{a['patient_id']}", login=a["username"])
    u = _session_user(request)
    if u["role"] != role:
        raise HTTPException(403, "Accès refusé.")
    return dict(role=role, id=u["id"], owner=f"d:{u['id']}", login=u["username"])


def _patient(request):
    from api.portal import current_patient
    return current_patient(request)


class ProfileIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field("", max_length=20)
    birth_date: str = Field("", max_length=10)
    emergency_name: str = Field("", max_length=80)
    emergency_phone: str = Field("", max_length=20)
    workplace: str = Field("", max_length=120)
    notify_email: bool = True
    notify_appointments: bool = True


class PasswordIn(BaseModel):
    current: str = Field(max_length=128)
    new: str = Field(min_length=10, max_length=128)


@router.get("/profile/{role}")
def read_profile(a=Depends(account)):
    with db() as c:
        p = c.execute("SELECT * FROM profiles WHERE owner=?", (a["owner"],)).fetchone()
        u = c.execute("SELECT * FROM patients WHERE id=?" if a["role"] == "patient" else "SELECT * FROM doctors WHERE id=?", (a["id"],)).fetchone()
    out = dict(phone="", birth_date="", emergency_name="", emergency_phone="", workplace="", notify_email=True, notify_appointments=True, updated_at=None)
    if p:
        out.update({k: p[k] if p[k] is not None else "" for k in out if k != "updated_at"}, updated_at=p["updated_at"])
    out.update(name=u["name"] or "", email=a["login"], role=a["role"])
    if a["role"] == "patient":
        out["birth_year"] = u["birth_year"]
    else:
        out.update(specialty=u["verified_specialty"], pro_number=u["pro_number"], status=u["status"])
    return out


@router.put("/profile/{role}")
def save_profile(body: ProfileIn, a=Depends(account)):
    for value in (body.phone, body.emergency_phone):
        if value and not re.fullmatch(r"\+?[0-9 .-]{8,20}", value):
            raise HTTPException(422, "Numéro de téléphone invalide.")
    if body.birth_date:
        try:
            born = date.fromisoformat(body.birth_date)
        except ValueError:
            raise HTTPException(422, "Date de naissance invalide.")
        if not 1900 <= born.year or born > date.today():
            raise HTTPException(422, "Date de naissance invalide.")
    with db() as c:
        c.execute("INSERT OR REPLACE INTO profiles VALUES (?,?,?,?,?,?,?,?,?)",
                  (a["owner"], body.phone, body.birth_date, body.emergency_name, body.emergency_phone, body.workplace,
                   body.notify_email, body.notify_appointments, now()))
        if a["role"] == "patient":
            c.execute("UPDATE patients SET name=? WHERE id=?", (body.name.strip(), a["id"]))
            if body.birth_date:
                c.execute("UPDATE patients SET birth_year=? WHERE id=?", (born.year, a["id"]))
        elif a["role"] == "admin":   # le nom d'un médecin est une identité vérifiée : non modifiable ici
            c.execute("UPDATE doctors SET name=? WHERE id=?", (body.name.strip(), a["id"]))
    return read_profile(a)


def _others(c, a, request):
    """Ferme les autres sessions du compte, pas celle en cours."""
    table, column, cookie = ("patient_sessions", "patient_id", PCOOKIE) if a["role"] == "patient" else ("sessions", "doctor_id", COOKIE)
    keep = hashlib.sha256((request.cookies.get(cookie) or "").encode()).hexdigest()
    return c.execute(f"DELETE FROM {table} WHERE {column}=? AND token_hash<>?", (a["id"], keep)).rowcount


@router.post("/profile/{role}/password")
def change_password(body: PasswordIn, request: Request, a=Depends(account)):
    table, column = ("patient_accounts", "patient_id") if a["role"] == "patient" else ("doctors", "id")
    with db() as c:
        r = c.execute(f"SELECT salt, pw_hash FROM {table} WHERE {column}=?", (a["id"],)).fetchone()
        ok = secrets.compare_digest(_hash(body.current, r["salt"]), r["pw_hash"]) if a["role"] == "patient" else check_pw(body.current, r["salt"], r["pw_hash"])
        if not ok:
            raise HTTPException(403, "Mot de passe actuel incorrect.")
        salt = secrets.token_bytes(16)
        new = _hash(body.new, salt) if a["role"] == "patient" else hash_pw(body.new, salt)
        c.execute(f"UPDATE {table} SET salt=?, pw_hash=? WHERE {column}=?", (salt, new, a["id"]))
        _others(c, a, request)
    return dict(ok=True)


@router.post("/profile/{role}/sessions/revoke")
def revoke(request: Request, a=Depends(account)):
    with db() as c:
        return dict(closed=_others(c, a, request))
