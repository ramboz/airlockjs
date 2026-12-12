// Slice 071-58: the step-3 live batch runner and its redaction checker.
//
//   AIRLOCK_ALLOY_BUNDLE=<pinned path> AIRLOCK_OFFLINE=1 node --env-file=.env probes/alloy-step3-live-batch.mjs --item <1..5>
//   node --env-file=.env probes/alloy-step3-live-batch.mjs --verify-staged
//   git diff -U0 <base>..<head> | node --env-file=.env probes/alloy-step3-live-batch.mjs --verify-diff
//
// Static imports are node: built-ins only. The request wrappers are installed first and everything else (esbuild,
// playwright, rig/adobe-b1-replay.mjs for ensureAlloyBundle) loads with dynamic import() afterwards, so no module of
// ours can reach the network around them. The checker modes print only pass or fail and a class name, never a value.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SLICE = "docs/specs/071-alloy-full-parity-completion/slice-58-step3-live-batch.md";
const SPEC_DIR = "docs/specs/071-alloy-full-parity-completion";
let EVIDENCE_DIR = `${SPEC_DIR}/evidence-58`;
let RAW_DIR = "rig/out/071-58";
let RERUN_ARG = "";
const RAW_DIRS = ["rig/out/071-58", "rig/out/071-59"];
const PINNED_PATH = "/Users/ramboz/.copilot/session-state/3cd088c9-5972-448e-8966-66f8ad393994/files/alloy-2.31.1.min.js";
const PINNED_SHA = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";
const BRIDGE_TEXT = "airlock sendEvent: xdm and data must be objects";
const ITEM_DIRS = { 1: "item-1-h2", 2: "item-2-s4-cold", 3: "item-3-bridge-text", 4: "item-4-tcf", 5: "item-5-init-personalization" };
const ITEM_TITLES = { 1: "H2", 2: "S4 cold notification", 3: "071-47 bridge text", 4: "ADR-0070 TCF round trip", 5: "initializePersonalization" };

/** Slice 071-59 reruns item 2 only, into its own evidence and raw directories; every other run keeps the 071-58 paths. */
export function rerunPaths(args) {
  const at = args.indexOf("--rerun");
  if (at < 0) return { evidence: `${SPEC_DIR}/evidence-58`, raw: "rig/out/071-58", arg: "" };
  const item = Number(args[args.indexOf("--item") + 1]);
  if (args[at + 1] !== "59" || item !== 2) throw new Error("--rerun 59 is valid for --item 2 only");
  return { evidence: `${SPEC_DIR}/evidence-59`, raw: "rig/out/071-59", arg: " --rerun 59" };
}

/** Decisions match propositions by ID: same count and same sorted multiset of IDs (one ID may repeat under several scopes), every ID a non-empty string. Self-contained so it can run in the page. */
export function idsMatch(props, decs) {
  if (!Array.isArray(props) || !Array.isArray(decs)) return null;
  if (props.length !== decs.length) return false;
  const ids = (a) => a.map((x) => (x && typeof x.id === "string" && x.id !== "" ? x.id : null));
  const p = ids(props);
  const d = ids(decs);
  if (p.includes(null) || d.includes(null)) return false;
  p.sort();
  d.sort();
  return p.every((id, i) => id === d[i]);
}

const EXCLUDED_LITERALS = new Set(["edge.adobedc.net", "adobedc.demdex.net", "alloy-2.31.1.min.js", "general=in", "general=out"]);

// ---------------------------------------------------------------------------------------------------------------
// Checker (AC5): pure functions first, so the offline tests drive them with synthetic input.
// ---------------------------------------------------------------------------------------------------------------

const ECID_SHAPE = /(?<![0-9])[0-9]{38}(?![0-9])/g;
const IPV4 = /\b(?:25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])(?:\.(?:25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])){3}\b/g;
const IPV6_FULL = /(?<![0-9A-Za-z:])(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}(?![0-9A-Za-z:])/g;
const IPV6_COMPRESSED = /(?<![0-9A-Za-z:])(?:[0-9A-Fa-f]{1,4}:){1,7}:(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){0,6})?(?![0-9A-Za-z:])|(?<![0-9A-Za-z:])::(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){0,6})?(?![0-9A-Za-z:])/g;
const JWT = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const LOOPBACK_ONLY = new Set(["127.0.0.1", "::1"]);

/** The added lines of a unified diff, each with the file it belongs to. Removed and context lines never count. */
export function addedLines(diff) {
  const out = [];
  let file = "";
  for (const line of String(diff).split("\n")) {
    if (line.startsWith("+++ ")) { file = line.slice(4).replace(/^b\//, "").trim(); continue; }
    if (line.startsWith("+")) out.push({ file, text: line.slice(1) });
  }
  return out;
}

/** The key names of a `.env` text (comments and values never read into the result). */
export function envKeyNames(text) {
  const names = [];
  for (const line of String(text).split("\n")) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (m) names.push(m[1]);
  }
  return names;
}

/** Nonempty values for the named keys (looked up in `env`), plus every ALLOY_* key, plus the ALLOY_ORG_ID variants. */
export function secretValues(names, env) {
  const keys = new Set([...names, ...Object.keys(env).filter((k) => k.startsWith("ALLOY_"))]);
  const values = new Set();
  for (const k of keys) {
    const v = env[k];
    if (typeof v === "string" && v.length) values.add(v);
  }
  const org = env.ALLOY_ORG_ID;
  if (typeof org === "string" && org.length) {
    values.add(org.replaceAll("@", "_"));
    const before = org.split("@")[0];
    if (before.length >= 8) values.add(before);
  }
  return [...values];
}

function jsonWalk(value, visit, key = "") {
  visit(value, key);
  if (typeof value === "string" && /^\s*[{[]/.test(value)) {
    // Captured request and response bodies are stored as JSON strings: decode them and keep walking.
    let inner;
    try { inner = JSON.parse(value); } catch { inner = undefined; }
    if (inner !== undefined) jsonWalk(inner, visit, key);
    return;
  }
  if (Array.isArray(value)) for (const v of value) jsonWalk(v, visit, key);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) jsonWalk(v, visit, k);
}

const isKeepable = (v) => typeof v === "string" && v.length >= 8 && !EXCLUDED_LITERALS.has(v);

/** Identity values worth hunting for in the added lines, extracted from one raw capture's text. */
export function extractIdentityValues(text) {
  const found = new Set();
  const add = (v) => { if (isKeepable(v)) found.add(v); };
  for (const m of text.matchAll(/(?<![0-9])[0-9]{20,}(?![0-9])/g)) add(m[0]);
  for (const m of text.matchAll(/kndctr_[^=;"'\\\s]+=([^;"'\\\s]+)/g)) if (!/_consent=/.test(m[0])) add(m[1]);
  for (const re of [IPV4, IPV6_FULL, IPV6_COMPRESSED]) for (const m of text.matchAll(re)) if (!LOOPBACK_ONLY.has(m[0])) add(m[0]);
  for (const m of text.matchAll(JWT)) add(m[0]);
  for (const m of text.matchAll(/["']?(authorization|x-api-key|[A-Za-z_-]*token[A-Za-z_-]*)["']?\s*[:=]\s*["']?(?:Bearer\s+)?([^"',;\s}]+)/gi)) add(m[2]);
  const parsed = [];
  try { parsed.push(JSON.parse(text)); } catch { /* not whole-file JSON: the text scans above still ran */ }
  for (const line of text.split("\n")) { try { parsed.push(JSON.parse(line)); } catch { /* not a JSON line */ } }
  for (const doc of parsed) {
    jsonWalk(doc, (v, key) => {
      if (v && typeof v === "object" && !Array.isArray(v) && typeof v.key === "string" && /^kndctr_/.test(v.key) && typeof v.value === "string" && !/_consent$/.test(v.key)) add(v.value);
      if (/^(authorization|x-api-key)$|token/i.test(key) && typeof v === "string") add(v.replace(/^Bearer\s+/i, ""));
      if (/^consent$/i.test(key)) jsonWalk(v, (inner) => { if (typeof inner === "string" && /^[A-Za-z0-9_-]{20,}$/.test(inner)) add(inner); });
    });
  }
  return [...found];
}

/** Identity values from every text file under the raw directory. A missing or empty directory yields nothing. */
export function rawIdentityValues(dir) {
  if (!existsSync(dir)) return [];
  const values = new Set();
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else for (const v of extractIdentityValues(readFileSync(p, "utf8"))) values.add(v);
    }
  };
  walk(dir);
  return [...values];
}

const matchesIn = (re, text) => [...text.matchAll(re)].map((m) => m[0]);
// A bare "::" (C++ scope, regex source) carries no address digits, so it is not an IP.
const cleanIp = (m) => !LOOPBACK_ONLY.has(m) && /[0-9A-Fa-f]/.test(m);

/**
 * Scans (b) to (d) plus the TCF literal check over added lines. Returns hit classes and counts, never values.
 * @param {{ file: string, text: string }[]} added
 * @param {{ secrets: string[], rawValues: string[], tcString?: string }} ctx
 */
export function scanAdded(added, { secrets, rawValues, tcString }) {
  const hits = { b: 0, c: 0, d: 0, tc: 0 };
  for (const { file, text } of added) {
    for (const v of secrets) if (text.includes(v)) hits.b += 1;
    for (const v of rawValues) if (text.includes(v)) hits.c += 1;
    hits.d += matchesIn(ECID_SHAPE, text).length;
    hits.d += matchesIn(IPV4, text).filter(cleanIp).length;
    hits.d += matchesIn(IPV6_FULL, text).filter(cleanIp).length;
    hits.d += matchesIn(IPV6_COMPRESSED, text).filter(cleanIp).length;
    if (tcString && (file.startsWith(`${SPEC_DIR}/evidence-58/`) || file.startsWith(`${SPEC_DIR}/evidence-59/`)) && text.includes(tcString)) hits.tc += 1;
  }
  return hits;
}

/** The AC14 item-4 TC string, read from the slice line so the repo holds one copy. */
export function readTcString(sliceText) {
  const line = sliceText.split("\n").find((l) => l.includes("**Item 4 (TCF).**"));
  const m = line && /standard: "IAB TCF", version: "2\.0", value: "([A-Za-z0-9_-]{20,})"/.exec(line);
  return m ? m[1] : null;
}

function gitleaksExit(args) {
  const r = spawnSync("gitleaks", args, { cwd: ROOT, stdio: "ignore" });
  return r.error ? null : r.status;
}

/** Item mode takes ALLOY_* from the --env-file environment only; the .env key-name read is for the verify modes. */
function loadContext({ readEnvKeyNames = false } = {}) {
  const envPath = join(ROOT, ".env");
  const names = readEnvKeyNames && existsSync(envPath) ? envKeyNames(readFileSync(envPath, "utf8")) : [];
  const slicePath = join(ROOT, SLICE);
  return {
    secrets: secretValues(names, process.env),
    rawValues: RAW_DIRS.flatMap((d) => rawIdentityValues(join(ROOT, d))),
    tcString: existsSync(slicePath) ? readTcString(readFileSync(slicePath, "utf8")) : null,
  };
}

function report(label, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` ${detail}` : ""}`);
  return ok;
}

function verify(mode) {
  let ok = true;
  const ctx = loadContext({ readEnvKeyNames: true });
  if (ctx.secrets.length === 0) ok = report("scan (b) env values loaded", false, "(no nonempty .env/ALLOY_* values: cannot run)") && ok;
  if (mode === "staged") {
    const code = gitleaksExit(["git", "--staged", "--redact", "--no-banner", "--log-level", "error", "--exit-code", "1"]);
    ok = report("scan (a) gitleaks staged", code === 0, code === null ? "(cannot run)" : `exit ${code}`) && ok;
  }
  let diff;
  if (mode === "staged") {
    const r = spawnSync("git", ["diff", "--cached", "-U0"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
    if (r.status !== 0) ok = report("diff read", false, "(cannot run)") && ok;
    diff = r.stdout || "";
  } else {
    diff = readFileSync(0, "utf8");
  }
  const hits = scanAdded(addedLines(diff), ctx);
  ok = report("scan (b) env values", hits.b === 0, hits.b ? `${hits.b} hit(s)` : "") && ok;
  ok = report("scan (c) raw-capture identity values", hits.c === 0, hits.c ? `${hits.c} hit(s)` : "") && ok;
  ok = report("scan (d) ECID and IP patterns", hits.d === 0, hits.d ? `${hits.d} hit(s)` : "") && ok;
  ok = report("TCF literal in evidence files", hits.tc === 0, hits.tc ? `${hits.tc} hit(s)` : "") && ok;
  console.log(ok ? "VERIFY PASS" : "VERIFY FAIL");
  return ok;
}

// ---------------------------------------------------------------------------------------------------------------
// Request guard: both sides, installed before any dynamic import.
// ---------------------------------------------------------------------------------------------------------------

const requestLog = [];
const violations = [];
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function allowedTarget(host, path) {
  if (LOOPBACK_HOSTS.has(host)) return true;
  if (host === "edge.adobedc.net") return path.startsWith("/ee/");
  if (host === "adobedc.demdex.net") return path.startsWith("/ee/v1/");
  return false;
}

function guard(side, method, host, path) {
  const entry = { side, method, host, path: String(path).split("?")[0] };
  requestLog.push(entry);
  if (!allowedTarget(host, entry.path)) {
    violations.push(entry);
    return false;
  }
  return true;
}

function installNodeGuards() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const u = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (!guard("node-fetch", (init && init.method) || "GET", u.hostname, u.pathname)) return Promise.reject(new Error("airlock step3: off-list node request blocked"));
    return realFetch(input, init);
  };
  for (const mod of [http, https]) {
    for (const fn of ["request", "get"]) {
      const real = mod[fn];
      mod[fn] = function (first, ...rest) {
        let host; let path; let method = "GET";
        if (typeof first === "string" || first instanceof URL) {
          const u = new URL(first);
          host = u.hostname; path = u.pathname;
          if (rest[0] && typeof rest[0] === "object") method = rest[0].method || method;
        } else {
          host = first.hostname || String(first.host || "").replace(/:\d+$/, ""); path = first.path || "/"; method = first.method || method;
        }
        if (!guard("node-http", method, host, path)) throw new Error("airlock step3: off-list node request blocked");
        return real.call(this, first, ...rest);
      };
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Live items.
// ---------------------------------------------------------------------------------------------------------------

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
const utcNow = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

function blocked(item, why) {
  console.log(`BLOCKED item ${item}: ${why} (zero attempts; nothing was started)`);
  process.exit(3);
}

/** Replace every known secret/identity value and shape in a string with a placeholder, org-form names as <org>. */
export function makeRedactor(ctx, extra = []) {
  const org = process.env.ALLOY_ORG_ID || "";
  const orgForms = org ? [org.replaceAll("@", "_"), org] : [];
  const values = [...new Set([...ctx.secrets, ...ctx.rawValues, ...extra, ...(ctx.tcString ? [ctx.tcString] : [])])].sort((a, b) => b.length - a.length);
  return (text) => {
    let out = String(text);
    for (const f of orgForms) out = out.replaceAll(f, "<org>");
    for (const v of values) out = out.replaceAll(v, "[redacted]");
    out = out.replace(JWT, "[redacted]").replace(ECID_SHAPE, "[redacted]");
    for (const re of [IPV4, IPV6_FULL, IPV6_COMPRESSED]) out = out.replace(re, (m) => (LOOPBACK_ONLY.has(m) ? m : "[redacted]"));
    return out;
  };
}

const withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${label}`)), ms))]);

// Page-side helpers, injected as text into the served pages.
const STOCK_PAGE_SCRIPT = `
window.__alloyNS = ["stockAlloy"];
window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
window.stockAlloy.q = [];
window.__shape = (v) => v === undefined ? "undefined" : v === null ? "null" : Array.isArray(v) ? "array[" + v.length + "]" : typeof v === "object" ? "object{" + Object.keys(v).sort().join(",") + "}" : typeof v;
window.__stock = async (build) => {
  let opts;
  try { opts = build(); } catch (e) { return { outcome: "build-error", name: String(e && e.name), message: String(e && e.message) }; }
  try {
    const r = await Promise.race([window.stockAlloy("sendEvent", opts), new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("timeout"), { __timeout: true })), 20000))]);
    return { outcome: "resolved", shape: window.__shape(r), propositions: r && Array.isArray(r.propositions) ? r.propositions.length : undefined, decisions: r && Array.isArray(r.decisions) ? r.decisions.length : undefined };
  } catch (e) {
    if (e && e.__timeout) return { outcome: "timeout" };
    return { outcome: "rejected", name: String(e && e.name), message: String(e && e.message), plainError: Object.getPrototypeOf(e) === Error.prototype };
  }
};
`;

const AIRLOCK_PAGE_SCRIPT = `
window.__diag = []; window.__w2m = []; window.__m2w = []; window.__fetchDone = [];
const NativeWorker = window.Worker;
window.Worker = class extends NativeWorker {
  constructor(...a) {
    super(...a);
    this.addEventListener("message", (e) => {
      const m = e.data || {};
      let path = "";
      if (m.url) { try { path = new URL(m.url).pathname; } catch (err) { path = ""; } }
      if (m.type === "intercepted-fetch") window.__w2m.push({ type: m.type, id: m.id, path });
      else if (m.type === "cookie-writeback") window.__w2m.push({ type: m.type, name: String(m.value || "").split("=")[0] });
      else if (m.type) window.__w2m.push({ type: m.type });
    });
    const post = this.postMessage.bind(this);
    this.postMessage = (msg, ...rest) => {
      if (msg && msg.type === "intercepted-fetch-response") {
        let handles = null; let keys = null;
        try {
          const body = JSON.parse(msg.body);
          handles = (body.handle || []).map((h) => h && h.type);
          keys = [];
          for (const h of body.handle || []) if (h && h.type === "state:store") for (const e of h.payload || []) keys.push(e && e.key);
        } catch (err) { /* not JSON */ }
        window.__m2w.push({ type: msg.type, id: msg.id, status: msg.status, handles, storeKeys: keys, t: performance.now() });
      } else if (msg && msg.type) window.__m2w.push({ type: msg.type, t: performance.now() });
      return post(msg, ...rest);
    };
  }
};
const realFetch = window.fetch.bind(window);
window.fetch = async (...a) => {
  const r = await realFetch(...a);
  try { window.__fetchDone.push({ path: new URL(typeof a[0] === "string" ? a[0] : a[0].url).pathname, status: r.status, t: performance.now() }); } catch (err) { /* ignore */ }
  return r;
};
`;

async function runItem(item, ctx) {
  const started = utcNow();
  const rawDir = join(ROOT, RAW_DIR, ITEM_DIRS[item]);
  const result = { item, title: ITEM_TITLES[item], observations: [], notes: [] };
  const fail = (why) => { result.outcome = "fail"; result.cause = why; };

  const { ensureAlloyBundle } = await import(pathToFileURL(join(ROOT, "rig/adobe-b1-replay.mjs")).href);
  const bundle = await ensureAlloyBundle();
  const served = [];
  const bundleBytes = Buffer.isBuffer(bundle) ? bundle : Buffer.from(bundle);
  const { build } = await import("esbuild");
  const { chromium } = await import("playwright");
  const common = { bundle: true, format: "iife", platform: "browser", target: "es2022", write: false, logLevel: "silent" };
  const needsAirlock = item === 2 || item === 4;
  const [adapter, chamber] = needsAirlock ? await Promise.all([
    build({ ...common, entryPoints: [join(ROOT, "adapters/eds/index.js")], globalName: "AirlockEds" }),
    build({ ...common, entryPoints: [join(ROOT, "connectors/alloy/alloy-chamber.worker.js")] }),
  ]) : [null, null];

  const pageHtml = needsAirlock
    ? `<!doctype html><html><head><meta charset="utf-8"><title>step3</title><script src="/airlock-eds.js"></script><script>${AIRLOCK_PAGE_SCRIPT}</script></head><body></body></html>`
    : `<!doctype html><html><head><meta charset="utf-8"><title>step3</title><script>${STOCK_PAGE_SCRIPT}</script></head><body></body></html>`;

  const server = http.createServer((req, res) => {
    const path = (req.url || "/").split("?")[0];
    const send = (type, body) => { res.writeHead(200, { "content-type": type }); res.end(body); };
    if (path === "/alloy-2.31.1.min.js") { served.push({ sha256: sha256(bundleBytes), path: PINNED_PATH === process.env.AIRLOCK_ALLOY_BUNDLE ? PINNED_PATH : "other" }); return send("text/javascript", bundleBytes); }
    if (path === "/airlock-eds.js" && adapter) return send("text/javascript", adapter.outputFiles[0].text);
    if (path === "/chamber.js" && chamber) return send("text/javascript", chamber.outputFiles[0].text);
    if (path === "/") return send("text/html", pageHtml);
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const captured = [];
  const browser = await chromium.launch();
  const context = await browser.newContext();
  await context.route("**/*", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (!guard("page", req.method(), u.hostname, u.pathname)) return route.abort("blockedbyclient");
    return route.continue();
  });
  const page = await context.newPage();
  page.on("response", async (response) => {
    const u = new URL(response.url());
    if (LOOPBACK_HOSTS.has(u.hostname)) return;
    let body = "";
    try { body = await response.text(); } catch { body = ""; }
    captured.push({ method: response.request().method(), url: response.url(), status: response.status(), requestBody: response.request().postData(), responseBody: body });
  });
  const cfg = { datastreamId: process.env.ALLOY_DATASTREAM_ID, orgId: process.env.ALLOY_ORG_ID };
  let pageResults = null;
  try {
    await page.goto(`${origin}/`, { waitUntil: "load" });
    if (!needsAirlock) {
      await page.evaluate(async ({ cfg: c }) => {
        await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/alloy-2.31.1.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
        window.stockAlloy("configure", { datastreamId: c.datastreamId, orgId: c.orgId, defaultConsent: "in", thirdPartyCookiesEnabled: false, debugEnabled: false });
      }, { cfg });
    }
    if (item === 1) {
      pageResults = await page.evaluate(async () => {
        const out = [];
        const run = async (label, build) => out.push({ call: label, ...(await window.__stock(build)) });
        await run("invalid option bogusOption", () => ({ xdm: {}, bogusOption: 1 }));
        await run("non-cloneable decisionContext", () => ({ xdm: {}, decisionContext: () => {} }));
        await run("non-cloneable personalization", () => ({ xdm: {}, personalization: () => {} }));
        await run("non-object options string", () => "abc");
        await run("non-object options number", () => 5);
        return out;
      });
      const calls = pageResults.map((r) => r.call);
      if (pageResults.length !== 5 || pageResults.some((r) => r.outcome === "timeout" || r.outcome === "build-error")) fail("a required observation is missing");
      result.observations = pageResults;
      result.captured = calls.length;
    } else if (item === 3) {
      pageResults = await page.evaluate(async () => {
        const out = [];
        out.push({ call: "xdm string", ...(await window.__stock(() => ({ xdm: "abc" }))) });
        out.push({ call: "data number", ...(await window.__stock(() => ({ xdm: {}, data: 5 }))) });
        return out;
      });
      result.observations = pageResults.map((r) => ({ ...r, bridgeText: BRIDGE_TEXT, sameAsBridge: r.message === BRIDGE_TEXT }));
      if (pageResults.length !== 2 || pageResults.some((r) => r.outcome === "timeout" || r.outcome === "build-error")) fail("a required observation is missing");
    } else if (item === 5) {
      pageResults = await page.evaluate(async () => [{ call: "initializePersonalization", ...(await window.__stock(() => ({ xdm: {}, initializePersonalization: true }))) }]);
      result.observations = pageResults;
      if (pageResults[0].outcome === "timeout" || pageResults[0].outcome === "build-error") fail("a required observation is missing");
    } else if (item === 2) {
      pageResults = await page.evaluate(async ({ cfg: c, origin: o, idsMatchSrc }) => {
        const handle = await window.AirlockEds.bootAlloy({
          datastreamId: c.datastreamId, orgId: c.orgId, bundleUrl: `${o}/alloy-2.31.1.min.js`, workerUrl: "/chamber.js",
          thirdPartyCookiesEnabled: false, consent: { analytics_storage: "granted", personalization: "granted" }, onDecisions: () => {},
          onDiagnostic: (d) => window.__diag.push({ kind: d && d.kind, disposition: d && d.disposition, level: d && d.level }),
        });
        const idsMatch = new Function(`return ${idsMatchSrc}`)();
        const note = { xdm: { eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: [{ id: "p1", scope: "s1", scopeDetails: {} }], propositionEventType: { display: 1 } } } } };
        try {
          const r = await Promise.race([handle.sendEvent(note), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 30000))]);
          const props = Array.isArray(r && r.propositions) ? r.propositions : null;
          const decs = Array.isArray(r && r.decisions) ? r.decisions : null;
          return {
            outcome: "resolved", propositions: props && props.length, decisions: decs && decs.length,
            renderAttemptedAllFalse: props ? props.every((p) => p.renderAttempted === false) : null,
            decisionsMatchById: idsMatch(props, decs), diag: window.__diag,
          };
        } catch (e) { return { outcome: "rejected", name: String(e && e.name), message: String(e && e.message), diag: window.__diag }; }
      }, { cfg, origin, idsMatchSrc: idsMatch.toString() });
      result.observations = [pageResults];
      const ok = pageResults.outcome === "resolved" && pageResults.propositions >= 1 && pageResults.renderAttemptedAllFalse === true && pageResults.decisionsMatchById === true;
      if (!ok) fail(pageResults.outcome !== "resolved" ? "sendEvent did not resolve" : pageResults.propositions >= 1 ? "renderAttempted differs or decisions do not match the propositions by ID" : "empty propositions");
    } else if (item === 4) {
      const slice = readFileSync(join(ROOT, SLICE), "utf8");
      const tc = readTcString(slice);
      if (!tc) { fail("TC string not found on the AC14 item-4 line"); } else {
        pageResults = await page.evaluate(async ({ cfg: c, origin: o, tc: value }) => {
          const handle = await window.AirlockEds.bootAlloy({
            datastreamId: c.datastreamId, orgId: c.orgId, bundleUrl: `${o}/alloy-2.31.1.min.js`, workerUrl: "/chamber.js",
            thirdPartyCookiesEnabled: false, consent: { analytics_storage: "pending", personalization: "pending" }, onDecisions: () => {},
            onDiagnostic: (d) => window.__diag.push({ kind: d && d.kind, disposition: d && d.disposition, level: d && d.level }),
          });
          const bridge = window.AirlockEds.createAlloyCommandBridge(handle, { onDiagnostic: (d) => window.__diag.push({ kind: d && d.kind, disposition: d && d.disposition, level: d && d.level }) });
          let call;
          try {
            await Promise.race([bridge("setConsent", { consent: [{ standard: "IAB TCF", version: "2.0", value, gdprApplies: true }] }), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 30000))]);
            call = { outcome: "resolved" };
          } catch (e) { call = { outcome: "rejected", name: String(e && e.name), message: String(e && e.message) }; }
          await new Promise((r) => setTimeout(r, 500));
          return { call, diag: window.__diag, w2m: window.__w2m, m2w: window.__m2w, fetchDone: window.__fetchDone };
        }, { cfg, origin, tc });
        const consentCalls = captured.filter((c) => new URL(c.url).pathname.endsWith("/privacy/set-consent") && c.method === "POST");
        const edge = consentCalls[0];
        let verdict = null; let edgeOk = false;
        if (edge) {
          let body = null;
          try { body = JSON.parse(edge.responseBody); } catch { body = null; }
          edgeOk = edge.status < 400 && !!body && !body.errors;
          for (const h of (body && body.handle) || []) if (h && h.type === "state:store") for (const e of h.payload || []) {
            const m = e && /^kndctr_.+_consent$/.test(e.key || "") ? /(?:^|;)general=(in|out)(?:;|$)/.exec(e.value || "") : null;
            if (m) verdict = m[1];
          }
        }
        const missing = pageResults.diag.some((d) => d.disposition === "consent-verdict-missing");
        const reqIds = new Set(pageResults.w2m.filter((m) => m.type === "intercepted-fetch" && m.path.endsWith("/privacy/set-consent")).map((m) => m.id));
        const relays = pageResults.m2w.filter((m) => m.type === "intercepted-fetch-response" && reqIds.has(m.id));
        const relayKeys = relays.flatMap((r) => r.storeKeys || []);
        const fenceA = relays.length > 0 && relays.every((r) => !(r.handles || []).includes("identity:result")) && relayKeys.every((k) => /^kndctr_.+_consent$/.test(k)) && !pageResults.w2m.some((m) => m.type === "cookie-writeback" && /^kndctr_.+_identity$/.test(m.name));
        const done = pageResults.fetchDone.find((f) => f.path.endsWith("/privacy/set-consent"));
        const fenceB = relays.length > 0 && !!done && relays.every((r) => r.t >= done.t) && (verdict === "in" || verdict === "out") && !missing;
        result.observations = [{
          setConsentCall: pageResults.call, edgeStatus: edge ? edge.status : null, edgeAccepted: edgeOk, verdict, verdictMissingDiagnostic: missing,
          relayedResponses: relays.length, relayedStateStoreKeys: relayKeys, relayedHandleTypes: relays.map((r) => r.handles),
          identityFenceHolds: fenceA, verdictBeforeRelayObserved: fenceB,
          orderNote: "the verdict write is internal to the adapter; observed here: the relay is posted after the Edge response was read and a verdict was present",
        }];
        if (!edgeOk) fail(edge ? `Edge rejected set-consent (status ${edge.status})` : "no set-consent reached the Edge");
        else if (!(verdict === "in" || verdict === "out") || missing) fail("verdict missing or not in/out");
        else if (!fenceA) fail("identity fence (3a) violated or not observed");
        else if (!fenceB) fail("verdict-before-relay (3b) not observed");
      }
    }
    if (!result.outcome) result.outcome = "pass";
  } catch (e) {
    fail(`infrastructure: ${e && e.message}`);
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }

  if (served.length === 0) fail("no serve event: the pinned bundle was not served");
  else if (served.some((s) => s.sha256 !== PINNED_SHA || s.path !== PINNED_PATH)) fail("served bundle sha or path is not the pinned one");
  if (violations.length) fail(`off-list request blocked (${violations.length})`);

  mkdirSync(rawDir, { recursive: true });
  writeFileSync(join(rawDir, "capture.json"), JSON.stringify({ result, captured, requestLog, served }, null, 2));
  result.served = served;
  result.requests = requestLog.map((r) => `${r.side} ${r.method} ${r.host}${r.path}`);
  result.started = started;
  result.ended = utcNow();
  return result;
}

function writeRecords(item, result, ctx) {
  const redact = makeRedactor({ ...ctx, rawValues: RAW_DIRS.flatMap((d) => rawIdentityValues(join(ROOT, d))) });
  const head = git("rev-parse", "HEAD").stdout.trim();
  const tree = git("rev-parse", "HEAD^{tree}").stdout.trim();
  const command = `AIRLOCK_ALLOY_BUNDLE=${PINNED_PATH} AIRLOCK_OFFLINE=1 node --env-file=.env probes/alloy-step3-live-batch.mjs --item ${item}${RERUN_ARG}`;
  const evidence = JSON.parse(redact(JSON.stringify({
    item, title: ITEM_TITLES[item], outcome: result.outcome, cause: result.cause || null, observations: result.observations,
    served: result.served, requests: result.requests,
  })));
  mkdirSync(join(ROOT, EVIDENCE_DIR), { recursive: true });
  const evPath = `${EVIDENCE_DIR}/item-${item}-evidence.json`;
  writeFileSync(join(ROOT, evPath), `${JSON.stringify(evidence, null, 2)}\n`);
  const record = [
    `# Item ${item} run record: ${ITEM_TITLES[item]}`,
    "",
    `- Commit: \`${head}\``,
    `- Tree: \`${tree}\``,
    `- UTC start: ${result.started}`,
    `- UTC end: ${result.ended}`,
    `- Command (secrets are read by \`--env-file\`; none appear here): \`${command}\``,
    `- Outcome: **${result.outcome}**${result.cause ? ` (cause: ${redact(result.cause)})` : ""}`,
    `- Redacted evidence: \`${evPath}\``,
    "",
  ].join("\n");
  writeFileSync(join(ROOT, `${EVIDENCE_DIR}/item-${item}-run-record.md`), record);
}

/** The only stdout line for a finished item: the cause (which can embed Edge error bodies) lives in the redacted record. */
export function outcomeLine(item, result) {
  return `item ${item} ${result.outcome}${result.cause ? " (cause in the redacted run record)" : ""}`;
}

export const FATAL_LINE = "step3 runner error (details withheld; they may carry identity values)";

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--verify-staged")) process.exit(verify("staged") ? 0 : 1);
  if (args.includes("--verify-diff")) process.exit(verify("diff") ? 0 : 1);
  const paths = rerunPaths(args);
  EVIDENCE_DIR = paths.evidence; RAW_DIR = paths.raw; RERUN_ARG = paths.arg;
  const at = args.indexOf("--item");
  const item = at >= 0 ? Number(args[at + 1]) : NaN;
  if (![1, 2, 3, 4, 5].includes(item)) { console.error("usage: --item <1..5> | --verify-staged | --verify-diff"); process.exit(2); }

  // Preflight: any failure here is `blocked` with zero attempts (nothing live has started).
  if (process.env.AIRLOCK_ALLOY_BUNDLE !== PINNED_PATH) blocked(item, "AIRLOCK_ALLOY_BUNDLE is not the pinned path");
  if (process.env.AIRLOCK_OFFLINE !== "1") blocked(item, "AIRLOCK_OFFLINE=1 is required");
  if (!existsSync(PINNED_PATH) || sha256(readFileSync(PINNED_PATH)) !== PINNED_SHA) blocked(item, "pinned Alloy sha256 mismatch");
  if (!process.env.ALLOY_ORG_ID || !process.env.ALLOY_DATASTREAM_ID) blocked(item, "credentials not loaded (use node --env-file=.env)");
  mkdirSync(join(ROOT, RAW_DIR), { recursive: true });
  if (git("check-ignore", "-q", `${RAW_DIR}/`).status !== 0) blocked(item, `${RAW_DIR}/ is not git-ignored`);
  if (git("diff", "--quiet", "HEAD").status !== 0) blocked(item, "tracked files differ from the committed tree");
  const marker = join(ROOT, RAW_DIR, ITEM_DIRS[item], "started");
  if (existsSync(marker)) blocked(item, "this item's attempt is already spent (once only)");

  installNodeGuards();
  const ctx = loadContext();
  mkdirSync(dirname(marker), { recursive: true });
  writeFileSync(marker, `${utcNow()}\n`); // the attempt is spent from here
  let result;
  try {
    result = await runItem(item, ctx);
  } catch (e) {
    result = { item, outcome: "fail", cause: `infrastructure: ${e && e.message}`, observations: [], started: utcNow(), ended: utcNow(), served: [], requests: requestLog.map((r) => `${r.side} ${r.method} ${r.host}${r.path}`) };
  }
  writeRecords(item, result, loadContext());
  console.log(outcomeLine(item, result));
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fatal = () => { console.error(FATAL_LINE); process.exit(1); };
  process.on("unhandledRejection", fatal);
  process.on("uncaughtException", fatal);
  await main().catch(fatal);
}
