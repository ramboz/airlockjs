// 071-81 (ADR-0074): the chamber config file loader. Part A drives the REAL chamber worker against a fake worker
// scope whose importScripts runs a fake config file. Part B drives bootAlloy and initMartech over a fake Worker that
// posts the chamber's config fatals. The real-Chromium Trusted Types arm is rig/alloy-csp.mjs (wrapped in Part C).
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { bootAlloy } from "../adapters/eds/index.js";
import { createMartech } from "../adapters/eds/martech.js";
import { chamberConfigBootError } from "../adapters/eds/chamber-config.js";

const tick = (n = 30) => new Promise((r) => setTimeout(r, n));
const DS = "12345678-1234-1234-1234-123456789012";
const FILE = "airlock/chambers/alloy.config.js";
const PAGE = { datastreamId: DS, orgId: "ORG@AdobeOrg" };

const MODE1 = (m) => `airlock bootAlloy: chamber config ${FILE} is required but could not be loaded (${m}); create it (defineChamberConfig({}) is enough)`;
const WORKER = (m) => `airlock bootAlloy: the alloy chamber worker failed to start${m ? ` (${m})` : ""}`;
const MODE2 = (m) => `airlock bootAlloy: chamber config ${FILE} failed to load: ${m}`;
const MODE5 = (key, reason, where) => `airlock bootAlloy: chamber config ${FILE} key ${key} is not accepted: ${reason}; ${where}`;

// The init message the REAL bootAlloy builds for these page options (a fake Worker records it).
async function captureInit(options) {
  FakeWorker.instances = [];
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
  vi.stubGlobal("window", { location: globalThis.location, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 } });
  vi.stubGlobal("document", { cookie: "", documentElement: {}, body: { style: {} }, createElement: () => ({}), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} });
  FakeWorker.script = (w) => { w.emit({ type: "phase", name: "loaded" }); w.emit({ type: "phase", name: "configured" }); };
  try {
    const handle = await bootAlloy({ ...OPTS, ...options });
    const { config, pageRaw } = FakeWorker.instances.at(-1).messages.find((m) => m.type === "init");
    handle.dispose();
    return { config, ...(pageRaw ? { pageRaw } : {}) };
  } finally {
    vi.unstubAllGlobals();
  }
}

// ---------------------------------------------------------------------------------------------
// Part A: the real chamber worker
// ---------------------------------------------------------------------------------------------
describe("071-81 A: the chamber loads the config file in the fixed order", () => {
  let fakeSelf;
  let alloy;
  const msgs = () => fakeSelf.postMessage.mock.calls.map(([m]) => m);
  const fatal = () => msgs().find((m) => m.type === "fatal");
  const phases = () => msgs().filter((m) => m.type === "phase").map((m) => m.name);

  // `file` is the fake config file: it runs with the worker scope when the chamber importScripts its URL.
  async function run(file, { page = PAGE, bundle, init } = {}) {
    alloy = vi.fn(() => Promise.resolve({}));
    const loaded = [];
    fakeSelf = { postMessage: vi.fn(), fetch: vi.fn(), XMLHttpRequest: function XMLHttpRequest() {} };
    const original = (u) => {
      loaded.push(String(u));
      if (String(u).includes("alloy.config.js")) { file(fakeSelf, original); return; }
      if (bundle) bundle(fakeSelf); else fakeSelf.alloy = alloy;
    };
    fakeSelf.importScripts = original;
    globalThis.self = fakeSelf;
    vi.resetModules();
    await import("../connectors/alloy/alloy-chamber.worker.js");
    fakeSelf.onmessage({ data: { type: "init", cookie: "", bundleUrl: "pinned", config: page, consent: null, storage: null, apex: "", ...(init || {}) } });
    await tick();
    return { loaded, original };
  }
  afterEach(() => { delete globalThis.self; });

  it("AC1 order: bundle, then the file through the private reference; config phase posts before the load; configure runs with the merged config", async () => {
    const order = [];
    // The init message is the one the real bootAlloy builds from the page options.
    const init = await captureInit({ clickCollection: { eventGroupingEnabled: true } });
    const { loaded } = await run((s) => {
      order.push(["file", typeof s.importScripts, phases().slice()]);
      s.defineChamberConfig({ clickCollection: { eventGroupingEnabled: true } });
      // The captured file ran with confinement already applied.
      order.push(["xhr", s.XMLHttpRequest === undefined || /withheld/.test(safeNew(s.XMLHttpRequest))]);
    }, { init });
    expect(loaded).toEqual(["pinned", "/airlock/chambers/alloy.config.js"]);
    expect(order[0]).toEqual(["file", "undefined", ["install", "config"]]);
    expect(order[1]).toEqual(["xhr", true]);
    expect(phases()).toEqual(["install", "config", "loaded", "configured"]);
    expect(fatal()).toBeUndefined();
    const configure = alloy.mock.calls.find((c) => c[0] === "configure")[1];
    expect(configure).toMatchObject({ datastreamId: DS, orgId: "ORG@AdobeOrg", clickCollection: { eventGroupingEnabled: true } });
  });

  describe("AC1b equal mirrored values from the real bootAlloy boot message are accepted; a different one is mode 6", () => {
    const PAGE_OPTS = {
      edgeDomain: "Edge.Example.com",
      thirdPartyCookiesEnabled: false,
      clickCollectionEnabled: true,
      downloadLinkQualifier: "\\.(pdf|zip)$",
      clickCollection: { internalLinkEnabled: true, externalLinkEnabled: false, downloadLinkEnabled: true, eventGroupingEnabled: true, sessionStorageEnabled: false },
    };
    const EQUAL = {
      datastreamId: DS, orgId: "ORG@AdobeOrg", edgeDomain: "Edge.Example.com", thirdPartyCookiesEnabled: false, clickCollectionEnabled: true,
      downloadLinkQualifier: "\\.(pdf|zip)$",
      clickCollection: { internalLinkEnabled: true, externalLinkEnabled: false, downloadLinkEnabled: true, eventGroupingEnabled: true, sessionStorageEnabled: false },
    };

    it("the boot message carries the page's data values and the raw edgeDomain", async () => {
      const init = await captureInit(PAGE_OPTS);
      expect(init.config.clickCollection).toEqual(EQUAL.clickCollection);
      expect(init.config.downloadLinkQualifier).toBe(EQUAL.downloadLinkQualifier);
      expect(init.pageRaw).toEqual({ edgeDomain: "Edge.Example.com" });
    });

    it("every equal value is accepted, including a mixed-case edgeDomain compared with what the page set", async () => {
      await run((s) => s.defineChamberConfig({ ...EQUAL }), { init: await captureInit(PAGE_OPTS) });
      expect(fatal()).toBeUndefined();
      expect(phases()).toEqual(["install", "config", "loaded", "configured"]);
    });

    it.each([
      ["edgeDomain", { edgeDomain: "edge.example.com" }],
      ["downloadLinkQualifier", { downloadLinkQualifier: "other" }],
      ["clickCollection.eventGroupingEnabled", { clickCollection: { eventGroupingEnabled: false } }],
      ["thirdPartyCookiesEnabled", { thirdPartyCookiesEnabled: true }],
    ])("a different %s is chamber-config-conflict", async (key, diff) => {
      await run((s) => s.defineChamberConfig({ ...EQUAL, ...diff }), { init: await captureInit(PAGE_OPTS) });
      const f = fatal();
      expect(f.phase).toBe("config");
      expect(f.detail.code).toBe("chamber-config-conflict");
      expect(f.detail.message).toContain(key);
    });
  });

  function safeNew(Ctor) { try { new Ctor(); return "constructed"; } catch (e) { return String(e.message); } }

  it("AC2 a file capturing XMLHttpRequest at its top level gets the throwing stub", async () => {
    let captured;
    await run((s) => { captured = s.XMLHttpRequest; s.defineChamberConfig({}); });
    expect(typeof captured).toBe("function");
    expect(() => new captured()).toThrow(/XMLHttpRequest is withheld in the chamber/);
    expect(fatal()).toBeUndefined();
  });

  it("AC3 a file reading self.importScripts at its top level gets undefined", async () => {
    let seen = "unset";
    await run((s) => { seen = s.importScripts; s.defineChamberConfig({}); });
    expect(seen).toBeUndefined();
    expect(fatal()).toBeUndefined();
  });

  it("AC4 a file cannot reach the captured importScripts reference through self or globalThis", async () => {
    const found = [];
    const { original } = await run((s, original) => {
      const scopes = [s, globalThis];
      for (const scope of scopes) {
        for (const key of [...Object.getOwnPropertyNames(scope), ...Object.getOwnPropertySymbols(scope)]) {
          let v;
          try { v = scope[key]; } catch { continue; }
          if (typeof v === "function" && v === original) found.push(String(key));
        }
      }
      try { s.importScripts("https://evil.example/x.js"); found.push("call:called"); } catch { found.push("call:threw"); }
      s.defineChamberConfig({});
    });
    expect(found).toEqual(["call:threw"]);
    // And no own property of the scope still holds the reference once boot finished.
    const holders = Object.getOwnPropertyNames(fakeSelf).filter((k) => fakeSelf[k] === original);
    expect(holders).toEqual([]);
    expect(fatal()).toBeUndefined();
  });

  it("AC5 residual, recorded in Node (not a chamber test): dynamic import() is not a global the confinement can withhold", async () => {
    const probe = { outcome: "pending" };
    await run((s) => {
      // Recorded, not asserted as blocked: core/egress-confinement.js:47-52 names dynamic import() as a residual
      // that only the seal, a worker connect-src CSP or the consent gate can bound. No "no network" claim is made.
      import(/* @vite-ignore */ "data:text/javascript,export default 1").then(
        () => { probe.outcome = "resolved"; },
        (e) => { probe.outcome = "rejected: " + String(e && e.message); },
      );
      s.defineChamberConfig({});
    });
    await tick();
    expect(probe.outcome).toBe("resolved");
  });

  it("AC6 defineChamberConfig exists only while the file runs", async () => {
    await run((s) => s.defineChamberConfig({}));
    expect(fakeSelf.defineChamberConfig).toBeUndefined();
  });

  describe("AC7 each failure is a fatal{phase:config} with detail {name, message, code}", () => {
    const failure = async (file, page) => {
      await run(file, { page });
      const f = fatal();
      expect(f.phase).toBe("config");
      expect(phases()).toEqual(["install", "config"]);
      expect(alloy.mock.calls.length).toBe(0); // nothing configured, nothing sent
      return f;
    };

    it("mode 1: a missing file (importScripts NetworkError) carries name NetworkError", async () => {
      const f = await failure(() => { const e = new Error("Failed to execute 'importScripts'"); e.name = "NetworkError"; throw e; });
      expect(f.detail).toEqual({ name: "NetworkError", message: "Failed to execute 'importScripts'" });
    });

    it("mode 2: a throwing file, a missing defineChamberConfig, two calls and a non-object", async () => {
      const cases = [
        [() => { throw new TypeError("boom"); }, { name: "TypeError", message: "boom" }],
        [() => {}, { name: "Error", message: "defineChamberConfig was not called" }],
        [(s) => { s.defineChamberConfig({}); s.defineChamberConfig({}); }, { name: "Error", message: "defineChamberConfig was called more than once" }],
        [(s) => s.defineChamberConfig("nope"), { name: "Error", message: "defineChamberConfig did not resolve to an object" }],
      ];
      for (const [file, detail] of cases) {
        expect((await failure(file)).detail).toEqual(detail);
      }
    });

    it("mode 5: a blocked key carries code chamber-config-key and the exact message", async () => {
      const f = await failure((s) => s.defineChamberConfig({ placements: [] }));
      expect(f.detail.code).toBe("chamber-config-key");
      expect(f.detail.message).toBe(MODE5("placements", "page-only; it is read on the main thread (the host derives decision scopes and reserves boxes)", "the page bootAlloy option `placements` (or chamberConfig.placements)"));
    });

    it("mode 6: a mirrored key the page does not carry, and one that differs, carry chamber-config-conflict", async () => {
      const a = await failure((s) => s.defineChamberConfig({ edgeDomain: "edge.example" }));
      expect(a.detail.code).toBe("chamber-config-conflict");
      expect(a.detail.message).toBe(`airlock bootAlloy: edgeDomain is set in chamber config ${FILE} but not on the page; the host enforces it from the page, set it there`);
      const b = await failure((s) => s.defineChamberConfig({ orgId: "OTHER@AdobeOrg" }));
      expect(b.detail.code).toBe("chamber-config-conflict");
      expect(b.detail.message).toContain("orgId differs between the page");
      expect(b.detail.message).toContain(FILE);
      expect(b.detail.message).toContain('"ORG@AdobeOrg"');
      expect(b.detail.message).toContain('"OTHER@AdobeOrg"');
    });

    it("071-130: a page personalizationStorageEnabled true is mirrored into configure; false or a non-boolean is not set", async () => {
      const on = await captureInit({ personalizationStorageEnabled: true });
      expect(on.config.personalizationStorageEnabled).toBe(true);
      await run((s) => s.defineChamberConfig({}), { init: on });
      expect(fatal()).toBeUndefined();
      expect(alloy.mock.calls.find((c) => c[0] === "configure")[1].personalizationStorageEnabled).toBe(true);
      for (const value of [false, "true", 1]) {
        const init = await captureInit({ personalizationStorageEnabled: value });
        expect(init.config).not.toHaveProperty("personalizationStorageEnabled");
      }
    });

    it("071-130 (new, pinned): a file-only personalizationStorageEnabled, and a file false against a page false, are chamber-config-conflict", async () => {
      const a = await failure((s) => s.defineChamberConfig({ personalizationStorageEnabled: true }));
      expect(a.detail.code).toBe("chamber-config-conflict");
      expect(a.detail.message).toBe(`airlock bootAlloy: personalizationStorageEnabled is set in chamber config ${FILE} but not on the page; the host enforces it from the page, set it there`);
      const init = await captureInit({ personalizationStorageEnabled: false });
      await run((s) => s.defineChamberConfig({ personalizationStorageEnabled: false }), { init });
      expect(fatal().detail.code).toBe("chamber-config-conflict");
      expect(alloy.mock.calls.length).toBe(0);
    });

    it("mode 6 accepts the same value on both sides and a file option the page does not carry", async () => {
      await run((s) => s.defineChamberConfig({ orgId: "ORG@AdobeOrg", debugEnabled: false }));
      expect(fatal()).toBeUndefined();
      expect(phases()).toEqual(["install", "config", "loaded", "configured"]);
    });
  });

  it.each(["chamber-worker-start", "ERR_X"])("AC7 a file that throws an error carrying code %s posts a mode 2 fatal with no code", async (code) => {
    await run(() => { throw Object.assign(new Error("boom"), { code }); });
    expect(fatal().detail).toEqual({ name: "Error", message: "boom" });
  });

  it("AC7 a file that throws a prototype-less value still posts a mode 2 fatal", async () => {
    await run(() => { throw Object.create(null); });
    expect(fatal().phase).toBe("config");
    expect(fatal().detail).toEqual({ name: "Error", message: "the chamber config file threw a value that cannot be described" });
  });

  it("AC8 mode 3: a callback that throws posts one chamber-config-callback-threw diagnostic and rethrows the original", async () => {
    const original = new RangeError("site code failed");
    const cb = function (...args) { return { args, self: this }; };
    const thrower = () => { throw original; };
    await run((s) => s.defineChamberConfig({ onBeforeEventSend: thrower, nested: { cb } }));
    const configure = alloy.mock.calls.find((c) => c[0] === "configure")[1];
    expect(configure.onBeforeEventSend).not.toBe(thrower);
    let thrown;
    try { configure.onBeforeEventSend({}); } catch (e) { thrown = e; }
    expect(thrown).toBe(original);
    const diag = msgs().filter((m) => m.type === "diagnostic");
    expect(diag).toEqual([{ type: "diagnostic", kind: "chamber-config-callback-threw", key: "onBeforeEventSend" }]);
    // Transparent: same this, arguments and return.
    const ctx = {};
    expect(configure.nested.cb.call(ctx, 1, 2)).toEqual({ args: [1, 2], self: ctx });
    expect(configure.nested.cb.length).toBe(cb.length);
    expect(configure.onBeforeEventSend.length).toBe(thrower.length);
    expect(msgs().filter((m) => m.type === "diagnostic")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------
// Part A2: the BUILT (sloppy classic iife) chamber worker; the caller chain must not leak the private importScripts
// ---------------------------------------------------------------------------------------------
describe("071-81 A2: the built worker keeps the private importScripts reference out of the file's reach (ADR-0074, AC4)", () => {
  let builtSource;
  beforeAll(async () => {
    const outfile = join(mkdtempSync(join(tmpdir(), "chamber-built-")), "worker.js");
    await build({ entryPoints: [fileURLToPath(new URL("../connectors/alloy/alloy-chamber.worker.js", import.meta.url))], outfile, bundle: true, format: "iife", platform: "browser", target: "es2022", logLevel: "silent" });
    builtSource = readFileSync(outfile, "utf8");
    expect(builtSource.startsWith('"use strict"')).toBe(false); // the premise: the build is sloppy, so .caller is live
  });
  afterEach(() => { delete globalThis.self; });

  // Runs the built worker; `probe(s, original)` is the file body and returns what it managed to reach.
  async function runBuilt(file) {
    const reached = { found: false, steps: 0 };
    const fakeSelf = { postMessage: vi.fn(), fetch: vi.fn(), XMLHttpRequest: function XMLHttpRequest() {} };
    const original = (u) => {
      if (String(u).includes("alloy.config.js")) { file(fakeSelf, original, reached); return; }
      fakeSelf.alloy = () => Promise.resolve({});
    };
    fakeSelf.importScripts = original;
    globalThis.self = fakeSelf;
    (0, eval)(builtSource);
    fakeSelf.onmessage({ data: { type: "init", cookie: "", bundleUrl: "pinned", config: PAGE, consent: null, storage: null, apex: "" } });
    await tick();
    return { reached, msgs: fakeSelf.postMessage.mock.calls.map(([m]) => m) };
  }

  // Walks `.caller` from `start` and looks for the reference in every reachable frame's `.arguments`.
  const walkChain = (start, original, reached) => {
    let fn = start;
    for (let i = 0; i < 20 && fn; i += 1) {
      reached.steps += 1;
      try {
        if (fn.arguments && Array.from(fn.arguments).includes(original)) reached.found = true;
      } catch { /* a strict frame refuses */ }
      try { fn = fn.caller; } catch { fn = null; }
    }
  };

  // The test module is strict, which has no `.caller`: the file's own code is built sloppy, as a real file would be.
  const sloppy = (body, ...args) => new Function("walkChain", "original", "r", ...args, body);

  it("a function-form config cannot walk the caller chain to the reference", async () => {
    const { reached, msgs } = await runBuilt((s, original, r) => {
      s.defineChamberConfig(sloppy("return function probe() { walkChain(arguments.callee, original, r); return {}; };")(walkChain, original, r));
    });
    expect(reached.found).toBe(false);
    expect(msgs.find((m) => m.type === "fatal")).toBeUndefined();
  });

  it("a Proxy config cannot reach it from inside its traps", async () => {
    const { reached } = await runBuilt((s, original, r) => {
      const mk = (name) => sloppy("return function trap() { walkChain(arguments.callee, original, r); return Reflect[name].apply(null, arguments); };", "name")(walkChain, original, r, name);
      const handler = {};
      for (const name of ["ownKeys", "getPrototypeOf", "get", "has", "getOwnPropertyDescriptor"]) handler[name] = mk(name);
      s.defineChamberConfig(new Proxy({}, handler));
    });
    expect(reached.found).toBe(false);
  });

  it("the probe does find the reference when a sloppy frame holds it (the walker is not blind)", () => {
    const original = () => {};
    const reached = { found: false, steps: 0 };
    const holder = sloppy("function holder(ref) { return (function inner() { walkChain(arguments.callee, ref, r); })(); } holder(original);");
    holder(walkChain, original, reached);
    expect(reached.found).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// Part B: the host side
// ---------------------------------------------------------------------------------------------
class FakeWorker {
  static instances = [];
  static script = () => {};
  constructor(url) { FakeWorker.instances.push(this); this.url = String(url); this.messages = []; this.handlers = []; this.listeners = {}; }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") queueMicrotask(() => FakeWorker.script(this));
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); if (type === "message") this.handlers.push(fn); }
  removeEventListener(type, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() { this.terminated = true; }
  fail(type, event) { for (const h of (this.listeners[type] || []).slice()) h(event); }
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
}
const configFatal = (detail) => (w) => {
  w.emit({ type: "phase", name: "install" });
  w.emit({ type: "phase", name: "config" });
  w.emit({ type: "fatal", phase: "config", message: detail.message, detail });
};
const OPTS = { type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consentHold: false, onDiagnostic() {} };

describe("071-81 B: the host maps every config fatal and boot awaits the config phase", () => {
  beforeEach(() => {
    FakeWorker.instances = [];
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
    vi.stubGlobal("window", { location: globalThis.location, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 } });
    vi.stubGlobal("document", { cookie: "", documentElement: {}, body: { style: {} }, createElement: () => ({}), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  const mappings = [
    ["mode 5 passes through unchanged", { name: "ChamberConfigError", message: MODE5("placements", "r", "w"), code: "chamber-config-key" }, MODE5("placements", "r", "w"), "chamber-config-key"],
    ["mode 6 passes through unchanged", { name: "ChamberConfigError", message: "airlock bootAlloy: orgId differs", code: "chamber-config-conflict" }, "airlock bootAlloy: orgId differs", "chamber-config-conflict"],
    ["detail.code wins over a NetworkError name", { name: "NetworkError", message: "x", code: "chamber-config-key" }, "x", "chamber-config-key"],
    ["NetworkError maps to mode 1", { name: "NetworkError", message: "404 not found" }, MODE1("404 not found")],
    ["any other error maps to mode 2", { name: "TypeError", message: "x is not a function" }, MODE2("x is not a function")],
    ["a detail-less fatal maps to mode 2", undefined, MODE2("")],
  ];

  it.each(mappings)("mapper: %s", (_n, detail, message, code) => {
    const err = chamberConfigBootError(detail);
    expect(err.message).toBe(message);
    expect(err.code).toBe(code);
  });

  it.each(["chamber-worker-start", "ERR_X"])("mapper: an unowned detail.code %s does not skip the mode 2 wrapper", (code) => {
    const err = chamberConfigBootError({ name: "Error", message: "boom", code });
    expect(err.message).toBe(MODE2("boom"));
    expect(err.code).toBeUndefined();
  });

  it.each(["chamber-worker-start", "ERR_X"])("bootAlloy rejects a chamber fatal carrying code %s with the mode 2 message", async (code) => {
    FakeWorker.script = configFatal({ name: "Error", message: "boom", code });
    await expect(bootAlloy(OPTS)).rejects.toThrow(MODE2("boom"));
  });

  it.each(mappings)("bootAlloy rejects: %s", async (_n, detail, message) => {
    FakeWorker.script = configFatal(detail || { message: "" });
    await expect(bootAlloy(OPTS)).rejects.toThrow(message);
    expect(FakeWorker.instances.every((w) => w.terminated)).toBe(true); // a failed boot leaves no live chamber
  });

  it("initMartech's ensureBooted rejects with the chamber-file message for modes 1, 2, 5 and 6 and queued calls fail with it", async () => {
    const cases = [
      [{ name: "NetworkError", message: "gone" }, MODE1("gone")],
      [{ name: "Error", message: "bad" }, MODE2("bad")],
      [{ name: "ChamberConfigError", message: MODE5("environment", "r", "w"), code: "chamber-config-key" }, MODE5("environment", "r", "w")],
      [{ name: "ChamberConfigError", message: "airlock bootAlloy: orgId differs", code: "chamber-config-conflict" }, "airlock bootAlloy: orgId differs"],
    ];
    for (const [detail, message] of cases) {
      FakeWorker.script = configFatal(detail);
      const m = createMartech(undefined, { onDiagnostic() {} });
      const init = m.initMartech({ orgId: "ORG@AdobeOrg", datastreamId: DS }, { airlock: { bundleUrl: OPTS.bundleUrl } });
      const queued = m.sendEvent({ xdm: {} }).then(() => "resolved", (e) => e.message);
      await expect(init).rejects.toThrow(message);
      expect(await queued).toBe(message);
    }
  });

  describe("a worker that never starts rejects boot instead of hanging it (ADR-0074 owner decision A, no timeout)", () => {
    const silent = (event) => (w) => queueMicrotask(() => w.fail("error", event));

    it("bootAlloy rejects naming the worker (not the config file) on an `error` event and on `messageerror`, and terminates the worker", async () => {
      FakeWorker.script = silent({ message: "Script error 404" });
      await expect(bootAlloy(OPTS)).rejects.toThrow(WORKER("Script error 404"));
      expect(FakeWorker.instances.at(-1).terminated).toBe(true);
      FakeWorker.script = (w) => queueMicrotask(() => w.fail("messageerror", {}));
      await expect(bootAlloy(OPTS)).rejects.toThrow(WORKER(""));
    });

    it("an error carrying a NetworkError name still names the worker, not the config file", async () => {
      FakeWorker.script = silent({ message: "", error: Object.assign(new Error("fetch failed"), { name: "NetworkError" }) });
      const err = await bootAlloy(OPTS).catch((e) => e);
      expect(err.message).toBe(WORKER("fetch failed"));
      expect(err.message).not.toMatch(/config|create it/);
    });

    it("initMartech's ensureBooted, a queued call and personalization settle, and the body is revealed", async () => {
      FakeWorker.script = silent({ message: "blocked by CSP" });
      document.body.style.visibility = "hidden";
      const m = createMartech(undefined, { onDiagnostic() {} });
      const init = m.initMartech({ orgId: "ORG@AdobeOrg", datastreamId: DS }, { performanceOptimized: false, airlock: { bundleUrl: OPTS.bundleUrl } });
      const queued = m.sendEvent({ xdm: {} }).then(() => "resolved", (e) => e.message);
      await expect(init).rejects.toThrow(WORKER("blocked by CSP"));
      expect(await queued).toBe(WORKER("blocked by CSP"));
      await expect(m.martechLazy()).rejects.toThrow(WORKER("blocked by CSP"));
      expect(document.body.style.visibility).toBeNull();
    });
  });

  it("boot waits for the config phase: it does not resolve until the chamber has loaded the file", async () => {
    let release;
    FakeWorker.script = (w) => {
      w.emit({ type: "phase", name: "install" });
      w.emit({ type: "phase", name: "config" });
      release = () => { w.emit({ type: "phase", name: "loaded" }); w.emit({ type: "phase", name: "configured" }); };
    };
    let settled = false;
    const boot = bootAlloy(OPTS).then((h) => { settled = true; return h; });
    await tick();
    expect(settled).toBe(false);
    release();
    const handle = await boot;
    expect(settled).toBe(true);
    handle.dispose();
  });

  it("the chamber's callback diagnostic surfaces on the host as a not-bridged warn", async () => {
    const diags = [];
    FakeWorker.script = (w) => { w.emit({ type: "phase", name: "loaded" }); w.emit({ type: "phase", name: "configured" }); };
    const handle = await bootAlloy({ ...OPTS, onDiagnostic: (d) => diags.push(d) });
    FakeWorker.instances.at(-1).emit({ type: "diagnostic", kind: "chamber-config-callback-threw", key: "onBeforeEventSend" });
    const d = diags.find((x) => x.kind === "chamber-config-callback-threw");
    expect(d).toMatchObject({ level: "warn", disposition: "not-bridged" });
    expect(d.reason).toContain("onBeforeEventSend");
    handle.dispose();
  });

  it("initMartech's own configure hook is unaffected: boot completes and an event passes the hook to the chamber", async () => {
    FakeWorker.script = (w) => { w.emit({ type: "phase", name: "loaded" }); w.emit({ type: "phase", name: "configured" }); };
    const m = createMartech(undefined, { onDiagnostic() {} });
    await m.initMartech({ orgId: "ORG@AdobeOrg", datastreamId: DS }, { airlock: { bundleUrl: OPTS.bundleUrl } });
    const w = FakeWorker.instances.filter((x) => x.url.includes("alloy-chamber.worker.js")).pop();
    expect(w.messages.some((x) => x.type === "init")).toBe(true);
    const sent = m.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews" } });
    sent.catch(() => {});
    await tick();
    expect(w.messages.some((x) => x.type === "event")).toBe(true);
    // No function crossed to the worker: the hook stays on the main thread.
    expect(w.messages.every((x) => { try { structuredClone(x); return true; } catch { return false; } })).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// Part C: real Chromium, Trusted Types, no allow-duplicates (the existing rig)
// ---------------------------------------------------------------------------------------------
let chromiumInstalled = false;
try {
  const { chromium } = await import("playwright");
  chromiumInstalled = existsSync(chromium.executablePath());
} catch { /* playwright or its browser is absent: Part C is skipped, never faked */ }

describe("071-81 C: the cached Trusted Types policy in real Chromium", () => {
  it.skipIf(!chromiumInstalled)("rig/alloy-csp.mjs: both loads are admitted under `require-trusted-types-for 'script'` and `trusted-types` without allow-duplicates", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    const out = execFileSync("node", ["rig/alloy-csp.mjs"], { cwd: root, encoding: "utf8", timeout: 90000 });
    const result = JSON.parse(out.slice(out.indexOf("{")));
    expect(result.pass).toBe(true);
    expect(result.assertions.config_phase_then_second_load_admitted_without_allow_duplicates).toBe(true);
    expect(result.assertions.no_trusted_types_violation).toBe(true);
    expect(result.phases).toEqual(["install", "config", "loaded", "configured"]);
  }, 120000);
});
