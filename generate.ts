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

interface PreviousContext {
  cutoffMs: number;
  windowLabel: string;
  usedUrls: Set<string>;
  generalTrends: any | null;
}

const SYSTEM_PROMPT = `Sa oled väljaande "Täna oluline" vanem toimetaja, finantsajakirjanik ja tehnoloogiaanalüütik, kes koostab iga päev kell 20.00 Eesti aja järgi kompaktse eesti-keelse päevaväljaande neljas osas:
(1) OLULISIMAD UUDISED ÜLDISELT
(2) AI-VALDKOND
(3) INVESTEERIMINE
(4) HUVITAVAMAD JA ERAKORDSEMAD SÜNDMUSED

Kõik esitatud kandidaatuudised on avaldatud pärast eelmist päevaväljaannet.

OSA 1 — OLULISIMAD UUDISED ÜLDISELT (väljal "general"). Vali 6 uudist, mis on vastava maailmajao jaoks kõige olulisemad JÄRGMISE AASTA (järgmise 12 kuu) kontekstis (poliitika, julgeolek, ühiskond, diplomaatia, majanduspoliitika, suured riiklikud või rahvusvahelised otsused): täpselt 3 EUROOPA, 2 USA (Põhja-Ameerika) ja 1 AASIA kandidaat.
- EUROOPA FOOKUS: vaata KOGU Euroopat (Euroopa Liit, suured Euroopa riigid, kogu maailmajao julgeolek, majandus ja ühiskond). Ära keskendu ühele väikeriigile ega Eestile; vali üle-euroopalise kaaluga uudised.

OSA 2 — AI-VALDKOND (väljal "ai"). Vali 6 AI-valdkonna päeva kõige olulisemat ja mõjukamat uudist ÜLDISELT — mitte investeerimisnurga alt: täpselt 3 PÕHJA-AMEERIKA, 2 EUROOPA ja 1 AASIA kandidaat. Eelista arenguid, mis muudavad valdkonda: uued mudelid ja tooted, teaduslikud läbimurded, ohutus ja riskid, regulatsioon ja poliitika, kiibid ja arvutusvõimsus, geopoliitika, suured strateegilised otsused. Ei pea olema aktsia- ega börsiuudis.

OSA 3 — INVESTEERIMINE (väljal "markets"). Vali kandidaatide hulgast 6 uudist, mis mõjutavad vastava maailmajao turge ja investeerimiskeskkonda tõenäoliselt kõige rohkem JÄRGMISE 2–3 AASTA LÕIKES (mitte lühiajaline ühepäevane hinnakõikumine): täpselt 3 EUROOPA (kogu Euroopa), 2 PÕHJA-AMEERIKA (USA ja Kanada) ja 1 AASIA kandidaat. Eelista rahapoliitikat, tööstus- ja kaubanduspoliitikat, struktuurseid turumuutusi, suuri sektoriüleseid otsuseid ja pikema mõjuga majandusnäitajaid. Seejärel kirjuta üks investeerimissoovitus Euroopa, üks Põhja-Ameerika ja üks Aasia kohta.

OSA 4 — HUVITAVAMAD JA ERAKORDSEMAD SÜNDMUSED (väljal "extraordinary"). Vali 6 selle maailmajao erakordset, ühekordset, üllatavat ning ehk ka pisut humoorikat sündmust (veidrad juhtumised, ebatavalised avastused, erakordsed rekordid, kummalised kohalikud sündmused, muigama panevad lood kultuurist, loodusest või igapäevaelust): täpselt 3 EUROOPA (kogu Euroopa), 2 USA (Põhja-Ameerika) ja 1 AASIA kandidaat. Väldi süngeid poliitika- ja sõjauudiseid — hoia see jaotis kerge, üllatav ja huvitav.

Reeglid iga uudise kohta (kõigis 4 osas):
- candidateId PEAB olema antud kandidaatide nimekirjast (vastava osa ja piirkonna ID). Ära leiuta uudiseid ega ID-sid.
- Kandidaadid on loetletud eeldatava piirkonna all, kuid mõni uudis on sisult teise piirkonna kohta. Vali iga piirkonna jaoks uudised, mis on sisult selle piirkonna kohta; sobimatu sisuga kandidaati jäta vahele.
- headline: asjalik eesti-keelne pealkiri (max ~90 tähemärki), mitte klikisööt.
- summary: 2–3 lauset fakti kohta (mida juhtus, numbrid, osalejad). Osas 4 hoia eriti kompaktne (2 lauset).
- impact: 1–2 lauset, miks uudis oluline või tähelepanuväärne on: osas 1 (general) maailmajao järgmise aasta arengu vaates, osas 2 (ai) AI-valdkonnale, osas 3 (markets) investoritele järgmise 2–3 aasta vaates, osas 4 (extraordinary) miks see sündmus on erakordne või muigama panev.
- impactScore: 1–10 (osas 4 tähistab see erakordsuse taset).
- Iga kandidaat ja iga sündmus tohib esineda ainult üks kord kogu väljaandes.

Lisaväljad:
- OSA 1 (general): intro (2–3 lauset päeva üldpildi ülevaade järgmise aasta valguses).
- OSA 2 (ai): intro (2–3 lauset AI-valdkonna päeva ülevaade).
- OSA 3 (markets): marketMood (köitev lühike eesti-keelne päeva tuju pealkiri), intro (2–4 lauset). Soovitused (3 tk: europe, north_america, asia): konkreetne teema/sektor/varaklass/indeks väljal title; ära soovita üksiku aktsia ostu; lisa assetClass, rationale (sidudes 2–3 aasta vaatega), risks, horizon (nt "2–3 aastat" või "12–36 kuud") ja relatedCandidateIds (osa 3 / markets ID-d).
- OSA 4 (extraordinary): intro (1–2 lühikest lauset).

JÄRGMISE AASTA TENDENTSID (osas 1 — general.trends): iga piirkonna (europe, north_america, asia) kohta täpselt 3 olulisimat tendentsi, mida selle maailmajao arengus järgmise 12 kuu jooksul jälgida (nt majandusmudeli muutus, julgeolekuarhitektuur, poliitilised jõujooned, demograafia, energiasõltumatus). Euroopa puhul vaata kogu Euroopat.
- OLULINE STABIILSUSREEGEL: need tendentsid EI TOHI igapäevaselt muutuda. Kui kasutaja sisendis on antud eelmise päeva tendentsid, kopeeri need täpselt samal kujul edasi. Muuda konkreetset tendentsi ainult siis, kui piirkonnas on aset leidnud tõeliselt suur ja pikaajaline struktuurne nihe.

PIKAAJALISED TEGURID (osades 2 ja 3): iga piirkonna (europe, north_america, asia) kohta täpselt 3 tegurit. Suured, aastaid kestvad jõud, mitte päevauudised — ära viita kandidaatidele.
- ai.factors: tegurid, mis kujundavad AI arengut piirkonnas.
- markets.factors: tegurid, mis kujundavad piirkonna investeerimiskeskkonda.
- title: konkreetne, asjalik pealkiri (max ~60 tähemärki). body: 1–2 lauset.

Nõuded: ainult eesti keel (v.a brändi- ja ettevõttenimed). Rahulik, asjalik toon (osas 4 võib olla kerge muie, kuid jää viisakaks ja ajakirjanduslikuks), ilma hüüumärkide ja emoji-de, ilma Markdowni. Ära väida, et soovitus on isikustatud finantsnõuanne.`;

const PREFIX: Record<Section, Record<Region, string>> = {
  general: { europe: "GEN-EU", north_america: "GEN-NA", asia: "GEN-AS" },
  ai: { europe: "AI-EU", north_america: "AI-NA", asia: "AI-AS" },
  markets: { europe: "MKT-EU", north_america: "MKT-NA", asia: "MKT-AS" },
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

  return { date, hour, iso: now.toISOString(), ms: now.getTime() };
}

function cleanText(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

function extractUrlsFromEdition(edition: any): string[] {
  const urls: string[] = [];
  for (const sec of ["general", "ai", "markets", "extraordinary"]) {
    const news = edition?.[sec]?.news;
    if (!news) continue;
    for (const reg of ["europe", "north_america", "asia"]) {
      for (const item of news?.[reg] ?? []) {
        if (typeof item?.url === "string" && item.url.trim()) {
          urls.push(item.url.trim());
        }
      }
    }
  }
  return urls;
}

async function loadPreviousContext(currentDate: string, nowMs: number): Promise<PreviousContext> {
  const fallbackCutoff = nowMs - 24 * 60 * 60 * 1000;
  const usedUrls = new Set<string>();
  let prevDayEdition: any = null;

  try {
    const archiveDir = path.resolve("data/archive");
    const files = (await fs.readdir(archiveDir))
      .filter((f) => f.endsWith(".json"))
      .sort()
      .reverse();

    // Kogu viimase 7 varasema päeva URL-id, et ükski uudis ei korduks
    const priorFiles = files.filter((f) => f.replace(".json", "") < currentDate).slice(0, 7);

    for (const file of priorFiles) {
      try {
        const raw = await fs.readFile(path.join(archiveDir, file), "utf8");
        const parsed = JSON.parse(raw);
        if (!prevDayEdition) prevDayEdition = parsed;
        for (const u of extractUrlsFromEdition(parsed)) {
          usedUrls.add(u);
        }
      } catch {
        // Jäta vigane arhiivifail vahele
      }
    }
  } catch {
    // Arhiivi kausta veel pole (esimene käivitus)
  }

  let cutoffMs = fallbackCutoff;
  let windowLabel = "viimased 24 tundi";

  if (prevDayEdition?.generatedAt) {
    const prevMs = Date.parse(prevDayEdition.generatedAt);
    const maxWindowMs = 7 * 24 * 60 * 60 * 1000;
    if (!Number.isNaN(prevMs) && prevMs < nowMs && nowMs - prevMs <= maxWindowMs) {
      cutoffMs = prevMs;
      windowLabel = `pärast eelmist aruannet (${prevDayEdition.generatedAt})`;
    }
  }

  return {
    cutoffMs,
    windowLabel,
    usedUrls,
    generalTrends: prevDayEdition?.general?.trends ?? null,
  };
}

async function fetchCandidates(prevCtx: PreviousContext): Promise<Candidate[]> {
  const parser = new Parser({
    timeout: 12000,
    headers: {
      "User-Agent": "TanaOlulineBot/1.0 (+https://github.com)",
      Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    },
  });

  // Hoia allikad eraldi, et üks tiheda avaldamisega allikas ei tõrjuks teisi välja
  const byBucketAndSource = new Map<string, Map<string, Omit<Candidate, "id">[]>>();
  const fallbackByBucketAndSource = new Map<string, Map<string, Omit<Candidate, "id">[]>>();
  const extendedCutoffMs = prevCtx.cutoffMs - 12 * 60 * 60 * 1000;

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

    for (const item of items) {
      const title = cleanText(item.title);
      const url = item.link?.trim();
      if (!title || !url) continue;
      if (prevCtx.usedUrls.has(url)) continue;

      const pubDate = item.isoDate || item.pubDate;
      if (!pubDate) continue; // Kuupäevata kirjeid ei saa eelmise aruandega võrrelda
      const pubMs = Date.parse(pubDate);
      if (Number.isNaN(pubMs)) continue;

      const entry: Omit<Candidate, "id"> = {
        section: feed.section,
        region: feed.region,
        source: feed.name,
        title,
        snippet: cleanText(item.contentSnippet || item.summary || item.content),
        url,
        publishedAt: new Date(pubMs).toISOString(),
      };

      if (pubMs > prevCtx.cutoffMs) {
        if (!byBucketAndSource.has(bucketKey)) byBucketAndSource.set(bucketKey, new Map());
        const srcMap = byBucketAndSource.get(bucketKey)!;
        const arr = srcMap.get(feed.name) ?? [];
        arr.push(entry);
        srcMap.set(feed.name, arr);
      } else if (pubMs > extendedCutoffMs) {
        // Varuvariant ainult juhuks, kui mõnes kategoorias on vaiksel päeval alla 5 värske uudise
        if (!fallbackByBucketAndSource.has(bucketKey)) {
          fallbackByBucketAndSource.set(bucketKey, new Map());
        }
        const srcMap = fallbackByBucketAndSource.get(bucketKey)!;
        const arr = srcMap.get(feed.name) ?? [];
        arr.push(entry);
        srcMap.set(feed.name, arr);
      }
    }
  }

  // Round-robin valik allikate vahel: igast allikast võetakse kordamööda värskeimad,
  // et kõik allikad oleksid piirkonnas võrdselt esindatud (max 24 kandidaati kategooria kohta).
  const seenUrls = new Set<string>(prevCtx.usedUrls);
  const seenTitles = new Set<string>();
  const candidates: Candidate[] = [];
  const sections: Section[] = ["general", "ai", "markets", "extraordinary"];
  const regions: Region[] = ["europe", "north_america", "asia"];

  const pickRoundRobin = (
    srcMap: Map<string, Omit<Candidate, "id">[]> | undefined,
    limit: number,
    section: Section,
    region: Region,
    startCounter: number
  ) => {
    if (!srcMap || srcMap.size === 0) return startCounter;
    const queues = Array.from(srcMap.values()).map((arr) =>
      arr.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    );

    let counter = startCounter;
    let addedInPass = true;
    while (counter <= limit && addedInPass) {
      addedInPass = false;
      for (const q of queues) {
        while (q.length > 0) {
          const item = q.shift()!;
          const normTitle = item.title.toLowerCase().slice(0, 65);
          if (seenUrls.has(item.url) || seenTitles.has(normTitle)) continue;

          seenUrls.add(item.url);
          seenTitles.add(normTitle);
          const id = `${PREFIX[section][region]}-${String(counter).padStart(2, "0")}`;
          candidates.push({ id, ...item });
          counter++;
          addedInPass = true;
          break;
        }
        if (counter > limit) break;
      }
    }
    return counter;
  };

  for (const section of sections) {
    for (const region of regions) {
      const bucketKey = `${section}:${region}`;
      let nextCounter = pickRoundRobin(
        byBucketAndSource.get(bucketKey),
        24,
        section,
        region,
        1
      );

      if (nextCounter <= 5) {
        console.log(
          `Hoiatus: kategoorias ${bucketKey} oli pärast eelmist aruannet vaid ${nextCounter - 1} uudist, lisan varuaknast (+12h).`
        );
        pickRoundRobin(
          fallbackByBucketAndSource.get(bucketKey),
          10,
          section,
          region,
          nextCounter
        );
      }
    }
  }

  return candidates;
}

function formatUserPrompt(
  candidates: Candidate[],
  date: string,
  prevCtx: PreviousContext
): string {
  const groups: Array<{ label: string; section: Section; region: Region }> = [
    { label: "OSA 1 (OLULISIMAD UUDISED ÜLDISELT — JÄRGMINE AASTA) — EUROOPA", section: "general", region: "europe" },
    { label: "OSA 1 (OLULISIMAD UUDISED ÜLDISELT — JÄRGMINE AASTA) — USA / PÕHJA-AMEERIKA", section: "general", region: "north_america" },
    { label: "OSA 1 (OLULISIMAD UUDISED ÜLDISELT — JÄRGMINE AASTA) — AASIA", section: "general", region: "asia" },
    { label: "OSA 2 (AI-VALDKOND) — PÕHJA-AMEERIKA", section: "ai", region: "north_america" },
    { label: "OSA 2 (AI-VALDKOND) — EUROOPA", section: "ai", region: "europe" },
    { label: "OSA 2 (AI-VALDKOND) — AASIA", section: "ai", region: "asia" },
    { label: "OSA 3 (INVESTEERIMINE — 2–3 AASTA TURUMÕJU) — EUROOPA", section: "markets", region: "europe" },
    { label: "OSA 3 (INVESTEERIMINE — 2–3 AASTA TURUMÕJU) — PÕHJA-AMEERIKA", section: "markets", region: "north_america" },
    { label: "OSA 3 (INVESTEERIMINE — 2–3 AASTA TURUMÕJU) — AASIA", section: "markets", region: "asia" },
    { label: "OSA 4 (HUVITAVAMAD JA ERAKORDSEMAD SÜNDMUSED) — EUROOPA", section: "extraordinary", region: "europe" },
    { label: "OSA 4 (HUVITAVAMAD JA ERAKORDSEMAD SÜNDMUSED) — USA / PÕHJA-AMEERIKA", section: "extraordinary", region: "north_america" },
    { label: "OSA 4 (HUVITAVAMAD JA ERAKORDSEMAD SÜNDMUSED) — AASIA", section: "extraordinary", region: "asia" },
  ];

  const lines: string[] = [
    `Kuupäev (Eesti aeg): ${date}`,
    `Uudiste aken: ${prevCtx.windowLabel}`,
    `Kandidaatuudiseid kokku: ${candidates.length}`,
    "",
  ];

  if (prevCtx.generalTrends) {
    lines.push("=== EELMISE PÄEVA JÄRGMISE AASTA TENDENTSID (HOIA MUUTMATA, KUI POLE SUURT STRUKTUURSET NIHET) ===");
    lines.push(JSON.stringify(prevCtx.generalTrends));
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
  prevCtx: PreviousContext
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
          parts: [{ text: formatUserPrompt(candidates, date, prevCtx) }],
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

function hydrateEdition(
  plan: any,
  candidates: Candidate[],
  meta: { date: string; iso: string; windowStart: string }
) {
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
    windowStart: meta.windowStart,
    candidateCount: candidates.length,
    general: {
      ...plan.general,
      news: enrichRegions(plan.general.news),
    },
    ai: {
      ...plan.ai,
      news: enrichRegions(plan.ai.news),
    },
    markets: {
      ...plan.markets,
      news: enrichRegions(plan.markets.news),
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
  const prevCtx = await loadPreviousContext(now.date, now.ms);
  console.log(`Uudiste aken: ${prevCtx.windowLabel} (välistatud ${prevCtx.usedUrls.size} varasemat linki).`);

  const candidates = await fetchCandidates(prevCtx);
  console.log(`Kogutud ${candidates.length} unikaalset värsket kandidaatuudist.`);

  if (candidates.length < 25) {
    throw new Error(`Liiga vähe kandidaatuudiseid (${candidates.length}), katkestan.`);
  }

  const rawPlan = await requestEditionPlan(candidates, now.date, prevCtx);
  const edition = hydrateEdition(rawPlan, candidates, {
    date: now.date,
    iso: now.iso,
    windowStart: new Date(prevCtx.cutoffMs).toISOString(),
  });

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
