"""
HERBORA AI - real-photo test for EVERY herb.

For each herb in ml-service/herbs.csv it
  1. downloads N real, research-grade photos from iNaturalist (different observers),
  2. sends each photo to the running ML service (same as the Identify page),
  3. writes a per-herb accuracy table + the exact mistakes (e.g. Lemon -> Guava).

Run from the project root, with the ML service running (start-all.bat):
    python herb_realphoto_test.py                 # all herbs, 10 photos each
    python herb_realphoto_test.py --per-herb 6    # quicker
    python herb_realphoto_test.py --only "Lemon,Amla,Chakte"
Re-running resumes: photos and finished results are cached in herb_test/.

Outputs (folder herb_test/):  report.html  (open in browser),  results.csv,  summary.csv
Needs:  pip install requests
"""
import argparse, csv, html, io, json, mimetypes, os, random, re, sys, time, collections
import requests

ap = argparse.ArgumentParser()
ap.add_argument("--csv", default="ml-service/herbs.csv")
ap.add_argument("--ml", default="http://localhost:8000")
ap.add_argument("--per-herb", type=int, default=10)
ap.add_argument("--only", default="")
ap.add_argument("--photos-dir", default="", help="optional: use your own photos, folder per herb class_label")
ap.add_argument("--out", default="herb_test")
args = ap.parse_args()

OUT = args.out; PH = os.path.join(OUT, "photos"); os.makedirs(PH, exist_ok=True)
UA = "HerboraAI-student-test/1.0"
S = requests.Session(); S.headers["User-Agent"] = UA

# ---------- herbs ----------
def sci_key(name):
    w = re.sub(r"\(.*?\)", " ", name or "").replace(".", " ").split()
    return " ".join(w[:2]).lower()
rows = list(csv.DictReader(open(args.csv, encoding="utf-8-sig", newline="")))
herbs = [{"label": r["class_label"].strip(), "common": r.get("common_name", "").strip(), "sci": r.get("scientific_name", "").strip()} for r in rows if r.get("class_label", "").strip()]
label_sci = {h["label"].lower(): sci_key(h["sci"]) for h in herbs}
if args.only:
    want = {x.strip().lower() for x in args.only.split(",")}
    herbs = [h for h in herbs if h["label"].lower() in want or h["common"].lower() in want]
print(f"{len(herbs)} herbs to test, {args.per_herb} photos each")

# ---------- ML service (POST raw image bytes to /predict, like the API server does) ----------
ML = args.ml.rstrip("/")
try:
    hz = S.get(ML + "/health", timeout=10).json()
    print("ML service OK:", hz)
except Exception as e:
    sys.exit(f"ML service nahi mili ({ML}). Pehle start-all.bat chalao aur 1-2 minute ruko. ({e})")

def predict(path):
    mime = mimetypes.guess_type(path)[0] or "image/jpeg"
    with open(path, "rb") as f:
        r = S.post(ML + "/predict", data=f.read(), headers={"Content-Type": mime}, timeout=120)
    try: data = r.json()
    except Exception: data = {"_raw": r.text[:300]}
    data["_status"] = r.status_code
    return data

# ---------- photos ----------
def get_photos(h):
    d = os.path.join(PH, re.sub(r"[^\w.-]+", "_", h["label"])); os.makedirs(d, exist_ok=True)
    have = sorted(os.path.join(d, f) for f in os.listdir(d) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")))
    if args.photos_dir:
        src = os.path.join(args.photos_dir, h["label"])
        if os.path.isdir(src):
            return sorted(os.path.join(src, f) for f in os.listdir(src) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")))[:args.per_herb]
    if len(have) >= args.per_herb: return have[:args.per_herb]
    q = sci_key(h["sci"])
    if not q or "botanical" in q or "unconfirmed" in q: return have
    params = {"taxon_name": q, "quality_grade": "research", "photos": "true", "per_page": 50, "order_by": "random", "locale": "en"}
    try:
        res = S.get("https://api.inaturalist.org/v1/observations", params=params, timeout=30).json().get("results", [])
    except Exception as e:
        print("   iNaturalist error:", e); return have
    seen_users = set(); n = len(have)
    for o in res:
        if n >= args.per_herb: break
        u = (o.get("user") or {}).get("id")
        if u in seen_users or not o.get("photos"): continue
        seen_users.add(u)
        url = o["photos"][0]["url"].replace("square", "medium")
        fp = os.path.join(d, f"inat_{o['id']}.jpg")
        try:
            img = S.get(url, timeout=30)
            if img.ok and len(img.content) > 4000:
                open(fp, "wb").write(img.content); n += 1
        except Exception: pass
        time.sleep(0.25)
    time.sleep(1.0)
    return sorted(os.path.join(d, f) for f in os.listdir(d) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")))[:args.per_herb]

# ---------- run ----------
RES = os.path.join(OUT, "results.csv")
fields = ["herb", "photo", "predicted", "confidence", "top1_correct", "top3_correct", "rejected", "shown_correct", "top3", "note"]
done = {}
if os.path.exists(RES):
    old = list(csv.DictReader(open(RES, encoding="utf-8")))
    if old and set(fields) <= set(old[0].keys()):
        for r in old: done[(r["herb"], r["photo"])] = r
    else:
        os.replace(RES, RES + ".old")
fh = open(RES, "a", newline="", encoding="utf-8"); w = csv.DictWriter(fh, fieldnames=fields)
if not done: w.writeheader()
def same(a, b):
    if not a: return False
    sa = label_sci.get(a.lower())
    return a.lower() == b.lower() or bool(sa and sa == label_sci.get(b.lower()))
for i, h in enumerate(herbs, 1):
    photos = get_photos(h)
    print(f"[{i}/{len(herbs)}] {h['label']}: {len(photos)} photos")
    for p in photos:
        key = (h["label"], os.path.basename(p))
        if key in done: continue
        try: data = predict(p)
        except Exception as e: data = {"_status": 0, "_err": str(e)}
        note = "" if data.get("_status") == 200 else f"HTTP {data.get('_status')} {data.get('detail') or data.get('_err') or ''}"[:120]
        pred = data.get("predicted_plant"); conf = data.get("confidence_percent")
        top3 = data.get("top3") or []
        t1 = same(pred, h["label"]); t3 = any(same(t.get("label"), h["label"]) for t in top3)
        rej = bool(data.get("low_confidence")) if pred else True
        row = {"herb": h["label"], "photo": os.path.basename(p), "predicted": pred or "(error)", "confidence": conf if conf is not None else "",
               "top1_correct": int(t1), "top3_correct": int(t3), "rejected": int(rej), "shown_correct": int(t1 and not rej),
               "top3": " | ".join(f"{t.get('label')} {t.get('confidence')}%" for t in top3), "note": note}
        w.writerow(row); fh.flush(); done[key] = row
fh.close()

# ---------- report ----------
names = {h["label"] for h in herbs}
by = collections.defaultdict(list)
for r in done.values():
    if r["herb"] in names: by[r["herb"]].append(r)
summary = []
for h in herbs:
    rs = by.get(h["label"], []); n = len(rs)
    def pct(k): return round(100 * sum(int(r[k]) for r in rs) / n, 1) if n else None
    wrong = collections.Counter(r["predicted"] for r in rs if not int(r["top1_correct"]))
    summary.append({"herb": h["label"], "scientific": h["sci"], "photos": n, "top1_acc": pct("top1_correct"), "top3_acc": pct("top3_correct"),
                    "shown_correct_acc": pct("shown_correct"), "rejected_low_conf": sum(int(r["rejected"]) for r in rs),
                    "mostly_confused_with": ", ".join(f"{k} ({v})" for k, v in wrong.most_common(3))})
with open(os.path.join(OUT, "summary.csv"), "w", newline="", encoding="utf-8") as f:
    sw = csv.DictWriter(f, fieldnames=list(summary[0].keys())); sw.writeheader(); sw.writerows(summary)
tested = [s for s in summary if s["photos"]]
N = sum(s["photos"] for s in tested)
def tot(key): return sum(round((s[key] or 0) * s["photos"] / 100) for s in tested)
t1, t3, sh, rj = tot("top1_acc"), tot("top3_acc"), tot("shown_correct_acc"), sum(s["rejected_low_conf"] for s in tested)
rank = sorted(tested, key=lambda s: (s["top1_acc"], s["herb"]))
def color(a): return "#c0392b" if a < 50 else "#d68910" if a < 80 else "#1e8449"
tr = "".join(f"<tr><td>{html.escape(s['herb'])}</td><td><i>{html.escape(s['scientific'])}</i></td><td>{s['photos']}</td>"
             f"<td style='color:{color(s['top1_acc'])};font-weight:700'>{s['top1_acc']}%</td><td>{s['top3_acc']}%</td><td>{s['shown_correct_acc']}%</td><td>{s['rejected_low_conf']}</td>"
             f"<td>{html.escape(s['mostly_confused_with'])}</td></tr>" for s in rank)
untested = [s["herb"] for s in summary if not s["photos"]]
open(os.path.join(OUT, "report.html"), "w", encoding="utf-8").write(f"""<!doctype html><meta charset=utf-8><title>Herbora real-photo test</title>
<style>body{{font:14px system-ui;margin:30px;color:#123d2b}}table{{border-collapse:collapse;width:100%}}td,th{{border-bottom:1px solid #d6e2d6;padding:7px 10px;text-align:left}}th{{background:#eef5ec}}</style>
<h2>Herbora AI - real-photo test ({len(tested)} herbs, {N} photos)</h2>
<p>Top-1 correct: <b>{100*t1/max(N,1):.1f}%</b> &nbsp; Top-3 correct: <b>{100*t3/max(N,1):.1f}%</b> &nbsp; Correct AND shown to user (confidence above threshold): <b>{100*sh/max(N,1):.1f}%</b> &nbsp; Rejected as low-confidence / "no match": <b>{100*rj/max(N,1):.1f}%</b></p>
<table><tr><th>Herb</th><th>Scientific name</th><th>Photos</th><th>Top-1</th><th>Top-3</th><th>Correct &amp; shown</th><th>Rejected</th><th>Mostly confused with</th></tr>{tr}</table>
<p>Not tested (no photos found): {html.escape(', '.join(untested)) or 'none'}</p>""")
print(f"\nDONE: {len(tested)} herbs, {N} photos")
print(f"Top-1 correct {100*t1/max(N,1):.1f}% | Top-3 {100*t3/max(N,1):.1f}% | correct AND shown {100*sh/max(N,1):.1f}% | rejected (no match) {100*rj/max(N,1):.1f}%")
print("Worst 12 herbs (top-1):")
for s in rank[:12]: print(f"  {s['herb']:<22} {s['top1_acc']:>5}%  {s['mostly_confused_with']}")
print(f"\nPoori table: {os.path.join(OUT,'report.html')}  |  {os.path.join(OUT,'summary.csv')}")
