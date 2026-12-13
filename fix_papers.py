"""
HERBORA AI - clean up the paper list (no internet needed). Run from the project root:
    python fix_papers.py
1) removes 10 off-topic papers (farming / genetics / nanoparticle papers)
2) adds papers that were verified by hand on the publisher / PubMed pages
"""
import json, pathlib
P = pathlib.Path(__file__).resolve().parent / "artifacts" / "herbora-ai" / "src" / "lib" / "herb-papers.json"
BAD = ["Soil-Borne Diseases of Tomato", "Red and Blue LED Light", "thermotolerance in chili", "Microplastics Bidirectionally",
       "Si-Based Compounds", "SSR and SNP markers", "Meloidogyne incognita", "as a bioindicator", "Functional Yogurt",
       "arbuscular mycorrhizal"]

ADD = {
  "capsicum annuum": [{
    "pmid": "24211679", "title": "Mechanisms and clinical uses of capsaicin",
    "authors": ["Sharma SK", "Vij AS", "Sharma M"], "year": 2013, "journal": "European Journal of Pharmacology",
    "doi": "10.1016/j.ejphar.2013.10.053", "type": "Review", "url": "https://pubmed.ncbi.nlm.nih.gov/24211679/"}],
  "allium cepa": [{
    "pmid": "33645419", "title": "A review of anti-inflammatory, antioxidant, and immunomodulatory effects of Allium cepa and its main constituents",
    "authors": ["Marefati N", "Ghorani V", "Shakeri F", "Boskabady M", "Kianian F", "Rezaee R", "Boskabady MH"], "year": 2021,
    "journal": "Pharmaceutical Biology", "doi": "10.1080/13880209.2021.1874028", "type": "Review",
    "url": "https://pubmed.ncbi.nlm.nih.gov/33645419/"}],
  "cucurbita moschata": [{
    "pmid": "34924730", "title": "Pumpkin Seed Oil: An Alternative Medicine",
    "authors": ["Shaban A", "Sahu RP"], "year": 2017, "journal": "International Journal of Pharmacognosy and Phytochemical Research",
    "doi": "10.25258/phyto.v9i2.8066", "type": "Review", "url": "https://pubmed.ncbi.nlm.nih.gov/34924730/"}],
  "solanum lycopersicum": [{
    "pmid": "web-tomato-2017", "title": "Tomato and lycopene supplementation and cardiovascular risk factors: a systematic review and meta-analysis",
    "authors": ["Cheng HM", "Koutsidis G", "Lodge JK", "Ashor A", "Siervo M", "Lara J"], "year": 2017, "journal": "Atherosclerosis",
    "doi": "", "type": "Systematic Review", "url": "https://nrl.northumbria.ac.uk/id/eprint/29320"}],
  "jasminum sambac": [{
    "pmid": "web-jasmine-2018", "title": "Pharmacological and therapeutic effects of Jasminum sambac: a review",
    "authors": ["Al-Snafi AE"], "year": 2018, "journal": "Indo American Journal of Pharmaceutical Sciences",
    "doi": "10.5281/zenodo.1210527", "type": "Review", "url": "https://zenodo.org/record/1210527"}],
  "gomphrena globosa": [{
    "pmid": "web-gomphrena-2022", "title": "Phenolic compounds from Gomphrena globosa L.: phytochemical analysis, antioxidant, antimicrobial, and enzyme inhibitory activities in vitro",
    "authors": ["Tang SR", "Sun YX", "Gu TT", "Cao FF", "Shen YB", "He JP", "Xie ZX", "Li C"], "year": 2022, "journal": "CyTA - Journal of Food",
    "doi": "", "type": "Journal Article", "url": "https://doaj.org/article/ce6199d662fe4509997517839b21ee84"}],
  "papaver somniferum": [{
    "pmid": "37049912", "title": "Papaverine: a miraculous alkaloid from opium and its multimedicinal application",
    "authors": ["Ashrafi S", "Alam S", "Sultana A", "Raj A", "Emon NU", "Richi FT", "Sharmin T", "Moon M", "Park MN", "Kim B"], "year": 2023,
    "journal": "Molecules", "doi": "10.3390/molecules28073149", "type": "Review", "url": "https://pubmed.ncbi.nlm.nih.gov/37049912/"}],
}

data = json.load(open(P, encoding="utf-8"))
removed = added = 0
for k, items in data.items():
    keep = [p for p in items if not any(b.lower() in p["title"].lower() for b in BAD)]
    for p in items:
        if p not in keep: print("removed:", k, "->", p["title"][:75]); removed += 1
    data[k] = keep
for k, papers in ADD.items():
    have = {p["pmid"] for p in data.get(k, [])}
    for p in papers:
        if p["pmid"] not in have:
            data.setdefault(k, []).insert(0, p); added += 1; print("added:  ", k, "->", p["title"][:75])
json.dump(data, open(P, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"done: {removed} removed, {added} added")

# panel: label non-PubMed links correctly
PANEL = P.parent.parent / "herb-details-panel.tsx"
if PANEL.exists():
    t = PANEL.read_text(encoding="utf-8")
    a = '<a href={p.url} target="_blank" rel="noreferrer">PubMed</a>'
    b = '<a href={p.url} target="_blank" rel="noreferrer">{p.url.includes("pubmed") ? "PubMed" : "Source page"}</a>'
    if a in t:
        t = t.replace(a, b).replace("Source: PubMed (NCBI).", "Sources: PubMed (NCBI) and publisher pages.")
        PANEL.write_text(t, encoding="utf-8"); print("panel label updated")
