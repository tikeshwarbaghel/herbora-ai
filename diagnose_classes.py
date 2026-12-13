"""HERBORA AI - which herbs does the model actually know, and how did each do in the real-photo test?
Run from project root (venv2):  python diagnose_classes.py"""
import csv, json, os, sys, collections
import numpy as np

ML = "ml-service"
print("== files in ml-service/v3_files ==")
v3 = os.path.join(ML, "v3_files")
for f in sorted(os.listdir(v3)): print("  ", f, os.path.getsize(os.path.join(v3, f)))

names = None
z = np.load(os.path.join(ML, "head.npz"), allow_pickle=True)
print("\n== head.npz keys ==", {k: z[k].shape for k in z.files})
for k in z.files:
    if z[k].dtype.kind in "OUS" and z[k].ndim == 1:
        names = [str(x) for x in z[k]]; print("class names taken from head.npz key:", k); break
if names is None:
    for cand in ("plant_class_names_v3.json", "plant_class_names_v2.json", "plant_class_names.json"):
        p = os.path.join(ML, cand)
        if os.path.exists(p): names = json.load(open(p, encoding="utf-8")); print("class names taken from", cand); break
        p = os.path.join(v3, cand)
        if os.path.exists(p): names = json.load(open(p, encoding="utf-8")); print("class names taken from v3_files/" + cand); break
if isinstance(names, dict): names = [names[k] for k in sorted(names, key=lambda x: int(x))]
print("model classes:", len(names) if names else "?", "| head weights W:", z["W"].shape if "W" in z.files else "?")

rows = list(csv.DictReader(open(os.path.join(ML, "herbs.csv"), encoding="utf-8-sig", newline="")))
labels = [r["class_label"].strip() for r in rows]
nm = {n.lower() for n in (names or [])}
missing = [l for l in labels if l.lower() not in nm]
extra = [n for n in (names or []) if n.lower() not in {l.lower() for l in labels}]
print("\n== herbs.csv labels NOT in the model ==", missing or "none")
print("== model classes not in herbs.csv ==", extra or "none")

S = os.path.join("herb_test", "summary.csv")
if os.path.exists(S):
    sm = list(csv.DictReader(open(S, encoding="utf-8")))
    sm = [s for s in sm if s["photos"] and int(s["photos"]) > 0]
    sm.sort(key=lambda s: float(s["top1_acc"]))
    print("\n== real-photo test, worst first: herb | photos | top1 | top3 | rejected | confused with ==")
    for s in sm:
        flag = "  <-- NOT IN MODEL" if s["herb"].lower() not in nm else ""
        print(f"{s['herb']:<24}{s['photos']:>3}  {s['top1_acc']:>6}% {s['top3_acc']:>6}%  rej={s['rejected_low_conf']:<3} {s['mostly_confused_with']}{flag}")
