"""
Quick replacement of ginger and chilli images with real iNaturalist photos.
Simple and fast — just picks the top research-grade photo directly.
"""
import time, requests
from pathlib import Path

IMG_DIR = Path(__file__).resolve().parent.parent / "artifacts" / "herbora-ai" / "public" / "herbs"
UA = {"User-Agent": "HerboraAI-student-project/1.0 (educational; contact: bagheltikeshwar53@gmail.com)"}

HERBS = [
    ("ginger", 122971),   # Zingiber officinale
    ("chilly",  48514),   # Capsicum annuum
]

LIC = "cc-by,cc-by-nc,cc-by-sa,cc-by-nc-sa,cc0"

def get(url, **kw):
    try:
        r = requests.get(url, headers=UA, timeout=30, **kw)
        return r
    except Exception as e:
        print(f"  error: {e}"); return None

def fetch(herb_id, taxon_id):
    print(f"\n[{herb_id}] taxon_id={taxon_id}")
    # Get top 5 research-grade observations
    r = get("https://api.inaturalist.org/v1/observations", params={
        "taxon_id": taxon_id, "quality_grade": "research", "photos": "true",
        "license": LIC, "photo_license": LIC, "per_page": 5, "order_by": "votes"
    })
    if not r or r.status_code != 200:
        print("  fetch failed"); return False

    for obs in r.json().get("results", []):
        for p in obs.get("photos", []):
            url = p.get("url", "").replace("square", "large")
            lic = p.get("license_code", "")
            if not url or not lic or lic.lower() in ("", "none"):
                continue
            img = get(url)
            if img and img.status_code == 200 and len(img.content) > 20_000:
                (IMG_DIR / f"{herb_id}.jpg").write_bytes(img.content)
                print(f"  saved {len(img.content)//1024} KB  license={lic}")
                return True
    print("  no photo found"); return False

IMG_DIR.mkdir(parents=True, exist_ok=True)
for herb_id, taxon_id in HERBS:
    fetch(herb_id, taxon_id)
    time.sleep(1)
print("\nDone.")
