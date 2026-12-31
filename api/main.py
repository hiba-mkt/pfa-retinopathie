"""API FastAPI : reçoit une image de fond d'oeil, renvoie prédiction + explications (R12).
Lancer depuis la racine du projet : uvicorn api.main:app --port 8000"""
import base64
import json
import os
import threading

import cv2
import numpy as np
import torch
from starlette.concurrency import run_in_threadpool
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from src.config import RUNS_DIR, STAGES
from src.dataset import enhance, resize_crop, to_tensor
from src.explain import GradCAM, agreement, occlusion_map, overlay
from src.model import target_layer
from src.utils import get_device, load_run

app = FastAPI(title="Dépistage de la rétinopathie diabétique - prototype")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"], allow_headers=["*"])
device = get_device()
MODELS = {}
LOCK = threading.Lock()      # les hooks Grad-CAM modifient le modèle : une requête à la fois


def _find_run(task):
    name = os.getenv(f"PFA_{task.upper()}_RUN")         # ex. PFA_BINARY_RUN=binary_efficientnet_b0_weighted_ben
    if name:
        return RUNS_DIR / name
    for d in sorted(RUNS_DIR.glob(f"{task}_*")):
        if (d / "best.pt").exists():
            return d
    return None


@app.on_event("startup")
def load_models():
    for task in ("binary", "multiclass"):
        run = _find_run(task)
        if run is not None and (run / "best.pt").exists():
            model, cfg = load_run(run, device)
            thr = 0.5
            if (run / "metrics.json").exists():
                thr = json.loads((run / "metrics.json").read_text()).get("threshold", 0.5)
            MODELS[task] = dict(model=model, cfg=cfg, thr=thr, name=run.name)
            print(f"Modèle {task} chargé : {run.name}")


def b64(img):
    ok, buf = cv2.imencode(".png", cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return "data:image/png;base64," + base64.b64encode(buf).decode()


def quality(img):
    """Contrôle qualité simple (heuristiques) : netteté (variance du Laplacien) et luminosité moyenne."""
    g = cv2.cvtColor(cv2.resize(img, (512, 512)), cv2.COLOR_RGB2GRAY)
    sharp = float(cv2.Laplacian(g, cv2.CV_64F).var())
    bright = float(g[g > 10].mean()) if (g > 10).any() else 0.0
    warns = []
    if sharp < 20:
        warns.append("Image possiblement floue : la prédiction peut être peu fiable.")
    if bright < 40:
        warns.append("Image très sombre : la prédiction peut être peu fiable.")
    if bright > 200:
        warns.append("Image surexposée : la prédiction peut être peu fiable.")
    return dict(sharpness=round(sharp, 1), brightness=round(bright, 1), warnings=warns)


@app.get("/api/health")
def health():
    return dict(status="ok", device=str(device), models={k: v["name"] for k, v in MODELS.items()})


@app.post("/api/predict")
async def predict_image(file: UploadFile = File(...)):
    if "binary" not in MODELS:
        raise HTTPException(503, "Aucun modèle binaire trouvé : entraînez d'abord un modèle (voir README).")
    # le calcul part dans un autre fil : le serveur continue de répondre aux autres pages
    return await run_in_threadpool(_predict, await file.read())


def _predict(data):
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "Fichier illisible : envoyez une image JPG ou PNG.")
    img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

    with LOCK:
        b = MODELS["binary"]
        size = b["cfg"]["size"]
        base = resize_crop(img, size)
        x = to_tensor(enhance(base, size, b["cfg"]["preprocess"]))[None].to(device)
        with torch.no_grad():
            p_dr = float(torch.softmax(b["model"](x), 1)[0, 1])
        gc = GradCAM(b["model"], target_layer(b["model"], b["cfg"]["arch"]))
        try:
            cam = gc(x, 1)
        finally:
            gc.remove()
        occ = occlusion_map(b["model"], x, 1)
        pear, iou = agreement(cam, occ)
        pear, iou = (None if v != v else v for v in (pear, iou))

        stage = None
        if "multiclass" in MODELS:
            m = MODELS["multiclass"]
            xs = to_tensor(enhance(resize_crop(img, m["cfg"]["size"]), m["cfg"]["size"], m["cfg"]["preprocess"]))[None].to(device)
            with torch.no_grad():
                probs = torch.softmax(m["model"](xs), 1)[0].cpu().numpy()
            stage = dict(label=STAGES[int(probs.argmax())], probs=[dict(label=s, p=float(p)) for s, p in zip(STAGES, probs)])

    return dict(
        dr_detected=p_dr >= b["thr"], probability=p_dr, threshold=b["thr"], stage=stage, quality=quality(img),
        agreement=dict(pearson=pear, iou_top20=iou),
        images=dict(original=b64(base), gradcam=b64(overlay(base, cam)), occlusion=b64(overlay(base, occ))),
    )


@app.get("/api/model-info")
def model_info():
    """Mod?les servis et leurs m?triques de test (lues dans metrics.json)."""
    out = {}
    for task, m in MODELS.items():
        mp = RUNS_DIR / m["name"] / "metrics.json"
        summary = json.loads(mp.read_text()).get("summary") if mp.exists() else None
        out[task] = dict(name=m["name"], arch=m["cfg"]["arch"], threshold=m["thr"], metrics=summary)
    return out


@app.get("/api/threshold-info")
def threshold_info():
    """Sensibilité / spécificité mesurées sur le test pour le seuil de validation et pour le seuil standard 0,5."""
    import json
    from src.config import RUNS_DIR
    b = MODELS.get("binary")
    if b is None:
        return {}
    mp = RUNS_DIR / b["name"] / "metrics.json"
    m = json.loads(mp.read_text()) if mp.exists() else {}
    pick = lambda d: {k: d[k] for k in ("threshold", "sensitivity", "specificity")} if d else None
    return dict(validation=pick(m.get("test_operating")), standard=pick(m.get("test_thr_0.5")))


# Espace médecin (comptes, patients, examens, validation, commentaires, localisation)
from api.clinic import router as clinic_router
app.include_router(clinic_router)


# ------------------------------------------------------------------ une seule identité par navigateur
@app.middleware("http")
async def one_role_per_browser(request, call_next):
    response = await call_next(request)
    sent = response.headers.get("set-cookie", "")
    for mine, other in (("pfa_session", "pfa_patient"), ("pfa_patient", "pfa_session")):
        if sent.startswith(mine + "=") and not sent.startswith(mine + '=""'):      # connexion, pas déconnexion
            response.delete_cookie(other, path="/")
    return response
