"""
Fix painting/illustration images → real iNaturalist photos
for 8 specific herbs.

Run from repo root:
    python scripts/fix_real_photos.py
"""
import time
import requests
from pathlib import Path

IMG_DIR = Path(__file__).resolve().parent.parent / "artifacts" / "herbora-ai" / "public" / "herbs"
UA = {"User-Agent": "HerboraAI-student-project/1.0 (educational; contact: bagheltikeshwar53@gmail.com)"}

HERBS = [
    ("pepper",    "Piper nigrum"),
    ("sampige",   "Magnolia champaca"),
    ("chilly",    "Capsicum annuum"),
    ("ginger",    "Zingiber officinale"),
    ("nerale",    "Syzygium cumini"),
    ("papaya",    "Carica papaya"),
    ("licorice",  "Glycyrrhiza glabra"),
    ("coriender", "Coriandrum sativum"),
]

LIC = "cc-by,cc-by-nc,cc-by-sa,cc-by-nc-sa,cc0"

def get(url, **kw):
    for attempt in range(5):
        try:
            r = requests.get(url, headers=UA, timeout=60, **kw)
            if r.status_code in (429, 503):
                print(f"  rate-limited, waiting {6*(attempt+1)}s…")
                time.sleep(6 * (attempt + 1))
                continue
            return r
        except Exception as e:
            print(f"  request error: {e}")
            time.sleep(3)
    return None


def inat_real_photo(herb_id: str, sci: str) -> bool:
    """Download a real CC-licensed research-grade observation photo from iNaturalist."""
    print(f"\n[{herb_id}] Searching iNaturalist for: {sci}")

    # 1. Find the taxon id
    r = get("https://api.inaturalist.org/v1/taxa", params={"q": sci, "rank": "species", "per_page": 5})
    if not r or r.status_code != 200:
        print("  taxa lookup failed")
        return False
    results = r.json().get("results", [])
    pick = next((x for x in results if x.get("name", "").lower() == sci.lower()), results[0] if results else None)
    if not pick:
        print("  taxon not found")
        return False
    taxon_id = pick["id"]
    print(f"  taxon_id={taxon_id}  name={pick.get('name')}")

    # 2. Try the default photo first (if it has a valid CC license)
    ph = pick.get("default_photo") or {}
    url, lic = ph.get("medium_url"), ph.get("license_code")
    if url and lic and lic.lower() not in ("", "none"):
        print(f"  using default_photo (license={lic})")
    else:
        # 3. Fall back to best research-grade CC observation
        time.sleep(1)
        url, lic = None, None
        o = get("https://api.inaturalist.org/v1/observations", params={
            "taxon_id": taxon_id, "quality_grade": "research", "photos": "true",
            "license": LIC, "photo_license": LIC, "per_page": 10, "order_by": "votes"})
        if o and o.status_code == 200:
            for obs in o.json().get("results", []):
                for p0 in obs.get("photos", []):
                    p_url = p0.get("url", "")
                    p_lic = p0.get("license_code", "")
                    if p_url and p_lic and p_lic.lower() not in ("", "none"):
                        url = p_url.replace("square", "medium")
                        lic = p_lic
                        break
                if url:
                    break
        if not url:
            print("  no CC photo found")
            return False
        print(f"  using observation photo (license={lic})")

    # 4. Download
    img = get(url)
    if not img or img.status_code != 200 or len(img.content) < 3000:
        print(f"  download failed (status={getattr(img, 'status_code', 'N/A')})")
        return False

    out_path = IMG_DIR / f"{herb_id}.jpg"
    out_path.write_bytes(img.content)
    print(f"  ✓ saved {len(img.content)//1024} KB → {out_path.name}")
    return True


def main():
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    success, failed = [], []
    for herb_id, sci in HERBS:
        ok = inat_real_photo(herb_id, sci)
        (success if ok else failed).append(herb_id)
        time.sleep(1.2)  # polite delay between requests

    print("\n" + "="*50)
    print(f"Done. Success ({len(success)}): {success}")
    print(f"Failed ({len(failed)}):  {failed}")


if __name__ == "__main__":
    main()

