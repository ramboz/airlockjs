// Default personalization surface (spec 064-32 carried item: "the page's default surface web://host/ in the query").
// The real chamber worker (esbuild-bundled, unmodified) runs in a Node vm with the pinned Alloy 2.31.1 bundle, fed by the
// real main-thread `collectStockContext`. The first interact's query surface is read off the intercepted fetch.
// The expected value is stock's rule, read from the pinned bundle: `web://` + location.host lowercased + pathname with trailing
// slashes trimmed ("/" when nothing is left). This is not a wire differential: the coordinator's hermetic browser run owns that.
import vm from "node:vm";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { describe, it, expect, beforeAll } from "vitest";
import { collectStockContext } from "../core/stock-context.js";

const ROOT = join(import.meta.dirname, "..");
const BUNDLE_PATH = process.env.AIRLOCK_ALLOY_BUNDLE || join(ROOT, "rig/out/b1/alloy-2.31.1.min.js");
const have = existsSync(BUNDLE_PATH);
const DATASTREAM = "12345678-1234-1234-1234-123456789012";

const stockSurface = (u) => {
  const { host, pathname } = new URL(u);
  let end = pathname.length;
  while (end > 0 && pathname[end - 1] === "/") end -= 1;
  return `web://${host.toLowerCase()}${pathname.substring(0, end) || "/"}`;
};

describe.skipIf(!have)("default personalization surface: real chamber path vs stock's rule (pinned Alloy 2.31.1)", () => {
  let chamber;
  let alloy;
  let configStub;
  beforeAll(async () => {
    alloy = readFileSync(BUNDLE_PATH, "utf8");
    configStub = readFileSync(join(ROOT, "rig/alloy-csp-stub-config.js"), "utf8");
    const out = await build({ entryPoints: [join(ROOT, "connectors/alloy/alloy-chamber.worker.js")], bundle: true, format: "iife", platform: "browser", target: "es2022", write: false, logLevel: "silent" });
    chamber = out.outputFiles[0].text;
  });

  /** Boot a fresh chamber for one page and return the surfaces of its first query. */
  async function firstQuerySurfaces(pageUrl, groups = ["web", "device", "environment", "placeContext"]) {
    const msgs = [];
    const self = { console, TextEncoder, TextDecoder, URL, URLSearchParams, Response, Headers, Request, crypto: globalThis.crypto, atob, btoa, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, performance, Blob, AbortController, structuredClone, Intl };
    self.self = self;
    self.globalThis = self;
    self.navigator = { userAgent: "UA", language: "en", languages: ["en"], onLine: true };
    self.location = { href: "blob:null/worker", host: "worker.invalid", hostname: "worker.invalid", pathname: "/worker" };
    self.postMessage = (m) => msgs.push(m);
    self.fetch = async () => new Response("{}");
    const ctx = vm.createContext(self);
    // ADR-0074 (071-81): the chamber loads airlock/chambers/alloy.config.js (fail closed) through the same importScripts, so serve the committed empty stub for it.
    self.importScripts = (url) => vm.runInContext(String(url).endsWith("/airlock/chambers/alloy.config.js") ? configStub : alloy, ctx);
    vm.runInContext(chamber, ctx);
    const send = (m) => self.onmessage({ data: m });

    const win = { location: new URL(pageUrl), document: { referrer: "", title: "t" }, screen: {}, navigator: {} };
    send({ type: "stock-context", context: collectStockContext({ win, groups }) });
    send({ type: "init", cookie: "", bundleUrl: "pinned", config: { datastreamId: DATASTREAM, orgId: "908936ED5D35CC220A495CD4@AdobeOrg", context: groups }, consent: null, storage: null, apex: "" });
    await new Promise((r) => setTimeout(r, 200));
    send({ type: "event", event: { type: "page_view", params: { xdm: { eventType: "web.webpagedetails.pageViews" } } } });
    const deadline = Date.now() + 5000;
    let query;
    while (!query && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
      const f = msgs.find((m) => m.type === "intercepted-fetch" && /\/interact/.test(m.url));
      if (f) query = JSON.parse(f.body).events[0].query.personalization;
    }
    return query && query.surfaces;
  }

  it.each([
    "https://main--site--org.aem.page/",
    "https://Main--Site--Org.aem.page",
    "https://main--site--org.aem.page/a/b/",
    "https://main--site--org.aem.page/a//?x=1#h",
    "http://localhost:3000/p.html",
  ])("the default query carries stock's default surface for %s", async (url) => {
    expect(await firstQuerySurfaces(url)).toEqual([stockSurface(url)]);
  }, 30000);
});
