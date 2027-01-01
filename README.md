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

La page de connexion est le point d'entrée de l'application. La barre supérieure permet de choisir entre l'espace patient, l'espace médecin et l'administration. Le panneau de gauche résume le parcours du patient en trois étapes : importer une image de fond d'œil, la faire analyser par l'IA, puis faire valider le résultat par un médecin. Le panneau de droite permet de se connecter ou de créer un compte. Un menu permet aussi de changer la langue de l'interface (français, anglais ou arabe), dont la traduction est encore partielle.

### Espace patient
![Espace patient](docs/screenshots/patient.png)

L'espace patient regroupe les fonctionnalités de suivi dans un menu unique : analyse, avis du médecin, évolution, dossier, rendez-vous et profil. Sur la page d'analyse, le patient indique l'œil concerné et dépose une ou plusieurs images de fond d'œil au format JPG ou PNG. Après l'analyse, la zone « Où le modèle regarde » aide à visualiser les régions de l'image qui ont influencé la prédiction. Un message rappelle que ce résultat, non vérifié par un médecin, ne constitue pas un diagnostic. Un assistant reste accessible pour répondre aux questions.

### Espace médecin
![Espace médecin](docs/screenshots/medecin.png)

Le tableau de bord offre au médecin une vue d'ensemble de son activité : patients suivis, examens réalisés, examens en attente de validation et cas sévères à vérifier. La file de validation prioritaire présente, pour chaque examen, le patient, la date, l'œil et le degré de rétinopathie proposé par l'IA. Un graphique montre la répartition des examens par degré. Le menu latéral donne accès aux demandes de patients, aux dossiers médicaux, aux comptes rendus, aux rendez-vous et à la signature. La décision finale revient toujours au médecin.

### Administration
![Espace administrateur](docs/screenshots/admin.png)

L'espace d'administration permet de superviser la plateforme. Des indicateurs affichent le nombre de patients, de médecins, d'examens et de validations en attente. Un tableau avec recherche liste les examens avec le médecin référent, le résultat de l'IA, la conclusion médicale et le statut. L'administrateur peut aussi consulter les patients, les médecins et le journal d'activité, et gérer les comptes des médecins depuis un onglet dédié.