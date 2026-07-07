import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runLeadGen } from "../src/lib/lead-gen.js";
import { SpreshAppClient } from "../src/lib/spreshapp.js";

test("runLeadGen dedupes pages and writes JSON + CSV", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "gtm-leads-"));
  const client = new SpreshAppClient({
    baseUrl: "https://api.example.com",
    apiKey: "sk_test",
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith("/v1/ad-search")) {
        return jsonResponse({
          ads: [
            {
              ad_archive_id: "1",
              page_name: "Brand One",
              page_id: "p1",
              page_profile_image: "",
              body_text: "Hook one",
              title: "",
              start_date: 1,
              end_date: 0,
              original_image_url: "",
              video_hd_url: "",
              video_preview_image_url: "",
              display_format: "IMAGE",
              cta: "Shop Now",
              landing_page: "https://brand-one.com/products/a",
              carousel_index: 0,
              is_active: true,
              publisher_platforms: [],
              page_like_count: 0,
            },
            {
              ad_archive_id: "2",
              page_name: "Brand One",
              page_id: "p1",
              page_profile_image: "",
              body_text: "Hook two",
              title: "",
              start_date: 1,
              end_date: 0,
              original_image_url: "",
              video_hd_url: "",
              video_preview_image_url: "",
              display_format: "VIDEO",
              cta: "Learn More",
              landing_page: "https://brand-one.com/products/b",
              carousel_index: 0,
              is_active: true,
              publisher_platforms: [],
              page_like_count: 0,
            },
          ],
          next_cursor: null,
        });
      }
      if (url.includes("/v1/brand/page-search")) {
        return jsonResponse({
          pages: [
            {
              page_id: "p1",
              name: "Brand One",
              category: "Health/beauty",
              image_uri: "",
              likes: 12345,
              verification: "unverified",
              ig_username: null,
              ig_followers: null,
              page_alias: "brandone",
            },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });

  const leads = await runLeadGen(client, {
    query: "toothpaste",
    countries: ["ALL"],
    maxAds: 25,
    maxPages: 2,
    enrichBrandAds: false,
    format: "csv",
    outputDir,
    writeOutputs: true,
  });

  assert.equal(leads.length, 1);
  assert.equal(leads[0]?.page_id, "p1");
  assert.equal(leads[0]?.matched_ads, 2);

  const json = JSON.parse(await readFile(join(outputDir, "leads.json"), "utf8")) as Array<{ page_id: string }>;
  const csv = await readFile(join(outputDir, "leads.csv"), "utf8");
  assert.equal(json[0]?.page_id, "p1");
  assert.match(csv, /Brand One/);
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
