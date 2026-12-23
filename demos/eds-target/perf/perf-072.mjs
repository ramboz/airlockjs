// Spec 072-07: performance comparison of the EDS Target demo, airlock+alloy (/index.html?rum=stock) vs direct alloy
// (/direct.html, stock aem-martech, Alloy on the main thread). One fresh headless Chrome per run (cold cache, no
// cookies), driven over raw CDP; runs interleaved (demos/eds-target/perf/perf-072-core.mjs `schedule`).
//
//   node demos/eds-target/perf/perf-072.mjs --mode offline [--runs 5] [--profiles mobile,desktop] [--label dry] [--edge-delay 150]
//   AIRLOCK_PERF_072_LIVE_GRANT=1 AIRLOCK_072_GO_SHA=<head> node demos/eds-target/perf/perf-072.mjs --mode live --runs 25 --label live
//   node demos/eds-target/perf/perf-072.mjs --report rig/out/perf-072/<label> --out docs/delivery/perf-072-07/results
//
// Throttling. Chrome's CDP network and CPU throttling apply to the page's main thread only, not to dedicated workers
// (measured, see slice-07). So the network is shaped for every request by a local CONNECT proxy (RTT added per
// direction, one shared bandwidth bucket per direction), and the CPU slowdown (mobile: 4x) is CDP on the main thread
// only: the Airlock worker runs at native speed. The report states that and bounds it with the worker's CPU time.
//
// Offline mode serves demos/eds-target (run build.mjs first) at https://airlock-perf.test and answers the Adobe and
// OpTel hosts from demos/eds-target/fixtures with a fixed Edge delay; nothing leaves the machine. Live mode loads the
// hosted demo, once. Before any marker, browser or traffic it refuses: without AIRLOCK_PERF_072_LIVE_GRANT=1, unless
// HEAD is AIRLOCK_072_GO_SHA on a clean tree, when the attempt is already spent, or when the plan (2 smoke loads
// included) exceeds 200 loads. It then marks the attempt spent, proxies only the allowlisted hosts (LIVE_HOSTS; the
// proxy answers 403 to the rest), runs one smoke load per arm, and stops on the stop rule (more than 10 failed loads
// in a row, or Edge errors, 207 included, on more than 20% of loads). No URL, header or body is written out in either mode: the
// outputs are numbers and the hero's heading text, leak-checked (plus gitleaks) after every run and report.
import { execFileSync, spawn } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { connect } from "node:net";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, loadavg, tmpdir } from "node:os";
import { brotliCompressSync, constants as zc, gzipSync } from "node:zlib";
import { createHash, createPublicKey } from "node:crypto";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hubArmMismatch, hubFallbackOf, parseVariant, tagArmMismatch, tagEventParity, tagEvents, thirdPartyCounts,
  bootstrapMedianDiff, claimMarker, createStopRule, cumulativeLayoutShift, edgeErrorCount, groupStats, liveRefusals, liveRoute, outputLeakFindings, parseMode, plannedLoads,
  renderChartSvg, schedule, SMOKE_LOADS, smokeOk, spentMarkers, spentReasons, summarizeTrace, totalBlockingTime,
} from "./perf-072-core.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const DEMO = join(ROOT, "demos/eds-target");
// --tree min serves the fully minified mirror (build.mjs .min/): both arms are minified or neither (spec 072-08).
const WARM = process.argv.includes("--warm");
// --encoding br: the site answers brotli (level 6, like gzip level 6) to both arms when the browser accepts it (spec 072-08).
const BROTLI = process.argv.includes("--encoding") && process.argv[process.argv.indexOf("--encoding") + 1] === "br";
const SITE_ROOT = process.argv.includes("--tree") && process.argv[process.argv.indexOf("--tree") + 1] === "min" ? join(DEMO, ".min") : DEMO;
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LIVE_ORIGIN = "https://main--airlock-eds-demo--adobe-rnd.aem.page";
const OFFLINE_HOST = "airlock-perf.test";
// --hub (spec 072-08 S6d) adds the opt-in hub-session arm: the same build and page as `airlock` with ?hubSession=1.
// Spec 072-08 f-4f adds the four-arm comparison (--arms): vanilla (no martech), direct (Alloy alone), launch (a Launch container with the
// same Alloy and tags), and the Airlock arms run with the same third-party tags through connectors (airlock-tags, hub-tags). --returning
// adds a `-returning` copy of every chosen arm (stored consent, a CMP choice already made).
export const ARM_PATHS = {
  vanilla: "/vanilla.html", direct: "/direct.html", launch: "/launch.html",
  airlock: "/index.html?rum=stock", hub: "/index.html?rum=stock&hubSession=1",
  "airlock-tags": "/index.html?rum=stock&tags=1", "hub-tags": "/index.html?rum=stock&hubSession=1&tags=1",
};
export const variantPath = (variant) => {
  const { base, tier, returning } = parseVariant(variant);
  let path = ARM_PATHS[base];
  if (tier && base.endsWith("-tags")) path += `&tier=${tier}`;
  return returning ? `${path}${path.includes("?") ? "&" : "?"}returning=1` : path;
};
// The Launch container the stub serves at /launch-demo.min.js is the tier of the variant being loaded (one load at a time).
let currentTier = "S";

const argList = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1].split(",") : null; };
const chosen = argList("arms") || ["airlock", "direct", ...(process.argv.includes("--hub") ? ["hub"] : [])];
const VARIANTS = Object.fromEntries([...chosen, ...(process.argv.includes("--returning") ? chosen.map((v) => `${v}-returning`) : [])].map((v) => [v, variantPath(v)]));
// A returning visitor has Alloy's consent cookie (general=in) for the demo org before the first request; the page declares storedConsent behind ?returning=1.
// A returning jar as stock Alloy leaves it: the identity cookie next to the consent one (stock clears consent without identity). The identity value is Alloy-shaped but invented: no recorded pair exists for the demo org.
const RETURNING_COOKIES = [
  { name: "kndctr_DEMOPLACEHOLDER000000000_AdobeOrg_identity", value: "CiYxMjM0NTY3ODkwMTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3OFIPCNCtvpyjMRABGAEqBG9yMjA" },
  { name: "kndctr_DEMOPLACEHOLDER000000000_AdobeOrg_consent", value: "general=in" },
  { name: "demo_cmp", value: "all" }, // the consent banner's own stored choice (third-party tag); read by the banner in the arms that run it
];
// One live attempt per slice (072-07's attempt is spent and has its own markers): any of these existing means the owner's grant has been used.
const SPENT_MARKERS = spentMarkers({ root: ROOT, home: homedir() });
const STUB_HOSTS = /(^|\.)adobedc\.net$|(^|\.)demdex\.net$|^ot\.aem\.live$|^rum\.hlx\.page$|^(assets\.adobedtm\.com|www\.googletagmanager\.com|www\.google-analytics\.com|www\.google\.com|www\.googleadservices\.com|connect\.facebook\.net|www\.facebook\.com|static\.heatmap-demo\.example|snap\.licdn\.com|px\.ads\.linkedin\.com|bat\.bing\.com|widget\.chat-demo\.example|analytics\.video-demo\.example|cmp\.consent-demo\.example)$/;
// Hosts whose static files live in fixtures/third-party/<host>/ (vendor script stubs, the built Launch container, the banner config); every other request to them is a beacon and gets a 204.
const THIRD_PARTY_HOSTS = new Set(["assets.adobedtm.com", "www.googletagmanager.com", "connect.facebook.net", "static.heatmap-demo.example", "cmp.consent-demo.example", "www.google-analytics.com", "www.google.com", "www.googleadservices.com", "www.facebook.com", "snap.licdn.com", "px.ads.linkedin.com", "bat.bing.com", "widget.chat-demo.example", "analytics.video-demo.example"]);

// Lighthouse's mobile (moto g power, slow 4G) and desktop constants, as packet-level shaping.
export const PROFILES = {
  mobile: {
    cpu: 4, rttMs: 150, downKbps: 1638.4, upKbps: 675,
    viewport: { width: 412, height: 823, deviceScaleFactor: 1.75, mobile: true },
    ua: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36",
    clickAtMs: 1500, capMs: 45000,
  },
  desktop: {
    cpu: 1, rttMs: 40, downKbps: 10240, upKbps: 10240,
    viewport: { width: 1350, height: 940, deviceScaleFactor: 1, mobile: false },
    ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
    clickAtMs: 1000, capMs: 25000,
  },
};

export const METRICS = ["ixDurationMs", "ixClickDurationMs", "ixInputDelayMs", "ixProcessingMs", "ixLongTaskCount", "ixLongTaskMs", "ixScriptMs", "ixTaskMs", "lcp", "fcp", "tbt", "longTaskCount", "longTaskMs", "inpProxy", "eventTimingMax", "cls", "heroPersonalized", "heroShown",
  "mainJsBytes", "workerJsBytes", "jsBeforeInteract", "mainJsBeforeInteract", "interactSentMs", "requests", "edgeInteractMs", "consentToInteractMs", "heroWorkerBound", "mainBusyMs", "mainCpuMs", "mainBusyToHeroMs", "workerBusyToHeroMs", "workerCpuMs", "workerCpuToHeroMs", "mainParseCompileMs", "mainScriptEvalMs", "workerBusyMs", "workerParseCompileMs", "workerScriptEvalMs"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------------- shaping proxy

/** A CONNECT-only proxy that adds rttMs/2 per direction and shares one bandwidth bucket per direction. */
export function startShapingProxy({ rttMs, downKbps, upKbps, route }) {
  const oneWay = rttMs / 2;
  const lanes = { down: { next: 0, bpms: (downKbps * 1024) / 8 / 1000 }, up: { next: 0, bpms: (upKbps * 1024) / 8 / 1000 } };
  const shape = (lane, chunk, write) => {
    const now = performance.now();
    const depart = Math.max(now, lane.next) + chunk.length / lane.bpms;
    lane.next = depart;
    setTimeout(() => write(chunk), Math.max(0, depart + oneWay - now));
    return depart + oneWay;
  };
  const server = createHttpServer((req, res) => { res.writeHead(405); res.end(); });
  // Node stops tracking a socket once it becomes a CONNECT tunnel, so closeAllConnections() cannot reach it.
  const tunnels = new Set();
  let refused = 0;
  server.on("clientError", (_e, sock) => sock.destroy());
  server.on("connect", (req, client, head) => {
    client.on("error", () => {});
    const [host, port] = req.url.split(":");
    const target = route(host, Number(port) || 443);
    if (!target) { refused += 1; client.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
    const upstream = connect(target.port, target.host);
    let open = true;
    const close = () => { if (!open) return; open = false; tunnels.delete(close); client.destroy(); upstream.destroy(); };
    tunnels.add(close);
    upstream.on("error", close);
    client.on("error", close);
    // A FIN is forwarded only after every shaped chunk already queued in that direction has been delivered.
    const lastAt = { up: 0, down: 0 };
    const ended = { up: false, down: false };
    const half = (dir, sock) => {
      setTimeout(() => {
        if (!open) return;
        ended[dir] = true;
        sock.end();
        // A peer that never answers the FIN must not hold the tunnel open.
        setTimeout(close, ended.up && ended.down ? 50 : 5000);
      }, Math.max(0, lastAt[dir] - performance.now()) + 1);
    };
    upstream.on("connect", () => {
      // The handshake costs one RTT, as a TCP connect over the shaped link would.
      setTimeout(() => {
        if (!open) return;
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head && head.length) lastAt.up = shape(lanes.up, head, (c) => open && upstream.write(c));
        client.on("data", (c) => { lastAt.up = shape(lanes.up, c, (x) => open && upstream.write(x)); });
        upstream.on("data", (c) => { lastAt.down = shape(lanes.down, c, (x) => open && client.write(x)); });
        client.on("end", () => half("up", upstream));
        upstream.on("end", () => half("down", client));
      }, rttMs);
    });
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ port: server.address().port, refused: () => refused, close: () => new Promise((c) => { for (const t of [...tunnels]) t(); server.closeAllConnections?.(); server.close(() => c()); }) })));
}

// ------------------------------------------------------------------------------------------------ offline servers

function selfSignedCert(dir) {
  const key = join(dir, "key.pem");
  const cert = join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=airlock-perf.test",
    "-addext", `subjectAltName=DNS:airlock-perf.test,DNS:edge.adobedc.net,DNS:adobedc.demdex.net,DNS:ot.aem.live,DNS:rum.hlx.page,${[...THIRD_PARTY_HOSTS].map((h) => `DNS:${h}`).join(",")}`], { stdio: "ignore" });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };

// A dedicated worker's own script reports headers only (about 253 B) in loadingFinished, so offline it is counted at the size the server sent.
const workerScriptBytes = (path) => {
  const file = join(SITE_ROOT, path);
  return file.startsWith(SITE_ROOT) && existsSync(file) ? gzipCache(file, BROTLI).length : 0;
};

const gzipped = new Map();
const gzipCache = (file, br) => {
  const key = `${br ? "br" : "gz"}:${file}`;
  if (!gzipped.has(key)) gzipped.set(key, br ? brotliCompressSync(readFileSync(file), { params: { [zc.BROTLI_PARAM_QUALITY]: 6 } }) : gzipSync(readFileSync(file), { level: 6 }));
  return gzipped.get(key);
};

export async function startOfflineServers({ edgeDelayMs }) {
  const dir = mkdtempSync(join(tmpdir(), "perf072-tls-"));
  const tls = selfSignedCert(dir);
  const site = createHttpsServer(tls, (req, res) => {
    const path = decodeURIComponent(new URL(req.url, "https://x").pathname);
    const file = join(SITE_ROOT, path === "/" ? "/index.html" : path);
    if (!file.startsWith(SITE_ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    // gzip like the hosted CDN (aem.page answers gzip for these types), so transfer sizes match the live site.
    const type = TYPES[extname(file)] || "application/octet-stream";
    const accept = req.headers["accept-encoding"] || "";
    const br = !!TYPES[extname(file)] && BROTLI && /\bbr\b/.test(accept);
    const gz = !br && !!TYPES[extname(file)] && /\bgzip\b/.test(accept);
    const body = br || gz ? gzipCache(file, br) : readFileSync(file);
    res.writeHead(200, { "content-type": type, "cache-control": "max-age=60, must-revalidate", ...(br || gz ? { "content-encoding": br ? "br" : "gzip", vary: "accept-encoding" } : {}) });
    res.end(body);
  });
  const fixture = (n) => { const { _comment, ...rest } = JSON.parse(readFileSync(join(DEMO, `fixtures/${n}.json`), "utf8")); return JSON.stringify(rest); };
  const stub = createHttpsServer(tls, (req, res) => {
    const cors = { "access-control-allow-origin": req.headers.origin || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" };
    const url = new URL(req.url, "https://x");
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    const host = (req.headers.host || "").split(":")[0];
    if (THIRD_PARTY_HOSTS.has(host)) {
      const pathname = host === "assets.adobedtm.com" && url.pathname === "/launch-demo.min.js" && currentTier !== "S" ? `/launch-demo-${currentTier}.min.js` : url.pathname;
      const file = join(DEMO, "fixtures/third-party", host, pathname);
      req.resume();
      if (req.method === "GET" && file.startsWith(join(DEMO, "fixtures/third-party")) && existsSync(file) && statSync(file).isFile()) {
        const type = TYPES[extname(file)] || "application/octet-stream";
        const gz = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
        res.writeHead(200, { ...cors, "content-type": type, ...(gz ? { "content-encoding": "gzip", vary: "accept-encoding" } : {}) });
        res.end(gz ? gzipCache(file, false) : readFileSync(file));
      } else { res.writeHead(204, cors); res.end(); } // a vendor beacon (collect, conversion, pixel)
      return;
    }
    if (req.method === "GET" && /rum-enhancer|\.rum\//.test(url.pathname)) {
      res.writeHead(200, { ...cors, "content-type": "text/javascript" }); res.end(readFileSync(join(DEMO, "fixtures/rum-enhancer-stub.js"))); return;
    }
    if (req.method !== "POST" || !/^\/ee\//.test(url.pathname)) { req.resume(); res.writeHead(204, cors); res.end(); return; }
    req.resume();
    const body = url.pathname.includes("set-consent") ? fixture("set-consent") : fixture("interact-offers-recorded-shape");
    setTimeout(() => { res.writeHead(200, { ...cors, "content-type": "application/json" }); res.end(body); }, edgeDelayMs);
  });
  for (const s of [site, stub]) { s.on("clientError", (_e, sock) => sock.destroy()); s.on("tlsClientError", () => {}); }
  await Promise.all([site, stub].map((s) => new Promise((r) => s.listen(0, "127.0.0.1", r))));
  return {
    origin: `https://${OFFLINE_HOST}`,
    spki: createHash("sha256").update(createPublicKey(tls.cert).export({ type: "spki", format: "der" })).digest("base64"),
    route: (host) => {
      if (host === OFFLINE_HOST) return { host: "127.0.0.1", port: site.address().port };
      if (STUB_HOSTS.test(host)) return { host: "127.0.0.1", port: stub.address().port };
      return null; // nothing else leaves the machine
    },
    close: async () => { await Promise.all([site, stub].map((s) => new Promise((r) => { s.closeAllConnections?.(); s.close(() => r()); }))); rmSync(dir, { recursive: true, force: true }); },
  };
}

// ------------------------------------------------------------------------------------------------------- raw CDP

async function launchChrome(args) {
  const dir = mkdtempSync(join(tmpdir(), "perf072-chrome-"));
  const proc = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-extensions", "--disable-quic", "--mute-audio", ...args, "about:blank"],
  { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((res, rej) => {
    let buf = "";
    const t = setTimeout(() => rej(new Error("Chrome did not start")), 20000);
    proc.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]); } });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (p) (m.error ? p.rej(new Error(`${p.method}: ${m.error.message}`)) : p.res(m.result)); } else for (const l of listeners) l(m);
  });
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej, method }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  return {
    send,
    on: (l) => { listeners.add(l); return () => listeners.delete(l); },
    close: async () => { try { ws.close(); } catch { /* closed */ } proc.kill("SIGKILL"); await sleep(200); rmSync(dir, { recursive: true, force: true }); },
  };
}

// Installed before any page script. Times are performance.now() (ms from the navigation's time origin).
const PROBE = `(() => {
  const P = window.__perf = { lcp: null, lcpEl: null, fcp: null, shifts: [], longTasks: [], events: [], click: null, clickLatency: null, heroFilled: null, heroShown: null, heroPersonalized: null, ixStart: null, ix: [] };
  try { const W = window.Worker; window.Worker = function (...a) { P.workerCreated = performance.now(); return new W(...a); }; window.Worker.prototype = W.prototype; } catch (e) {}
  const obs = (type, cb, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(cb)).observe({ type, buffered: true, ...extra }); } catch (e) {} };
  obs('largest-contentful-paint', (e) => { P.lcp = e.renderTime || e.startTime; P.lcpEl = e.element ? (e.element.tagName + (e.element.id ? '#' + e.element.id : '')) : null; });
  obs('paint', (e) => { if (e.name === 'first-contentful-paint') P.fcp = e.startTime; });
  obs('layout-shift', (e) => P.shifts.push({ start: e.startTime, value: e.value, hadRecentInput: e.hadRecentInput }));
  obs('longtask', (e) => P.longTasks.push({ start: e.startTime, duration: e.duration }));
  obs('event', (e) => { if (e.interactionId) P.events.push({ name: e.name, start: e.startTime, duration: e.duration }); }, { durationThreshold: 16 });
  obs('event', (e) => { if (P.ixStart !== null && e.startTime >= P.ixStart) P.ix.push({ name: e.name, start: e.startTime, duration: e.duration, processingStart: e.processingStart, processingEnd: e.processingEnd }); }, { durationThreshold: 16 });
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('a')) e.preventDefault();
    const ts = e.timeStamp;
    P.click = ts;
    requestAnimationFrame(() => setTimeout(() => { P.clickLatency = performance.now() - ts; }, 0));
  }, true);
  const check = () => {
    const hero = document.querySelector('main .hero');
    if (!hero) return;
    const t = performance.now();
    const filled = hero.getAttribute('data-airlock-filled') === '1';
    const shown = hero.style.visibility !== 'hidden' && document.body && document.body.classList.contains('appear');
    if (filled && P.heroFilled === null) P.heroFilled = t;
    if (shown && P.heroShown === null) P.heroShown = t;
    if (filled && shown && P.heroPersonalized === null) P.heroPersonalized = t;
  };
  new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'data-airlock-filled'] });
})();`;

const TRACE_CATEGORIES = ["-*", "devtools.timeline", "disabled-by-default-devtools.timeline", "v8", "v8.execute", "disabled-by-default-v8.compile", "toplevel", "loading", "__metadata"].join(",");

async function readStream(cdp, handle) {
  let out = "";
  for (;;) {
    const r = await cdp.send("IO.read", { handle, size: 1 << 20 });
    out += r.base64Encoded ? Buffer.from(r.data, "base64").toString("utf8") : r.data;
    if (r.eof) break;
  }
  await cdp.send("IO.close", { handle });
  const parsed = JSON.parse(out);
  return Array.isArray(parsed) ? parsed : parsed.traceEvents;
}

// f-4g: a scripted post-load interaction, run after the trace has ended so the whole-load metrics stay comparable to f-4f. A trusted click on the tracked
// CTA (the Launch lead rules and the Airlock connectors both listen for it), then a wheel scroll. The INP proxy is Event Timing: duration, input delay
// (processingStart - startTime) and processing (processingEnd - processingStart); long tasks and main-thread script/task time are read around it.
async function postLoadInteraction(cdp, page, prof) {
  const evalv = async (expression) => (await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, page)).result.value;
  await cdp.send("Performance.enable", {}, page);
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics", {}, page)).metrics.map((m) => [m.name, m.value]));
  // Room below the page so the CTA can scroll clear of the consent banner (same in every arm).
  const rect = await evalv(`(() => { const a = document.querySelector('main a.cta'); if (!a) return null; document.body.style.paddingBottom = '900px'; a.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!rect) return { ixMissing: true };
  await sleep(300);
  const hit = await evalv(`(() => { const e = document.elementFromPoint(${rect.x}, ${rect.y}); return e ? (e.closest('a.cta') ? 'cta' : e.tagName + '.' + e.className) : null; })()`);
  if (process.env.PERF072_DEBUG) console.error('  ix hit', hit, JSON.stringify(rect), prof.viewport.width);
  const before = await metrics();
  const lt0 = await evalv("window.__perf.longTasks.length");
  await evalv("window.__perf.ixStart = performance.now(); true");
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await cdp.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: type === "mouseMoved" ? 0 : 1 }, page);
  await sleep(600);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: prof.viewport.width / 2, y: prof.viewport.height / 2, deltaX: 0, deltaY: 1500 }, page);
  await sleep(1500);
  const after = await metrics();
  const r = JSON.parse(await evalv("JSON.stringify({ ix: window.__perf.ix, lt: window.__perf.longTasks.slice(" + lt0 + ") })"));
  const clicks = r.ix.filter((e) => e.name === "click" || e.name === "pointerup" || e.name === "mouseup");
  // Event Timing reports only events of 16 ms or more; a click with none above that is recorded as 0 ("under 16 ms"), not dropped.
  const worst = (xs, f) => (xs.length ? Math.max(...xs.map(f)) : 0);
  return {
    ixEvents: r.ix.length, ixDurationMs: worst(r.ix, (e) => e.duration), ixClickDurationMs: worst(clicks, (e) => e.duration),
    ixInputDelayMs: worst(r.ix, (e) => e.processingStart - e.start), ixProcessingMs: worst(r.ix, (e) => e.processingEnd - e.processingStart),
    ixLongTaskCount: r.lt.length, ixLongTaskMs: r.lt.reduce((s, t) => s + t.duration, 0),
    ixScriptMs: Math.round(1000 * ((after.ScriptDuration || 0) - (before.ScriptDuration || 0))), ixTaskMs: Math.round(1000 * ((after.TaskDuration || 0) - (before.TaskDuration || 0))),
  };
}

/** One cold load of one variant under one profile. Returns a metrics row with no URL in it. */
export async function runOnce({ origin, variant, profile, proxyPort, offline, spki }) {
  const prof = PROFILES[profile];
  currentTier = parseVariant(variant).tier || "S";
  const cdp = await launchChrome([`--proxy-server=http://127.0.0.1:${proxyPort}`, "--proxy-bypass-list=<-loopback>", `--user-agent=${prof.ua}`,
    `--window-size=${prof.viewport.width},${prof.viewport.height}`, ...(offline ? [spki ? `--ignore-certificate-errors-spki-list=${spki}` : "--ignore-certificate-errors"] : [])]);
  try {
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId: page } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const sessions = new Map([[page, "page"]]);
    const reqs = new Map();
    const pageErrors = [];
    cdp.on(async (m) => {
      if (m.method === "Target.attachedToTarget") {
        const s = m.params.sessionId;
        sessions.set(s, m.params.targetInfo.type === "worker" ? "worker" : m.params.targetInfo.type);
        try { await cdp.send("Network.enable", {}, s); } catch { /* not every target has Network */ }
        await cdp.send("Runtime.runIfWaitingForDebugger", {}, s).catch(() => {});
        return;
      }
      const who = sessions.get(m.sessionId);
      if (!who) return;
      if (m.method === "Network.requestWillBeSent" && !m.params.request.url.startsWith("data:")) {
        const u = new URL(m.params.request.url);
        reqs.set(`${m.sessionId}:${m.params.requestId}`, {
          path: u.pathname, query: u.search, host: u.hostname, who, type: m.params.type, start: m.params.timestamp, js: /\.m?js$/.test(u.pathname) || m.params.type === "Script",
          workerScript: /\.worker\.js$/.test(u.pathname), interact: /\/ee\/(.*\/)?v1\/interact$/.test(u.pathname),
          edge: /(^|\.)adobedc\.net$|(^|\.)demdex\.net$/.test(u.hostname),
        });
      } else if (m.method === "Network.responseReceived") {
        const r = reqs.get(`${m.sessionId}:${m.params.requestId}`) || [...reqs.entries()].find(([k, v]) => k.endsWith(`:${m.params.requestId}`) && v.status === undefined)?.[1];
        if (r) { r.status = m.params.response.status; r.cached = !!(m.params.response.fromDiskCache || m.params.response.fromPrefetchCache || m.params.response.fromServiceWorker); }
      } else if (m.method === "Network.loadingFinished" || m.method === "Network.loadingFailed") {
        // A worker's own script is requested by the page session but may finish on the worker's session.
        const r = reqs.get(`${m.sessionId}:${m.params.requestId}`) || [...reqs.entries()].find(([k, v]) => k.endsWith(`:${m.params.requestId}`) && v.end === undefined)?.[1];
        if (r) { r.end = m.params.timestamp; r.bytes = r.workerScript && offline ? workerScriptBytes(r.path) : m.params.encodedDataLength || 0; r.failed = m.method === "Network.loadingFailed"; }
      } else if (m.method === "Runtime.exceptionThrown" && who === "page") { pageErrors.push("exception"); if (process.env.PERF072_DEBUG) console.error("  exception:", JSON.stringify(m.params.exceptionDetails).slice(0, 400)); }
    });
    await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, page);
    await cdp.send("Page.enable", {}, page);
    await cdp.send("Network.enable", {}, page);
    await cdp.send("Runtime.enable", {}, page);
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: PROBE }, page);
    await cdp.send("Emulation.setDeviceMetricsOverride", prof.viewport, page);
    if (prof.viewport.mobile) await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, page);
    if (prof.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu }, page);

    if (/-returning$/.test(variant)) for (const c of RETURNING_COOKIES) await cdp.send("Network.setCookie", { ...c, url: origin }, page);
    if (WARM) {
      // Warm pass (072-08): one priming load fills the HTTP cache and cookies, then the measured load is a repeat visit.
      await cdp.send("Page.navigate", { url: `${origin}${variantPath(variant)}` }, page);
      const w0 = Date.now();
      while (Date.now() - w0 < prof.capMs) {
        await sleep(250);
        const r = await cdp.send("Runtime.evaluate", { expression: "!!(window.__demo && window.__demo.done)", returnByValue: true }, page).catch(() => null);
        if (r && r.result && r.result.value) break;
      }
      await sleep(300);
      reqs.clear();
      pageErrors.length = 0;
    }
    const traceDone = new Promise((r) => { const off = cdp.on((m) => { if (m.method === "Tracing.tracingComplete") { off(); r(m.params.stream); } }); });
    await cdp.send("Tracing.start", { categories: TRACE_CATEGORIES, transferMode: "ReturnAsStream" });
    const t0 = Date.now();
    await cdp.send("Page.navigate", { url: `${origin}${variantPath(variant)}` }, page);

    // The INP proxy: one trusted click on the page body once the personalized hero has painted (an LCP entry at or
    // after the hero's reveal) and not before clickAtMs. Earlier would end LCP reporting, which stops at the first
    // input. If that never happens, the click goes at half the cap.
    let clickFallback = true;
    const clickAt = (async () => {
      for (;;) {
        await sleep(100);
        if (Date.now() - t0 > prof.capMs / 2) break;
        if (Date.now() - t0 < prof.clickAtMs) continue;
        // Ready once the hero that will stay on screen has painted: the personalized one, or (no fill by the end of the
        // martech phases) the control revealed by the backstop.
        const r = await cdp.send("Runtime.evaluate", { expression: `(() => { const P = window.__perf; if (!P || P.lcp === null) return false;
          if (P.heroPersonalized !== null) return P.lcp >= P.heroPersonalized;
          return !!(window.__demo && window.__demo.done) && P.heroFilled === null && P.heroShown !== null && P.lcp >= P.heroShown; })()`, returnByValue: true }, page).catch(() => null);
        if (r && r.result && r.result.value === true) { clickFallback = false; break; }
      }
      await sleep(150);
      const x = Math.round(prof.viewport.width / 2);
      const y = Math.round(prof.viewport.height * 0.45);
      for (const type of ["mousePressed", "mouseReleased"]) await cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }, page);
    })();

    let done = false;
    while (Date.now() - t0 < prof.capMs) {
      await sleep(250);
      const r = await cdp.send("Runtime.evaluate", { expression: "!!(window.__demo && window.__demo.done)", returnByValue: true }, page).catch(() => null);
      if (r && r.result && r.result.value) { done = true; break; }
    }
    await clickAt;
    await sleep(4000); // martechDelayed fires 3 s after loadDelayed
    const probe = (await cdp.send("Runtime.evaluate", {
      expression: `JSON.stringify({ p: window.__perf, navStart: performance.timeOrigin, demo: { failed: window.__demo && window.__demo.martechFailed || null, events: window.__demo && window.__demo.events || [] }, h1: (document.querySelector('main .hero h1') || {}).textContent || null, filledOffer: !!document.querySelector('main .offer[data-airlock-filled="1"]'), alloyOnMain: typeof window.alloy === 'function', satellite: typeof window._satellite === 'object', tagsFailed: (window.__demo && window.__demo.tagsFailed) || null, hubSession: window.__airlockHubSession === true, hubFallback: window.__airlockHubFallback || null, earlyFallback: window.__airlockEarlyFallback || null, earlyAdopted: window.__airlockEarlyAdopted === true, end: performance.now() })`,
      returnByValue: true,
    }, page)).result.value;
    await cdp.send("Tracing.end");
    const traceEvents = await readStream(cdp, await traceDone);
    const ix = await postLoadInteraction(cdp, page, prof);
    if (process.env.PERF072_DUMP_TRACE && offline) writeFileSync(process.env.PERF072_DUMP_TRACE, JSON.stringify(traceEvents));
    const { p, demo, h1, filledOffer, alloyOnMain, satellite, tagsFailed, hubSession, earlyFallback, earlyAdopted, hubFallback: hubFallbackRaw } = JSON.parse(probe);
    const hubFallback = hubFallbackOf({ hubSession, hubFallback: hubFallbackRaw, earlyFallback, earlyAdopted });
    const documentUrl = `${origin}${variantPath(variant)}`;
    const trace = summarizeTrace(traceEvents, { documentUrl });
    const toHero = p.heroPersonalized === null ? null : summarizeTrace(traceEvents, { documentUrl, endTs: trace.navStartTs + p.heroPersonalized * 1000 });
    const all = [...reqs.values()];
    const tp = thirdPartyCounts(all);
    const tagMismatch = tagArmMismatch(variant, { tp, satellite, tagsFailed });
    if (process.env.PERF072_DEBUG) for (const r of all) console.error(`  ${variant} ${r.who} ${r.type} ${r.path} ${r.bytes} ${Math.round(((r.end || r.start) - r.start) * 1000)}ms @${Math.round((r.start - all[0].start) * 1000)}`);
    const jsBytes = (pred) => all.filter((r) => r.js && pred(r)).reduce((s, r) => s + (r.bytes || 0), 0);
    // E1 (072-08), offline only: a navigation-relative timeline of every fetch and mark, in ms. Paths are the demo's own.
    const timeline = !offline ? undefined : (() => {
      const t0r = all.find((r) => r.type === "Document") || all[0];
      const rel = (x) => Math.round((x - t0r.start) * 1000);
      const kind = (r) => (r.edge ? (r.interact ? "edge:interact" : /set-consent/.test(r.path) ? "edge:consent" : "edge:other") : r.path.split("/").pop() || r.path);
      const rows = all.filter((r) => r.end !== undefined).map((r) => ({ what: `${r.who}:${kind(r)}`, start: rel(r.start), end: rel(r.end), bytes: r.bytes, ...(r.cached ? { cached: true } : {}) }));
      const marks = [["worker-created", p.workerCreated], ["hero-filled", p.heroFilled], ["hero-personalized", p.heroPersonalized], ["lcp", p.lcp], ["fcp", p.fcp], ...demo.events.map((e) => [`mark:${e.name}`, e.t])]
        .filter(([, v]) => typeof v === "number").map(([what, v]) => ({ what, at: Math.round(v) }));
      return { requests: rows.sort((a, b) => a.start - b.start), marks: marks.sort((a, b) => a.at - b.at) };
    })();
    const interact = all.filter((r) => r.interact && r.end).sort((a, b) => a.start - b.start)[0];
    // S6d: JS bytes (encoded) that finished before the Alloy interact was sent, and when it was sent (ms from the document request).
    const docReq = all.find((r) => r.type === "Document") || all[0];
    const sent = all.filter((r) => r.interact).sort((a, b) => a.start - b.start)[0];
    const beforeInteract = (pred) => (sent && docReq ? all.filter((r) => r.js && pred(r) && r.end !== undefined && r.end <= sent.start).reduce((s, r) => s + (r.bytes || 0), 0) : null);
    const eventMax = p.events.length ? Math.max(...p.events.map((e) => e.duration)) : null;
    return {
      profile, variant, done: done && !hubArmMismatch(variant, hubSession, hubFallback) && !tagMismatch, failed: !!demo.failed || hubArmMismatch(variant, hubSession, hubFallback) || !!tagMismatch,
      ...(hubArmMismatch(variant, hubSession, hubFallback) ? { error: `hub arm mismatch (session=${hubSession}, fallback=${hubFallback})` } : tagMismatch ? { error: tagMismatch } : {}), pageErrors: pageErrors.length,
      tp,
      hubSession, hubFallback,
      interactSentMs: sent && docReq ? Math.round((sent.start - docReq.start) * 1000) : null,
      // The demo supplies consent in init (a visitor who already accepted): the time from that mark to the interact leaving, both ms from navigation start.
      consentToInteractMs: sent && docReq && demo.events.find((e) => /:init$/.test(e.name)) ? Math.round((sent.start - docReq.start) * 1000 - demo.events.find((e) => /:init$/.test(e.name)).t) : null,
      // jsBeforeInteract is the shared-link total (main + worker script bodies); the two below split it.
      jsBeforeInteract: beforeInteract(() => true), mainJsBeforeInteract: beforeInteract((r) => r.who === "page" && !r.workerScript), workerJsBeforeInteract: beforeInteract((r) => r.who === "worker" || r.workerScript),
      arm: (h1 || "").trim().slice(0, 60), filledOffer, alloyOnMain,
      lcp: p.lcp, lcpEl: p.lcpEl, fcp: p.fcp, cls: cumulativeLayoutShift(p.shifts),
      tbt: totalBlockingTime(p.longTasks, p.fcp), longTaskCount: p.longTasks.length, longTaskMs: p.longTasks.reduce((s, t) => s + t.duration, 0),
      // A fallback click (hero never ready by capMs/2) lands on an idle page: kept raw, not counted as the INP proxy.
      click: p.click, clickFallback, inpProxy: clickFallback ? null : p.clickLatency, clickLatencyRaw: p.clickLatency, eventTimingMax: clickFallback ? null : eventMax,
      heroFilled: p.heroFilled, heroShown: p.heroShown, heroPersonalized: p.heroPersonalized, heroTimedOut: p.heroPersonalized === null,
      mainJsBytes: jsBytes((r) => r.who === "page" && !r.workerScript), workerJsBytes: jsBytes((r) => r.who === "worker" || r.workerScript),
      requests: all.length, failedRequests: all.filter((r) => r.failed).length,
      // Edge calls that failed, answered 207 (an upstream failed) or >= 400 (collect's 204 is success); feeds the stop rule.
      edgeErrors: edgeErrorCount(all),
      edgeInteractMs: interact ? (interact.end - interact.start) * 1000 : null,
      mainBusyMs: trace.main.busyMs, mainParseCompileMs: trace.main.parseCompileMs, mainScriptEvalMs: trace.main.scriptEvalMs,
      mainBusyToHeroMs: toHero && toHero.main.busyMs, workerBusyToHeroMs: toHero && toHero.worker.busyMs,
      mainCpuMs: trace.main.cpuMs, workerCpuMs: trace.worker.cpuMs, workerCpuToHeroMs: toHero && toHero.worker.cpuMs,
      heroWorkerBound: p.heroPersonalized === null || !toHero ? null : p.heroPersonalized + (PROFILES[profile].cpu - 1) * toHero.worker.cpuMs,
      workerBusyMs: trace.worker.busyMs, workerParseCompileMs: trace.worker.parseCompileMs, workerScriptEvalMs: trace.worker.scriptEvalMs,
      ...ix, tagEvents: tagEvents(all),
      events: demo.events.map((e) => ({ name: e.name, t: Math.round(e.t) })),
      ...(timeline ? { timeline } : {}),
    };
  } finally {
    await cdp.close();
  }
}

// ------------------------------------------------------------------------------------------------------- report

const KEY = [
  { key: "lcp", label: "LCP (ms)" }, { key: "heroShown", label: "Hero visible, any arm (ms)" }, { key: "heroPersonalized", label: "Personalized hero visible, filled loads (ms)" },
  { key: "tbt", label: "TBT (ms)" }, { key: "inpProxy", label: "Click to next frame (ms)" },
];
const fmt = (v, m) => (v === null || v === undefined ? "n/a" : m === "cls" ? v.toFixed(3) : /Bytes$/.test(m) ? `${(v / 1024).toFixed(1)} KiB` : Math.round(v));

const HEADLINE = ["heroShown", "lcp", "tbt", "longTaskCount", "mainScriptEvalMs", "mainBusyMs", "jsBeforeInteract", "interactSentMs", "consentToInteractMs", "ixDurationMs", "ixInputDelayMs", "ixProcessingMs", "ixScriptMs", "ixLongTaskMs"];
// Per tier and visitor kind: each tag arm against the Launch arm of the same tier, and the hub against flag-off Airlock. Reference arms (direct, vanilla) only against the S Launch.
function headlineTable(ok, profiles, variants) {
  const rows = [];
  const diff = (prof, ref, arm) => HEADLINE.map((m) => {
    const d = bootstrapMedianDiff(ok.filter((r) => r.profile === prof && r.variant === ref).map((r) => r[m]), ok.filter((r) => r.profile === prof && r.variant === arm).map((r) => r[m]));
    return d ? `${fmt(d.diff, m)} [${fmt(d.lo, m)}, ${fmt(d.hi, m)}]` : "n/a";
  });
  for (const returning of ["", "-returning"]) {
    const pairs = [];
    for (const t of ["S", "M", "L"]) {
      for (const [arm, ref] of [["hub-tags", "launch"], ["airlock-tags", "launch"], ["hub-tags", "airlock-tags"]]) pairs.push([`${arm}@${t}${returning}`, `${ref}@${t}${returning}`]);
    }
    for (const arm of ["direct", "vanilla"]) pairs.push([`${arm}${returning}`, `launch@S${returning}`]);
    for (const [arm, ref] of pairs) {
      if (!variants.includes(ref) || !variants.includes(arm)) continue;
      for (const prof of profiles) rows.push(`| ${arm} vs ${ref} | ${prof} | ${diff(prof, ref, arm).join(" | ")} |`);
    }
  }
  if (!rows.length) return "";
  return [`| comparison | profile | ${HEADLINE.join(" | ")} |`, `|---|---|${HEADLINE.map(() => "---|").join("")}`, ...rows].join("\n");
}

export function buildReport(rows, { label, profiles, variants }) {
  const ok = rows.filter((r) => r.done && !r.failed);
  const stats = groupStats(ok, METRICS);
  const armStats = groupStats(ok, ["lcp", "heroPersonalized", "tbt", "inpProxy"], { byArm: true });
  const lines = [`| profile | metric | ${variants.map((v) => `${v} median (p25-p75) [n]`).join(" | ")} | direct - airlock median, 95% CI (needs the airlock and direct arms) |`, `|---|---|${variants.map(() => "---|").join("")}---|`];
  for (const prof of profiles) {
    for (const m of METRICS) {
      const cells = variants.map((v) => { const d = stats[`${prof}|${v}`] && stats[`${prof}|${v}`][m]; return d && d.n ? `${fmt(d.median, m)} (${fmt(d.p25, m)}-${fmt(d.p75, m)}) [${d.n}]` : "n/a"; });
      const diff = bootstrapMedianDiff(ok.filter((r) => r.profile === prof && r.variant === "airlock").map((r) => r[m]), ok.filter((r) => r.profile === prof && r.variant === "direct").map((r) => r[m]));
      lines.push(`| ${prof} | ${m} | ${cells.join(" | ")} | ${diff ? `${fmt(diff.diff, m)} [${fmt(diff.lo, m)}, ${fmt(diff.hi, m)}]` : "n/a"} |`);
    }
  }
  const armLines = ["| profile | variant | hero arm | n | LCP median | personalized hero median | TBT median | click-to-frame median |", "|---|---|---|---|---|---|---|---|"];
  for (const [key, s] of Object.entries(armStats).sort()) {
    const [prof, v, arm] = key.split("|");
    armLines.push(`| ${prof} | ${v} | ${arm || "(none)"} | ${s.n} | ${fmt(s.lcp.median)} | ${fmt(s.heroPersonalized.median)} | ${fmt(s.tbt.median)} | ${fmt(s.inpProxy.median)} |`);
  }
  // Loads with no personalized hero are not dropped silently: heroPersonalized is conditional on a fill, so the fill
  // rate sits next to it, and heroShown (any hero visible, personalized or the control after the backstop) covers all.
  const fill = {};
  const fillLines = ["| profile | variant | loads | personalized hero | no fill (control at backstop) | fallback clicks |", "|---|---|---|---|---|---|"];
  for (const prof of profiles) {
    for (const v of variants) {
      const rs = ok.filter((r) => r.profile === prof && r.variant === v);
      const filled = rs.filter((r) => r.heroPersonalized !== null && r.heroPersonalized !== undefined).length;
      const fallback = rs.filter((r) => r.clickFallback).length;
      fill[`${prof}|${v}`] = { n: rs.length, filled, fallback };
      fillLines.push(`| ${prof} | ${v} | ${rs.length} | ${filled} (${rs.length ? Math.round((100 * filled) / rs.length) : 0}%) | ${rs.length - filled} | ${fallback} |`);
    }
  }
  const headline = headlineTable(ok, profiles, variants);
  const svg = renderChartSvg(stats, { metrics: KEY, profiles, variants, title: `EDS Target demo: airlock vs direct alloy (${label}, cold loads)` });
  const excluded = rows.length - ok.length;
  const markdown = `${headline ? `Headline, tag arms against the Launch arm (median of the arm minus median of launch, 95% bootstrap CI; negative is better for the arm):\n\n${headline}\n\n` : ""}${lines.join("\n")}\n\nHero fill rate (personalized-hero rows above are conditional on a fill):\n\n${fillLines.join("\n")}\n\nBy hero arm:\n\n${armLines.join("\n")}\n\nExcluded runs (not done or martech failed): ${excluded}\n`;
  return { stats, armStats, fill, table: lines.join("\n"), armTable: armLines.join("\n"), fillTable: fillLines.join("\n"), markdown, svg, excluded };
}

// --------------------------------------------------------------------------------------------------------- main

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v === undefined || v.startsWith("--") ? dflt : v;
}

async function main() {
  const reportDir = arg("report");
  if (reportDir) {
    const rows = readFileSync(join(reportDir, "runs.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const meta = JSON.parse(readFileSync(join(reportDir, "meta.json"), "utf8"));
    const out = arg("out", reportDir);
    // Written to a staging directory and scanned first: a failing scan must not leave files in a tracked --out.
    const stage = mkdtempSync(join(tmpdir(), "perf072-report-"));
    const r = buildReport(rows, meta);
    writeFileSync(join(stage, "chart.svg"), r.svg);
    writeFileSync(join(stage, "tables.md"), r.markdown);
    writeFileSync(join(stage, "summary.json"), JSON.stringify({ meta, stats: r.stats, armStats: r.armStats, fill: r.fill, excluded: r.excluded }, null, 2));
    const check = leakCheck(stage);
    console.log(`report -> ${out}; leak check: ${check.leaks.length} findings (${check.leaks.join(", ")}), gitleaks ${check.gitleaks}`);
    if (check.leaks.length || check.gitleaks !== "clean") { rmSync(stage, { recursive: true, force: true }); process.exit(1); }
    mkdirSync(out, { recursive: true });
    cpSync(stage, out, { recursive: true });
    rmSync(stage, { recursive: true, force: true });
    return;
  }
  const mode = parseMode(arg("mode", "offline"));
  if (!mode) {
    console.error(`perf-072: --mode must be offline or live, got ${JSON.stringify(arg("mode"))}.`);
    process.exit(1);
  }
  const live = mode === "live";
  const runs = Number(arg("runs", live ? 25 : 3));
  const profiles = arg("profiles", "mobile,desktop").split(",");
  const unknownProfile = profiles.find((p) => !Object.hasOwn(PROFILES, p));
  if (unknownProfile !== undefined) {
    console.error(`perf-072: unknown profile ${JSON.stringify(unknownProfile)}; use ${Object.keys(PROFILES).join(", ")}.`);
    process.exit(1);
  }
  const variants = Object.keys(VARIANTS);
  const loads = plannedLoads({ runs, variants: variants.length, profiles: profiles.length });
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  if (live) {
    // Every refusal happens before the spent markers, the browser and the first byte of traffic.
    const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim() !== "";
    const refusals = liveRefusals({ env: process.env, head, dirty, spent: spentReasons(SPENT_MARKERS), loads, runs, warm: WARM });
    if (refusals.length) {
      console.error(`perf-072: refusing live run: ${refusals.join("; ")}.`);
      process.exit(1);
    }
  }
  const label = arg("label", mode);
  const out = join(ROOT, "rig/out/perf-072", label);
  mkdirSync(out, { recursive: true });
  const meta = { label, mode, encoding: BROTLI ? "br" : "gzip", tree: SITE_ROOT === DEMO ? "plain" : "min", head, runs, plannedLoads: loads, profiles, variants, chrome: execFileSync(CHROME, ["--version"], { encoding: "utf8" }).trim(), startedAt: new Date().toISOString(), loadStart: loadavg(), profilesSpec: PROFILES, edgeDelayMs: mode === "offline" ? Number(arg("edge-delay", 150)) : null };
  for (const f of ["runs.jsonl", "smoke.jsonl", "stop.json", "leaks.json"]) rmSync(join(out, f), { force: true });
  writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 2));
  const runsFile = join(out, "runs.jsonl");

  const offline = mode === "offline" ? await startOfflineServers({ edgeDelayMs: meta.edgeDelayMs }) : null;
  const origin = offline ? offline.origin : LIVE_ORIGIN;
  const route = offline ? offline.route : liveRoute;
  if (live) {
    // Spent before the first load: a crash mid-run still uses up the single granted attempt.
    // The shared marker is claimed atomically, so a concurrent second run stops here.
    const stamp = `${new Date().toISOString()} ${head}\n`;
    if (!claimMarker(SPENT_MARKERS["shared marker"], stamp) || !claimMarker(SPENT_MARKERS["worktree marker"], stamp)) {
      console.error("perf-072: refusing live run: run already spent (marker claimed by another attempt).");
      await offline?.close?.();
      process.exit(1);
    }
  }
  const plan = schedule({ runs, variants, profiles, seed: Number(arg("seed", 72)) });
  const smoke = variants.slice(0, SMOKE_LOADS).map((variant) => ({ variant, profile: "desktop" }));
  console.log(`perf-072 ${mode}: ${loads} loads (${smoke.length} smoke + ${runs} per variant per profile), out ${out}`);
  const once = async (step) => {
    const proxy = await startShapingProxy({ ...PROFILES[step.profile], route });
    let row;
    try {
      row = await runOnce({ origin, variant: step.variant, profile: step.profile, proxyPort: proxy.port, offline: !!offline, spki: offline?.spki });
    } catch (e) {
      // Live: only the error class, since Alloy/Edge messages can carry request URLs.
      row = { profile: step.profile, variant: step.variant, done: false, error: offline ? String(e.message || e).slice(0, 200) : (e && e.name) || "Error" };
    } finally { await proxy.close(); }
    row.refusedConnects = proxy.refused();
    return row;
  };
  const stopRule = createStopRule();
  let stop = null;
  // An interrupted or crashed run still scans what it wrote.
  const scanPartial = () => {
    try {
      const c = leakCheck(out);
      writeFileSync(join(out, "leaks.json"), JSON.stringify(c, null, 2));
      console.error(`perf-072: partial-output leak check: ${c.leaks.length} findings, gitleaks ${c.gitleaks}`);
    } catch { /* the original failure is reported by the caller */ }
  };
  for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => { scanPartial(); process.exit(130); });
  try {
    for (const step of smoke) {
      const row = await once(step);
      appendFileSync(join(out, "smoke.jsonl"), `${JSON.stringify(row)}\n`);
      console.log(`smoke ${step.variant.padEnd(7)} done=${row.done} hero=${fmt(row.heroShown)} edgeErrors=${row.edgeErrors ?? "-"} refused=${row.refusedConnects}`);
      if (!smokeOk(row)) { stop = `smoke failed on ${step.variant}`; break; }
    }
    for (const [i, step] of (stop ? [] : plan).entries()) {
      const row = await once(step);
      row.round = step.round;
      row.seq = i;
      appendFileSync(runsFile, `${JSON.stringify(row)}\n`);
      console.log(`${String(i + 1).padStart(3)}/${plan.length} ${step.profile.padEnd(7)} ${step.variant.padEnd(7)} done=${row.done} lcp=${fmt(row.lcp)} hero=${fmt(row.heroPersonalized)} tbt=${fmt(row.tbt)} click=${fmt(row.inpProxy)} edgeErr=${row.edgeErrors ?? "-"} refused=${row.refusedConnects} arm=${JSON.stringify(row.arm || "")}${row.error ? ` error=${row.error}` : ""}`);
      if ((stop = stopRule.record(row))) break;
    }
  } catch (e) {
    scanPartial();
    throw e;
  } finally {
    if (offline) await offline.close();
  }
  writeFileSync(join(out, "meta.json"), JSON.stringify({ ...meta, loadEnd: loadavg(), endedAt: new Date().toISOString() }, null, 2));
  if (stop) {
    writeFileSync(join(out, "stop.json"), JSON.stringify({ stop }, null, 2));
    console.error(`perf-072: stopped: ${stop}.`);
  } else {
    const all = readFileSync(runsFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const parity = enforceTagParity(all);
    writeFileSync(join(out, "parity.json"), JSON.stringify(parity, null, 2));
    if (parity.mismatches.length) console.error(`perf-072: tag-event parity FAILED on ${parity.mismatches.length} loads (excluded from the medians)`), process.exitCode = 1;
    const r = buildReport(all, meta);
    writeFileSync(join(out, "chart.svg"), r.svg);
    writeFileSync(join(out, "tables.md"), r.markdown);
    console.log(r.markdown);
  }
  const check = leakCheck(out);
  writeFileSync(join(out, "leaks.json"), JSON.stringify(check, null, 2));
  console.log(`leak check: ${check.leaks.length} findings, gitleaks ${check.gitleaks}`);
  if (stop || check.leaks.length || check.gitleaks !== "clean") process.exit(1);
}

// f-4g: per-load tag-event parity. For each (profile, tier, visitor kind) the reference is the most common tag-event signature of the Launch loads; every
// tag-arm load of the same group must send exactly those events (ANY documented, unavoidable difference goes in PARITY_ALLOWED with its reason).
// A mismatching load is marked failed so it never reaches a median, and the run exits non-zero.
export const PARITY_ALLOWED = {
  // The 10 s engagement timer starts at a different instant in each arm (Launch rule fire vs startTags), and a load ends at roughly 8 to 12 s, so whether it fires before the load is read depends on wall clock, not on the tag work.
  "ga:scroll": "scroll beacons are throttled by wall clock; count depends on scroll timing, not tag work",
  "chat": "the widget's follow-up ping is scheduled by timer; a load can end before it fires",
  "heatmap": "the recorder batches by wall clock; its beacon count varies per run",
  "ga:user_engagement": "timer at 10 s from rule start; fires or not depending on load length",
};
export function enforceTagParity(rows) {
  const groupOf = (r) => { const v = parseVariant(r.variant); return `${r.profile}|${v.tier || "S"}|${v.returning}`; };
  const sig = (r) => JSON.stringify(r.tagEvents || {});
  const ref = {};
  const counts = {};
  for (const r of rows) if (r.done && !r.failed && parseVariant(r.variant).base === "launch") { const g = groupOf(r); counts[g] = counts[g] || {}; counts[g][sig(r)] = (counts[g][sig(r)] || 0) + 1; }
  for (const [g, c] of Object.entries(counts)) ref[g] = JSON.parse(Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]);
  const mismatches = [];
  for (const r of rows) {
    const base = parseVariant(r.variant).base;
    if (!r.done || r.failed || !(base === "launch" || base.endsWith("-tags"))) continue;
    const g = groupOf(r);
    const diffs = ref[g] ? tagEventParity(ref[g], r.tagEvents || {}, PARITY_ALLOWED) : ["no Launch reference"];
    if (diffs.length) { mismatches.push({ variant: r.variant, profile: r.profile, seq: r.seq, diffs }); r.done = false; r.failed = true; r.error = `tag-event parity: ${diffs.join("; ")}`; }
  }
  return { reference: ref, allowed: PARITY_ALLOWED, mismatches };
}

/** Scans every text output in dir for leaks (values from ~/.airlock/demo-072.env, never printed) and runs gitleaks. */
function leakCheck(dir) {
  const envFile = join(homedir(), ".airlock/demo-072.env");
  const secrets = existsSync(envFile) ? readFileSync(envFile, "utf8").split("\n").map((l) => l.replace(/^\s*(export\s+)?[A-Z0-9_]+\s*=\s*/, "").replace(/^["']|["']\s*$/g, "").trim()).filter((v) => v.length >= 6 && !v.startsWith("#")) : [];
  const leaks = readdirSync(dir).filter((f) => /\.(json|jsonl|md|svg|txt)$/.test(f) && f !== "leaks.json")
    .flatMap((f) => outputLeakFindings(readFileSync(join(dir, f), "utf8"), { secrets }).map((k) => `${f}:${k}`));
  let gitleaks;
  try { execFileSync("gitleaks", ["dir", "--no-banner", "--redact", dir], { stdio: "pipe" }); gitleaks = "clean"; } catch (err) { gitleaks = err.code === "ENOENT" ? "not-installed" : "FINDINGS"; }
  return { leaks, gitleaks };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e); process.exit(1); });
