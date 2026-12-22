// 072-08 S6f f-4 stage 4a: the head builder refuses what initMartech refuses (so no hub is left running for a boot that will be rejected),
// the decline flag is only written on opted-in pages, and the loader defers martech-core when a head early boot is running.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { buildEarlyInit } from "../adapters/eds/early-init.js";
import { createMartech } from "../adapters/eds/martech.js";
import { earlyBoot } from "../adapters/eds/early-boot.js";

const OPTS = { bundleUrl: "https://airlock.example/alloy.js", datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "ORG@AdobeOrg" };
const mk = () => { const posts = []; return { posts, postMessage: (m) => posts.push(m), addEventListener() {}, terminate() {} }; };

describe("R5: the head builder refuses what initMartech refuses", () => {
  it.each([
    ["shouldProcessEvent", { shouldProcessEvent: () => true }, /shouldProcessEvent/],
    ["a function nested in the click collection config", { clickCollection: { filterClickDetails() {} } }, /function|callback/i],
    ["a function in a list", { context: [() => "web"] }, /context/],
    ["a missing org", { orgId: "" }, /orgId/],
  ])("refuses %s and names why", (_n, extra, why) => {
    const r = buildEarlyInit({ ...OPTS, ...extra });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(why);
  });

  it("starts nothing for a refused config, so the page's own initMartech rejects exactly as it does today", () => {
    const hub = mk();
    const win = { __airlockHubOptIn: true, __airlockEarly: { v: 1, options: { ...OPTS, clickCollection: { filterClickDetails() {} } } }, __airlockPrestart: { claim: () => hub } };
    expect(earlyBoot({ win, location: { href: "https://s.test/p" }, document: { cookie: "" } }).started).toBe(false);
    expect(hub.posts).toEqual([]);
    expect(win.__airlockEarlyHub).toBeUndefined();
  });

  it("records the reason for a host-owned option on window.__airlockEarlyFallback", () => {
    const win = { __airlockHubOptIn: true, __airlockEarly: { v: 1, options: { ...OPTS, allowEdgeConfigOverrides: true } }, __airlockPrestart: { claim: () => mk() } };
    earlyBoot({ win, location: { href: "https://s.test/p" }, document: { cookie: "" } });
    expect(win.__airlockEarlyFallback).toMatch(/allowEdgeConfigOverrides/);
  });
});

describe("loader (I1, de-eager core)", () => {
  let coreImports;
  beforeEach(() => {
    vi.resetModules();
    coreImports = 0;
    vi.stubGlobal("location", { href: "https://s.test/p" });
    vi.stubGlobal("document", { cookie: "", referrer: "" });
    vi.doMock("../adapters/eds/martech-core.js", () => { coreImports += 1; return { initMartech: async () => {}, updateUserConsent: async () => ({}) }; });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock("../adapters/eds/martech-core.js"); });
  const flush = () => new Promise((r) => setTimeout(r, 5));
  const cfg = { datastreamId: "d", orgId: "O@AdobeOrg" };

  it("I1: a page that never opted in is not marked as having declined", async () => {
    vi.stubGlobal("window", {});
    const m = await import("../adapters/eds/martech-loader.js");
    await m.initMartech(cfg, {});
    expect(window.__airlockEarlyDeclined).toBeUndefined();
  });

  it("I1: an opted-in page is marked", async () => {
    vi.stubGlobal("window", { __airlockHubOptIn: true });
    const m = await import("../adapters/eds/martech-loader.js");
    await m.initMartech(cfg, {});
    expect(window.__airlockEarlyDeclined).toBe(true);
  });

  it("without a head early boot the library is fetched at once, as before", async () => {
    vi.stubGlobal("window", {});
    await import("../adapters/eds/martech-loader.js");
    await flush();
    expect(coreImports).toBe(1);
  });

  it("an opted-in page that declared an early config does not fetch the library during the boot race (the declaration is set synchronously)", async () => {
    vi.stubGlobal("window", { __airlockHubOptIn: true, __airlockEarly: { v: 1, options: {} } });
    await import("../adapters/eds/martech-loader.js");
    await flush();
    expect(coreImports).toBe(0);
  });

  it("a declaration without the opt-in does not defer the library", async () => {
    vi.stubGlobal("window", { __airlockEarly: { v: 1, options: {} } });
    await import("../adapters/eds/martech-loader.js");
    await flush();
    expect(coreImports).toBe(1);
  });

  it("with a head early boot running the library is not fetched until the page calls in", async () => {
    vi.stubGlobal("window", { __airlockEarlyHub: { session: { consent() {} } }, __airlockHub: {} });
    const m = await import("../adapters/eds/martech-loader.js");
    await flush();
    expect(coreImports).toBe(0);
    await m.initMartech(cfg, { airlock: { hubSession: true } });
    expect(coreImports).toBe(1);
  });
});

describe("demo head", () => {
  it("preloads martech-core only when the hub opt-in is off", async () => {
    const { readFileSync } = await import("node:fs");
    const html = readFileSync(new URL("../demos/eds-target/index.html", import.meta.url), "utf8");
    expect(html).not.toMatch(/<link[^>]*modulepreload[^>]*martech-core/);
    expect(html).toMatch(/\} else \{[^}]*martech-core\.js/);
  });
});

describe("R1: initMartech rejects the same way with and without the hub markers", () => {
  const WEB = { datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "ORG@AdobeOrg" };
  const AIR = { bundleUrl: "https://airlock.example/alloy.js" };
  const CASES = [
    ["shouldProcessEvent in the web config", { ...WEB, shouldProcessEvent: () => true }, { airlock: AIR }],
    ["shouldProcessEvent in the martech config", WEB, { airlock: AIR, shouldProcessEvent: () => true }],
    ["shouldProcessEvent that is not a function", { ...WEB, shouldProcessEvent: 1 }, { airlock: AIR }],
    ["a nested function", { ...WEB, clickCollection: { filterClickDetails() {} } }, { airlock: AIR }],
    ["onBeforeEventSend", { ...WEB, onBeforeEventSend() {} }, { airlock: AIR }],
    ["no datastream", { orgId: "ORG@AdobeOrg" }, { airlock: AIR }],
    ["no org", { datastreamId: WEB.datastreamId }, { airlock: AIR }],
    ["no bundleUrl", WEB, {}],
  ];
  const outcome = async (web, mc) => {
    try { await createMartech(undefined, { onDiagnostic() {}, boot: async () => { throw new Error("must not boot"); } }).initMartech(web, mc); return null; } catch (e) { return { name: e.constructor.name, message: e.message }; }
  };
  const run = async (web, mc, marked) => {
    const keys = ["__airlockHubOptIn", "__airlockHubSession", "__airlockEarlyHub", "__airlockEarly"];
    const prior = keys.map((k) => globalThis[k]);
    if (marked) { globalThis.__airlockHubOptIn = true; globalThis.__airlockHubSession = true; globalThis.__airlockEarlyHub = { session: {} }; globalThis.__airlockEarly = { v: 1, options: {} }; }
    try { return await outcome(web, mc); } finally { keys.forEach((k, i) => { if (prior[i] === undefined) delete globalThis[k]; else globalThis[k] = prior[i]; }); }
  };
  it.each(CASES)("%s: the same error class and message in hub mode", async (_n, web, mc) => {
    const plain = await run(web, mc, false);
    expect(plain).not.toBeNull();
    expect(await run(web, mc, true)).toEqual(plain);
  });
});
