// Alloy wrapped-SDK connector — spec 012-01, AC2 (connector command shape).
//
// The alloy connector is a ConnectorFactory (config -> { manifest, init,
// handle }) hosted by createConnectorHost exactly like GA4 (AC1). Per R-004,
// `init` = alloy `configure` and `handle` = alloy `sendEvent`; the alloy
// command function is injected (in the real chamber it is the `self.alloy`
// global the bundle installs). These unit tests pin the R-004 command SHAPE
// with a fake alloy; the browser rig (rig/alloy-chamber.mjs) proves the real
// stock bundle boots + resolves in a classic worker.
//
// SCOPE: AC2/AC3 only. `handle` returns [] (no EgressRequest to the
// orchestrator) because in this slice alloy's own worker-side fetch is
// captured by an in-chamber stub. Routing that fetch to the orchestrator's
// main-thread dispatch + ECID mint/write-back is AC4 — the NEXT stage — and is
// deliberately NOT built here.
import { describe, it, expect, vi } from "vitest";
import { createAlloyConnector, ALLOY_COOKIE_NAMES, ALLOY_DEFAULT_CONTEXT, ALLOY_STORAGE_NAMES, ALLOY_STORAGE_PURPOSES, alloyStorageGrant, alloyClickDataKey, ALLOY_CLICKDATA_PURPOSES } from "../connectors/alloy/connector.js";
import { createConnectorHost } from "../core/connector-host.js";

/** A fake alloy command fn (R-004 shape: `alloy(command, options) -> Promise`). */
function fakeAlloy() {
  const calls = [];
  const fn = vi.fn((command, options) => {
    calls.push({ command, options });
    return Promise.resolve();
  });
  fn.calls = calls;
  return fn;
}

const baseConfig = () => ({
  datastreamId: "00000000-0000-0000-0000-000000000000",
  orgId: "SPIKE@AdobeOrg",
  alloy: fakeAlloy(),
});

const pageView = (overrides = {}) => ({
  seq: 1,
  type: "page_view",
  ts: 10,
  params: { page_location: "https://airlock.example/", page_title: "airlock" },
  payload: {},
  snapshot: {},
  ...overrides,
});

describe("alloy connector (spec 012-01 AC2)", () => {
  it("manifest declares name/events/reads and requests the sync-cookie + egress capabilities", () => {
    const { manifest } = createAlloyConnector(baseConfig());

    expect(typeof manifest.name).toBe("string");
    expect(manifest.name.length).toBeGreaterThan(0);
    expect(Array.isArray(manifest.events)).toBe(true);
    expect(manifest.events.length).toBeGreaterThan(0);
    expect(Array.isArray(manifest.reads)).toBe(true);
    // alloy persists first-party identity + the getTld apex probe cookie
    // synchronously (R-004) -> it must request cookie access...
    expect(Array.isArray(manifest.capabilities.cookies)).toBe(true);
    expect(manifest.capabilities.cookies.length).toBeGreaterThan(0);
    // ...and egress (it emits one interact request).
    expect(manifest.capabilities.egress).toBe(true);
  });

  it("init() calls alloy `configure` with the host-owned datastreamId/orgId and the stock context list (067-08)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({
      datastreamId: "DS-123",
      orgId: "ORG@AdobeOrg",
      alloy,
    });

    await connector.init({});

    expect(alloy).toHaveBeenCalledTimes(1);
    const [command, options] = alloy.calls[0] && [alloy.calls[0].command, alloy.calls[0].options];
    expect(command).toBe("configure");
    expect(options.datastreamId).toBe("DS-123");
    expect(options.orgId).toBe("ORG@AdobeOrg");
    // ADR-0062: stock Alloy 2.31.1 collects these four groups by default.
    expect(options.context).toEqual(["web", "device", "environment", "placeContext"]);
    expect(ALLOY_DEFAULT_CONTEXT).toEqual(options.context);
  });

  it("a site narrows `context`: configure carries exactly the chosen list, [] included (067-08 AC2/AC4)", async () => {
    for (const context of [["web", "device"], []]) {
      const alloy = fakeAlloy();
      const connector = createAlloyConnector({ datastreamId: "DS", orgId: "O@AdobeOrg", alloy, context });
      await connector.init({});
      expect(alloy.calls[0].options.context).toEqual(context);
    }
  });

  it("toXdm forwards the site-supplied xdm as stock does; `minimalXdm` opts into the 2-field mapping (067-08 AC5)", async () => {
    const siteXdm = { eventType: "web.webinteraction.linkClicks", web: { webPageDetails: { URL: "https://a.example/x", name: "X", siteSection: "s" } }, custom: { a: 1 } };
    const event = pageView({ params: { xdm: siteXdm, page_location: "https://ignored.example/", page_title: "ignored" } });

    const stock = fakeAlloy();
    const c1 = createAlloyConnector({ ...baseConfig(), alloy: stock });
    await c1.init({});
    await c1.handle(event);
    expect(stock.calls[1].options.xdm).toEqual(siteXdm);

    const minimal = fakeAlloy();
    const c2 = createAlloyConnector({ ...baseConfig(), alloy: minimal, minimalXdm: true });
    await c2.init({});
    await c2.handle(event);
    expect(minimal.calls[1].options.xdm).toEqual({
      eventType: "web.webpagedetails.pageViews",
      web: { webPageDetails: { URL: "https://ignored.example/", name: "ignored" } },
    });
    expect(minimal.calls[0].options).not.toHaveProperty("minimalXdm");
  });

  it("handle() calls alloy `sendEvent` with renderDecisions:false + an XDM payload, and returns [] (no orchestrator egress this slice)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init({});
    alloy.mockClear();

    const out = await connector.handle(pageView());

    expect(alloy).toHaveBeenCalledTimes(1);
    const { command, options } = alloy.calls[alloy.calls.length - 1];
    expect(command).toBe("sendEvent");
    // headless personalization: propositions come back as data (R-004 / ADR-0008).
    expect(options.renderDecisions).toBe(false);
    expect(options.xdm).toBeTruthy();
    expect(options.xdm.eventType).toBe("web.webpagedetails.pageViews");
    expect(options.xdm.web.webPageDetails.URL).toBe("https://airlock.example/");
    // AC4 (routing alloy's own fetch to the orchestrator) is the NEXT stage:
    // the connector returns NO EgressRequest here.
    expect(out).toEqual([]);
  });

  it("forwards a sendEvent datasetId as given when the event has one (069 datasetId), and only then", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init({});
    await connector.handle(pageView());
    for (const datasetId of ["ds-1", "", 7]) await connector.handle(pageView({ params: { datasetId } }));
    expect(alloy.calls[1].options).not.toHaveProperty("datasetId");
    expect(alloy.calls.slice(2).map((c) => c.options.datasetId)).toEqual(["ds-1", "", 7]);
  });

  it("forwards a documentUnloading hint to sendEvent, and only then (064-24)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init({});
    await connector.handle(pageView());
    await connector.handle(pageView({ params: { documentUnloading: true } }));
    expect(alloy.calls[1].options).not.toHaveProperty("documentUnloading");
    expect(alloy.calls[2].options.documentUnloading).toBe(true);
  });

  it("the pageView fallback carries only the fields the event has, so no placeholder overrides the channel URL (067-08 AC3)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init({});
    await connector.handle(pageView({ params: {} }));
    expect(alloy.calls[1].options.xdm).toEqual({ eventType: "web.webpagedetails.pageViews" });
  });

  it("boots via createConnectorHost: configure runs exactly once, sendEvent runs per event, on ONE persisted instance", async () => {
    const alloy = fakeAlloy();
    // createConnectorHost calls the factory; pass config carrying the fake alloy.
    const host = createConnectorHost(createAlloyConnector, {
      datastreamId: "DS-1",
      orgId: "ORG@AdobeOrg",
      alloy,
    });
    await host.init({});
    await host.init({}); // idempotent — configure must still be once

    const { ready, dropped } = await host.routeBatch([
      pageView({ seq: 1 }),
      pageView({ seq: 2 }),
    ]);

    const commands = alloy.calls.map((c) => c.command);
    expect(commands.filter((c) => c === "configure")).toHaveLength(1);
    expect(commands.filter((c) => c === "sendEvent")).toHaveLength(2);
    expect(dropped).toEqual([]);
    expect(ready).toEqual([]); // no orchestrator EgressRequests this slice
  });

  it("a missing alloy command function throws a diagnosable error (mis-wired chamber), contained by the host", async () => {
    // No `alloy` in config and no global — init must fail loudly, not silently.
    const connector = createAlloyConnector({ datastreamId: "DS", orgId: "ORG", alloy: null });
    await expect(connector.init({})).rejects.toThrow(/alloy/i);
  });

  // spec 045-02 (ADR-0023): the chamber's boot glue threads alloy's native
  // `defaultConsent` (from shapeAlloyBoot — "pending" under unresolved consent) into
  // the connector config; it must reach alloy `configure` (through configureExtras) so
  // alloy QUEUES its sendEvents natively under pending consent.
  it("threads a `defaultConsent` config option through to alloy `configure` (the native-queue boot posture)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, defaultConsent: "pending" });
    await connector.init({});
    expect(alloy.calls[0].command).toBe("configure");
    expect(alloy.calls[0].options.defaultConsent).toBe("pending");
  });

  it("byte-parity: NO `defaultConsent` in config → alloy `configure` carries no defaultConsent key (back-compat, alloy's default window)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy }); // no defaultConsent
    await connector.init({});
    expect(alloy.calls[0].command).toBe("configure");
    expect("defaultConsent" in alloy.calls[0].options).toBe(false);
  });
});

// Spec 012-03 AC1/AC2: `sendEvent({ renderDecisions:false })` returns Target
// decisions as DATA; the connector delivers the __view__ propositions to the host
// through the granted `decisions` capability. The chamber touches no DOM.
describe("alloy connector — decisions-as-data delivery (spec 012-03 AC1/AC2)", () => {
  /** A fake alloy whose sendEvent resolves to a result carrying __view__ propositions. */
  function fakeAlloyWithDecisions(propositions) {
    return vi.fn((command) =>
      Promise.resolve(command === "sendEvent" ? { propositions } : undefined),
    );
  }
  const viewProp = { id: "AT:p1", scope: "__view__", scopeDetails: {}, items: [{ schema: "https://ns.adobe.com/personalization/html-content-item", data: { content: "<b/>" } }] };

  it("delivers the __view__ decisions through caps.decisions.deliver (crossed as data)", async () => {
    const alloy = fakeAlloyWithDecisions([viewProp]);
    const deliver = vi.fn();
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init({ decisions: { deliver } });

    const out = await connector.handle(pageView());

    expect(deliver).toHaveBeenCalledTimes(1);
    const delivered = deliver.mock.calls[0][0];
    expect(delivered).toHaveLength(1);
    expect(delivered[0].scope).toBe("__view__");
    expect(delivered[0].content.id).toBe("AT:p1");
    expect(out).toEqual([]); // still no orchestrator EgressRequest
  });

  it("does NOT deliver when the response carries no propositions (no spurious call)", async () => {
    const alloy = fakeAlloyWithDecisions([]);
    const deliver = vi.fn();
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init({ decisions: { deliver } });
    await connector.handle(pageView());
    expect(deliver).not.toHaveBeenCalled();
  });

  it("is a no-op (never throws) when NO decisions capability is granted — 012-01/012-02 unaffected", async () => {
    const alloy = fakeAlloyWithDecisions([viewProp]);
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init({}); // no decisions capability granted
    await expect(connector.handle(pageView())).resolves.toEqual([]);
  });

  it("manifest requests the `decisions` capability (declares it produces decisions data)", () => {
    const { manifest } = createAlloyConnector(baseConfig());
    expect(manifest.capabilities.decisions).toBe(true);
  });
});

// Spec 034-02 (multi-scope personalization): the connector learns the decision
// scopes from its config and CARRIES them on the interact so alloy fetches EVERY
// declared scope (grounded: sendEvent accepts a top-level `decisionScopes[]`;
// `renderDecisions:false` does NOT gate the fetch). It then delivers ALL returned
// scopes (`extractDecisions(result,{scope:null})`), so the host can map each to its
// placement by scope. Absent scopes → the __view__ default, byte-unchanged (033-03).
describe("alloy connector — multi-scope decisionScopes on the interact (spec 034-02 AC1)", () => {
  function fakeAlloyWithDecisions(propositions) {
    return vi.fn((command) =>
      Promise.resolve(command === "sendEvent" ? { propositions } : undefined),
    );
  }
  const prop = (scope, id) => ({ id, scope, scopeDetails: {}, items: [{ schema: "https://ns.adobe.com/personalization/html-content-item", data: { content: `<b>${scope}</b>` } }] });

  it("carries the configured decisionScopes on the sendEvent interact (deduped)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, decisionScopes: ["__view__", "products", "products"] });
    await connector.init({});
    alloy.mockClear();

    await connector.handle(pageView());

    const { command, options } = alloy.calls[alloy.calls.length - 1];
    expect(command).toBe("sendEvent");
    expect(options.renderDecisions).toBe(false);
    expect(options.decisionScopes).toEqual(["__view__", "products"]); // both scopes fetched, deduped
  });

  it("064-23: sends the declared scopes on the first event only, as stock does; a later event carries none", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, decisionScopes: ["products", "cart"] });
    await connector.init({});
    alloy.mockClear();

    await connector.handle(pageView());
    await connector.handle(pageView());

    const sends = alloy.calls.filter((c) => c.command === "sendEvent");
    expect(sends[0].options.decisionScopes).toEqual(["products", "cart"]);
    expect(sends[1].options.decisionScopes).toBeUndefined();
    expect(sends[1].options.personalization).toBeUndefined();
  });

  it("064-23: a first interact that fails does not use up the declared scopes", async () => {
    let n = 0;
    const alloy = vi.fn((command) => (command === "sendEvent" && n++ === 0 ? Promise.reject(new Error("offline")) : Promise.resolve(undefined)));
    alloy.calls = [];
    const connector = createAlloyConnector({ ...baseConfig(), alloy, decisionScopes: ["products"] });
    await connector.init({});
    await connector.handle(pageView()).catch(() => {});
    await connector.handle(pageView());
    const sends = alloy.mock.calls.filter(([c]) => c === "sendEvent");
    expect(sends[1][1].decisionScopes).toEqual(["products"]);
  });

  it("delivers ALL returned scopes (not just __view__) — the host maps each by scope", async () => {
    const alloy = fakeAlloyWithDecisions([prop("__view__", "AT:v"), prop("products", "AT:p")]);
    const deliver = vi.fn();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, decisionScopes: ["__view__", "products"] });
    await connector.init({ decisions: { deliver } });

    await connector.handle(pageView());

    const delivered = deliver.mock.calls[0][0];
    expect(delivered).toHaveLength(2);
    expect(delivered.map((d) => d.scope).sort()).toEqual(["__view__", "products"]);
  });

  it("ABSENT decisionScopes → sendEvent options byte-unchanged (no decisionScopes / no personalization key — the __view__ default)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy }); // no decisionScopes configured
    await connector.init({});
    alloy.mockClear();

    await connector.handle(pageView());

    const { options } = alloy.calls[alloy.calls.length - 1];
    expect(options.decisionScopes).toBeUndefined();
    expect(options.personalization).toBeUndefined();
    expect(Object.keys(options).sort()).toEqual(["renderDecisions", "xdm"]); // exactly the 033-02 shape
  });

  it("NO __view__ scope configured → sets personalization.defaultPersonalizationEnabled:false (the live-Alloy caveat — no auto-added __view__)", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, decisionScopes: ["products", "cart"] });
    await connector.init({});
    alloy.mockClear();

    await connector.handle(pageView());

    const { options } = alloy.calls[alloy.calls.length - 1];
    expect(options.decisionScopes).toEqual(["products", "cart"]);
    expect(options.personalization).toEqual({ defaultPersonalizationEnabled: false });
  });

  it("a __view__ scope AMONG the configured scopes → NO defaultPersonalizationEnabled suppression", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, decisionScopes: ["__view__", "products"] });
    await connector.init({});
    alloy.mockClear();

    await connector.handle(pageView());

    const { options } = alloy.calls[alloy.calls.length - 1];
    expect(options.personalization).toBeUndefined(); // __view__ requested → real alloy won't auto-add it
  });

  it("merges config.personalization.decisionScopes with the top-level (deduped) — faithful to alloy's own merge", async () => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, decisionScopes: ["__view__"], personalization: { decisionScopes: ["products", "__view__"] } });
    await connector.init({});
    alloy.mockClear();

    await connector.handle(pageView());

    const { options } = alloy.calls[alloy.calls.length - 1];
    expect(options.decisionScopes).toEqual(["__view__", "products"]);
  });
});

// spec 035-01 AC3 — the granted cookie-name set has ONE source of truth. The
// declared list used to live inline in the manifest only (worker-only
// reachability — see the slice's design focus); ALLOY_COOKIE_NAMES is now a
// static, module-level export (mirroring ALLOY_INTERACT_ENDPOINT) that BOTH
// the manifest AND main-thread bootAlloy (adapters/eds/index.js) import, so
// the read-filter seed and the write-back scope can never drift from the
// manifest's own declaration.
describe("alloy connector (spec 035-01 AC3): ALLOY_COOKIE_NAMES is the manifest's single source of truth", () => {
  it("manifest.capabilities.cookies deep-equals the exported ALLOY_COOKIE_NAMES — not a hard-coded copy", () => {
    const { manifest } = createAlloyConnector(baseConfig());
    expect(manifest.capabilities.cookies).toEqual(ALLOY_COOKIE_NAMES);
    // the SAME array reference — the manifest is built FROM the export, not a
    // parallel literal that could silently diverge from it.
    expect(manifest.capabilities.cookies).toBe(ALLOY_COOKIE_NAMES);
  });

  it("names alloy's real declared set (exact + prefix mix, grounded 2026-09-05)", () => {
    expect(ALLOY_COOKIE_NAMES).toEqual(["com.adobe.alloy.getTld", "kndctr_", "AMCV_", "demdex", "s_ecid"]);
  });
});

// 064-27: the stock storage grant, ONE source of truth (the cookie-name discipline above). Source-derived
// from the pinned Alloy 2.31.1 (`com.adobe.alloy.` namespace, `utils/injectStorage.js`) except the
// consentHashes key, which the CAP corpus also shows.
describe("alloy connector (064-27): the stock storage grant", () => {
  const ORG = "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg";
  const NS = "com.adobe.alloy.";

  it("org-independent base: Assurance clientId (localStorage) and the debug flag (sessionStorage)", () => {
    expect(ALLOY_STORAGE_NAMES).toEqual({
      localStorage: [`${NS}validation.clientId`],
      sessionStorage: [`${NS}instance.alloy.debug`],
    });
    expect(Object.isFrozen(ALLOY_STORAGE_NAMES)).toBe(true);
    expect(Object.isFrozen(ALLOY_STORAGE_NAMES.localStorage)).toBe(true);
  });

  it("adds the org-scoped consent hashes, with '@' sanitized to '_' as stock does", () => {
    const { names } = alloyStorageGrant(ORG);
    expect(names.localStorage).toEqual([
      `${NS}validation.clientId`,
      `${NS}DEADBEEFDEADBEEFDEADBEEF_AdobeOrg.consentHashes.Adobe.2.0`,
      `${NS}DEADBEEFDEADBEEFDEADBEEF_AdobeOrg.consentHashes.Adobe.1.0`,
    ]);
    expect(names.sessionStorage).toEqual([`${NS}instance.alloy.debug`]);
  });

  it("G50-b (ADR-0070): the TCF consent hash is deliberately not granted, so stock re-sends on every page and the Edge verdict is read afresh", () => {
    const all = Object.values(alloyStorageGrant(ORG).names).flat().join("\n");
    expect(all).toContain("consentHashes.Adobe.2.0");
    expect(all).not.toContain("IAB TCF");
  });

  it("071-50 AC7: the seal grants the Adobe 2.0 consent-hash key but not the IAB TCF.2.0 one (a returning EU visitor re-sends and gets a verdict)", () => {
    const { names } = alloyStorageGrant(ORG);
    expect(names.localStorage).toContain(`${NS}DEADBEEFDEADBEEFDEADBEEF_AdobeOrg.consentHashes.Adobe.2.0`);
    expect(names.localStorage).not.toContain(`${NS}DEADBEEFDEADBEEFDEADBEEF_AdobeOrg.consentHashes.IAB TCF.2.0`);
  });

  it("grants nothing stock does not write: no click data, decisioning events or push keys (flag off, absent or not true; 071-130 narrowed this)", () => {
    for (const grant of [alloyStorageGrant(ORG), alloyStorageGrant(ORG, {}), alloyStorageGrant(ORG, { personalizationStorageEnabled: false }), alloyStorageGrant(ORG, { personalizationStorageEnabled: "true" })]) {
      expect(Object.values(grant.names).flat().join("\n")).not.toMatch(/clickData|decisioning|pushNotifications/);
    }
  });

  it("071-130 (OD-C57-2): personalizationStorageEnabled true grants exactly the decisioning events key, with the personalization purpose only", () => {
    const key = `${NS}DEADBEEFDEADBEEFDEADBEEF_AdobeOrg.decisioning.events`;
    const { names, purposes } = alloyStorageGrant(ORG, { personalizationStorageEnabled: true });
    expect(names.localStorage).toContain(key);
    expect(names.localStorage.filter((k) => /decisioning/.test(k))).toEqual([key]);
    expect(purposes.localStorage[key]).toEqual(["personalization"]);
    expect(names.sessionStorage).toEqual([`${NS}instance.alloy.debug`]);
    expect(Object.values(names).flat().join("\n")).not.toMatch(/clickData|pushNotifications/);
  });

  it("071-10: the click-data key is a separate opt-in helper: org prefix with no separator, analytics_storage, never in the default grant", () => {
    expect(alloyClickDataKey(ORG)).toBe(`${NS}${ORG}clickData`);
    expect(alloyClickDataKey(undefined)).toBe(`${NS}clickData`);
    expect(ALLOY_CLICKDATA_PURPOSES).toEqual(["analytics_storage"]);
    expect(Object.values(alloyStorageGrant(ORG).names).flat()).not.toContain(alloyClickDataKey(ORG));
  });

  it("a missing org still grants the org-independent base", () => {
    expect(alloyStorageGrant(undefined).names).toEqual(ALLOY_STORAGE_NAMES);
  });

  it("purposes cover exactly the granted keys, each non-empty", () => {
    const { names, purposes } = alloyStorageGrant(ORG);
    for (const area of ["localStorage", "sessionStorage"]) {
      expect(Object.keys(purposes[area]).sort()).toEqual([...names[area]].sort());
      for (const p of Object.values(purposes[area])) expect(p.length).toBeGreaterThan(0);
    }
    expect(Object.keys(ALLOY_STORAGE_PURPOSES.localStorage)).toEqual(ALLOY_STORAGE_NAMES.localStorage);
  });
});

// Spec 064-21 (hermetic): the per-call stock `sendEvent` options aem-martech's propositionFetch passes, and the
// notification test that must not swallow `decisioning.propositionFetch` (recorded S10 interact).
describe("alloy connector — explicit propositionFetch and per-call personalization options (spec 064-21)", () => {
  const fetchEvent = (params = {}) => pageView({ params: { xdm: { eventType: "decisioning.propositionFetch", web: { webPageDetails: { name: "p" } } }, ...params } });
  const send = async (config, ...events) => {
    const alloy = fakeAlloy();
    const connector = createAlloyConnector({ ...baseConfig(), alloy, ...config });
    await connector.init({});
    for (const e of events) await connector.handle(e);
    return alloy.calls.filter((c) => c.command === "sendEvent").map((c) => c.options);
  };

  it("a propositionFetch is a query: it carries its own decisionScopes and personalization options", async () => {
    const [o] = await send({}, fetchEvent({ decisionScopes: ["scope-a"], personalization: { decisionScopes: ["scope-a"], defaultPersonalizationEnabled: false, sendDisplayEvent: false } }));
    expect(o.decisionScopes).toEqual(["scope-a"]);
    expect(o.personalization).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false });
  });

  it("only display, interact, dismiss and trigger are notifications (no query, display flag off)", async () => {
    for (const t of ["Display", "Interact", "Dismiss", "Trigger"]) {
      const [o] = await send({ decisionScopes: ["scope-a"] }, pageView({ params: { xdm: { eventType: `decisioning.proposition${t}` } } }));
      expect(o.decisionScopes).toBeUndefined();
      expect(o.personalization).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false });
    }
  });

  // 071-15 C-A: stock's collectEvent can send suppressDisplay; it is a notification, not a query.
  it("071-15: a decisioning.propositionSuppressDisplay xdm gets the notification personalization options and no boot decisionScopes", async () => {
    const [o] = await send({ decisionScopes: ["scope-a"] }, pageView({ params: { xdm: { eventType: "decisioning.propositionSuppressDisplay" } } }));
    expect(o.decisionScopes).toBeUndefined();
    expect(o.personalization).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false });
  });

  it("064-32: a notification-shaped push that passes scopes or surfaces is a query, with no boot scopes and no display event, as stock", async () => {
    const [a, b] = await send({ decisionScopes: ["boot"] }, pageView({ params: { xdm: { eventType: "decisioning.propositionDisplay" }, decisionScopes: ["x"] } }), pageView({ params: { xdm: { eventType: "decisioning.propositionInteract" }, personalization: { surfaces: ["web://a"] } } }));
    expect(a.decisionScopes).toEqual(["x"]);
    expect(a.personalization).toEqual({ sendDisplayEvent: false });
    expect(b.decisionScopes).toBeUndefined();
    expect(b.personalization).toEqual({ surfaces: ["web://a"], sendDisplayEvent: false });
  });

  it("064-32: empty-string and non-string scope or surface entries reach Alloy as given, boot scopes after the page's own", async () => {
    const [a, b, c] = await send({ decisionScopes: ["boot"] }, fetchEvent({ decisionScopes: ["", 1] }), fetchEvent({ personalization: { decisionScopes: [null], surfaces: [""] } }), fetchEvent({ decisionScopes: "x" }));
    expect(a.decisionScopes).toEqual(["", 1, "boot"]);
    expect(b.personalization).toMatchObject({ decisionScopes: [null], surfaces: [""] });
    expect(c.decisionScopes).toBe("x");
  });

  it("064-32: a null decisionScopes is as absent: the boot scopes still go out once", async () => {
    const [a, b] = await send({ decisionScopes: ["boot"] }, fetchEvent({ decisionScopes: null }), fetchEvent({ decisionScopes: null }));
    expect(a.decisionScopes).toEqual(["boot"]);
    expect(b.decisionScopes).toBeUndefined();
  });

  it("per-call scopes join the configured first-event scopes, deduped, and only plain personalization options cross", async () => {
    const [first, second] = await send({ decisionScopes: ["boot"] }, fetchEvent({ decisionScopes: ["call", "boot"], personalization: { sendDisplayEvent: false, surfaces: ["web://a"], decisionScopes: ["in-pzn"], onSomething: () => {}, datasetId: "d" } }), fetchEvent({ decisionScopes: ["call"] }));
    expect(first.decisionScopes).toEqual(["boot", "call", "in-pzn"]);
    expect(first.personalization).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false, surfaces: ["web://a"] });
    expect(second.decisionScopes).toEqual(["call"]);
    expect(second).not.toHaveProperty("personalization");
  });

  it("an explicit page boolean wins over the __view__ suppression", async () => {
    const [a] = await send({ decisionScopes: ["boot"] }, fetchEvent({ personalization: { defaultPersonalizationEnabled: true } }));
    expect(a.personalization).toEqual({ defaultPersonalizationEnabled: true });
  });
});

// 071-13 (SR-09): the chamber's ruleset callback delivers an empty emission as one null-content marker.
describe("SR-09 alloy connector — ruleset callback empty emission marker", () => {
  const html = "https://ns.adobe.com/personalization/html-content-item";
  const setup = async ({ withDecisions = true } = {}) => {
    let callback = null;
    const alloy = vi.fn((command, options) => {
      if (command === "subscribeRulesetItems") callback = options.callback;
      return Promise.resolve();
    });
    const deliver = vi.fn();
    const connector = createAlloyConnector({ ...baseConfig(), alloy });
    await connector.init(withDecisions ? { decisions: { deliver } } : {});
    return { alloy, deliver, fire: (result) => callback(result) };
  };

  it("K1: a non-empty result delivers the existing entries unchanged", async () => {
    const { deliver, fire } = await setup();
    const p = { id: "p1", scope: "s1", items: [{ schema: html, data: {} }] };
    fire({ propositions: [p] });
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver.mock.calls[0][0]).toEqual([{ scope: "s1", content: p, channel: "ruleset-items" }]);
  });

  it("K2: an empty propositions array delivers exactly one null-content marker", async () => {
    const { deliver, fire } = await setup();
    fire({ propositions: [] });
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver.mock.calls[0][0]).toEqual([{ scope: null, content: null, channel: "ruleset-items" }]);
  });

  it("K3: a missing or non-array result delivers nothing", async () => {
    const { deliver, fire } = await setup();
    fire(undefined);
    fire({});
    fire({ propositions: "nope" });
    expect(deliver).not.toHaveBeenCalled();
  });

  it("K5: a null element is not the empty marker: [null] delivers content undefined", async () => {
    const { deliver, fire } = await setup();
    fire({ propositions: [null] });
    expect(deliver).toHaveBeenCalledTimes(1);
    const [entry] = deliver.mock.calls[0][0];
    expect(entry.content).toBeUndefined();
    expect(entry.channel).toBe("ruleset-items");
  });

  it("K6: [null, p] keeps p unchanged and marks only the null element as content undefined", async () => {
    const { deliver, fire } = await setup();
    const p = { id: "p1", scope: "s1", items: [{ schema: html, data: {} }] };
    fire({ propositions: [null, p] });
    const batch = deliver.mock.calls[0][0];
    expect(batch).toHaveLength(2);
    expect(batch[0].content).toBeUndefined();
    expect(batch[1]).toEqual({ scope: "s1", content: p, channel: "ruleset-items" });
  });

  it("K4: without the decisions capability there is no subscription and no throw", async () => {
    const { alloy } = await setup({ withDecisions: false });
    expect(alloy.mock.calls.some(([c]) => c === "subscribeRulesetItems")).toBe(false);
  });
});
