# Herbora AI

**Ayurvedic herb knowledge and image-based identification.**
A B.Tech minor project at Chhattisgarh Institute of Technology, Bilaspur (C.G.), Department of Computer Science & Engineering.

Herbora AI is a web application with a library of **80 Indian medicinal herbs**. Each herb has a profile with its botanical name, local names, traditional uses, constituents, preparations, research references (DOI / PubMed) and safety notes. A user can also upload a photo of a plant, and the app suggests which herb it is, together with the top-3 matches and a confidence score.

> **Educational use only.** Herbora AI is a learning tool, not medical advice. Always confirm a plant and consult a qualified practitioner before using any herb.

## Features

- **Herb library** with filters (family, plant part, category) and keyword search that tolerates typos.
- **Herb profile pages**: overview, local names, parts used, traditional uses, constituents, preparations, research summary, precautions and linked references.
- **Image identification** (Identify page): upload a photo, get the predicted herb, a confidence value and the top-3 matches. Low-confidence images and non-plant images are rejected instead of forced into a herb.
- **Sign-in** with Clerk, light and dark theme.

## How the identification works

1. The photo is sent from the web app to the Express API server, which forwards it to the ML service.
2. The ML service (FastAPI) turns the image into a 768-dimensional vector using the **BioCLIP 2** vision encoder (`open_clip`).
3. A small **linear classification head** (softmax regression) predicts one of the herb classes or a "Not a plant" class.
4. If the confidence is below **0.6**, or the top class is "Not a plant", the app shows "no match" instead of a herb.

### Results

| Test | Result |
|---|---|
| DIMPSAR test split (6,900 images, 80 classes, 4,830 / 1,035 / 1,035 split) | 97.39% accuracy, 97.03% macro F1 |
| Non-plant images rejected at threshold 0.6 | 100% |
| Held-out real photos from iNaturalist (about 10 per herb, never used for training) | about 90% top-1 |

Encoder comparison on the same split and the same head (accuracy on real web photos):

| Encoder | DIMPSAR accuracy | Web-photo accuracy |
|---|---|---|
| MobileNetV2 (frozen) | 89.95% | 5.41% |
| MobileNetV2 (fine-tuned) | 96.14% | 6.91% |
| CLIP ViT-B/16 | 91.69% | 9.68% |
| BioCLIP ViT-B/16 | 98.74% | 31.53% |
| **BioCLIP 2 ViT-L/14 (used)** | 97.87% | **54.95%** |

The head was then retrained on about 30 research-grade iNaturalist photos per herb (with the old weights kept as an anchor), which raised top-1 on held-out real photos from about 58% to about 90%.

### Known limitations

- The iNaturalist photos used for training and testing come from the same source, so the real-photo accuracy is an optimistic estimate.
- Some herbs are still weak on real photos (for example Lemon and Tulsi, which are mixed up with look-alike plants).
- The DIMPSAR label `ashoka` contains leaves that look like *Polyalthia longifolia* (False Ashoka), not *Saraca asoca*. A fix for this is in progress.
- The model only knows the herbs in the library.

## Project structure

```
Herbora_ai/
├── artifacts/
│   ├── herbora-ai/        React + Vite frontend (port 5173)
│   └── api-server/        Express API server (port 3001)
├── ml-service/            FastAPI service: BioCLIP 2 + linear head (port 8000)
│   ├── main.py
│   ├── head.npz           classification head weights
│   ├── config.json        class names, threshold, embedding model
│   └── herbs.csv          herb records
├── scripts/               data scripts (build_herbs.py builds the library from herbs.csv)
├── train_head_v4.py       retrains the head on real iNaturalist photos
├── herb_realphoto_test.py real-photo test for every herb
├── start-all.bat / stop-all.bat
└── pnpm-workspace.yaml
```

## Run it locally (Windows)

**Requirements:** Node.js, pnpm, Python 3.10+, PostgreSQL, and a Clerk account for sign-in.

1. **Install packages**
   ```powershell
   pnpm install --ignore-scripts
   ```
2. **Environment variables**: copy `.env.example` to `.env` and fill in your own values (database URL and Clerk keys). Never commit `.env`.
3. **ML service**: create a virtual environment and install the packages that `ml-service/main.py` imports (`fastapi`, `uvicorn`, `torch`, `open_clip_torch`, `numpy`, `pandas`, `pillow`). The first start downloads the BioCLIP 2 weights from Hugging Face, which is a large download.
   ```powershell
   cd ml-service
   python -m venv venv2
   .\venv2\Scripts\Activate.ps1
   pip install fastapi uvicorn torch open_clip_torch numpy pandas pillow
   uvicorn main:app --port 8000
   ```
4. **Start everything** (from the project root; wait about two minutes for the model to load):
   ```powershell
   .\start-all.bat
   ```
   Then open `http://localhost:5173`. Stop with `stop-all.bat`.

### Rebuild the herb library

Edit `ml-service/herbs.csv`, then run (internet needed, it fetches Wikipedia text and Wikimedia / iNaturalist photos with open licences):

```powershell
python scripts\build_herbs.py
```

### Retrain and test the model

```powershell
python herb_realphoto_test.py --per-herb 10   # needs the ML service running
python train_head_v4.py --skip none            # writes new weights to ml-service/v4_out/
```

## Tech stack

React, Vite, TypeScript, Express, Drizzle ORM and PostgreSQL, Clerk, FastAPI, PyTorch, open_clip (BioCLIP 2), NumPy, pandas.

## Data and references

- **DIMPSAR**: Pushpa BR, Rani NS (2023). *DIMPSAR: Dataset for Indian medicinal plant species analysis and recognition.* Data in Brief 49, 109388. https://doi.org/10.1016/j.dib.2023.109388
- **BioCLIP 2**: Gu J., Stevens S., et al. (2025). *BioCLIP 2: Emergent properties from scaling hierarchical contrastive learning.*
- **BioCLIP**: Stevens S., et al. (2024). *BioCLIP: A vision foundation model for the tree of life.* CVPR 2024.
- Herb text and references are summaries from open sources (Wikipedia, Kew Plants of the World Online, PubMed). Photos carry their own open licences and are credited on each herb profile.

## Team

Tikeshwar Baghel, Simran Bhardwaj, Ritika Soni, Ashwini Kumar Minj, Arpita Khalkho, Angel Masih

Project guide: Prof. Prince Sahu, Assistant Professor, Department of CSE
