const newsItemSchema = {
  type: "OBJECT",
  properties: {
    candidateId: { type: "STRING" },
    headline: { type: "STRING" },
    summary: { type: "STRING" },
    impact: { type: "STRING" },
    impactScore: { type: "INTEGER" },
  },
  required: ["candidateId", "headline", "summary", "impact", "impactScore"],
};

const noteItemSchema = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    body: { type: "STRING" },
  },
  required: ["title", "body"],
};

const recommendationSchema = {
  type: "OBJECT",
  properties: {
    region: { type: "STRING", enum: ["europe", "north_america", "asia"] },
    title: { type: "STRING" },
    assetClass: { type: "STRING" },
    rationale: { type: "STRING" },
    risks: { type: "STRING" },
    horizon: { type: "STRING" },
    relatedCandidateIds: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
  },
  required: [
    "region",
    "title",
    "assetClass",
    "rationale",
    "risks",
    "horizon",
    "relatedCandidateIds",
  ],
};

const regionalNewsSchema = {
  type: "OBJECT",
  properties: {
    europe: { type: "ARRAY", items: newsItemSchema },
    north_america: { type: "ARRAY", items: newsItemSchema },
    asia: { type: "ARRAY", items: newsItemSchema },
  },
  required: ["europe", "north_america", "asia"],
};

const regionalNotesSchema = {
  type: "OBJECT",
  properties: {
    europe: { type: "ARRAY", items: noteItemSchema },
    north_america: { type: "ARRAY", items: noteItemSchema },
    asia: { type: "ARRAY", items: noteItemSchema },
  },
  required: ["europe", "north_america", "asia"],
};

export const EDITION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    markets: {
      type: "OBJECT",
      properties: {
        marketMood: { type: "STRING" },
        intro: { type: "STRING" },
        news: regionalNewsSchema,
        recommendations: {
          type: "ARRAY",
          items: recommendationSchema,
        },
        factors: regionalNotesSchema,
      },
      required: ["marketMood", "intro", "news", "recommendations", "factors"],
    },
    ai: {
      type: "OBJECT",
      properties: {
        intro: { type: "STRING" },
        news: regionalNewsSchema,
        factors: regionalNotesSchema,
      },
      required: ["intro", "news", "factors"],
    },
    general: {
      type: "OBJECT",
      properties: {
        intro: { type: "STRING" },
        news: regionalNewsSchema,
        trends: regionalNotesSchema,
      },
      required: ["intro", "news", "trends"],
    },
    extraordinary: {
      type: "OBJECT",
      properties: {
        intro: { type: "STRING" },
        news: regionalNewsSchema,
      },
      required: ["intro", "news"],
    },
  },
  required: ["markets", "ai", "general", "extraordinary"],
};
