// Config-driven boot — spec 032-01, the createAirlock-INPUT equivalence proofs.
//
// AC2 (pixel collapse), AC3 (governance parity + the helix-rum carve-out) are
// claims about the ARGUMENT OBJECT passed to `createAirlock` — not observable from
// the FakeWorker init message (which never carries egressPurposes/consent/
// payloadDenylist; those stay main-thread). So this file mocks `core/airlock.js`'s
// `createAirlock` with a spy and asserts the config-driven path produces the SAME
// inputs the per-function boots produce. (The observable runtime behavior is proven
// in test/eds-boot-config.test.js against the REAL createAirlock.)
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// A minimal handle stand-in — the boots wrap these methods and (helix) call push()
// at boot; none of that matters to the input-capture assertions.
vi.mock("../core/airlock.js", () => ({
  createAirlock: vi.fn(() => ({
    push() {},
    pushCritical() {},
    setConsent() {},
    getState() {},
    flushNow() {},
    stats() { return {}; },
    dispose() {},
  })),
}));

import { createAirlock } from "../core/airlock.js";
import {
  boot,
  bootEdsAnalytics,
  bootGa4Gtag,
  bootMetaPixel,
  bootLinkedInInsight,
  bootBingUet,
  bootGoogleAds,
  bootFloodlight,
} from "../adapters/eds/index.js";
import { bootHelixRum } from "../adapters/eds/eds-rum.js";

const gaCtx = { clientId: "1.1", sessionId: "2" }; // provided -> skips cookie sourcing
function stubWebVitals() {
  const cbs = {};
  return { onLCP: (cb) => { cbs.lcp = cb; }, onCLS: (cb) => { cbs.cls = cb; }, onINP: (cb) => { cbs.inp = cb; }, cbs };
}
const argsOf = (i) => createAirlock.mock.calls[i][0];

beforeEach(() => { createAirlock.mockClear(); });
afterEach(() => vi.unstubAllGlobals());

describe("AC2 — the pixel-vendor boot duplication is collapsed into ONE config dispatch", () => {
  const cases = [
    { vendor: "meta", ids: { pixelId: "111111111111111" }, standalone: bootMetaPixel },
    { vendor: "linkedin", ids: { partnerId: "7654321", conversionId: "12345678" }, standalone: bootLinkedInInsight },
    { vendor: "bing", ids: { tagId: "87654321" }, standalone: bootBingUet },
  ];

  for (const { vendor, ids, standalone } of cases) {
    it(`{type:"pixel",vendor:"${vendor}"} produces the SAME createAirlock inputs as boot${vendor} (all fields, incl. the egress-purpose gate)`, async () => {
      await standalone({ ...ids });
      await boot({ connectors: [{ type: "pixel", vendor, ...ids }] });

      const perFn = argsOf(0);
      const config = argsOf(1);
      expect(config).toEqual(perFn); // connector, connectorConfig, endpoints, egressPurposes gate, ctx, ...
      expect(config.connector).toBe("pixel");
      expect(config.egressPurposes).toEqual(["ad_storage"]); // no consent wired -> holds by default (067-02), same on both paths
    });
  }
});

describe("AC3 — governance threads to consent-governed connectors (GA4, pixels)", () => {
  it("GA4: an absent consent vector yields the full default egressPurposes (hold-by-default, 067-02) on BOTH paths", async () => {
    await bootEdsAnalytics({ ctx: gaCtx });
    await boot({ connectors: [{ type: "ga4", ctx: gaCtx }] });

    expect(argsOf(1)).toEqual(argsOf(0));
    expect(argsOf(1).egressPurposes).toEqual(["analytics_storage"]);
  });

  it("GA4: a top-level consent vector threads through identically to bootEdsAnalytics({consent})", async () => {
    const consent = { analytics_storage: "granted" };
    await bootEdsAnalytics({ ctx: gaCtx, consent, consentStrict: true, payloadDenylist: ["email"] });
    await boot({
      connectors: [{ type: "ga4", ctx: gaCtx }],
      consent,
      consentStrict: true,
      payloadDenylist: ["email"],
    });

    expect(argsOf(1)).toEqual(argsOf(0));
    expect(argsOf(1).egressPurposes).toEqual(["analytics_storage"]); // gate engaged
    expect(argsOf(1).consentStrict).toBe(true);
    expect(argsOf(1).payloadDenylist).toEqual(["email"]);
  });

  it("Pixel: a top-level consent vector threads through identically to bootMetaPixel({consent})", async () => {
    const consent = { ad_storage: "granted" };
    await bootMetaPixel({ pixelId: "111111111111111", consent, consentStrict: true, payloadDenylist: ["email"] });
    await boot({
      connectors: [{ type: "pixel", vendor: "meta", pixelId: "111111111111111" }],
      consent,
      consentStrict: true,
      payloadDenylist: ["email"],
    });

    expect(argsOf(1)).toEqual(argsOf(0));
    expect(argsOf(1).egressPurposes).toEqual(["ad_storage"]);
    expect(argsOf(1).payloadDenylist).toEqual(["email"]);
  });
});

describe("041-04 AC1/AC2 — a {type:'ga4-gtag'} config entry produces the SAME createAirlock inputs as bootGa4Gtag, governance threaded like GA4/pixel", () => {
  it("an absent consent vector yields the full default egressPurposes (hold-by-default, 067-02) on BOTH paths", async () => {
    await bootGa4Gtag({ ctx: gaCtx, measurementId: "G-XXXX" });
    await boot({ connectors: [{ type: "ga4-gtag", ctx: gaCtx, measurementId: "G-XXXX" }] });

    expect(argsOf(1)).toEqual(argsOf(0));
    expect(argsOf(1).egressPurposes).toEqual(["analytics_storage"]);
  });

  it("a top-level consent vector threads through identically to bootGa4Gtag({consent}) — no helix-rum-style exemption", async () => {
    const consent = { analytics_storage: "granted" };
    await bootGa4Gtag({ ctx: gaCtx, measurementId: "G-XXXX", consent, consentStrict: true, payloadDenylist: ["email"] });
    await boot({
      connectors: [{ type: "ga4-gtag", ctx: gaCtx, measurementId: "G-XXXX" }],
      consent,
      consentStrict: true,
      payloadDenylist: ["email"],
    });

    expect(argsOf(1)).toEqual(argsOf(0));
    expect(argsOf(1).egressPurposes).toEqual(["analytics_storage"]); // gate engaged, same as GA4
    expect(argsOf(1).consentStrict).toBe(true);
    expect(argsOf(1).payloadDenylist).toEqual(["email"]);
  });
});

describe("048-01 AC3 — a {type:'google-ads'} config entry produces the SAME createAirlock inputs as bootGoogleAds, governance threaded like GA4/ga4-gtag", () => {
  // `remap` is a FRESH closure per boot call (createGoogleAdsRemap(...) constructs a new
  // function each time) — never reference-equal across two independent boot() calls, so
  // it is compared structurally (typeof) and excluded from the whole-object `toEqual`.
  const withoutRemap = (args) => { const { remap, ...rest } = args; return rest; };

  it("an absent consent vector yields the full default egressPurposes (hold-by-default, 067-02) on BOTH paths", async () => {
    await bootGoogleAds({ ctx: {}, conversionId: "AW-1234567890" });
    await boot({ connectors: [{ type: "google-ads", ctx: {}, conversionId: "AW-1234567890" }] });

    expect(withoutRemap(argsOf(1))).toEqual(withoutRemap(argsOf(0)));
    expect(argsOf(1).egressPurposes).toEqual(["ad_storage"]);
    expect(typeof argsOf(0).remap).toBe("function");
    expect(typeof argsOf(1).remap).toBe("function");
  });

  it("a top-level consent vector threads through identically to bootGoogleAds({consent}) — no helix-rum-style exemption", async () => {
    const consent = { ad_storage: "granted" };
    await bootGoogleAds({ ctx: {}, conversionId: "AW-1234567890", consent, consentStrict: true, payloadDenylist: ["email"] });
    await boot({
      connectors: [{ type: "google-ads", ctx: {}, conversionId: "AW-1234567890" }],
      consent,
      consentStrict: true,
      payloadDenylist: ["email"],
    });

    expect(withoutRemap(argsOf(1))).toEqual(withoutRemap(argsOf(0)));
    expect(argsOf(1).egressPurposes).toEqual(["ad_storage"]); // gate engaged, same shape as GA4/ga4-gtag
    expect(argsOf(1).consentStrict).toBe(true);
    expect(argsOf(1).payloadDenylist).toEqual(["email"]);
    expect(argsOf(1).holdOnDenied).toBe(true); // 045-01: g-ads' own seal opt-in, unconditional
  });
});

describe("048-02 AC3 — a {type:'floodlight'} config entry produces the SAME createAirlock inputs as bootFloodlight, governance threaded like GA4/ga4-gtag/google-ads", () => {
  // `remap` is a FRESH closure per boot call (createFloodlightRemap(...) constructs a new function
  // each time) — never reference-equal across two independent boot() calls, so it is compared
  // structurally (typeof) and excluded from the whole-object `toEqual` (mirrors the google-ads block).
  const withoutRemap = (args) => { const { remap, ...rest } = args; return rest; };

  it("an absent consent vector yields the full default egressPurposes (hold-by-default, 067-02) on BOTH paths", async () => {
    await bootFloodlight({ ctx: {}, conversionId: "DC-1234567890" });
    await boot({ connectors: [{ type: "floodlight", ctx: {}, conversionId: "DC-1234567890" }] });

    expect(withoutRemap(argsOf(1))).toEqual(withoutRemap(argsOf(0)));
    expect(argsOf(1).egressPurposes).toEqual(["ad_storage"]);
    expect(typeof argsOf(0).remap).toBe("function");
    expect(typeof argsOf(1).remap).toBe("function");
  });

  it("a top-level consent vector threads through identically to bootFloodlight({consent}) — no helix-rum-style exemption", async () => {
    const consent = { ad_storage: "granted" };
    await bootFloodlight({ ctx: {}, conversionId: "DC-1234567890", consent, consentStrict: true, payloadDenylist: ["email"] });
    await boot({
      connectors: [{ type: "floodlight", ctx: {}, conversionId: "DC-1234567890" }],
      consent,
      consentStrict: true,
      payloadDenylist: ["email"],
    });

    expect(withoutRemap(argsOf(1))).toEqual(withoutRemap(argsOf(0)));
    expect(argsOf(1).egressPurposes).toEqual(["ad_storage"]); // gate engaged, same shape as GA4/ga4-gtag/google-ads
    expect(argsOf(1).consentStrict).toBe(true);
    expect(argsOf(1).payloadDenylist).toEqual(["email"]);
    expect(argsOf(1).holdOnDenied).toBe(true); // 046-03: DC's own seal opt-in, unconditional
  });

  it("the entry's `activityType` field threads through to the SAME connectorConfig.type both paths produce (the type-collision rename, 048-02 AC3)", async () => {
    await bootFloodlight({ ctx: {}, conversionId: "DC-1234567890", src: "1234567", activityType: "grptag00", cat: "acttag00" });
    await boot({
      connectors: [{ type: "floodlight", ctx: {}, conversionId: "DC-1234567890", src: "1234567", activityType: "grptag00", cat: "acttag00" }],
    });

    expect(argsOf(1).connectorConfig).toEqual(argsOf(0).connectorConfig);
    expect(argsOf(1).connectorConfig.type).toBe("grptag00");
  });
});

describe("AC3 — helix-rum keeps its spec-022 governance class (EXEMPT from config governance)", () => {
  beforeEach(() => {
    // deterministic per-page id so the two connectorConfigs are byte-comparable
    vi.stubGlobal("crypto", { randomUUID: () => "abcdef-0123456789" });
  });

  it("a helix-rum entry takes top-level consent/consentStrict (067-11) but never the denylist; other-purpose denials do not gate it", async () => {
    await bootHelixRum({ weight: 100, forceSelect: true, ...stubWebVitals() });
    await boot({
      connectors: [{ type: "helix-rum", weight: 100, forceSelect: true, ...stubWebVitals() }],
      consent: { ad_storage: "denied" }, // would GATE a consent-governed connector, not RUM
      consentStrict: true,
      payloadDenylist: ["email"], // would STRIP a consent-governed connector
    });

    const standalone = argsOf(0);
    const fromConfig = argsOf(1);
    expect(fromConfig.connector).toBe("helix-rum");
    expect(fromConfig.egressPurposes).toEqual(["measurement"]); // granted by default (067-11)
    expect(fromConfig.consent).toEqual({ ad_storage: "denied" });
    expect(fromConfig.consentStrict).toBe(true);
    expect(fromConfig.payloadDenylist).toBeUndefined();
    expect(fromConfig.connectorConfig).toEqual(standalone.connectorConfig);
    expect(fromConfig.endpoints).toEqual(standalone.endpoints);
  });
});
