import test from "node:test";
import assert from "node:assert/strict";

import { SpreshAppClient } from "../src/lib/spreshapp.js";

test("SpreshAppClient searchAds sends auth and body", async () => {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const client = new SpreshAppClient({
    baseUrl: "https://api.example.com",
    apiKey: "sk_test",
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ ads: [], next_cursor: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  await client.searchAds({ query: "toothpaste", countries: ["ALL"] });

  assert.equal(calls[0]?.url, "https://api.example.com/v1/ad-search");
  assert.equal((calls[0]?.init?.headers as Record<string, string>).Authorization, "Bearer sk_test");
  assert.match(String(calls[0]?.init?.body), /"query":"toothpaste"/);
});

test("SpreshAppClient getBrandAds appends query params", async () => {
  let calledUrl = "";
  const client = new SpreshAppClient({
    baseUrl: "https://api.example.com/",
    apiKey: "sk_test",
    fetchImpl: async (input) => {
      calledUrl = String(input);
      return new Response(JSON.stringify({ ads: [], next_cursor: "abc", has_more: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  await client.getBrandAds({ pageId: "123", countries: ["US", "CA"], cursor: "cursor-1" });

  assert.equal(
    calledUrl,
    "https://api.example.com/v1/brand/123?sort=longest_running&display_format=ALL&country=US%2CCA&cursor=cursor-1",
  );
});
