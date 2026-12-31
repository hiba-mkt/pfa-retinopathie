"""Comptes : administrateur et médecins (statuts pending / approved / rejected / suspended)."""
import hashlib, hmac, re, secrets, time
from fastapi import Depends, File, Form, UploadFile, Form, HTTPException, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from api.clinic import BASE, COOKIE, FAILS, _open_session, _public, _session_user, current_admin, db, now, router

PROOFS = BASE / "justificatifs"   # jamais servi en statique
ITER = 600_000
SPECIALTIES = ["Ophtalmologie", "Médecine générale", "Endocrinologie-diabétologie", "Médecine interne", "Autre"]
MAGIC = {b"%PDF": ".pdf", b"\x89PNG": ".png", b"\xff\xd8\xff": ".jpg"}
OPEN = ("pending", "review", "info")
# action -> (statuts de départ, statut d'arrivée, motif obligatoire)
ACTIONS = {"review": (("pending", "info", "rejected", "suspended"), "review", False), "request_info": (("pending", "review"), "info", True),
           "approve": (("review",), "approved", True), "reject": (OPEN, "rejected", True),
           "suspend": (("approved",), "suspended", True), "reactivate": (("suspended",), "approved", True)}

with db() as _c:
    _c.executescript("""
CREATE TABLE IF NOT EXISTS documents(id INTEGER PRIMARY KEY, doctor_id INTEGER NOT NULL REFERENCES doctors(id), file TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY, doctor_id INTEGER NOT NULL REFERENCES doctors(id), admin_id INTEGER NOT NULL,
  admin_name TEXT NOT NULL, action TEXT NOT NULL, reason TEXT, verification TEXT, at TEXT NOT NULL);""")
    have = [r["name"] for r in _c.execute("PRAGMA table_info(doctors)")]
    for col in ("specialty", "verified_specialty"):
        if col not in have:
            _c.execute(f"ALTER TABLE doctors ADD COLUMN {col} TEXT")
    if "verified_at" not in have:
        _c.execute("ALTER TABLE doctors ADD COLUMN verified_at TEXT")
    if "viewed_by" not in [r["name"] for r in _c.execute("PRAGMA table_info(documents)")]:
        _c.execute("ALTER TABLE documents ADD COLUMN viewed_by INTEGER")
    # comptes acceptés sans vérification complète : accès suspendu jusqu'à régularisation
    unverified = "role='doctor' AND status='approved' AND verified_at IS NULL"
    _c.execute("INSERT INTO decisions(doctor_id,admin_id,admin_name,action,reason,at) SELECT id,0,'Système','suspend',"
               f"'Compte accepté sans vérification complète : à réexaminer',? FROM doctors WHERE {unverified}", (now(),))
    _c.execute(f"DELETE FROM sessions WHERE doctor_id IN (SELECT id FROM doctors WHERE {unverified})")
    _c.execute(f"UPDATE doctors SET status='suspended' WHERE {unverified}")
    _c.execute("INSERT INTO documents(doctor_id,file,at) SELECT id,proof,created_at FROM doctors WHERE proof IS NOT NULL "
               "AND proof NOT IN (SELECT file FROM documents)")


async def read_proof(proof):
    data = await proof.read(5 * 1024 * 1024 + 1)
    ext = next((e for m, e in MAGIC.items() if data.startswith(m)), None)
    if not ext or len(data) > 5 * 1024 * 1024:
        raise HTTPException(422, "Justificatif : PDF, PNG ou JPG de 5 Mo maximum.")
    return data, secrets.token_hex(16) + ext


def save_proof(c, doctor_id, data, name):
    PROOFS.mkdir(parents=True, exist_ok=True)
    (PROOFS / name).write_bytes(data)
    c.execute("INSERT INTO documents(doctor_id,file,at) VALUES (?,?,?)", (doctor_id, name, now()))


def hash_pw(password, salt):
    return f"{ITER}${hashlib.pbkdf2_hmac('sha256', password.encode(), salt, ITER).hex()}"


def check_pw(password, salt, stored):
    it, _, digest = stored.rpartition("$")   # anciens comptes : 200 000 itérations, sans préfixe
    calc = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, int(it or 200_000)).hex()
    return hmac.compare_digest(calc, digest)


class LoginIn(BaseModel):
    username: str = Field(max_length=120)
    password: str = Field(max_length=128)


@router.get("/auth/status")
def auth_status(request: Request):
    with db() as c:
        has_admin = c.execute("SELECT 1 FROM doctors WHERE role='admin'").fetchone() is not None
    try:
        user = _public(_session_user(request))
    except HTTPException:
        user = None
    return dict(has_admin=has_admin, user=user)


def credentials(username, password):
    key = "d:" + username.strip().lower()
    count, until = FAILS.get(key, (0, 0))
    if until > time.time():
        raise HTTPException(429, "Trop de tentatives : réessayez dans une minute.")
    with db() as c:
        row = c.execute("SELECT * FROM doctors WHERE lower(username)=lower(?)", (username.strip(),)).fetchone()
    if row is None or not check_pw(password, row["salt"], row["pw_hash"]):
        FAILS[key] = (count + 1, time.time() + 60 if count >= 4 else 0)
        raise HTTPException(401, "Identifiant ou mot de passe incorrect.")
    FAILS.pop(key, None)
    return row


@router.post("/auth/login")
def auth_login(body: LoginIn, response: Response):
    row = credentials(body.username, body.password)
    if row["status"] != "approved":
        with db() as c:
            d = c.execute("SELECT reason FROM decisions WHERE doctor_id=? ORDER BY id DESC", (row["id"],)).fetchone()
        why = f" Motif : {d['reason']}" if d and d["reason"] else ""
        raise HTTPException(403, {"pending": "Votre demande est en attente de validation par l'administrateur.",
                                  "review": "Votre demande est en cours de vérification.",
                                  "info": "Complément demandé." + why,
                                  "rejected": "Votre demande d'inscription a été refusée." + why,
                                  "suspended": "Votre compte est suspendu." + why}[row["status"]])
    _open_session(response, row["id"])
    return _public(row)


@router.post("/auth/complement")
async def complement(username: str = Form(..., max_length=120), password: str = Form(..., max_length=128), proof: UploadFile = File(...),
                     specialty: str = Form(""), pro_number: str = Form("", max_length=40)):
    row = credentials(username, password)
    if row["status"] != "info":
        raise HTTPException(409, "Aucun complément n'est demandé pour ce compte.")
    data, name = await read_proof(proof)
    with db() as c:
        save_proof(c, row["id"], data, name)
        c.execute("UPDATE doctors SET status='pending', specialty=COALESCE(?,specialty), pro_number=COALESCE(?,pro_number) WHERE id=?",
                  (specialty if specialty in SPECIALTIES else None, pro_number.strip() or None, row["id"]))
    return dict(ok=True)


@router.post("/auth/logout")
def auth_logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE)
    if token:
        with db() as c:
            c.execute("DELETE FROM sessions WHERE token_hash=?", (hashlib.sha256(token.encode()).hexdigest(),))
    response.delete_cookie(COOKIE, path="/")
    return dict(ok=True)


@router.post("/auth/register", status_code=201)
async def register(first_name: str = Form(..., min_length=2, max_length=60), last_name: str = Form(..., min_length=2, max_length=60),
                   email: str = Form(..., max_length=120), password: str = Form(..., min_length=10, max_length=128),
                   pro_number: str = Form(..., min_length=3, max_length=40), specialty: str = Form(...), proof: UploadFile = File(...)):
    email = email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(422, "Adresse e-mail invalide.")
    if specialty not in SPECIALTIES:
        raise HTTPException(422, "Spécialité inconnue.")
    data, name = await read_proof(proof)
    salt = secrets.token_bytes(16)
    with db() as c:
        if c.execute("SELECT 1 FROM doctors WHERE lower(username)=?", (email,)).fetchone():
            raise HTTPException(409, "Un compte ou une demande existe déjà pour cette adresse.")
        if c.execute("SELECT COUNT(*) FROM doctors WHERE status IN ('pending','review','info')").fetchone()[0] >= 50:
            raise HTTPException(429, "Trop de demandes en attente. Réessayez plus tard.")
        cur = c.execute("INSERT INTO doctors(username,name,salt,pw_hash,created_at,role,status,pro_number,specialty) VALUES (?,?,?,?,?,'doctor','pending',?,?)",
                        (email, f"{first_name.strip()} {last_name.strip()}", salt, hash_pw(password, salt), now(), pro_number.strip(), specialty))
        save_proof(c, cur.lastrowid, data, name)
    return dict(ok=True)


@router.get("/admin/doctors")
def doctors(admin=Depends(current_admin)):
    with db() as c:
        rows = c.execute("SELECT id,name,username AS email,pro_number,specialty,verified_specialty,verified_at,status,created_at "
                         "FROM doctors WHERE role='doctor' ORDER BY status<>'pending', id DESC").fetchall()
    return [dict(r) for r in rows]


@router.get("/admin/doctors/{did}")
def doctor_detail(did: int, admin=Depends(current_admin)):
    with db() as c:
        docs = c.execute("SELECT id,at,viewed_by IS NOT NULL AS viewed FROM documents WHERE doctor_id=? ORDER BY id", (did,)).fetchall()
        log = c.execute("SELECT admin_name,action,reason,verification,at FROM decisions WHERE doctor_id=? ORDER BY id DESC", (did,)).fetchall()
    return dict(documents=[dict(r) for r in docs], history=[dict(r) for r in log])


@router.get("/admin/documents/{doc_id}")
def document(doc_id: int, admin=Depends(current_admin)):
    with db() as c:
        r = c.execute("SELECT file FROM documents WHERE id=?", (doc_id,)).fetchone()
        if r and (PROOFS / r["file"]).is_file():
            c.execute("UPDATE documents SET viewed_by=? WHERE id=?", (admin["id"], doc_id))
    if not r or not (PROOFS / r["file"]).is_file():
        raise HTTPException(404, "Document introuvable.")
    return FileResponse(PROOFS / r["file"], filename="justificatif" + r["file"][-4:], content_disposition_type="inline",
                        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"})


class Decision(BaseModel):
    reason: str = Field("", max_length=500)
    organism: str = Field("", max_length=150)
    reference: str = Field("", max_length=150)
    specialty: str = ""
    confirmed: bool = False
    identity_ok: bool = False
    number_ok: bool = False
    document_ok: bool = False


@router.post("/admin/doctors/{did}/{action}")
def decide(did: int, action: str, body: Decision, admin=Depends(current_admin)):
    if action not in ACTIONS:
        raise HTTPException(404, "Action inconnue.")
    allowed, new, needs_reason = ACTIONS[action]
    reason = body.reason.strip()
    if needs_reason and len(reason) < 5:
        raise HTTPException(422, "Un motif est obligatoire (5 caractères minimum).")
    with db() as c:
        r = c.execute("SELECT * FROM doctors WHERE id=? AND role='doctor'", (did,)).fetchone()
        if not r or r["status"] not in allowed:
            raise HTTPException(409, "Action impossible dans le statut actuel.")
        if action == "reactivate" and not r["verified_at"]:
            raise HTTPException(409, "Compte jamais vérifié : commencez une vérification.")
        check = None
        if action == "approve":
            missing = []
            doc = c.execute("SELECT viewed_by FROM documents WHERE doctor_id=? ORDER BY id DESC", (did,)).fetchone()
            if not (r["pro_number"] or "").strip(): missing.append("numéro d'inscription")
            if r["specialty"] not in SPECIALTIES: missing.append("spécialité déclarée")
            if body.specialty not in SPECIALTIES: missing.append("spécialité confirmée")
            if not doc: missing.append("justificatif")
            elif doc["viewed_by"] != admin["id"] or not body.document_ok: missing.append("examen du dernier justificatif")
            if not body.identity_ok: missing.append("vérification de l'identité")
            if not body.number_ok: missing.append("vérification du numéro")
            if not body.confirmed: missing.append("confirmation de l'organisme")
            if len(body.organism.strip()) < 5: missing.append("organisme")
            if len(body.reference.strip()) < 3: missing.append("référence de la réponse")
            if missing:
                raise HTTPException(422, "Acceptation impossible. Il manque : " + ", ".join(missing) + ".")
            check = (f"identité, numéro {r['pro_number']}, justificatif et spécialité ({body.specialty}) vérifiés ; "
                     f"{body.organism.strip()} ; référence : {body.reference.strip()}")
            c.execute("UPDATE doctors SET verified_specialty=?, verified_at=? WHERE id=?", (body.specialty, now(), did))
        elif action in ("review", "request_info", "reject"):
            c.execute("UPDATE doctors SET verified_specialty=NULL, verified_at=NULL WHERE id=?", (did,))
        c.execute("UPDATE doctors SET status=?, decided_by=?, decided_at=? WHERE id=?", (new, admin["id"], now(), did))
        c.execute("INSERT INTO decisions(doctor_id,admin_id,admin_name,action,reason,verification,at) VALUES (?,?,?,?,?,?,?)",
                  (did, admin["id"], f"{admin['name']} ({admin['username']})", action, reason or "Début de la vérification", check, now()))
        if new != "approved":
            c.execute("DELETE FROM sessions WHERE doctor_id=?", (did,))
    return dict(status=new)
