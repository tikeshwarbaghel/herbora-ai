import { useEffect, useMemo, useState } from "react";
import { getHerbDetail, getHerbPapers } from "./lib/herb-details";
import { LANGUAGES, translateTexts } from "./lib/translate";
import "./herb-details-panel.css";
import "./compact-layout.css";

type Props = { herb: { commonName: string; botanicalName?: string; plantParts?: string[] } };

export function HerbDetailPanel({ herb }: Props) {
  const d = getHerbDetail(herb.botanicalName);
  const [lang, setLang] = useState("en");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [tr, setTr] = useState<string[] | null>(null);

  // Flatten every visible string so the whole section can be translated in one go.
  const flat = useMemo(() => {
    if (!d) return [] as string[];
    const a = d.ayurveda;
    return [
      d.about, d.habitat,
      ...d.parts.flatMap((p) => [p.part, p.use]),
      ...d.uses, ...d.constituents, ...d.preparations, d.research, ...d.cautions,
      ...(a ? [a.rasa, a.guna, a.virya, a.vipaka, a.dosha] : []),
    ];
  }, [d]);

  useEffect(() => { setLang("en"); setTr(null); setState("idle"); }, [herb.botanicalName]);
  useEffect(() => {
    if (lang === "en" || !d) { setTr(null); setState("idle"); return; }
    let cancelled = false; setState("loading");
    translateTexts(flat, lang).then((r) => { if (!cancelled) { setTr(r); setState("idle"); } })
      .catch(() => { if (!cancelled) { setTr(null); setState("error"); } });
    return () => { cancelled = true; };
  }, [lang, d, flat]);

  const papers = getHerbPapers(herb.botanicalName);
  if (!d) return null;
  let i = 0; const t = (s: string) => (tr ? tr[i++] ?? s : (i++, s));
  const rtl = lang === "ur";
  const about = t(d.about), habitat = t(d.habitat);
  const parts = d.parts.map((p) => ({ part: t(p.part), use: t(p.use) }));
  const uses = d.uses.map(t), cons = d.constituents.map(t), preps = d.preparations.map(t);
  const research = t(d.research), cautions = d.cautions.map(t);
  const ay = d.ayurveda ? { rasa: t(d.ayurveda.rasa), guna: t(d.ayurveda.guna), virya: t(d.ayurveda.virya), vipaka: t(d.ayurveda.vipaka), dosha: t(d.ayurveda.dosha) } : null;
  const L = (en: string, key: string) => (lang === "en" ? en : (LABELS[key]?.[lang] ?? en));

  return (
    <section className="hdp" dir={rtl ? "rtl" : "ltr"} lang={lang}>
      <div className="hdp-bar">
        <div><p className="hdp-eyebrow">Detailed profile</p><h2>About {herb.commonName}</h2></div>
        <label className="hdp-lang">Translate this section
          <select value={lang} onChange={(e) => setLang(e.target.value)}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>
        </label>
      </div>
      {state === "loading" && <p className="hdp-note">Translating…</p>}
      {state === "error" && <p className="hdp-note hdp-err">Translation service could not be reached. Showing English.</p>}
      {lang !== "en" && state === "idle" && <p className="hdp-note">Machine translation. Plant names and medical terms may be approximate.</p>}

      <div className="hdp-block"><h3>{L("Description", "desc")}</h3><p>{about}</p><p><b>{L("Habitat and distribution", "hab")}:</b> {habitat}</p></div>
      <div className="hdp-block"><h3>{L("Parts used", "parts")}</h3><div className="hdp-grid">{parts.map((p, k) => <div className="hdp-card" key={k}><b>{p.part}</b><span>{p.use}</span></div>)}</div></div>
      <div className="hdp-block"><h3>{L("Traditional uses", "uses")}</h3><ul>{uses.map((u, k) => <li key={k}>{u}</li>)}</ul></div>
      {ay && <div className="hdp-block"><h3>{L("Ayurvedic profile", "ayu")}</h3><div className="hdp-grid">{[["Rasa", ay.rasa], ["Guna", ay.guna], ["Virya", ay.virya], ["Vipaka", ay.vipaka], ["Dosha", ay.dosha]].map(([k, v]) => <div className="hdp-card" key={k}><b>{k}</b><span>{v}</span></div>)}</div></div>}
      <div className="hdp-block"><h3>{L("Key constituents", "cons")}</h3><ul>{cons.map((u, k) => <li key={k}>{u}</li>)}</ul></div>
      <div className="hdp-block"><h3>{L("Common preparations", "prep")}</h3><ul>{preps.map((u, k) => <li key={k}>{u}</li>)}</ul></div>
      <div className="hdp-block"><h3>{L("Modern research", "res")}</h3><p>{research}</p></div>
      {papers.length > 0 && <div className="hdp-block"><h3>{L("Research papers", "papers")}</h3><ol className="hdp-papers">{papers.map((p) => <li key={p.pmid}><span>{p.authors.join(", ")}{p.authors.length ? ". " : ""}<b>{p.title}.</b> <i>{p.journal}</i>, {p.year}.</span> <span className="hdp-paper-links"><em>{p.type}</em>{p.doi && <> · <a href={`https://doi.org/${p.doi}`} target="_blank" rel="noreferrer">DOI</a></>} · <a href={p.url} target="_blank" rel="noreferrer">{p.url.includes("pubmed") ? "PubMed" : "Source page"}</a></span></li>)}</ol><p className="hdp-note">Sources: PubMed (NCBI) and publisher pages. Titles are shown in their original language.</p></div>}
      <div className="hdp-block hdp-warn"><h3>{L("Precautions", "prec")}</h3><ul>{cautions.map((u, k) => <li key={k}>{u}</li>)}</ul></div>
      <p className="hdp-note">Educational information only, not medical advice. Consult a qualified practitioner before use.</p>
    </section>
  );
}

// Headings are static, so they are hand-translated for the main languages (others fall back to English).
const LABELS: Record<string, Record<string, string>> = {
  desc: { hi: "विवरण", kn: "ವಿವರಣೆ", mr: "वर्णन", bn: "বিবরণ", ta: "விளக்கம்", te: "వివరణ", gu: "વર્ણન", ml: "വിവരണം", pa: "ਵੇਰਵਾ", or: "ବିବରଣୀ", ur: "تفصیل" },
  hab: { hi: "आवास और वितरण", kn: "ಆವಾಸ ಮತ್ತು ಹರಡುವಿಕೆ", mr: "अधिवास आणि प्रसार", bn: "আবাস ও বিস্তার", ta: "வாழிடம் மற்றும் பரவல்", te: "ఆవాసం మరియు విస్తరణ", gu: "નિવાસ અને વિતરણ", ml: "ആവാസവും വിതരണവും", pa: "ਰਿਹਾਇਸ਼ ਅਤੇ ਵੰਡ", or: "ବାସସ୍ଥାନ ଓ ବିସ୍ତାର", ur: "مسکن اور پھیلاؤ" },
  parts: { hi: "उपयोगी भाग", kn: "ಬಳಸುವ ಭಾಗಗಳು", mr: "वापरले जाणारे भाग", bn: "ব্যবহৃত অংশ", ta: "பயன்படும் பகுதிகள்", te: "ఉపయోగించే భాగాలు", gu: "વપરાતા ભાગો", ml: "ഉപയോഗിക്കുന്ന ഭാഗങ്ങൾ", pa: "ਵਰਤੇ ਜਾਂਦੇ ਹਿੱਸੇ", or: "ବ୍ୟବହୃତ ଅଂଶ", ur: "استعمال ہونے والے حصے" },
  uses: { hi: "पारंपरिक उपयोग", kn: "ಸಾಂಪ್ರದಾಯಿಕ ಬಳಕೆಗಳು", mr: "पारंपरिक उपयोग", bn: "প্রচলিত ব্যবহার", ta: "பாரம்பரிய பயன்பாடுகள்", te: "సాంప్రదాయ ఉపయోగాలు", gu: "પરંપરાગત ઉપયોગ", ml: "പരമ്പരാഗത ഉപയോഗങ്ങൾ", pa: "ਰਵਾਇਤੀ ਵਰਤੋਂ", or: "ପାରମ୍ପରିକ ବ୍ୟବହାର", ur: "روایتی استعمال" },
  ayu: { hi: "आयुर्वेदिक गुण", kn: "ಆಯುರ್ವೇದ ಗುಣಗಳು", mr: "आयुर्वेदिक गुण", bn: "আয়ুর্বেদিক বৈশিষ্ট্য", ta: "ஆயுர்வேத பண்புகள்", te: "ఆయుర్వేద లక్షణాలు", gu: "આયુર્વેદિક ગુણ", ml: "ആയുർവേദ ഗുണങ്ങൾ", pa: "ਆਯੁਰਵੇਦਿਕ ਗੁਣ", or: "ଆୟୁର୍ବେଦିକ ଗୁଣ", ur: "آیورویدک خصوصیات" },
  cons: { hi: "मुख्य घटक", kn: "ಪ್ರಮುಖ ಘಟಕಗಳು", mr: "मुख्य घटक", bn: "প্রধান উপাদান", ta: "முக்கிய கூறுகள்", te: "ముఖ్య భాగాలు", gu: "મુખ્ય ઘટકો", ml: "പ്രധാന ഘടകങ്ങൾ", pa: "ਮੁੱਖ ਤੱਤ", or: "ମୁଖ୍ୟ ଉପାଦାନ", ur: "اہم اجزاء" },
  prep: { hi: "सामान्य तैयारियाँ", kn: "ಸಾಮಾನ್ಯ ತಯಾರಿಕೆಗಳು", mr: "सामान्य तयारी", bn: "সাধারণ প্রস্তুতি", ta: "பொதுவான தயாரிப்புகள்", te: "సాధారణ తయారీలు", gu: "સામાન્ય તૈયારીઓ", ml: "സാധാരണ തയ്യാറെടുപ്പുകൾ", pa: "ਆਮ ਤਿਆਰੀਆਂ", or: "ସାଧାରଣ ପ୍ରସ୍ତୁତି", ur: "عام تیاریاں" },
  res: { hi: "आधुनिक शोध", kn: "ಆಧುನಿಕ ಸಂಶೋಧನೆ", mr: "आधुनिक संशोधन", bn: "আধুনিক গবেষণা", ta: "நவீன ஆராய்ச்சி", te: "ఆధునిక పరిశోధన", gu: "આધુનિક સંશોધન", ml: "ആധുനിക ഗവേഷണം", pa: "ਆਧੁਨਿਕ ਖੋਜ", or: "ଆଧୁନିକ ଗବେଷଣା", ur: "جدید تحقیق" },
  papers: { hi: "शोध पत्र", kn: "ಸಂಶೋಧನಾ ಪ್ರಬಂಧಗಳು", mr: "संशोधन पेपर", bn: "গবেষণা পত্র", ta: "ஆய்வுக் கட்டுரைகள்", te: "పరిశోధన పత్రాలు", gu: "સંશોધન પેપર", ml: "ഗവേഷണ പ്രബന്ധങ്ങൾ", pa: "ਖੋਜ ਪੱਤਰ", or: "ଗବେଷଣା ପତ୍ର", ur: "تحقیقی مقالے" },
  prec: { hi: "सावधानियाँ", kn: "ಮುನ್ನೆಚ್ಚರಿಕೆಗಳು", mr: "खबरदारी", bn: "সতর্কতা", ta: "முன்னெச்சரிக்கைகள்", te: "జాగ్రత్తలు", gu: "સાવચેતીઓ", ml: "മുൻകരുതലുകൾ", pa: "ਸਾਵਧਾਨੀਆਂ", or: "ସତର୍କତା", ur: "احتیاطیں" },
};
