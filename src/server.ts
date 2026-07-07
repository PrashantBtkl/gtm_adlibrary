import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { runCompetitorAnalysis } from "./lib/competitor-analysis.js";
import { runLeadGen } from "./lib/lead-gen.js";
import { SpreshAppClient } from "./lib/spreshapp.js";
import type { CompetitorAnalysisOptions, LeadGenOptions } from "./lib/types.js";

export interface ServerConfig {
  client: SpreshAppClient;
  host: string;
  port: number;
  defaultOutputDir: string;
}

export function startAPIServer(config: ServerConfig) {
  const server = createServer(createRequestListener(config));

  server.listen(config.port, config.host);
  return server;
}

export function createRequestListener(config: ServerConfig) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      await routeRequest(req, res, config);
    } catch (error) {
      sendJSON(res, 500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}

async function routeRequest(
  req: IncomingMessage,
  res: ServerResponse,
  config: ServerConfig,
): Promise<void> {
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `${config.host}:${config.port}`}`);

  if (method === "GET" && url.pathname === "/health") {
    sendJSON(res, 200, { ok: true });
    return;
  }

  if (method === "GET" && url.pathname === "/") {
    sendJSON(res, 200, {
      name: "gtm-adlibrary",
      endpoints: ["GET /health", "POST /lead-gen", "POST /competitor-analysis"],
    });
    return;
  }

  if (method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type");
    res.end();
    return;
  }

  if (method === "POST" && url.pathname === "/lead-gen") {
    const payload = await readJSONBody(req);
    const options = parseLeadGenRequest(payload, config.defaultOutputDir);
    const leads = await runLeadGen(config.client, options);
    sendJSON(res, 200, { leads });
    return;
  }

  if (method === "POST" && url.pathname === "/competitor-analysis") {
    const payload = await readJSONBody(req);
    const options = parseCompetitorRequest(payload, config.defaultOutputDir);
    const report = await runCompetitorAnalysis(config.client, options);
    sendJSON(res, 200, report);
    return;
  }

  sendJSON(res, 404, { error: "Not found" });
}

async function readJSONBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {};
  }

  return JSON.parse(raw) as unknown;
}

function parseLeadGenRequest(payload: unknown, outputDir: string): LeadGenOptions {
  const body = asRecord(payload);
  const query = readRequiredString(body, "query");

  return {
    query,
    countries: parseCountries(body.country),
    maxAds: readPositiveInt(body.maxAds, 50),
    maxPages: readPositiveInt(body.maxPages, 5),
    enrichBrandAds: readBoolean(body.enrichBrandAds, false),
    format: readFormat(body.format),
    outputDir,
    writeOutputs: readBoolean(body.writeOutputs, false),
  };
}

function parseCompetitorRequest(payload: unknown, outputDir: string): CompetitorAnalysisOptions {
  const body = asRecord(payload);
  const brands = readStringArray(body.brands);
  if (brands.length === 0) {
    throw new Error("competitor-analysis requires a non-empty brands array");
  }

  return {
    brands,
    countries: parseCountries(body.country),
    maxPagesPerBrand: readPositiveInt(body.maxPagesPerBrand, 10),
    maxAdsPerBrand: readPositiveInt(body.maxAdsPerBrand, 250),
    outputDir,
    writeOutputs: readBoolean(body.writeOutputs, false),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function readRequiredString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${key} is required`);
  }
  return value.trim();
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "").map((item) => item.trim());
}

function readPositiveInt(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const numberValue = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(numberValue) || numberValue <= 0) {
    throw new Error(`Invalid positive integer: ${String(value)}`);
  }

  return Math.trunc(numberValue);
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return fallback;
}

function readFormat(value: unknown): "csv" | "json" {
  if (value === "csv" || value === "json") {
    return value;
  }
  return "json";
}

function parseCountries(value: unknown): string[] {
  if (Array.isArray(value)) {
    const countries = value
      .filter((country): country is string => typeof country === "string")
      .map((country) => country.trim().toUpperCase())
      .filter(Boolean);
    return countries.length > 0 ? countries : ["ALL"];
  }

  if (typeof value === "string" && value.trim() !== "") {
    const countries = value
      .split(",")
      .map((country) => country.trim().toUpperCase())
      .filter(Boolean);
    return countries.length > 0 ? countries : ["ALL"];
  }

  return ["ALL"];
}

function sendJSON(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = `${JSON.stringify(body, null, 2)}\n`;
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
  res.end(payload);
}
