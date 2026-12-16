// Config-boot alloy — spec 033-02 (the analytics vertical). `boot({ connectors:
// [{ type: "alloy", bundleUrl, … }] })` boots Adobe/alloy through the wrapped-SDK
// path: bootAlloy constructs airlock's CLASSIC alloy chamber Worker (adopter-owns the
// Worker), loads the ADOPTER-SUPPLIED stock bundle via `bundleUrl` (ADR-0016), wires
// core/wrapped-sdk-host.js, and returns a COMPOSITE-COMPATIBLE handle. Behavioral
// tests over a FakeWorker (mirrors test/eds-boot-config.test.js) — the real-Worker +
// real-bundle browser boot is the deploy/creds-gated residual (slice § Residual);
// rig/alloy-csp.mjs proves the CSP-load mechanism.
//
//   AC2 — bootAlloy: Worker construction (classic, adopter-owned + torn down),
//         caps wiring, a composite-compatible handle, push serialized through the
//         host's single-slot driveEvent.
//   AC3 — {type:"alloy"} dispatch in boot(config): KNOWN_CONNECTOR_TYPES, entry
//         validation (bundleUrl required), the strict consent seam gate, and the
//         composite fan-out gate (alloy sees page_view only).
//   AC6 — end-to-end: boot alloy from a config → drive page_view → the intercepted
//         interact is dispatched via the seam (+ ECID write-back); a SECOND page_view
//         ALSO reaches the seam (witnesses the AC2 host extension — no hang on #2).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { boot, bootAlloy } from "../adapters/eds/index.js";

// 071-82 (ADR-0074): a page can no longer hand `bootAlloy` a link filter (the error contract is pinned in adobe-071-82-page-override.test.js).
// The main-thread link-click listener below is still in place until 071-84 moves the filters into the chamber, so this file lets the
// listener tests keep proving it by switching off only the page function check.
vi.mock("../adapters/eds/chamber-config.js", async (importOriginal) => ({ ...(await importOriginal()), assertNoPageFunctions: () => {} }));
import { reservePersonalization } from "../adapters/eds/reserve-personalization.js";
import { shapeAlloyConsent } from "../connectors/alloy/consent.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { captureUnhandled } from "./helpers/capture-unhandled.js";
import { createInspectorCollector } from "../core/inspector/collector.js";

const REPO = fileURLToPath(new URL("..", import.meta.url));

// Delegating spy on the real renderer's `render` (071-13 repair): behavior is unchanged, it only counts the calls
// so a test can prove the real render path was (or was not) reached.
const renderSpy = vi.hoisted(() => vi.fn());
vi.mock("../adapters/eds/personalization-render.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createPropositionRenderer: (...args) => {
      const renderer = actual.createPropositionRenderer(...args);
      const original = renderer.render;
      renderer.render = function (...a) { renderSpy(...a); return original.apply(this, a); };
      return renderer;
    },
  };
});

const BUNDLE_URL = "https://airlock.example/scripts/airlock/vendor/alloy.js";
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const ECID = "07430525002133203327640620273122850896";
const DATASTREAM_ID = "12345678-1234-1234-1234-123456789012"; // the honest, host-pinned datastream (configId)
const ATTACKER_DS = "99999999-9999-9999-9999-999999999999"; // a re-tenant attacker's datastream
// 067-03: these suites cover the round trip, not the default hold, so they opt out of it; the
// hold itself is pinned in alloy-consent-hold.test.js.
const alloyEntry = (extra = {}) => ({ type: "alloy", bundleUrl: BUNDLE_URL, datastreamId: DATASTREAM_ID, orgId: "ORG@AdobeOrg", consentHold: false, ...extra });

// The interact URL the (round-trip) chamber emits. Default (null) is the HONEST interact —
// the real Edge routes by `configId` (013-03), so it carries `?configId=<the configured
// datastreamId>`. A security test overrides this to model a re-tenant (attacker configId)
// or an off-floor destination; reset to null (honest) in each RoundTrip describe's beforeEach.
let interactUrlFor = null;

// A plain recording Worker: records postMessage + lets the test emit() chamber
// messages (mirrors test/wrapped-sdk-host.test.js's makeFakeChamber, in Worker shape).
class RecordingWorker {
  constructor(url, opts) {
    RecordingWorker.instances.push(this);
    this.url = String(url);
    this.opts = opts;
    this.messages = [];
    this.handlers = [];
    this.terminated = 0;
  }
  postMessage(m) { this.messages.push(m); if (m.type === "init") queueMicrotask(() => { this.emit({ type: "phase", name: "loaded" }); this.emit({ type: "link-filters", modern: false, legacy: false }); }); }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener(type, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() { this.terminated++; }
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
}
RecordingWorker.instances = [];

// A self-reacting chamber Worker for the AC6 round-trip: init→configured; each event
// →intercepted-fetch(interact); on the host's response→cookie-writeback(ECID)+result.
// Each hop is scheduled on a macrotask so the host's async caps.egress.dispatch settles.
// Models a slow host: the chamber's interact reaches the seam this many ms after its event.
let interactDelayMs = 0;
class RoundTripAlloyWorker {
  constructor(url, opts) {
    RoundTripAlloyWorker.instances.push(this);
    this.url = String(url);
    this.opts = opts;
    this.messages = [];
    this.handlers = [];
    this.terminated = 0;
    this.seq = 0;
  }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() { this.terminated++; }
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") {
      this.datastreamId = (m.config && m.config.datastreamId) || null; // the chamber's configured datastream
      setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    } else if (m.type === "event") {
      const id = "af-" + (++this.seq);
      const body = JSON.stringify({ events: [{ xdm: { eventType: "web.webpagedetails.pageViews" } }], query: { identity: { fetch: ["ECID"] } } });
      // Honest interact carries the configured datastream as ?configId (013-03: the Edge routes
      // by configId); a security test overrides interactUrlFor to model a re-tenant / off-floor URL.
      const url = interactUrlFor ? interactUrlFor(this.datastreamId) : `${INTERACT}?configId=${this.datastreamId}`;
      setTimeout(() => this.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: { "content-type": "application/json" }, body }), interactDelayMs);
    } else if (m.type === "intercepted-fetch-response") {
      setTimeout(() => {
        // spec 035-01 finding: the AMCV_ cookie NAME carries the org id with its
        // "@" PERCENT-ENCODED (%40) — mirroring how kndctr_ already transforms it
        // to "_" (rig/alloy-live-reprobe.mjs's grounded redaction note) — real
        // alloy avoids a literal "@" in a cookie NAME (an RFC 6265 token
        // separator, `core/cookie-scope.js`'s isValidCookieName). A raw "@" here
        // was this fixture's pre-035-01 simplification; %40 is the realistic
        // on-the-wire shape AND a valid token, so this write-back still survives
        // the new name-scope + validation gate (035-01 AC2/AC5 no-regression).
        this.emit({ type: "cookie-writeback", value: `AMCV_TEST%40AdobeOrg=MCMID|${ECID}; Domain=airlock.example; Path=/; Secure; SameSite=None` });
        this.emit({ type: "result", summary: { booted: true }, ready: [] });
      }, 0);
    }
  }
}
RoundTripAlloyWorker.instances = [];

// 033-03: a self-reacting chamber Worker that, on a SUCCESSFUL interact (status 200),
// emits a `{type:"decisions"}` message carrying a __view__ Target proposition as DATA
// (the real chamber's `granted.decisions.deliver` path) BEFORE `result` — then the host
// applies it host-side via reserveSpace (the worker touches no DOM). On a HELD interact
// (status 0 — the consent/config-integrity/ceiling seam bit), it emits NO decisions
// (all-or-nothing, AC6).
const DECISION_HTML = '<div class="airlock-hero" style="height:180px">Personalized above the fold</div>';
class DecisionsAlloyWorker {
  constructor(url, opts) {
    DecisionsAlloyWorker.instances.push(this);
    this.url = String(url);
    this.opts = opts;
    this.messages = [];
    this.handlers = [];
    this.terminated = 0;
    this.seq = 0;
    this.proposition = {
      id: "AT:airlock-1",
      scope: "__view__",
      scopeDetails: { decisionProvider: "TGT", activity: { id: "act-1" }, experience: { id: "exp-0" } },
      items: [{ id: "i1", schema: "https://ns.adobe.com/personalization/html-content-item", data: { format: "text/html", content: DECISION_HTML } }],
    };
  }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() { this.terminated++; }
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") {
      this.datastreamId = (m.config && m.config.datastreamId) || null;
      setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    } else if (m.type === "event") {
      const id = "af-" + (++this.seq);
      const body = JSON.stringify({ events: [{ xdm: { eventType: "web.webpagedetails.pageViews" } }] });
      const url = interactUrlFor ? interactUrlFor(this.datastreamId) : `${INTERACT}?configId=${this.datastreamId}`;
      setTimeout(() => this.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: {}, body }), 0);
    } else if (m.type === "intercepted-fetch-response") {
      setTimeout(() => {
        // A SUCCESSFUL interact → alloy returned Target propositions as DATA (renderDecisions:false),
        // which the chamber posts as `{type:"decisions"}`. A HELD interact (status 0) → nothing.
        if (m.status === 200) this.emit({ type: "decisions", decisions: [{ scope: "__view__", content: this.proposition }] });
        this.emit({ type: "result", summary: { booted: true }, ready: [] });
      }, 0);
    }
  }
}
DecisionsAlloyWorker.instances = [];

// 034-01 (coarse-consent split): a self-reacting chamber Worker that drives the
// REAL delegate + seam path. On init it runs the REAL `shapeAlloyConsent` over
// the init `consent` vector to derive alloy's single `collect` switch — modeling
// alloy's own `awaitConsent()` gate (`createEventManager.js:70` gates the send at
// `:99`; `createConsentStateMachine.js` `awaitOut` rejects on `collect:"n"`). So:
//   - `collect:"y"` → alloy SENDS → the worker fires an intercepted-fetch shaped
//     like real alloy@2.35.0 on a FRESH boot (PER-EVENT `events[].query.
//     personalization` + TOP-LEVEL `query.identity.fetch` + analytics XDM); the
//     TRUSTED seam then strips the personalization query iff pzn is un-granted.
//   - `collect:"n"` → alloy SUPPRESSES the interact UPSTREAM of the seam → the
//     worker fires NO intercepted-fetch (only settles the event) — so a
//     final-body check alone cannot tell "sent+stripped" from "suppressed": the
//     e2e asserts the intercepted-fetch actually FIRED for analytics-yes/pzn-no.
// Decisions are derived from the EDGE RESPONSE (as real alloy does): the
// personalization-aware fetch mock returns propositions ONLY when the DISPATCHED
// request still carried the personalization query — so a seam-stripped
// analytics-only interact yields NO decisions → no fill.
class CoarseSplitAlloyWorker {
  constructor(url, opts) {
    CoarseSplitAlloyWorker.instances.push(this);
    this.url = String(url);
    this.opts = opts;
    this.messages = [];
    this.handlers = [];
    this.terminated = 0;
    this.seq = 0;
    this.collectVal = "y"; // set on init from the REAL shapeAlloyConsent(consent)
    this.proposition = {
      id: "AT:airlock-1",
      scope: "__view__",
      scopeDetails: { decisionProvider: "TGT", activity: { id: "act-1" }, experience: { id: "exp-0" } },
      items: [{ id: "i1", schema: "https://ns.adobe.com/personalization/html-content-item", data: { format: "text/html", content: DECISION_HTML } }],
    };
  }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() { this.terminated++; }
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") {
      this.datastreamId = (m.config && m.config.datastreamId) || null;
      // The REAL in-chamber delegate: shape the init consent vector into alloy's
      // collect switch. undefined (no consent wired) → alloy's default-"in" → "y".
      const shaped = shapeAlloyConsent(m.consent);
      this.collectVal = shaped ? shaped.consent[0].value.collect.val : "y";
      setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    } else if (m.type === "event") {
      const id = "af-" + (++this.seq);
      if (this.collectVal !== "y") {
        // alloy's awaitConsent REJECTS on collect:"n" — the interact is
        // SUPPRESSED upstream of the seam (no intercepted-fetch). Settle the
        // host's driveEvent via a result (the sendEvent rejection → dropped).
        setTimeout(() => this.emit({ type: "result", summary: { booted: true, sendEventSettled: "rejected: The user declined consent." }, ready: [] }), 0);
        return;
      }
      // Real-alloy fresh-boot shape: PER-EVENT personalization query + TOP-LEVEL ECID fetch + analytics XDM.
      const body = JSON.stringify({
        events: [{
          xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { URL: "https://site/x", name: "x" } } },
          query: { personalization: { schemas: ["https://ns.adobe.com/personalization/html-content-item"], decisionScopes: ["__view__"], surfaces: ["web://site/x"] } },
        }],
        query: { identity: { fetch: ["ECID"] } },
      });
      const url = interactUrlFor ? interactUrlFor(this.datastreamId) : `${INTERACT}?configId=${this.datastreamId}`;
      setTimeout(() => this.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: { "content-type": "application/json" }, body }), 0);
    } else if (m.type === "intercepted-fetch-response") {
      setTimeout(() => {
        if (m.status === 200) {
          let resp;
          try { resp = JSON.parse(m.body || "{}"); } catch (e) { resp = {}; }
          const handles = Array.isArray(resp.handle) ? resp.handle.filter((h) => h && h.type === "personalization:decisions") : [];
          if (handles.length) this.emit({ type: "decisions", decisions: [{ scope: "__view__", content: this.proposition }] });
        }
        this.emit({ type: "result", summary: { booted: true }, ready: [] });
      }, 0);
    }
  }
}
CoarseSplitAlloyWorker.instances = [];

// A fetch mock modeling the real Edge for the 034-01 e2e: it returns a
// `personalization:decisions` handle ONLY when the dispatched request body still
// carries a personalization query (i.e. NOT seam-stripped). It records each
// request body so the e2e can assert the analytics-only body shape.
function makePersonalizationAwareFetch(seenBodies) {
  return vi.fn((url, opts) => {
    const body = opts && opts.body != null ? String(opts.body) : "";
    if (seenBodies) seenBodies.push(body);
    const hasPzn = body.includes('"personalization"');
    const respBody = hasPzn
      ? JSON.stringify({ handle: [{ type: "personalization:decisions", payload: [] }] })
      : JSON.stringify({ handle: [] });
    return Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => respBody });
  });
}

const alloyWorker = () => RecordingWorker.instances.find((w) => w.url.includes("alloy-chamber.worker.js"));

// A fake document driving the real reserveSpace sizing path (no DOM in node/vitest).
function makeReserveDoc({ present = true } = {}) {
  const el = { style: {}, _attrs: {}, setAttribute(k, v) { this._attrs[k] = v; }, getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; } };
  return { el, querySelector: () => (present ? el : null) };
}
const initOf = (w) => w.messages.find((m) => m.type === "init");
const eventsOf = (w) => w.messages.filter((m) => m.type === "event");

const waitFor = async (pred, { timeout = 1000, interval = 5 } = {}) => {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeout) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, interval));
  }
};

// A test must not end with an interact still in flight: its egress would land in the NEXT
// test's fetch stub (a late, unrelated call that a zero-egress assertion then blames on the
// seam). Every posted `event` must have been answered by its `intercepted-fetch-response`.
afterEach(() => {
  interactDelayMs = 0;
  for (const w of RoundTripAlloyWorker.instances) {
    const events = w.messages.filter((m) => m.type === "event").length;
    const answered = w.messages.filter((m) => m.type === "intercepted-fetch-response").length;
    expect(answered, "interact still in flight when the test ended").toBe(events);
  }
});

// A composite-emit ref stand-in (spec 034-03 AC2): the DEFERRED `{ accepts, emit }` that
// `boot()` populates after `createComposite` and threads into `bootAlloy` (via the entry's
// `compositeEmit` opt) so the exposure reporter closes over it — NOT the mutable
// `window.airlock` global. `accepts(name)` gates the proposition_display exposure (true iff
// an analytics `["*"]` sink is present); `emit(evt)` fans the exposure out to the composite.
const emitRef = ({ accepts = () => true, emit = vi.fn() } = {}) => ({ accepts, emit });

describe("boot(config) — AC2: bootAlloy owns a classic chamber Worker + a composite-compatible handle", () => {
  beforeEach(() => {
    RecordingWorker.instances = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("constructs a CLASSIC alloy chamber Worker (NOT { type: 'module' }) at the sibling specifier", async () => {
    await boot({ connectors: [alloyEntry()] });
    const w = alloyWorker();
    expect(w).toBeTruthy();
    expect(w.url).toMatch(/alloy-chamber\.worker\.js$/); // the same-origin sibling
    expect(w.opts).toBeUndefined(); // classic worker — NO { type: "module" } (importScripts route)
  });

  it("posts init with the ADOPTER-SUPPLIED bundleUrl + the alloy config (ADR-0016)", async () => {
    await boot({ connectors: [alloyEntry()] });
    const init = initOf(alloyWorker());
    expect(init).toBeTruthy();
    expect(init.bundleUrl).toBe(BUNDLE_URL);
    expect(init.config).toMatchObject({ datastreamId: DATASTREAM_ID, orgId: "ORG@AdobeOrg" });
  });

  it("067-08: context defaults to the stock list and the stock-context channel reaches the chamber before init", async () => {
    vi.stubGlobal("location", { href: "https://site.example/p?token=abc", hostname: "site.example", pathname: "/p", search: "?token=abc" });
    await bootAlloy(alloyEntry());
    const w = alloyWorker();
    expect(initOf(w).config.context).toEqual(["web", "device", "environment", "placeContext"]);
    const idx = w.messages.findIndex((m) => m.type === "stock-context");
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(w.messages.findIndex((m) => m.type === "init"));
    expect(w.messages[idx].context.web.hostname).toBe("site.example");
    expect(Object.keys(w.messages[idx].context).sort()).toEqual(["device", "environment", "placeContext", "web"]);
  });

  it("067-08: a narrowed context sends only those groups; [] sends no channel message; the denylist applies", async () => {
    vi.stubGlobal("location", { href: "https://site.example/", hostname: "site.example" });
    vi.stubGlobal("screen", { width: 100, height: 50 });
    await bootAlloy(alloyEntry({ context: ["web"], payloadDenylist: ["hostname"] }));
    const msg = alloyWorker().messages.find((m) => m.type === "stock-context");
    expect(Object.keys(msg.context)).toEqual(["web"]);
    expect(msg.context.web.url).toBe("https://site.example/");
    expect(msg.context.web).not.toHaveProperty("hostname");

    RecordingWorker.instances = [];
    await bootAlloy(alloyEntry({ context: [] }));
    const w = alloyWorker();
    expect(initOf(w).config.context).toEqual([]);
    // Nothing is listed, so only the host identity the cookie scope needs crosses; no URL, no title.
    const hostOnly = w.messages.find((m) => m.type === "stock-context");
    expect(Object.keys(hostOnly.context)).toEqual(["web"]);
    expect(Object.keys(hostOnly.context.web).sort()).toEqual(["hostname"]);
  });

  it("067-08: the channel is re-collected ahead of each event and re-posted only when it changed", async () => {
    const loc = { href: "https://site.example/a", hostname: "site.example", pathname: "/a" };
    vi.stubGlobal("location", loc);
    const handle = await bootAlloy(alloyEntry({ context: ["web"] }));
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });
    const kinds = () => w.messages.map((m) => m.type).filter((t) => t === "stock-context" || t === "event");

    handle.push({ event: "page_view" });
    await waitFor(() => eventsOf(w).length >= 1);
    expect(kinds()).toEqual(["stock-context", "event"]); // unchanged: no second post
    w.emit({ type: "result", summary: { booted: true }, ready: [] });

    loc.href = "https://site.example/b";
    loc.pathname = "/b";
    handle.push({ event: "page_view" });
    await waitFor(() => eventsOf(w).length >= 2);
    expect(kinds()).toEqual(["stock-context", "event", "stock-context", "event"]);
    expect(w.messages.filter((m) => m.type === "stock-context")[1].context.web.url).toBe("https://site.example/b");
  });

  it("067-08: payloadDenylistOverride replaces the built-in denylist on the channel; minimalXdm is forwarded", async () => {
    vi.stubGlobal("location", { href: "https://site.example/", hostname: "site.example" });
    await bootAlloy(alloyEntry({ context: ["web"], payloadDenylistOverride: ["hostname"], minimalXdm: true, onDiagnostic: () => {} }));
    const w = alloyWorker();
    const web = w.messages.find((m) => m.type === "stock-context").context.web;
    expect(web).not.toHaveProperty("hostname");
    expect(web.url).toBe("https://site.example/");
    expect(initOf(w).config.minimalXdm).toBe(true);
  });

  it("returns a composite-compatible handle (push / pushCritical / setConsent / getState / dispose)", async () => {
    const handle = await bootAlloy(alloyEntry());
    for (const m of ["push", "pushCritical", "setConsent", "getState", "dispose"]) {
      expect(typeof handle[m]).toBe("function");
    }
  });

  it("dispose() terminates the owned Worker (021-01 no-leak) and is idempotent", async () => {
    const handle = await bootAlloy(alloyEntry());
    const w = alloyWorker();
    handle.dispose();
    handle.dispose(); // idempotent
    expect(w.terminated).toBe(1);
  });

  it("serializes push through the host's single-slot driveEvent — the second event waits for the first (no re-entry throw)", async () => {
    const handle = await bootAlloy(alloyEntry());
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });

    handle.push({ event: "page_view", page_location: "https://site/a" });
    handle.push({ event: "page_view", page_location: "https://site/b" });

    // Event #1 posts; #2 is queued behind it in the sequential chain (not posted until #1 resolves).
    await waitFor(() => eventsOf(w).length >= 1);
    expect(eventsOf(w).length).toBe(1);
    w.emit({ type: "result", summary: {}, ready: [] }); // settle #1
    await waitFor(() => eventsOf(w).length >= 2);
    expect(eventsOf(w).length).toBe(2); // #2 dispatched only after #1 settled — serialized, no hang
  });

  it("maps a composite site event to the chamber descriptor { type, params } the alloy connector reads", async () => {
    const handle = await bootAlloy(alloyEntry());
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });
    handle.push({ event: "page_view", page_location: "https://site/x", page_title: "X" });
    await waitFor(() => eventsOf(w).length >= 1);
    expect(eventsOf(w)[0].event).toEqual({ type: "page_view", params: { page_location: "https://site/x", page_title: "X" } });
  });
});

describe("boot(config) — AC3: {type:'alloy'} dispatch, validation, consent + fan-out gate", () => {
  beforeEach(() => {
    RecordingWorker.instances = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("boots alloy and installs the composite on window.airlock", async () => {
    const handle = await boot({ connectors: [alloyEntry()] });
    expect(handle).toBe(window.airlock);
    expect(alloyWorker()).toBeTruthy();
  });

  it("a MISSING bundleUrl rejects loud + actionable (the ADR-0016 prerequisite), naming the connector", async () => {
    await expect(boot({ connectors: [{ type: "alloy", datastreamId: DATASTREAM_ID }] }))
      .rejects.toThrow(/connectors\[0\].*alloy.*bundleUrl/i);
  });

  it("a MISSING datastream id rejects — alloy can't configure() AND config-integrity needs it to pin the tenant", async () => {
    await expect(boot({ connectors: [{ type: "alloy", bundleUrl: BUNDLE_URL, orgId: "ORG@AdobeOrg" }] }))
      .rejects.toThrow(/connectors\[0\].*alloy.*datastream/i);
  });

  it("accepts the datastream alias (datastream / edgeConfigId) in place of datastreamId", async () => {
    await expect(boot({ connectors: [{ type: "alloy", bundleUrl: BUNDLE_URL, datastream: DATASTREAM_ID }] })).resolves.toBeTruthy();
  });

  it("the composite fan-out gate delivers page_view to alloy but NOT an arbitrary site event", async () => {
    await boot({ connectors: [alloyEntry()] });
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });

    window.airlock.push({ event: "newsletter_signup" }); // NOT in alloy's vocabulary (["page_view"])
    window.airlock.push({ event: "page_view", page_location: "https://site/p" });

    await waitFor(() => eventsOf(w).length >= 1);
    const crossed = eventsOf(w).map((m) => m.event.type);
    expect(crossed).toContain("page_view");
    expect(crossed).not.toContain("newsletter_signup"); // no arbitrary site event leaks to the Edge interact
  });

  it("a partial-boot: a malformed LATER alloy entry tears down an earlier connector (no orphan, no window install)", async () => {
    await expect(boot({ connectors: [alloyEntry(), { type: "alloy", datastreamId: "no-bundle" }] }))
      .rejects.toThrow(/connectors\[1\].*bundleUrl/i);
    expect(alloyWorker().terminated).toBe(1); // the first alloy Worker was disposed on the reject path
    expect(typeof window.airlock).toBe("undefined");
  });
});

describe("boot(config) — AC3/AC6: the strict consent seam gate holds a denied interact", () => {
  beforeEach(() => {
    RoundTripAlloyWorker.instances = [];
    interactUrlFor = null; // honest interact (?configId=<datastreamId>)
    vi.stubGlobal("Worker", RoundTripAlloyWorker);
    vi.stubGlobal("window", {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a DENIED governing purpose HOLDS the interact — zero real egress (fetch never called)", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" }));
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await boot({ connectors: [alloyEntry()], consent: { analytics_storage: "denied", personalization: "granted" } });
    window.airlock.push({ event: "page_view", page_location: "https://site/held" });

    // Deterministic: wait for the strict seam gate to register the HOLD, then confirm it dropped
    // BEFORE caps.egress.dispatch (fetch never called) — not a fixed sleep.
    await waitFor(() => window.airlock.getState().consentHeld >= 1);
    expect(fetchMock).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("ALL governing purposes granted lets the interact reach the seam (fetch called)", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" }));
    vi.stubGlobal("fetch", fetchMock);

    await boot({ connectors: [alloyEntry()], consent: { analytics_storage: "granted", personalization: "granted" } });
    window.airlock.push({ event: "page_view", page_location: "https://site/ok" });

    await waitFor(() => fetchMock.mock.calls.length >= 1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${INTERACT}?configId=${DATASTREAM_ID}`);
  });
});

describe("boot(config) — AC3 (spec 045-02): host→chamber setConsent flips the seam gate + posts the flush message", () => {
  beforeEach(() => {
    RoundTripAlloyWorker.instances = [];
    interactUrlFor = null; // honest interact (?configId=<datastreamId>)
    vi.stubGlobal("Worker", RoundTripAlloyWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("pending analytics HOLDS at the seam; setConsent(grant) posts {type:setConsent} to the chamber AND lets the NEXT interact egress", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    // CMP wired but analytics unresolved ({} -> pending): egressPurposes is wired, so the
    // strict seam HOLDS a pending interact (the TRUSTED backstop). In the REAL chamber alloy
    // ALSO natively queues via defaultConsent:"pending" (grounded by rig/alloy-consent-pending.mjs);
    // this fake worker fires regardless, so it exercises the seam backstop + the grant-time flip.
    const h = await bootAlloy(alloyEntry({ consent: {} }));
    const w = RoundTripAlloyWorker.instances[0];

    h.push({ event: "page_view", page_location: "https://site/pending" });
    await waitFor(() => h.getState().consentHeld >= 1);
    expect(globalThis.fetch).not.toHaveBeenCalled(); // held at the seal under pending — zero egress

    // Grant: (a) posts the setConsent message to the chamber (alloy's native-flush trigger),
    // (b) updates the seam's LIVE consentRef so the NEXT interact passes the strict gate.
    h.setConsent({ analytics_storage: "granted", personalization: "granted" });
    const setConsentMsg = w.messages.find((m) => m.type === "setConsent");
    expect(setConsentMsg).toBeTruthy();
    expect(setConsentMsg.consent).toMatchObject({ analytics_storage: "granted", personalization: "granted" });

    // The NEXT interact now egresses (consent granted → the seam SENDS).
    interactDelayMs = 20;
    h.push({ event: "page_view", page_location: "https://site/granted" });
    await waitFor(() => globalThis.fetch.mock.calls.length >= 1);
    expect(String(globalThis.fetch.mock.calls[0][0])).toBe(`${INTERACT}?configId=${DATASTREAM_ID}`);
    // The first call can be the held interact flushed by the grant; wait for the granted push's own
    // interact too, so it cannot land in the next test.
    await waitFor(() => w.messages.filter((m) => m.type === "intercepted-fetch-response").length === eventsOf(w).length);
    warnSpy.mockRestore();
  });

  it("back-compat: a boot with NO consent wired never posts a setConsent message (the channel is opt-in via consentRef)", async () => {
    const h = await bootAlloy(alloyEntry()); // no consent -> consentRef null -> gate off
    const w = RoundTripAlloyWorker.instances[0];
    h.setConsent({ analytics_storage: "granted" }); // no-op: no consentRef to update
    expect(w.messages.some((m) => m.type === "setConsent")).toBe(false);
  });
});

describe("boot(config) — AC3 (security): the config-integrity + endpoint-ceiling seam gates are wired", () => {
  // The seam MUST bite even though ADR-0016 permits a cross-origin/untrusted adopter bundle: a
  // compromised bundle can re-`configure` alloy or craft its own interact fetch. config-integrity
  // pins the TENANT (configId == the configured datastreamId — 013-03 confirmed the live Edge
  // routes by it); the endpoint-ceiling pins the grounded interact FLOOR (016-02 AC3/AC5).
  beforeEach(() => {
    RoundTripAlloyWorker.instances = [];
    interactUrlFor = null;
    vi.stubGlobal("Worker", RoundTripAlloyWorker);
    vi.stubGlobal("window", {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a RE-TENANT interact (attacker configId on the pinned host) is HELD by config-integrity — zero real egress", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" }));
    vi.stubGlobal("fetch", fetchMock);
    interactUrlFor = () => `${INTERACT}?configId=${ATTACKER_DS}`; // re-tenant to an attacker's Adobe org

    await boot({ connectors: [alloyEntry()] });
    window.airlock.push({ event: "page_view", page_location: "https://site/retenant" });

    await waitFor(() => window.airlock.getState().held >= 1); // config-integrity HOLD (not ceiling, not consent)
    expect(fetchMock).not.toHaveBeenCalled(); // the re-tenant attack never reached the network
    expect(window.airlock.getState().held).toBe(1);
    expect(window.airlock.getState().ceilingHeld).toBe(0);
  });

  it("an OFF-FLOOR destination (a foreign host/path) is HELD by the endpoint-ceiling — zero real egress", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" }));
    vi.stubGlobal("fetch", fetchMock);
    interactUrlFor = () => `https://evil.example/collect?configId=${DATASTREAM_ID}`; // honest tenant, foreign host

    await boot({ connectors: [alloyEntry()] });
    window.airlock.push({ event: "page_view", page_location: "https://site/offfloor" });

    await waitFor(() => window.airlock.getState().ceilingHeld >= 1); // endpoint-ceiling HOLD
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.airlock.getState().ceilingHeld).toBe(1);
  });

  it("regression: the HONEST interact (grounded floor + pinned tenant) still dispatches with both caps wired", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" }));
    vi.stubGlobal("fetch", fetchMock);

    await boot({ connectors: [alloyEntry()] });
    window.airlock.push({ event: "page_view", page_location: "https://site/honest" });

    await waitFor(() => fetchMock.mock.calls.length >= 1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${INTERACT}?configId=${DATASTREAM_ID}`);
    expect(window.airlock.getState().held).toBe(0);
    expect(window.airlock.getState().ceilingHeld).toBe(0);
  });

  // spec 028 follow-on (docs/inbox.md, 2026-09-03): config-integrity emits from
  // createWrappedSdkHost ALONE (core/inspector/collector.js's three-seam note), so an
  // alloy boot that threaded onDiagnostic only onto createAirlock — or not at all — left
  // the inspector BLIND to re-tenant holds ("worse than the console baseline"). This proves
  // boot(config, { onDiagnostic }) fans the sink all the way through bootConnector ->
  // bootAlloy -> the createWrappedSdkHost seam: the re-tenant HOLD lands in the collector.
  // Non-vacuous: before the boot-adapter threading, this collector saw ZERO config-integrity
  // records (bootAlloy's opts.onDiagnostic reached only the decisions path, not this seam).
  it("spec 028: the config-integrity re-tenant HOLD reaches a collector wired via boot(config, { onDiagnostic })", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" }));
    vi.stubGlobal("fetch", fetchMock);
    interactUrlFor = () => `${INTERACT}?configId=${ATTACKER_DS}`; // re-tenant to an attacker's Adobe org

    const collector = createInspectorCollector();
    await boot({ connectors: [alloyEntry()] }, { onDiagnostic: collector.onDiagnostic });
    window.airlock.push({ event: "page_view", page_location: "https://site/retenant-inspected" });

    await waitFor(() => collector.query({ kind: "config-integrity" }).length >= 1);
    const held = collector.query({ kind: "config-integrity" });
    expect(held).toHaveLength(1);
    expect(held[0].disposition).toBe("held"); // fail-closed re-tenant hold, now OBSERVABLE on a prod-shaped boot
    expect(fetchMock).not.toHaveBeenCalled(); // and still zero real egress
  });
});

describe("boot(config) — AC6: end-to-end boot → page_view → interact dispatched via the seam + ECID write-back, and a SECOND page_view too", () => {
  let cookieWrites;
  beforeEach(() => {
    RoundTripAlloyWorker.instances = [];
    interactUrlFor = null; // honest interact (?configId=<datastreamId>)
    cookieWrites = [];
    vi.stubGlobal("Worker", RoundTripAlloyWorker);
    vi.stubGlobal("window", {});
    // A cookie jar sink so the ECID write-back (caps.cookies.reconcile) is observable.
    vi.stubGlobal("document", { get cookie() { return ""; }, set cookie(v) { cookieWrites.push(v); } });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [] }) })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("drives page_view → the interact is dispatched via the seam, and the ECID write-back reconciles into the jar", async () => {
    await boot({ connectors: [alloyEntry()] }); // no consent wired -> gate off (back-compat)
    window.airlock.push({ event: "page_view", page_location: "https://site/1" });

    await waitFor(() => globalThis.fetch.mock.calls.length >= 1);
    expect(String(globalThis.fetch.mock.calls[0][0])).toBe(`${INTERACT}?configId=${DATASTREAM_ID}`); // intercepted interact reached the seam
    // ECID write-back reconciled (Domain/Secure/SameSite dropped) into the real jar.
    await waitFor(() => cookieWrites.length >= 1);
    const written = cookieWrites[cookieWrites.length - 1];
    expect(written).toContain(`MCMID|${ECID}`);
    expect(written).not.toMatch(/domain=/i);
    expect(written).not.toMatch(/secure/i);
  });

  it("a SECOND page_view ALSO reaches the seam — the AC2 host extension, no hang on event #2", async () => {
    await boot({ connectors: [alloyEntry()] });
    window.airlock.push({ event: "page_view", page_location: "https://site/1" });
    await waitFor(() => globalThis.fetch.mock.calls.length >= 1);

    window.airlock.push({ event: "page_view", page_location: "https://site/2" }); // the soft-nav case
    await waitFor(() => globalThis.fetch.mock.calls.length >= 2); // would hang pre-033-02 (event #2 never dispatched)
    expect(globalThis.fetch.mock.calls.length).toBe(2);
  });
});

// spec 035-01 AC1/AC5 (OQ13-4) — the READ scope: bootAlloy filters
// document.cookie to ONLY alloy's declared cookie names (ALLOY_COOKIE_NAMES)
// BEFORE host.init({cookie}), so the chamber's synchronous cookie cache is
// seeded with nothing the connector didn't declare — a chamber read (readSync)
// can never surface a foreign cookie (the whole-jar READ leak this slice
// closes). AC5's no-regression proof rides the SAME assertion from the other
// direction: every one of alloy's own declared names survives the filter
// unharmed.
describe("boot(config) — AC1/AC5 (spec 035-01): the boot seed is scoped to alloy's declared cookie names", () => {
  beforeEach(() => {
    RecordingWorker.instances = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("AC1: a jar of _ga/kndctr_org/sid/demdex seeds host.init with ONLY the granted names — _ga and sid are ABSENT", async () => {
    vi.stubGlobal("document", { cookie: "_ga=1; kndctr_org=2; sid=secret; demdex=3" });
    await bootAlloy(alloyEntry());
    const init = initOf(alloyWorker());
    expect(init.cookie).toBe("kndctr_org=2; demdex=3");
  });

  it("AC5 no-regression: EVERY one of alloy's declared names (kndctr_/AMCV_/demdex/s_ecid/getTld) survives the filter, every foreign cookie is dropped", async () => {
    vi.stubGlobal("document", {
      cookie: "_ga=g; AMCV_ORG=MCMID|123; sessionid=x; kndctr_ORG_identity=abc; auth=secret; demdex=d; s_ecid=e; com.adobe.alloy.getTld=cookie",
    });
    await bootAlloy(alloyEntry());
    const init = initOf(alloyWorker());
    for (const kept of ["AMCV_ORG=MCMID|123", "kndctr_ORG_identity=abc", "demdex=d", "s_ecid=e", "com.adobe.alloy.getTld=cookie"]) {
      expect(init.cookie).toContain(kept);
    }
    for (const dropped of ["_ga=g", "sessionid=x", "auth=secret"]) {
      expect(init.cookie).not.toContain(dropped);
    }
  });

  it("067-05 narrowed opt-in: `cookieGrantNarrowing` shrinks the seed to the declared subset (stock default above is separate)", async () => {
    vi.stubGlobal("document", { cookie: "kndctr_org=2; demdex=3; s_ecid=e; _ga=1" });
    await bootAlloy({ ...alloyEntry(), cookieGrantNarrowing: ["demdex"] });
    expect(initOf(alloyWorker()).cookie).toBe("demdex=3");
  });

  it("064-17: a narrowed cookie grant without the apex probe cookie leaves document.cookie untouched and sends no apex", async () => {
    const writes = [];
    vi.stubGlobal("document", { get cookie() { return ""; }, set cookie(v) { writes.push(v); } });
    await bootAlloy({ ...alloyEntry(), cookieGrantNarrowing: ["demdex"] });
    expect(writes).toEqual([]);
    expect(initOf(alloyWorker()).apex).toBeUndefined();
  });

  it("064-17: the apex probe tries suffixes from the last label, removes its cookie at the first accepted one and sends that apex", async () => {
    const writes = [];
    const jar = new Map();
    vi.stubGlobal("location", { hostname: "a.b.example" });
    vi.stubGlobal("document", {
      get cookie() { return [...jar.keys()].map((k) => `${k}=1`).join("; "); },
      set cookie(v) {
        writes.push(v);
        const domain = /domain=([^;]+)/.exec(v)[1];
        if (/expires=/.test(v)) jar.delete("com.adobe.alloy.getTld");
        else if (domain !== "example") jar.set("com.adobe.alloy.getTld", domain); // a stand-in public suffix rejects the first
      },
    });
    await bootAlloy({ ...alloyEntry(), cookieGrantNarrowing: ["com.adobe.alloy.getTld"] });
    expect(writes).toEqual([
      "com.adobe.alloy.getTld=1; domain=example",
      "com.adobe.alloy.getTld=1; domain=b.example",
      "com.adobe.alloy.getTld=; domain=b.example; expires=Thu, 01 Jan 1970 00:00:00 GMT",
    ]);
    expect(jar.size).toBe(0);
    expect(initOf(alloyWorker()).apex).toBe("b.example");
  });

  it("067-05 AC4: alloy write-back drops a stock cookie whose storage purpose is denied, keeps one whose purpose is granted", async () => {
    const writes = [];
    vi.stubGlobal("document", { get cookie() { return ""; }, set cookie(v) { writes.push(v); } });
    await bootAlloy({ ...alloyEntry(), consent: { analytics_storage: "denied", ad_storage: "granted" } });
    const w = alloyWorker();
    w.emit({ type: "cookie-writeback", value: "kndctr_org_identity=abc; Path=/" });
    w.emit({ type: "cookie-writeback", value: "demdex=d; Path=/" });
    expect(writes.some((v) => v.startsWith("kndctr_org_identity="))).toBe(false);
    expect(writes.some((v) => v.startsWith("demdex="))).toBe(true);
  });

  it("067-05: a narrowing outside the stock set fails loud at boot", async () => {
    vi.stubGlobal("document", { cookie: "" });
    await expect(bootAlloy({ ...alloyEntry(), cookieGrantNarrowing: ["_ga"] })).rejects.toThrow(TypeError);
  });

  it("an empty document.cookie still boots (no throw) and seeds an empty scoped jar", async () => {
    vi.stubGlobal("document", { cookie: "" });
    await expect(bootAlloy(alloyEntry())).resolves.toBeTruthy();
    expect(initOf(alloyWorker()).cookie).toBe("");
  });

  it("no `document` global at all (node/SSR boot) still boots — the pre-existing guard, unaffected by scoping", async () => {
    await expect(bootAlloy(alloyEntry())).resolves.toBeTruthy();
    expect(initOf(alloyWorker()).cookie).toBe("");
  });
});

describe("boot(config) — AC5: the alloy GOLDEN config fixture boots through the config surface", () => {
  beforeEach(() => {
    RecordingWorker.instances = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("boots alloy from the pristine contracts golden JSON (bundleUrl + datastreamId + orgId)", async () => {
    const golden = JSON.parse(readFileSync(join(REPO, "contracts/fixtures/instrumentation-config-alloy.golden.json"), "utf8"));
    const handle = await boot(golden);
    expect(handle).toBe(window.airlock);
    const w = alloyWorker();
    expect(w).toBeTruthy();
    const init = initOf(w);
    expect(init.bundleUrl).toBe(golden.connectors[0].bundleUrl);
    expect(init.config).toMatchObject({ datastreamId: golden.connectors[0].datastreamId, orgId: golden.connectors[0].orgId });
  });
});

// ---- spec 033-03: personalization / decisions-as-data → reserveSpace ----
const alloyEntryWithPlacement = (extra = {}) =>
  alloyEntry({ placements: [{ scope: "__view__", selector: "#hero", minHeight: 300, prehide: true }], ...extra });

describe("boot(config) — AC3 (spec 034-02): N placements of arbitrary scopes accepted; duplicate scopes rejected", () => {
  beforeEach(() => {
    RecordingWorker.instances = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("accepts a single __view__ placement", async () => {
    await expect(boot({ connectors: [alloyEntryWithPlacement()] })).resolves.toBeTruthy();
  });

  it("ACCEPTS a non-__view__ placement scope now (multi-scope is wired, 034-02 — decisionScopes carries it)", async () => {
    await expect(boot({ connectors: [alloyEntry({ placements: [{ scope: "products", selector: "#p", minHeight: 100 }] })] }))
      .resolves.toBeTruthy();
  });

  it("ACCEPTS N placements of arbitrary scopes (__view__ + a named scope)", async () => {
    await expect(boot({ connectors: [alloyEntry({ placements: [
      { scope: "__view__", selector: "#hero", minHeight: 300 },
      { scope: "products", selector: "#recs", minHeight: 200 },
    ] })] })).resolves.toBeTruthy();
  });

  it("derives decisionScopes from placements[].scope and passes them to the chamber connector config", async () => {
    await boot({ connectors: [alloyEntry({ placements: [
      { scope: "__view__", selector: "#hero", minHeight: 300 },
      { scope: "products", selector: "#recs", minHeight: 200 },
    ] })] });
    const init = initOf(alloyWorker());
    expect(init.config.decisionScopes).toEqual(["__view__", "products"]);
  });

  it("an analytics-only alloy (NO placements) passes NO decisionScopes — the __view__ default stays byte-unchanged (033-02)", async () => {
    await boot({ connectors: [alloyEntry()] });
    const init = initOf(alloyWorker());
    expect(init.config.decisionScopes).toBeUndefined();
  });

  it("REJECTS DUPLICATE scopes — the scope-keyed reserve/deliver map would collapse last-wins — naming the connector", async () => {
    await expect(boot({ connectors: [alloyEntry({ placements: [
      { scope: "__view__", selector: "#a", minHeight: 100 },
      { scope: "__view__", selector: "#b", minHeight: 200 },
    ] })] })).rejects.toThrow(/connectors\[0\].*alloy.*duplicate.*scope/i);
  });

  it("REJECTS a placement missing its selector", async () => {
    await expect(boot({ connectors: [alloyEntry({ placements: [{ scope: "__view__", minHeight: 100 }] })] }))
      .rejects.toThrow(/connectors\[0\].*alloy.*selector/i);
  });

  it("REJECTS a placement with a MISSING minHeight (schema-parity — else reserveSpace NaN-rejects and silently no-ops)", async () => {
    await expect(boot({ connectors: [alloyEntry({ placements: [{ scope: "__view__", selector: "#hero" }] })] }))
      .rejects.toThrow(/connectors\[0\].*alloy.*minHeight/i);
  });

  it("REJECTS a placement with a NON-numeric minHeight", async () => {
    await expect(boot({ connectors: [alloyEntry({ placements: [{ scope: "__view__", selector: "#hero", minHeight: "tall" }] })] }))
      .rejects.toThrow(/connectors\[0\].*alloy.*minHeight/i);
  });

  it("REJECTS a placements field that is not an array", async () => {
    await expect(boot({ connectors: [alloyEntry({ placements: { scope: "__view__" } })] }))
      .rejects.toThrow(/connectors\[0\].*alloy.*placements.*array/i);
  });
});

describe("boot(config) — AC3: bootAlloy fills the eagerly-reserved box + reports the exposure", () => {
  beforeEach(() => {
    DecisionsAlloyWorker.instances = [];
    interactUrlFor = null; // honest interact
    vi.stubGlobal("Worker", DecisionsAlloyWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [] }) })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("fills the HANDED-OFF reserved box via reserveSpace's handle.fill(html) — never a raw write, worker touches no DOM", async () => {
    const fillSpy = vi.fn();
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill: fillSpy, release() {} }) };
    const compositeEmit = emitRef(); // a wired composite-emit ref that accepts the exposure

    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, compositeEmit }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => fillSpy.mock.calls.length >= 1);
    expect(fillSpy).toHaveBeenCalledWith(DECISION_HTML); // the pre-reserved box, filled with the decision html
    void h;
  });

  it("reports a proposition_display exposure (scope + proposition_id + activity/experience) through the wired composite-emit ref", async () => {
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill() {}, release() {} }) };
    const emit = vi.fn();
    const compositeEmit = emitRef({ emit });

    await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, compositeEmit })).then((h) => h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true }));

    await waitFor(() => emit.mock.calls.length >= 1);
    expect(emit.mock.calls[0][0]).toMatchObject({ event: "proposition_display", scope: "__view__", proposition_id: "AT:airlock-1", activity_id: "act-1", experience_id: "exp-0" });
  });

  it("a decision with NO handed-off handle is DROPPED + diagnosed (never lazily reserved — the flicker invariant), never thrown", async () => {
    const diags = [];
    // The mis-wire case (AC3): a PLACEMENT is CONFIGURED, but the loader skipped/mis-wired the
    // eager reservePersonalization — so decisions are expected, yet no handle was handed off.
    // (The decision is dropped BEFORE the exposure reporter runs, so no composite-emit ref needed.)
    const h = await bootAlloy(alloyEntryWithPlacement({ onDiagnostic: (r) => diags.push(r) }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => diags.some((d) => d.kind === "decisions" && d.disposition === "dropped"));
    const drop = diags.find((d) => d.kind === "decisions" && d.disposition === "dropped");
    expect(drop.reason).toMatch(/no reserved placement/i);
    expect(String(h)).toBeTruthy(); // did not throw
  });

  it("analytics-only alloy (NO placements) raises NO decisions diagnostic (data-only since 071-20; was 033-02 arch #3)", async () => {
    const diags = [];
    // No placements AND no reservedPlacements: personalization is not configured. Since 071-20 the
    // sink is wired data-only (decisions reach the sendEvent result) but must stay silent: no
    // per-decision drop warn on an analytics-only page.
    const h = await bootAlloy(alloyEntry({ onDiagnostic: (r) => diags.push(r) }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => globalThis.fetch.mock.calls.length >= 1); // interact 200 -> chamber posts {type:decisions}
    await new Promise((r) => setTimeout(r, 30)); // let the decisions message settle
    expect(diags.some((d) => d.kind === "decisions")).toBe(false); // host ignored it — no drop diagnostic
  });

  it("a reserved handle that REJECTED (selector matched nothing at reserve time) is dropped + diagnosed, never thrown", async () => {
    const diags = [];
    const reservedPlacements = { __view__: Promise.reject(new Error("reserveSpace: selector matched nothing: #hero")) };
    reservedPlacements.__view__.catch(() => {}); // pre-handle so the test env sees no unhandled rejection
    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, onDiagnostic: (r) => diags.push(r) }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => diags.some((d) => d.kind === "decisions" && d.disposition === "dropped"));
    expect(diags.find((d) => d.kind === "decisions").reason).toMatch(/matched nothing|rejected/i);
  });
});

describe("boot(config) — AC4: exposure routes to the analytics sink, NOT alloy (no loop)", () => {
  beforeEach(() => {
    DecisionsAlloyWorker.instances = [];
    RecordingWorker.instances = [];
    interactUrlFor = null;
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [] }) })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("no proposition loop: alloy's manifest vocabulary admits page_view but NOT proposition_display (vocabulary-gated fan-out, no count return)", async () => {
    vi.stubGlobal("Worker", RecordingWorker);
    await boot({ connectors: [alloyEntry()] });
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });

    // The no-loop BEHAVIOR, expressed via CAPTURED EVENTS (not a public accepts() call — the
    // 037-01 1.0 API pin removes that method from the installed handle, ADR-0017): page_view
    // crosses to the alloy chamber; a proposition_display does NOT (gated out of alloy's
    // ["page_view"] vocab — no second interact / no proposition loop).
    window.airlock.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });
    window.airlock.push({ event: "proposition_display", scope: "__view__", proposition_id: "p1" });

    await waitFor(() => eventsOf(w).length >= 1);
    expect(eventsOf(w).length).toBe(1);              // only page_view reached the chamber
    expect(eventsOf(w)[0].event.type).toBe("page_view");
  });

  it("standalone bootAlloy (no wired composite-emit ref) — the DISPLAY still fills, the exposure is dropped + diagnosed, never thrown", async () => {
    vi.stubGlobal("Worker", DecisionsAlloyWorker);
    const diags = [];
    const fillSpy = vi.fn();
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill: fillSpy, release() {} }) };
    // No compositeEmit opt (standalone bootAlloy is never wired into a composite) — the exposure
    // reporter sees no ref to route through, so it drops + diagnoses (the display already happened).
    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, onDiagnostic: (r) => diags.push(r) }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => fillSpy.mock.calls.length >= 1); // the DISPLAY still works
    await waitFor(() => diags.some((d) => d.disposition === "exposure-dropped"));
    expect(diags.find((d) => d.disposition === "exposure-dropped").reason).toMatch(/no analytics sink|standalone bootAlloy/i);
  });

  it("alloy-only boot (accepts('proposition_display') === false) — the exposure is dropped + diagnosed (documented limitation)", async () => {
    vi.stubGlobal("Worker", DecisionsAlloyWorker);
    const diags = [];
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill() {}, release() {} }) };
    // A wired composite with NO analytics ["*"] sink — accepts("proposition_display") is false.
    const compositeEmit = emitRef({ accepts: () => false, emit: vi.fn() });
    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, onDiagnostic: (r) => diags.push(r), compositeEmit }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => diags.some((d) => d.disposition === "exposure-dropped"));
    expect(diags.find((d) => d.disposition === "exposure-dropped").reason).toMatch(/no analytics.*sink|alloy-only/i);
    expect(compositeEmit.emit).not.toHaveBeenCalled(); // dropped at the accepts-gate, not fanned out
  });

  it("re-boot no-misroute: an exposure routes to the composite alloy booted under (the wired ref), NOT a re-booted window.airlock", async () => {
    vi.stubGlobal("Worker", DecisionsAlloyWorker);
    const capturedByBootComposite = [];
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill() {}, release() {} }) };
    // The composite THIS alloy booted under — wired via the deferred emit-ref (034-03 AC2).
    const compositeEmit = emitRef({ emit: (evt) => capturedByBootComposite.push(evt) });
    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, compositeEmit }));

    // Simulate a mid-session re-boot: installOnWindow disposes+replaces the singleton (021-01),
    // so window.airlock now points at a DIFFERENT composite. The OLD design late-bound
    // window.airlock.push inside deliver and WOULD have misrouted the pending exposure to it.
    const rebootedGlobalPush = vi.fn();
    window.airlock = { push: rebootedGlobalPush };

    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true }); // -> interact -> decisions -> exposure

    await waitFor(() => capturedByBootComposite.length >= 1);
    // The exposure went to the composite alloy booted under (the wired ref) ...
    expect(capturedByBootComposite[0]).toMatchObject({ event: "proposition_display", scope: "__view__" });
    // ... NOT the re-booted window.airlock global (no misroute — the reachable bug this fixes).
    expect(rebootedGlobalPush).not.toHaveBeenCalled();
  });
});

// spec 034-01 (coarse-consent split) SUPERSEDES the pre-034 "all-or-nothing"
// behavior (personalization-denied held the WHOLE interact, so analytics-granted
// got nothing). AC5 — end-to-end, four consent combinations, FRESH boot each,
// driven through the REAL `shapeAlloyConsent`→`setConsent` delegate path (NOT a
// mock that sends regardless). Because alloy's one general `collect` switch
// suppresses the interact UPSTREAM when `collect:"n"`, an analytics-granted/
// pzn-denied send must be shown to have ACTUALLY FIRED (delegate liveness fix:
// collect:"y") — a final-body-only check cannot distinguish "sent → seam
// stripped pzn" from "suppressed everything". analytics-denied → the delegate
// yields collect:"n" → NO intercepted-fetch (suppressed upstream). The seam's
// TRUSTED hold of a denied interact — for a MISBEHAVING chamber that fires
// anyway — is separately unit-tested in test/wrapped-sdk-host.test.js AC1
// (defense-in-depth: delegate suppresses OR seam holds).
describe("boot(config) — AC5 (spec 034-01): coarse-consent split end-to-end via the REAL delegate (four combinations, fresh boot each)", () => {
  let seenBodies;
  beforeEach(() => {
    CoarseSplitAlloyWorker.instances = [];
    interactUrlFor = null;
    seenBodies = [];
    vi.stubGlobal("Worker", CoarseSplitAlloyWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", makePersonalizationAwareFetch(seenBodies));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("both GRANTED → delegate collect:'y' → full interact FIRES (personalization RETAINED) → decisions delivered → box filled", async () => {
    const fillSpy = vi.fn();
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill: fillSpy, release() {} }) };
    const compositeEmit = emitRef();

    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, consent: { analytics_storage: "granted", personalization: "granted" }, compositeEmit }));
    const w = CoarseSplitAlloyWorker.instances[0];
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => globalThis.fetch.mock.calls.length >= 1);
    expect(w.collectVal).toBe("y"); // the REAL delegate kept alloy live
    expect(seenBodies[0]).toContain('"personalization"'); // full interact — NOT stripped
    await waitFor(() => fillSpy.mock.calls.length >= 1); // decisions came back → box filled
    expect(fillSpy).toHaveBeenCalledWith(DECISION_HTML);
    expect(h.getState().consentHeld).toBe(0);
  });

  it("analytics GRANTED + personalization DENIED → delegate collect:'y' → interact FIRES (proven), seam strips pzn → ANALYTICS-ONLY body (ECID fetch + xdm retained) → NO decisions → NO fill", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fillSpy = vi.fn();
    const emit = vi.fn();
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill: fillSpy, release() {} }) };
    const compositeEmit = emitRef({ emit });

    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, consent: { analytics_storage: "granted", personalization: "denied" }, compositeEmit }));
    const w = CoarseSplitAlloyWorker.instances[0];
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    // The KEY assertion — the interact ACTUALLY FIRED (delegate liveness collect:"y"),
    // NOT suppressed. This is what a final-body-only check can't distinguish.
    await waitFor(() => globalThis.fetch.mock.calls.length >= 1);
    expect(w.collectVal).toBe("y");                               // real delegate: analytics granted → alloy SENDS
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);            // the analytics-only interact fired (not suppressed)
    const sent = JSON.parse(seenBodies[0]);
    expect(sent.events[0].query).toBeUndefined();                 // personalization query STRIPPED by the seam (emptied query removed)
    expect(JSON.stringify(sent)).not.toContain("personalization");
    expect(sent.events[0].xdm.eventType).toBe("web.webpagedetails.pageViews"); // analytics XDM RETAINED
    expect(sent.query).toEqual({ identity: { fetch: ["ECID"] } });            // top-level ECID fetch RETAINED
    await new Promise((r) => setTimeout(r, 30));                  // let the (decisions-less) round-trip settle
    expect(fillSpy).not.toHaveBeenCalled();                       // Edge returned no propositions → no fill
    expect(emit).not.toHaveBeenCalled();                          // and no proposition_display exposure (never fired)
    warnSpy.mockRestore();
  });

  it("analytics DENIED + personalization GRANTED → delegate collect:'n' → interact SUPPRESSED upstream → NO intercepted-fetch, no fill", async () => {
    const fillSpy = vi.fn();
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill: fillSpy, release() {} }) };
    const compositeEmit = emitRef();

    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, consent: { analytics_storage: "denied", personalization: "granted" }, compositeEmit }));
    const w = CoarseSplitAlloyWorker.instances[0];
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    // The event reached the chamber, but the REAL delegate (collect:"n") suppressed
    // it BEFORE any interact — so no intercepted-fetch, and thus fetch is never called.
    await waitFor(() => w.messages.some((m) => m.type === "event"));
    expect(w.collectVal).toBe("n");
    await new Promise((r) => setTimeout(r, 30)); // let the suppressed round-trip settle (result, no fetch)
    expect(globalThis.fetch).not.toHaveBeenCalled(); // suppressed upstream — zero egress
    expect(fillSpy).not.toHaveBeenCalled();
  });

  it("both DENIED → delegate collect:'n' → interact SUPPRESSED upstream → NO intercepted-fetch, no fill", async () => {
    const fillSpy = vi.fn();
    const reservedPlacements = { __view__: Promise.resolve({ id: "r1", fill: fillSpy, release() {} }) };
    const compositeEmit = emitRef();

    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, consent: { analytics_storage: "denied", personalization: "denied" }, compositeEmit }));
    const w = CoarseSplitAlloyWorker.instances[0];
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => w.messages.some((m) => m.type === "event"));
    expect(w.collectVal).toBe("n");
    await new Promise((r) => setTimeout(r, 30));
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(fillSpy).not.toHaveBeenCalled();
  });
});

describe("boot(config) — AC7: end-to-end two-phase (eager reserve -> lazy fill -> exposure captured by a GA4-vocab sink)", () => {
  beforeEach(() => {
    DecisionsAlloyWorker.instances = [];
    interactUrlFor = null;
    vi.stubGlobal("Worker", DecisionsAlloyWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [] }) })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reservePersonalization (eager) sizes the box before 'appear', then bootAlloy fills it + a GA4-vocab sink captures proposition_display (alloy ignores it)", async () => {
    // PHASE 1 (eager, pre-paint): the REAL reservePersonalization sizes the box synchronously.
    const doc = makeReserveDoc();
    const config = { connectors: [alloyEntryWithPlacement()] };
    const { reservedPlacements } = reservePersonalization(config, { document: doc });
    const appearMark = doc.el.style.minHeight; // captured "at appear" — the reserve already happened
    expect(appearMark).toBe("300px"); // reserved BEFORE appear (the no-flicker order)

    // A faithful composite-emit ref (034-03 AC2): alloy vocab (["page_view"]) IGNORES
    // proposition_display; a GA4 vocab (["*"]) CAPTURES it — proving GA4-capture + no-loop via
    // CAPTURED EVENTS + accepts, NOT a push count-return. (The 1.0 API pin, 037-01/ADR-0017,
    // removes `accepts` from the PUBLIC installed handle — this ref's `accepts` is the same
    // internal predicate `boot()` now binds to a local `booted`-array check, proven by
    // test/eds-boot-config.test.js's fan-out-gate suite; the full browser geometry/CWV proof is
    // rig/alloy-decisions.)
    const ga4Captured = [];
    const fanout = [
      { events: ["page_view"], push: () => {} }, // alloy: ignores proposition_display
      { events: ["*"], push: (e) => ga4Captured.push(e) }, // GA4: catch-all, captures
    ];
    const vocabAccepts = (voc, name) => voc.includes("*") || voc.includes(name);
    const compositeEmit = {
      accepts: (name) => fanout.some((c) => vocabAccepts(c.events, name)),
      emit: (evt) => { for (const c of fanout) if (vocabAccepts(c.events, evt.event)) c.push(evt); },
    };

    // PHASE 2 (lazy): bootAlloy with the handed-off reservedPlacements, drive page_view.
    const filled = [];
    reservedPlacements.__view__ = reservedPlacements.__view__.then((hnd) => ({ ...hnd, fill: (html) => filled.push(html) }));
    const h = await bootAlloy(alloyEntryWithPlacement({ reservedPlacements, compositeEmit }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => filled.length >= 1);
    expect(filled[0]).toBe(DECISION_HTML); // the box filled with the decision (reserve -> fill, same box)
    await waitFor(() => ga4Captured.length >= 1);
    expect(ga4Captured[0]).toMatchObject({ event: "proposition_display", scope: "__view__" }); // GA4 captured
  });
});

// ---- spec 034-02: multi-scope end-to-end (AC5) ----
// A self-reacting chamber Worker that, on a SUCCESSFUL interact, returns a
// PER-SCOPE proposition (one for __view__, one for `products`) as DATA — modeling
// an Edge/Target response to a decisionScopes:["__view__","products"] interact. The
// per-scope RESPONSE is server behavior — rig-proven here with a STUB; live-Alloy is
// a creds-gated residual (013 pattern), NOT claimed. The host maps each decision to
// its reserved box BY SCOPE and reports one exposure per scope.
const VIEW_HTML = '<div class="airlock-hero" style="height:180px">Above the fold</div>';
const PRODUCTS_HTML = '<div class="airlock-recs" style="height:120px">Recommended for you</div>';
class MultiScopeAlloyWorker {
  constructor(url, opts) {
    MultiScopeAlloyWorker.instances.push(this);
    this.url = String(url);
    this.opts = opts;
    this.messages = [];
    this.handlers = [];
    this.terminated = 0;
    this.seq = 0;
    this.propositions = [
      { scope: "__view__", content: { id: "AT:view-1", scope: "__view__", scopeDetails: { activity: { id: "act-v" }, experience: { id: "exp-v" } }, items: [{ schema: "https://ns.adobe.com/personalization/html-content-item", data: { format: "text/html", content: VIEW_HTML } }] } },
      { scope: "products", content: { id: "AT:prod-1", scope: "products", scopeDetails: { activity: { id: "act-p" }, experience: { id: "exp-p" } }, items: [{ schema: "https://ns.adobe.com/personalization/html-content-item", data: { format: "text/html", content: PRODUCTS_HTML } }] } },
    ];
  }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() { this.terminated++; }
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") {
      this.datastreamId = (m.config && m.config.datastreamId) || null;
      this.decisionScopes = (m.config && m.config.decisionScopes) || null;
      setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    } else if (m.type === "event") {
      const id = "af-" + (++this.seq);
      const body = JSON.stringify({ events: [{ xdm: { eventType: "web.webpagedetails.pageViews" } }] });
      const url = interactUrlFor ? interactUrlFor(this.datastreamId) : `${INTERACT}?configId=${this.datastreamId}`;
      setTimeout(() => this.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: {}, body }), 0);
    } else if (m.type === "intercepted-fetch-response") {
      setTimeout(() => {
        // A per-scope proposition each (the connector delivered ALL scopes, extractDecisions scope:null).
        if (m.status === 200) this.emit({ type: "decisions", decisions: this.propositions });
        this.emit({ type: "result", summary: { booted: true }, ready: [] });
      }, 0);
    }
  }
}
MultiScopeAlloyWorker.instances = [];

describe("boot(config) — AC5 (spec 034-02): 2 placements → both scopes fetched → both boxes filled by scope → both exposures reported", () => {
  beforeEach(() => {
    MultiScopeAlloyWorker.instances = [];
    interactUrlFor = null;
    vi.stubGlobal("Worker", MultiScopeAlloyWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [] }) })));
  });
  afterEach(() => vi.unstubAllGlobals());

  const twoPlacementEntry = (extra = {}) => alloyEntry({ placements: [
    { scope: "__view__", selector: "#hero", minHeight: 300, prehide: true },
    { scope: "products", selector: "#recs", minHeight: 200, prehide: true },
  ], ...extra });

  it("fills EACH box by scope via its own reserved handle, and reports one proposition_display exposure per scope", async () => {
    const viewFill = vi.fn();
    const productsFill = vi.fn();
    const reservedPlacements = {
      __view__: Promise.resolve({ id: "r-view", fill: viewFill, release() {} }),
      products: Promise.resolve({ id: "r-prod", fill: productsFill, release() {} }),
    };
    const exposures = [];
    const compositeEmit = emitRef({ emit: (evt) => exposures.push(evt) });

    const h = await bootAlloy(twoPlacementEntry({ reservedPlacements, compositeEmit }));
    // The connector learned BOTH scopes from the config (derived from placements[].scope).
    expect(initOf(MultiScopeAlloyWorker.instances[0]).config.decisionScopes).toEqual(["__view__", "products"]);
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    // Each box is filled by ITS scope's decision html (mapped host-side by scope).
    await waitFor(() => viewFill.mock.calls.length >= 1 && productsFill.mock.calls.length >= 1);
    expect(viewFill).toHaveBeenCalledWith(VIEW_HTML);
    expect(productsFill).toHaveBeenCalledWith(PRODUCTS_HTML);

    // One proposition_display exposure per scope (both reported through the wired composite-emit ref).
    await waitFor(() => exposures.length >= 2);
    const byScope = Object.fromEntries(exposures.map((e) => [e.scope, e]));
    expect(byScope.__view__).toMatchObject({ event: "proposition_display", proposition_id: "AT:view-1", activity_id: "act-v" });
    expect(byScope.products).toMatchObject({ event: "proposition_display", proposition_id: "AT:prod-1", activity_id: "act-p" });
  });

  it("end-to-end through reservePersonalization: eager reserves BOTH boxes pre-appear, lazy fills each by scope", async () => {
    // PHASE 1 (eager, pre-paint): the REAL reservePersonalization sizes BOTH boxes.
    const heroEl = { style: {}, _attrs: {}, setAttribute(k, v) { this._attrs[k] = v; }, getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; } };
    const recsEl = { style: {}, _attrs: {}, setAttribute(k, v) { this._attrs[k] = v; }, getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; } };
    const doc = { querySelector: (sel) => (sel === "#hero" ? heroEl : sel === "#recs" ? recsEl : null) };
    const config = { connectors: [twoPlacementEntry()] };
    const { reservedPlacements } = reservePersonalization(config, { document: doc });
    expect(heroEl.style.minHeight).toBe("300px"); // both reserved BEFORE appear (no-flicker order)
    expect(recsEl.style.minHeight).toBe("200px");
    expect(Object.keys(reservedPlacements).sort()).toEqual(["__view__", "products"]);

    const compositeEmit = emitRef(); // the exposure fires but this test asserts the box fills
    // PHASE 2 (lazy): bootAlloy with the handed-off reservedPlacements, drive page_view.
    const h = await bootAlloy(twoPlacementEntry({ reservedPlacements, compositeEmit }));
    h.push({ event: "page_view", page_location: "https://site/x", renderDecisions: true });

    await waitFor(() => heroEl.getAttribute("data-airlock-filled") === "1" && recsEl.getAttribute("data-airlock-filled") === "1");
    expect(heroEl.getAttribute("data-airlock-filled")).toBe("1"); // both pre-reserved boxes filled (reserve -> fill, same boxes)
    expect(recsEl.getAttribute("data-airlock-filled")).toBe("1");
  });
});

describe("bootAlloy handle — sdkConfig and controls observation (spec 064-16 recovery)", () => {
  beforeEach(() => {
    RecordingWorker.instances = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("exposes the config handed to Alloy as a clone, including clickCollectionEnabled, and no defaultConsent for a granted boot", async () => {
    const handle = await bootAlloy({ ...alloyEntry(), consentHold: undefined, consent: { analytics_storage: "granted", personalization: "granted" }, clickCollectionEnabled: true });
    const s = handle.getState();
    expect(s.sdkConfig).toMatchObject({ datastreamId: DATASTREAM_ID, orgId: "ORG@AdobeOrg", clickCollectionEnabled: true });
    expect("defaultConsent" in s.sdkConfig).toBe(false);
    s.sdkConfig.context.push("evil");
    expect(handle.getState().sdkConfig.context).not.toContain("evil");
    expect(s.controls.consentAtBoot).toEqual({ analytics_storage: "granted", personalization: "granted" });
    expect(s.controls.consentGateWired).toBe(true);
    handle.dispose();
  });

  it("the observed sdkConfig is the serialized boot snapshot even when the caller mutates its context array afterwards", async () => {
    const context = ["web", "device", "environment", "placeContext"];
    const handle = await bootAlloy({ ...alloyEntry(), consentHold: undefined, consent: { analytics_storage: "granted", personalization: "granted" }, context });
    const sent = structuredClone(RecordingWorker.instances.at(-1).messages.find((m) => m.type === "init").config.context); // what a real postMessage serialized
    context.push("after-boot-change");
    context[0] = "mutated";
    expect(handle.getState().sdkConfig.context).toEqual(["web", "device", "environment", "placeContext"]);
    expect(handle.getState().sdkConfig.context).toEqual(sent);
    expect(sent).not.toContain("after-boot-change");
    handle.dispose();
  });

  it("a later setConsent does not rewrite consentAtBoot", async () => {
    const handle = await bootAlloy({ ...alloyEntry(), consentHold: undefined, consent: { analytics_storage: "denied" } });
    handle.setConsent({ analytics_storage: "granted" });
    expect(handle.getState().controls.consentAtBoot).toEqual({ analytics_storage: "denied" });
    handle.dispose();
  });
});

// 071-03 T-CFG characterization (NOT a proof; T-CFG stays UNPROVEN). It follows the public boot's
// real init message into the real chamber worker file and records where the three Alloy config
// blocks first go missing. Entry presence (hop 1) is by construction. Nothing here loads stock
// Alloy: the importScripts stub only hands the worker a command recorder. The fake self needs only
// postMessage, fetch and importScripts.
describe("T-CFG config forwarding characterization (071-03)", () => {
  const BLOCKS = {
    streamingMedia: { channel: "tcfg-media", playerName: "tcfg-player", appVersion: "1.2.3" },
    pushNotifications: { vapidPublicKey: "tcfg-vapid", appId: "tcfg-app" },
    conversation: { streaming: true, nested: { list: ["a", "b"] } },
  };
  const CONTROLS = { thirdPartyCookiesEnabled: false, clickCollectionEnabled: true, context: ["web", "device"] };
  let hostFetch;
  let priorSelf;

  beforeEach(() => {
    RecordingWorker.instances = [];
    hostFetch = vi.fn(() => { throw new Error("T-CFG characterization: unexpected host fetch"); });
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", hostFetch);
    priorSelf = Object.getOwnPropertyDescriptor(globalThis, "self");
  });
  afterEach(() => {
    if (priorSelf) Object.defineProperty(globalThis, "self", priorSelf); else delete globalThis.self;
    vi.unstubAllGlobals();
  });

  // Boot through the public path, capture the posted init message first, then (only after) install the
  // fake self and feed that same message to the real worker file.
  async function runJoined() {
    const entry = alloyEntry({ ...CONTROLS, ...BLOCKS });
    const handle = await boot({ connectors: [entry] });
    try {
      // structuredClone simulates the Worker postMessage boundary; the payload is not rebuilt.
      const init = structuredClone(initOf(alloyWorker()));
      expect(init).toBeTruthy();

      const recorder = vi.fn(() => Promise.resolve({}));
      const workerFetch = vi.fn(() => { throw new Error("T-CFG characterization: unexpected worker fetch"); });
      const fakeSelf = { postMessage: vi.fn(), fetch: workerFetch };
      // Two loads (ADR-0074): the stock bundle, then the chamber config file, which registers an empty config.
      fakeSelf.importScripts = vi.fn((u) => { if (String(u).includes("alloy.config.js")) fakeSelf.defineChamberConfig({}); else fakeSelf.alloy = recorder; });
      const importScripts = fakeSelf.importScripts; // the worker revokes the property after load
      globalThis.self = fakeSelf;
      vi.resetModules();
      await import("../connectors/alloy/alloy-chamber.worker.js");
      fakeSelf.onmessage({ data: init });
      await waitFor(() => recorder.mock.calls.some((c) => c[0] === "configure"));

      // Zero-I/O boundary, enforced for every caller.
      expect(importScripts).toHaveBeenCalledTimes(2);
      expect(workerFetch).not.toHaveBeenCalled();
      expect(hostFetch).not.toHaveBeenCalled();
      expect(fakeSelf.postMessage.mock.calls.some((c) => c[0] && c[0].type === "intercepted-fetch")).toBe(false);

      return { entry, init, configure: recorder.mock.calls.find((c) => c[0] === "configure")[1] };
    } finally {
      handle.dispose();
    }
  }

  it("records per-block presence at entry / init config / configure and the first divergence", async () => {
    const { entry, init, configure } = await runJoined();

    const outcomes = {};
    for (const key of Object.keys(BLOCKS)) {
      const at = { entry: key in entry, init: key in init.config, configure: key in configure };
      outcomes[key] = { ...at, firstDivergence: ["entry", "init", "configure"].find((hop) => !at[hop]) ?? null };
    }
    // Observed at the base: the host builds init.config from a fixed key list, so the first
    // divergence is the init message. A later change that forwards a block turns this red.
    expect(outcomes).toEqual({
      streamingMedia: { entry: true, init: false, configure: false, firstDivergence: "init" },
      pushNotifications: { entry: true, init: false, configure: false, firstDivergence: "init" },
      conversation: { entry: true, init: false, configure: false, firstDivergence: "init" },
    });
  });

  it("control keys the host already forwards reach configure unchanged through the joined path", async () => {
    const { configure } = await runJoined();
    expect(configure.thirdPartyCookiesEnabled).toBe(CONTROLS.thirdPartyCookiesEnabled);
    expect(configure.clickCollectionEnabled).toBe(CONTROLS.clickCollectionEnabled);
    expect(configure.context).toEqual(CONTROLS.context);
  });
});

describe("071-07 ungrouped Activity Collector link filters (real configured adapter, fake worker, no SDK)", () => {
  let listener; let clickable;
  beforeEach(() => {
    RecordingWorker.instances = [];
    listener = null; clickable = null;
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
    vi.stubGlobal("window", { location: globalThis.location });
    vi.stubGlobal("document", { cookie: "", documentElement: {}, createElement: () => ({}), querySelectorAll: (sel) => (sel === "#cta" ? [clickable] : []), addEventListener: (t, fn) => { if (t === "click") listener = fn; }, removeEventListener() {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  const link = () => ({ tagName: "A", nodeName: "A", nodeType: 1, href: "https://site.example/next", innerText: "Go", textContent: "Go", childNodes: [], parentNode: { id: "box", nodeName: "DIV", parentNode: null }, getAttribute: () => null });
  // Boots the real adapter with the page's options, clicks the link through its own listener and returns what the chamber was handed.
  const CLICK_ITEM = { id: "p", scope: "s", scopeDetails: { decisionProvider: "TGT" }, items: [{ id: "i", schema: "https://ns.adobe.com/personalization/dom-action", data: { type: "click", selector: "#cta" }, characteristics: { trackingLabel: "tl" } }] };
  const click = async (opts = {}, el = link(), { target = false } = {}) => {
    const diag = [];
    const handle = await bootAlloy(alloyEntry({ onDiagnostic: (d) => diag.push(d), ...opts }));
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });
    clickable = el;
    // A registered Target click item: the real renderer stores it and the listener merges its interact into the click.
    if (target) await handle.applyPropositions({ propositions: [CLICK_ITEM] });
    listener({ target: el });
    await new Promise((r) => setTimeout(r, 50));
    handle.dispose();
    return { diag: diag.filter((d) => /^click-filter|^unsupported-callback$/.test(d.kind)), events: eventsOf(w).map((m) => JSON.stringify(m)), el };
  };
  const unsupported = (diag) => diag.filter((d) => d.kind === "unsupported-callback").map((d) => d.option);

  it("a modern filterClickDetails edits name/region, type/url and page name/id type in place; it sees the original element and its return value is ignored", async () => {
    const seen = [];
    const el = link();
    const r = await click({ clickCollection: { filterClickDetails: (p) => { seen.push(p.clickedElement); p.linkName = "N2"; p.linkRegion = "R2"; p.linkType = "download"; p.linkUrl = "https://site.example/f.pdf"; p.pageName = "PG"; p.pageIDType = 7; return { linkName: "ignored" }; } } }, el);
    expect(seen).toEqual([el]);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toContain('"name":"N2","region":"R2","type":"download","URL":"https://site.example/f.pdf"');
    expect(r.events[0]).toContain('"page":"PG","link":"N2","region":"R2","pageIDType":7');
    expect(unsupported(r.diag)).toEqual([]);
  });

  it("the modern filter takes precedence over a legacy one, which is not called", async () => {
    const legacy = vi.fn();
    const r = await click({ onBeforeLinkClickSend: legacy, clickCollection: { filterClickDetails: (p) => { p.linkName = "M"; } } });
    expect(legacy).not.toHaveBeenCalled();
    expect(r.events[0]).toContain('"name":"M"');
  });

  it("a legacy filter gets { clickedElement, xdm, data } with the original element; its edits and xdm/data replacements are sent as plain data, its returned object is ignored", async () => {
    const el = link();
    let got;
    const r = await click({ onBeforeLinkClickSend: (o) => { got = o; o.xdm = { eventType: "web.webinteraction.linkClicks", web: { webInteraction: { name: "L2", region: "box", type: "other", URL: "https://site.example/next", linkClicks: { value: 1 } } }, cb: () => 1, node: el }; o.data.extra = 1; return { xdm: { bad: 1 } }; } }, el);
    expect(got.clickedElement).toBe(el);
    expect(Object.keys(got).sort()).toEqual(["clickedElement", "data", "xdm"]);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toContain('"name":"L2"');
    expect(r.events[0]).toContain('"extra":1');
    expect(r.events[0]).not.toMatch(/"cb"|"node"|bad|parentNode/);
  });

  it("a legacy replacement is the effective data: edited type is re-checked for eligibility, and a deleted data is not rebuilt", async () => {
    expect((await click({ clickCollection: { downloadLinkEnabled: false }, onBeforeLinkClickSend: (o) => { o.xdm.web.webInteraction.type = "download"; } })).events).toHaveLength(0);
    RecordingWorker.instances = [];
    const r = await click({ onBeforeLinkClickSend: (o) => { delete o.data; } });
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toContain('"name":"Go"');
    expect(r.events[0]).not.toContain("activitymap");
    RecordingWorker.instances = [];
    const xdmBlank = (o) => { o.xdm = { web: { webInteraction: { name: "", region: "box", type: "other", URL: "https://site.example/next" } } }; };
    // Stock copy-back: a truthy Activity Map link wins over a blank xdm name, so the click is still valid.
    expect((await click({ onBeforeLinkClickSend: xdmBlank })).events).toHaveLength(1);
    RecordingWorker.instances = [];
    expect((await click({ onBeforeLinkClickSend: (o) => { xdmBlank(o); o.data.__adobe.analytics.contextData.a.activitymap.link = ""; } })).events).toHaveLength(0);
    RecordingWorker.instances = [];
    expect((await click({ onBeforeLinkClickSend: (o) => { xdmBlank(o); delete o.data; } })).events).toHaveLength(0);
    RecordingWorker.instances = [];
    // Provided data is kept even when the activity map is not valid (stock mergeData / truthy filteredData).
    const custom = await click({ onBeforeLinkClickSend: (o) => { o.data = { custom: 1 }; } });
    expect(custom.events).toHaveLength(1);
    expect(custom.events[0]).toContain('"custom":1');
  });

  it("a modern filter accessor that throws on read drops the link segment, keeps Target, and is diagnosed as invalid", async () => {
    const r = await click({ clickCollection: { filterClickDetails: (p) => { Object.defineProperty(p, "linkName", { get() { throw new Error("boom"); } }); } } }, { ...link(), id: "cta" }, { target: true });
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toContain("propositionInteract");
    expect(r.events[0]).not.toContain("linkClicks");
    expect(r.diag.map((d) => d.kind)).toEqual(["click-filter-invalid-result"]);
  });

  it("a malformed replacement is diagnosed and the link segment is not sent", async () => {
    const r = await click({ onBeforeLinkClickSend: (o) => { const c = {}; c.self = c; o.data = c; } });
    expect(r.events).toHaveLength(0);
    expect(r.diag.map((d) => d.kind)).toEqual(["click-filter-invalid-result"]);
  });

  it("an accepted link filter plus a registered Target click item is ONE merged event; false keeps the Target interaction once; a throw sends nothing", async () => {
    const merged = await click({ onBeforeLinkClickSend: (o) => { o.xdm._experience = { sibling: { keep: 1 }, decisioning: { extra: 1 } }; } }, { ...link(), id: "cta" }, { target: true });
    expect(merged.events[0]).toContain('"keep":1');
    expect(merged.events[0]).toContain('"extra":1');
    expect(merged.events[0]).toContain('"interact":1');
    expect(merged.events).toHaveLength(1);
    expect(merged.events[0]).toContain("linkClicks");
    expect(merged.events[0]).toContain("propositionInteract");
    for (const opts of [{ clickCollection: { filterClickDetails: () => false } }, { onBeforeLinkClickSend: () => false }]) {
      RecordingWorker.instances = [];
      const r = await click(opts, link(), { target: true });
      expect(r.events).toHaveLength(1);
      expect(r.events[0]).toContain("propositionInteract");
      expect(r.events[0]).not.toContain("linkClicks");
    }
    RecordingWorker.instances = [];
    const t = await click({ onBeforeLinkClickSend: () => { throw new Error("x"); } }, link(), { target: true });
    expect(t.events).toHaveLength(0);
    expect(t.diag.map((d) => d.kind)).toEqual(["click-filter-threw"]);
  });

  for (const [name, opts] of [["modern", { clickCollection: { filterClickDetails: () => false } }], ["legacy", { onBeforeLinkClickSend: () => false }]]) {
    it(`a literal false from the ${name} filter drops the link segment (no event without Target)`, async () => {
      expect((await click(opts)).events).toHaveLength(0);
    });
  }

  it("a synchronous filter throw sends nothing and is diagnosed as click-filter-threw, without throwing from the listener", async () => {
    for (const opts of [{ clickCollection: { filterClickDetails: () => { throw new Error("boom"); } } }, { onBeforeLinkClickSend: () => { throw new Error("boom"); } }]) {
      RecordingWorker.instances = [];
      const r = await click(opts);
      expect(r.events).toHaveLength(0);
      expect(r.diag.filter((d) => d.kind === "click-filter-threw")).toHaveLength(1);
    }
  });

  it("eligibility and non-empty fields are checked on the effective properties", async () => {
    expect((await click({ clickCollection: { downloadLinkEnabled: false, filterClickDetails: (p) => { p.linkType = "download"; } } })).events).toHaveLength(0);
    RecordingWorker.instances = [];
    expect((await click({ clickCollection: { filterClickDetails: (p) => { p.linkName = ""; } } })).events).toHaveLength(0);
  });

  it("with no filter the link click is unchanged, and with clickCollectionEnabled:false no filter runs", async () => {
    const r = await click();
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toContain('"name":"Go","region":"box","type":"other","URL":"https://site.example/next"');
    RecordingWorker.instances = [];
    const f = vi.fn();
    const off = await click({ clickCollectionEnabled: false, clickCollection: { filterClickDetails: f } });
    expect(f).not.toHaveBeenCalled();
    expect(off.events).toHaveLength(0);
    expect(off.diag).toEqual([]); // no filter diagnostic (the consent-hold warning is unrelated)
  });
});

describe("071-08 transient same-page click grouping (real configured adapter, fake worker, no SDK)", () => {
  let listeners; let clickable; let storageTouched;
  beforeEach(() => {
    RecordingWorker.instances = [];
    listeners = []; clickable = null; storageTouched = 0;
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
    const guard = { get() { storageTouched++; throw new Error("no storage"); } };
    const win = { location: globalThis.location };
    Object.defineProperty(win, "sessionStorage", guard); Object.defineProperty(win, "localStorage", guard);
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", { cookie: "", documentElement: {}, createElement: () => ({}), querySelectorAll: (sel) => (sel === "#cta" ? [clickable] : []), addEventListener: (t, fn) => { if (t === "click") listeners.push(fn); }, removeEventListener(t, fn) { listeners = listeners.filter((l) => l !== fn); } });
  });
  afterEach(() => vi.unstubAllGlobals());

  const el = (href = "https://site.example/next", extra = {}) => ({ tagName: "A", nodeName: "A", nodeType: 1, href, innerText: "Go", textContent: "Go", childNodes: [], parentNode: { id: "box", nodeName: "DIV", parentNode: null }, getAttribute: () => null, ...extra });
  const CLICK_ITEM = { id: "p", scope: "s", scopeDetails: { decisionProvider: "TGT" }, items: [{ id: "i", schema: "https://ns.adobe.com/personalization/dom-action", data: { type: "click", selector: "#cta" }, characteristics: { trackingLabel: "tl" } }] };
  const GROUP = { eventGroupingEnabled: true };
  const start = async (opts = {}) => {
    const diag = [];
    const handle = await bootAlloy(alloyEntry({ onDiagnostic: (d) => diag.push(d), ...opts, clickCollection: { ...GROUP, ...(opts.clickCollection || {}) } }));
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });
    const settle = async () => { await new Promise((r) => setTimeout(r, 40)); w.emit({ type: "result", summary: {}, ready: [] }); await new Promise((r) => setTimeout(r, 20)); };
    const clickOn = async (e, { target = false } = {}) => {
      clickable = e;
      if (target) await handle.applyPropositions({ propositions: [CLICK_ITEM] });
      listeners[listeners.length - 1]({ target: e });
      await settle();
    };
    const events = () => eventsOf(w).map((m) => JSON.stringify(m));
    return { handle, w, diag, clickOn, settle, events };
  };

  it("an eligible internal link is saved, not sent; the next named event carries it once, keeps its own type, and nothing else is queued", async () => {
    const s = await start();
    await s.clickOn(el());
    expect(s.events()).toHaveLength(0);
    s.handle.push({ event: "page_view", page_location: "https://site.example/next", page_title: "Next", xdm: { eventType: "web.webpagedetails.pageViews" } });
    await s.settle();
    expect(s.events()).toHaveLength(1);
    expect(s.events()[0]).toContain('"name":"Go","region":"box","type":"other","URL":"https://site.example/next"');
    expect(s.events()[0]).toContain('"page":"https://site.example/p","link":"Go","region":"box","pageIDType":0');
    expect(s.events()[0]).toContain("web.webpagedetails.pageViews");
    expect(s.events()[0]).not.toContain("web.webinteraction.linkClicks");
    s.handle.push({ event: "page_view", page_title: "Third" });
    await s.settle();
    expect(s.events()).toHaveLength(2);
    expect(s.events()[1]).not.toContain("webInteraction");
    s.handle.dispose();
  });

  it("a plain page_view without xdm keeps the connector's default pageViews xdm (type, name, URL) beside the recalled link", async () => {
    const s = await start();
    await s.clickOn(el());
    s.handle.push({ event: "page_view", page_title: "N", page_location: "https://site.example/next" });
    await s.settle();
    expect(s.events()).toHaveLength(1);
    const e = s.events()[0];
    expect(e).toContain('"eventType":"web.webpagedetails.pageViews"');
    expect(e).toContain('"webPageDetails":{"URL":"https://site.example/next","name":"N"}');
    expect(e).toContain('"webInteraction":{"name":"Go"');
    s.handle.dispose();
  });

  it("the latest eligible click wins, page-supplied fields win, and an unnamed event does not consume the snapshot", async () => {
    const s = await start();
    await s.clickOn(el("https://site.example/a"));
    await s.clickOn(el("https://site.example/b"));
    s.handle.push({ event: "custom" });
    await s.settle();
    expect(s.events()[0]).not.toContain("webInteraction");
    s.handle.push({ event: "page_view", page_title: "T", xdm: { web: { webInteraction: { name: "Mine" } } } });
    await s.settle();
    expect(s.events()).toHaveLength(2);
    expect(s.events()[1]).toContain('"name":"Mine"');
    expect(s.events()[1]).toContain('"URL":"https://site.example/b"');
    s.handle.dispose();
  });

  it("the modern filter runs in grouped mode on the click's properties and the filtered values are saved; false saves nothing and keeps Target", async () => {
    const s = await start({ clickCollection: { filterClickDetails: (p) => { p.linkName = "Renamed"; p.pageName = "PG"; p.pageIDType = 3; } } });
    await s.clickOn(el());
    s.handle.push({ event: "page_view", page_title: "N" });
    await s.settle();
    expect(s.events()[0]).toContain('"name":"Renamed"');
    expect(s.events()[0]).toContain('"page":"PG","link":"Renamed","region":"box","pageIDType":3');
    s.handle.dispose();
    RecordingWorker.instances = []; listeners = [];
    const f = await start({ clickCollection: { filterClickDetails: () => false } });
    await f.clickOn(el(), { target: true });
    expect(f.events()).toHaveLength(1);
    expect(f.events()[0]).toContain("propositionInteract");
    f.handle.push({ event: "page_view", page_title: "N" });
    await f.settle();
    expect(f.events()[1]).not.toContain("webInteraction");
    f.handle.dispose();
  });

  it("a throwing or invalid filter result stops or drops the click, diagnoses it and saves nothing", async () => {
    const t = await start({ clickCollection: { filterClickDetails: () => { throw new Error("boom"); } } });
    await t.clickOn(el(), { target: true });
    expect(t.events()).toHaveLength(0);
    expect(t.diag.map((d) => d.kind)).toContain("click-filter-threw");
    t.handle.push({ event: "page_view", page_title: "N" });
    await t.settle();
    expect(t.events()[0]).not.toContain("webInteraction");
    t.handle.dispose();
  });

  it("a legacy-only filter runs and the click is sent now (stock bypass); the filter is not reported unsupported", async () => {
    const legacy = vi.fn((o) => { o.xdm.web.webInteraction.name = "Legacy"; });
    const s = await start({ onBeforeLinkClickSend: legacy });
    await s.clickOn(el());
    expect(legacy).toHaveBeenCalled();
    expect(s.events()).toHaveLength(1);
    expect(s.events()[0]).toContain('"name":"Legacy"');
    expect(s.diag.filter((d) => d.kind === "unsupported-callback")).toEqual([]);
    s.handle.dispose();
  });

  it("an exit link sent now clears the snapshot; a cancelled (disallowed) link leaves it untouched", async () => {
    const s = await start({ clickCollection: { downloadLinkEnabled: false } });
    await s.clickOn(el("https://site.example/a"));
    await s.clickOn(el("https://site.example/f.pdf"));
    expect(s.events()).toHaveLength(0);
    s.handle.push({ event: "page_view", page_title: "N" });
    await s.settle();
    expect(s.events()[0]).toContain('"URL":"https://site.example/a"');
    await s.clickOn(el("https://site.example/a"));
    await s.clickOn(el("https://other.example/x"));
    expect(s.events()).toHaveLength(2);
    expect(s.events()[1]).toContain('"type":"exit"');
    s.handle.push({ event: "page_view", page_title: "N2" });
    await s.settle();
    expect(s.events()[2]).not.toContain("webInteraction");
    s.handle.dispose();
  });

  it("a Target interaction is sent immediately on its own while the link is saved", async () => {
    const s = await start();
    await s.clickOn({ ...el(), id: "cta" }, { target: true });
    expect(s.events()).toHaveLength(1);
    expect(s.events()[0]).toContain("propositionInteract");
    expect(s.events()[0]).not.toContain("linkClicks");
    s.handle.push({ event: "page_view", page_title: "N" });
    await s.settle();
    expect(s.events()).toHaveLength(2);
    expect(s.events()[1]).toContain('"name":"Go"');
    expect(s.events()[1]).not.toContain("propositionInteract");
    s.handle.dispose();
  });

  it("pending consent saves nothing (the click follows the existing composition); a revocation clears a saved link and a later grant does not revive it", async () => {
    const p = await start({ consentHold: undefined, consent: { analytics_storage: "pending" } });
    await p.clickOn(el());
    p.handle.setConsent({ analytics_storage: "granted" });
    p.handle.push({ event: "page_view", page_title: "N" });
    await p.settle();
    expect(p.events().join()).toContain("web.webinteraction.linkClicks"); // held, then released as its own event
    expect(p.events().filter((e) => e.includes("webInteraction") && !e.includes("linkClicks"))).toHaveLength(0);
    p.handle.dispose();
    RecordingWorker.instances = []; listeners = [];
    const s = await start({ consent: { analytics_storage: "granted" } });
    await s.clickOn(el());
    s.handle.setConsent({ analytics_storage: "denied" });
    s.handle.setConsent({ analytics_storage: "granted" });
    s.handle.push({ event: "page_view", page_title: "N" });
    await s.settle();
    expect(s.events().join()).not.toContain("webInteraction");
    s.handle.dispose();
  });

  it("dispose clears the snapshot and removes the listener; two handles keep separate snapshots; no storage is touched", async () => {
    const a = await start();
    await a.clickOn(el("https://site.example/a"));
    const aListener = listeners[0];
    RecordingWorker.instances = [];
    const b = await start();
    await b.clickOn(el("https://site.example/b"));
    expect(b.events()).toHaveLength(0);
    b.handle.push({ event: "page_view", page_title: "N" });
    await b.settle();
    expect(b.events()[0]).toContain('"URL":"https://site.example/b"');
    expect(a.events()).toHaveLength(0);
    a.handle.dispose();
    expect(listeners).not.toContain(aListener);
    b.handle.dispose();
    expect(storageTouched).toBe(0);
  });

  describe("071-09 activity-map-only click grouping", () => {
    const strip = (p) => { p.linkUrl = ""; };
    const AM = '"page":"https://site.example/p","link":"Go","region":"box","pageIDType":0';

    it("a modern filter that strips linkUrl saves the map data; the next named event gets data only, once", async () => {
      const s = await start({ clickCollection: { filterClickDetails: strip } });
      await s.clickOn(el());
      expect(s.events()).toHaveLength(0);
      s.handle.push({ event: "page_view", page_title: "N", page_location: "https://site.example/next" });
      await s.settle();
      expect(s.events()).toHaveLength(1);
      expect(s.events()[0]).toContain(AM);
      expect(s.events()[0]).not.toContain("webInteraction");
      expect(s.events()[0]).not.toContain('"xdm"');
      s.handle.push({ event: "page_view", page_title: "N2" });
      await s.settle();
      expect(s.events()[1]).not.toContain("activitymap");
      s.handle.dispose();
    });

    it("a legacy filter that leaves only data saves it, even though the legacy bypass applies to links", async () => {
      const s = await start({ onBeforeLinkClickSend: (o) => { delete o.xdm; } });
      await s.clickOn(el());
      expect(s.events()).toHaveLength(0);
      s.handle.push({ event: "page_view", page_title: "N" });
      await s.settle();
      expect(s.events()).toHaveLength(1);
      expect(s.events()[0]).toContain(AM);
      expect(s.events()[0]).not.toContain("webInteraction");
      s.handle.dispose();
    });

    it("grouping off keeps today's output: nothing sent, nothing saved", async () => {
      const s = await start({ clickCollection: { eventGroupingEnabled: false, filterClickDetails: strip } });
      await s.clickOn(el());
      expect(s.events()).toHaveLength(0);
      s.handle.push({ event: "page_view", page_title: "N" });
      await s.settle();
      expect(s.events()[0]).not.toContain("activitymap");
      s.handle.dispose();
    });

    it("consent closed at click time saves nothing", async () => {
      const s = await start({ consent: { analytics_storage: "pending" }, clickCollection: { filterClickDetails: strip } });
      await s.clickOn(el());
      s.handle.setConsent({ analytics_storage: "granted" });
      s.handle.push({ event: "page_view", page_title: "N" });
      await s.settle();
      expect(s.events().join()).not.toContain("activitymap");
      s.handle.dispose();
    });

    it("a later valid link sent now clears the saved map data", async () => {
      const s = await start({ clickCollection: { filterClickDetails: (p) => { if (p.linkUrl.endsWith("/a")) p.linkUrl = ""; } } });
      await s.clickOn(el("https://site.example/a"));
      await s.clickOn(el("https://other.example/x"));
      expect(s.events()).toHaveLength(1);
      expect(s.events()[0]).toContain('"type":"exit"');
      s.handle.push({ event: "page_view", page_title: "N" });
      await s.settle();
      expect(s.events()[1]).not.toContain("activitymap");
      s.handle.dispose();
    });

    it("a Target interaction on a map-only click is still sent immediately", async () => {
      const s = await start({ clickCollection: { filterClickDetails: strip } });
      await s.clickOn({ ...el(), id: "cta" }, { target: true });
      expect(s.events()).toHaveLength(1);
      expect(s.events()[0]).toContain("propositionInteract");
      expect(s.events()[0]).not.toContain("activitymap");
      s.handle.push({ event: "page_view", page_title: "N" });
      await s.settle();
      expect(s.events()).toHaveLength(2);
      expect(s.events()[1]).toContain(AM);
      s.handle.dispose();
    });
  });

  it("without the opt-in nothing is grouped (default off)", async () => {
    const diag = [];
    const handle = await bootAlloy(alloyEntry({ onDiagnostic: (d) => diag.push(d), clickCollection: { eventGroupingEnabled: "yes" } }));
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });
    clickable = el();
    listeners[0]({ target: clickable });
    await new Promise((r) => setTimeout(r, 40));
    expect(eventsOf(w)).toHaveLength(1);
    handle.dispose();
  });
});

describe("071-10 click session persistence (real configured adapter, fake worker, no SDK)", () => {
  const KEY = "com.adobe.alloy.ORG@AdobeOrgclickData";
  const LINK = { linkName: "Go", linkRegion: "box", linkType: "other", linkUrl: "https://site.example/next", pageName: "https://site.example/p", pageIDType: 0 };
  const BOTH = { eventGroupingEnabled: true, sessionStorageEnabled: true };
  let listeners; let clickable; let touched; let store; let mode;
  const makeStore = (seed = {}) => {
    const m = new Map(Object.entries(seed));
    return {
      m, log: [],
      getItem(k) { this.log.push(["get", k]); if (mode.getItem) throw new Error("get"); return m.has(k) ? m.get(k) : null; },
      setItem(k, v) { this.log.push(["set", k]); if (mode.setItem) throw new Error("set"); m.set(k, String(v)); },
      removeItem(k) { this.log.push(["remove", k]); if (mode.removeItem) throw new Error("remove"); m.delete(k); },
      key: (i) => [...m.keys()][i] ?? null,
      get length() { return m.size; },
    };
  };
  const setup = (seed) => {
    mode = {};
    store = makeStore(seed);
    const win = { location: globalThis.location };
    Object.defineProperty(win, "sessionStorage", { get() { touched++; if (mode.getter) throw new Error("no storage"); return store; } });
    vi.stubGlobal("window", win);
  };
  beforeEach(() => {
    RecordingWorker.instances = [];
    listeners = []; clickable = null; touched = 0;
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
    vi.stubGlobal("document", { cookie: "", documentElement: {}, createElement: () => ({}), querySelectorAll: (sel) => (sel === "#cta" ? [clickable] : []), addEventListener: (t, fn) => { if (t === "click") listeners.push(fn); }, removeEventListener(t, fn) { listeners = listeners.filter((l) => l !== fn); } });
    setup();
  });
  afterEach(() => vi.unstubAllGlobals());

  const el = (href = "https://site.example/next") => ({ tagName: "A", nodeName: "A", nodeType: 1, href, innerText: "Go", textContent: "Go", childNodes: [], parentNode: { id: "box", nodeName: "DIV", parentNode: null }, getAttribute: () => null });
  const CLICK_ITEM = { id: "p", scope: "s", scopeDetails: { decisionProvider: "TGT" }, items: [{ id: "i", schema: "https://ns.adobe.com/personalization/dom-action", data: { type: "click", selector: "#cta" }, characteristics: { trackingLabel: "tl" } }] };
  const start = async (clickCollection = BOTH, opts = {}) => {
    const handle = await bootAlloy(alloyEntry({ ...opts, clickCollection }));
    const w = alloyWorker();
    w.emit({ type: "phase", name: "configured" });
    const settle = async () => { await new Promise((r) => setTimeout(r, 40)); w.emit({ type: "result", summary: {}, ready: [] }); await new Promise((r) => setTimeout(r, 20)); };
    const clickOn = async (e, { target = false } = {}) => {
      clickable = e;
      if (target) await handle.applyPropositions({ propositions: [CLICK_ITEM] });
      listeners[listeners.length - 1]({ target: e });
      await settle();
    };
    const events = () => eventsOf(w).map((m) => JSON.stringify(m));
    return { handle, w, clickOn, settle, events };
  };
  const named = async (s, title = "N") => { s.handle.push({ event: "page_view", page_title: title, page_location: "https://site.example/next" }); await s.settle(); };

  it("default off: neither opt-in alone, nor neither, touches sessionStorage", async () => {
    for (const cc of [{ eventGroupingEnabled: true }, { sessionStorageEnabled: true }, { eventGroupingEnabled: true, sessionStorageEnabled: "yes" }, { eventGroupingEnabled: "yes", sessionStorageEnabled: true }]) {
      setup({ [KEY]: JSON.stringify(LINK) });
      RecordingWorker.instances = []; listeners = [];
      const s = await start(cc);
      await s.clickOn(el());
      await named(s);
      s.handle.dispose();
      expect(touched).toBe(0);
      expect(store.log).toEqual([]);
    }
  });

  it("both opt-ins: a saved link is written as JSON of the snapshot fields only, under the org-prefixed key", async () => {
    const s = await start();
    await s.clickOn(el());
    expect(s.events()).toHaveLength(0);
    expect(JSON.parse(store.m.get(KEY))).toEqual(LINK);
    s.handle.dispose();
  });

  it("cross-load: a seeded snapshot is recalled once into the next named event, then storage holds only {pageName,pageIDType}", async () => {
    setup({ [KEY]: JSON.stringify(LINK) });
    const s = await start();
    await named(s, "Next");
    expect(s.events()).toHaveLength(1);
    expect(s.events()[0]).toContain('"webInteraction":{"name":"Go","region":"box","type":"other","URL":"https://site.example/next"');
    expect(s.events()[0]).toContain('"page":"https://site.example/p","link":"Go","region":"box","pageIDType":0');
    expect(JSON.parse(store.m.get(KEY))).toEqual({ pageName: "https://site.example/p", pageIDType: 0 });
    await named(s, "Third");
    expect(s.events()[1]).not.toContain("webInteraction");
    s.handle.dispose();
  });

  it("a saved link recalled in the same load also overwrites storage with the page fields", async () => {
    const s = await start();
    await s.clickOn(el());
    await named(s);
    expect(s.events()[0]).toContain('"webInteraction"');
    expect(JSON.parse(store.m.get(KEY))).toEqual({ pageName: "https://site.example/p", pageIDType: 0 });
    s.handle.dispose();
  });

  it("malformed JSON and invalid shapes are ignored and removed", async () => {
    for (const bad of ["{not json", "[1,2]", JSON.stringify({ linkUrl: { a: 1 }, linkName: "x" }), JSON.stringify("str")]) {
      setup({ [KEY]: bad });
      RecordingWorker.instances = []; listeners = [];
      const s = await start();
      await named(s);
      expect(s.events()[0]).not.toContain("webInteraction");
      expect(store.m.has(KEY)).toBe(false);
      s.handle.dispose();
    }
  });

  it("consent pending: no read or write; after grant the stored snapshot is recalled", async () => {
    setup({ [KEY]: JSON.stringify(LINK) });
    const s = await start(BOTH, { consent: { analytics_storage: "pending" } });
    await s.clickOn(el());
    expect(touched).toBe(0);
    expect(store.log).toEqual([]);
    s.handle.setConsent({ analytics_storage: "granted" });
    await named(s);
    expect(store.log.some(([op, k]) => op === "get" && k === KEY)).toBe(true);
    s.handle.dispose();
  });

  it("consent denied and purpose analytics_storage denied: no read, no write (purpose denial drops writes)", async () => {
    setup({ [KEY]: JSON.stringify(LINK) });
    const s = await start(BOTH, { consent: { analytics_storage: "denied" } });
    await s.clickOn(el());
    await named(s);
    expect(touched).toBe(0);
    expect(store.log).toEqual([]);
    s.handle.dispose();
  });

  it("revoking consent removes the key", async () => {
    const s = await start(BOTH, { consent: { analytics_storage: "granted" } });
    await s.clickOn(el());
    expect(store.m.has(KEY)).toBe(true);
    s.handle.setConsent({ analytics_storage: "denied" });
    expect(store.m.has(KEY)).toBe(false);
    s.handle.dispose();
  });

  it("consent pending at boot, then grant and revoke: the stale key is removed and a re-grant recalls nothing", async () => {
    setup({ [KEY]: JSON.stringify(LINK) });
    const s = await start(BOTH, { consent: { analytics_storage: "pending" } });
    expect(touched).toBe(0);
    s.handle.setConsent({ analytics_storage: "granted" });
    s.handle.setConsent({ analytics_storage: "denied" });
    expect(store.m.has(KEY)).toBe(false);
    s.handle.setConsent({ analytics_storage: "granted" });
    await named(s);
    expect(s.events().join()).not.toContain("webInteraction");
    expect(s.events().join()).not.toContain("activitymap");
    expect(store.m.has(KEY)).toBe(false);
    s.handle.dispose();
  });

  it("storageGrantNarrowing that excludes the key disables persistence; memory-only grouping still works", async () => {
    const s = await start(BOTH, { storageGrantNarrowing: { sessionStorage: ["com.adobe.alloy.instance.alloy.debug"] } });
    await s.clickOn(el());
    expect(touched).toBe(0);
    await named(s);
    expect(s.events()[0]).toContain('"webInteraction"');
    s.handle.dispose();
  });

  it("a narrowing that names the click key keeps persistence and does not throw", async () => {
    const s = await start(BOTH, { storageGrantNarrowing: { sessionStorage: [KEY] } });
    await s.clickOn(el());
    expect(store.m.has(KEY)).toBe(true);
    s.handle.dispose();
  });

  it("throwing storage (getter, getItem, setItem, removeItem) falls back to memory only and never breaks the click", async () => {
    for (const m of [{ getter: true }, { getItem: true }, { setItem: true }, { removeItem: true }]) {
      setup({ [KEY]: "{bad" });
      mode = m;
      RecordingWorker.instances = []; listeners = [];
      const s = await start();
      await s.clickOn(el());
      await named(s);
      expect(s.events()).toHaveLength(1);
      expect(s.events()[0]).toContain('"webInteraction"');
      s.handle.setConsent({ analytics_storage: "denied" });
      s.handle.dispose();
    }
  });

  it("dispose stops reads and writes and leaves the key", async () => {
    const s = await start();
    await s.clickOn(el());
    const before = store.log.length;
    s.handle.dispose();
    expect(store.m.has(KEY)).toBe(true);
    expect(store.log.length).toBe(before);
  });

  it("a Target interaction stays immediate with persistence on", async () => {
    const s = await start();
    await s.clickOn(el(), { target: true });
    expect(s.events()).toHaveLength(1);
    expect(s.events()[0]).toContain("propositionInteract");
    s.handle.dispose();
  });

  it("the chamber is never seeded with the click key, and the default grant does not carry it", async () => {
    vi.stubGlobal("sessionStorage", makeStore({ [KEY]: JSON.stringify(LINK), "com.adobe.alloy.instance.alloy.debug": "true" }));
    const s = await start();
    const init = initOf(s.w);
    expect(JSON.stringify(init.storage || {})).not.toContain("clickData");
    s.w.emit({ type: "storage-writeback", area: "sessionStorage", key: KEY, value: "{\"x\":1}" });
    expect(store.m.get(KEY)).toBeUndefined();
    s.handle.dispose();
  });
});

describe("SR-09 subscribeRulesetItems grouped emission (real configured adapter, fake worker, no SDK)", () => {
  const SCHEMA_A = "https://ns.adobe.com/personalization/json-content-item";
  const SCHEMA_B = "https://ns.adobe.com/personalization/html-content-item";
  const prop = (id, scope, schemas = [SCHEMA_A]) => ({ id, scope, items: schemas.map((schema, n) => ({ id: `${id}-i${n}`, schema, data: {} })) });
  const entry = (p) => ({ scope: p.scope, content: p, channel: "ruleset-items" });
  let diag; let w; let handle; let onDecisions;

  beforeEach(async () => {
    RecordingWorker.instances = [];
    diag = [];
    onDecisions = vi.fn();
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
    handle = await bootAlloy(alloyEntry({ onDecisions, onDiagnostic: (d) => diag.push(d) }));
    w = alloyWorker();
  });
  afterEach(() => { handle.dispose(); vi.unstubAllGlobals(); });

  const emit = async (...props) => { w.emit({ type: "decisions", decisions: props.map(entry) }); await new Promise((r) => setTimeout(r, 0)); };
  const ids = (call) => call[0].propositions.map((p) => p.id);

  // Red at base: one chamber emission arrives as one array, but the adapter calls once per proposition.
  it("R1: one emission of two propositions reaches a subscriber as one call with both, in order", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await emit(prop("p1", "s1"), prop("p2", "s2"));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1", "p2"]);
  });

  it("R2: a surfaces filter keeps the two matching propositions of three in one call", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["s1"], callback: cb });
    await emit(prop("p1", "s1"), prop("p2", "s2"), prop("p3", "s1"));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1", "p3"]);
  });

  // 071-17 (owner decision sr09-live-callback-error-owner-decision.json): supersedes the earlier "does not stop the next subscriber" pin.
  it("R3: a throwing subscriber is diagnosed once per emission, stops the later subscribers for that emission, and surfaces the raw error as an unhandled rejection", async () => {
    const later = vi.fn();
    const boom = new Error("boom");
    handle.subscribeRulesetItems({ callback: () => { throw boom; } });
    handle.subscribeRulesetItems({ callback: later });
    await new Promise((r) => setTimeout(r, 0));
    const reasons = await captureUnhandled(() => emit(prop("p1", "s1"), prop("p2", "s1")), { expectCount: 1 });
    expect(diag.filter((d) => d.kind === "decisions" && d.disposition === "sink-threw")).toHaveLength(1);
    expect(later).not.toHaveBeenCalled();
    expect(reasons).toEqual([boom]);
  });

  it("R4: schemas trims items per proposition and drops a proposition left empty, in one call", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ schemas: [SCHEMA_A], callback: cb });
    await emit(prop("p1", "s1", [SCHEMA_A, SCHEMA_B]), prop("p2", "s1", [SCHEMA_B]), prop("p3", "s1", [SCHEMA_A]));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0].propositions.map((p) => [p.id, p.items.map((i) => i.id)])).toEqual([["p1", ["p1-i0"]], ["p3", ["p3-i0"]]]);
  });

  // 071-14 inverted the earlier "empty arrays mean no filter" pin: explicit empty arrays match nothing, as in pinned stock.
  // 071-15 K1: the callback now gets stock's collectEvent as its second argument.
  it("explicit empty filter arrays match nothing and the callback receives the empty result and collectEvent", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ surfaces: [], schemas: [], callback: cb });
    await emit(prop("p1", "s1"));
    expect(cb.mock.calls).toEqual([[{ propositions: [] }, expect.any(Function)]]);
  });

  it("zero survivors: a surfaces miss and a schemas miss each get one empty callback", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: cb });
    handle.subscribeRulesetItems({ schemas: [SCHEMA_B], callback: cb });
    await emit(prop("p1", "s1"));
    expect(cb).toHaveBeenCalledTimes(2);
    for (const call of cb.mock.calls) expect(call).toEqual([{ propositions: [] }, expect.any(Function)]);
  });

  // 071-15 R1: the return is a Promise of { unsubscribe }, not a synchronous closure.
  it("unsubscribe stops later delivery and the promise resolves { unsubscribe }", async () => {
    const cb = vi.fn();
    const r = handle.subscribeRulesetItems({ callback: cb });
    expect(r).toBeInstanceOf(Promise);
    const { unsubscribe } = await r;
    expect(typeof unsubscribe).toBe("function");
    await emit(prop("p1", "s1"));
    const seen = cb.mock.calls.length;
    expect(seen).toBeGreaterThan(0);
    unsubscribe();
    await emit(prop("p2", "s1"));
    expect(cb).toHaveBeenCalledTimes(seen);
  });

  it("current page contract: live-set reentrancy (later removal, self-unsubscribe, add during fan-out)", async () => {
    const calls = [];
    let offLater; let offSelf;
    const added = vi.fn();
    handle.subscribeRulesetItems({ callback: () => { calls.push("first"); offLater(); handle.subscribeRulesetItems({ callback: added }); } });
    offLater = (await handle.subscribeRulesetItems({ callback: () => calls.push("later") })).unsubscribe;
    offSelf = (await handle.subscribeRulesetItems({ callback: () => { calls.push("self"); offSelf(); } })).unsubscribe;
    // 071-13: registration activates one microtask later; 071-15: awaiting the promise flushes it.
    await Promise.resolve();
    w.emit({ type: "decisions", decisions: [entry(prop("p1", "s1"))] });
    // 071-13: the pass is a snapshot, so a subscriber removed mid-pass is still called once, as in stock.
    expect(calls).toContain("later");
    // 071-13: a subscriber added mid-pass gets no same-pass call ...
    expect(added).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 0));
    // ... and exactly one deferred replay of the latest emission.
    expect(added).toHaveBeenCalledTimes(1);
    const selfCount = calls.filter((c) => c === "self").length;
    await emit(prop("p2", "s1"));
    expect(calls.filter((c) => c === "self")).toHaveLength(selfCount);
  });

  it("current page contract: subscribers get distinct envelopes, arrays and proposition copies; items stay shared", async () => {
    const got = [];
    handle.subscribeRulesetItems({ callback: (r) => { got.push(r); r.propositions.push({ id: "x" }); r.propositions[0].marker = true; } });
    handle.subscribeRulesetItems({ callback: (r) => got.push(r) });
    await emit(prop("p1", "s1"));
    const [a, b] = [got[0], got[got.length - 1]];
    expect(a).not.toBe(b);
    expect(a.propositions).not.toBe(b.propositions);
    expect(b.propositions.some((p) => p.id === "x")).toBe(false);
    expect(b.propositions[0].marker).toBeUndefined();
    expect(a.propositions[0].items[0]).toBe(b.propositions[0].items[0]);
  });

  it("current page contract: ruleset entries never reach onDecisions and view decisions in a mixed batch still do", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    const view = { id: "v1", scope: "__view__", items: [] };
    w.emit({ type: "decisions", decisions: [entry(prop("p1", "s1")), { scope: "__view__", content: view }] });
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalled();
    const sunk = onDecisions.mock.calls.flatMap((c) => c[0]);
    expect(sunk.some((p) => p.id === "p1")).toBe(false);
    expect(sunk.some((p) => p.id === "v1")).toBe(true);
  });
});

describe("SR-09 zero-survivor callback (real configured adapter, fake worker, no SDK)", () => {
  const SCHEMA_A = "https://ns.adobe.com/personalization/json-content-item";
  const SCHEMA_B = "https://ns.adobe.com/personalization/html-content-item";
  const prop = (id, scope, schemas = [SCHEMA_A]) => ({ id, scope, items: schemas.map((schema, n) => ({ id: `${id}-i${n}`, schema, data: {} })) });
  const entry = (p) => ({ scope: p.scope, content: p, channel: "ruleset-items" });
  let diag; let w; let handle;

  beforeEach(async () => {
    RecordingWorker.instances = [];
    diag = [];
    const onDecisions = vi.fn();
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
    handle = await bootAlloy(alloyEntry({ onDecisions, onDiagnostic: (d) => diag.push(d) }));
    w = alloyWorker();
  });
  afterEach(() => { handle.dispose(); vi.unstubAllGlobals(); });

  const send = async (decisions) => { w.emit({ type: "decisions", decisions }); await new Promise((r) => setTimeout(r, 0)); };
  const emit = (...props) => send(props.map(entry));
  const ids = (call) => call[0].propositions.map((p) => p.id);

  it("Z1: a surfaces miss gets one call with one empty-propositions argument", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: cb });
    await emit(prop("p1", "s1"));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0]).toHaveLength(2); // 071-15 K1: result plus collectEvent
    expect(cb.mock.calls[0][0]).toEqual({ propositions: [] });
  });

  it("Z2: a schemas miss gets one call with the empty-propositions result and collectEvent", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ schemas: [SCHEMA_B], callback: cb });
    await emit(prop("p1", "s1"));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0]).toHaveLength(2);
    expect(cb.mock.calls[0][0]).toEqual({ propositions: [] });
  });

  it("Z3: one emission gives a hitting subscriber its survivors once and a missing subscriber one empty call", async () => {
    const hit = vi.fn();
    const miss = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["s1"], callback: hit });
    handle.subscribeRulesetItems({ surfaces: ["s2"], callback: miss });
    await emit(prop("p1", "s1"), prop("p3", "s1"));
    expect(hit).toHaveBeenCalledTimes(1);
    expect(ids(hit.mock.calls[0])).toEqual(["p1", "p3"]);
    expect(miss).toHaveBeenCalledTimes(1);
    expect(miss.mock.calls[0][0]).toEqual({ propositions: [] });
  });

  it("Z4: a throwing zero-survivor subscriber is diagnosed once, stops the later subscribers, and surfaces the raw error as an unhandled rejection (071-17)", async () => {
    const later = vi.fn();
    const boom = new Error("boom");
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: () => { throw boom; } });
    handle.subscribeRulesetItems({ callback: later });
    await new Promise((r) => setTimeout(r, 0));
    const reasons = await captureUnhandled(() => emit(prop("p1", "s1")), { expectCount: 1 });
    expect(diag.filter((d) => d.kind === "decisions" && d.disposition === "sink-threw")).toHaveLength(1);
    expect(later).not.toHaveBeenCalled();
    expect(reasons).toEqual([boom]);
  });

  it("Z5: unsubscribe stops the empty callback (positive control first)", async () => {
    const cb = vi.fn();
    const { unsubscribe } = await handle.subscribeRulesetItems({ surfaces: ["nope"], callback: cb });
    await emit(prop("p1", "s1"));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toEqual({ propositions: [] });
    unsubscribe();
    await emit(prop("p2", "s1"));
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("Z6: each zero-survivor subscriber gets its own empty array", async () => {
    const got = [];
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: (r) => { got.push(r); r.propositions.push({ id: "x" }); } });
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: (r) => got.push(r) });
    await emit(prop("p1", "s1"));
    expect(got).toHaveLength(2);
    expect(got[0].propositions).not.toBe(got[1].propositions);
    expect(got[1].propositions).toEqual([]);
  });

  it("Z7: adapter guard: a delivered message with no decisions gives no ruleset callback", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: cb });
    await send([]);
    expect(cb).not.toHaveBeenCalled();
  });

  it("Z8: adapter guard: a batch with only a view decision gives no ruleset callback", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: cb });
    await send([{ scope: "__view__", content: { id: "v1", scope: "__view__", items: [] } }]);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe("SR-09 without personalization wiring (real configured adapter, fake worker, no SDK)", () => {
  it("071-19: on an unconfigured boot a ruleset emission reaches the page subscriber (supersedes the 033-03 silent no-op)", async () => {
    RecordingWorker.instances = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
    const diag = [];
    const handle = await bootAlloy(alloyEntry({ onDiagnostic: (d) => diag.push(d) }));
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    alloyWorker().emit({ type: "decisions", decisions: [{ scope: "s1", channel: "ruleset-items", content: { id: "p1", scope: "s1", items: [{ id: "i", schema: "x" }] } }] });
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0].propositions.map((p) => p.id)).toEqual(["p1"]);
    expect(diag.filter((d) => d.kind === "decisions")).toHaveLength(0);
    handle.dispose();
    vi.unstubAllGlobals();
  });
});

describe("SR-09 empty emission, same-handle replay and snapshot fan-out (real configured adapter, fake worker, no SDK)", () => {
  const SCHEMA_A = "https://ns.adobe.com/personalization/json-content-item";
  const SCHEMA_B = "https://ns.adobe.com/personalization/html-content-item";
  const prop = (id, scope, schemas = [SCHEMA_A]) => ({ id, scope, items: schemas.map((schema, n) => ({ id: `${id}-i${n}`, schema, data: {} })) });
  const entry = (p) => ({ scope: p.scope, content: p, channel: "ruleset-items" });
  const marker = { scope: null, content: null, channel: "ruleset-items" };
  const view = { scope: "__view__", content: { id: "v1", scope: "__view__", items: [] } };
  const chamberWorkers = () => RecordingWorker.instances.filter((x) => x.url.includes("alloy-chamber.worker.js"));
  let diag; let w; let handle; let onDecisions;

  beforeEach(async () => {
    RecordingWorker.instances = [];
    diag = [];
    renderSpy.mockClear();
    // Wired only so caps.decisions exists (personalizationConfigured); this block predates 071-19, which also delivers ruleset items without it.
    onDecisions = vi.fn();
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
    handle = await bootAlloy(alloyEntry({ onDecisions, onDiagnostic: (d) => diag.push(d) }));
    w = alloyWorker();
  });
  afterEach(() => { handle.dispose(); vi.unstubAllGlobals(); });

  // Synchronous: the fake worker emit reaches the adapter's rulesetItems before it returns (no await in between).
  const sendRaw = (decisions, worker = () => w) => worker().emit({ type: "decisions", decisions });
  const emitSync = (...props) => sendRaw(props.map(entry));
  // `await tick()` advances more than one microtask turn (the async wrapper schedules its own completion), so it is a coarse wait, not a per-turn step.
  const tick = async (n = 1) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
  // Timer drain, used only where the assertion is a negative that no microtask count could prove.
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const ids = (call) => call[0].propositions.map((p) => p.id);
  const EMPTY = [{ propositions: [] }, expect.any(Function)];

  it("A1: no initial replay: with no cached emission a subscriber is not called, and is live afterwards", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await tick(3);
    expect(cb).not.toHaveBeenCalled();
    emitSync(prop("p1", "s1"));
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("A2: emit then subscribe: no call when subscribe returns, one call with the latest after a flush", async () => {
    emitSync(prop("p1", "s1"));
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    expect(cb).not.toHaveBeenCalled();
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0]).toHaveLength(2);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
  });

  // 071-15 R1 inverted: the promise resolves after the replay ran, so the replay callback cannot hold the unsubscribe.
  it("A3: the replay callback runs before the promise resolves and cannot see an unsubscribe", async () => {
    emitSync(prop("p1", "s1"));
    let n = 0; let resolved = false; let resolvedAtReplay;
    const p = handle.subscribeRulesetItems({ callback: () => { n++; resolvedAtReplay = resolved; } });
    p.then(() => { resolved = true; });
    const { unsubscribe } = await p;
    expect(n).toBe(1);
    expect(resolvedAtReplay).toBe(false);
    expect(diag.filter((d) => d.kind === "decisions" && d.disposition === "sink-threw")).toHaveLength(0);
    unsubscribe();
    emitSync(prop("p2", "s1"));
    expect(n).toBe(1);
  });

  // 071-15 R1 inverted: unsubscribe is only reachable after the replay, so the replay arrives once and nothing arrives after it.
  it("A4: the replay arrives once and nothing arrives after unsubscribe", async () => {
    emitSync(prop("p1", "s1"));
    const cb = vi.fn();
    const { unsubscribe } = await handle.subscribeRulesetItems({ callback: cb });
    expect(cb).toHaveBeenCalledTimes(1);
    unsubscribe();
    emitSync(prop("p2", "s1"));
    await tick(3);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("A5: a live emission between subscribe and activation gives exactly one call with the latest, never a live call plus a replay", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    emitSync(prop("p1", "s1"));
    expect(cb).not.toHaveBeenCalled();
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
    await tick(3);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("A6: the latest emission replaces the earlier one", async () => {
    emitSync(prop("p1", "s1"));
    emitSync(prop("p2", "s1"));
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p2"]);
  });

  it("A7: an empty emission after a non-empty one reaches an active subscriber and replays as [] to a later one", async () => {
    const live = vi.fn();
    handle.subscribeRulesetItems({ callback: live });
    await tick();
    emitSync(prop("p1", "s1"));
    sendRaw([marker]);
    expect(live).toHaveBeenCalledTimes(2);
    expect(ids(live.mock.calls[0])).toEqual(["p1"]);
    expect(live.mock.calls[1]).toEqual(EMPTY);
    const late = vi.fn();
    handle.subscribeRulesetItems({ callback: late });
    await tick();
    expect(late).toHaveBeenCalledTimes(1);
    expect(late.mock.calls[0]).toEqual(EMPTY);
  });

  it("A8a: adapter guard: a marker-only batch never reaches onDecisions", async () => {
    sendRaw([marker]);
    await settle();
    expect(onDecisions).not.toHaveBeenCalled();
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it("A8b: a marker-only batch after a non-empty emission gives an active subscriber exactly one { propositions: [] } and never reaches onDecisions", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await tick();
    emitSync(prop("p1", "s1"));
    sendRaw([marker]);
    await settle();
    expect(cb.mock.calls.filter((c) => c[0].propositions.length === 0)).toHaveLength(1);
    expect(onDecisions).not.toHaveBeenCalled();
  });

  it("A9a: adapter guard: [] and a view-only batch call no subscriber", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await tick();
    sendRaw([]);
    sendRaw([view]);
    await settle();
    expect(cb).not.toHaveBeenCalled();
  });

  it("A9b: [] and a view-only batch leave the cached emission untouched for a later subscriber", async () => {
    emitSync(prop("p1", "s1"));
    sendRaw([]);
    sendRaw([view]);
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
  });

  it("A10: a marker beside real entries is ignored", async () => {
    const live = vi.fn();
    handle.subscribeRulesetItems({ callback: live });
    await tick();
    sendRaw([entry(prop("p1", "s1")), marker]);
    expect(live).toHaveBeenCalledTimes(1);
    expect(ids(live.mock.calls[0])).toEqual(["p1"]);
    await settle();
    expect(renderSpy).not.toHaveBeenCalled();
    const late = vi.fn();
    handle.subscribeRulesetItems({ callback: late });
    await tick();
    expect(late).toHaveBeenCalledTimes(1);
    expect(ids(late.mock.calls[0])).toEqual(["p1"]);
  });

  it("A11: a subscribe from inside an active pass gets no same-pass call and one deferred replay of the latest", async () => {
    const added = vi.fn();
    let again = false;
    handle.subscribeRulesetItems({ callback: () => { if (again) return; again = true; handle.subscribeRulesetItems({ callback: added }); } });
    await tick();
    emitSync(prop("p1", "s1"));
    expect(added).not.toHaveBeenCalled();
    await tick();
    expect(added).toHaveBeenCalledTimes(1);
    expect(ids(added.mock.calls[0])).toEqual(["p1"]);
    await tick(3);
    expect(added).toHaveBeenCalledTimes(1);
  });

  it("A12: an unsubscribe mid-pass still calls the removed subscriber in that pass, and not on the next emission", async () => {
    const calls = [];
    let offLater;
    handle.subscribeRulesetItems({ callback: () => { calls.push("first"); offLater(); } });
    offLater = (await handle.subscribeRulesetItems({ callback: () => calls.push("later") })).unsubscribe;
    await tick();
    emitSync(prop("p1", "s1"));
    expect(calls).toEqual(["first", "later"]);
    emitSync(prop("p2", "s1"));
    expect(calls).toEqual(["first", "later", "first"]);
  });

  it("A13: finite re-arm (unsubscribe, then subscribe with a missing filter) is not revisited in the same pass and leaves one active subscriber", async () => {
    const LIMIT = 5;
    let n = 0; let off;
    const arm = () => {
      const pending = handle.subscribeRulesetItems({
        surfaces: ["nope"],
        callback: () => { n++; if (n < LIMIT) pending.then(({ unsubscribe }) => { unsubscribe(); arm(); }); },
      });
      pending.then(({ unsubscribe }) => { off = unsubscribe; });
    };
    arm();
    await settle();
    expect(n).toBe(0);
    emitSync(prop("p1", "s1"));
    // Read before any await: a live Set would revisit each re-added subscriber in this pass; a snapshot gives 1.
    expect(n).toBe(1);
    await settle();
    expect(n).toBe(LIMIT);
    emitSync(prop("p2", "s1"));
    expect(n).toBe(LIMIT + 1);
    await settle();
    expect(n).toBe(LIMIT + 1);
    expect(typeof off).toBe("function");
  });

  it("A14: a zero-survivor replay reaches subscribers whose filters both miss", async () => {
    emitSync(prop("p1", "s1"));
    const bySurface = vi.fn();
    const bySchema = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["nope"], callback: bySurface });
    handle.subscribeRulesetItems({ schemas: [SCHEMA_B], callback: bySchema });
    await tick();
    expect(bySurface).toHaveBeenCalledTimes(1);
    expect(bySurface.mock.calls[0]).toEqual(EMPTY);
    expect(bySchema).toHaveBeenCalledTimes(1);
    expect(bySchema.mock.calls[0]).toEqual(EMPTY);
  });

  it("A15: each replay gets a fresh envelope and arrays, and mutation does not poison the cache", async () => {
    emitSync(prop("p1", "s1"));
    const got = [];
    handle.subscribeRulesetItems({ callback: (r) => { got.push(r); r.propositions.push({ id: "x" }); r.propositions[0].marker = true; } });
    handle.subscribeRulesetItems({ callback: (r) => got.push(r) });
    await tick();
    expect(got).toHaveLength(2);
    expect(got[0]).not.toBe(got[1]);
    expect(got[0].propositions).not.toBe(got[1].propositions);
    const late = vi.fn();
    handle.subscribeRulesetItems({ callback: late });
    await tick();
    expect(late).toHaveBeenCalledTimes(1);
    expect(ids(late.mock.calls[0])).toEqual(["p1"]);
    expect(late.mock.calls[0][0].propositions[0].marker).toBeUndefined();
  });

  // 071-17 supersedes the earlier "unsubscribe is still usable" pin: stock rejects the subscribe promise with [alloy] <msg> and keeps the subscription.
  it("A16: a throwing replay callback is diagnosed once, rejects the subscribe promise with [alloy] <message>, and stays registered", async () => {
    emitSync(prop("p1", "s1"));
    let calls = 0;
    const err = await handle.subscribeRulesetItems({ callback: () => { calls += 1; throw new Error("boom"); } }).then(() => undefined, (e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("[alloy] boom");
    expect(diag.filter((d) => d.kind === "decisions" && d.disposition === "sink-threw")).toHaveLength(1);
    await captureUnhandled(async () => { emitSync(prop("p2", "s1")); await tick(); });
    expect(calls).toBe(2);
  });

  it("A17: handles are isolated: one handle's emission is not replayed to another handle's subscriber", async () => {
    const other = await bootAlloy(alloyEntry({ onDecisions: vi.fn(), onDiagnostic: () => {} }));
    try {
      const w2 = chamberWorkers()[1];
      expect(w2).toBeDefined();
      emitSync(prop("p1", "s1"));
      const cb = vi.fn();
      other.subscribeRulesetItems({ callback: cb });
      const own = vi.fn();
      handle.subscribeRulesetItems({ callback: own });
      await tick();
      expect(own).toHaveBeenCalledTimes(1);
      expect(cb).not.toHaveBeenCalled();
      sendRaw([marker], () => w2);
      await tick();
      expect(cb).toHaveBeenCalledTimes(1);
      expect(cb.mock.calls[0]).toEqual(EMPTY);
      expect(own).toHaveBeenCalledTimes(1);
    } finally {
      other.dispose();
    }
  });

  it("A18a: adapter guard: dispose cancels a pending activation", async () => {
    emitSync(prop("p1", "s1"));
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    handle.dispose();
    await tick(3);
    expect(cb).not.toHaveBeenCalled();
  });

  it("A18b: adapter guard: after dispose a registration is a no-op that still resolves exactly { unsubscribe }", async () => {
    emitSync(prop("p1", "s1"));
    handle.dispose();
    handle.dispose();
    const cb = vi.fn();
    const r = await handle.subscribeRulesetItems({ callback: cb });
    expect(Object.keys(r)).toEqual(["unsubscribe"]);
    await tick(3);
    expect(cb).not.toHaveBeenCalled();
    expect(() => r.unsubscribe()).not.toThrow();
  });

  it("A18a2: dispose before activation still resolves exactly { unsubscribe } and never calls the subscriber", async () => {
    emitSync(prop("p1", "s1"));
    const cb = vi.fn();
    const p = handle.subscribeRulesetItems({ callback: cb });
    handle.dispose();
    const r = await p;
    expect(Object.keys(r)).toEqual(["unsubscribe"]);
    expect(cb).not.toHaveBeenCalled();
  });

  it("A18c: a dispose inside a callback stops the rest of that pass", async () => {
    const second = vi.fn();
    handle.subscribeRulesetItems({ callback: () => { handle.dispose(); } });
    handle.subscribeRulesetItems({ callback: second });
    await tick();
    emitSync(prop("p1", "s1"));
    expect(second).not.toHaveBeenCalled();
  });

  it("A19: a replay of already-delivered data still happens across a real granted-to-denied consent transition (no purge)", async () => {
    // A configured consent vector (the default boot has none, so setConsent would be a no-op there).
    handle.dispose();
    RecordingWorker.instances = [];
    handle = await bootAlloy(alloyEntry({ onDecisions, onDiagnostic: (d) => diag.push(d), consentHold: undefined, consent: { analytics_storage: "granted" } }));
    w = alloyWorker();
    emitSync(prop("p1", "s1"));
    const sentBefore = w.messages.filter((m) => m.type === "setConsent").length;
    const heldBefore = handle.getState().consentHeld;
    handle.setConsent({ analytics_storage: "denied" });
    const sent = w.messages.filter((m) => m.type === "setConsent");
    expect(sent).toHaveLength(sentBefore + 1);
    expect(sent[sent.length - 1].consent).toMatchObject({ analytics_storage: "denied" });
    expect(handle.getState().consentHeld).toBe(heldBefore);
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
  });

  it("A20: a replay adds no worker message and no fetch", async () => {
    emitSync(prop("p1", "s1"));
    const messages = w.messages.length;
    const fetches = globalThis.fetch.mock.calls.length;
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
    await settle();
    expect(w.messages.length).toBe(messages);
    expect(globalThis.fetch.mock.calls.length).toBe(fetches);
  });

  it("A21: an emission queued right after subscribing is delivered after the replay, so the subscriber sees the cached p1 and then p2", async () => {
    emitSync(prop("p1", "s1"));
    const cb = vi.fn();
    handle.subscribeRulesetItems({ callback: cb });
    Promise.resolve().then(() => emitSync(prop("p2", "s1")));
    await settle();
    expect(cb.mock.calls.map(ids)).toEqual([["p1"], ["p2"]]);
  });

  it("A22: content undefined on a ruleset-channel entry is diagnosed and rejected before the cache is replaced", async () => {
    emitSync(prop("p1", "s1"));
    const live = vi.fn();
    handle.subscribeRulesetItems({ callback: live });
    await tick();
    live.mockClear();
    const before = diag.filter((d) => d.kind === "decisions").length;
    sendRaw([{ scope: "s1", content: undefined, channel: "ruleset-items" }]);
    await settle();
    expect(renderSpy).not.toHaveBeenCalled();
    expect(live.mock.calls.filter((c) => c[0].propositions.length === 0)).toHaveLength(0);
    expect(onDecisions).not.toHaveBeenCalled();
    expect(diag.filter((d) => d.kind === "decisions").length).toBeGreaterThan(before);
    const late = vi.fn();
    handle.subscribeRulesetItems({ callback: late });
    await settle();
    expect(late.mock.calls.map(ids)).toEqual([["p1"]]);
  });

  it("A23: the real renderer path runs for a render-eligible decision with no placement, and is never reached by ruleset, marker or rejected batches", async () => {
    sendRaw([{ scope: "s1", content: prop("d1", "s1"), channel: "decision" }]);
    await settle();
    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(diag.some((d) => d.kind === "decisions" && d.disposition === "dropped" && /no reserved placement/i.test(d.reason))).toBe(true);
    renderSpy.mockClear();
    emitSync(prop("p1", "s1"));
    sendRaw([marker]);
    sendRaw([entry(prop("p2", "s1")), marker]);
    sendRaw([{ scope: "s1", content: undefined, channel: "ruleset-items" }]);
    await settle();
    expect(renderSpy).not.toHaveBeenCalled();
  });

  // A24/A25 drive the real connector callback: its output reaches the real host and adapter through the fake worker's decisions message.
  const connectorCallback = async () => {
    let callback = null;
    const alloy = vi.fn((command, options) => {
      if (command === "subscribeRulesetItems") callback = options.callback;
      return Promise.resolve();
    });
    const connector = createAlloyConnector({ datastreamId: DATASTREAM_ID, orgId: "ORG@AdobeOrg", alloy });
    await connector.init({ decisions: { deliver: (decisions) => sendRaw(decisions) } });
    return callback;
  };

  it("A24: a producer [null] after a delivered p1 is diagnosed, never an empty emission, and the cache keeps p1", async () => {
    const fire = await connectorCallback();
    fire({ propositions: [prop("p1", "s1")] });
    const live = vi.fn();
    handle.subscribeRulesetItems({ callback: live });
    await tick();
    live.mockClear();
    const before = diag.filter((d) => d.kind === "decisions").length;
    fire({ propositions: [null] });
    await settle();
    expect(live).not.toHaveBeenCalled();
    expect(diag.filter((d) => d.kind === "decisions").length).toBeGreaterThan(before);
    expect(renderSpy).not.toHaveBeenCalled();
    const late = vi.fn();
    handle.subscribeRulesetItems({ callback: late });
    await settle();
    expect(late.mock.calls.map(ids)).toEqual([["p1"]]);
  });

  it("A25: a producer [null, p2] after a delivered p1 rejects the whole batch the same way", async () => {
    const fire = await connectorCallback();
    fire({ propositions: [prop("p1", "s1")] });
    const live = vi.fn();
    handle.subscribeRulesetItems({ callback: live });
    await tick();
    live.mockClear();
    const before = diag.filter((d) => d.kind === "decisions").length;
    fire({ propositions: [null, prop("p2", "s1")] });
    await settle();
    expect(live).not.toHaveBeenCalled();
    expect(diag.filter((d) => d.kind === "decisions").length).toBeGreaterThan(before);
    const late = vi.fn();
    handle.subscribeRulesetItems({ callback: late });
    await settle();
    expect(late.mock.calls.map(ids)).toEqual([["p1"]]);
  });
});

describe("SR-09 explicit-empty filters (real configured adapter, fake worker, no SDK)", () => {
  const SCHEMA_A = "https://ns.adobe.com/personalization/json-content-item";
  const prop = (id, scope, schemas = [SCHEMA_A]) => ({ id, scope, items: schemas.map((schema, n) => ({ id: `${id}-i${n}`, schema, data: {} })) });
  const entry = (p) => ({ scope: p.scope, content: p, channel: "ruleset-items" });
  const ids = (call) => call[0].propositions.map((p) => p.id);
  const tick = async (n = 1) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
  let w; let handle;

  beforeEach(async () => {
    RecordingWorker.instances = [];
    // Wired only so caps.decisions exists (personalizationConfigured); this block predates 071-19, which also delivers ruleset items without it.
    const onDecisions = vi.fn();
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
    handle = await bootAlloy(alloyEntry({ onDecisions }));
    w = alloyWorker();
  });
  afterEach(() => { handle.dispose(); vi.unstubAllGlobals(); });

  // Synchronous: the fake worker emit reaches the adapter's rulesetItems before it returns.
  const emitSync = (...props) => w.emit({ type: "decisions", decisions: props.map(entry) });
  const EMPTY = [[{ propositions: [] }, expect.any(Function)]];

  // E1-E3 activate the subscription first, so the call is a live delivery, never a replay.
  const live = async (options) => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ ...options, callback: cb });
    await tick(3);
    expect(cb).not.toHaveBeenCalled();
    emitSync(prop("p1", "s1"));
    return cb;
  };

  it("E1: an explicit empty schemas array matches nothing: one empty call", async () => {
    expect((await live({ schemas: [] })).mock.calls).toEqual(EMPTY);
  });

  it("E2: an explicit empty surfaces array matches nothing: one empty call", async () => {
    expect((await live({ surfaces: [] })).mock.calls).toEqual(EMPTY);
  });

  it("E3: both explicit empty arrays match nothing: one empty call", async () => {
    expect((await live({ surfaces: [], schemas: [] })).mock.calls).toEqual(EMPTY);
  });

  it("E4: omitted and undefined filters keep no-filter behavior", async () => {
    const cbs = [vi.fn(), vi.fn()];
    handle.subscribeRulesetItems({ callback: cbs[0] });
    handle.subscribeRulesetItems({ surfaces: undefined, schemas: undefined, callback: cbs[1] });
    await tick(3);
    emitSync(prop("p1", "s1"));
    for (const cb of cbs) {
      expect(cb).toHaveBeenCalledTimes(1);
      expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
    }
  });

  it("E5: non-empty filters are unchanged (positive control)", async () => {
    const cb = vi.fn();
    handle.subscribeRulesetItems({ surfaces: ["s1"], schemas: [SCHEMA_A], callback: cb });
    await tick(3);
    emitSync(prop("p1", "s1"), prop("p2", "s2"));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
  });

  it("E6: registration replay applies the same rule: explicit empty arrays replay as one empty call", async () => {
    emitSync(prop("p1", "s1"));
    for (const options of [{ surfaces: [] }, { schemas: [] }]) {
      const cb = vi.fn();
      handle.subscribeRulesetItems({ ...options, callback: cb });
      await tick(3);
      expect(cb.mock.calls).toEqual(EMPTY);
    }
  });
});
