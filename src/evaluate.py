"""R5, R6 : évaluation sur le jeu de test + analyse des erreurs.
Exemple : python -m src.evaluate --run binary_efficientnet_b0_weighted_ben"""
import argparse
import json

import matplotlib
import numpy as np
import pandas as pd
from sklearn.metrics import roc_curve
from torch.utils.data import DataLoader

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from src.config import *
from src.dataset import RetinaDataset, find_image, get_splits, read_rgb, resize_crop
from src.metrics import binary_metrics, multiclass_metrics, pick_threshold
from src.utils import get_device, load_run, predict


def plot_confusion(cm, labels, path, title):
    cm = np.array(cm)
    plt.figure(figsize=(5.5, 4.5))
    plt.imshow(cm, cmap="Blues")
    plt.xticks(range(len(labels)), labels, rotation=30, ha="right"); plt.yticks(range(len(labels)), labels)
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            plt.text(j, i, cm[i, j], ha="center", va="center", color="white" if cm[i, j] > cm.max() / 2 else "black")
    plt.xlabel("Prédit"); plt.ylabel("Réel"); plt.title(title)
    plt.tight_layout(); plt.savefig(path, dpi=140); plt.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    ap.add_argument("--workers", type=int, default=2)
    a = ap.parse_args()
    dev = get_device()
    run = RUNS_DIR / a.run
    model, cfg = load_run(run, dev)
    df = get_splits()

    def loader(split):
        ds = RetinaDataset(df[df.split == split], cfg["task"], False, cfg["size"], cfg["preprocess"])
        return DataLoader(ds, 32, num_workers=a.workers)

    pv, yv, _ = predict(model, loader("val"), dev)
    pt, yt, ids = predict(model, loader("test"), dev)
    res = {}

    if cfg["task"] == "binary":
        thr = pick_threshold(yv, pv[:, 1], 0.95)      # seuil choisi sur la validation, jamais sur le test
        res["threshold"] = thr
        res["test_thr_0.5"] = binary_metrics(yt, pt[:, 1], 0.5)
        res["test_operating"] = binary_metrics(yt, pt[:, 1], thr)
        s = res["test_operating"]
        res["summary"] = {k: s[k] for k in ("sensitivity", "specificity", "auc", "f1")}
        pred = (pt[:, 1] >= thr).astype(int)
        labels = ["Normal", "RD"]
        cm = [[s["tn"], s["fp"]], [s["fn"], s["tp"]]]
        fpr, tpr, _ = roc_curve(yt, pt[:, 1])
        plt.figure(figsize=(4.5, 4.5)); plt.plot(fpr, tpr); plt.plot([0, 1], [0, 1], "--", color="gray")
        plt.xlabel("1 - spécificité"); plt.ylabel("Sensibilité"); plt.title(f"ROC (AUC = {s['auc']:.3f})")
        plt.tight_layout(); plt.savefig(run / "roc.png", dpi=140); plt.close()
    else:
        m = multiclass_metrics(yt, pt)
        res["test"] = m
        res["summary"] = {k: m[k] for k in ("qwk", "macro_f1", "accuracy")}
        pred = pt.argmax(1)
        labels, cm = STAGES, m["confusion"]
    plot_confusion(cm, labels, run / "confusion_matrix.png", "Matrice de confusion (test)")

    conf = pt[np.arange(len(pt)), pred]
    pd.DataFrame(dict(id_code=ids, y_true=yt, y_pred=pred, confidence=conf)).to_csv(run / "predictions.csv", index=False)

    # R6 : les 12 erreurs les plus "sûres d'elles" (les plus instructives)
    wrong = np.where(pred != yt)[0]
    wrong = wrong[np.argsort(-conf[wrong])][:12]
    fig, ax = plt.subplots(3, 4, figsize=(13, 10))
    for k, axis in enumerate(ax.ravel()):
        axis.axis("off")
        if k < len(wrong):
            i = wrong[k]
            axis.imshow(resize_crop(read_rgb(find_image(ids[i])), 256))
            axis.set_title(f"{ids[i]}\nréel : {labels[yt[i]]} | prédit : {labels[pred[i]]}\nconfiance {conf[i]:.2f}", fontsize=8)
    plt.tight_layout(); plt.savefig(run / "errors.png", dpi=110); plt.close()
    print(f"{len(np.where(pred != yt)[0])} erreurs sur {len(yt)} images de test")

    (run / "metrics.json").write_text(json.dumps(res, indent=2))
    print(json.dumps(res["summary"], indent=2))


if __name__ == "__main__":
    main()
