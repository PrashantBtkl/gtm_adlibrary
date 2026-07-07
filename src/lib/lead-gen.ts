import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { SpreshAppClient } from "./spreshapp.js";
import type {
  BrandActiveAd,
  BrandPageSearchResult,
  LeadGenOptions,
  LeadRecord,
  SearchAd,
} from "./types.js";

interface LeadAccumulator {
  pageId: string;
  pageName: string;
  sourceQuery: string;
  ads: SearchAd[];
  enrichment?: BrandPageSearchResult | null;
  brandAds?: BrandActiveAd[];
}

export async function runLeadGen(client: SpreshAppClient, options: LeadGenOptions): Promise<LeadRecord[]> {
  const ads = await collectSearchAds(client, options);
  const candidates = new Map<string, LeadAccumulator>();

  for (const ad of ads) {
    if (!ad.page_id) {
      continue;
    }
    const existing = candidates.get(ad.page_id);
    if (existing) {
      existing.ads.push(ad);
      continue;
    }
    candidates.set(ad.page_id, {
      pageId: ad.page_id,
      pageName: ad.page_name,
      sourceQuery: options.query,
      ads: [ad],
    });
  }

  for (const candidate of candidates.values()) {
    candidate.enrichment = await enrichBrand(client, candidate.pageName, candidate.pageId);
    if (options.enrichBrandAds) {
      candidate.brandAds = await collectBrandAds(client, candidate.pageId, options.countries, 1, 25);
    }
  }

  const leads = Array.from(candidates.values())
    .map((candidate) => buildLeadRecord(candidate))
    .sort((a, b) => b.score - a.score || b.matched_ads - a.matched_ads || a.page_name.localeCompare(b.page_name));

  if (options.writeOutputs !== false) {
    await writeLeadOutputs(leads, options);
  }
  return leads;
}

async function collectSearchAds(client: SpreshAppClient, options: LeadGenOptions): Promise<SearchAd[]> {
  const ads: SearchAd[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < options.maxPages && ads.length < options.maxAds; page++) {
    const response = await client.searchAds(
      cursor
        ? {
            query: options.query,
            countries: options.countries,
            cursor,
          }
        : {
            query: options.query,
            countries: options.countries,
          },
    );
    ads.push(...response.ads);
    cursor = response.next_cursor ?? undefined;
    if (!cursor) {
      break;
    }
  }

  return ads.slice(0, options.maxAds);
}

async function enrichBrand(
  client: SpreshAppClient,
  pageName: string,
  pageId: string,
): Promise<BrandPageSearchResult | null> {
  try {
    const response = await client.searchBrandPages(pageName);
    return (
      response.pages.find((page) => page.page_id === pageId) ??
      response.pages.find((page) => normalize(page.name) === normalize(pageName)) ??
      response.pages[0] ??
      null
    );
  } catch {
    return null;
  }
}

async function collectBrandAds(
  client: SpreshAppClient,
  pageId: string,
  countries: string[],
  maxPages: number,
  maxAds: number,
): Promise<BrandActiveAd[]> {
  const ads: BrandActiveAd[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < maxPages && ads.length < maxAds; page++) {
    const response = await client.getBrandAds(
      cursor
        ? { pageId, countries, cursor }
        : { pageId, countries },
    );
    ads.push(...response.ads);
    cursor = response.next_cursor ?? undefined;
    if (!response.has_more || !cursor) {
      break;
    }
  }

  return ads.slice(0, maxAds);
}

function buildLeadRecord(candidate: LeadAccumulator): LeadRecord {
  const brandAds = candidate.brandAds ?? [];
  const allAds = [...candidate.ads, ...brandAds.map(convertBrandAdToSearchAd)];
  const formats = uniqueValues(allAds.map((ad) => ad.display_format).filter(Boolean));
  const ctas = uniqueValues(allAds.map((ad) => ad.cta).filter(Boolean)).slice(0, 5);
  const landingPages = uniqueValues(allAds.map((ad) => ad.landing_page).filter(Boolean)).slice(0, 5);
  const sampleArchiveIds = uniqueValues(allAds.map((ad) => ad.ad_archive_id).filter(Boolean)).slice(0, 5);
  const score = scoreLead({
    matchedAds: candidate.ads.length,
    uniqueLandingPages: landingPages.length,
    likes: candidate.enrichment?.likes ?? 0,
    hasVideo: formats.includes("VIDEO"),
    enrichedAds: brandAds.length,
  });

  return {
    page_id: candidate.pageId,
    page_name: candidate.pageName,
    page_alias: candidate.enrichment?.page_alias ?? "",
    category: candidate.enrichment?.category ?? "",
    likes: candidate.enrichment?.likes ?? 0,
    source_query: candidate.sourceQuery,
    matched_ads: candidate.ads.length,
    display_formats: formats,
    sample_ctas: ctas,
    sample_landing_pages: landingPages,
    sample_ad_archive_ids: sampleArchiveIds,
    score,
  };
}

function scoreLead(params: {
  matchedAds: number;
  uniqueLandingPages: number;
  likes: number;
  hasVideo: boolean;
  enrichedAds: number;
}): number {
  let score = params.matchedAds * 25;
  score += params.uniqueLandingPages * 10;
  score += Math.min(params.likes, 500000) / 10000;
  score += Math.min(params.enrichedAds, 25) * 3;
  if (params.hasVideo) {
    score += 10;
  }
  return Math.round(score);
}

function convertBrandAdToSearchAd(ad: BrandActiveAd): SearchAd {
  return {
    ad_archive_id: ad.ad_archive_id,
    page_name: ad.page_name ?? "",
    page_id: "",
    page_profile_image: "",
    body_text: ad.body_text ?? "",
    title: "",
    start_date: ad.ad_started_on ?? 0,
    end_date: 0,
    original_image_url: ad.image_url ?? "",
    video_hd_url: ad.video_url ?? "",
    video_preview_image_url: ad.video_preview_image_url ?? "",
    display_format: ad.display_format ?? "",
    cta: ad.cta ?? "",
    landing_page: ad.landing_page ?? "",
    carousel_index: 0,
    is_active: true,
    publisher_platforms: [],
    page_like_count: 0,
  };
}

async function writeLeadOutputs(leads: LeadRecord[], options: LeadGenOptions): Promise<void> {
  await mkdir(options.outputDir, { recursive: true });

  await writeFile(join(options.outputDir, "leads.json"), `${JSON.stringify(leads, null, 2)}\n`, "utf8");

  if (options.format === "csv") {
    await writeFile(join(options.outputDir, "leads.csv"), toCsv(leads), "utf8");
  }
}

function toCsv(records: LeadRecord[]): string {
  const headers = [
    "page_id",
    "page_name",
    "page_alias",
    "category",
    "likes",
    "source_query",
    "matched_ads",
    "display_formats",
    "sample_ctas",
    "sample_landing_pages",
    "sample_ad_archive_ids",
    "score",
  ];
  const lines = [
    headers.join(","),
    ...records.map((record) =>
      [
        record.page_id,
        record.page_name,
        record.page_alias,
        record.category,
        String(record.likes),
        record.source_query,
        String(record.matched_ads),
        record.display_formats.join(" | "),
        record.sample_ctas.join(" | "),
        record.sample_landing_pages.join(" | "),
        record.sample_ad_archive_ids.join(" | "),
        String(record.score),
      ]
        .map(csvEscape)
        .join(","),
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, "\"\"")}"`;
  }
  return value;
}

function uniqueValues(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}
