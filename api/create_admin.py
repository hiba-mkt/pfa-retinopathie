"""Installation : python -m api.create_admin"""
import getpass, secrets
from api.accounts import hash_pw
from api.clinic import db, now

with db() as c:
    if c.execute("SELECT 1 FROM doctors WHERE role='admin' AND status='approved'").fetchone():
        raise SystemExit("Un administrateur existe déjà.")
user = input("Identifiant administrateur : ").strip()
pw = getpass.getpass("Mot de passe (12 caractères minimum) : ")
if len(user) < 3 or len(pw) < 12 or pw != getpass.getpass("Confirmer : "):
    raise SystemExit("Identifiant trop court, mot de passe trop court ou confirmation différente.")
salt = secrets.token_bytes(16)
with db() as c:
    c.execute("INSERT INTO doctors(username,name,salt,pw_hash,is_admin,created_at,role,status) VALUES (?,?,?,?,1,?,'admin','approved')",
              (user, "Administrateur", salt, hash_pw(pw, salt), now()))
print("Administrateur créé.")
