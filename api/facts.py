"""Listes calculées depuis la base : le modèle de langage ne trie pas les patients."""
import re

from api.access import level
from api.clinic import db

NAMES = {0: "aucune rétinopathie", 1: "légère", 2: "modérée", 3: "sévère", 4: "proliférante"}
GRADES = [(r"s[ée]v[èe]re|grave", (3, 4)), (r"(?<!non )(?<!non-)prolif[ée]rant", (4,)), (r"mod[ée]r[ée]", (2,)),
          (r"l[ée]g[èe]re?", (1,)), (r"(?:degr[ée]|stade|grade)\s*([0-4])", None)]


def data_answer(question, owner):
    """Réponse exacte pour les questions de tri d'un médecin ; None pour les autres."""
    if not owner.startswith("d:"):
        return None
    q = question.lower()
    wanted = None
    if re.search(r"\b(patients?|qui)\b", q):
        for pattern, grades in GRADES:
            m = re.search(pattern, q)
            if m:
                wanted = grades or (int(m.group(1)),)
                break
    priority = re.search(r"(à|a) valider|priorit", q)
    activity = re.search(r"activit[ée]", q)
    if wanted is None and not priority and not activity:
        return None
    me = int(owner[2:])
    with db() as c:
        rows = [r for r in c.execute("SELECT e.*, COALESCE(p.name, p.code) AS who FROM exams e JOIN patients p ON p.id=e.patient_id "
                                     "ORDER BY e.exam_date, e.id").fetchall() if level(c, me, r["patient_id"])]

    def grade(e):
        return e["ai_grade"] if e["status"] == "pending" else e["final_grade"]

    def lines(exams):
        """Une ligne par patient : ses yeux sont regroupés, pour ne pas répéter son nom."""
        groups = {}
        for e in exams:
            groups.setdefault(e["patient_id"], []).append(e)
        out = []
        for group in groups.values():
            parts = []
            for e in group:
                g = grade(e)
                eye = "œil non précisé" if e["eye"] == "Non précisé" else e["eye"].lower()
                label = f"degré {g}" if g is not None else "degré non précisé"
                source = "IA, à vérifier" if e["status"] == "pending" else "validé"
                day = "/".join(reversed(e["exam_date"].split("-")))
                parts.append(f"{eye} {label} ({day}, {source})")
            out.append(f"- {group[0]['who']} : " + " ; ".join(parts))
        return "\n".join(out)

    if activity and wanted is None and not priority:
        pending = sum(e["status"] == "pending" for e in rows)
        return (f"Votre activité :\n- Patients avec au moins un examen : {len({e['patient_id'] for e in rows})}\n"
                f"- Examens : {len(rows)}\n- À valider : {pending}\n- Validés ou corrigés : {len(rows) - pending}")
    if priority and wanted is None:
        pending = sorted((e for e in rows if e["status"] == "pending"),
                         key=lambda e: -(grade(e) if grade(e) is not None else (3.5 if e["ai_detected"] else 0)))
        return "Examens à valider, les plus graves d'abord :\n" + lines(pending) if pending else "Aucun examen en attente de validation."
    latest = {(e["patient_id"], e["eye"]): e for e in rows}   # dernier examen de chaque œil
    found = [e for e in latest.values() if grade(e) in wanted]
    label = " ou ".join(f"{g} ({NAMES[g]})" for g in wanted)
    if not found:
        return f"Aucun patient n'a un degré {label} sur son dernier examen."
    return f"Dernier examen de degré {label} :\n" + lines(found)
