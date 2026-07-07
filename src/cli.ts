#!/usr/bin/env node

import { resolve } from "node:path";

import { runCompetitorAnalysis } from "./lib/competitor-analysis.js";
import { runLeadGen } from "./lib/lead-gen.js";
import { SpreshAppClient } from "./lib/spreshapp.js";
import type { CompetitorAnalysisOptions, LeadGenOptions } from "./lib/types.js";
import { startAPIServer } from "./server.js";

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === "--help" || command === "-h") {
    printHelp();
    process.exitCode = command ? 0 : 1;
    return;
  }

  const client = new SpreshAppClient({
    baseUrl: process.env.SPRESHAPP_BASE_URL ?? "https://api.spreshapp.com",
    apiKey: requiredEnv("SPRESHAPP_API_KEY"),
  });

  if (command === "lead-gen") {
    const options = parseLeadGenOptions(rest);
    await runLeadGen(client, options);
    return;
  }

  if (command === "competitor-analysis") {
    const options = parseCompetitorOptions(rest);
    await runCompetitorAnalysis(client, options);
    return;
  }

  if (command === "serve") {
    const host = readSingleValue(rest, "--host") ?? "127.0.0.1";
    const port = parsePositiveInt(readSingleValue(rest, "--port"), 4040);
    startAPIServer({
      client,
      host,
      port,
      defaultOutputDir: resolve(process.cwd(), process.env.OUTPUT_DIR ?? "out"),
    });
    console.error(`gtm-adlibrary server listening on http://${host}:${port}`);
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

function parseLeadGenOptions(args: string[]): LeadGenOptions {
  const query = readSingleValue(args, "--query");
  if (!query) {
    throw new Error("lead-gen requires --query");
  }

  const format = (readSingleValue(args, "--format") ?? "csv") as "csv" | "json";
  if (format !== "csv" && format !== "json") {
    throw new Error("--format must be csv or json");
  }

  return {
    query,
    countries: parseCountries(readSingleValue(args, "--country")),
    maxAds: parsePositiveInt(readSingleValue(args, "--max-ads"), 50),
    maxPages: parsePositiveInt(readSingleValue(args, "--max-pages"), 5),
    enrichBrandAds: hasFlag(args, "--enrich-brand-ads"),
    format,
    outputDir: resolve(process.cwd(), process.env.OUTPUT_DIR ?? "out"),
  };
}

function parseCompetitorOptions(args: string[]): CompetitorAnalysisOptions {
  const brands = readMultiValue(args, "--brand");
  if (brands.length === 0) {
    throw new Error("competitor-analysis requires at least one --brand");
  }

  return {
    brands,
    countries: parseCountries(readSingleValue(args, "--country")),
    maxPagesPerBrand: parsePositiveInt(readSingleValue(args, "--max-pages-per-brand"), 10),
    maxAdsPerBrand: parsePositiveInt(readSingleValue(args, "--max-ads-per-brand"), 250),
    outputDir: resolve(process.cwd(), process.env.OUTPUT_DIR ?? "out"),
  };
}

function readSingleValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) {
    return undefined;
  }
  return args[index + 1];
}

function readMultiValue(args: string[], flag: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === flag && args[index + 1]) {
      values.push(args[index + 1] as string);
    }
  }
  return values;
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid positive integer: ${value}`);
  }
  return parsed;
}

function parseCountries(value: string | undefined): string[] {
  if (!value) {
    return ["ALL"];
  }
  const countries = value
    .split(",")
    .map((country) => country.trim().toUpperCase())
    .filter(Boolean);
  return countries.length > 0 ? countries : ["ALL"];
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function printHelp(): void {
  console.error(`Usage:
  gtm-adlibrary lead-gen --query "<keyword>" [--country US,CA] [--max-ads 50] [--max-pages 5] [--format csv|json] [--enrich-brand-ads]
  gtm-adlibrary competitor-analysis --brand "<brand>" [--brand "<brand>"] [--country ALL] [--max-pages-per-brand 10] [--max-ads-per-brand 250]
  gtm-adlibrary serve [--host 127.0.0.1] [--port 4040]`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
