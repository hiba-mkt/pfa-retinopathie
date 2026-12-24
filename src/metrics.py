"""Métriques adaptées au contexte médical.
Rater un malade (faux négatif) est bien plus grave qu'une fausse alerte (faux positif) :
on suit donc surtout la SENSIBILITÉ, avec la spécificité, l'AUC et le F1 (robustes au déséquilibre)."""
import numpy as np
from sklearn.metrics import (accuracy_score, cohen_kappa_score, confusion_matrix, f1_score,
                             recall_score, roc_auc_score)


def binary_metrics(y, p, thr=0.5):
    pred = (p >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return dict(threshold=float(thr), accuracy=float(accuracy_score(y, pred)),
                sensitivity=float(tp / max(tp + fn, 1)), specificity=float(tn / max(tn + fp, 1)),
                precision=float(tp / max(tp + fp, 1)), f1=float(f1_score(y, pred)),
                auc=float(roc_auc_score(y, p)), tn=int(tn), fp=int(fp), fn=int(fn), tp=int(tp))


def pick_threshold(y, p, target_sens=0.95):
    """Seuil choisi sur la VALIDATION : le plus haut seuil qui garde une sensibilité >= cible."""
    best = 0.01
    for t in np.linspace(0.01, 0.99, 99):
        pred = (p >= t).astype(int)
        sens = ((pred == 1) & (y == 1)).sum() / max((y == 1).sum(), 1)
        if sens >= target_sens:
            best = t
    return float(best)


def multiclass_metrics(y, probs):
    pred = probs.argmax(1)
    labels = list(range(probs.shape[1]))
    return dict(accuracy=float(accuracy_score(y, pred)),
                macro_f1=float(f1_score(y, pred, average="macro")),
                qwk=float(cohen_kappa_score(y, pred, weights="quadratic")),
                recall_per_class=recall_score(y, pred, average=None, labels=labels).tolist(),
                confusion=confusion_matrix(y, pred, labels=labels).tolist())
