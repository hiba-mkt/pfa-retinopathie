"""Comparaison chronologique des examens d'un patient, calculée par le code (aucun texte généré par le modèle de langage)."""
import json
import re

TYPES = ["microanévrismes", "hémorragies", "exsudats durs", "exsudats mous"]
GRADES = ["aucune", "légère", "modérée", "sévère", "proliférante"]
ASKS = re.compile(r"[ée]volu|compar|aggrav|am[ée]lior|progress|a chang|changement|nouvelles? l[ée]sion|disparu", re.I)
MINE = re.compile(r"\b(mon|ma|mes|je|j['’]ai)\b|depuis|patient|examen|analyse|r[ée]sultat|l[ée]sions? (ont|d[ée]tect|disparu)|nouvelles? l[ée]sion", re.I)
CAUTION = ("\n\n**Prudence** : le modèle de lésions est un prototype peu précis. Les nombres de zones peuvent varier selon la qualité, "
           "le cadrage ou l'éclairage de la photo. Les lésions ne sont pas suivies une par une : seuls les nombres par type sont comparés. "
           "**Seul un ophtalmologue peut confirmer une évolution clinique.**")


def asks_evolution(text):
    return bool(ASKS.search(text) and MINE.search(text))


def _date(d):
    return "/".join(reversed(d.split("-")))


def _state(e):
    """(degré, origine, nombres de lésions ou None si la détection n'a pas été faite)"""
    reviewed = e["status"] != "pending"
    grade = e["final_grade"] if reviewed else e["ai_grade"]
    info = json.loads(e["lesions_json"] or "{}") or {}
    counts = None
    if "typed" in info:
        counts = [sum(t["type"] == k for t in info["typed"]) for k in range(4)]
    return grade, "validé par un médecin" if reviewed else "estimation de l'IA non vérifiée", counts


def _describe(e):
    grade, origin, counts = _state(e)
    degree = "degré non déterminé" if grade is None else f"degré {grade} ({GRADES[grade]})"
    if counts is None:
        lesions = "détection des lésions non disponible"
    else:
        lesions = ", ".join(f"{t} : {n}" for t, n in zip(TYPES, counts) if n) or "aucune zone détectée"
    return f"- {_date(e['exam_date'])} : {degree}, {origin}\n  Lésions : {lesions}"


def _changes(old, new):
    g0, o0, c0 = _state(old)
    g1, o1, c1 = _state(new)
    out = []
    if g0 is None or g1 is None:
        out.append("Degré : comparaison impossible (non déterminé).")
    else:
        word = "inchangé" if g0 == g1 else ("plus élevé" if g1 > g0 else "plus bas")
        out.append(f"Degré {word} ({g0} → {g1})." + (" Les deux résultats n'ont pas la même origine (IA et médecin)." if o0 != o1 else ""))
    if c0 is None or c1 is None:
        out.append("Lésions : comparaison impossible, la détection manque sur au moins un des deux examens.")
        return out
    for name, a, b in zip(TYPES, c0, c1):
        if a == 0 and b > 0:
            out.append(f"Nouveau type détecté : {name} ({b} zone(s)).")
        elif a > 0 and b == 0:
            out.append(f"Plus détecté : {name} ({a} → 0). Cela ne prouve pas leur disparition.")
        elif a != b:
            out.append(f"{name.capitalize()} : {'plus' if b > a else 'moins'} de zones détectées ({a} → {b}).")
        elif a:
            out.append(f"{name.capitalize()} : même nombre de zones ({a}).")
    if not any(c0) and not any(c1):
        out.append("Aucune zone détectée sur les deux examens.")
    return out


def report(c, pid):
    rows = c.execute("SELECT * FROM exams WHERE patient_id=? ORDER BY exam_date, id", (pid,)).fetchall()
    if not rows:
        return "Aucune analyse rétinienne n'est enregistrée : je ne peux donc décrire aucune évolution."
    if len(rows) == 1:
        return ("Une seule analyse est disponible : **une comparaison n'est pas encore possible**.\n\n" + _describe(rows[0])
                + "\n\n**Seul un ophtalmologue peut confirmer une évolution clinique.**")
    out, compared = ["**Suivi chronologique de vos analyses**"], False
    for eye in dict.fromkeys(r["eye"] for r in rows):
        exams = [r for r in rows if r["eye"] == eye]
        out.append(f"\n**{eye}**")
        out += [_describe(e) for e in exams]
        if eye == "Non précisé":
            out.append("Pas de comparaison : l'œil n'est pas précisé, il peut s'agir d'yeux différents.")
        elif len(exams) == 1:
            out.append("Une seule analyse pour cet œil : comparaison pas encore possible.")
        else:
            compared = True
            for old, new in zip(exams, exams[1:]):
                same = " (même date : il ne s'agit probablement pas d'une évolution)" if old["exam_date"] == new["exam_date"] else ""
                out.append(f"\nDu {_date(old['exam_date'])} au {_date(new['exam_date'])}{same} :")
                out += [f"• {x}" for x in _changes(old, new)]
    if not compared:
        out.append("\nAucune paire d'analyses du même œil : je ne conclus à aucune évolution.")
    return "\n".join(out) + CAUTION
