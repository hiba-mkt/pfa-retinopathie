# Détection de la rétinopathie diabétique à partir d'images de fond d'œil (PFA)

Prototype complet : exploration des données, prétraitement, classification binaire (RD / normal) et par stades (0 à 4),
évaluation médicale, analyse d'erreurs, explicabilité (Grad-CAM + Occlusion), test de robustesse, API FastAPI et interface React.

> Outil de recherche. Ne remplace pas l'avis d'un ophtalmologue.

## Structure
```
data/aptos/            <- à remplir : train.csv + train_images/ (APTOS 2019, Kaggle)
src/config.py          chemins, graine (42), noms des stades
src/dataset.py         découpage 70/15/15 stratifié, prétraitement, augmentation       (R2, R3)
src/model.py           ResNet50 / EfficientNet-B0 / DenseNet121 (transfer learning)     (R4, R8, R9)
src/train.py           entraînement + gestion du déséquilibre (none/weighted/sampler/focal) (R10)
src/metrics.py         sensibilité, spécificité, AUC, F1, kappa quadratique              (R5)
src/explore.py         exploration du dataset                                           (R1)
src/evaluate.py        évaluation sur le TEST + 12 erreurs commentables                 (R5, R6)
src/compare.py         tableau comparatif des expériences                               (R9, R10)
src/explain.py         Grad-CAM vs Occlusion sur exemples bien/mal classés              (R7, R11)
src/robustness.py      flou, obscurité, bruit, JPEG, faible contraste                   (R13)
api/main.py            API FastAPI (prédiction + explications)                          (R12)
frontend/              interface React (Vite)                                           (R12)
outputs/               résultats générés (graphiques, métriques, modèles)
```

## Installation
```powershell
# Windows PowerShell (macOS/Linux : source .venv/bin/activate)
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```
GPU NVIDIA : installez d'abord PyTorch CUDA depuis https://pytorch.org, puis le reste.

## Données
Téléchargez APTOS 2019 (https://www.kaggle.com/c/aptos2019-blindness-detection) et placez :
`data/aptos/train.csv` et `data/aptos/train_images/*.png`.

## Pipeline
```bash
python -m src.explore                                                        # R1
python -m src.train --task binary --arch efficientnet_b0 --imbalance none
python -m src.train --task binary --arch efficientnet_b0 --imbalance weighted
python -m src.train --task binary --arch resnet50 --imbalance weighted       # comparaison d'architectures
python -m src.train --task multiclass --arch efficientnet_b0 --imbalance none
python -m src.train --task multiclass --arch efficientnet_b0 --imbalance weighted
python -m src.train --task multiclass --arch efficientnet_b0 --imbalance sampler
python -m src.evaluate --run binary_efficientnet_b0_weighted_ben             # une fois par run
python -m src.compare
python -m src.explain --run binary_efficientnet_b0_weighted_ben --n 4
python -m src.robustness --run binary_efficientnet_b0_weighted_ben
```
Le nom d'un run est `{task}_{arch}_{imbalance}_{preprocess}` (dossier `outputs/runs/`).

## Application
```bash
# terminal 1 (racine du projet, venv activé)
uvicorn api.main:app --port 8000
# terminal 2
cd frontend && npm install && npm run dev      # http://localhost:5173
```
Choisir les modèles servis : variables `PFA_BINARY_RUN` et `PFA_MULTICLASS_RUN` (nom du run), sinon le premier trouvé.

## Choix de conception (à justifier avec VOS résultats dans le rapport)
- **Recadrage + redimensionnement** : supprime les bandes noires, uniformise les caméras.
- **Ben Graham / CLAHE** : renforce le contraste des lésions (comparez `--preprocess ben|clahe|none`).
- **Augmentation** : flips, rotation libre, zoom, luminosité (le fond d'œil n'a pas d'orientation).
- **Métriques** : sensibilité prioritaire (un malade raté coûte plus cher qu'une fausse alerte) ; seuil choisi sur la VALIDATION (sensibilité >= 95 %) ; QWK pour les stades (ordinal).
- **Test** : jamais utilisé pour l'entraînement, le choix du modèle ni du seuil.
- **Limites à discuter** : un seul dataset (pas de test externe), doublons possibles, déséquilibre des stades, qualité d'image variable, cartes XAI qualitatives (comparer Grad-CAM/Occlusion, ne pas sur-interpréter).

## Références à citer
APTOS 2019 (Kaggle) ; He et al. 2016 (ResNet) ; Tan & Le 2019 (EfficientNet) ; Huang et al. 2017 (DenseNet) ;
Selvaraju et al. 2017 (Grad-CAM) ; Zeiler & Fergus 2014 (occlusion) ; Graham 2015 (prétraitement Kaggle DR) ; PyTorch, torchvision, FastAPI, React.

## Captures d'écran

### Connexion
![Page de connexion](docs/screenshots/connexion.png)

La page de connexion donne accès à l'application. Des onglets séparent l'espace patient, l'espace médecin et l'administration.

### Espace patient
![Espace patient](docs/screenshots/patient.png)

Le patient importe une image de fond d'œil et lance son analyse par l'IA. Il peut aussi demander l'avis de son médecin, suivre son évolution et gérer ses rendez-vous. Le résultat automatique ne constitue pas un diagnostic.

### Espace médecin
![Espace médecin](docs/screenshots/medecin.png)

Le médecin suit ses patients depuis son tableau de bord. Il examine les images, valide ou corrige les résultats de l'IA et rédige les comptes rendus.

### Administration
![Espace administrateur](docs/screenshots/admin.png)

L'administrateur contrôle les accès à la plateforme, notamment la validation des comptes médecins. Il supervise aussi les patients, les médecins, les examens et le journal d'activité. Il supervise aussi les patients, les médecins, les examens et le journal d'activité.