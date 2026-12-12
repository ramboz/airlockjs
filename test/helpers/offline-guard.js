// 071-56: the offline replay guard. Under vitest.offline.config.js every Chromium replay runs with
//   - launch args that switch Chromium's own background networking off and resolve every host to NOTFOUND;
//   - service workers blocked on every context;
//   - a base context route (registered first, so it runs last) that aborts and records any request no test
//     handler served, and a base WebSocket route that closes and records any socket nobody mocked;
//   - every page/context route handler wrapped: fulfil() is classified (fixture body, static repo file,
//     harness page, or SYNTHETIC), continue()/fetch() are violations (they would reach the network);
//   - a Node-side guard that fails any non-loopback socket opened by the vitest process.
// Violations fail the test (assertClean in afterEach). Per-test counts are written to a named ledger file
// that the checker joins to the vitest JSON report by file + test name.
import net from "node:net";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FIXTURES = join(ROOT, "test/fixtures/adobe-capture");

export const LAUNCH_ARGS = [
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--no-pings",
  "--disable-domain-reliability",
  "--disable-default-apps",
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
];

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const LOOPBACK = /^(localhost|127(\.\d+){3}|::1|::ffff:127(\.\d+){3}|\[::1\])$/i;

let installed = false;
let argsUsed = [];
let current = { file: null, name: null };
const ledger = new Map();

const entry = (file, name) => {
  if (!ledger.has(file)) ledger.set(file, new Map());
  const f = ledger.get(file);
  if (!f.has(name)) f.set(name, { fulfils: { fixture: 0, static: 0, page: 0, synthetic: 0 }, violations: [], total: 0 });
  return f.get(name);
};
const cur = () => entry(current.file || "<none>", current.name || "<hook>");

export const urlKey = (u) => { try { const x = new URL(u); return `${x.origin}${x.pathname}`; } catch { return u; } };

export function recordViolation(kind, detail) { record(kind, detail); }
function record(kind, detail) {
  const e = cur();
  e.violations.push({ kind, detail });
  e.total += 1;
}

export function beginTest(file, name) {
  current = { file: file ? basename(file) : null, name: name || null };
  entry(current.file || "<none>", current.name || "<hook>");
}
/** Violations recorded outside any test (beforeAll/afterAll, module load) land on "<hook>"; they must fail the file. */
export function assertNoHookViolations(file) {
  const hooks = [...ledger.entries()].filter(([f]) => !file || f === basename(file) || f === "<none>").map(([, t]) => t.get("<hook>")).filter(Boolean);
  const v = hooks.flatMap((h) => h.violations);
  if (v.length) throw new Error(`offline guard: ${v.length} hook-time violation(s): ${v.map((x) => `${x.kind} ${x.detail}`).join("; ")}`);
}
/** End the current test: anything recorded from now until the next beginTest is a hook-time violation. */
export function endTest() { current = { file: current.file, name: null }; }
export const violations = () => [...cur().violations];
export function clearViolations() { cur().violations.length = 0; }
export function assertClean() {
  const v = cur().violations;
  if (v.length) throw new Error(`offline guard: ${v.length} non-fixture request(s): ${v.map((x) => `${x.kind} ${x.detail}`).join("; ")}`);
}
export const launchArgsUsed = () => [...argsUsed];
export const ledgerSnapshot = () => Object.fromEntries([...ledger].map(([f, t]) => [f, Object.fromEntries(t)]));

export function writeLedger(file) {
  const dir = process.env.AIRLOCK_OFFLINE_LEDGER_DIR || join(ROOT, "rig/out/offline-ledger");
  mkdirSync(dir, { recursive: true });
  const name = basename(file);
  const tests = Object.fromEntries(ledger.get(name) || []);
  writeFileSync(join(dir, `${name}.json`), `${JSON.stringify({ file: name, tests }, null, 2)}\n`);
}

let allow;
function allowlist() {
  if (allow) return allow;
  const fixtureBodies = new Set();
  const fixtureUrls = new Set();
  const scan = (v) => {
    if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (k === "response_body" && typeof x === "string") fixtureBodies.add(sha256(x));
        else if (k === "url" && typeof x === "string") fixtureUrls.add(urlKey(x));
        else scan(x);
      }
    }
  };
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (d.name.endsWith(".json")) scan(JSON.parse(readFileSync(p, "utf8")));
    }
  };
  walk(FIXTURES);
  allow = { fixtureBodies, fixtureUrls, statics: new Set() };
  return allow;
}
export const fixtureAllowlist = allowlist;

/** A recorded body counts as fixture-served; an empty body only when the request URL is itself a recorded request. */
export function isFixtureBody(body, url, a = allowlist()) {
  const text = typeof body === "string" || Buffer.isBuffer(body) ? body : String(body);
  if (!a.fixtureBodies.has(sha256(text))) return false;
  return text.length > 0 || a.fixtureUrls.has(urlKey(url));
}

/** Harness-built static product files (adapter, chamber, pinned bundle) are registered by hash. */
async function staticHashes() {
  const a = allowlist();
  if (a.statics.size) return a.statics;
  const h = await import("../../rig/adobe-b1-replay.mjs");
  const { adapter, worker } = await h.buildArtifacts();
  // Never the downloading path: only a bundle already on disk (env pin or the rig cache) is a static file.
  const bundlePath = process.env.AIRLOCK_ALLOY_BUNDLE || join(ROOT, `rig/out/b1/alloy-${h.ALLOY_VERSION}.min.js`);
  const files = [adapter, worker];
  if (existsSync(bundlePath)) files.push(readFileSync(bundlePath));
  for (const b of files) a.statics.add(sha256(b));
  return a.statics;
}

async function classify(route, opts) {
  const url = route.request().url();
  if (opts && opts.path) {
    const rel = relative(ROOT, resolve(String(opts.path)));
    return rel && !rel.startsWith("..") ? "static" : "synthetic";
  }
  if (!opts || opts.body === undefined || opts.response) return "synthetic";
  const body = typeof opts.body === "string" || Buffer.isBuffer(opts.body) ? opts.body : String(opts.body);
  const hash = sha256(body);
  if (isFixtureBody(body, url)) return "fixture";
  if ((await staticHashes()).has(hash)) return "static";
  const ct = String(opts.contentType || (opts.headers && (opts.headers["content-type"] || opts.headers["Content-Type"])) || "");
  if (route.request().isNavigationRequest() && /text\/html/.test(ct)) return "page";
  return `synthetic:${url}`;
}

function wrapRoute(route) {
  return new Proxy(route, {
    get(t, p) {
      if (p === "fulfill") {
        return async (opts) => {
          const c = await classify(route, opts);
          const e = cur();
          if (c.startsWith("synthetic")) {
            e.fulfils.synthetic += 1;
            record("synthetic-fulfil", route.request().url());
          } else e.fulfils[c] += 1;
          return route.fulfill(opts);
        };
      }
      if (p === "continue" || p === "fetch") {
        return async () => {
          record(p, route.request().url());
          await route.abort("blockedbyclient").catch(() => {});
          if (p === "fetch") throw new Error("offline guard: route.fetch() would reach the network");
        };
      }
      const v = t[p];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
}

const wrapHandler = (h) => (route, request) => h(wrapRoute(route), request);
const wrapWsHandler = (h) => (ws) => h(new Proxy(ws, {
  get(t, p) {
    if (p === "connectToServer") return () => { record("websocket", ws.url()); ws.close(); throw new Error("offline guard: connectToServer()"); };
    const v = t[p];
    return typeof v === "function" ? v.bind(t) : v;
  },
}));

function guardTarget(target) {
  const route = target.route.bind(target);
  target.route = (url, handler, o) => route(url, wrapHandler(handler), o);
  if (target.routeWebSocket) {
    const rws = target.routeWebSocket.bind(target);
    target.routeWebSocket = (url, handler) => rws(url, wrapWsHandler(handler));
  }
}

async function guardContext(context) {
  const route = context.route.bind(context);
  await route("**/*", async (r) => {
    record("request", `${r.request().method()} ${r.request().url()}`);
    await r.abort("blockedbyclient").catch(() => {});
  });
  if (context.routeWebSocket) {
    await context.routeWebSocket("**/*", (ws) => { record("websocket", ws.url()); ws.close(); });
  }
  guardTarget(context);
  const newPage = context.newPage.bind(context);
  context.newPage = async (...a) => { const p = await newPage(...a); guardTarget(p); return p; };
  context.on("page", (p) => { if (!p.__airlockGuarded) { p.__airlockGuarded = true; guardTarget(p); } });
  return context;
}

function guardBrowser(browser) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o = {}) => guardContext(await newContext({ ...o, serviceWorkers: "block" }));
  browser.newPage = async (o = {}) => (await browser.newContext(o)).newPage();
  return browser;
}

function installNodeGuard() {
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const a0 = Array.isArray(args[0]) ? args[0][0] : args[0];
    let host;
    if (a0 && typeof a0 === "object") host = a0.path ? "localhost" : a0.host || "localhost";
    else if (typeof a0 === "string" && !/^\d+$/.test(a0)) host = "localhost";
    else host = typeof args[1] === "string" ? args[1] : "localhost";
    if (!LOOPBACK.test(host)) {
      record("node-socket", host);
      throw new Error(`offline guard: non-loopback socket to ${host}`);
    }
    return connect.apply(this, args);
  };
}

export function installGuard() {
  if (installed) return;
  installed = true;
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (o = {}) => {
    argsUsed = [...(o.args || []), ...LAUNCH_ARGS];
    return guardBrowser(await launch({ ...o, args: argsUsed }));
  };
  installNodeGuard();
}
