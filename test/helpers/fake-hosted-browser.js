// Fake browser, network and DevTools collector for the hosted-pair driver. It exists so the REAL production
// `playwrightDriver` (and the real runPair/runArm around it) execute end to end with no browser, page or vendor.
// The fake page runs the driver's own `page.evaluate` functions against a fake `window`/`document`; vendor requests
// go through the context routes the driver installed, so the route decisions (continue / abort / hold) are the
// driver's own. The Airlock `getState()` is the REAL `bootAlloy(...).getState()` of the adapter.
import { mkdirSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { STOCK_ALLOY_SHA256 } from "../../probes/adobe-compatibility/hosted-pair/guard.mjs";
import { connectCollector as realConnectCollector } from "../../probes/adobe-compatibility/hosted-pair/cdp.mjs";

export const OFFER_HTML = '<span data-airlock-readiness="true">Airlock inactive comparison offer</span>';
const SCOPE = "airlock.readiness.2e2319c8";
const SLOT = "#airlock-readiness-slot";
const PROPOSITION = { id: "AT:eyJhY3Rpdml0eUlkIjoiMSJ9", scope: SCOPE, scopeDetails: { decisionProvider: "TGT" }, items: [{ schema: "https://ns.adobe.com/personalization/html-content-item", data: { content: OFFER_HTML } }] };
export const C65_HTML = '<span data-airlock-readiness="true">Airlock inactive access-check offer</span>';
const VIEW = "__view__";
const ownedProp = () => ({ id: "AT:own", scope: VIEW, scopeDetails: { activity: { id: "3963431" }, experience: { id: "0" }, correlationID: "3963431:0:0" }, items: [{ id: "3963431-2", schema: "https://ns.adobe.com/personalization/dom-action", data: { type: "setHtml", selector: "#airlock-readiness-slot", content: C65_HTML } }] });
const otherProp = (id) => ({ id, scope: VIEW, scopeDetails: { activity: { id: "999" }, experience: { id: "0" } }, items: [{ schema: "https://ns.adobe.com/personalization/default-content-item", data: { content: "x" } }] });
// Native journey: a page-wide response of three __view__ propositions, the owned one first.
export const nativeProps = () => [ownedProp(), otherProp("AT:b"), otherProp("AT:c")];
const ORIGIN = "https://main--aem-eds-airlock-poc--adobe-rnd.aem.page";
export const BUNDLE_URL = `${ORIGIN}/tools/airlock-stock/vendor/airlock/eds.js`;
export const ALLOY_URL = `${ORIGIN}/tools/airlock-stock/vendor/aem-martech/alloy.min.js`;
export const BUNDLE_SHA = "b".repeat(64);
const nextTick = () => new Promise((r) => setImmediate(r));

export async function realAirlockState({ datastreamId, orgId, context } = {}) {
  const prior = { Worker: globalThis.Worker, window: globalThis.window };
  // The chamber now settles boot on its config phase (ADR-0074), so the fake answers init with `loaded`.
  globalThis.Worker = class {
    handlers = [];
    postMessage(m) { if (m && m.type === "init") queueMicrotask(() => this.handlers.forEach((h) => h({ data: { type: "phase", name: "loaded" } }))); }
    addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
    removeEventListener() {}
    terminate() {}
  };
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
    stockConfigs: structuredClone(base.baselineConfigs), routes: [], bootConsent: true, interactBody: base.consented.interact.request_body,
    consentBody: base.consented.consent.request_body, interactUrl: base.consented.interact.url, consentUrl: base.consented.consent.url,
    armsSeen: [], archive: [], window: null, closed: 0, collectorClosed: 0, connectCalls: 0, gateOpenedAt: null,
  };
  tweak?.(f);
  const seedState = structuredClone(f.state);
  
  // What a live page deterministically produces for one vendor request, derived from the page the arm actually loaded:
  // a fresh Alloy requestId in the URL AND the `:path` pseudo-header, the page URL in the referer and in the event's
  // webPageDetails.URL, and the full recorded header set (pseudo-headers included). Nothing here is a fixed wire dataset.
  function liveShape(kind, url, body) {
    const recorded = kind === "set-consent" ? f.base.consented.consent : f.base.consented.interact;
    const page = f.window?.location?.href;
    const u = new URL(url);
    if (u.searchParams.has("requestId")) u.searchParams.set("requestId", randomUUID());
    let out = body;
    if (typeof body === "string" && kind === "interact") {
      const parsed = JSON.parse(body);
      if (parsed.events?.[0]?.xdm?.web?.webPageDetails) parsed.events[0].xdm.web.webPageDetails.URL = page;
      out = JSON.stringify(parsed);
    }
    const headers = { ...recorded.request_headers, ":path": u.pathname + u.search, referer: page };
    if (typeof out === "string") headers["content-length"] = String(Buffer.byteLength(out));
    const shaped = { url: u.toString(), body: out, headers };
    return f.mutate ? (f.mutate({ kind, arm: f.windowArm, page, ...shaped }) ?? shaped) : shaped;
  }

  async function request({ url, method = "POST", body = null, target = "page", initiator = f.windowArm === "airlock" ? BUNDLE_URL : ALLOY_URL }) {
    const rec = /\/privacy\/set-consent/.test(url) ? "set-consent" : /\/interact/.test(url) ? "interact" : "other";
    const answers = (rec === "interact" && typeof body === "string" && body.includes("decisionScopes") && !body.includes("propositionDisplay")) ? JSON.stringify({ requestId: crypto.randomUUID(), handle: [{ type: "personalization:decisions", payload: f.props ?? [PROPOSITION] }] }) : null;
    const shaped = rec === "other" ? { url, body, headers: {} } : liveShape(rec, url, body);
    let decision = null;
    const route = { request: () => ({ url: () => shaped.url, method: () => method }), continue: async () => { decision = { action: "continue" }; }, abort: async (reason) => { decision = { action: "abort", reason }; } };
    for (const h of f.routes) await h(route);
    f.routeLog.push({ url: shaped.url, method, decision });
    const entry = { target, method, url: shaped.url, body: shaped.body, headers: shaped.headers, initiatorScripts: [initiator], type: "Fetch" };
    if (decision?.action === "continue") {
      f.order.push(`wire:${rec}`);
      Object.assign(entry, { status: 200, responseHeaders: (rec === "interact" ? f.base.consented.interact : f.base.consented.consent).response_headers, responseBody: answers ?? (rec === "interact" ? f.base.consented.interact : f.base.consented.consent).response_body, failed: false });
    } else { f.aborted.push({ rec, reason: decision?.reason }); Object.assign(entry, { failed: true, failure: "net::ERR_BLOCKED_BY_CLIENT", responseHeaders: {}, responseBody: null }); }
    f.wire.push(entry);
    f.onWire?.(entry);
    return { rec, ok: decision?.action === "continue", entry };
  }
  f.request = request;
  const withXdm = (xdm, extra = {}) => { const j = JSON.parse(f.interactBody); j.events[0].xdm = { ...j.events[0].xdm, ...xdm }; delete j.query; return JSON.stringify({ ...j, ...extra }); };
  f.queryBody = () => { const j = JSON.parse(f.interactBody); j.events[0].query = { personalization: { schemas: ["https://ns.adobe.com/personalization/html-content-item"], decisionScopes: [f.props ? VIEW : SCOPE], surfaces: [] } }; return JSON.stringify(j); };
  f.displayBody = () => withXdm({ eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: f.props ? f.props.map((x) => ({ id: x.id, scope: x.scope })) : [{ id: PROPOSITION.id, scope: SCOPE, scopeDetails: PROPOSITION.scopeDetails }], ...(f.props && !f.noSdkMarker ? { propositionEventType: { display: 1 } } : {}) } } });
  f.slotEl = null;
  const makeSlot = () => (f.slotEl = { id: "airlock-readiness-slot", style: {}, innerHTML: "", attrs: {}, getAttribute(n) { return this.attrs[n] ?? null; } });
  // First push: the query (the product fills the reserved box; no Edge display for it). A display push: the page's own notification.
  async function airlockJourney(ev) {
    const isDisplay = ev?.xdm?.eventType === "decisioning.propositionDisplay";
    const r = await request({ url: f.interactUrl, body: isDisplay ? f.displayBody() : f.queryBody() });
    if (r.ok) { f.state.mainDispatch.requests.push({ url: r.entry.url, method: "POST", body: r.entry.body }); f.state.mainDispatch.count++; }
    if (r.ok && !isDisplay) { f.slotEl.innerHTML = f.props ? (f.airlockRender ?? C65_HTML) : OFFER_HTML; f.slotEl.attrs["data-airlock-filled"] = "true"; }
    if (r.ok && !isDisplay && f.props && !f.noAirlockDisplay) {
      const d = await request({ url: f.interactUrl, body: f.displayBody() });
      if (d.ok) { f.state.mainDispatch.requests.push({ url: d.entry.url, method: "POST", body: d.entry.body }); f.state.mainDispatch.count++; }
    }
    return { ok: Boolean(r.ok) };
  }

  const doc = () => {
    const done = { getAttribute: () => "loaded" };
    return {
      scripts: [{ src: `${ORIGIN}/scripts/aem.js` }, { src: `${ORIGIN}/scripts/scripts.js` }], readyState: "complete",
      querySelector: (s) => (s === "main" ? {} : s === SLOT ? f.slotEl : null), createElement: () => makeSlot(), body: { classList: { contains: (c) => c === "appear" }, appendChild: () => {} },
      querySelectorAll: (s) => (s === "main .section" ? [done] : []),
    };
  };

  function buildWindow(url) {
    const href = url;
    const w = { location: { href }, hlx: {}, document: doc() };
    const isPair = f.launches.length === 2; // arm identity follows launch order so each defect is exercised independently of the URL
    f.windowArm = isPair ? "airlock" : "stock";
    f.armsSeen.push(f.windowArm);
    if (!isPair && f.pageSlot) makeSlot();
    if (isPair) {
      makeSlot();
      w.airlock = {
        getState: () => structuredClone(f.state),
        push: (ev) => { if (f.failPush) throw new Error("page push failed"); f.pushes.push(ev); f.order.push("push"); f.pending = f.pending.then(async () => { const r = await airlockJourney(ev); f.state.summary = { ...(f.state.summary ?? {}), sendEventSettled: r.ok ? "fulfilled" : "rejected: blocked" }; f.state.ready = [{ ok: true }]; f.afterRun?.(f.state); }); },
      };
      f.pending = Promise.resolve();
      if (f.bootConsent) {
        f.pending = nextTick().then(async () => {
          const r = await request({ url: f.consentUrl, body: f.consentBody });
          if (r.ok) { f.state.mainDispatch.requests.push({ url: r.entry.url, method: "POST", body: r.entry.body }); f.state.mainDispatch.count++; }
          f.state.summary = { ...(f.state.summary ?? {}), configureSettled: "fulfilled", consentDriven: r.ok ? "fulfilled" : "rejected: blocked" };
        });
      }
    } else {
      const alloy = async (cmd, opts) => {
        f.calls.push({ cmd, opts });
        if (cmd === "getLibraryInfo") return { libraryInfo: { configs: structuredClone(f.stockConfigs) } };
        if (cmd === "setConsent") { const r = await request({ url: f.consentUrl, body: f.consentBody }); if (!r.ok) throw new Error("blocked"); }
        if (cmd === "sendEvent") {
          const display = opts?.xdm?.eventType === "decisioning.propositionDisplay";
          const native = opts?.renderDecisions === true && f.props;
          const body = display ? f.displayBody() : opts?.decisionScopes || native ? f.queryBody() : f.interactBody;
          const r = await request({ url: f.interactUrl, body }); if (!r.ok) throw new Error("blocked");
          if (native) {
            // The SDK renders the returned dom-action into the slot and notifies the whole returned set itself.
            if (f.slotEl) f.slotEl.innerHTML = f.sdkRender ?? C65_HTML;
            if (!f.noSdkDisplay) await request({ url: f.interactUrl, body: f.displayBody() });
            return { propositions: structuredClone(f.props) };
          }
          if (opts?.decisionScopes) return { propositions: [structuredClone(PROPOSITION)] };
        }
        return {};
      };
      // A real page defines window.alloy from its own entry after load (config fetch), not at navigation time.
      if (f.stockAlloyDelayMs) setTimeout(() => { w.alloy = alloy; }, f.stockAlloyDelayMs); else w.alloy = alloy;
    }
    return w;
  }

  const page = {
    goto: async (url) => { f.gotos.push(url); if (f.holdGoto) await f.holdGoto; f.window = buildWindow(url); globalThis.window = f.window; globalThis.document = f.window.document; },
    evaluate: async (fn, arg) => (typeof fn === "string" ? new Function("window", "document", `return ${fn}`)(f.window, f.window.document) : fn(arg)),
    // Polls like Playwright's waitForFunction, bounded by the caller's timeout (and f.waitCapMs so negatives stay fast).
    waitForFunction: async (fn, arg, opts = {}) => {
      const until = Date.now() + Math.min(opts.timeout ?? 30000, f.waitCapMs ?? 2000);
      while (!(await fn(arg))) {
        if (Date.now() > until) throw new Error("waitForFunction would time out");
        await new Promise((r) => setTimeout(r, 5));
      }
    },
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
  // The REAL CDP collector, fed DevTools events for each wire entry over a scripted WebSocket. Only the script digests
  // are injected: bytes that hash to the pinned Alloy / bundle digests cannot be produced hermetically.
  const connectCollector = async () => {
    f.connectCalls++;
    const prior = globalThis.WebSocket;
    let ws;
    globalThis.WebSocket = class {
      constructor() { this.l = {}; ws = this; setImmediate(() => this.emit("open", {})); }
      addEventListener(t, fn) { (this.l[t] ??= []).push(fn); }
      emit(t, ev) { for (const fn of this.l[t] ?? []) fn(ev); }
      send(text) {
        const m = JSON.parse(text);
        const result = m.method === "Network.getResponseBody" ? { body: bodies.get(m.params.requestId) ?? "", base64Encoded: false } : {};
        setImmediate(() => this.emit("message", { data: JSON.stringify({ id: m.id, result }) }));
      }
      close() {}
    };
    const bodies = new Map();
    let n = 0;
    let real;
    try { real = await realConnectCollector("ws://127.0.0.1:1/devtools/browser/fake"); } finally { globalThis.WebSocket = prior; }
    const push = (method, params) => ws.emit("message", { data: JSON.stringify({ method, params, sessionId: "s1" }) });
    ws.emit("message", { data: JSON.stringify({ method: "Target.attachedToTarget", params: { sessionId: "s1", targetInfo: { type: "page" } } }) });
    f.onWire = (e) => {
      const id = `req${++n}`;
      bodies.set(id, e.responseBody ?? "");
      push("Network.requestWillBeSent", { requestId: id, type: "Fetch", request: { method: e.method, url: e.url, postData: e.body ?? undefined, hasPostData: e.body != null }, initiator: { url: e.initiatorScripts[0] } });
      push("Network.requestWillBeSentExtraInfo", { requestId: id, headers: e.headers });
      if (e.failed) push("Network.loadingFailed", { requestId: id, errorText: e.failure });
      else { push("Network.responseReceived", { requestId: id, response: { status: e.status, headers: e.responseHeaders } }); push("Network.loadingFinished", { requestId: id }); }
    };
    return {
      drain: async () => { await nextTick(); await real.drain(); f.drains = (f.drains ?? 0) + 1; f.onDrain?.(); },
      snapshot: () => ({ ...real.snapshot(), scriptSha: { ...f.scriptSha } }),
      close: () => { f.collectorClosed++; real.close(); },
    };
  };
  f.deps = { chromium, connectCollector };
  return f;
}
