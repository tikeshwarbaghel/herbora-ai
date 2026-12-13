export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी (Hindi)" },
  { code: "kn", label: "ಕನ್ನಡ (Kannada)" },
  { code: "mr", label: "मराठी (Marathi)" },
  { code: "bn", label: "বাংলা (Bengali)" },
  { code: "ta", label: "தமிழ் (Tamil)" },
  { code: "te", label: "తెలుగు (Telugu)" },
  { code: "gu", label: "ગુજરાતી (Gujarati)" },
  { code: "ml", label: "മലയാളം (Malayalam)" },
  { code: "pa", label: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "or", label: "ଓଡ଼ିଆ (Odia)" },
  { code: "ur", label: "اردو (Urdu)" },
];

const CACHE_KEY = "herbora-translate-cache-v1";
let cache: Record<string, string> = {};
try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch { cache = {}; }
function saveCache() { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* ignore */ } }

async function one(text: string, lang: string): Promise<string> {
  const key = `${lang}|${text}`;
  if (cache[key]) return cache[key];
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Translate failed (${res.status})`);
  const data = await res.json();
  const out = (data[0] as unknown[][]).map((seg) => String(seg[0])).join("");
  cache[key] = out;
  return out;
}

/** Translates many strings with limited concurrency. Throws if the service is unreachable. */
export async function translateTexts(texts: string[], lang: string): Promise<string[]> {
  if (lang === "en") return texts;
  const out = new Array<string>(texts.length);
  let next = 0;
  async function worker() {
    while (next < texts.length) {
      const i = next++;
      out[i] = texts[i] ? await one(texts[i], lang) : "";
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  saveCache();
  return out;
}
