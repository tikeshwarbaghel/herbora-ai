"""
HERBORA AI - make the Identify result text herb-specific.
Fills the 'traditional_uses' and 'safety_notes' columns of ml-service/herbs.csv from the detailed herb data.
Run from the project root:   python update_identify_text.py      (a backup herbs.csv.bak is created)
Then restart the ML service (stop-all.bat, start-all.bat).
"""
import csv, json, re, shutil, pathlib
ROOT = pathlib.Path(__file__).resolve().parent
CSV = ROOT / "ml-service" / "herbs.csv"
DET = ROOT / "artifacts" / "herbora-ai" / "src" / "lib" / "herb-details.json"

details = json.load(open(DET, encoding="utf-8"))
def key_of(sci):
    w = re.sub(r"\(.*?\)", " ", sci).split()
    two = " ".join(w[:2]).lower().replace(".", "")
    return [two, " ".join(w[:3]).lower(), two.split(" ")[0] if two else ""]

raw = open(CSV, encoding="utf-8-sig", newline="").read()
rows = list(csv.DictReader(raw.splitlines(True)))
fields = list(rows[0].keys())
import os
if not os.path.exists(str(CSV) + ".bak"): shutil.copy(CSV, str(CSV) + ".bak")
changed = 0
for r in rows:
    sci = r.get("scientific_name", "").strip()
    d = next((details[k] for k in key_of(sci) if k in details), None) if sci else None
    if not d: continue
    r["traditional_uses"] = " ".join(d["uses"][:4])
    r["safety_notes"] = " ".join(d["cautions"])
    changed += 1
with open(CSV, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
    w.writeheader(); w.writerows(rows)
print(f"done: {changed} of {len(rows)} herbs updated (backup: herbs.csv.bak)")
