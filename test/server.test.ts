import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";

import { createRequestListener } from "../src/server.js";
import { SpreshAppClient } from "../src/lib/spreshapp.js";

test("server mode handles lead-gen requests", async () => {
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

  const handler = createRequestListener({
    client,
    host: "127.0.0.1",
    port: 0,
    defaultOutputDir: "out",
  });

  const { req, res, readJSON } = createMockExchange("POST", "/lead-gen", {
    query: "toothpaste",
  });
  await handler(req as never, res as never);

  assert.equal(res.statusCode, 200);
  const payload = (await readJSON()) as { leads: Array<{ page_id: string }> };
  assert.equal(payload.leads[0]?.page_id, "p1");
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function createMockExchange(method: string, url: string, body: unknown) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]) as Readable & {
    method: string;
    url: string;
    headers: Record<string, string>;
  };
  req.method = method;
  req.url = url;
  req.headers = {
    host: "127.0.0.1:4040",
    "content-type": "application/json",
  };

  let chunks = "";
  const headers = new Map<string, string>();
  const res = {
    statusCode: 200,
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
    },
    end(value?: string | Buffer) {
      if (value) {
        chunks += value.toString();
      }
    },
  } as {
    statusCode: number;
    setHeader(name: string, value: string): void;
    end(value?: string | Buffer): void;
  };

  return {
    req,
    res,
    headers,
    readJSON: async () => JSON.parse(chunks) as unknown,
  };
}
