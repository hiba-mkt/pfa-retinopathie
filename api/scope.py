"""L'assistant ne répond qu'aux sujets liés à la rétinopathie diabétique et à l'application."""
import json
import re
import urllib.request

REFUSAL = ("Je suis spécialisé uniquement dans la rétinopathie diabétique. Je peux vous aider sur cette maladie, "
           "le diabète et les yeux, ou vos examens dans l'application.")
# sujets évidents : acceptés sans interroger le modèle
IN_SCOPE = re.compile(r"r[ée]tin|diab[èe]t|glyc[ée]mi|insuline|hba1c|ophtalm|fond d.(œ|oe)il|\b(œil|oeil|yeux|vue|vision)\b|"
                      r"\b(examens?|analyses?|dossiers?|r[ée]sultats?|patients?|degr[ée]s?|d[ée]pistage|rendez-vous|compte[- ]rendu|document)\b|"
                      r"\b(stades?|grades?|s[ée]v[èe]res?|s[ée]v[ée]rit[ée]|mod[ée]r[ée]e?s?|l[ée]g[èe]res?|(non[- ])?prolif[ée]rant\w*|l[ée]sions?|an[ée]vrismes?|h[ée]morragies?|"
                      r"exsudats?|n[ée]ovaisseaux|macula\w*|(œ|oe)d[èe]me|vitr[ée]e?|laser|anti[- ]?vegf|grad[- ]?cam|consultation|traitements?)\b|"
                      r"\b(activit[ée]|r[ée]sum\w*|valider|suivi|m[ée]decin)\b|"
                      r"\b(couleurs? des cadres|consulter|termes m[ée]dicaux|complications|sympt[ôo]mes)\b|"
                      r"^\s*(bonjour|bonsoir|salut|salam|hello|merci)\b[\s!.,?]*$", re.I)
GUARD = ("Tu filtres les questions d'une application sur la rétinopathie diabétique. Réponds par un seul mot : OUI ou NON. "
         "OUI : rétinopathie diabétique, diabète, santé des yeux, examens ou utilisation de l'application, "
         "ou suite directe d'une question précédente sur ces sujets. NON : tout autre sujet (géographie, histoire, code, cuisine, etc.).")


def off_topic(question, history, url, key, model):
    """Renvoie le message de refus si la question est hors sujet, sinon None."""
    if IN_SCOPE.search(question):
        return None
    previous = [m["content"][:200] for m in history[:-1] if m["role"] == "user"][-2:]
    payload = dict(model=model, stream=False, temperature=0, max_tokens=5, messages=[
        dict(role="system", content=GUARD),
        dict(role="user", content=f"Questions précédentes : {previous}\nNouvelle question : {question[:500]}")])
    headers = {"Content-Type": "application/json", "User-Agent": "pfa-retinopathie"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{url}/chat/completions", json.dumps(payload).encode(), headers), timeout=60) as r:
            verdict = json.load(r)["choices"][0]["message"]["content"].strip().upper()
    except Exception as e:
        print("Filtre de sujet indisponible :", e)
        return None   # la consigne du modèle principal reste active
    return REFUSAL if verdict.lstrip(" *\"'").startswith("NON") else None
