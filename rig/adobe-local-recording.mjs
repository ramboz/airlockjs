// 071-63: local recording of stock Alloy in-page outputs (console lines, thrown messages, validator errors).
// The pinned stock bundle runs in real Chromium with boot:false and a network guard: every request is served from
// this process (the page and the bundle) or aborted and counted, every WebSocket is closed and counted, and the
// recording fails unless the outbound count is zero. No Edge, vendor or other host is ever contacted.
//   AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/adobe-local-recording.mjs           # write the fixture
//   AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/adobe-local-recording.mjs --print   # dry run, print only
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { ALLOY_SHA256, ALLOY_VERSION, ensureAlloyBundle } from "./adobe-b1-replay.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FIXTURE = "test/fixtures/adobe-capture/local-recording-071-63.json";
const HARNESS = "rig/adobe-local-recording.mjs";
const ORIGIN = "https://local-recording.test";
const DS = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";
const ORG = "908936ED5D35CC220A495CD4@AdobeOrg";
const BASE = { datastreamId: DS, orgId: ORG, defaultConsent: "in" };

const LAUNCH_ARGS = [
  "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings",
  "--disable-domain-reliability", "--disable-default-apps",
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
];

/**
 * Each scenario runs in a fresh page against a fresh stock instance named "alloy" (the instance name the chamber
 * also uses). `a` queues a stock command, `settle` reports ok / err / pending, `mark` writes a console marker.
 * None of them may start a network request: the harness would count it and fail.
 */
export const SCENARIOS = {
  "debug-on-off": {
    rows: ["SR-02.1"],
    run: async (a, settle, mark, cfg) => {
      const out = {};
      out.configure = await settle(a("configure", cfg));
      mark("before-setDebug");
      out.on = await settle(a("setDebug", { enabled: true }));
      mark("debug-on");
      out.libOn = await settle(a("getLibraryInfo")).then((r) => ({ debugEnabled: r.ok && r.ok.libraryInfo.configs.debugEnabled }));
      out.off = await settle(a("setDebug", { enabled: false }));
      mark("debug-off");
      out.libOff = await settle(a("getLibraryInfo")).then((r) => ({ debugEnabled: r.ok && r.ok.libraryInfo.configs.debugEnabled }));
      return out;
    },
  },
  "debug-config": {
    rows: ["SR-02.2"],
    run: async (a, settle, mark, cfg) => {
      const out = {};
      mark("before-configure");
      out.configure = await settle(a("configure", { ...cfg, debugEnabled: true }));
      mark("after-configure");
      out.lib = await settle(a("getLibraryInfo")).then((r) => ({ debugEnabled: r.ok && r.ok.libraryInfo.configs.debugEnabled }));
      return out;
    },
  },
  "configure-twice": {
    rows: ["E-01"],
    run: async (a, settle, mark, cfg) => ({ first: await settle(a("configure", cfg)), second: await settle(a("configure", cfg)) }),
  },
  "command-before-configure": {
    rows: ["E-02"],
    run: async (a, settle) => ({ getLibraryInfo: await settle(a("getLibraryInfo")), sendEvent: await settle(a("sendEvent", {})) }),
  },
  "unknown-command": {
    rows: ["E-03"],
    run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", cfg)), unknown: await settle(a("bogus")) }),
  },
  "validators": {
    rows: ["E-04.1", "E-04.2", "E-04.3", "E-04.4", "E-04.5", "E-04.6", "E-04.7", "E-04.8", "E-41"],
    run: async (a, settle, mark, cfg) => {
      const out = { configure: await settle(a("configure", cfg)) };
      out.required = await settle(a("applyResponse", {}));
      out.unknownField = await settle(a("applyResponse", { responseBody: { handle: [] }, foo: 1 }));
      out.objectOf = await settle(a("applyResponse", { responseBody: "x" }));
      out.arrayOf = await settle(a("applyResponse", { responseBody: { handle: [1] } }));
      out.defaultLink = await settle(a("getIdentity", { namespaces: "x" }));
      out.sendEventLink = await settle(a("sendEvent", { type: 5 }));
      out.applyResponseLink = await settle(a("applyResponse", {}));
      return out;
    },
  },
  "config-errors": {
    rows: ["E-06.1"],
    run: async (a, settle, mark, cfg) => {
      // A missing orgId; the other config failures each run in their own fresh page below.
      return { missingOrg: await settle(a("configure", { datastreamId: cfg.datastreamId })), then: await settle(a("getLibraryInfo")) };
    },
  },
  "config-missing-datastream": { rows: ["E-06.1"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { orgId: cfg.orgId })) }) },
  "config-wrong-type": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, orgId: 5 })) }) },
  "config-bad-edge-domain": { rows: ["E-06.4"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, edgeDomain: "bad domain!" })) }) },
  "config-bad-enum": { rows: ["E-06.6"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, defaultConsent: "maybe" })) }) },
  "config-combined": { rows: ["E-06.9"], run: async (a, settle) => ({ configure: await settle(a("configure", { orgId: 5, edgeDomain: "bad domain!", defaultConsent: "maybe" })) }) },
  "config-unique": {
    rows: ["E-06.2"],
    run: async (a, settle, mark, cfg) => {
      const b = window.alloyB;
      return b ? { first: await settle(a("configure", cfg)), second: await settle(b("configure", cfg)) } : { noSecondInstance: true };
    },
  },
  "edge-config-id": {
    rows: ["E-05"],
    run: async (a, settle, mark, cfg) => ({
      alias: await settle(a("configure", { edgeConfigId: cfg.datastreamId, orgId: cfg.orgId, defaultConsent: "in" })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ datastreamId: r.ok && r.ok.libraryInfo.configs.datastreamId, edgeConfigId: r.ok && r.ok.libraryInfo.configs.edgeConfigId })),
    }),
  },
  "edge-config-id-conflict": {
    rows: ["E-05"],
    run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, edgeConfigId: "11111111-1111-1111-1111-111111111111" })) }),
  },
  "failed-configure-pending": {
    rows: ["E-07"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { datastreamId: cfg.datastreamId })),
      getLibraryInfo: await settle(a("getLibraryInfo"), 800),
      applyResponse: await settle(a("applyResponse", {}), 800),
    }),
  },
  "third-party-cookies-off": {
    rows: ["E-10"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, thirdPartyCookiesEnabled: false })),
      core: await settle(a("getIdentity", { namespaces: ["CORE"] })),
    }),
  },
  "component-error-prefix": {
    rows: ["E-42"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", cfg)),
      createMediaSession: await settle(a("createMediaSession", { playerId: "p" })),
    }),
  },
};

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

async function runScenario(browser, bundle, scenario) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const outbound = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) { outbound.push(`${route.request().method()} ${route.request().url()}`); return route.abort("blockedbyclient"); }
    if (url.pathname === "/alloy.js") return route.fulfill({ contentType: "text/javascript", body: bundle });
    return route.fulfill({ contentType: "text/html", body: "<!doctype html><html><head><meta charset=\"utf-8\"><title>recording</title></head><body></body></html>" });
  });
  await context.routeWebSocket("**/*", (ws) => { outbound.push(`WS ${ws.url()}`); ws.close(); });
  const page = await context.newPage();
  const console_ = [];
  page.on("console", (m) => console_.push(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => console_.push(`pageerror: ${e.message}`));
  await page.goto(`${ORIGIN}/`);
  const result = await page.evaluate(async ({ src, cfg }) => {
    window.alloy = function () {
      const args = arguments;
      return new Promise((resolve, reject) => window.alloy.q.push([resolve, reject, args]));
    };
    window.alloy.q = [];
    window.__alloyNS = ["alloy", "alloyB"];
    window.alloyB = function () {
      const args = arguments;
      return new Promise((resolve, reject) => window.alloyB.q.push([resolve, reject, args]));
    };
    window.alloyB.q = [];
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/alloy.js"; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
    const settle = (p, ms = 500) => Promise.race([
      p.then((v) => ({ ok: v === undefined ? null : JSON.parse(JSON.stringify(v)) }), (e) => ({ err: String(e && e.message), name: e && e.name })),
      new Promise((r) => setTimeout(() => r({ pending: true }), ms)),
    ]);
    const mark = (s) => console.log(`[mark] ${s}`);
    return new Function("a", "settle", "mark", "cfg", `return (${src})(a, settle, mark, cfg)`)(window.alloy, settle, mark, cfg);
  }, { src: scenario.run.toString(), cfg: BASE });
  await context.close();
  return { rows: scenario.rows, result, console: console_.filter((l) => !/Failed to load resource/.test(l)), outbound };
}

export async function record({ print = false } = {}) {
  const bundle = await ensureAlloyBundle();
  if (sha256(bundle) !== ALLOY_SHA256) throw new Error("local recording: the bundle is not the pinned stock build");
  const browser = await chromium.launch({ args: LAUNCH_ARGS });
  const scenarios = {};
  try {
    for (const [name, sc] of Object.entries(SCENARIOS)) scenarios[name] = await runScenario(browser, bundle, sc);
  } finally { await browser.close(); }
  const total = Object.values(scenarios).reduce((n, s) => n + s.outbound.length, 0);
  if (total !== 0 && !print) throw new Error(`local recording: ${total} outbound request(s) attempted: ${JSON.stringify(Object.values(scenarios).flatMap((s) => s.outbound))}`);
  if (print) return { outbound: total, scenarios };
  const status = execFileSync("git", ["status", "--porcelain", "--", HARNESS], { cwd: ROOT, encoding: "utf8" }).trim();
  if (status) throw new Error("local recording: commit the harness before recording so the provenance names a real commit");
  const harnessCommit = execFileSync("git", ["log", "-1", "--format=%H", "--", HARNESS], { cwd: ROOT, encoding: "utf8" }).trim();
  const fixture = {
    schema: "airlock.local-recording",
    // The acceptance checker (R55-7) anchors on capture.alloy_loads: here, the one pinned bundle every scenario loaded.
    capture: { alloy_loads: [{ name: `alloy-${ALLOY_VERSION}.min.js`, sha256: ALLOY_SHA256 }] },
    provenance: {
      slice: "071-63",
      bundle: { name: `alloy-${ALLOY_VERSION}.min.js`, version: ALLOY_VERSION, sha256: ALLOY_SHA256 },
      harness: { file: HARNESS, commit: harnessCommit },
      recorded: new Date().toLocaleDateString("en-CA"),
      mode: "stock bundle, real Chromium, boot:false, instance name alloy",
      outbound_requests: total,
      zero_outbound_asserted: true,
    },
    scenarios,
  };
  writeFileSync(join(ROOT, FIXTURE), `${JSON.stringify(fixture, null, 2)}\n`);
  return fixture;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const print = process.argv.includes("--print");
  const out = await record({ print });
  if (print) console.log(JSON.stringify(out, null, 1));
  else console.log(`wrote ${FIXTURE}`);
}
