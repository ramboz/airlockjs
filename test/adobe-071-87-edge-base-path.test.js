// Spec 071-87 (ADR-0074 D3): `edgeBasePath` and a configuration-level `edgeConfigOverrides` are page data, mirrored with the chamber config
// file. `edgeBasePath` feeds the egress ceiling; a configuration-level `edgeConfigOverrides` is carried only from the page and is vetted
// under ADR-0071 (`allowEdgeConfigOverrides`: default drop, or an allow list). SR-25.2 and SR-35.3 are compared against the stock bundle
// recorded locally by 071-87 (test/fixtures/adobe-capture/local-recording-071-87.json, zero outbound) and against stock Alloy 2.31.1 on the
// main thread served only by the ADR-0073 local sink. SR-25.2 compares only the request URL: stock's interact at /custom-ee/ is recorded as a
// request that is never answered (rig/adobe-local-recording.mjs, zero outbound), and no response is served or invented for it. Real-browser tests are gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run.
// Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { bootAlloy } from "../adapters/eds/index.js";
import { validateChamberConfig, mergeChamberConfig } from "../connectors/alloy/chamber-config.js";
import { allowlistForEdgeDomain, stockEndpointsForBasePath } from "../connectors/alloy/connector.js";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const BASE_PATH = "custom-ee";
const OVERRIDES = { unknownKey: { nested: true }, another: 1 };
const recorded = (scenario) => JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-87.json", "utf8")).scenarios[scenario].result;
const recordedRequests = (scenario) => JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-87.json", "utf8")).scenarios[scenario].requested;
const boot = { bundleUrl: "/rig/alloy.min.js", datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg" };

describe("071-87 the egress ceiling follows edgeBasePath", () => {
  it("071-87 the stock endpoints and the edge-domain endpoints are built on the configured base path, and the default is unchanged", () => {
    expect(stockEndpointsForBasePath("ee")).toContain("https://edge.adobedc.net/ee/v1/interact");
    const custom = stockEndpointsForBasePath(BASE_PATH);
    expect(custom).toContain(`https://edge.adobedc.net/${BASE_PATH}/v1/interact`);
    expect(custom).toContain(`https://edge.adobedc.net/${BASE_PATH}/{hint}/v1/privacy/set-consent`);
    expect(custom.some((e) => e.startsWith("https://edge.adobedc.net/ee/"))).toBe(false);
    expect(custom).toContain("https://cm.everesttech.net/cm/dd");
    expect(allowlistForEdgeDomain("data.example.com", BASE_PATH)).toContain(`https://data.example.com/${BASE_PATH}/v1/collect`);
    expect(allowlistForEdgeDomain("data.example.com")).toContain("https://data.example.com/ee/v1/collect");
  });
});

describe("071-87 the chamber config file cannot bring back configuration-level overrides the host dropped (ADR-0071)", () => {
  it("071-87 a file repeating the raw page overrides is accepted, but the merge carries them only when the host carried them", () => {
    const file = { edgeConfigOverrides: OVERRIDES };
    const pageRaw = { edgeConfigOverrides: OVERRIDES };
    // The host dropped everything: the vetted page config has no edgeConfigOverrides.
    validateChamberConfig(file, {}, pageRaw);
    expect(mergeChamberConfig(file, {})).not.toHaveProperty("edgeConfigOverrides");
    // The host carried one allowed key: the vetted value replaces the file's.
    expect(mergeChamberConfig(file, { edgeConfigOverrides: { another: 1 } }).edgeConfigOverrides).toEqual({ another: 1 });
  });
});

describe("071-87 no response is invented for the custom edgeBasePath", () => {
  const dir = "test/fixtures/adobe-capture";
  const walk = (v, out) => {
    if (Array.isArray(v)) v.forEach((x) => walk(x, out));
    else if (v && typeof v === "object") {
      if (typeof v.url === "string" && v.url.includes(`/${BASE_PATH}/`) && ("response_body" in v || "response" in v)) out.push(v.url);
      Object.values(v).forEach((x) => walk(x, out));
    }
    return out;
  };
  it("071-87 SR-25.2 no capture fixture holds a response for a /custom-ee/ request, and the recording keeps only the request", () => {
    const served = readdirSync(dir).filter((f) => f.endsWith(".json")).flatMap((f) => walk(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")), []).map((u) => `${f} ${u}`));
    expect(served).toEqual([]);
    const sc = JSON.parse(readFileSync(`${dir}/local-recording-071-87.json`, "utf8")).scenarios["base-path-custom-interact"];
    expect(sc.requested.length).toBeGreaterThan(0);
    for (const r of sc.requested) expect(new URL(r.url).pathname.startsWith(`/${BASE_PATH}/`)).toBe(true);
    expect(JSON.stringify(sc)).not.toMatch(/local-stub|response_body/);
  });
});

describe("071-87 bootAlloy validates edgeBasePath like stock", () => {
  it("071-87 SR-25.2 an empty value is rejected with stock's own message", async () => {
    const want = recorded("base-path-empty").configure.err;
    // SR-25.2: stock requires a non-empty string; the chamber is refused before the worker starts, with the same text.
    await expect(bootAlloy({ ...boot, edgeBasePath: "" })).rejects.toThrow(want);
  });

  it("071-87 SR-25.2 a non-string value is rejected with stock's own message", async () => {
    const want = recorded("base-path-non-string").configure.err;
    await expect(bootAlloy({ ...boot, edgeBasePath: 5 })).rejects.toThrow(want);
  });

  it("071-87 a value that is not one safe path segment is refused, since it would widen the egress ceiling", async () => {
    for (const bad of ["a/b", "../ee", "ee?x=1", "ee#x", "a b", "/ee", "."]) {
      await expect(bootAlloy({ ...boot, edgeBasePath: bad })).rejects.toThrow(/edgeBasePath must be one path segment/);
    }
  });

  it("071-87 the chamber config file may repeat edgeBasePath only with an equal page value", async () => {
    await expect(bootAlloy({ ...boot, edgeBasePath: "ee", chamberConfig: { edgeBasePath: BASE_PATH } })).rejects.toThrow(/edgeBasePath differs between the bootAlloy option/);
  });
});

describe.runIf(real)("071-87 edgeBasePath and edgeConfigOverrides (real Chromium)", () => {
  let browser;
  const sinks = [];
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => {
    await browser?.close();
    if (guarded && sinks.length) {
      const ledgers = sinks.map(({ row, sink }) => ({ row, ledger: sink.ledger() }));
      const ledger = {
        schema: "airlock-sink-ledger/1",
        boundAddress: ledgers[0].ledger.boundAddress,
        received: ledgers.reduce((n, l) => n + l.ledger.received, 0),
        relayed: ledgers.reduce((n, l) => n + l.ledger.relayed, 0),
        served: ledgers.reduce((n, l) => n + l.ledger.served, 0),
        refused: ledgers.reduce((n, l) => n + l.ledger.refused, 0),
        launchArgs: launchArgsUsed(),
        records: ledgers.flatMap(({ row, ledger: l }) => l.records.map((r) => ({ row, ...r }))),
      };
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeSinkLedger("071-87", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  // The browser's real URL is kept in `asked`; the sink answers from the recording whose path matches it exactly.
  const respondFrom = (sink, arm, asked) => async (req) => {
    asked.push({ arm, url: req.url(), body: req.postData() });
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const open = async (row, fixture) => {
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    return sink;
  };
  const stockRun = (page, config) => page.evaluate(async ({ config, pv }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
    const send = await window.stockAlloy("sendEvent", { xdm: { eventType: pv } }).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
    const info = await window.stockAlloy("getLibraryInfo");
    return { send, configs: JSON.parse(JSON.stringify(info.libraryInfo.configs)) };
  }, { config, pv: PV });
  const chamberRun = (page) => page.evaluate(async (pv) => {
    const h = window.__handle;
    const send = await h.sendEvent({ xdm: { eventType: pv } }).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
    const info = await h.command("getLibraryInfo");
    return { send, configs: JSON.parse(JSON.stringify(info.libraryInfo.configs)) };
  }, PV);
  const pair = async (row, stockConfig, chamberOptions, fixture = "s1-base") => {
    const sink = await open(row, fixture);
    const asked = [];
    const diag = [];
    const stock = await replayFixture(browser, "s1-base", { boot: false, event: null, respond: respondFrom(sink, "stock", asked), run: (page) => stockRun(page, stockConfig) });
    const chamber = await replayFixture(browser, "s1-base", {
      event: null,
      bootOptions: chamberOptions,
      respond: respondFrom(sink, "chamber", asked),
      run: async (page) => {
        await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
        return chamberRun(page);
      },
    });
    return { stock: stock.results.run, chamber: chamber.results.run, asked, diag, ledger: sink.ledger().records };
  };
  const interactsOf = (r, arm) => r.asked.filter((x) => x.arm === arm && /\/v\d+\/interact/.test(new URL(x.url).pathname));
  const firstSegment = (x) => new URL(x.url).pathname.split("/")[1];
  const overridesIn = (x) => JSON.parse(x.body).meta?.configOverrides;

  // SR-25.2 serves no response: the request is held, so only the URL each arm asked for is compared (nothing is invented).
  const heldRun = async (config) => {
    const asked = [];
    const hold = (arm) => async (req) => { asked.push({ arm, url: req.url(), body: req.postData() }); await new Promise(() => {}); };
    const stock = await replayFixture(browser, "s1-base", {
      boot: false, event: null, respond: hold("stock"),
      run: async (page) => {
        const configs = await page.evaluate(async ({ config, pv }) => {
          window.__alloyNS = ["stockAlloy"];
          window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
          window.stockAlloy.q = [];
          await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
          window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
          window.stockAlloy("sendEvent", { xdm: { eventType: pv } }).catch(() => {});
          const info = await window.stockAlloy("getLibraryInfo");
          return JSON.parse(JSON.stringify(info.libraryInfo.configs));
        }, { config, pv: PV });
        await page.waitForTimeout(1500);
        return { configs };
      },
    });
    const chamber = await replayFixture(browser, "s1-base", {
      event: null, bootOptions: config, respond: hold("chamber"),
      run: async (page) => {
        await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
        const configs = await page.evaluate(async (pv) => {
          const h = window.__handle;
          h.sendEvent({ xdm: { eventType: pv } }).catch(() => {});
          const info = await h.command("getLibraryInfo");
          return JSON.parse(JSON.stringify(info.libraryInfo.configs));
        }, PV);
        await page.waitForTimeout(1500);
        return { configs };
      },
    });
    return { stock: stock.results.run, chamber: chamber.results.run, asked };
  };

  it("071-87 SR-25.2 a non-default edgeBasePath is the first path segment of every Edge request, on stock and on the chamber", async () => {
    const r = await heldRun({ edgeBasePath: BASE_PATH });
    // SR-25.2: the stock recording keeps the configured value and records stock's request at /custom-ee/; the chamber's request goes to the same URL.
    expect(recorded("base-path-custom").lib.edgeBasePath).toBe(BASE_PATH);
    expect(r.stock.configs.edgeBasePath).toBe(BASE_PATH);
    expect(r.chamber.configs.edgeBasePath).toBe(BASE_PATH);
    const stockInteracts = interactsOf(r, "stock");
    const chamberInteracts = interactsOf(r, "chamber");
    expect(stockInteracts.length).toBeGreaterThan(0);
    // SR-25.2 anchor: every stock interact starts with the configured segment.
    expect(stockInteracts.map(firstSegment)).toEqual(stockInteracts.map(() => BASE_PATH));
    expect(chamberInteracts.map(firstSegment)).toEqual(stockInteracts.map(() => BASE_PATH));
    expect(chamberInteracts.map((x) => new URL(x.url).pathname)).toEqual(stockInteracts.map((x) => new URL(x.url).pathname));
    const rec = recordedRequests("base-path-custom-interact");
    expect(rec.length).toBeGreaterThan(0);
    expect(stockInteracts.map((x) => new URL(x.url).pathname)).toEqual(rec.map((x) => new URL(x.url).pathname));
    // The default stays "ee" when nothing is configured, as recorded.
    expect(recorded("base-path-default").lib.edgeBasePath).toBe("ee");
    for (const x of r.asked) expect(new URL(x.url).pathname.startsWith("/ee/")).toBe(false);
  }, T);

  it("071-87 SR-35.3 a configuration-level edgeConfigOverrides allowed by the host reaches the chamber's configs and the request meta, as on stock", async () => {
    const r = await pair("SR-35.3", { edgeConfigOverrides: OVERRIDES }, { edgeConfigOverrides: OVERRIDES, allowEdgeConfigOverrides: true });
    // SR-35.3: stock keeps the unvalidated content verbatim (recorded) and carries it on the request meta; the chamber with the host allow does the same.
    expect(recorded("config-overrides").lib.edgeConfigOverrides).toEqual(OVERRIDES);
    expect(r.stock.configs.edgeConfigOverrides).toEqual(OVERRIDES);
    // SR-35.3 anchor: the chamber's configs equal stock's.
    expect(r.chamber.configs.edgeConfigOverrides).toEqual(OVERRIDES);
    expect(overridesIn(interactsOf(r, "stock")[0])).toEqual(OVERRIDES);
    expect(overridesIn(interactsOf(r, "chamber")[0])).toEqual(OVERRIDES);
  }, T);

  describe("ADR-0071 vetting of the configuration-level edgeConfigOverrides", () => {
    const vet = async (options) => {
      const diag = [];
      const r = await replayFixture(browser, "s4-base", {
        boot: false, event: null, respond: () => "abort",
        headHtml: '<script src="/rig/airlock-eds.js"></script>',
        bodyHtml: `<script>window.__diag=[];AirlockEds.bootAlloy(Object.assign(${JSON.stringify({ datastreamId: boot.datastreamId, orgId: boot.orgId, consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" })},${JSON.stringify(options)},{onDiagnostic:(d)=>window.__diag.push(d)})).then((h)=>{window.__handle=h;window.__boot="ok"},(e)=>{window.__boot="rej:"+e.message});</script>`,
        run: async (page) => {
          await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
          return page.evaluate(async () => {
            const info = window.__handle ? await window.__handle.command("getLibraryInfo") : null;
            return { boot: window.__boot, overrides: info && info.libraryInfo.configs.edgeConfigOverrides, edgeBasePath: info && info.libraryInfo.configs.edgeBasePath, diag: window.__diag };
          });
        },
      });
      diag.push(...r.results.run.diag);
      return { ...r.results.run, diag };
    };
    const dropDiag = (r) => r.diag.filter((d) => d.kind === "unsupported-option" && d.option === "edgeConfigOverrides");

    it("071-87 by default the overrides are dropped and diagnosed; nothing reaches the chamber", async () => {
      const r = await vet({ edgeConfigOverrides: OVERRIDES });
      expect(r.boot).toBe("ok");
      expect(r.overrides).toBeUndefined();
      const d = dropDiag(r);
      expect(d).toHaveLength(1);
      expect(d[0].keys).toEqual(["unknownKey", "another"]);
      expect(d[0].reason).toMatch(/configuration-level/);
    }, T);

    it("071-87 an allow list carries only the listed top-level keys and drops the rest with a diagnostic", async () => {
      const r = await vet({ edgeConfigOverrides: OVERRIDES, allowEdgeConfigOverrides: ["another"] });
      expect(r.boot).toBe("ok");
      expect(r.overrides).toEqual({ another: 1 });
      expect(dropDiag(r).map((d) => d.keys)).toEqual([["unknownKey"]]);
    }, T);

    it("071-87 allowEdgeConfigOverrides: true carries every key and raises no diagnostic", async () => {
      const r = await vet({ edgeConfigOverrides: OVERRIDES, allowEdgeConfigOverrides: true });
      expect(r.overrides).toEqual(OVERRIDES);
      expect(dropDiag(r)).toEqual([]);
    }, T);

    it("071-87 a chamber-config value equal to the page value is accepted and vetted the same way; a different one is a boot error", async () => {
      const equal = await vet({ edgeConfigOverrides: OVERRIDES, chamberConfig: { edgeConfigOverrides: OVERRIDES }, allowEdgeConfigOverrides: ["another"] });
      expect(equal.overrides).toEqual({ another: 1 });
      const differs = await vet({ edgeConfigOverrides: OVERRIDES, chamberConfig: { edgeConfigOverrides: { another: 2 } }, allowEdgeConfigOverrides: true });
      expect(differs.boot).toMatch(/^rej:airlock bootAlloy: edgeConfigOverrides differs/);
    }, T);

    it("071-87 SR-25.2 a null edgeBasePath is unset, as for stock: boot succeeds and the library reports the default", async () => {
      const r = await vet({ edgeBasePath: null });
      expect(r.boot).toBe("ok");
      expect(r.edgeBasePath).toBe(recorded("base-path-null").lib.edgeBasePath);
    }, T);

    it("071-87 no inert-option warning is raised for edgeBasePath or edgeConfigOverrides any more", async () => {
      const r = await vet({ edgeBasePath: BASE_PATH, edgeConfigOverrides: OVERRIDES, allowEdgeConfigOverrides: true, chamberConfig: { edgeBasePath: BASE_PATH } });
      expect(r.boot).toBe("ok");
      expect(r.diag.filter((d) => /accepted on the page but the chamber does not enforce/.test(d.reason || ""))).toEqual([]);
    }, T);
  });
});
