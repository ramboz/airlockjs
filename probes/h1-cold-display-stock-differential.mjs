// 071-49 (H1): the stock Alloy 2.21.1 behavior of a cold-cache display notification, EXECUTED offline: the pinned dist bundle runs in a node `vm`
// with stubbed window/document/cookies/storage/fetch; the fake `fetch` records each request and answers with a canned interact response.
// Usage: ALLOY_DIST=<path to alloy dist/alloy.js> node probes/h1-cold-display-stock-differential.mjs   (offline; no network)
// Exits non-zero if any row differs from the expected stock behavior that slice-49 cites.
import vm from "node:vm";
import fs from "node:fs";
const SRC = fs.readFileSync(process.env.ALLOY_DIST || `${process.env.HOME}/Projects/misc/alloy/dist/alloy.js`, "utf8");

async function runStock(scenario, { config = {}, resp } = {}) {
  const requests = [];
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  const cookies = new Map();
  const el = () => ({ style: {}, setAttribute() {}, getAttribute() { return null; }, appendChild() {}, removeChild() {}, addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, classList: { add() {}, remove() {} }, parentNode: null, children: [], childNodes: [] });
  const document = {
    cookie: undefined,
    createElement: () => el(), createTextNode: () => el(),
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, getElementsByTagName: () => [],
    addEventListener() {}, removeEventListener() {}, readyState: "complete", referrer: "", title: "T", domain: "example.com",
    documentElement: el(), head: el(), body: el(), visibilityState: "visible",
    location: { href: "https://example.com/p", hostname: "example.com", host: "example.com", protocol: "https:", pathname: "/p", search: "", hash: "", origin: "https://example.com" },
  };
  Object.defineProperty(document, "cookie", { get() { return [...cookies].map(([k, v]) => `${k}=${v}`).join("; "); }, set(s) { const [kv, ...attrs] = String(s).split(";"); const i = kv.indexOf("="); const k = kv.slice(0, i).trim(); const v = kv.slice(i + 1); if (attrs.some((a) => /max-age=0|expires=Thu, 01 Jan 1970/i.test(a))) cookies.delete(k); else cookies.set(k, v); } });
  const log = [];
  const fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ url: String(url), body });
    const r = typeof resp === "function" ? resp(body, requests.length) : resp;
    const json = r || { requestId: "r" + requests.length, handle: [] };
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(json), json: async () => json };
  };
  const window = { document, location: document.location, localStorage: store(), sessionStorage: store(), addEventListener() {}, removeEventListener() {}, navigator: { userAgent: "node", sendBeacon: (u, d) => { const t = typeof d === "string" ? d : (d && d._t); requests.push({ url: String(u), beacon: true, body: t ? JSON.parse(t) : null }); return true; }, language: "en" }, screen: { width: 1, height: 1, colorDepth: 24 }, innerWidth: 1, innerHeight: 1, console, __alloyMonitors: [] , performance: { now: () => Date.now(), timing: {} }, setTimeout, clearTimeout, requestAnimationFrame: (f) => setTimeout(f, 0) };
  window.window = window; window.self = window; window.top = window;
  const ctx = vm.createContext({ ...window, window, document, fetch, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, Promise, JSON, TextEncoder, TextDecoder, crypto: globalThis.crypto, Blob: class { constructor(p) { this._t = p.join(""); } }, MutationObserver: class { observe() {} disconnect() {} }, XMLHttpRequest: undefined, Element: class {}, HTMLElement: class {}, CustomEvent: class {}, Event: class {}, Node: class {}, performance: window.performance, queueMicrotask, AbortController, location: document.location, navigator: window.navigator, localStorage: window.localStorage, sessionStorage: window.sessionStorage });
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.__alloyNS = ["alloy"];
  ctx.alloy = function () { const args = arguments; return new Promise((res, rej) => { ctx.alloy.q.push([res, rej, args]); }); }; ctx.alloy.q = [];
  vm.runInContext(SRC, ctx);
  const alloy = ctx.alloy;
  alloy("configure", { datastreamId: "ds", orgId: "ORG@AdobeOrg", edgeDomain: "edge.example.com", debugEnabled: false, ...config });
  const out = { requests };
  await scenario(alloy, out);
  return out;
}

const sd = { decisionProvider: "TGT", activity: { id: "a" }, experience: { id: "e" }, strategies: [{ algorithmID: "x", trafficType: "y" }] };
const J = "https://ns.adobe.com/personalization/json-content-item", H = "https://ns.adobe.com/personalization/html-content-item";
const mk = (id, scope, schema = J, data = { content: { a: 1 } }) => ({ id, scope, scopeDetails: sd, items: [{ id: id + "i", schema, data }] });
let n = 0;
const resp = () => ({ requestId: "r" + (++n), handle: [
  { type: "state:store", payload: [{ key: "kndctr_ORG_AdobeOrg_identity", value: "IDV", maxAge: 1000 }] },
  { type: "personalization:decisions", payload: [mk("pv", "__view__"), mk("ps", "web://example.com/p#s"), mk("ph", "__view__", H, { content: "<b>x</b>", selector: "#x", type: "setHtml" })] }] });
const disp = (type = "decisioning.propositionDisplay") => ({ eventType: type, _experience: { decisioning: { propositions: [{ id: "zz", scope: "__view__", scopeDetails: sd, items: [{ id: "i0" }] }], propositionEventType: { display: 1 } } } });
const D = (o = {}) => ({ xdm: disp(), ...o });
const summ = (rs, res) => ({
  reqs: rs.map((r) => { const e = r.body && r.body.events && r.body.events[0]; const q = e && e.query && e.query.personalization; return { query: q ? { scopes: q.decisionScopes, surfaces: q.surfaces } : null, beacon: !!r.beacon, eventType: e && e.xdm.eventType }; }),
  propositions: res && (res.propositions || []).map((p) => `${p.id}:${p.renderAttempted}`),
  decisions: res && (res.decisions || []).map((p) => p.id),
});
const ALL = ["pv:false", "ph:false", "ps:false"];
const VIEW = { scopes: ["__view__"], surfaces: ["web://example.com/p"] };
const rows = [];
async function sc(name, fn, expect, { config = {}, warm = false } = {}) {
  n = 0; let res;
  const r = await runStock(async (alloy) => {
    if (warm) await alloy("sendEvent", { xdm: { eventType: "x.y" }, personalization: { defaultPersonalizationEnabled: false } });
    res = await fn(alloy);
  }, { config: { defaultConsent: "in", ...config }, resp });
  const got = summ(r.requests, res);
  const reqs = got.reqs.slice(warm ? 1 : 0);
  const ok = JSON.stringify(expect(got, reqs)) === "true";
  rows.push(ok);
  console.log(`${ok ? "OK  " : "FAIL"} ${name}  ${JSON.stringify({ reqs, propositions: got.propositions, decisions: got.decisions })}`);
}
const queried = (reqs) => reqs.length === 1 && reqs[0].query && JSON.stringify(reqs[0].query).includes("__view__");
const returnsAll = (g, reqs) => queried(reqs) && JSON.stringify(g.propositions) === JSON.stringify(ALL);
await sc("cold default", (a) => a("sendEvent", D()), returnsAll);
await sc("cold renderDecisions:false", (a) => a("sendEvent", D({ renderDecisions: false })), returnsAll);
await sc("cold renderDecisions:true (html dom-action rendered, not in decisions)", (a) => a("sendEvent", D({ renderDecisions: true })), (g, r) => queried(r) && JSON.stringify(g.propositions) === JSON.stringify(["pv:false", "ph:true", "ps:false"]) && JSON.stringify(g.decisions) === JSON.stringify(["pv", "ps"]));
await sc("cold interact type", (a) => a("sendEvent", { xdm: disp("decisioning.propositionInteract") }), returnsAll);
await sc("cold dpe:false => no query, none returned", (a) => a("sendEvent", D({ personalization: { defaultPersonalizationEnabled: false } })), (g, r) => r.length === 1 && r[0].query === null && JSON.stringify(g.propositions) === "[]" && JSON.stringify(g.decisions) === "[]");
await sc("cold dpe:true", (a) => a("sendEvent", D({ personalization: { defaultPersonalizationEnabled: true } })), returnsAll);
await sc("cold dpe:null (treated as unset)", (a) => a("sendEvent", D({ personalization: { defaultPersonalizationEnabled: null } })), returnsAll);
await sc("cold sendDisplayEvent:false, renderDecisions:true", (a) => a("sendEvent", D({ renderDecisions: true, personalization: { sendDisplayEvent: false } })), (g, r) => queried(r) && JSON.stringify(g.propositions) === JSON.stringify(["pv:false", "ph:true", "ps:false"]) && JSON.stringify(g.decisions) === JSON.stringify(["pv", "ps"]));
await sc("cold sendDisplayEvent:false", (a) => a("sendEvent", D({ personalization: { sendDisplayEvent: false } })), returnsAll);
await sc("cold includeRenderedPropositions:true (plain)", (a) => a("sendEvent", D({ personalization: { includeRenderedPropositions: true } })), returnsAll);
await sc("cold includeRenderedPropositions:true, renderDecisions:true", (a) => a("sendEvent", D({ renderDecisions: true, personalization: { includeRenderedPropositions: true } })), (g, r) => queried(r) && JSON.stringify(g.propositions) === JSON.stringify(["pv:false", "ph:true", "ps:false"]) && JSON.stringify(g.decisions) === JSON.stringify(["pv", "ps"]));
await sc("cold decisionContext", (a) => a("sendEvent", D({ personalization: { decisionContext: { k: 1 } } })), returnsAll);
await sc("cold decisionScopes:[s1] (existing query-carrying path)", (a) => a("sendEvent", D({ decisionScopes: ["s1"] })), (g, r) => r.length === 1 && JSON.stringify(r[0].query.scopes) === JSON.stringify(["s1", "__view__"]) && g.propositions.length === 3);
await sc("cold surfaces:[#x] (existing query-carrying path)", (a) => a("sendEvent", D({ personalization: { surfaces: ["#x"] } })), (g, r) => r.length === 1 && r[0].query.surfaces.length === 2 && g.propositions.length === 3);
await sc("cold viewName", (a) => a("sendEvent", { xdm: { ...disp(), web: { webPageDetails: { viewName: "V" } } } }), returnsAll);
await sc("cold name + data", (a) => a("sendEvent", { xdm: { ...disp(), web: { webPageDetails: { name: "P" } } }, data: { k: 1 } }), returnsAll);
await sc("second display after a cold display => no query, none", async (a) => { await a("sendEvent", D()); return a("sendEvent", D()); }, (g) => g.reqs.length === 2 && g.reqs[1].query === null && JSON.stringify(g.propositions) === "[]");
await sc("display after a pageView query => no query, none", async (a) => { await a("sendEvent", { renderDecisions: false, xdm: { eventType: "web.webpagedetails.pageViews" } }); return a("sendEvent", D()); }, (g) => g.reqs.length === 2 && g.reqs[1].query === null && JSON.stringify(g.propositions) === "[]");
await sc("warm identity cookie, cold cache, plain => query, returned", (a) => a("sendEvent", D()), returnsAll, { warm: true });
await sc("warm cookie, cold cache, documentUnloading:true => beacon with query, NOTHING returned", (a) => a("sendEvent", D({ documentUnloading: true })), (g, r) => r.length === 1 && r[0].beacon && r[0].query !== null && JSON.stringify(g.propositions) === "[]", { warm: true });
await sc("no cookie, documentUnloading:true => plain fetch, returned", (a) => a("sendEvent", D({ documentUnloading: true })), returnsAll);
const bad = rows.filter((x) => !x).length;
console.log(bad ? `${bad} row(s) differ from the cited stock behavior` : "every row matches the cited stock behavior");
process.exit(bad ? 1 : 0);
