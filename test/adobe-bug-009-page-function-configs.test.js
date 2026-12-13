// Bug 009 (SR-14.2): a page's function options appear in libraryInfo.configs as source text, as stock reports them.
// Real Chromium replay against the recorded s1-base capture; gated like the other replays (AIRLOCK_REAL_CHROMIUM=1).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;

describe.runIf(real)("bug 009: page function options in getLibraryInfo (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  const lib = (bootExpr, configure) => replayFixture(browser, "s1-base", {
    bootExpr,
    run: (page) => page.evaluate(async (cfg) => {
      const alloy = window.AirlockEds.createAlloyCommandBridge(window.__handle);
      if (cfg) await alloy("configure", { onBeforeEventSend: new Function(`return (${cfg})`)() });
      return alloy("getLibraryInfo");
    }, configure),
  }).then((r) => r.results.run.libraryInfo.configs);

  it("bug 009: the page's configured onBeforeEventSend and boot onBeforeLinkClickSend appear as source text", async () => {
    const configs = await lib(`{ clickCollectionEnabled: false, onBeforeLinkClickSend: (o) => o }`, "function (c) { return c.xdm; }");
    expect(configs.onBeforeEventSend).toBe("function (c) { return c.xdm; }");
    expect(configs.onBeforeLinkClickSend).toBe("(o) => o");
  }, T);

  it("bug 009: a boot-option onBeforeEventSend is never forwarded, so it is not reported; nested functions are not stringified (stock is top-level only)", async () => {
    const configs = await lib(`{ clickCollectionEnabled: false, onBeforeEventSend: (c) => c, clickCollection: { filterClickDetails: (p) => p } }`, null);
    const recorded = (await loadFixture("s1-base")).capture.steps.find((s) => s.step === "getLibraryInfo").result.libraryInfo.configs;
    expect(configs.onBeforeEventSend).toBe(recorded.onBeforeEventSend);
    expect(configs.clickCollection.filterClickDetails).toBeUndefined();
    expect(configs.clickCollection).toMatchObject(recorded.clickCollection);
  }, T);
});
