import { describe, expect, it } from "vitest";
import { AsuClient, AsuHttpError } from "../src/lib/asu/client";

function fakeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
    sleeps,
  };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("AsuClient", () => {
  it("sends Bearer null, no cookies, and builds the query string", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const clock = fakeClock();
    const client = new AsuClient({
      ...clock,
      fetchImpl: async (url, init) => {
        seen.push({ url, init });
        return json([]);
      },
    });
    await client.getJson("/search/courses", { subject: "CSE", catalogNbr: undefined, term: "2271" });
    expect(seen[0].url).toBe(
      "https://eadvs-cscc-catalog-api.apps.asu.edu/catalog-microservices/api/v1/search/courses?subject=CSE&term=2271",
    );
    const h = seen[0].init!.headers as Record<string, string>;
    expect(h.Authorization).toBe("Bearer null");
    expect(h).not.toHaveProperty("Cookie");
    expect(seen[0].init!.credentials).toBe("omit");
  });

  it("waits at least minIntervalMs between requests", async () => {
    const clock = fakeClock();
    const client = new AsuClient({ ...clock, minIntervalMs: 1500, fetchImpl: async () => json({}) });
    await client.getJson("/a");
    await client.getJson("/b");
    await client.getJson("/c");
    expect(clock.sleeps).toEqual([1500, 1500]);
  });

  it("retries 429 using Retry-After, then succeeds", async () => {
    const clock = fakeClock();
    let calls = 0;
    const client = new AsuClient({
      ...clock,
      minIntervalMs: 0,
      fetchImpl: async () => (++calls === 1 ? json({}, 429, { "retry-after": "7" }) : json({ ok: true })),
    });
    expect(await client.getJson("/x")).toEqual({ ok: true });
    expect(calls).toBe(2);
    expect(clock.sleeps).toContain(7000);
  });

  it("does not retry a 404 and gives up after maxRetries on 503", async () => {
    const clock = fakeClock();
    let calls = 0;
    const notFound = new AsuClient({ ...clock, fetchImpl: async () => (calls++, json({}, 404)) });
    await expect(notFound.getJson("/missing")).rejects.toBeInstanceOf(AsuHttpError);
    expect(calls).toBe(1);

    calls = 0;
    const down = new AsuClient({ ...clock, minIntervalMs: 0, maxRetries: 2, fetchImpl: async () => (calls++, json({}, 503)) });
    await expect(down.getJson("/down")).rejects.toThrow("503");
    expect(calls).toBe(3);
  });
});
