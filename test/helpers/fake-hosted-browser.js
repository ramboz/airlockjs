// Fake browser, network and DevTools collector for the hosted-pair driver. It exists so the REAL production
// `playwrightDriver` (and the real runPair/runArm around it) execute end to end with no browser, page or vendor.
// The fake page runs the driver's own `page.evaluate` functions against a fake `window`/`document`; vendor requests
// go through the context routes the driver installed, so the route decisions (continue / abort / hold) are the
// driver's own. The Airlock `getState()` is the REAL `bootAlloy(...).getState()` of the adapter.
import { mkdirSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { STOCK_ALLOY_SHA256 } from "../../probes/adobe-compatibility/hosted-pair/guard.mjs";

const ORIGIN = "https://main--aem-eds-airlock-poc--adobe-rnd.aem.page";
export const BUNDLE_URL = `${ORIGIN}/tools/airlock-stock/vendor/airlock/eds.js`;
export const ALLOY_URL = `${ORIGIN}/tools/airlock-stock/vendor/aem-martech/alloy.min.js`;
export const BUNDLE_SHA = "b".repeat(64);
const nextTick = () => new Promise((r) => setImmediate(r));

export async function realAirlockState({ datastreamId, orgId, context } = {}) {
  const prior = { Worker: globalThis.Worker, window: globalThis.window };
  globalThis.Worker = class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} };
  globalThis.window = {};
  try {
    const { bootAlloy } = await import("../../adapters/eds/index.js");
    const h = await bootAlloy({ bundleUrl: "/tools/airlock-stock/vendor/aem-martech/alloy.min.js", datastreamId, orgId, clickCollectionEnabled: false, ...(context ? { context } : {}), consent: { analytics_storage: "granted", personalization: "granted" } });
    const s = h.getState();
    h.dispose();
    return s;
  } finally { globalThis.Worker = prior.Worker; if (prior.window === undefined) delete globalThis.window; else globalThis.window = prior.window; }
}

/**
 * @param {object} o
 * @param {object} o.base loadBaseline() result
 * @param {object} o.airlockState the real getState() shape for the Airlock window
 * @param {(f: object) => void} [o.tweak] mutate the scenario (state, behaviour flags) per test
 */
export function makeFake({ base, airlockState, tweak }) {
  const f = {
    base, gotos: [], launches: [], routeLog: [], order: [], wire: [], pushes: [], aborted: [], calls: [],
    state: structuredClone(airlockState), scriptSha: { [ALLOY_URL]: STOCK_ALLOY_SHA256, [BUNDLE_URL]: BUNDLE_SHA },
    stockConfigs: structuredClone(base.baselineConfigs), routes: [], bootConsent: true, interactBody: base.recorded.request_body,
    consentBody: base.frozenConsent?.request_body, interactUrl: base.recorded.url,
    consentUrl: `https://edge.adobedc.net/ee/v1/privacy/set-consent?configId=${base.datastreamId}&requestId=11111111-2222-3333-4444-555555555555`,
    armsSeen: [], archive: [], window: null, closed: 0, collectorClosed: 0, connectCalls: 0, gateOpenedAt: null,
  };
  tweak?.(f);
  const seedState = structuredClone(f.state);
  const cleanHeaders = (h) => Object.fromEntries(Object.entries(h ?? {}).filter(([k]) => !k.startsWith(":")));

  async function request({ url, method = "POST", body = null, target = "page", initiator = f.windowArm === "airlock" ? BUNDLE_URL : ALLOY_URL }) {
    let decision = null;
    const route = { request: () => ({ url: () => url, method: () => method }), continue: async () => { decision = { action: "continue" }; }, abort: async (reason) => { decision = { action: "abort", reason }; } };
    for (const h of f.routes) await h(route);
    f.routeLog.push({ url, method, decision });
    const rec = /\/privacy\/set-consent/.test(url) ? "set-consent" : /\/interact/.test(url) ? "interact" : "other";
    const entry = { target, method, url, body, headers: cleanHeaders(f.base.recorded.request_headers), initiatorScripts: [initiator], type: "Fetch" };
    if (decision?.action === "continue") {
      f.order.push(`wire:${rec}`);
      Object.assign(entry, { status: 200, responseHeaders: f.base.recorded.response_headers, responseBody: rec === "interact" ? f.base.recorded.response_body : f.base.frozenConsent?.response_body ?? "{}", failed: false });
    } else { f.aborted.push({ rec, reason: decision?.reason }); Object.assign(entry, { failed: true, failure: "net::ERR_BLOCKED_BY_CLIENT", responseHeaders: {}, responseBody: null }); }
    f.wire.push(entry);
    return { rec, ok: decision?.action === "continue", entry };
  }
  f.request = request;

  const doc = () => {
    const done = { getAttribute: () => "loaded" };
    return {
      scripts: [{ src: `${ORIGIN}/scripts/aem.js` }, { src: `${ORIGIN}/scripts/scripts.js` }], readyState: "complete",
      querySelector: (s) => (s === "main" ? {} : null), body: { classList: { contains: (c) => c === "appear" } },
      querySelectorAll: (s) => (s === "main .section" ? [done] : []),
    };
  };

  function buildWindow(url) {
    const href = url;
    const w = { location: { href }, hlx: {}, document: doc() };
    const isPair = f.launches.length === 2; // arm identity follows launch order so each defect is exercised independently of the URL
    f.windowArm = isPair ? "airlock" : "stock";
    f.armsSeen.push(f.windowArm);
    if (isPair) {
      w.airlock = {
        getState: () => structuredClone(f.state),
        push: (ev) => { if (f.failPush) throw new Error("page push failed"); f.pushes.push(ev); f.order.push("push"); f.pending = f.pending.then(async () => { const r = await request({ url: f.interactUrl, body: f.interactBody }); if (r.ok) { f.state.mainDispatch.requests.push({ url: f.interactUrl, method: "POST", body: f.interactBody }); f.state.mainDispatch.count++; } f.state.summary = { ...(f.state.summary ?? {}), sendEventSettled: r.ok ? "fulfilled" : "rejected: blocked" }; f.state.ready = [{ ok: true }]; f.afterRun?.(f.state); }); },
      };
      f.pending = Promise.resolve();
      if (f.bootConsent) {
        f.pending = nextTick().then(async () => {
          const r = await request({ url: f.consentUrl, body: f.consentBody });
          if (r.ok) { f.state.mainDispatch.requests.push({ url: f.consentUrl, method: "POST", body: f.consentBody }); f.state.mainDispatch.count++; }
          f.state.summary = { ...(f.state.summary ?? {}), configureSettled: "fulfilled", consentDriven: r.ok ? "fulfilled" : "rejected: blocked" };
        });
      }
    } else {
      w.alloy = async (cmd, opts) => {
        f.calls.push({ cmd, opts });
        if (cmd === "getLibraryInfo") return { libraryInfo: { configs: structuredClone(f.stockConfigs) } };
        if (cmd === "sendEvent") { const r = await request({ url: f.interactUrl, body: f.interactBody }); if (!r.ok) throw new Error("blocked"); }
        return {};
      };
    }
    return w;
  }

  const page = {
    goto: async (url) => { f.gotos.push(url); if (f.holdGoto) await f.holdGoto; f.window = buildWindow(url); globalThis.window = f.window; globalThis.document = f.window.document; },
    evaluate: async (fn, arg) => (typeof fn === "string" ? new Function("window", "document", `return ${fn}`)(f.window, f.window.document) : fn(arg)),
    waitForFunction: async (fn, arg) => { if (!(await fn(arg))) throw new Error("waitForFunction would time out"); },
    waitForTimeout: async () => nextTick(),
  };
  const context = {
    route: async (_p, h) => { f.routes.push(h); },
    pages: () => [], newPage: async () => page,
    close: async () => { f.closed++; delete globalThis.window; delete globalThis.document; },
  };
  const chromium = {
    launchPersistentContext: async (profile, opts) => {
      f.archive.push({ wire: f.wire, aborted: f.aborted, order: f.order });
      f.wire = []; f.aborted = []; f.order = []; f.routes = []; f.state = structuredClone(seedState);
      f.launches.push({ profile, opts, preexisting: existsSync(profile) ? readdirSync(profile) : [] });
      mkdirSync(profile, { recursive: true, mode: 0o700 });
      writeFileSync(join(profile, "DevToolsActivePort"), "9222\n/devtools/browser/fake\n", { mode: 0o600 });
      return context;
    },
  };
  const connectCollector = async () => {
    f.connectCalls++;
    return { drain: async () => { await nextTick(); }, snapshot: () => ({ wire: structuredClone(f.wire), sockets: [], scriptSha: { ...f.scriptSha }, errors: [] }), close: () => { f.collectorClosed++; } };
  };
  f.deps = { chromium, connectCollector };
  return f;
}
