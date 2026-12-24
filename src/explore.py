"""R1 : exploration du jeu de données -> outputs/exploration/ (graphiques + statistiques)."""
import cv2
import matplotlib
import pandas as pd
from PIL import Image

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from src.config import *
from src.dataset import find_image, read_rgb, resize_crop


def main():
    out = OUT_DIR / "exploration"
    out.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(CSV_PATH)

    # 1) Distribution des classes
    counts = df.diagnosis.value_counts().sort_index()
    print("Distribution des classes :\n", pd.DataFrame({"n": counts, "%": (100 * counts / len(df)).round(1)}))
    plt.figure(figsize=(7, 4))
    plt.bar(STAGES, counts.values, color="#2f6f8f")
    plt.xticks(rotation=20); plt.ylabel("Nombre d'images"); plt.title("Distribution des stades")
    plt.tight_layout(); plt.savefig(out / "class_distribution.png", dpi=150); plt.close()

    # 2) Tailles et types de fichiers
    paths = [find_image(i) for i in df.id_code]
    sizes = pd.DataFrame([Image.open(p).size for p in paths], columns=["width", "height"])
    sizes["ext"] = [p.suffix for p in paths]
    print("\nTailles d'images :\n", sizes.describe().round(0))
    print("Types de fichiers :", sizes.ext.value_counts().to_dict())
    sizes.to_csv(out / "image_sizes.csv", index=False)

    # 3) Qualité (luminosité / netteté) sur un échantillon
    sample = df.sample(min(300, len(df)), random_state=SEED)
    rows = []
    for _, r in sample.iterrows():
        g = cv2.cvtColor(cv2.resize(read_rgb(find_image(r.id_code)), (512, 512)), cv2.COLOR_RGB2GRAY)
        rows.append(dict(diagnosis=r.diagnosis, brightness=g[g > 10].mean() if (g > 10).any() else 0,
                         sharpness=cv2.Laplacian(g, cv2.CV_64F).var()))
    q = pd.DataFrame(rows)
    q.to_csv(out / "quality_stats.csv", index=False)
    print("\nQualité moyenne par stade :\n", q.groupby("diagnosis").mean().round(1))

    # 4) Exemples par stade
    fig, ax = plt.subplots(5, 4, figsize=(10, 12))
    for c in range(5):
        ex = df[df.diagnosis == c].sample(4, random_state=SEED)
        for k, (_, r) in enumerate(ex.iterrows()):
            ax[c, k].imshow(resize_crop(read_rgb(find_image(r.id_code)), 256)); ax[c, k].axis("off")
        ax[c, 0].set_title(STAGES[c], loc="left", fontsize=10)
    plt.tight_layout(); plt.savefig(out / "examples.png", dpi=120); plt.close()
    print(f"\nRésultats sauvegardés dans {out}")


if __name__ == "__main__":
    main()
