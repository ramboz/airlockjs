// Spec 067-07 (ADR-0062 point 2): the host-collected stock-context channel.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAirlock } from "../core/airlock.js";
import { createConnectorHost } from "../core/connector-host.js";
import {
  collectStockContext,
  governStockContext,
  createStockContextStore,
  EMPTY_STOCK_CONTEXT,
  STOCK_CONTEXT_GROUPS,
} from "../core/stock-context.js";
import { stockContextXdm } from "../adapters/eds/before-event-send.js";
import { applyStockContextToShims } from "../connectors/alloy/stock-shim.js";

const fakeWin = (over = {}) => ({
  location: {
    href: "https://shop.example/p/1?q=2#top", origin: "https://shop.example", protocol: "https:",
    host: "shop.example", hostname: "shop.example", pathname: "/p/1", search: "?q=2", hash: "#top",
  },
  document: { referrer: "https://ref.example/", title: "Product" },
  screen: { width: 1920, height: 1080, colorDepth: 24, orientation: { type: "landscape-primary" } },
  devicePixelRatio: 2,
  innerWidth: 1000,
  innerHeight: 700,
  navigator: {
    userAgent: "UA/1", language: "fr-FR", languages: ["fr-FR", "en"], cookieEnabled: true, doNotTrack: null,
    userAgentData: { platform: "macOS", mobile: false, brands: [{ brand: "Chromium", version: "130" }] },
  },
  ...over,
});
const now = () => new Date(2026, 10, 13, 14, 9, 15, 42);

describe("collectStockContext", () => {
  it("stock default: all groups, flat structured-cloneable records", () => {
    const ctx = collectStockContext({ win: fakeWin(), now });
    expect(Object.keys(ctx)).toEqual([...STOCK_CONTEXT_GROUPS]);
    expect(ctx.web).toMatchObject({ url: "https://shop.example/p/1?q=2#top", referrer: "https://ref.example/", pathname: "/p/1" });
    expect(ctx.device).toMatchObject({ screenWidth: 1920, screenHeight: 1080, screenOrientation: "landscape-primary" });
    expect(ctx.environment).toMatchObject({ viewportWidth: 1000, language: "fr-FR", platform: "macOS", brands: ["Chromium/130"] });
    expect(ctx.placeContext.localTime).toMatch(/^2026-11-13T14:09:15\.042[+-]\d\d:\d\d$/);
    expect(structuredClone(ctx)).toEqual(ctx);
  });

  it("omits what the page cannot supply instead of faking it", () => {
    const ctx = collectStockContext({ win: { location: { href: "https://a.example/" } }, now });
    expect(ctx.web).toEqual({ url: "https://a.example/" });
    expect(ctx.device).toEqual({});
  });

  it("narrowed opt-in: only the listed groups; unknown names ignored", () => {
    const ctx = collectStockContext({ groups: ["web", "nope"], win: fakeWin(), now });
    expect(Object.keys(ctx)).toEqual(["web"]);
    expect(collectStockContext({ groups: [], win: fakeWin(), now })).toEqual({});
  });

  it("site denylist (group.field) strips a field; credentials-named fields never cross", () => {
    const ctx = collectStockContext({ denylist: ["web.referrer"], win: fakeWin(), now });
    expect(ctx.web.referrer).toBeUndefined();
    expect(ctx.web.url).toBeDefined();
    // the built-in credentials list runs on every record: it is not optional
    const bare = collectStockContext({ denylist: ["screenWidth"], win: fakeWin(), now });
    expect(bare.device.screenWidth).toBeUndefined();
    expect(bare.device.screenHeight).toBe(1080);
  });

  it("the built-in credentials denylist always applies, whatever the site passes", () => {
    const dirty = { web: { url: "u", password: "x", CVV: "1" }, device: { ssn: "2" } };
    for (const deny of [undefined, [], null, ["web.url"]]) {
      const out = governStockContext(dirty, deny);
      expect(out.web.password).toBeUndefined();
      expect(out.web.CVV).toBeUndefined();
      expect(out.device.ssn).toBeUndefined();
    }
  });

  it("an explicit built-in override (067-09) is honored", () => {
    const dirty = { web: { password: "x", url: "u" } };
    expect(governStockContext(dirty, [], []).web.password).toBe("x");
  });

  it("a throwing page getter does not break collection", () => {
    const win = fakeWin();
    Object.defineProperty(win, "screen", { get() { throw new Error("boom"); } });
    expect(collectStockContext({ win, now }).device).toEqual({});
  });
});

describe("chamber-side store / connector host read function", () => {
  it("unset channel reads as an explicit empty value", () => {
    expect(createStockContextStore().read()).toBe(EMPTY_STOCK_CONTEXT);
    const host = createConnectorHost(() => ({ manifest: {}, init() {}, handle: () => [] }), {});
    expect(host.readStockContext()).toEqual({});
  });

  it("accepts a stock-context message and ignores other types", () => {
    const host = createConnectorHost(() => ({ manifest: {}, init() {}, handle: () => [] }), {});
    expect(host.acceptStockContext({ type: "events" })).toBe(false);
    expect(host.acceptStockContext({ type: "stock-context", context: { web: { url: "u" }, junk: { a: 1 } } })).toBe(true);
    expect(host.readStockContext()).toEqual({ web: { url: "u" } });
    expect(Object.isFrozen(host.readStockContext())).toBe(true);
  });
});

class FakeWorker {
  constructor() { FakeWorker.last = this; this.messages = []; }
  postMessage(m) { this.messages.push(m); }
  terminate() {}
}
const listeners = new Map();
const base = { trackers: 1, workFactor: 0, endpoints: ["https://t0.example/collect"], ctx: { clientId: "1.2", sessionId: "3" }, unloadCritical: [] };

describe("createAirlock stockContext channel", () => {
  beforeEach(() => {
    listeners.clear();
    vi.useFakeTimers();
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("requestIdleCallback", (fn) => setTimeout(fn, 0));
    vi.stubGlobal("addEventListener", (t, fn) => listeners.set(t, [...(listeners.get(t) || []), fn]));
    vi.stubGlobal("removeEventListener", (t, fn) => {
      const rest = (listeners.get(t) || []).filter((f) => f !== fn);
      if (rest.length) listeners.set(t, rest); else listeners.delete(t);
    });
    const w = fakeWin();
    for (const k of ["location", "document", "screen", "navigator"]) vi.stubGlobal(k, w[k]);
    vi.stubGlobal("devicePixelRatio", 2);
    vi.stubGlobal("innerWidth", 1000);
    vi.stubGlobal("innerHeight", 700);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const eventsOf = (w) => w.messages.filter((m) => m.type === "events");

  it("is off by default: no extra message", () => {
    createAirlock(base);
    expect(FakeWorker.last.messages.map((m) => m.type)).toEqual(["init"]);
    expect([...listeners.keys()].sort()).toEqual(["pagehide", "visibilitychange"]); // only the pre-existing unload listeners
  });

  it("posts a dedicated message at boot; the event batches are byte-identical with and without it", async () => {
    const run = async (opts) => {
      const a = createAirlock({ ...base, ...opts });
      a.push({ event: "page_view", a: 1 });
      a.flushNow();
      const w = FakeWorker.last;
      a.dispose();
      return w;
    };
    const off = await run({});
    const on = await run({ stockContext: true });
    const strip = (m) => JSON.stringify(eventsOf(m).map((e) => e.batch.map(({ ts: _t, ...d }) => d)));
    expect(strip(on)).toBe(strip(off));
    const ctxMsgs = on.messages.filter((m) => m.type === "stock-context");
    expect(ctxMsgs).toHaveLength(1);
    expect(Object.keys(ctxMsgs[0].context)).toEqual([...STOCK_CONTEXT_GROUPS]);
    expect(JSON.stringify(eventsOf(on))).not.toContain("shop.example");
  });

  it("narrowed config posts only the listed groups", () => {
    createAirlock({ ...base, stockContext: { groups: ["web"] } });
    const m = FakeWorker.last.messages.find((x) => x.type === "stock-context");
    expect(Object.keys(m.context)).toEqual(["web"]);
  });

  it("re-collects debounced off the handler on a change, only when something changed", () => {
    const a = createAirlock({ ...base, stockContext: true });
    const count = () => FakeWorker.last.messages.filter((m) => m.type === "stock-context").length;
    listeners.get("resize")[0]();
    listeners.get("resize")[0]();
    expect(count()).toBe(1); // handler did no collection
    vi.advanceTimersByTime(200);
    expect(count()).toBe(1); // nothing but the clock changed
    vi.stubGlobal("innerWidth", 500);
    listeners.get("resize")[0]();
    vi.advanceTimersByTime(200);
    expect(count()).toBe(2);
    a.dispose();
    expect(listeners.has("resize")).toBe(false);
    FakeWorker.last.messages.length = 0;
    a.refreshStockContext();
    expect(FakeWorker.last.messages).toEqual([]);
  });

  it("sends nothing to a vendor itself: no fetch during collection", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    createAirlock({ ...base, stockContext: true });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("measured zero viewport dimensions (WIRE-01 / SR-30.3)", () => {
  const withRoot = (root) => fakeWin({ document: { documentElement: root } });
  const project = (ctx) => {
    const t = { location: {}, document: {}, documentElement: {}, screen: {}, window: {}, navigator: {} };
    applyStockContextToShims(t, ctx, ["environment"]);
    return { shim: t, xdm: stockContextXdm(ctx, ["environment"]) };
  };

  it("keeps a measured zero root dimension through both projections, each dimension independently", () => {
    const ctx = collectStockContext({ win: withRoot({ clientWidth: 0, clientHeight: 500 }), now });
    expect(ctx.environment).toMatchObject({ viewportWidth: 0, viewportHeight: 500 });
    const { shim, xdm } = project(ctx);
    expect(shim.documentElement).toMatchObject({ clientWidth: 0, clientHeight: 500 });
    expect(shim.window).toMatchObject({ innerWidth: 0, innerHeight: 500 });
    expect(xdm.environment.browserDetails).toEqual({ viewportWidth: 0, viewportHeight: 500 });

    const h = collectStockContext({ win: withRoot({ clientWidth: 400, clientHeight: 0 }), now });
    expect(h.environment).toMatchObject({ viewportWidth: 400, viewportHeight: 0 });
    const hp = project(h);
    expect(hp.shim.documentElement).toMatchObject({ clientWidth: 400, clientHeight: 0 });
    expect(hp.shim.window).toMatchObject({ innerWidth: 400, innerHeight: 0 });
    expect(hp.xdm.environment.browserDetails).toEqual({ viewportWidth: 400, viewportHeight: 0 });
  });

  it("does not read the window fallback when the root dimensions are usable", () => {
    const win = fakeWin({ document: { documentElement: { clientWidth: 0, clientHeight: 500 } } });
    for (const k of ["innerWidth", "innerHeight"]) Object.defineProperty(win, k, { get() { throw new Error(`read ${k}`); } });
    expect(collectStockContext({ win, now }).environment).toMatchObject({ viewportWidth: 0, viewportHeight: 500 });
  });

  it("keeps a zero root even when the window dimensions are positive", () => {
    const ctx = collectStockContext({ win: withRoot({ clientWidth: 0, clientHeight: 0 }), now });
    expect(ctx.environment).toMatchObject({ viewportWidth: 0, viewportHeight: 0 });
  });

  it("nonzero root values and the window fallback for other falsy root values are unchanged", () => {
    expect(collectStockContext({ win: withRoot({ clientWidth: 800, clientHeight: 600 }), now }).environment).toMatchObject({ viewportWidth: 800, viewportHeight: 600 });
    for (const bad of [undefined, null, false, "", NaN]) {
      const ctx = collectStockContext({ win: withRoot({ clientWidth: bad, clientHeight: bad }), now });
      expect(ctx.environment).toMatchObject({ viewportWidth: 1000, viewportHeight: 700 });
    }
    expect(collectStockContext({ win: fakeWin(), now }).environment).toMatchObject({ viewportWidth: 1000, viewportHeight: 700 });
  });
});

describe("device orientation fallback (071-04 / SR-30.2)", () => {
  const scr = (orientation) => ({ width: 1920, height: 1080, colorDepth: 24, orientation });
  const media = (answers) => vi.fn(function (q) { return { matches: answers[q] === true }; });
  const PORTRAIT = "(orientation: portrait)";
  const LANDSCAPE = "(orientation: landscape)";
  const collect = (win, groups, denylist) => collectStockContext({ win, now, groups, denylist });
  const projected = (ctx) => {
    const t = { location: {}, document: {}, documentElement: {}, screen: {}, window: {}, navigator: {} };
    applyStockContextToShims(t, ctx, ["device"]);
    return { shim: t.screen.orientation, xdm: stockContextXdm(ctx, ["device"]).device };
  };

  it("uses the portrait then landscape query when the property is missing, bound to the page", () => {
    const matchMedia = media({ [PORTRAIT]: true });
    const win = fakeWin({ screen: scr(undefined), matchMedia });
    const ctx = collect(win);
    expect(ctx.device).toMatchObject({ screenOrientation: "portrait", screenWidth: 1920, screenHeight: 1080, colorDepth: 24 });
    expect(matchMedia.mock.calls).toEqual([[PORTRAIT]]);
    expect(matchMedia.mock.contexts[0]).toBe(win);
    const { shim, xdm } = projected(ctx);
    expect(shim).toEqual({ type: "portrait" });
    expect(xdm.screenOrientation).toBe("portrait");

    const land = media({ [LANDSCAPE]: true });
    expect(collect(fakeWin({ screen: scr(null), matchMedia: land })).device.screenOrientation).toBe("landscape");
    expect(land.mock.calls).toEqual([[PORTRAIT], [LANDSCAPE]]);
  });

  it("falls back for an unrecognized property: bad prefix, non-string, empty", () => {
    for (const type of ["portraitX", "natural-primary", "", 5, undefined]) {
      const win = fakeWin({ screen: scr({ type }), matchMedia: media({ [PORTRAIT]: true }) });
      expect(collect(win).device.screenOrientation).toBe("portrait");
    }
    const win = fakeWin({ screen: scr({ type: "portraitX" }), matchMedia: media({}) });
    expect(collect(win).device).not.toHaveProperty("screenOrientation");
  });

  it("keeps a recognized property byte-for-byte and never consults the fallback", () => {
    for (const type of ["landscape-primary", "portrait-secondary", "portrait", "landscape-foo-bar"]) {
      const matchMedia = media({ [PORTRAIT]: true });
      expect(collect(fakeWin({ screen: scr({ type }), matchMedia })).device.screenOrientation).toBe(type);
      expect(matchMedia).not.toHaveBeenCalled();
    }
  });

  it("omits only orientation when the fallback is absent, non-callable or has no match", () => {
    for (const matchMedia of [undefined, "nope", { matches: true }, media({})]) {
      const dev = collect(fakeWin({ screen: scr(undefined), matchMedia })).device;
      expect(dev).not.toHaveProperty("screenOrientation");
      expect(dev).toMatchObject({ screenWidth: 1920, screenHeight: 1080, colorDepth: 24, pixelRatio: 2 });
    }
    const noScreen = fakeWin({ screen: undefined, matchMedia: media({ [PORTRAIT]: true }) });
    expect(collect(noScreen).device).toEqual({ pixelRatio: 2 });
  });

  it("a throwing or malformed fallback drops only orientation with a redacted warning", () => {
    const secret = "SECRET-FIXTURE";
    const bad = [
      vi.fn(() => { throw new Error(secret); }),
      vi.fn(() => null),
      vi.fn(() => ({ matches: secret })),
      vi.fn(() => secret),
      "getter",
    ];
    for (const matchMedia of bad) {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const win = fakeWin({ screen: scr({ type: "x" }), matchMedia });
      if (matchMedia === "getter") Object.defineProperty(win, "matchMedia", { get() { throw new Error(secret); } });
      const dev = collect(win).device;
      expect(dev).not.toHaveProperty("screenOrientation");
      expect(dev).toMatchObject({ screenWidth: 1920, colorDepth: 24, pixelRatio: 2 });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(secret);
      warn.mockRestore();
    }
  });

  it("reads `matches` once per query", () => {
    let reads = 0;
    const matchMedia = () => ({ get matches() { reads += 1; return reads === 1; } });
    expect(collect(fakeWin({ screen: scr(undefined), matchMedia })).device.screenOrientation).toBe("portrait");
    expect(reads).toBe(1);
  });

  it("respects group exclusion and the denylist", () => {
    const matchMedia = media({ [PORTRAIT]: true });
    const win = fakeWin({ screen: scr(undefined), matchMedia });
    expect(collect(win, ["web"])).not.toHaveProperty("device");
    expect(matchMedia).not.toHaveBeenCalled();
    const denied = collect(win, ["device"], ["screenOrientation"]);
    expect(denied.device).not.toHaveProperty("screenOrientation");
    expect(denied.device).toMatchObject({ screenWidth: 1920 });
  });
});
