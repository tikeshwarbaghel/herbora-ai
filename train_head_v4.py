"""
HERBORA AI - head v4: teach the model REAL-WORLD photos of every herb (and add Ashwagandha + Licorice).

What it does (run from the project root, venv2, internet on; ML service can stay running):
  1. downloads ~30 NEW research-grade iNaturalist photos per herb (different observers; the photos already used in
     herb_test/ are excluded so the test stays fair),
  2. embeds them with the same BioCLIP 2 + same preprocessing as ml-service/main.py,
  3. fine-tunes the existing head (head.npz) on them. The old weights are kept as an anchor (L2-SP), so herbs that
     already work do not get worse; Ashwagandha + Licorice are added as 2 new classes; Not_a_plant row is frozen,
  4. re-tests on the SAME held-out real photos in herb_test/photos and prints BEFORE vs AFTER per herb,
  5. writes the new files to ml-service/v4_out/ (head.npz + config.json). Nothing is overwritten.

    python train_head_v4.py                 # everything (about 45-70 min; resumable - just run again)
    python train_head_v4.py --n-train 20    # faster
    python train_head_v4.py --dimpsar-dir "D:\\path\\to\\DIMPSAR\\train"   # optional: folder per class, keeps lab-style photos working
Needs: requests (already there), torch/open_clip/numpy/Pillow (already in venv2).
"""
import argparse, csv, glob, html, json, os, re, sys, time, collections, random
import numpy as np

# ---------------------------------------------------------------- helpers (pure numpy, unit-testable)
def softmax(z):
    z = z - z.max(axis=1, keepdims=True); e = np.exp(z); return e / e.sum(axis=1, keepdims=True)

def train_head(X, y, W0, b0, n_classes, lam, frozen=(), steps=500, lr=0.02, seed=0):
    """softmax regression warm-started from (W0,b0) with L2-SP anchor (lam*||W-W0||^2). Adam. rows in `frozen` never move."""
    rng = np.random.default_rng(seed)
    W = W0.copy(); b = b0.copy(); N = len(X)
    Y = np.zeros((N, n_classes), np.float32); Y[np.arange(N), y] = 1
    mW = np.zeros_like(W); vW = np.zeros_like(W); mb = np.zeros_like(b); vb = np.zeros_like(b)
    keep = np.ones(n_classes, np.float32); keep[list(frozen)] = 0
    for t in range(1, steps + 1):
        P = softmax(X @ W.T + b)
        G = (P - Y) / N
        gW = G.T @ X + 2 * lam * (W - W0); gb = G.sum(0)
        gW *= keep[:, None]; gb *= keep
        for p, g, m, v in ((W, gW, mW, vW), (b, gb, mb, vb)):
            m[:] = 0.9 * m + 0.1 * g; v[:] = 0.999 * v + 0.001 * g * g
            p -= lr * (m / (1 - 0.9 ** t)) / (np.sqrt(v / (1 - 0.999 ** t)) + 1e-8)
    return W, b

def predict(X, W, b):
    P = softmax(X @ W.T + b); return P.argmax(1), P.max(1), P

def sci_key(name):
    w = re.sub(r"\(.*?\)", " ", name or "").replace(".", " ").split()
    if len(w) >= 2 and w[1].lower() in ("spp", "sp"): return w[0].lower()
    return " ".join(w[:2]).lower()

# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ml", default="ml-service"); ap.add_argument("--test-dir", default="herb_test/photos")
    ap.add_argument("--out", default="herb_train"); ap.add_argument("--n-train", type=int, default=30)
    ap.add_argument("--only", default=""); ap.add_argument("--dimpsar-dir", default="")
    ap.add_argument("--skip", default="ashoka,Seethaashoka,Ashoka", help="labels whose species identity is unresolved - no web photos added")
    args = ap.parse_args()
    import requests
    S = requests.Session(); S.headers["User-Agent"] = "HerboraAI-student-train/1.0"

    cfg = json.load(open(os.path.join(args.ml, "config.json"), encoding="utf-8"))
    head = np.load(os.path.join(args.ml, "head.npz")); W0 = head["W"].astype(np.float32); b0 = head["b"].astype(np.float32)
    names = list(cfg["class_names"]); THR = float(cfg.get("threshold", 0.6))
    rows = list(csv.DictReader(open(os.path.join(args.ml, "herbs.csv"), encoding="utf-8-sig", newline="")))
    sci = {r["class_label"].strip(): sci_key(r.get("scientific_name", "")) for r in rows}
    new_names = [r["class_label"].strip() for r in rows if r["class_label"].strip().lower() not in {n.lower() for n in names}]
    all_names = names + new_names
    print(f"model classes {len(names)} + new classes {new_names} -> {len(all_names)}")
    idx = {n.lower(): i for i, n in enumerate(all_names)}
    sci_of = {n.lower(): sci.get(n, "") for n in all_names}
    NAP = idx.get("not_a_plant")
    os.makedirs(args.out, exist_ok=True)

    # ---- model (identical to ml-service/main.py)
    import torch, open_clip
    from PIL import Image
    model, _, preprocess = open_clip.create_model_and_transforms(cfg["embedding_model"]); model.eval()
    def shrink(img, side=256):
        img = img.convert("RGB"); w, h = img.size; s = side / min(w, h)
        return img.resize((max(1, round(w * s)), max(1, round(h * s))), Image.BICUBIC) if s < 1 else img
    @torch.no_grad()
    def embed(path):
        x = preprocess(shrink(Image.open(path))).unsqueeze(0)
        f = model.encode_image(x).float(); f = f / f.norm(dim=-1, keepdim=True); return f[0].numpy()

    cache_p = os.path.join(args.out, "embeddings.npz")
    cache = {}
    if os.path.exists(cache_p):
        z = np.load(cache_p, allow_pickle=True); cache = dict(zip(z["paths"].tolist(), z["emb"]))
    def embed_cached(paths, what):
        todo = [p for p in paths if p not in cache]
        for i, p in enumerate(todo, 1):
            try: cache[p] = embed(p)
            except Exception as e: print("   skip bad image", p, e); continue
            if i % 50 == 0:
                print(f"   embedding {what}: {i}/{len(todo)}"); np.savez(cache_p, paths=np.array(list(cache)), emb=np.array(list(cache.values())))
        np.savez(cache_p, paths=np.array(list(cache)), emb=np.array(list(cache.values())))
        return [p for p in paths if p in cache]

    # ---- 1. download training photos
    test_ids = set()
    for p in glob.glob(os.path.join(args.test_dir, "*", "inat_*.jpg")):
        m = re.search(r"inat_(\d+)\.jpg", p); test_ids.add(m.group(1)) if m else None
    print("test photos excluded from training:", len(test_ids))
    def jget(url, params):
        for a in range(4):
            try:
                r = S.get(url, params=params, timeout=40)
                if r.ok: return r.json()
            except Exception as e: err = e
            time.sleep(3 * (a + 1))
        return None
    skip = {x.strip().lower() for x in args.skip.split(",") if x.strip()}
    want = {x.strip().lower() for x in args.only.split(",") if x.strip()}
    groups = collections.defaultdict(list)           # species -> labels (siblings share photos round-robin)
    for n in all_names:
        if n.lower() in ("not_a_plant",) or n.lower() in skip: continue
        if want and n.lower() not in want: continue
        if sci_of[n.lower()]: groups[sci_of[n.lower()]].append(n)
    train = []                                       # (path, class_idx)
    for gi, (sp, labels) in enumerate(sorted(groups.items()), 1):
        d = os.path.join(args.out, "photos", re.sub(r"[^\w.-]+", "_", sp)); os.makedirs(d, exist_ok=True)
        have = sorted(glob.glob(os.path.join(d, "*.jpg")))
        need = args.n_train * (1 if len(labels) == 1 else len(labels))
        if len(have) < need:
            data = jget("https://api.inaturalist.org/v1/observations", {"taxon_name": sp, "quality_grade": "research", "photos": "true", "per_page": 100, "order_by": "random"})
            seen = {re.search(r"inat_(\d+)", h).group(1) for h in have}; users = set()
            for o in (data or {}).get("results", []):
                if len(have) >= need: break
                u = (o.get("user") or {}).get("id")
                if str(o["id"]) in test_ids or str(o["id"]) in seen or u in users or not o.get("photos"): continue
                users.add(u)
                try:
                    img = S.get(o["photos"][0]["url"].replace("square", "medium"), timeout=40)
                    if img.ok and len(img.content) > 4000:
                        fp = os.path.join(d, f"inat_{o['id']}.jpg"); open(fp, "wb").write(img.content); have.append(fp)
                except Exception: pass
                time.sleep(0.2)
            time.sleep(1.0)
        print(f"[{gi}/{len(groups)}] {'/'.join(labels)} ({sp}): {len(have)} train photos")
        for j, p in enumerate(have):
            lab = labels[j % len(labels)]; train.append((p, idx[lab.lower()]))
    if args.dimpsar_dir:
        for n in all_names:
            for p in sorted(glob.glob(os.path.join(args.dimpsar_dir, n, "*")))[:15]:
                if p.lower().endswith((".jpg", ".jpeg", ".png")): train.append((p, idx[n.lower()]))

    # ---- 2. embeddings
    print("\nembedding training photos (this is the slow part; it resumes if interrupted) ...")
    good = embed_cached([p for p, _ in train], "train")
    gs = set(good); train = [(p, c) for p, c in train if p in gs]
    X = np.array([cache[p] for p, _ in train], np.float32); y = np.array([c for _, c in train])
    print("training set:", X.shape, "classes with photos:", len(set(y.tolist())))

    # ---- 3. head: init (new rows from class means), choose lambda on a validation split, retrain on all
    nC = len(all_names); Wn = np.zeros((nC, W0.shape[1]), np.float32); bn = np.zeros(nC, np.float32)
    Wn[:len(names)] = W0; bn[:len(names)] = b0
    avg_norm = np.linalg.norm(W0, axis=1).mean()
    for n in new_names:
        i = idx[n.lower()]; m = X[y == i].mean(0) if (y == i).any() else np.zeros(W0.shape[1], np.float32)
        Wn[i] = m / (np.linalg.norm(m) + 1e-9) * avg_norm; bn[i] = b0.mean()
    frozen = [NAP] if NAP is not None else []
    rng = np.random.default_rng(0); perm = rng.permutation(len(X)); cut = int(0.8 * len(X)); tr, va = perm[:cut], perm[cut:]
    best = None
    for lam in (1e-5, 1e-4, 1e-3, 1e-2):
        Wl, bl = train_head(X[tr], y[tr], Wn, bn, nC, lam, frozen)
        acc = float((predict(X[va], Wl, bl)[0] == y[va]).mean()); print(f"   lambda={lam:g}: validation top-1 on new photos = {acc*100:.1f}%")
        if best is None or acc > best[0] + 0.005: best = (acc, lam)      # prefer the larger lambda when equal (keeps old behaviour)
    lam = best[1]; print("chosen lambda:", lam)
    W1, b1 = train_head(X, y, Wn, bn, nC, lam, frozen)

    # ---- 4. BEFORE vs AFTER on the held-out real photos
    tp, tl = [], []
    for d in sorted(glob.glob(os.path.join(args.test_dir, "*"))):
        lab = os.path.basename(d).replace("_", " ")
        folder = os.path.basename(d)
        real = next((n for n in all_names if re.sub(r"[^\w.-]+", "_", n) == folder), None)
        if real is None: continue
        for p in glob.glob(os.path.join(d, "*.jpg")): tp.append(p); tl.append(real)
    print(f"\nembedding {len(tp)} held-out test photos ...")
    tp2 = embed_cached(tp, "test"); keep = {p: l for p, l in zip(tp, tl)}
    Xt = np.array([cache[p] for p in tp2], np.float32); lt = [keep[p] for p in tp2]
    W0p = np.zeros_like(Wn); b0p = np.full(nC, -1e4, np.float32); W0p[:len(names)] = W0; b0p[:len(names)] = b0   # old model: new classes impossible
    res = {}
    for tag, (Wm, bm) in (("before", (W0p, b0p)), ("after", (W1, b1))):
        pi, pc, P = predict(Xt, Wm, bm); top3 = np.argsort(-P, axis=1)[:, :3]
        for k, (lab, a, c, t3) in enumerate(zip(lt, pi, pc, top3)):
            ok = bool(all_names[a].lower() == lab.lower() or (sci_of[all_names[a].lower()] and sci_of[all_names[a].lower()] == sci_of[lab.lower()]))
            rej = (c < THR) or (a == NAP)
            res.setdefault(lab, {}).setdefault(tag, []).append((int(ok), int(ok and not rej), int(rej)))
    def tot(tag, j):
        v = [r[j] for lab in res for r in res[lab][tag]]; return 100 * sum(v) / len(v)
    print("\n=========== OVERALL on held-out real photos ===========")
    for tag in ("before", "after"):
        print(f"{tag.upper():<7} top-1 correct {tot(tag,0):5.1f}% | correct AND shown {tot(tag,1):5.1f}% | rejected (no match) {tot(tag,2):5.1f}%")
    print("\nherb                      before -> after (top-1 %)")
    table = []
    for lab in sorted(res, key=lambda l: np.mean([r[0] for r in res[l]["before"]])):
        b = 100 * np.mean([r[0] for r in res[lab]["before"]]); a = 100 * np.mean([r[0] for r in res[lab]["after"]])
        table.append((lab, len(res[lab]["after"]), b, a)); print(f"{lab:<26}{b:5.0f}% -> {a:5.0f}%")
    with open(os.path.join(args.out, "before_after.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["herb", "photos", "before_top1", "after_top1"]); w.writerows(table)

    # ---- 5. save (nothing overwritten)
    out = os.path.join(args.ml, "v4_out"); os.makedirs(out, exist_ok=True)
    np.savez(os.path.join(out, "head.npz"), W=W1.astype(np.float32), b=b1.astype(np.float32))
    cfg2 = dict(cfg); cfg2["class_names"] = all_names
    json.dump(cfg2, open(os.path.join(out, "config.json"), "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    print("\nSaved:", out, "(head.npz + config.json).  Old files untouched.")
    print("Use it:  copy these two over ml-service\\head.npz and ml-service\\config.json (keep a backup), then restart (stop-all / start-all).")

if __name__ == "__main__":
    main()
