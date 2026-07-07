import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runCompetitorAnalysis } from "../src/lib/competitor-analysis.js";
import { SpreshAppClient } from "../src/lib/spreshapp.js";

test("runCompetitorAnalysis writes markdown and json", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "gtm-competitors-"));
  const client = new SpreshAppClient({
    baseUrl: "https://api.example.com",
    apiKey: "sk_test",
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.includes("/v1/brand/page-search")) {
        return jsonResponse({
          pages: [
            {
              page_id: "b1",
              name: "Brand One",
              category: "Beauty",
              image_uri: "",
              likes: 999,
              verification: "verified",
              ig_username: null,
              ig_followers: null,
              page_alias: "brand-one",
            },
          ],
        });
      }
      if (url.includes("/v1/brand/b1")) {
        return jsonResponse({
          ads: [
            {
              ad_archive_id: "10",
              public_url: "https://www.facebook.com/ads/library/?id=10",
              page_name: "Brand One",
              body_text: "Save time with our whitening routine today",
              cta: "Shop Now",
              landing_page: "https://brand-one.com/products/kit",
              display_format: "VIDEO",
              ad_started_on: 10,
              image_url: "",
              video_url: "https://cdn.example.com/video.mp4",
              video_preview_image_url: "",
            },
            {
              ad_archive_id: "11",
              public_url: "https://www.facebook.com/ads/library/?id=11",
              page_name: "Brand One",
              body_text: "Save time with our whitening routine today",
              cta: "Shop Now",
              landing_page: "https://brand-one.com/products/kit",
              display_format: "IMAGE",
              ad_started_on: 11,
              image_url: "https://cdn.example.com/image.jpg",
              video_url: "",
              video_preview_image_url: "",
            },
          ],
          next_cursor: null,
          has_more: false,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });

  const report = await runCompetitorAnalysis(client, {
    brands: ["Brand One"],
    countries: ["ALL"],
    maxPagesPerBrand: 3,
    maxAdsPerBrand: 50,
    outputDir,
    writeOutputs: true,
  });

  assert.equal(report.brands.length, 1);
  assert.equal(report.brands[0]?.totals.activeAds, 2);

  const markdown = await readFile(join(outputDir, "competitor-report.md"), "utf8");
  const json = JSON.parse(await readFile(join(outputDir, "competitor-report.json"), "utf8")) as { brands: Array<{ inputBrand: string }> };

  assert.match(markdown, /## Brand One/);
  assert.equal(json.brands[0]?.inputBrand, "Brand One");
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
