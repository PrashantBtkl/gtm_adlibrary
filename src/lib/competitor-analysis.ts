import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { SpreshAppClient } from "./spreshapp.js";
import type {
  BrandActiveAd,
  BrandAnalysis,
  BrandPageSearchResult,
  CompetitorAnalysisOptions,
  CompetitorReport,
} from "./types.js";

export async function runCompetitorAnalysis(
  client: SpreshAppClient,
  options: CompetitorAnalysisOptions,
): Promise<CompetitorReport> {
  const brands: BrandAnalysis[] = [];

  for (const brand of options.brands) {
    const resolvedPage = await resolveBrand(client, brand);
    const ads = resolvedPage
      ? await collectBrandAds(client, resolvedPage.page_id, options.countries, options.maxPagesPerBrand, options.maxAdsPerBrand)
      : [];
    brands.push(buildBrandAnalysis(brand, resolvedPage, ads));
  }

  const report: CompetitorReport = {
    generatedAt: new Date().toISOString(),
    brands,
    commonThemes: summarizeCommonThemes(brands),
    testIdeas: buildTestIdeas(brands),
  };

  if (options.writeOutputs !== false) {
    await mkdir(options.outputDir, { recursive: true });
    await writeFile(join(options.outputDir, "competitor-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    await writeFile(join(options.outputDir, "competitor-report.md"), renderMarkdown(report), "utf8");
  }

  return report;
}

async function resolveBrand(client: SpreshAppClient, brand: string): Promise<BrandPageSearchResult | null> {
  const response = await client.searchBrandPages(brand);
  return response.pages[0] ?? null;
}

async function collectBrandAds(
  client: SpreshAppClient,
  pageId: string,
  countries: string[],
  maxPages: number,
  maxAds: number,
): Promise<BrandActiveAd[]> {
  const ads: BrandActiveAd[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;

  for (let page = 0; page < maxPages && ads.length < maxAds; page++) {
    const response = await client.getBrandAds(
      cursor
        ? { pageId, countries, cursor }
        : { pageId, countries },
    );
    for (const ad of response.ads) {
      const key = `${ad.ad_archive_id}-0`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      ads.push(ad);
      if (ads.length >= maxAds) {
        break;
      }
    }
    cursor = response.next_cursor ?? undefined;
    if (!response.has_more || !cursor) {
      break;
    }
  }

  return ads;
}

function buildBrandAnalysis(
  inputBrand: string,
  resolvedPage: BrandPageSearchResult | null,
  ads: BrandActiveAd[],
): BrandAnalysis {
  const totals = {
    activeAds: ads.length,
    imageAds: ads.filter((ad) => ad.display_format === "IMAGE").length,
    videoAds: ads.filter((ad) => ad.display_format === "VIDEO").length,
    carouselAds: ads.filter((ad) => ad.display_format === "CAROUSEL").length,
  };

  return {
    inputBrand,
    resolvedPage,
    ads,
    totals,
    repeatedHooks: topTextCounts(ads.map((ad) => snippet(ad.body_text ?? ""))),
    repeatedCTAs: topTextCounts(ads.map((ad) => ad.cta ?? "")),
    landingPages: topUrlCounts(ads.map((ad) => host(ad.landing_page ?? "")), 10),
    notableAds: ads.slice(0, 5),
  };
}

function topTextCounts(values: string[], limit = 8): Array<{ text: string; count: number }> {
  const counts = new Map<string, number>();
  for (const raw of values.map((value) => value.trim()).filter(Boolean)) {
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([text, count]) => ({ text, count }));
}

function topUrlCounts(values: string[], limit = 8): Array<{ url: string; count: number }> {
  const counts = new Map<string, number>();
  for (const raw of values.map((value) => value.trim()).filter(Boolean)) {
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([url, count]) => ({ url, count }));
}

function summarizeCommonThemes(brands: BrandAnalysis[]): string[] {
  const ctaCounts = new Map<string, number>();
  const formatCounts = new Map<string, number>();

  for (const brand of brands) {
    for (const cta of brand.repeatedCTAs.slice(0, 3)) {
      ctaCounts.set(cta.text, (ctaCounts.get(cta.text) ?? 0) + 1);
    }
    for (const ad of brand.ads) {
      const format = ad.display_format ?? "UNKNOWN";
      formatCounts.set(format, (formatCounts.get(format) ?? 0) + 1);
    }
  }

  const themes: string[] = [];
  const topCTA = Array.from(ctaCounts.entries()).sort((a, b) => b[1] - a[1])[0];
  if (topCTA) {
    themes.push(`Most brands reuse the CTA "${topCTA[0]}".`);
  }
  const topFormat = Array.from(formatCounts.entries()).sort((a, b) => b[1] - a[1])[0];
  if (topFormat) {
    themes.push(`The most common active format is ${topFormat[0].toLowerCase()}.`);
  }
  if (brands.some((brand) => brand.landingPages.some((page) => page.url.includes("/products")))) {
    themes.push("Several brands route paid traffic into product-detail or product-listing pages.");
  }

  return themes;
}

function buildTestIdeas(brands: BrandAnalysis[]): string[] {
  const ideas: string[] = [];
  if (brands.some((brand) => brand.totals.videoAds === 0 && brand.totals.imageAds > 0)) {
    ideas.push("Test short UGC-style video against static-image incumbents.");
  }
  if (brands.every((brand) => brand.repeatedCTAs.every((cta) => cta.text !== "Learn More"))) {
    ideas.push("Add a softer Learn More funnel test if the category is over-indexed on hard-sell CTAs.");
  }
  ideas.push("Build one landing-page variant that mirrors the top hook language found in the current market.");
  return ideas.slice(0, 3);
}

function renderMarkdown(report: CompetitorReport): string {
  const lines: string[] = [
    "# Competitor Report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
  ];

  for (const brand of report.brands) {
    lines.push(`## ${brand.inputBrand}`);
    lines.push("");
    if (!brand.resolvedPage) {
      lines.push("No matching page found.");
      lines.push("");
      continue;
    }
    lines.push(`- Resolved page: ${brand.resolvedPage.name} (${brand.resolvedPage.page_id})`);
    lines.push(`- Category: ${brand.resolvedPage.category || "Unknown"}`);
    lines.push(`- Likes: ${brand.resolvedPage.likes}`);
    lines.push(`- Active ads captured: ${brand.totals.activeAds}`);
    lines.push(`- Format mix: image ${brand.totals.imageAds}, video ${brand.totals.videoAds}, carousel ${brand.totals.carouselAds}`);
    lines.push("");
    lines.push("### Repeated Hooks");
    lines.push("");
    for (const hook of brand.repeatedHooks.slice(0, 5)) {
      lines.push(`- ${hook.text} (${hook.count})`);
    }
    lines.push("");
    lines.push("### Repeated CTAs");
    lines.push("");
    for (const cta of brand.repeatedCTAs.slice(0, 5)) {
      lines.push(`- ${cta.text} (${cta.count})`);
    }
    lines.push("");
    lines.push("### Landing Page Patterns");
    lines.push("");
    for (const page of brand.landingPages.slice(0, 5)) {
      lines.push(`- ${page.url} (${page.count})`);
    }
    lines.push("");
    lines.push("### Notable Creatives");
    lines.push("");
    for (const ad of brand.notableAds) {
      lines.push(`- ${ad.public_url} | ${ad.display_format ?? "UNKNOWN"} | ${(ad.cta ?? "No CTA").trim() || "No CTA"}`);
    }
    lines.push("");
  }

  lines.push("## Common Themes");
  lines.push("");
  for (const theme of report.commonThemes) {
    lines.push(`- ${theme}`);
  }
  lines.push("");
  lines.push("## Test Ideas");
  lines.push("");
  for (const idea of report.testIdeas) {
    lines.push(`- ${idea}`);
  }
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function snippet(value: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= 90) {
    return normalized;
  }
  return `${normalized.slice(0, 87)}...`;
}

function host(value: string): string {
  try {
    return new URL(value).host;
  } catch {
    return value.trim();
  }
}
