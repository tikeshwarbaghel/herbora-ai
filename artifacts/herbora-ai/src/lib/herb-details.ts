import raw from "./herb-details.json";
import papersRaw from "./herb-papers.json";

export type HerbDetail = {
  about: string; habitat: string;
  parts: { part: string; use: string }[];
  uses: string[]; constituents: string[]; preparations: string[];
  research: string; cautions: string[];
  ayurveda?: { rasa: string; guna: string; virya: string; vipaka: string; dosha: string };
};
export type HerbPaper = { pmid: string; title: string; authors: string[]; year: number; journal: string; doi: string; type: string; url: string };

const all = raw as unknown as Record<string, HerbDetail>;
const papers = papersRaw as unknown as Record<string, HerbPaper[]>;

function keysOf(botanicalName?: string): string[] {
  if (!botanicalName) return [];
  const words = botanicalName.replace(/\(.*?\)/g, " ").split(/\s+/).filter(Boolean);
  const two = words.slice(0, 2).join(" ").toLowerCase().replace(/\./g, "");
  return [two, words.slice(0, 3).join(" ").toLowerCase(), two.split(" ")[0]];
}

/** Finds details from the botanical name, e.g. "Aloe vera (L.) Burm.f." -> "aloe vera". */
export function getHerbDetail(botanicalName?: string): HerbDetail | undefined {
  for (const k of keysOf(botanicalName)) if (all[k]) return all[k];
  return undefined;
}

/** Real papers fetched from PubMed by fetch_papers.py (empty until that script has been run). */
export function getHerbPapers(botanicalName?: string): HerbPaper[] {
  for (const k of keysOf(botanicalName)) if (papers[k]?.length) return papers[k];
  return [];
}
