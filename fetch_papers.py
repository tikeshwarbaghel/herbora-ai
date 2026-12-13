"""
HERBORA AI - fetch real research papers for every herb from PubMed (NCBI E-utilities).

Nothing is typed by hand: author, year, journal, title and DOI all come straight from PubMed,
so every reference is real and checkable via its PMID link.

Run (PowerShell, inside the project root, with the ML venv active):
    cd "D:\\Minor Project\\Herbora_ai"
    .\\ml-service\\venv2\\Scripts\\Activate.ps1
    pip install requests
    python fetch_papers.py

Output:
    artifacts\\herbora-ai\\src\\lib\\herb-papers.json   (used by the app)
    herb_papers_review.csv                              (open in Excel and skim it once)
"""
import csv, json, re, sys, time, pathlib
import requests

ROOT = pathlib.Path(__file__).resolve().parent
CSV_PATH = ROOT / "ml-service" / "herbs.csv"
OUT_JSON = ROOT / "artifacts" / "herbora-ai" / "src" / "lib" / "herb-papers.json"
OUT_CSV = ROOT / "herb_papers_review.csv"
BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/"
PER_HERB = 3
GOOD_TYPES = {"Meta-Analysis": 4, "Systematic Review": 4, "Randomized Controlled Trial": 3,
              "Clinical Trial": 3, "Review": 3}
# Titles about farming, genetics, nanoparticles etc. are not useful for a medicinal-herb library
BAD = re.compile(r"breeding|genome|genomic|QTL|nanoparticle|nanocomposite|nanostructure|nanoformulation|green[- ]synthes|biosynthes|"
                 r"biofabrication|climate|irrigation|wastewater|mildew|virus|viral transmission|laying hens|production performance|"
                 r"shrimp|pesto|emulsion|sensory|pollinator|biosorption|fluoride|tree rings|dendrochem|bovine|mastitis|"
                 r"\bROSA vs|diagnostic strateg|light regulation|valoris|analogue|aroma contribution|invasive|insect management|"
                 r"cosmetic|conservation|characteri[sz]ation landscape|land remediation|encapsulation|geometric|toxicogenetic|"
                 r"allium cepa test|opium abuse", re.I)
MED = ('("health"[tiab] OR therapeutic*[tiab] OR medicinal[tiab] OR pharmacolog*[tiab] OR clinical[tiab] OR '
       'antioxidant*[tiab] OR bioactive[tiab] OR "traditional use*"[tiab] OR ethnopharmacolog*[tiab] OR efficacy[tiab])')
session = requests.Session()
session.headers["User-Agent"] = "HerboraAI-student-project/1.0"


def get(endpoint, **params):
    params.setdefault("retmode", "json")
    for attempt in range(4):
        try:
            r = session.get(BASE + endpoint, params=params, timeout=30)
            if r.status_code == 429:
                time.sleep(2 + attempt * 2); continue
            r.raise_for_status()
            time.sleep(0.4)  # stay under NCBI's 3 requests/second limit
            return r.json()
        except Exception as e:
            if attempt == 3:
                print("   request failed:", str(e)[:120]); return None
            time.sleep(2)


def key_of(sci):
    words = re.sub(r"\(.*?\)", " ", sci).split()
    return " ".join(words[:2]).lower().replace(".", "")


def search_ids(term, n=40):
    j = get("esearch.fcgi", db="pubmed", term=term, retmax=n, sort="relevance")
    return (j or {}).get("esearchresult", {}).get("idlist", [])


def summaries(ids):
    if not ids: return []
    j = get("esummary.fcgi", db="pubmed", id=",".join(ids))
    if not j: return []
    res = j.get("result", {})
    return [res[i] for i in res.get("uids", []) if i in res]


def doi_of(item):
    for a in item.get("articleids", []):
        if a.get("idtype") == "doi": return a.get("value", "")
    return ""


def year_of(item):
    m = re.search(r"(19|20)\d{2}", item.get("pubdate", ""))
    return int(m.group(0)) if m else 0


def paper_record(item):
    authors = [a["name"] for a in item.get("authors", []) if a.get("authtype") == "Author"]
    types = item.get("pubtype", [])
    return {
        "pmid": item["uid"],
        "title": item.get("title", "").rstrip("."),
        "authors": authors[:6] + (["et al."] if len(authors) > 6 else []),
        "year": year_of(item),
        "journal": item.get("fulljournalname") or item.get("source", ""),
        "doi": doi_of(item),
        "type": next((t for t in types if t in GOOD_TYPES), types[0] if types else "Article"),
        "url": "https://pubmed.ncbi.nlm.nih.gov/%s/" % item["uid"],
    }


def pick(items, names):
    scored = []
    for it in items:
        title = it.get("title", "").lower()
        if BAD.search(it.get("title", "")):
            continue
        if not any(n in title for n in names):
            continue  # title must mention the plant, otherwise it is probably off-topic
        types = it.get("pubtype", [])
        score = max([GOOD_TYPES.get(t, 0) for t in types] + [0])
        y = year_of(it)
        score += 2 if y >= 2015 else 1 if y >= 2005 else 0
        scored.append((score, y, it))
    scored.sort(key=lambda s: (s[0], s[1]), reverse=True)
    return [paper_record(s[2]) for s in scored[:PER_HERB]]


def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else None
    rows = list(csv.DictReader(open(CSV_PATH, encoding="utf-8-sig")))
    herbs = {}
    for r in rows:
        sci = r["scientific_name"].strip()
        if not sci: continue
        k = key_of(sci)
        herbs.setdefault(k, {"sci": " ".join(re.sub(r"\(.*?\)", " ", sci).split()[:2]).replace(".", ""),
                             "common": r["common_name"], "labels": []})["labels"].append(r["class_label"])
    out = json.load(open(OUT_JSON, encoding="utf-8")) if OUT_JSON.exists() else {}
    todo = list(herbs.items())[:limit] if limit else list(herbs.items())
    print(f"{len(todo)} species to search\n")
    for n, (k, h) in enumerate(todo, 1):
        sci = re.sub(r"\s+spp\.?$", "", h["sci"])
        genus = sci.split()[0].lower()
        names = {genus, sci.lower()} | {w.lower() for c in re.split(r"[;,()]", h["common"]) for w in [c.strip()] if len(w) >= 4}
        names |= {w for c in re.split(r"[;,()]", h["common"]) for w in c.lower().split() if len(w) >= 5}
        types = ' OR '.join(f'"{t}"[ptyp]' for t in GOOD_TYPES)
        ids = search_ids(f'"{sci}"[Title/Abstract] AND hasabstract AND {MED} AND ({types})')
        papers = pick(summaries(ids), names)
        if len(papers) < 2:  # broaden: any article type
            more = pick(summaries(search_ids(f'"{sci}"[Title] AND hasabstract AND {MED}')), names)
            have = {p["pmid"] for p in papers}
            papers += [p for p in more if p["pmid"] not in have][:PER_HERB - len(papers)]
        out[k] = papers
        print(f"[{n}/{len(todo)}] {sci:32s} -> {len(papers)} papers")
        OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
        json.dump(out, open(OUT_JSON, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    with open(OUT_CSV, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["herb", "scientific", "year", "type", "authors", "title", "journal", "doi", "pubmed_link"])
        for k, h in herbs.items():
            for p in out.get(k, []):
                w.writerow([h["common"], h["sci"], p["year"], p["type"], ", ".join(p["authors"]), p["title"], p["journal"], p["doi"], p["url"]])
    empty = [h["sci"] for k, h in herbs.items() if not out.get(k)]
    print("\nDone. Saved:", OUT_JSON, "and", OUT_CSV)
    if empty: print("No papers found for:", ", ".join(empty))


if __name__ == "__main__":
    main()
