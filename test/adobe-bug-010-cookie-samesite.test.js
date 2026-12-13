// Bug 010 (S-01): a state:store handle's server-given SameSite reaches the page cookie jar. Real Chromium replay of the
// recorded s1-base capture; gated like the other replays (AIRLOCK_REAL_CHROMIUM=1).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;

describe.runIf(real)("bug 010: state:store SameSite (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  it("bug 010: the recorded state:store SameSite is written to the page cookie", async () => {
    const r = await replayFixture(browser, "s1-base");
    const fixture = await loadFixture("s1-base");
    const stores = fixture.requests.filter((q) => q.method === "POST")
      .flatMap((q) => JSON.parse(q.response_body).handle.filter((h) => h.type === "state:store")).flatMap((h) => h.payload);
    expect(stores.length).toBeGreaterThan(0);
    for (const s of stores) {
      const c = r.pageCookies.find((x) => x.name === s.key);
      expect(c, s.key).toBeDefined();
      expect(c.sameSite).toBe(s.attrs.SameSite);
    }
  }, T);
});
