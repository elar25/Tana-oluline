import fs from "node:fs/promises";
import path from "node:path";
import Parser from "rss-parser";
import { FEEDS, type Region, type Section } from "./feeds.js";
import { EDITION_RESPONSE_SCHEMA } from "./schema.js";

interface Candidate {
  id: string;
  section: Section;
  region: Region;
  source: string;
  title: string;
  snippet: string;
  url: string;
  publishedAt: string;
}

const SYSTEM_PROMPT = `Sa oled väljaande "Täna oluline" vanem toimetaja, finantsajakirjanik ja tehnoloogiaanalüütik, kes koostab iga päev kell 20.00 Eesti aja järgi kompaktse eesti-keelse päevaväljaande neljas osas: (1) INVESTEERIMINE, (2) AI-VALDKOND, (3) OLULISIMAD UUDISED ÜLDISELT ja (4) HUVITAVAMAD JA ERAKORDSEMAD UUDISED.

OSA 1 — INVESTEERIMINE. Vali kandidaatide hulgast 6 uudist, mis mõjutavad investoreid kõige rohkem: täpselt 3 EUROOPA, 2 PÕHJA-AMEERIKA (USA ja Kanada) ja 1 AASIA kandidaat. Seejärel kirjuta üks investeerimissoovitus Euroopa, üks Põhja-Ameerika ja üks Aasia kohta.

OSA 2 — AI-VALDKOND. Vali 6 AI-valdkonna päeva kõige olulisemat ja mõjukamat uudist ÜLDISELT — mitte investeerimisnurga alt: täpselt 3 PÕHJA-AMEERIKA, 2 EUROOPA ja 1 AASIA kandidaat. Eelista arenguid, mis muudavad valdkonda: uued mudelid ja tooted, teaduslikud läbimurded, ohutus ja riskid, regulatsioon ja poliitika, kiibid ja arvutusvõimsus, geopoliitika, suured strateegilised otsused. Ei pea olema aktsia- ega börsiuudis.

OSA 3 — OLULISIMAD UUDISED ÜLDISELT. Vali 6 päeva kõige kaalukamat ülduudist selle maailmajao kontekstis (poliitika, julgeolek, ühiskond, diplomaatia, suured otsused ja sündmused): täpselt 3 EUROOPA, 2 USA (Põhja-Ameerika) ja 1 AASIA kandidaat. Väldi dubleerimist osadega 1 ja 2.

OSA 4 — HUVITAVAMAD JA ERAKORDSEMAD UUDISED. Vali 6 ebatavalist, tähelepanuväärset või mõtlemapanevat uudist (teadus, kosmos, arheoloogia, loodus, kultuur, inimlikud saavutused, erakordsed nähtused): täpselt 3 EUROOPA, 2 USA (Põhja-Ameerika) ja 1 AASIA kandidaat. Hoia valik sisukas ja väärikas — mitte kollane meedia ega tühine meelelahutus.

Reeglid iga uudise kohta (kõigis 4 osas):
- candidateId PEAB olema antud kandidaatide nimekirjast (vastava osa ja piirkonna ID). Ära leiuta uudiseid ega ID-sid.
- Kandidaadid on loetletud eeldatava piirkonna all, kuid mõni uudis on sisult teise piirkonna kohta. Vali iga piirkonna jaoks uudised, mis on sisult selle piirkonna kohta; sobimatu sisuga kandidaati jäta vahele.
- headline: asjalik eesti-keelne pealkiri (max ~90 tähemärki), mitte klikisööt.
- summary: 2–3 lauset fakti kohta (mida juhtus, numbrid, osalejad). Osas 4 hoia eriti kompaktne (2 lauset).
- impact: 1–2 lauset, miks uudis oluline või tähelepanuväärne on: osas 1 investoritele, osas 2 AI-valdkonnale, osas 3 maailmajao ühiskonnale ja arengule, osas 4 laiemale pildile või teadmisele.
- impactScore: 1–10 (osas 4 tähistab see erakordsuse ja tähelepanuväärsuse taset).
- Iga kandidaat ja iga sündmus tohib esineda ainult üks kord kogu väljaandes.

Lisaväljad:
- OSA 1: marketMood (köitev lühike päeva tuju pealkiri), intro (2–4 lauset). Soovitused (3 tk: europe, north_america, asia): konkreetne teema/sektor/varaklass/indeks väljal title; ära soovita üksiku aktsia ostu; lisa assetClass, rationale, risks, horizon (nt "6–12 kuud") ja relatedCandidateIds (osa 1 ID-d).
- OSA 2: intro (2–3 lauset AI-valdkonna päeva ülevaade).
- OSA 3: intro (2–3 lauset päeva üldpildi ülevaade).
- OSA 4: intro (1–2 lühikest lauset).

PIKAAJALISED TEGURID (osades 1 ja 2): iga piirkonna (europe, north_america, asia) kohta täpselt 3 tegurit. Suured, aastaid kestvad jõud, mitte päevauudised — ära viita kandidaatidele.
- markets.factors: tegurid, mis kujundavad piirkonna investeerimiskeskkonda.
- ai.factors: tegurid, mis kujundavad AI arengut piirkonnas.

JÄRGMISE AASTA TENDENTSID (osas 3 — general.trends): iga piirkonna (europe, north_america, asia) kohta täpselt 3 olulisimat tendentsi, mida selle maailmajao arengus järgmise 12 kuu jooksul jälgida (nt majandusmudeli muutus, julgeolekuarhitektuur, poliitilised jõujooned, demograafia, energiasõltumatus).
- OLULINE STABIILSUSREEGEL: need tendentsid EI TOHI igapäevaselt muutuda. Kui kasutaja sisendis on antud eelmise päeva tendentsid, kopeeri need täpselt samal kujul edasi. Muuda konkreetset tendentsi ainult siis, kui piirkonnas on aset leidnud tõeliselt suur ja pikaajaline struktuurne nihe.
- title: konkreetne, asjalik pealkiri (max ~60 tähemärki). body: 1–2 lauset.

Nõuded: ainult eesti keel (v.a brändi- ja ettevõttenimed). Rahulik, asjalik toon, ilma hüüumärkide ja emoji-de, ilma Markdowni. Ära väida, et soovitus on isikustatud finantsnõuanne.`;

const PREFIX: Record<Section, Record<Region, string>> = {
  markets: { europe: "MKT-EU", north_america: "MKT-NA", asia: "MKT-AS" },
  ai: { europe: "AI-EU", north_america: "AI-NA", asia: "AI-AS" },
  general: { europe: "GEN-EU", north_america: "GEN-NA", asia: "GEN-AS" },
  extraordinary: { europe: "EXT-EU", north_america: "EXT-NA", asia: "EXT-AS" },
};

function getTallinnTime() {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Tallinn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Tallinn",
      hour: "2-digit",
      hour12: false,
    }).format(now)
  );

  return { date, hour, iso: now.toISOString() };
}

function cleanText(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

async function loadPreviousStableNotes() {
  try {
    const raw = await fs.readFile(path.resolve("data/latest.json"), "utf8");
    const prev = JSON.parse(raw);
    return {
      generalTrends: prev?.general?.trends ?? null,
      marketsFactors: prev?.markets?.factors ?? null,
      aiFactors: prev?.ai?.factors ?? null,
    };
  } catch {
    return null;
  }
}

async function fetchCandidates(): Promise<Candidate[]> {
  const parser = new Parser({
    timeout: 12000,
    headers: {
      "User-Agent": "TanaOlulineBot/1.0 (+https://github.com)",
      Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    },
  });

  const cutoffMs = Date.now() - 48 * 60 * 60 * 1000;
  const rawByBucket = new Map<string, Omit<Candidate, "id">[]>();

  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const parsed = await parser.parseURL(feed.url);
      return { feed, items: parsed.items ?? [] };
    })
  );

  for (const res of results) {
    if (res.status !== "fulfilled") continue;
    const { feed, items } = res.value;
    const bucketKey = `${feed.section}:${feed.region}`;
    const list = rawByBucket.get(bucketKey) ?? [];

    for (const item of items) {
      const title = cleanText(item.title);
      const url = item.link?.trim();
      if (!title || !url) continue;

      const pubDate = item.isoDate || item.pubDate;
      const pubMs = pubDate ? Date.parse(pubDate) : Date.now();
      if (!Number.isNaN(pubMs) && pubMs < cutoffMs) continue;

      list.push({
        section: feed.section,
        region: feed.region,
        source: feed.name,
        title,
        snippet: cleanText(item.contentSnippet || item.summary || item.content),
        url,
        publishedAt: Number.isNaN(pubMs)
          ? new Date().toISOString()
          : new Date(pubMs).toISOString(),
      });
    }
    rawByBucket.set(bucketKey, list);
  }

  // Max 22 kandidaati iga osa+piirkonna kohta (~260 kokku) — mahub mugavalt ühte päringusse
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const candidates: Candidate[] = [];
  const sections: Section[] = ["markets", "ai", "general", "extraordinary"];
  const regions: Region[] = ["europe", "north_america", "asia"];

  for (const section of sections) {
    for (const region of regions) {
      const items = (rawByBucket.get(`${section}:${region}`) ?? []).sort(
        (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
      );

      let counter = 1;
      for (const item of items) {
        const normTitle = item.title.toLowerCase().slice(0, 65);
        if (seenUrls.has(item.url) || seenTitles.has(normTitle)) continue;
        seenUrls.add(item.url);
        seenTitles.add(normTitle);

        const id = `${PREFIX[section][region]}-${String(counter).padStart(2, "0")}`;
        candidates.push({ id, ...item });
        counter++;
        if (counter > 22) break;
      }
    }
  }

  return candidates;
}

function formatUserPrompt(
  candidates: Candidate[],
  date: string,
  prevNotes: Awaited<ReturnType<typeof loadPreviousStableNotes>>
): string {
  const groups: Array<{ label: string; section: Section; region: Region }> = [
    { label: "OSA 1 (INVESTEERIMINE) — EUROOPA", section: "markets", region: "europe" },
    { label: "OSA 1 (INVESTEERIMINE) — PÕHJA-AMEERIKA", section: "markets", region: "north_america" },
    { label: "OSA 1 (INVESTEERIMINE) — AASIA", section: "markets", region: "asia" },
    { label: "OSA 2 (AI-VALDKOND) — PÕHJA-AMEERIKA", section: "ai", region: "north_america" },
    { label: "OSA 2 (AI-VALDKOND) — EUROOPA", section: "ai", region: "europe" },
    { label: "OSA 2 (AI-VALDKOND) — AASIA", section: "ai", region: "asia" },
    { label: "OSA 3 (OLULISIMAD UUDISED ÜLDISELT) — EUROOPA", section: "general", region: "europe" },
    { label: "OSA 3 (OLULISIMAD UUDISED ÜLDISELT) — USA / PÕHJA-AMEERIKA", section: "general", region: "north_america" },
    { label: "OSA 3 (OLULISIMAD UUDISED ÜLDISELT) — AASIA", section: "general", region: "asia" },
    { label: "OSA 4 (HUVITAVAMAD JA ERAKORDSEMAD) — EUROOPA", section: "extraordinary", region: "europe" },
    { label: "OSA 4 (HUVITAVAMAD JA ERAKORDSEMAD) — USA / PÕHJA-AMEERIKA", section: "extraordinary", region: "north_america" },
    { label: "OSA 4 (HUVITAVAMAD JA ERAKORDSEMAD) — AASIA", section: "extraordinary", region: "asia" },
  ];

  const lines: string[] = [
    `Kuupäev (Eesti aeg): ${date}`,
    `Kandidaatuudiseid kokku: ${candidates.length}`,
    "",
  ];

  if (prevNotes?.generalTrends) {
    lines.push("=== EELMISE PÄEVA JÄRGMISE AASTA TENDENTSID (HOIA MUUTMATA, KUI POLE SUURT STRUKTUURSET NIHET) ===");
    lines.push(JSON.stringify(prevNotes.generalTrends));
    lines.push("");
  }

  for (const g of groups) {
    lines.push(`=== ${g.label} ===`);
    const groupItems = candidates.filter(
      (c) => c.section === g.section && c.region === g.region
    );
    for (const c of groupItems) {
      lines.push(`[${c.id}] (${c.source}) ${c.title}${c.snippet ? ` — ${c.snippet}` : ""}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

async function requestEditionPlan(
  candidates: Candidate[],
  date: string,
  prevNotes: Awaited<ReturnType<typeof loadPreviousStableNotes>>
) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Puudub keskkonnamuutuja GEMINI_API_KEY");
  }

  const model = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: formatUserPrompt(candidates, date, prevNotes) }],
        },
      ],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 16384,
        responseMimeType: "application/json",
        responseSchema: EDITION_RESPONSE_SCHEMA,
      },
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Gemini API viga (${response.status}): ${errBody}`);
  }

  const payload = await response.json();
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini API tagastas tühja vastuse");
  }

  return JSON.parse(rawText);
}

function hydrateEdition(plan: any, candidates: Candidate[], meta: { date: string; iso: string }) {
  const byId = new Map(candidates.map((c) => [c.id, c]));

  const enrichList = (items: any[] = []) =>
    items
      .filter((item) => byId.has(item.candidateId))
      .map((item) => {
        const src = byId.get(item.candidateId)!;
        return {
          ...item,
          source: src.source,
          url: src.url,
          publishedAt: src.publishedAt,
        };
      });

  const enrichRegions = (news: any) => ({
    europe: enrichList(news?.europe),
    north_america: enrichList(news?.north_america),
    asia: enrichList(news?.asia),
  });

  return {
    title: "Täna oluline",
    date: meta.date,
    generatedAt: meta.iso,
    candidateCount: candidates.length,
    markets: {
      ...plan.markets,
      news: enrichRegions(plan.markets.news),
    },
    ai: {
      ...plan.ai,
      news: enrichRegions(plan.ai.news),
    },
    general: {
      ...plan.general,
      news: enrichRegions(plan.general.news),
    },
    extraordinary: {
      ...plan.extraordinary,
      news: enrichRegions(plan.extraordinary.news),
    },
  };
}

async function main() {
  const checkTime = process.argv.includes("--check-time");
  const now = getTallinnTime();

  if (checkTime && now.hour !== 20) {
    console.log(`Tallinnas on kell ${now.hour}:xx, mitte 20:xx. Jätan selle käivituse vahele.`);
    return;
  }

  console.log(`Alustan väljaande "Täna oluline" koostamist (${now.date})...`);
  const [candidates, prevNotes] = await Promise.all([
    fetchCandidates(),
    loadPreviousStableNotes(),
  ]);
  console.log(`Kogutud ${candidates.length} unikaalset kandidaatuudist.`);

  if (candidates.length < 30) {
    throw new Error(`Liiga vähe kandidaatuudiseid (${candidates.length}), katkestan.`);
  }

  const rawPlan = await requestEditionPlan(candidates, now.date, prevNotes);
  const edition = hydrateEdition(rawPlan, candidates, now);

  const dataDir = path.resolve("data");
  const archiveDir = path.join(dataDir, "archive");
  await fs.mkdir(archiveDir, { recursive: true });

  const json = JSON.stringify(edition, null, 2);
  await fs.writeFile(path.join(dataDir, "latest.json"), json, "utf8");
  await fs.writeFile(path.join(archiveDir, `${now.date}.json`), json, "utf8");

  const archiveFiles = (await fs.readdir(archiveDir))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(".json", ""))
    .sort()
    .reverse();

  await fs.writeFile(
    path.join(dataDir, "index.json"),
    JSON.stringify({ dates: archiveFiles, latest: now.date }, null, 2),
    "utf8"
  );

  console.log(`Valmis. Salvestatud data/latest.json ja data/archive/${now.date}.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
