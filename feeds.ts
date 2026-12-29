export type Section = "general" | "ai" | "markets" | "extraordinary";
export type Region = "europe" | "north_america" | "asia";

export interface FeedSource {
  name: string;
  url: string;
  section: Section;
  region: Region;
}

export const FEEDS: FeedSource[] = [
  // === OSA 1: OLULISIMAD UUDISED ÜLDISELT (KOGU EUROOPA, USA/NA, AASIA) ===
  // Euroopa (üle-euroopalised allikad, ilma ühe riigi fookuseta)
  { name: "BBC Europe", url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml", section: "general", region: "europe" },
  { name: "Euronews News", url: "https://www.euronews.com/rss?level=theme&name=news", section: "general", region: "europe" },
  { name: "Deutsche Welle Europe", url: "https://rss.dw.com/xml/rss-en-eu", section: "general", region: "europe" },
  { name: "France 24 Europe", url: "https://www.france24.com/en/europe/rss", section: "general", region: "europe" },
  { name: "The Guardian Europe", url: "https://www.theguardian.com/world/europe-news/rss", section: "general", region: "europe" },
  { name: "Politico Europe", url: "https://www.politico.eu/feed/", section: "general", region: "europe" },

  // USA / Põhja-Ameerika
  { name: "NPR News", url: "https://feeds.npr.org/1001/rss.xml", section: "general", region: "north_america" },
  { name: "BBC US & Canada", url: "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml", section: "general", region: "north_america" },
  { name: "PBS NewsHour", url: "https://www.pbs.org/newshour/feeds/rss/headlines", section: "general", region: "north_america" },
  { name: "CBS News US", url: "https://www.cbsnews.com/latest/rss/us", section: "general", region: "north_america" },
  { name: "The Guardian US", url: "https://www.theguardian.com/us-news/rss", section: "general", region: "north_america" },

  // Aasia
  { name: "BBC Asia", url: "https://feeds.bbci.co.uk/news/world/asia/rss.xml", section: "general", region: "asia" },
  { name: "France 24 Asia", url: "https://www.france24.com/en/asia-pacific/rss", section: "general", region: "asia" },
  { name: "SCMP Asia", url: "https://www.scmp.com/rss/3/feed", section: "general", region: "asia" },
  { name: "CNA Asia", url: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6511", section: "general", region: "asia" },
  { name: "Deutsche Welle Asia", url: "https://rss.dw.com/xml/rss-en-asia", section: "general", region: "asia" },

  // === OSA 2: AI-VALDKOND ===
  // Põhja-Ameerika
  { name: "TechCrunch AI", url: "https://techcrunch.com/category/artificial-intelligence/feed/", section: "ai", region: "north_america" },
  { name: "MIT Technology Review", url: "https://www.technologyreview.com/feed/", section: "ai", region: "north_america" },
  { name: "The Verge AI", url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", section: "ai", region: "north_america" },
  { name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/technology-lab", section: "ai", region: "north_america" },
  { name: "OpenAI News", url: "https://openai.com/news/rss.xml", section: "ai", region: "north_america" },
  { name: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", section: "ai", region: "north_america" },

  // Euroopa
  { name: "Sifted", url: "https://sifted.eu/feed", section: "ai", region: "europe" },
  { name: "Euractiv Digital", url: "https://www.euractiv.com/sections/digital/feed/", section: "ai", region: "europe" },
  { name: "The Next Web", url: "https://thenextweb.com/feed", section: "ai", region: "europe" },
  { name: "EU-Startups", url: "https://www.eu-startups.com/feed/", section: "ai", region: "europe" },
  { name: "Google DeepMind Blog", url: "https://deepmind.google/blog/rss.xml", section: "ai", region: "europe" },

  // Aasia
  { name: "SCMP Tech", url: "https://www.scmp.com/rss/36/feed", section: "ai", region: "asia" },
  { name: "Rest of World", url: "https://restofworld.org/feed/latest/", section: "ai", region: "asia" },
  { name: "Tech in Asia", url: "https://www.techinasia.com/feed", section: "ai", region: "asia" },

  // === OSA 3: INVESTEERIMINE ===
  // Euroopa
  { name: "ECB Press", url: "https://www.ecb.europa.eu/rss/press.html", section: "markets", region: "europe" },
  { name: "Euronews Business", url: "https://www.euronews.com/rss?level=theme&name=business", section: "markets", region: "europe" },
  { name: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml", section: "markets", region: "europe" },
  { name: "Financial Times Europe", url: "https://www.ft.com/world/europe?format=rss", section: "markets", region: "europe" },
  { name: "CNBC Europe News", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19794221", section: "markets", region: "europe" },
  { name: "Deutsche Welle Business", url: "https://rss.dw.com/xml/rss-en-bus", section: "markets", region: "europe" },

  // Põhja-Ameerika (USA ja Kanada)
  { name: "CNBC Top Finance", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664", section: "markets", region: "north_america" },
  { name: "CNBC Economy", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258", section: "markets", region: "north_america" },
  { name: "MarketWatch Top Stories", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories", section: "markets", region: "north_america" },
  { name: "Yahoo Finance News", url: "https://finance.yahoo.com/news/rssindex", section: "markets", region: "north_america" },
  { name: "Federal Reserve Press", url: "https://www.federalreserve.gov/feeds/press_all.xml", section: "markets", region: "north_america" },

  // Aasia
  { name: "CNBC Asia News", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19832390", section: "markets", region: "asia" },
  { name: "Nikkei Asia", url: "https://asia.nikkei.com/rss/feed/nar", section: "markets", region: "asia" },
  { name: "SCMP Business", url: "https://www.scmp.com/rss/92/feed", section: "markets", region: "asia" },
  { name: "CNA Business", url: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6936", section: "markets", region: "asia" },

  // === OSA 4: HUVITAVAMAD JA ERAKORDSED SÜNDMUSED ===
  // Euroopa
  { name: "Euronews Culture", url: "https://www.euronews.com/rss?level=theme&name=culture", section: "extraordinary", region: "europe" },
  { name: "The Guardian Culture", url: "https://www.theguardian.com/uk/culture/rss", section: "extraordinary", region: "europe" },
  { name: "The Guardian Science", url: "https://www.theguardian.com/science/rss", section: "extraordinary", region: "europe" },
  { name: "BBC Science & Environment", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", section: "extraordinary", region: "europe" },
  { name: "Deutsche Welle Culture", url: "https://rss.dw.com/xml/rss-en-cul", section: "extraordinary", region: "europe" },

  // USA / Põhja-Ameerika
  { name: "UPI Odd News", url: "https://rss.upi.com/news/odd_news.rss", section: "extraordinary", region: "north_america" },
  { name: "Atlas Obscura", url: "https://www.atlasobscura.com/feeds/latest", section: "extraordinary", region: "north_america" },
  { name: "Smithsonian Magazine", url: "https://www.smithsonianmag.com/rss/latest_articles/", section: "extraordinary", region: "north_america" },
  { name: "NPR Arts & Life", url: "https://feeds.npr.org/1008/rss.xml", section: "extraordinary", region: "north_america" },
  { name: "NASA Breaking News", url: "https://www.nasa.gov/rss/dyn/breaking_news.rss", section: "extraordinary", region: "north_america" },

  // Aasia
  { name: "SoraNews24", url: "https://soranews24.com/feed/", section: "extraordinary", region: "asia" },
  { name: "Japan Today", url: "https://japantoday.com/feed/atom", section: "extraordinary", region: "asia" },
  { name: "SCMP Lifestyle", url: "https://www.scmp.com/rss/94/feed", section: "extraordinary", region: "asia" },
  { name: "CNA Lifestyle", url: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416", section: "extraordinary", region: "asia" },
];
