import type {
  AdSearchResponse,
  BrandAdsResponse,
  BrandPageSearchResponse,
  SpreshAppClientConfig,
} from "./types.js";

export class SpreshAppClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: SpreshAppClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async searchAds(params: {
    query: string;
    countries: string[];
    cursor?: string;
  }): Promise<AdSearchResponse> {
    return this.request<AdSearchResponse>("/v1/ad-search", {
      method: "POST",
      body: JSON.stringify({
        query: params.query,
        search_type: "KEYWORD_UNORDERED",
        active_status: "ACTIVE",
        ad_type: "ALL",
        media_type: "ALL",
        countries: params.countries,
        cursor: params.cursor ?? null,
      }),
    });
  }

  async searchBrandPages(query: string): Promise<BrandPageSearchResponse> {
    const search = new URLSearchParams({ q: query });
    return this.request<BrandPageSearchResponse>(`/v1/brand/page-search?${search.toString()}`, {
      method: "GET",
    });
  }

  async getBrandAds(params: {
    pageId: string;
    countries: string[];
    cursor?: string;
  }): Promise<BrandAdsResponse> {
    const search = new URLSearchParams();
    search.set("sort", "longest_running");
    search.set("display_format", "ALL");
    search.set("country", params.countries.join(","));
    if (params.cursor) {
      search.set("cursor", params.cursor);
    }

    return this.request<BrandAdsResponse>(`/v1/brand/${params.pageId}?${search.toString()}`, {
      method: "GET",
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`SpreshApp API ${response.status}: ${text || response.statusText}`);
    }

    return (await response.json()) as T;
  }
}
