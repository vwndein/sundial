// A small, polite HTTP client for ASU's public catalog API.
//
// Rules (see DECISIONS.md):
// - Only the backend / ingestion job calls ASU. Browsers can't: CORS allows catalog.apps.asu.edu only.
// - Send exactly what the public page sends: "Authorization: Bearer null". Never send cookies.
// - At most one request every `minIntervalMs`, and back off on 429 / 5xx.

export const DEGREES_BASE = "https://degrees.asu.edu";
export const ASU_API_BASE =
  "https://eadvs-cscc-catalog-api.apps.asu.edu/catalog-microservices/api/v1";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type AsuClientOptions = {
  baseUrl?: string;
  minIntervalMs?: number; // politeness delay between requests
  maxRetries?: number;
  userAgent?: string;
  fetchImpl?: FetchLike; // injectable for tests
  sleep?: (ms: number) => Promise<void>; // injectable for tests
  now?: () => number; // injectable for tests
};

export class AsuHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
  ) {
    super(`ASU API ${status} for ${url}`);
  }
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export class AsuClient {
  private readonly baseUrl: string;
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly userAgent: string;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private lastRequestAt = -Infinity;
  public requestCount = 0;

  constructor(opts: AsuClientOptions = {}) {
    this.baseUrl = opts.baseUrl ?? ASU_API_BASE;
    this.minIntervalMs = opts.minIntervalMs ?? 1500;
    this.maxRetries = opts.maxRetries ?? 4;
    this.userAgent = opts.userAgent ?? "SundialBot/0.1 (student project)";
    this.fetchImpl = opts.fetchImpl ?? ((u, i) => fetch(u, i));
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? (() => Date.now());
  }

  buildUrl(path: string, params: Record<string, string | undefined> = {}): string {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
    return url.toString();
  }

  async getJson<T = unknown>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
    const res = await this.request(this.buildUrl(path, params), {
      Accept: "application/json",
      Authorization: "Bearer null",
    });
    return (await res.json()) as T;
  }

  // HTML pages (degrees.asu.edu checksheets, major pages, sitemap). Same politeness rules.
  async getText(path: string, params: Record<string, string | undefined> = {}): Promise<string> {
    const res = await this.request(this.buildUrl(path, params), { Accept: "text/html,application/xml" });
    return res.text();
  }

  private async request(url: string, headers: Record<string, string>): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      await this.waitTurn();
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          headers: { ...headers, "User-Agent": this.userAgent },
          credentials: "omit",
        });
      } catch (err) {
        if (attempt >= this.maxRetries) throw err;
        await this.sleep(this.backoffMs(attempt));
        continue;
      }
      this.requestCount++;
      if (res.ok) return res;
      if (!RETRYABLE.has(res.status) || attempt >= this.maxRetries) throw new AsuHttpError(res.status, url);
      const retryAfter = Number(res.headers.get("retry-after"));
      await this.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : this.backoffMs(attempt));
    }
  }

  // Exponential backoff with a little jitter: ~2s, 4s, 8s, 16s.
  private backoffMs(attempt: number): number {
    return 2000 * 2 ** attempt + Math.floor(Math.random() * 250);
  }

  private async waitTurn(): Promise<void> {
    const wait = this.lastRequestAt + this.minIntervalMs - this.now();
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt = this.now();
  }
}
