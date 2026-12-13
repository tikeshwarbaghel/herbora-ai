"""
1. Fix ginger + chilli images using Wikimedia Commons (curated, high-quality).
2. Remove 'Ganigale' duplicate (same plant as Ekka - Calotropis gigantea)
   from herbs.generated.ts by patching the file directly.
"""
import requests, time
from pathlib import Path

IMG_DIR = Path(__file__).resolve().parent.parent / "artifacts" / "herbora-ai" / "public" / "herbs"
UA = {"User-Agent": "HerboraAI-student-project/1.0 (educational; contact: bagheltikeshwar53@gmail.com)"}

WIKI_IMAGES = [
    # (herb_id, wikipedia_page_title)
    ("ginger", "Zingiber_officinale"),
    ("chilly", "Capsicum_annuum"),
]

def get(url, **kw):
    try:
        return requests.get(url, headers=UA, timeout=30, **kw)
    except Exception as e:
        print(f"  error: {e}"); return None

def fetch_wiki_image(herb_id: str, page_title: str) -> bool:
    print(f"\n[{herb_id}] Fetching Wikipedia image for: {page_title}")
    r = get(f"https://en.wikipedia.org/api/rest_v1/page/summary/{page_title}")
    if not r or r.status_code != 200:
        print("  summary fetch failed"); return False
    j = r.json()
    src = (j.get("originalimage") or {}).get("source", "")
    if not src or src.lower().endswith((".svg", ".tif", ".tiff")):
        print(f"  no usable image in summary (src={src[:60]})"); return False
    
    print(f"  image url: {src[:80]}...")
    img = get(src)
    if not img or img.status_code != 200 or len(img.content) < 10_000:
        print(f"  download failed"); return False
    
    out = IMG_DIR / f"{herb_id}.jpg"
    out.write_bytes(img.content)
    print(f"  ✓ saved {len(img.content)//1024} KB → {out.name}")
    return True

IMG_DIR.mkdir(parents=True, exist_ok=True)
for herb_id, title in WIKI_IMAGES:
    fetch_wiki_image(herb_id, title)
    time.sleep(0.5)

print("\nDone with images.")

