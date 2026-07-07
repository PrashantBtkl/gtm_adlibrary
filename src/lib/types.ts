export interface SearchAd {
  ad_archive_id: string;
  page_name: string;
  page_id: string;
  page_profile_image: string;
  body_text: string;
  title: string;
  start_date: number;
  end_date: number;
  original_image_url: string;
  video_hd_url: string;
  video_preview_image_url: string;
  display_format: string;
  cta: string;
  landing_page: string;
  carousel_index: number;
  is_active: boolean;
  publisher_platforms: string[];
  page_like_count: number;
}

export interface SearchArchiveGroup {
  ad_archive_id: string;
  page_name: string;
  page_id: string;
  is_active: boolean;
  slides: SearchAd[];
}

export interface AdSearchResponse {
  ads: SearchAd[];
  archives?: SearchArchiveGroup[];
  next_cursor: string | null;
}

export interface BrandPageSearchResult {
  page_id: string;
  name: string;
  category: string;
  image_uri: string;
  likes: number;
  verification: string;
  ig_username: string | null;
  ig_followers: number | null;
  page_alias: string;
}

export interface BrandPageSearchResponse {
  pages: BrandPageSearchResult[];
}

export interface BrandActiveAd {
  ad_archive_id: string;
  public_url: string;
  page_name?: string;
  body_text?: string;
  cta?: string;
  landing_page?: string;
  display_format?: string;
  ad_started_on?: number;
  image_url?: string;
  video_url?: string;
  video_preview_image_url?: string;
}

export interface BrandAdsResponse {
  ads: BrandActiveAd[];
  next_cursor: string | null;
  has_more: boolean;
}

export interface SpreshAppClientConfig {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

export interface LeadRecord {
  page_id: string;
  page_name: string;
  page_alias: string;
  category: string;
  likes: number;
  source_query: string;
  matched_ads: number;
  display_formats: string[];
  sample_ctas: string[];
  sample_landing_pages: string[];
  sample_ad_archive_ids: string[];
  score: number;
}

export interface BrandAnalysis {
  inputBrand: string;
  resolvedPage: BrandPageSearchResult | null;
  ads: BrandActiveAd[];
  totals: {
    activeAds: number;
    imageAds: number;
    videoAds: number;
    carouselAds: number;
  };
  repeatedHooks: Array<{ text: string; count: number }>;
  repeatedCTAs: Array<{ text: string; count: number }>;
  landingPages: Array<{ url: string; count: number }>;
  notableAds: BrandActiveAd[];
}

export interface CompetitorReport {
  generatedAt: string;
  brands: BrandAnalysis[];
  commonThemes: string[];
  testIdeas: string[];
}

export interface LeadGenOptions {
  query: string;
  countries: string[];
  maxAds: number;
  maxPages: number;
  enrichBrandAds: boolean;
  format: "csv" | "json";
  outputDir: string;
  writeOutputs?: boolean;
}

export interface CompetitorAnalysisOptions {
  brands: string[];
  countries: string[];
  maxPagesPerBrand: number;
  maxAdsPerBrand: number;
  outputDir: string;
  writeOutputs?: boolean;
}
