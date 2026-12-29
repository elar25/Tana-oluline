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

const EVENING_WINDOW_START_MIN = 19 * 60 + 50; // 19:50
const EVENING_WINDOW_END_MIN = 22 * 60 + 30;   // 22:30

const COMMON_RULES = `Üldised reeglid iga uudise kohta:
- candidateId PEAB olema antud kandidaatide nimekirjast (vastava piirkonna ID). Ära leiuta uudiseid ega ID-sid.
- Kandidaadid on loetletud eeldatava piirkonna all, kuid mõni uudis on sisult teise piirkonna kohta. Vali iga piirkonna jaoks uudised, mis on sisult selle piirkonna kohta; sobimatu sisuga kandidaat jäta vahele.
- headline: asjalik eesti-keelne pealkiri (max ~90 tähemärki), mitte klikisööt.
- summary: 2–3 lauset fakti kohta (mida juhtus, numbrid, osalejad).
- impact: 1–2 lauset, miks uudis oluline on.
- impactScore: 1–10.
- Iga kandidaat ja iga sündmus tohib esineda ainult üks kord.
- Ainult eesti keel (v.a brändi- ja ettevõttenimed). Rahulik, asjalik toon, ilma hüüumärkide ja emoji-de, ilma Markdowni.`;

const PREFIX: Record<Section, Record<Region, string>> = {
  general: { europe: "GEN-EU", north_america: "GEN-NA", asia: "GEN-AS" },
  ai: { europe: "AI-EU", north_america: "AI-NA", asia: "AI-AS" },
  markets: { europe: "MKT-EU", north_america: "MKT-NA", asia: "MKT-AS" },
  extraordinary: { europe: "EXT-EU", north_america: "EXT-NA", asia: "EXT-AS" },
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getTallinnParts(dateObj: Date) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Tallinn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dateObj);

  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Tallinn",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(dateObj);

  const hour = Number(timeParts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(timeParts.find((p) => p.type === "minute")?.value ?? 0);

  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Tallinn",
    weekday: "short",
  }).format(dateObj);

  return {
    date,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    weekday,
    iso: dateObj.toISOString(),
    ms: dateObj.getTime(),
  };
}

function getTallinnTime() {
  return getTallinnParts(new Date());
}

async function hasTodaysEveningEdition(currentDate: string): Promise<boolean> {
  try {
    const raw = await fs.readFile(path.resolve("data/latest.json"), "utf8");
    const latest = JSON.parse(raw);
    if (latest?.date !== currentDate || !latest?.generatedAt) return false;
    const dt = new Date(latest.generatedAt);
    if (Number.isNaN(dt.getTime())) return false;
    const gen = getTallinnParts(dt);
    return gen.date === currentDate && gen.minutesOfDay >= EVENING_WINDOW_START_MIN;
  } catch {
    return false;
  }
}

function cleanText(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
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
    // Arhiivi kausta veel pole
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

async function fetchXmlWithTimeout(url: string, timeoutMs = 8000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "TanaOlulineBot/1.0 (+https://github.com)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCandidates(prevCtx: PreviousContext): Promise<Candidate[]> {
  const t0 = Date.now();
  const parser = new Parser();

  const byBucketAndSource = new Map<string, Map<string, Omit<Candidate, "id">[]>>();
  const fallbackByBucketAndSource = new Map<string, Map<string, Omit<Candidate, "id">[]>>();
  const extendedCutoffMs = prevCtx.cutoffMs - 12 * 60 * 60 * 1000;

  let okFeeds = 0;
  let failedFeeds = 0;

  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const xml = await fetchXmlWithTimeout(feed.url, 8000);
      const parsed = await parser.parseString(xml);
      return { feed, items: parsed.items ?? [] };
    })
  );

  for (const res of results) {
    if (res.status !== "fulfilled") {
      failedFeeds++;
      continue;
    }
    okFeeds++;
    const { feed, items } = res.value;
    const bucketKey = `${feed.section}:${feed.region}`;

    for (const item of items) {
      const title = cleanText(item.title);
      const url = item.link?.trim();
      if (!title || !url) continue;
      if (prevCtx.usedUrls.has(url)) continue;

      const pubDate = item.isoDate || item.pubDate;
      if (!pubDate) continue;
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

  // Round-robin valik allikate vahel (max 15 kandidaati iga kategooria kohta = ~180 kokku)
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
      const nextCounter = pickRoundRobin(
        byBucketAndSource.get(bucketKey),
        15,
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
          8,
          section,
          region,
          nextCounter
        );
      }
    }
  }

  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `RSS-kogumine valmis ${sec}s jooksul (${okFeeds}/${FEEDS.length} allikat õnnestus, ${failedFeeds} aegus/ebaõnnestus).`
  );
  return candidates;
}

function formatSectionCandidates(
  candidates: Candidate[],
  section: Section,
  regionOrder: Region[],
  date: string,
  windowLabel: string,
  extraHeader = ""
): string {
  const labels: Record<Region, string> = {
    europe: "EUROOPA",
    north_america: "USA / PÕHJA-AMEERIKA",
    asia: "AASIA",
  };

  const lines: string[] = [
    `Kuupäev (Eesti aeg): ${date}`,
    `Uudiste aken: ${windowLabel}`,
    "",
  ];

  if (extraHeader) {
    lines.push(extraHeader, "");
  }

  for (const region of regionOrder) {
    lines.push(`=== ${labels[region]} ===`);
    const items = candidates.filter((c) => c.section === section && c.region === region);
    for (const c of items) {
      lines.push(`[${c.id}] (${c.source}) ${c.title}${c.snippet ? ` — ${c.snippet}` : ""}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

async function callGeminiSection(
  label: string,
  systemPrompt: string,
  userPrompt: string,
  responseSchema: any,
  startDelayMs = 0
) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Puudub keskkonnamuutuja GEMINI_API_KEY");
  }

  if (startDelayMs > 0) {
    await sleep(startDelayMs);
  }

  const model = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.25,
            // Piisav varu, et Gemini sisemine arutlus (thinking tokens) + JSON ei lõikuks pooleks
            maxOutputTokens: 24576,
            responseMimeType: "application/json",
            responseSchema,
          },
        }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
          const waitSec = attempt * 5;
          console.log(
            `[${label}] Ajutine viga (${response.status}), proovin ${waitSec}s pärast uuesti (katse ${attempt}/${maxAttempts})...`
          );
          await sleep(waitSec * 1000);
          continue;
        }
        throw new Error(`[${label}] Gemini API viga (${response.status}): ${errBody}`);
      }

      const payload = await response.json();
      const candidate = payload?.candidates?.[0];
      const finishReason = candidate?.finishReason;
      const rawText = candidate?.content?.parts?.[0]?.text;

      if (!rawText) {
        if (attempt < maxAttempts) {
          console.log(
            `[${label}] Tühi vastus (finishReason=${finishReason}), proovin uuesti (katse ${attempt}/${maxAttempts})...`
          );
          await sleep(4000);
          continue;
        }
        throw new Error(`[${label}] Gemini API tagastas tühja vastuse (finishReason=${finishReason})`);
      }

      try {
        const parsed = JSON.parse(rawText);
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[${label}] Valmis ${elapsed}s jooksul.`);
        return parsed;
      } catch (parseErr: any) {
        if (attempt < maxAttempts) {
          console.log(
            `[${label}] Katkenud JSON (finishReason=${finishReason}), proovin uuesti (katse ${attempt}/${maxAttempts})...`
          );
          await sleep(4000);
          continue;
        }
        throw new Error(
          `[${label}] JSON parsimise viga (finishReason=${finishReason}): ${parseErr?.message}`
        );
      }
    } catch (err: any) {
      const isRetryable =
        err?.name === "AbortError" ||
        err?.code === "UND_ERR_CONNECT_TIMEOUT" ||
        err?.code === "ECONNRESET";
      if (attempt < maxAttempts && isRetryable) {
        console.log(
          `[${label}] Ühendus aegus/katkes, proovin uuesti (katse ${attempt}/${maxAttempts})...`
        );
        await sleep(4000);
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

async function generateAllSections(
  candidates: Candidate[],
  now: ReturnType<typeof getTallinnTime>,
  prevCtx: PreviousContext
) {
  // Hoia järgmise aasta tendentsid täiesti muutumatuna (värskenda ainult kui puuduvad või pühapäeviti)
  const reuseTrends = Boolean(prevCtx.generalTrends) && now.weekday !== "Sun";

  const generalSchema = reuseTrends
    ? {
        type: "OBJECT",
        properties: {
          intro: EDITION_RESPONSE_SCHEMA.properties.general.properties.intro,
          news: EDITION_RESPONSE_SCHEMA.properties.general.properties.news,
        },
        required: ["intro", "news"],
      }
    : EDITION_RESPONSE_SCHEMA.properties.general;

  const generalPrompt = `Sa oled väljaande "Täna oluline" vanem toimetaja. Koostad osa 1: OLULISIMAD UUDISED ÜLDISELT.
Vali kandidaatide hulgast 6 uudist, mis on vastava maailmajao jaoks kõige olulisemad JÄRGMISE AASTA (järgmise 12 kuu) kontekstis (poliitika, julgeolek, ühiskond, diplomaatia, majanduspoliitika, suured riiklikud või rahvusvahelised otsused): täpselt 3 EUROOPA, 2 USA (Põhja-Ameerika) ja 1 AASIA kandidaat.
- EUROOPA FOOKUS: vaata KOGU Euroopat (EL, suured Euroopa riigid, kogu maailmajao julgeolek ja ühiskond). Ära keskendu ühele väikeriigile.
- intro: 2–3 lauset päeva üldpildi ülevaade järgmise aasta valguses.
- impact: 1–2 lauset, miks uudis on oluline maailmajao järgmise aasta arengu vaates.
${
  reuseTrends
    ? ""
    : `- trends: iga piirkonna (europe, north_america, asia) kohta täpselt 3 püsivamat tendentsi, mida järgmise 12 kuu jooksul jälgida. Kui sisendis on eelmised tendentsid, jäta need samaks, v.a suure struktuurse nihke korral. title max ~60 tähemärki, body 1–2 lauset.`
}
${COMMON_RULES}`;

  const aiPrompt = `Sa oled väljaande "Täna oluline" tehnoloogiaanalüütik. Koostad osa 2: AI-VALDKOND.
Vali 6 AI-valdkonna päeva kõige olulisemat ja mõjukamat uudist ÜLDISELT — mitte investeerimisnurga alt: täpselt 3 PÕHJA-AMEERIKA, 2 EUROOPA ja 1 AASIA kandidaat.
Eelista arenguid, mis muudavad valdkonda: uued mudelid ja tooted, teaduslikud läbimurded, ohutus ja riskid, regulatsioon ja poliitika, kiibid ja arvutusvõimsus, geopoliitika, suured strateegilised otsused. Ei pea olema aktsia- ega börsiuudis.
- intro: 2–3 lauset AI-valdkonna päeva ülevaade.
- impact: 1–2 lauset, miks uudis on oluline AI-valdkonnale (tehnoloogia, kasutus, regulatsioon, konkurents).
- factors: iga piirkonna (europe, north_america, asia) kohta täpselt 3 pikaajalist tegurit, mis kujundavad AI arengut (aastaid kestvad jõud, mitte päevauudised; ära viita kandidaatidele). title max ~60 tähemärki, body 1–2 lauset.
${COMMON_RULES}`;

  const marketsPrompt = `Sa oled väljaande "Täna oluline" vanem finantsajakirjanik. Koostad osa 3: INVESTEERIMINE.
Vali 6 uudist, mis mõjutavad vastava maailmajao turge ja investeerimiskeskkonda tõenäoliselt kõige rohkem JÄRGMISE 2–3 AASTA LÕIKES (mitte ühepäevane hinnakõikumine): täpselt 3 EUROOPA (kogu Euroopa), 2 PÕHJA-AMEERIKA (USA ja Kanada) ja 1 AASIA kandidaat.
- marketMood: köitev lühike eesti-keelne päeva tuju pealkiri.
- intro: 2–4 lauset päeva ülevaade.
- impact: 1–2 lauset, miks uudis on oluline investoritele järgmise 2–3 aasta vaates (varaklassid, sektorid, riskid).
- recommendations (3 tk: europe, north_america, asia): konkreetne teema/sektor/varaklass/indeks väljal title; ära soovita üksiku aktsia ostu; lisa assetClass, rationale (2–3 aasta vaates), risks, horizon (nt "2–3 aastat" või "12–36 kuud") ja relatedCandidateIds. Ära väida, et soovitus on isikustatud finantsnõuanne.
- factors: iga piirkonna (europe, north_america, asia) kohta täpselt 3 pikaajalist tegurit, mis kujundavad investeerimiskeskkonda (aastaid kestvad jõud, ära viita kandidaatidele). title max ~60 tähemärki, body 1–2 lauset.
${COMMON_RULES}`;

  const extraordinaryPrompt = `Sa oled väljaande "Täna oluline" toimetaja. Koostad osa 4: HUVITAVAMAD JA ERAKORDSEMAD SÜNDMUSED.
Vali 6 selle maailmajao erakordset, ühekordset, üllatavat ning ehk ka pisut humoorikat sündmust (veidrad juhtumised, ebatavalised avastused, erakordsed rekordid, muigama panevad lood kultuurist, loodusest, teadusest või igapäevaelust): täpselt 3 EUROOPA (kogu Euroopa), 2 USA (Põhja-Ameerika) ja 1 AASIA kandidaat. Väldi süngeid poliitika- ja sõjauudiseid.
- intro: 1–2 lühikest lauset.
- summary: hoia kompaktne (2 lauset).
- impact: 1–2 lauset, miks see sündmus on erakordne või muigama panev.
- impactScore: 1–10 (erakordsuse tase).
${COMMON_RULES}`;

  const trendsHint =
    !reuseTrends && prevCtx.generalTrends
      ? `EELMISED TENDENTSID (hoia muutmata, kui pole suurt struktuurset nihet):\n${JSON.stringify(prevCtx.generalTrends)}`
      : "";

  // Kerge 400ms nihe vähendab 503 koormusvigu, kuid kõik 4 osa jooksevad sisuliselt paralleelselt
  const [generalRaw, aiRaw, marketsRaw, extraordinaryRaw] = await Promise.all([
    callGeminiSection(
      "Osa 1: Üldised",
      generalPrompt,
      formatSectionCandidates(candidates, "general", ["europe", "north_america", "asia"], now.date, prevCtx.windowLabel, trendsHint),
      generalSchema,
      0
    ),
    callGeminiSection(
      "Osa 2: AI",
      aiPrompt,
      formatSectionCandidates(candidates, "ai", ["north_america", "europe", "asia"], now.date, prevCtx.windowLabel),
      EDITION_RESPONSE_SCHEMA.properties.ai,
      400
    ),
    callGeminiSection(
      "Osa 3: Investeerimine",
      marketsPrompt,
      formatSectionCandidates(candidates, "markets", ["europe", "north_america", "asia"], now.date, prevCtx.windowLabel),
      EDITION_RESPONSE_SCHEMA.properties.markets,
      800
    ),
    callGeminiSection(
      "Osa 4: Huvitavamad",
      extraordinaryPrompt,
      formatSectionCandidates(candidates, "extraordinary", ["europe", "north_america", "asia"], now.date, prevCtx.windowLabel),
      EDITION_RESPONSE_SCHEMA.properties.extraordinary,
      1200
    ),
  ]);

  if (reuseTrends) {
    generalRaw.trends = prevCtx.generalTrends;
  }

  return {
    general: generalRaw,
    ai: aiRaw,
    markets: marketsRaw,
    extraordinary: extraordinaryRaw,
  };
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
  const totalStart = Date.now();
  const checkTime = process.argv.includes("--check-time");
  const now = getTallinnTime();

  if (checkTime) {
    const timeLabel = `${String(now.hour).padStart(2, "0")}:${String(now.minute).padStart(2, "0")}`;
    if (now.minutesOfDay < EVENING_WINDOW_START_MIN || now.minutesOfDay > EVENING_WINDOW_END_MIN) {
      console.log(
        `Tallinnas on kell ${timeLabel} (väljaspool 19:50–22:30 akent). Jätan selle käivituse vahele.`
      );
      return;
    }
    if (await hasTodaysEveningEdition(now.date)) {
      console.log(
        `Tänane (${now.date}) õhtune väljaanne on juba koostatud. Jätan korduskäivituse vahele.`
      );
      return;
    }
  }

  console.log(`Alustan väljaande "Täna oluline" koostamist (${now.date})...`);
  const prevCtx = await loadPreviousContext(now.date, now.ms);
  console.log(`Uudiste aken: ${prevCtx.windowLabel} (välistatud ${prevCtx.usedUrls.size} varasemat linki).`);

  const candidates = await fetchCandidates(prevCtx);
  console.log(`Kogutud ${candidates.length} unikaalset värsket kandidaatuudist.`);

  if (candidates.length < 25) {
    throw new Error(`Liiga vähe kandidaatuudiseid (${candidates.length}), katkestan.`);
  }

  const rawPlan = await generateAllSections(candidates, now, prevCtx);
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

  const totalSec = ((Date.now() - totalStart) / 1000).toFixed(1);
  console.log(`Valmis ${totalSec}s jooksul. Salvestatud data/latest.json ja data/archive/${now.date}.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
