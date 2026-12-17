// Spec 071-118 (S-09; owner decision OD-8, sha256 17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb):
// with click grouping and session storage on, the stored click is overwritten with the next page-view event's name (`pageIDType` 1).
// The stock arm is the 071-104 local recording (request held, 0 outbound, no response served; no new recording). The Airlock arm is the REAL
// chamber and seam in real Chromium. Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { CLICK_KEYS_104 } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-104.json", "utf8"));
const ORIGIN = "https://local-recording.test";
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const storedData = (stored) => stored.map((s) => ({ key: s.key, value: JSON.parse(s.value.split(ORIGIN).join(ORIGIN)) }));

describe.runIf(real)("071-118 S-09 the stored click is overwritten with the page name (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  const viaAirlock = async (name) => {
    const spec = CLICK_KEYS_104[name];
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null,
      respond: () => "abort",
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>AirlockEds.bootAlloy(Object.assign(${JSON.stringify(BASE)},{clickCollectionEnabled:true},${JSON.stringify(spec.config || {})})).then((h)=>{window.__handle=h;window.__boot="ok"},(e)=>{window.__boot="rej:"+e.message});</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        const origin = await page.evaluate(() => location.origin);
        await page.evaluate(({ links, origin, from }) => {
          for (const l of links) {
            const el = document.createElement("a");
            el.id = l.id; el.href = l.href.startsWith(from) ? origin + l.href.slice(from.length) : l.href; el.textContent = l.id;
            document.body.appendChild(el);
          }
          document.addEventListener("click", (e) => e.preventDefault());
        }, { links: spec.links, origin, from: ORIGIN });
        const steps = [];
        for (const step of spec.steps) {
          await page.evaluate((s) => {
            if (s.click) document.getElementById(s.click).click();
            else window.__handle.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "next-page" } } } }).catch(() => {});
          }, step);
          await page.waitForTimeout(1200);
          steps.push(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => /click/i.test(k)).sort().map((k) => ({ key: k, value: sessionStorage.getItem(k) }))));
        }
        return { boot: await page.evaluate(() => window.__boot), steps };
      },
    });
    return r.results.run;
  };

  it("071-118 S-09 after the next page-view event the stored click entry carries the page name, as on stock", async () => {
    const rec = RECORDING.scenarios["storage-on"].result.steps.map((s) => s.stored);
    const air = await viaAirlock("storage-on");
    expect(air.boot).toBe("ok");
    // S-09: the entry after the click step already agrees (071-104 SR-26.6).
    expect(storedData(air.steps[0]).map((s) => s.key)).toEqual(storedData(rec[0]).map((s) => s.key));
    // S-09: stock overwrites the entry with the new page's name; the chamber must write the same record, not the clicked page URL.
    expect(rec[1]).toHaveLength(1);
    expect(JSON.parse(rec[1][0].value)).toEqual({ pageName: "next-page", pageIDType: 1 });
    // S-09: after the next page-view event the stored click entry carries the page name on both arms.
    expect(storedData(air.steps[1])).toEqual(storedData(rec[1]));
  }, T * 2);
});
