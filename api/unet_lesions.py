"""Détection typée des lésions avec le U-Net entraîné sur IDRiD (outputs/models/lesions_unet.pt).
Sans ce fichier, detect() renvoie None et l'application garde son fonctionnement actuel."""
import pathlib

import cv2
import numpy as np

PATH = pathlib.Path("outputs/models/lesions_unet.pt")
NAMES = ["Microanévrisme", "Hémorragie", "Exsudat dur", "Exsudat mou"]
SIZE, PATCH = 1440, 512
_model = None


def detect(img_rgb):
    global _model
    if not PATH.exists():
        return None
    try:
        import torch
        from src.dataset import resize_crop          # même recadrage que l'image affichée
        if _model is None:
            _model = torch.jit.load(str(PATH), map_location="cpu").eval()
        img = cv2.resize(resize_crop(img_rgb, SIZE), (SIZE, SIZE))
        x = (img / 255.0 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
        x = torch.from_numpy(x.astype(np.float32).transpose(2, 0, 1))
        out, n = torch.zeros(4, SIZE, SIZE), torch.zeros(SIZE, SIZE)
        steps = list(range(0, SIZE - PATCH, 384)) + [SIZE - PATCH]
        with torch.no_grad():
            for top in steps:
                for left in steps:
                    p = torch.sigmoid(_model(x[None, :, top:top + PATCH, left:left + PATCH]))[0]
                    out[:, top:top + PATCH, left:left + PATCH] += p
                    n[top:top + PATCH, left:left + PATCH] += 1
        prob = (out / n).numpy()
        found = []
        for k, name in enumerate(NAMES):
            count, lab, st, _ = cv2.connectedComponentsWithStats((prob[k] > 0.5).astype(np.uint8))
            for i in range(1, count):
                left, top, w, h, area = (int(v) for v in st[i])
                if area < 8:
                    continue
                score = float(prob[k][top:top + h, left:left + w][lab[top:top + h, left:left + w] == i].mean())
                found.append(dict(type=k, name=name, x=left / SIZE, y=top / SIZE, w=w / SIZE, h=h / SIZE, score=score))
        return sorted(found, key=lambda d: -d["score"])[:150]
    except Exception as e:                            # ne doit jamais bloquer l'enregistrement d'un examen
        print("Détection des lésions impossible :", e)
        return None
