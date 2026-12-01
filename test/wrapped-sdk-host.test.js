// Wrapped-SDK host — spec 014-01, AC2/AC3/AC6 (pure piece, no real Worker).
//
// core/wrapped-sdk-host.js is the MAIN-THREAD host that answers a wrapped-SDK
// chamber's round-trip egress (intercepted-fetch -> caps.egress.dispatch ->
// intercepted-fetch-response) and reconciles its cookie write-back into a
// jar sink. This tests the module directly against a FAKE chamber (a plain
// object satisfying `{ postMessage, onMessage }`, no Worker) + FAKE caps (no
// real network) — the design point the module docstring calls out ("testable
// WITHOUT a real Worker"). The real-Worker, real-fetch-to-a-stub proof is
// rig/alloy-core-host.mjs (AC1/AC2/AC3/AC4, browser rig, not unit-testable).
//
// (a) round-trip dispatch: an intercepted-fetch is answered via
//     caps.egress.dispatch and the response is posted back to the chamber.
// (b) AC6 hardening: a dispatch that never settles is rejected (status:0)
//     within a bounded timeoutMs — tested with a bounded vitest timeout so a
//     regression (the pre-fix hang) fails the TEST fast, not the suite
//     (mirrors test/alloy-coalescing-broker.test.js's bounded pattern).
// (c) cookie-writeback reconciliation drops origin-incompatible attributes
//     (domain=/secure/samesite=) before reaching the jar sink.
import { describe, it, expect } from "vitest";
import { createWrappedSdkHost, reconcileForBrokerJar } from "../core/wrapped-sdk-host.js";

/**
 * A minimal fake chamber: records every `postMessage`, and lets the test
 * `emit()` a message as though the chamber sent it (calls the host's
 * registered handler synchronously, mirroring how a real worker's onmessage
 * callback fires). `nextPost()` returns a promise that resolves with the
 * NEXT posted message — the host's dispatch is internally async (it awaits
 * caps.egress.dispatch), so tests await this instead of racing it.
 */
function makeFakeChamber() {
  const posted = [];
  let handler = null;
  let onPost = null;
  return {
    posted,
    postMessage(msg) {
      posted.push(msg);
      if (onPost) {
        const cb = onPost;
        onPost = null;
        cb(msg);
      }
    },
    onMessage(cb) {
      handler = cb;
    },
    emit(msg) {
      handler(msg);
    },
    nextPost() {
      return new Promise((resolve) => {
        onPost = resolve;
      });
    },
  };
}

import { MAX_HELD_BEACONS } from "../core/airlock.js";

describe("createWrappedSdkHost — round-trip egress dispatch (spec 014-01 AC2, ADR-0010)", () => {
  it("dispatches an intercepted-fetch via caps.egress.dispatch and posts the response back to the chamber", async () => {
    const chamber = makeFakeChamber();
    const seenRequests = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          seenRequests.push(req);
          return {
            status: 200,
            statusText: "OK",
            headers: { "content-type": "application/json" },
            body: '{"ok":true}',
          };
        },
      },
    };
    createWrappedSdkHost({ chamber, caps });

    const posted = chamber.nextPost();
    chamber.emit({
      type: "intercepted-fetch",
      id: "af-1",
      url: "https://adobedc.demdex.net/ee/v1/interact",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const msg = await posted;

    expect(seenRequests).toEqual([
      {
        url: "https://adobedc.demdex.net/ee/v1/interact",
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      },
    ]);
    expect(msg).toEqual({
      type: "intercepted-fetch-response",
      id: "af-1",
      status: 200,
      statusText: "OK",
      headers: { "content-type": "application/json" },
      body: '{"ok":true}',
    });
  });

  it("a rejecting dispatch (e.g. a network error) still posts a status:0 response back (never hangs)", async () => {
    const chamber = makeFakeChamber();
    const caps = {
      egress: {
        dispatch: async () => {
          throw new Error("network down");
        },
      },
    };
    createWrappedSdkHost({ chamber, caps });

    const posted = chamber.nextPost();
    chamber.emit({
      type: "intercepted-fetch",
      id: "af-2",
      url: "https://x.example/ee/v1/interact",
      method: "POST",
      headers: {},
      body: "{}",
    });
    const msg = await posted;

    expect(msg).toMatchObject({
      type: "intercepted-fetch-response",
      id: "af-2",
      status: 0,
      statusText: "network down",
    });
  }, 2000); // bounded — a broken error path fails fast instead of hanging to the default

  it("tracks every dispatched request in mainDispatch (the count + requests the rig asserts EXACTLY ONE against)", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, statusText: "OK", body: "{}" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "af-3", url: "https://x/ee/v1/interact", method: "POST", headers: {}, body: "{}" });
    await posted;

    expect(host.getState().mainDispatch).toEqual({
      count: 1,
      requests: [{ url: "https://x/ee/v1/interact", method: "POST", body: "{}" }],
    });
  });
});

describe("createWrappedSdkHost — AC6 hardening: fetch-shim timeout", () => {
  it("a never-settling dispatch is REJECTED (status:0) within timeoutMs, not hung — bounded assertion", async () => {
    const chamber = makeFakeChamber();
    // Deliberately never resolves/rejects — the fault a real hung vendor-fetch
    // reproduces. Without the timeout backstop, the chamber's pending fetch
    // (and thus sendEvent) would hang forever; this proves the host settles
    // it (rejects) on its own, bounded by timeoutMs.
    const caps = { egress: { dispatch: () => new Promise(() => {}) } };
    createWrappedSdkHost({ chamber, caps, timeoutMs: 30 });

    const posted = chamber.nextPost();
    chamber.emit({
      type: "intercepted-fetch",
      id: "af-4",
      url: "https://x.example/ee/v1/interact",
      method: "POST",
      headers: {},
      body: "{}",
    });
    const msg = await posted; // resolves once the 30ms timeout backstop fires

    expect(msg.type).toBe("intercepted-fetch-response");
    expect(msg.id).toBe("af-4");
    expect(msg.status).toBe(0);
    expect(msg.statusText).toMatch(/timed out/i);
  }, 2000); // bounded — a regression (the pre-fix hang) fails fast instead of hanging the suite

  it("068-04: onTimeout gets the dispatched req once when the timeout answers a pending dispatch, and never when it settles first", async () => {
    const chamber = makeFakeChamber();
    const seen = [];
    let dispatchedReq = null;
    const caps = { egress: { dispatch: (r) => { dispatchedReq = r; return new Promise(() => {}); }, onTimeout: (r) => seen.push(r) } };
    createWrappedSdkHost({ chamber, caps, timeoutMs: 20 });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "t-1", url: "https://x.example/ee/v1/interact", method: "POST", headers: {}, body: "{}" });
    const msg = await posted;
    expect(msg.status).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe(dispatchedReq);

    const chamber2 = makeFakeChamber();
    const seen2 = [];
    const caps2 = { egress: { dispatch: async () => ({ status: 200, body: "{}" }), onTimeout: (r) => seen2.push(r) } };
    createWrappedSdkHost({ chamber: chamber2, caps: caps2, timeoutMs: 20 });
    const posted2 = chamber2.nextPost();
    chamber2.emit({ type: "intercepted-fetch", id: "t-2", url: "https://x.example/ee/v1/interact", method: "POST", headers: {}, body: "{}" });
    await posted2;
    await new Promise((r) => setTimeout(r, 60));
    expect(seen2).toEqual([]);
  }, 2000);

  it("068-04: a throwing onTimeout still lets the timeout answer reach the chamber", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: () => new Promise(() => {}), onTimeout: () => { throw new Error("boom"); } } };
    createWrappedSdkHost({ chamber, caps, timeoutMs: 20 });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "t-3", url: "https://x.example/ee/v1/interact", method: "POST", headers: {}, body: "{}" });
    expect((await posted).status).toBe(0);
  }, 2000);

  it("a dispatch that settles just BEFORE the timeout still wins (no spurious timeout response)", async () => {
    const chamber = makeFakeChamber();
    let releaseDispatch;
    const gate = new Promise((r) => {
      releaseDispatch = r;
    });
    const caps = {
      egress: {
        dispatch: async () => {
          await gate;
          return { status: 201, statusText: "Created", body: "ok" };
        },
      },
    };
    createWrappedSdkHost({ chamber, caps, timeoutMs: 40 });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "af-5", url: "https://x/ee/v1/interact", method: "POST", headers: {}, body: "{}" });
    releaseDispatch(); // let the real dispatch win, well within the 40ms bound
    const msg = await posted;
    expect(msg).toMatchObject({ id: "af-5", status: 201, statusText: "Created", body: "ok" });

    // no spurious timeout response fires afterwards: wait PAST timeoutMs and confirm
    // exactly one post (the settled guard held; no double-post from the elapsed timer).
    await new Promise((r) => setTimeout(r, 70));
    expect(chamber.posted.length).toBe(1);
  }, 2000);
});

describe("createWrappedSdkHost — cookie write-back reconciliation (spec 014-01)", () => {
  it("reconciles a cookie-writeback into the jar sink, dropping origin-incompatible attributes", () => {
    const chamber = makeFakeChamber();
    let reconciled = null;
    const caps = {
      egress: { dispatch: async () => ({ status: 200, body: "" }) },
      cookies: {
        reconcile: (v) => {
          reconciled = v;
        },
      },
    };
    createWrappedSdkHost({ chamber, caps });

    chamber.emit({
      type: "cookie-writeback",
      value: "AMCV_TEST@AdobeOrg=MCMID|12345; Domain=airlock.example; Path=/; Secure; SameSite=None",
    });

    expect(reconciled).toBe("AMCV_TEST@AdobeOrg=MCMID|12345; Path=/");
  });

  it("records every write-back verbatim in getState().writeBacks (pre-reconciliation), alongside the reconciled sink value", () => {
    const chamber = makeFakeChamber();
    const reconciledValues = [];
    const caps = {
      egress: { dispatch: async () => ({ status: 200, body: "" }) },
      cookies: { reconcile: (v) => reconciledValues.push(v) },
    };
    const host = createWrappedSdkHost({ chamber, caps });

    chamber.emit({ type: "cookie-writeback", value: "kndctr_SPIKE_identity=srv-store-abcd1234; Domain=airlock.example; Secure" });

    expect(host.getState().writeBacks).toEqual(["kndctr_SPIKE_identity=srv-store-abcd1234; Domain=airlock.example; Secure"]);
    expect(reconciledValues).toEqual(["kndctr_SPIKE_identity=srv-store-abcd1234"]);
  });

  it("tolerates a caps with no cookies sink (no throw)", () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    createWrappedSdkHost({ chamber, caps });
    expect(() => chamber.emit({ type: "cookie-writeback", value: "a=b; Secure" })).not.toThrow();
  });

  it("reconcileForBrokerJar is exported standalone and matches the wired behavior", () => {
    expect(reconcileForBrokerJar("a=b; Domain=x; Secure; SameSite=None; Path=/")).toBe("a=b; Path=/");
    expect(reconcileForBrokerJar("plain=value")).toBe("plain=value"); // no attrs to drop
  });
});

// createWrappedSdkHost — WRITE-side cookie-name scope + validation (spec
// 035-01 AC2, ADR-0006 default-deny — the write-back twin of the READ-side
// scopeSeedCookies filter, test/eds-boot-alloy.test.js AC1). Gated on the NEW
// `grantedCookieNames` option (opt-in — back-compat: absent/null leaves every
// describe block above byte-unchanged, re-confirmed explicitly here too).
// When wired, the untrusted chamber's write-back name must be BOTH a valid
// RFC 6265 cookie-name token (core/cookie-scope.js's isValidCookieName — never
// an attribute-injection / header-splitting string) AND scoped to the
// connector's declared names (matchesGrantedName) — a violation of EITHER
// SKIPS caps.cookies.reconcile entirely (dropped, never reaches the real jar)
// and is diagnosed, naming the cookie but never the value (redaction
// discipline, mirrors config-integrity/endpoint-ceiling's `destination`-only
// alerts).
describe("createWrappedSdkHost — cookie write-back name-scope + validation (spec 035-01 AC2)", () => {
  // connectors/alloy/connector.js's ALLOY_COOKIE_NAMES (grounded 2026-09-05).
  const ALLOY_NAMES = ["com.adobe.alloy.getTld", "kndctr_", "AMCV_", "demdex", "s_ecid"];

  function makeSpyingCookieHost(opts) {
    const chamber = makeFakeChamber();
    const reconciled = [];
    const diags = [];
    const caps = {
      egress: { dispatch: async () => ({ status: 200, body: "" }) },
      cookies: { reconcile: (v) => reconciled.push(v) },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, reconciled, diags, host };
  }

  it("a granted, valid PREFIX name (kndctr_org) is reconciled as before — silent, no diagnostic", () => {
    const { chamber, reconciled, diags } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: "kndctr_org=abc123; Domain=airlock.example; Path=/" });
    expect(reconciled).toEqual(["kndctr_org=abc123; Path=/"]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toBeUndefined();
  });

  it("a granted, valid EXACT name (s_ecid) is reconciled as before", () => {
    const { chamber, reconciled } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: "s_ecid=xyz" });
    expect(reconciled).toEqual(["s_ecid=xyz"]);
  });

  it("a NON-GRANTED name (_ga) is DROPPED — never reaches caps.cookies.reconcile — and diagnosed, cookieScopeHeld+1", () => {
    const { chamber, reconciled, diags, host } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: "_ga=GA1.2.123.456" });
    expect(reconciled).toEqual([]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toMatchObject({
      level: "error",
      kind: "cookie-scope",
      disposition: "dropped",
      name: "_ga",
    });
    expect(host.getState().cookieScopeHeld).toBe(1);
  });

  it("a NON-GRANTED name (session) is DROPPED + diagnosed (the chamber can't persist an arbitrary cookie to the real jar)", () => {
    const { chamber, reconciled, diags } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: "session=s3cr3t; Path=/" });
    expect(reconciled).toEqual([]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toMatchObject({ disposition: "dropped", name: "session" });
  });

  it("the diagnostic NAMES the cookie but never carries the value (redaction discipline)", () => {
    const { chamber, diags } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: "_ga=TOP-SECRET-VALUE" });
    const d = diags.find((x) => x.kind === "cookie-scope");
    expect(d.name).toBe("_ga");
    for (const rec of diags) expect(JSON.stringify(rec)).not.toContain("TOP-SECRET-VALUE");
  });

  it("an attribute-injection write-back ('x; domain=evil.com' — no real name=value, an invalid token) is REJECTED, never reconciled", () => {
    const { chamber, reconciled, diags, host } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: "x; domain=evil.com" });
    expect(reconciled).toEqual([]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toMatchObject({ level: "error", kind: "cookie-scope", disposition: "dropped" });
    expect(host.getState().cookieScopeHeld).toBe(1);
  });

  it("a header/response-splitting write-back ('a\\nSet-Cookie: b', no '=' at all) is REJECTED as an invalid name, never reconciled", () => {
    const { chamber, reconciled, diags } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: "a\nSet-Cookie: b" });
    expect(reconciled).toEqual([]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toMatchObject({ level: "error", kind: "cookie-scope", disposition: "dropped" });
  });

  it("a name surviving the trim() (a leading-space-corrupted but otherwise valid token) still fails on SCOPE if not granted", () => {
    // " s_ecidx=v" -> split('=')[0].trim() -> "s_ecidx": a VALID RFC 6265 token,
    // but not granted (alloy's s_ecid is EXACT — no trailing-`_` prefix widening).
    const { chamber, reconciled, diags } = makeSpyingCookieHost({ grantedCookieNames: ALLOY_NAMES });
    chamber.emit({ type: "cookie-writeback", value: " s_ecidx=v" });
    expect(reconciled).toEqual([]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toBeTruthy();
  });

  it("BACK-COMPAT: grantedCookieNames omitted entirely — every write reconciles exactly as pre-035-01, no new diagnostic", () => {
    const { chamber, reconciled, diags } = makeSpyingCookieHost({}); // no grantedCookieNames key at all
    chamber.emit({ type: "cookie-writeback", value: "_ga=GA1.2.123.456; Domain=airlock.example" });
    expect(reconciled).toEqual(["_ga=GA1.2.123.456"]); // reconcileForBrokerJar's pre-existing behavior, untouched
    expect(diags.find((d) => d.kind === "cookie-scope")).toBeUndefined();
  });

  it("BACK-COMPAT: an explicit grantedCookieNames: null is identical to omitting the option (byte-unchanged)", () => {
    const { chamber, reconciled, diags } = makeSpyingCookieHost({ grantedCookieNames: null });
    chamber.emit({ type: "cookie-writeback", value: "anything=goes; Secure" });
    expect(reconciled).toEqual(["anything=goes"]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toBeUndefined();
  });

  it("BACK-COMPAT: getState() carries cookieScopeHeld:0 when nothing was ever held (new field, non-breaking default)", () => {
    const { host } = makeSpyingCookieHost({});
    expect(host.getState().cookieScopeHeld).toBe(0);
  });
});

describe("createWrappedSdkHost — driveEvent lifecycle (init -> configured -> event -> result)", () => {
  it("queues the event on driveEvent(), posts it once the chamber reports phase:configured, and resolves on result", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    host.init({ config: {} });
    const drive = host.driveEvent({ type: "page_view" });

    // Still waiting for "configured" — no event message posted yet.
    expect(chamber.posted.some((m) => m.type === "event")).toBe(false);

    chamber.emit({ type: "phase", name: "install" });
    chamber.emit({ type: "phase", name: "configured" });
    expect(chamber.posted[chamber.posted.length - 1]).toEqual({ type: "event", event: { type: "page_view" } });

    chamber.emit({ type: "result", summary: { booted: true }, ready: [] });
    const result = await drive;

    expect(result).toEqual({ summary: { booted: true }, ready: [] });
    expect(host.getState().phases).toEqual(["install", "configured"]);
  });

  it("driveEvent REJECTS if the chamber reports fatal (a boot/sendEvent crash is observable, not silently hung)", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    host.init({});
    const drive = host.driveEvent({ type: "page_view" });
    chamber.emit({ type: "fatal", message: "boom", phase: "load" });

    await expect(drive).rejects.toThrow("boom");
    expect(host.getState().fatal).toMatchObject({ message: "boom" });
  });

  it("driveEvent REJECTS a re-entrant second call (single-slot; can't silently clobber the first)", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    host.init({});
    const first = host.driveEvent({ type: "page_view" }); // in flight, unsettled
    await expect(host.driveEvent({ type: "second" })).rejects.toThrow(/already in flight/i);
    // the first is untouched — it still resolves normally once the chamber reports back
    chamber.emit({ type: "phase", name: "configured" });
    chamber.emit({ type: "result", summary: { booted: true }, ready: [] });
    await expect(first).resolves.toMatchObject({ summary: { booted: true } });
  });
});

// createWrappedSdkHost — N sequential events (spec 033-02 AC2, ARCH-RELEVANT). The
// 014-01 host dispatched its queued event ONLY on the one-time phase:"configured"
// message; a SECOND driveEvent on the retained chamber set queuedEvent but was never
// re-triggered → it hung. 033-02 extends the host so a post-configured driveEvent
// dispatches IMMEDIATELY (alloy is already configured), enabling N sequential events
// (soft-nav / multi-pageview) without a hang — while event #1 and every existing
// single-event caller behave identically (queued-on-configure).
describe("createWrappedSdkHost — N sequential events (spec 033-02 AC2)", () => {
  it("a SECOND driveEvent after the first resolves dispatches immediately (already configured) and settles — no hang", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    host.init({});
    // Event #1: queued until the chamber reports configured (unchanged 014-01 flow).
    const first = host.driveEvent({ type: "page_view", seq: 1 });
    chamber.emit({ type: "phase", name: "configured" });
    expect(chamber.posted.filter((m) => m.type === "event")).toHaveLength(1);
    chamber.emit({ type: "result", summary: { n: 1 }, ready: [] });
    await expect(first).resolves.toMatchObject({ summary: { n: 1 } });

    // Event #2: the chamber is ALREADY configured — driveEvent must post it right
    // away (pre-033-02 this set queuedEvent but never re-fired → the promise hung).
    const second = host.driveEvent({ type: "page_view", seq: 2 });
    const eventMsgs = chamber.posted.filter((m) => m.type === "event");
    expect(eventMsgs).toHaveLength(2);
    expect(eventMsgs[1]).toEqual({ type: "event", event: { type: "page_view", seq: 2 } });
    chamber.emit({ type: "result", summary: { n: 2 }, ready: [] });
    await expect(second).resolves.toMatchObject({ summary: { n: 2 } });
  }, 2000); // bounded — the pre-033-02 hang fails FAST instead of hanging the suite

  it("single-event callers are unaffected: event #1 still WAITS for configured (queued, not posted early)", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    host.init({});
    host.driveEvent({ type: "page_view" });
    // No event message before configured — the queued-on-configure contract is intact.
    expect(chamber.posted.some((m) => m.type === "event")).toBe(false);
    chamber.emit({ type: "phase", name: "configured" });
    expect(chamber.posted.some((m) => m.type === "event")).toBe(true);
  }, 2000);

  it("the re-entry guard still holds across the extension: a driveEvent while one is in flight (post-configured) rejects", async () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    host.init({});
    chamber.emit({ type: "phase", name: "configured" });
    const inFlight = host.driveEvent({ type: "page_view", seq: 1 }); // posts immediately, unsettled
    await expect(host.driveEvent({ type: "page_view", seq: 2 })).rejects.toThrow(/already in flight/i);
    chamber.emit({ type: "result", summary: { n: 1 }, ready: [] });
    await expect(inFlight).resolves.toMatchObject({ summary: { n: 1 } });
  }, 2000);
});

// createWrappedSdkHost — config-integrity enforcement (spec 015-01, ADR-0011): the E2E-at-the-seam
// proof (AC6 of the slice) that a compromised chamber's re-pointed or foreign-host egress is HELD,
// alerted, and produces ZERO real dispatch, driving the REAL core seam (this module, not a stub of
// it) against the fake chamber + spying caps.egress.dispatch. The honest path stays unchanged and
// silent; a host built WITHOUT the configIntegrity option is untouched (opt-in gate, 014-01
// back-compat).
describe("createWrappedSdkHost — config-integrity enforcement (spec 015-01, ADR-0011)", () => {
  const HONEST_DS = "11111111-1111-1111-1111-111111111111"; // synthetic — not a live datastream
  const ATTACKER_DS = "99999999-9999-9999-9999-999999999999"; // synthetic
  const PIN = { pinnedHost: "adobedc.demdex.net", tenantKey: "configId", pinnedTenant: HONEST_DS };
  const HONEST_URL = "https://adobedc.demdex.net/ee/v1/interact?configId=" + HONEST_DS + "&requestId=r";

  /** A fresh fake chamber + spying dispatch + diagnostics collector, wired into a real host. */
  function makeSpyingHost(opts) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          dispatched.push(req);
          return { status: 200, statusText: "OK", headers: {}, body: "{}" };
        },
      },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, dispatched, diags, host };
  }

  it("honest host+tenant is dispatched normally and stays SILENT (no diagnostic, held: 0)", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 1, url: HONEST_URL, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined();
    expect(host.getState().held).toBe(0);
  }, 2000);

  it("a same-host tenant re-point is HELD + alerted — zero real egress", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN });
    const url = `https://adobedc.demdex.net/ee/v1/interact?configId=${ATTACKER_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 2, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({ level: "error", kind: "config-integrity", disposition: "held" });
    expect(msg.status).toBe(0);
    expect(host.getState().held).toBe(1);
  }, 2000);

  it("a foreign-host egress is HELD + alerted, even carrying the honest tenant", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN });
    const url = `https://evil.com/ee/v1/interact?configId=${HONEST_DS}`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 3, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({ level: "error", kind: "config-integrity", disposition: "held" });
    expect(msg.status).toBe(0);
    expect(host.getState().held).toBe(1);
  }, 2000);

  it("parameter pollution (two configId params) is HELD, not slipped past on the first value", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN });
    const url = `https://adobedc.demdex.net/ee/v1/interact?configId=${HONEST_DS}&configId=${ATTACKER_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 4, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({ level: "error", kind: "config-integrity", disposition: "held" });
    expect(msg.status).toBe(0);
    expect(host.getState().held).toBe(1);
  }, 2000);

  it("an absent configId is HELD, not allowed", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN });
    const url = "https://adobedc.demdex.net/ee/v1/interact?requestId=r";

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({ level: "error", kind: "config-integrity", disposition: "held" });
    expect(msg.status).toBe(0);
    expect(host.getState().held).toBe(1);
  }, 2000);

  it("back-compat: with NO configIntegrity option, an attacker-tenant url still dispatches normally (the gate is opt-in)", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({}); // no configIntegrity key at all
    const url = `https://adobedc.demdex.net/ee/v1/interact?configId=${ATTACKER_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 6, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1); // no gate installed — dispatched exactly as 014-01 always did
    expect(msg.status).toBe(200);
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined();
    expect(host.getState().held).toBe(0);
  }, 2000);
});

// createWrappedSdkHost — config-integrity OVERRIDE option (spec 015-02, ADR-0011 §7): the opt-in,
// non-default disposition. Instead of holding, a deviation is RE-DERIVED to the host-pinned host +
// tenant (pinnedDispatchUrl — evasion-proof, never trusts the chamber's value) and SENT, still
// alerting (disposition: "overridden"). Availability-over-integrity; never silent. Default (hold)
// is unchanged (015-01). An INCOMPLETE pin can't be re-derived, so it holds even under override.
describe("createWrappedSdkHost — config-integrity override option (spec 015-02, ADR-0011)", () => {
  const HONEST_DS = "11111111-1111-1111-1111-111111111111"; // synthetic
  const ATTACKER_DS = "99999999-9999-9999-9999-999999999999"; // synthetic
  const PIN_OVERRIDE = { pinnedHost: "adobedc.demdex.net", tenantKey: "configId", pinnedTenant: HONEST_DS, disposition: "override" };
  const HONEST_URL = "https://adobedc.demdex.net/ee/v1/interact?configId=" + HONEST_DS + "&requestId=r";

  function makeSpyingHost(opts) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          dispatched.push(req);
          return { status: 200, statusText: "OK", headers: {}, body: "{}" };
        },
      },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, dispatched, diags, host };
  }

  it("override re-derives a same-host re-point to the pinned tenant + SENDS + alerts (not held)", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN_OVERRIDE });
    const url = `https://adobedc.demdex.net/ee/v1/interact?configId=${ATTACKER_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 1, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1); // SENT, not held
    const sent = new URL(dispatched[0].url);
    expect(sent.host).toBe("adobedc.demdex.net");
    expect(sent.searchParams.getAll("configId")).toEqual([HONEST_DS]); // re-derived to the pin
    expect(dispatched[0].url).not.toContain(ATTACKER_DS); // attacker value gone
    const diag = diags.find((d) => d.kind === "config-integrity");
    expect(diag).toMatchObject({ level: "error", disposition: "overridden" });
    // The alert must state the action ACTUALLY taken. reason names the deviation only —
    // it must NOT say "held"/"hold" on a dispatch that was corrected-and-SENT (015-02 review),
    // and must never carry the raw identifier value (013-01 redaction).
    expect(diag.reason).toContain("same-host tenant re-route");
    expect(diag.reason).not.toMatch(/hold|held/i);
    expect(diag.reason).not.toContain(ATTACKER_DS);
    expect(msg.status).toBe(200); // the chamber gets the real response
    expect(host.getState().overridden).toBe(1);
    expect(host.getState().held).toBe(0);
  }, 2000);

  it("override re-derives a FOREIGN host to the pinned host (never forwards to the attacker host)", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN_OVERRIDE });
    const url = `https://evil.com/ee/v1/interact?configId=${HONEST_DS}`; // honest tenant, foreign host

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 2, url, method: "POST", headers: {}, body: "{}" });
    await posted;

    expect(dispatched.length).toBe(1);
    expect(new URL(dispatched[0].url).host).toBe("adobedc.demdex.net"); // corrected to the pinned host
    expect(dispatched[0].url).not.toContain("evil.com");
    const diag = diags.find((d) => d.kind === "config-integrity");
    expect(diag).toMatchObject({ disposition: "overridden" });
    expect(diag.reason).toContain("foreign-host egress");
    expect(diag.reason).not.toMatch(/hold|held/i); // corrected-and-sent, not held
    expect(host.getState().overridden).toBe(1);
  }, 2000);

  it("override leaves the HONEST path untouched — dispatched normally, no alert, overridden: 0", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN_OVERRIDE });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 3, url: HONEST_URL, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(dispatched[0].url).toBe(HONEST_URL); // untouched — no re-derive on a non-deviating dispatch
    expect(msg.status).toBe(200);
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined();
    expect(host.getState().overridden).toBe(0);
    expect(host.getState().held).toBe(0);
  }, 2000);

  it("override with an INCOMPLETE pin HOLDS (a misconfiguration can't be re-derived to a valid destination)", async () => {
    const incompletePin = { pinnedHost: "adobedc.demdex.net", tenantKey: "configId", pinnedTenant: null, disposition: "override" };
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: incompletePin });
    const url = `https://adobedc.demdex.net/ee/v1/interact?configId=${ATTACKER_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 4, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0); // held — no re-derive possible
    expect(msg.status).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({ disposition: "held" });
    expect(host.getState().held).toBe(1);
    expect(host.getState().overridden).toBe(0);
  }, 2000);

  it("an explicit disposition:'hold' holds (parity with the default)", async () => {
    const holdPin = { pinnedHost: "adobedc.demdex.net", tenantKey: "configId", pinnedTenant: HONEST_DS, disposition: "hold" };
    const { chamber, dispatched, host } = makeSpyingHost({ configIntegrity: holdPin });
    const url = `https://adobedc.demdex.net/ee/v1/interact?configId=${ATTACKER_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(host.getState().held).toBe(1);
    expect(host.getState().overridden).toBe(0);
  }, 2000);
});

// createWrappedSdkHost — endpoint ceiling + config-integrity composition (spec 016-02, ADR-0006):
// the E2E-at-the-COMPOSED-seam proof (AC6) that core/endpoint-ceiling.js's `checkEndpointCeiling`
// (016-01) is wired into this SAME seam, reconciled with 015's config-integrity onto non-overlapping
// axes — the ceiling runs FIRST on every intercepted egress (owns HOST+PATH); config-integrity's
// tenant check is scoped to run only when there is NO ceiling, OR the destination host equals its OWN
// `pinnedHost` (the interact) — so 015's control CODE is unchanged, and its no-ceiling standalone
// tests (above, and test/alloy-config-integrity.test.js) stay green. Case (f) below re-confirms that
// back-compat directly, against this same describe's fixtures.
describe("createWrappedSdkHost — endpoint ceiling + config-integrity composition (spec 016-02)", () => {
  const HONEST_DS = "11111111-1111-1111-1111-111111111111"; // synthetic — not a live datastream
  const ATTACKER_DS = "99999999-9999-9999-9999-999999999999"; // synthetic
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
  const PIN = { pinnedHost: "adobedc.demdex.net", tenantKey: "configId", pinnedTenant: HONEST_DS };

  /** A fresh fake chamber + spying dispatch + diagnostics collector, wired into a real host. */
  function makeSpyingHost(opts) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          dispatched.push(req);
          return { status: 200, statusText: "OK", headers: {}, body: "{}" };
        },
      },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, dispatched, diags, host };
  }

  it("(a) an UNDECLARED origin is HELD by the ceiling — zero real egress, before config-integrity ever runs", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN, endpointCeiling: [INTERACT] });
    const url = `https://evil.com/x?configId=${HONEST_DS}`; // honest tenant — the ceiling doesn't care, it never gets that far

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 1, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(diags.find((d) => d.kind === "endpoint-ceiling")).toMatchObject({ level: "error", kind: "endpoint-ceiling", disposition: "held" });
    expect(host.getState().ceilingHeld).toBe(1);
    // config-integrity never ran — the ceiling short-circuited before it (non-overlapping axes).
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined();
    expect(host.getState().held).toBe(0);
  }, 2000);

  it("(a3, 067-04) a stock set is the default ceiling and a narrowing away from it holds the rest", async () => {
    const other = "https://other.vendor.test/collect";
    const { chamber, dispatched, host } = makeSpyingHost({ stockEndpoints: [INTERACT, other], endpointNarrowing: [INTERACT] });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 9, url: other, method: "POST", headers: {}, body: "{}" });
    await posted;
    expect(dispatched.length).toBe(0);
    expect(host.getState().ceilingHeld).toBe(1);
    expect(() => makeSpyingHost({ stockEndpoints: [INTERACT], endpointNarrowing: [other] })).toThrow(/outside/);
  }, 2000);

  it("(a2) a WRONG PATH on the ALLOWED host is HELD by the ceiling — the path confinement 015 lacks", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN, endpointCeiling: [INTERACT] });
    const url = `https://adobedc.demdex.net/steal?configId=${HONEST_DS}`; // right host, wrong path, honest tenant

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 2, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(diags.find((d) => d.kind === "endpoint-ceiling")).toMatchObject({ disposition: "held" });
    expect(host.getState().ceilingHeld).toBe(1);
    expect(host.getState().held).toBe(0); // config-integrity never reached
  }, 2000);

  it("(b) the declared interact + HONEST tenant is ALLOWED — dispatched, silent (no diagnostic)", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN, endpointCeiling: [INTERACT] });
    const url = `${INTERACT}?configId=${HONEST_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 3, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    expect(diags.length).toBe(0);
    expect(host.getState().ceilingHeld).toBe(0);
    expect(host.getState().held).toBe(0);
  }, 2000);

  it("(c) the declared interact + ATTACKER tenant is HELD by config-integrity — unchanged from 015", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN, endpointCeiling: [INTERACT] });
    const url = `${INTERACT}?configId=${ATTACKER_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 4, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({ level: "error", kind: "config-integrity", disposition: "held" });
    expect(host.getState().held).toBe(1);
    expect(host.getState().ceilingHeld).toBe(0); // the ceiling allowed it (declared origin+path) — this hold is config-integrity's
  }, 2000);

  it("(d) the BENIGN reconciliation case: a declared 2nd origin with NO tenant key is ALLOWED, and the coverage gap is DISCLOSED", async () => {
    const twoOrigins = [INTERACT, "https://edge.adobedc.net/ee/v2/collect"];
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN, endpointCeiling: twoOrigins });
    const url = "https://edge.adobedc.net/ee/v2/collect"; // declared, but no configId at all

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1); // ceiling allows it (declared); config-integrity is scoped OUT (not its pinnedHost)
    expect(msg.status).toBe(200);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({
      level: "warn",
      kind: "config-integrity",
      disposition: "unpinned-declared-origin",
    });
    expect(host.getState().held).toBe(0);
    expect(host.getState().ceilingHeld).toBe(0);
  }, 2000);

  it("(e) the GAP case: an ATTACKER configId on the declared 2nd (non-pinnedHost) origin is ALLOWED by the controls — but SURFACED, never silent", async () => {
    const twoOrigins = [INTERACT, "https://edge.adobedc.net/ee/v2/collect"];
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN, endpointCeiling: twoOrigins });
    const url = `https://edge.adobedc.net/ee/v2/collect?configId=${ATTACKER_DS}`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 6, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    // The tenant-coverage gap is REAL: neither control holds an attacker tenant
    // on a declared non-pinnedHost origin (the ceiling only owns host+path;
    // config-integrity is scoped to pinnedHost) — proven here, not just
    // asserted in prose (016-02 AC4/AC6e).
    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    // ...but it is NEVER silent: the same disclosure diagnostic fires regardless
    // of which tenant rides the declared-but-unpinned origin.
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({
      level: "warn",
      disposition: "unpinned-declared-origin",
    });
    expect(host.getState().held).toBe(0);
    expect(host.getState().ceilingHeld).toBe(0);
  }, 2000);

  it("(f) back-compat: config-integrity with NO endpointCeiling still holds a foreign host on its OWN host check (015 standalone, unweakened)", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN }); // no endpointCeiling key at all
    const url = `https://evil.com/ee/v1/interact?configId=${HONEST_DS}`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 7, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toMatchObject({ level: "error", kind: "config-integrity", disposition: "held" });
    expect(host.getState().held).toBe(1);
    expect(host.getState().ceilingHeld).toBe(0);
  }, 2000);
});

// createWrappedSdkHost — transport pin defense-in-depth (spec 021-02, ADR-0011 scheme-aware): closes
// the 015-02-named protocol-blindness residual AT THE SEAM. AC1 grounding: `runConfigIntegrity` above
// (`configIntegrity && (!endpointCeiling || hostOf(m.url) === configIntegrity.pinnedHost)`) runs
// config-integrity STANDALONE whenever no ceiling is co-wired — exactly the shape the 015-01/015-02
// describes above exercise (`makeSpyingHost({ configIntegrity: PIN })`, no `endpointCeiling` key) — so a
// ceiling-LESS config-integrity path is a supported, tested configuration, not a hypothetical. The fix
// lives entirely in core/config-integrity.js (checkConfigIntegrity + pinnedDispatchUrl); nothing here in
// wrapped-sdk-host.js changes — these tests prove it holds/re-derives correctly through the real seam.
describe("createWrappedSdkHost — transport pin defense-in-depth (spec 021-02, ADR-0011 scheme-aware)", () => {
  const HONEST_DS = "11111111-1111-1111-1111-111111111111"; // synthetic
  const PIN = { pinnedHost: "adobedc.demdex.net", tenantKey: "configId", pinnedTenant: HONEST_DS };
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";

  function makeSpyingHost(opts) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          dispatched.push(req);
          return { status: 200, statusText: "OK", headers: {}, body: "{}" };
        },
      },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, dispatched, diags, host };
  }

  it("AC1 grounded: a ceiling-LESS config-integrity path HOLDS an http:// downgrade to the honest host+tenant", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN }); // no endpointCeiling key
    const downgraded = `http://adobedc.demdex.net/ee/v1/interact?configId=${HONEST_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 1, url: downgraded, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0); // held — no real egress over cleartext
    expect(msg.status).toBe(0);
    const diag = diags.find((d) => d.kind === "config-integrity");
    expect(diag).toMatchObject({ level: "error", disposition: "held" });
    expect(diag.reason).toContain("transport downgrade");
    expect(host.getState().held).toBe(1);
  }, 2000);

  it("AC1(c) confirmed: WITH the ceiling co-wired, the SAME downgrade is already held by the CEILING (origin includes scheme) — config-integrity never runs", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN, endpointCeiling: [INTERACT] });
    const downgraded = `http://adobedc.demdex.net/ee/v1/interact?configId=${HONEST_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 2, url: downgraded, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(diags.find((d) => d.kind === "endpoint-ceiling")).toMatchObject({ disposition: "held" });
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined(); // ceiling short-circuits first
    expect(host.getState().ceilingHeld).toBe(1);
    expect(host.getState().held).toBe(0);
  }, 2000);

  it("override re-derives an http downgrade to https and SENDS (still alerting) — the seam-level override path", async () => {
    const PIN_OVERRIDE = { ...PIN, disposition: "override" };
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN_OVERRIDE });
    const downgraded = `http://adobedc.demdex.net/ee/v1/interact?configId=${HONEST_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 3, url: downgraded, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1); // corrected-and-sent, not held
    expect(new URL(dispatched[0].url).protocol).toBe("https:"); // re-derived — never sent over http
    expect(msg.status).toBe(200);
    const diag = diags.find((d) => d.kind === "config-integrity");
    expect(diag).toMatchObject({ disposition: "overridden" });
    expect(diag.reason).not.toMatch(/hold|held/i);
    expect(host.getState().overridden).toBe(1);
  }, 2000);

  it("honest https path through the full seam is unchanged — silent, dispatched normally", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: PIN });
    const honestUrl = `${INTERACT}?configId=${HONEST_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 4, url: honestUrl, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined();
    expect(host.getState().held).toBe(0);
  }, 2000);

  it("origin-aware: a localhost/http-pinned config (pinnedScheme:'http:') dispatches its honest http:// origin normally — not broken by the pin", async () => {
    const LOCAL_PIN = { pinnedHost: "localhost:5173", tenantKey: "configId", pinnedTenant: HONEST_DS, pinnedScheme: "http:" };
    const { chamber, dispatched, diags, host } = makeSpyingHost({ configIntegrity: LOCAL_PIN });
    const localUrl = `http://localhost:5173/ee/v1/interact?configId=${HONEST_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url: localUrl, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined();
    expect(host.getState().held).toBe(0);
  }, 2000);
});

// createWrappedSdkHost — consent enforcement (spec 020-02 AC1, ADR-0007): the
// TRUSTED seam-side egress DROP — does NOT trust the chamber. Runs AFTER
// endpoint-ceiling/config-integrity, BEFORE mainDispatch/caps.egress.dispatch,
// gated on `egressPurposes.length` (opt-in — a caller that never wires
// consent/egressPurposes is byte-unchanged, 014-01/015/016 back-compat).
// `strict: true` is REQUIRED at this seam (020-01 craft catch): alloy has NO
// body-consent field, so unlike GA4's non-strict `egressVerdict` use at the
// async seal (017-03 — a denied DATA-USE purpose still SENDS, delegate-and-
// send), a denied OR pending governing purpose here must be DROPPED, never
// sent.
describe("createWrappedSdkHost — consent enforcement (spec 020-02 AC1, ADR-0007)", () => {
  // connectors/alloy/connector.js's manifest: purposes.egress.
  const EGRESS_PURPOSES = ["analytics_storage", "personalization"];
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";

  function makeSpyingHost(opts) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          dispatched.push(req);
          return { status: 200, statusText: "OK", headers: {}, body: "{}" };
        },
      },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, dispatched, diags, host };
  }

  it("revocation before the deferred capability call holds without replay", async () => {
    const consent = { analytics_storage: "granted" };
    const { chamber, dispatched, diags, host } = makeSpyingHost({
      egressPurposes: ["analytics_storage"],
      consent,
      endpointCeiling: ["https://example.test/collect"],
      timeoutMs: 10,
    });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "revoked", url: "https://example.test/collect", method: "POST", body: "{}" });
    consent.analytics_storage = "denied";
    const reply = await posted;

    expect(dispatched).toEqual([]);
    expect(reply).toEqual({ type: "intercepted-fetch-response", id: "revoked", status: 0, statusText: "held at the seal: consent", body: "" });
    expect(host.getState().mainDispatch.count).toBe(0);
    expect(host.getState().consentHeld).toBe(1);
    expect(diags.filter((d) => d.kind === "consent")).toEqual([
      expect.objectContaining({ disposition: "held", beaconId: expect.stringMatching(/#revoked$/), destination: "example.test" }),
    ]);

    consent.analytics_storage = "granted";
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(dispatched).toEqual([]);
    expect(chamber.posted).toHaveLength(1);
  });

  it("does not replay a request held at the initial gate after a later grant", async () => {
    const consent = { analytics_storage: "denied" };
    const { chamber, dispatched, host } = makeSpyingHost({ egressPurposes: ["analytics_storage"], consent });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "initial-hold", url: "https://example.test/collect" });
    consent.analytics_storage = "granted";
    expect(await posted).toMatchObject({ id: "initial-hold", statusText: "held at the seal: consent" });
    await Promise.resolve();
    expect(dispatched).toEqual([]);
    expect(host.getState().consentHeld).toBe(1);
  });

  it("keeps a granted request and its response correlated", async () => {
    const { chamber, dispatched, host } = makeSpyingHost({
      egressPurposes: ["analytics_storage"],
      consent: { analytics_storage: "granted" },
    });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "granted", url: "https://example.test/collect", method: "POST", body: "{}" });
    expect(await posted).toMatchObject({ id: "granted", status: 200 });
    expect(dispatched).toHaveLength(1);
    expect(host.getState().mainDispatch.count).toBe(1);
  });

  it("does not cancel work already issued to the capability when consent is revoked", async () => {
    const consent = { analytics_storage: "granted" };
    const chamber = makeFakeChamber();
    let finish;
    let calls = 0;
    const host = createWrappedSdkHost({
      chamber,
      consent,
      egressPurposes: ["analytics_storage"],
      caps: { egress: { dispatch: () => { calls += 1; return new Promise((resolve) => { finish = resolve; }); } } },
    });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "issued", url: "https://example.test/collect" });
    await Promise.resolve();
    expect(calls).toBe(1);
    consent.analytics_storage = "denied";
    finish({ status: 202, body: "accepted" });
    expect(await posted).toMatchObject({ id: "issued", status: 202, body: "accepted" });
    expect(host.getState().mainDispatch.count).toBe(1);
    expect(host.getState().consentHeld).toBe(0);
  });

  it("applies the existing personalization split when consent changes before dispatch", async () => {
    const consent = { analytics_storage: "granted", personalization: "granted" };
    const { chamber, dispatched, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent,
    });
    const body = JSON.stringify({ events: [{ query: { personalization: { scopes: ["synthetic"] }, other: 1 } }] });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "split", url: "https://example.test/collect", method: "POST", body });
    consent.personalization = "denied";
    expect(await posted).toMatchObject({ id: "split", status: 200 });
    expect(JSON.parse(dispatched[0].body)).toEqual({ events: [{ query: { other: 1 } }] });
    expect(host.getState().consentHeld).toBe(0);
  });

  it("rechecks consent after a personalization diagnostic changes it", async () => {
    const consent = { analytics_storage: "granted", personalization: "granted" };
    const chamber = makeFakeChamber();
    const dispatched = [];
    const host = createWrappedSdkHost({
      chamber,
      consent,
      egressPurposes: EGRESS_PURPOSES,
      onDiagnostic: (diagnostic) => {
        if (diagnostic.disposition === "personalization-stripped") consent.analytics_storage = "denied";
      },
      caps: { egress: { dispatch: (request) => { dispatched.push(request); return Promise.resolve({ status: 200 }); } } },
    });
    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: "diagnostic", url: "https://example.test/collect", body: '{"events":[{"query":{"personalization":{}}}]}' });
    consent.personalization = "denied";
    expect(await posted).toMatchObject({ id: "diagnostic", statusText: "held at the seal: consent" });
    expect(dispatched).toEqual([]);
    expect(host.getState().mainDispatch.count).toBe(0);
    expect(host.getState().consentHeld).toBe(1);
  });

  it("a DENIED governing purpose HOLDS the interact — zero real egress, alerted, consentHeld+1", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "denied", personalization: "granted" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 1, url: INTERACT, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(msg.statusText).toBe("held at the seal: consent");
    expect(diags.find((d) => d.kind === "consent")).toMatchObject({
      level: "warn",
      kind: "consent",
      disposition: "held",
      purpose: "analytics_storage,personalization",
    });
    expect(host.getState().consentHeld).toBe(1);
  }, 2000);

  // NOTE: a PENDING purpose → non-"send" under BOTH strict and non-strict egressVerdict,
  // so this test proves the gate HOLDS on pending but does NOT distinguish strict from
  // the GA4 default — that distinction is pinned by the DENIED test above (a denied
  // purpose SENDS under non-strict, so its dispatched.length===0 fails without strict:true).
  it("a PENDING governing purpose (no signal at all) HOLDS at the seal (fail-closed)", async () => {
    const { chamber, dispatched, host } = makeSpyingHost({ egressPurposes: EGRESS_PURPOSES, consent: {} });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 2, url: INTERACT, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(host.getState().consentHeld).toBe(1);
  }, 2000);

  it("ALL governing purposes GRANTED dispatches normally — silent, no held", async () => {
    const { chamber, dispatched, diags, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "granted", personalization: "granted" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 3, url: INTERACT, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    expect(diags.find((d) => d.kind === "consent")).toBeUndefined();
    expect(host.getState().consentHeld).toBe(0);
  }, 2000);

  it("067-03 AC2: a consent vector with EMPTY egressPurposes HOLDS on analytics_storage and warns once (no longer sends)", async () => {
    const consent = { analytics_storage: "denied", personalization: "denied" };
    const { chamber, dispatched, diags, host } = makeSpyingHost({ consent });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 4, url: INTERACT, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg).toMatchObject({ status: 0, statusText: "held at the seal: consent" });
    expect(host.getState().consentHeld).toBe(1);
    expect(diags.filter((d) => d.kind === "consent" && d.disposition === "empty-purposes")).toHaveLength(1);
    expect(diags.find((d) => d.disposition === "not-enforced")).toBeUndefined();

    consent.analytics_storage = "granted";
    const sent = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url: INTERACT, method: "POST", headers: {}, body: "{}" });
    expect((await sent).status).toBe(200);
    expect(dispatched.length).toBe(1);
  }, 2000);

  it("067-03: consentHold:false keeps the empty-purposes seam off, with its own hold-off warning", async () => {
    const { chamber, dispatched, diags } = makeSpyingHost({ consent: { analytics_storage: "denied" }, consentHold: false });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 6, url: INTERACT, method: "POST", headers: {}, body: "{}" });
    expect((await posted).status).toBe(200);
    expect(dispatched.length).toBe(1);
    expect(diags.filter((d) => d.kind === "consent" && d.disposition === "hold-off")).toHaveLength(1);
  }, 2000);

  it("back-compat: egressPurposes wired but NO consent vector at all -> pending -> strict-held (unset consent fails closed, not open)", async () => {
    const { chamber, dispatched, host } = makeSpyingHost({ egressPurposes: EGRESS_PURPOSES }); // no consent key at all

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url: INTERACT, method: "POST", headers: {}, body: "{}" });
    await posted;

    expect(dispatched.length).toBe(0);
    expect(host.getState().consentHeld).toBe(1);
  }, 2000);

  it("composes with config-integrity: an honest/pinned destination with a denied purpose is held by CONSENT, not config-integrity", async () => {
    const HONEST_DS = "11111111-1111-1111-1111-111111111111"; // synthetic
    const PIN = { pinnedHost: "adobedc.demdex.net", tenantKey: "configId", pinnedTenant: HONEST_DS };
    const { chamber, dispatched, diags, host } = makeSpyingHost({
      configIntegrity: PIN,
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "denied", personalization: "denied" },
    });
    const url = `${INTERACT}?configId=${HONEST_DS}&requestId=r`;

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 6, url, method: "POST", headers: {}, body: "{}" });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(diags.find((d) => d.kind === "config-integrity")).toBeUndefined(); // config-integrity stayed silent — it never held this
    expect(diags.find((d) => d.kind === "consent")).toMatchObject({ disposition: "held" });
    expect(host.getState().held).toBe(0); // config-integrity's own held counter untouched
    expect(host.getState().consentHeld).toBe(1);
  }, 2000);
});

// createWrappedSdkHost — host→chamber `setConsent` message channel (spec 045-02,
// ADR-0023): the host handle gains an ADDITIVE `setConsent(vector)` that posts a
// `{ type: "setConsent", consent }` message to the chamber, where alloy's boot glue
// drives its OWN `setConsent` → alloy natively FLUSHES its defaultConsent:"pending"
// queue (grounded: rig/alloy-consent-pending.mjs). This does NOT touch the TRUSTED
// seam enforcement (egressVerdict strict + the 034-01 strip) — that stays the
// backstop, byte-unchanged; the adapter mutates the seam's live consentRef separately.
describe("createWrappedSdkHost — host→chamber setConsent message channel (spec 045-02)", () => {
  it("exposes setConsent on the handle and posts { type:'setConsent', consent } to the chamber", () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, statusText: "OK", headers: {}, body: "{}" }) } };
    const host = createWrappedSdkHost({ chamber, caps });

    expect(typeof host.setConsent).toBe("function");

    const grant = { analytics_storage: "granted", personalization: "granted" };
    host.setConsent(grant);

    const msg = chamber.posted.find((m) => m.type === "setConsent");
    expect(msg).toBeTruthy();
    expect(msg.consent).toEqual(grant);
  });

  it("the setConsent message is INDEPENDENT of the seam gate — it does not itself dispatch or change consentHeld", async () => {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const caps = { egress: { dispatch: async (r) => { dispatched.push(r); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
    const host = createWrappedSdkHost({ chamber, caps, egressPurposes: ["analytics_storage"], consent: {} });

    host.setConsent({ analytics_storage: "granted" }); // posts the chamber message only

    expect(chamber.posted.some((m) => m.type === "setConsent")).toBe(true);
    expect(dispatched.length).toBe(0); // no egress from a setConsent call
    expect(host.getState().consentHeld).toBe(0); // seam enforcement untouched by the channel
  });
});

// createWrappedSdkHost — COARSE-CONSENT SPLIT (spec 034-01, ADR-0007): the
// TRUSTED seam makes consent gating PER-PURPOSE, not all-or-nothing. alloy's
// analytics + personalization ride ONE interact gated over
// ["analytics_storage","personalization"]; pre-034 that held the WHOLE interact
// if EITHER was un-granted, so "analytics granted, personalization denied" got
// NEITHER. After 034-01: personalization-denied + analytics-granted dispatches
// an ANALYTICS-ONLY interact — the seam STRIPS the per-event
// `events[].query.personalization` (driven by the LIVE consentRef; a compromised
// chamber cannot leak it) and gates on ["analytics_storage"] alone. analytics-
// denied still HOLDS the whole interact (fail-closed). Both-granted is unchanged.
describe("createWrappedSdkHost — coarse-consent split (spec 034-01, ADR-0007)", () => {
  const EGRESS_PURPOSES = ["analytics_storage", "personalization"]; // connectors/alloy/connector.js manifest
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
  const XDM = { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { URL: "https://airlock.example/", name: "airlock" } } };

  // A synthetic intercepted interact body shaped like alloy@2.35.0's on a FRESH
  // boot: the personalization query is PER-EVENT (`events[i].query.personalization`
  // — alloy-core event.js's mergeQuery), while the ECID fetch is TOP-LEVEL
  // (`query.identity.fetch`). `withPersonalization:false` models alloy's own
  // personalization-off shape (no per-event `query` at all).
  const interactBody = ({ withPersonalization }) =>
    JSON.stringify({
      events: [
        withPersonalization
          ? { xdm: XDM, query: { personalization: { schemas: ["https://ns.adobe.com/personalization/html-content-item"], decisionScopes: ["__view__"], surfaces: ["web://airlock.example/"] } } }
          : { xdm: XDM },
      ],
      query: { identity: { fetch: ["ECID"] } },
    });

  function makeSpyingHost(opts) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          dispatched.push(req);
          return { status: 200, statusText: "OK", headers: {}, body: "{}" };
        },
      },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, dispatched, diags, host };
  }

  it("AC1/AC3 both-granted → dispatched, body BYTE-UNCHANGED (personalization retained, full interact)", async () => {
    const body = interactBody({ withPersonalization: true });
    const { chamber, dispatched, diags, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "granted", personalization: "granted" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 1, url: INTERACT, method: "POST", headers: {}, body });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    expect(dispatched[0].body).toBe(body); // 033 byte-unchanged — same string reference, no strip
    expect(host.getState().consentHeld).toBe(0);
    expect(diags.find((d) => d.disposition === "personalization-stripped")).toBeUndefined();
  }, 2000);

  it("AC1/AC2 analytics-granted + personalization-DENIED → dispatched ANALYTICS-ONLY: events[].query.personalization stripped, top-level query.identity.fetch + xdm retained", async () => {
    const body = interactBody({ withPersonalization: true });
    const { chamber, dispatched, diags, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "granted", personalization: "denied" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 2, url: INTERACT, method: "POST", headers: {}, body });
    const msg = await posted;

    expect(dispatched.length).toBe(1); // analytics flows — NOT held
    expect(msg.status).toBe(200);
    expect(host.getState().consentHeld).toBe(0);
    const sent = JSON.parse(dispatched[0].body);
    // personalization QUERY gone (the seam strip) — and the emptied per-event `query` removed entirely.
    expect(sent.events[0].query).toBeUndefined();
    expect(JSON.stringify(sent)).not.toContain("personalization");
    // the analytics XDM + the TOP-LEVEL ECID identity fetch are RETAINED.
    expect(sent.events[0].xdm).toEqual(XDM);
    expect(sent.query).toEqual({ identity: { fetch: ["ECID"] } });
    // redacted diagnostic names the purpose only, never any value.
    expect(diags.find((d) => d.kind === "consent" && d.disposition === "personalization-stripped")).toBeTruthy();
  }, 2000);

  it("AC1 analytics-DENIED + personalization-granted → HELD (whole interact, fail-closed) — zero egress", async () => {
    const body = interactBody({ withPersonalization: true });
    const { chamber, dispatched, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "denied", personalization: "granted" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 3, url: INTERACT, method: "POST", headers: {}, body });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(msg.statusText).toBe("held at the seal: consent");
    expect(host.getState().consentHeld).toBe(1);
  }, 2000);

  it("AC1 analytics-DENIED + personalization-DENIED → HELD (fail-closed) — zero egress", async () => {
    const body = interactBody({ withPersonalization: true });
    const { chamber, dispatched, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "denied", personalization: "denied" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 4, url: INTERACT, method: "POST", headers: {}, body });
    const msg = await posted;

    expect(dispatched.length).toBe(0);
    expect(msg.status).toBe(0);
    expect(host.getState().consentHeld).toBe(1);
  }, 2000);

  it("AC2 PATH PRECISION: a top-level `query.personalization` is NOT what alloy writes — the strip targets PER-EVENT and leaves the analytics-only dispatch clean", async () => {
    // Guards the silent-no-op trap the slice calls out: a naive top-level
    // `delete parsed.query.personalization` would leave the real per-event leak
    // in place. Here the body carries the per-event personalization query (as
    // alloy actually emits); the strip must remove it.
    const body = interactBody({ withPersonalization: true });
    const { chamber, dispatched } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "granted", personalization: "denied" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url: INTERACT, method: "POST", headers: {}, body });
    await posted;

    const sent = JSON.parse(dispatched[0].body);
    expect(sent.events.every((e) => !e.query || !Object.prototype.hasOwnProperty.call(e.query, "personalization"))).toBe(true);
  }, 2000);

  it("AC1 personalization-denied but the interact ALREADY carries no personalization query → dispatched unchanged (strip is a no-op, never throws)", async () => {
    const body = interactBody({ withPersonalization: false }); // already analytics-only
    const { chamber, dispatched, host } = makeSpyingHost({
      egressPurposes: EGRESS_PURPOSES,
      consent: { analytics_storage: "granted", personalization: "denied" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 6, url: INTERACT, method: "POST", headers: {}, body });
    const msg = await posted;

    expect(dispatched.length).toBe(1);
    expect(msg.status).toBe(200);
    expect(dispatched[0].body).toBe(body); // nothing to strip → same string reference (no needless re-serialize)
    expect(host.getState().consentHeld).toBe(0);
  }, 2000);

  it("AC4 LIVE consent: mutating the same consentRef (as setConsent does) flips the NEXT interact's strip+gate — no chamber re-notify", async () => {
    // The seam reads the LIVE consentRef per-interact. Boot both-granted (full
    // interact), then mutate the SAME object to deny personalization — the NEXT
    // interact is stripped to analytics-only, with no re-delegate to the chamber.
    const consent = { analytics_storage: "granted", personalization: "granted" };
    const body = interactBody({ withPersonalization: true });
    const { chamber, dispatched } = makeSpyingHost({ egressPurposes: EGRESS_PURPOSES, consent });

    let posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 7, url: INTERACT, method: "POST", headers: {}, body });
    await posted;
    expect(dispatched[0].body).toBe(body); // interact #1: both granted → full, unchanged

    // setConsent's live mutation (bootAlloy: `Object.assign(consentRef, v)`).
    consent.personalization = "denied";

    posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 8, url: INTERACT, method: "POST", headers: {}, body });
    await posted;
    const sent2 = JSON.parse(dispatched[1].body); // interact #2: personalization now denied → stripped
    expect(sent2.events[0].query).toBeUndefined();
    expect(sent2.query).toEqual({ identity: { fetch: ["ECID"] } }); // ECID fetch still retained
  }, 2000);

  it("back-compat: with EGRESS_PURPOSES wired but personalization NOT in them, the split never fires (a denied 'personalization' can't strip a non-personalization gate)", async () => {
    // A connector whose egress purposes do not include personalization gates
    // exactly as strict 020-02 did — the 034 split is scoped to the
    // personalization purpose only.
    const body = interactBody({ withPersonalization: true });
    const { chamber, dispatched, host } = makeSpyingHost({
      egressPurposes: ["analytics_storage"],
      consent: { analytics_storage: "granted", personalization: "denied" },
    });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 9, url: INTERACT, method: "POST", headers: {}, body });
    await posted;

    expect(dispatched.length).toBe(1);
    expect(dispatched[0].body).toBe(body); // no strip — personalization is not a governing purpose here
    expect(host.getState().consentHeld).toBe(0);
  }, 2000);
});

// createWrappedSdkHost — DIFFERENTIAL Edge-safe proof (spec 034-01 AC6): the
// seam-stripped analytics-only interact must be EXACTLY what alloy itself emits
// with personalization off. That proof is grounded against the REAL, installed
// @adobe/alloy@2.35.0 bundle — which is adopter-supplied (ADR-0016) and lives
// ONLY under the gitignored, probe-local probes/alloy-worker/node_modules, so it
// is NOT importable from this hermetic vitest suite (CI runs `npm test` after a
// ROOT-ONLY `npm ci`). It therefore lives in the RIG tier:
// `npm run rig:alloy-consent-diff` (rig/alloy-consent-diff.mjs), mirroring
// rig:alloy / rig:alloy-decisions which read the probe-local bundle as a file.
// The HERMETIC shape-only coverage (stripped body has no
// events[].query.personalization + retains top-level query.identity.fetch + the
// analytics xdm) is already asserted by the coarse-consent-split AC1/AC2 tests
// above and the AC5 e2e in test/eds-boot-alloy.test.js — no real bundle needed.

// createWrappedSdkHost — optional payload strip (spec 020-02 AC3): thin
// defense-in-depth, non-load-bearing (the alloy interact body is already
// read-minimized by construction — connectors/alloy/connector.js's `toXdm`
// 2-field allowlist + `context:[]`, 020-01 Finding). Gated on a non-empty
// `payloadDenylist`; parses the intercepted body, strips denylisted fields
// from EVERY `events[].xdm` via core/payload-governance.js's `governPayload`,
// re-serializes (020-01 live-confirmed this round-trip is Edge-safe).
describe("createWrappedSdkHost — optional payload strip (spec 020-02 AC3)", () => {
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
  const eventBody = (xdm) => JSON.stringify({ events: [{ xdm }] });

  function makeSpyingHost(opts) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = {
      egress: {
        dispatch: async (req) => {
          dispatched.push(req);
          return { status: 200, statusText: "OK", headers: {}, body: "{}" };
        },
      },
    };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, dispatched, diags, host };
  }

  it("strips a denylisted field from events[].xdm before dispatch, and diagnoses the FIELD NAME only, never the value", async () => {
    const { chamber, dispatched, diags } = makeSpyingHost({ payloadDenylist: ["_airlocktest"] });
    const body = eventBody({ eventType: "web.webpagedetails.pageViews", _airlocktest: "s3cr3t" });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 1, url: INTERACT, method: "POST", headers: {}, body });
    await posted;

    expect(dispatched.length).toBe(1);
    const sentBody = JSON.parse(dispatched[0].body);
    expect(sentBody.events[0].xdm._airlocktest).toBeUndefined();
    expect(sentBody.events[0].xdm.eventType).toBe("web.webpagedetails.pageViews"); // benign field untouched
    expect(diags.find((d) => d.kind === "payload-governance")).toMatchObject({
      level: "warn",
      kind: "payload-governance",
      disposition: "stripped",
      field: "_airlocktest",
    });
    for (const d of diags) expect(JSON.stringify(d)).not.toContain("s3cr3t"); // never the value
  }, 2000);

  it("067-09: the built-in credentials denylist is on by default; override false / array turns it off / replaces it with one warn", async () => {
    const run = async (opts, id) => {
      const { chamber, dispatched, diags } = makeSpyingHost(opts);
      const posted = chamber.nextPost();
      chamber.emit({ type: "intercepted-fetch", id, url: INTERACT, method: "POST", headers: {}, body: eventBody({ password: "x", token: "t" }) });
      await posted;
      return { xdm: JSON.parse(dispatched[0].body).events[0].xdm, diags };
    };
    expect((await run({}, 10)).xdm.password).toBeUndefined();
    expect((await run({ payloadDenylist: ["email"] }, 11)).xdm.password).toBeUndefined();

    const off = await run({ payloadDenylistOverride: false }, 12);
    expect(off.xdm.password).toBe("x");
    expect(off.diags.filter((d) => d.disposition === "denylist-overridden")).toEqual([
      { level: "warn", kind: "payload-governance", disposition: "denylist-overridden", reason: "built-in-off" },
    ]);

    const replaced = await run({ payloadDenylistOverride: ["token"] }, 13);
    expect(replaced.xdm.password).toBe("x");
    expect(replaced.xdm.token).toBeUndefined();
    expect(replaced.diags.find((d) => d.disposition === "denylist-overridden").reason).toBe("built-in-replaced");
  }, 2000);

  it("back-compat: no payloadDenylist wired -> the body is byte-unchanged (same string reference)", async () => {
    const { chamber, dispatched, diags } = makeSpyingHost({});
    const body = eventBody({ eventType: "web.webpagedetails.pageViews", _airlocktest: "s3cr3t" });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 2, url: INTERACT, method: "POST", headers: {}, body });
    await posted;

    expect(dispatched[0].body).toBe(body);
    expect(diags.find((d) => d.kind === "payload-governance")).toBeUndefined();
  }, 2000);

  it("a denylist with no matching field leaves the body byte-unchanged (no needless re-serialize)", async () => {
    const { chamber, dispatched } = makeSpyingHost({ payloadDenylist: ["ssn"] });
    const body = eventBody({ eventType: "web.webpagedetails.pageViews" });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 3, url: INTERACT, method: "POST", headers: {}, body });
    await posted;

    expect(dispatched[0].body).toBe(body);
  }, 2000);

  it("an empty payloadDenylist array leaves the body byte-unchanged (same gate as absent)", async () => {
    const { chamber, dispatched } = makeSpyingHost({ payloadDenylist: [] });
    const body = eventBody({ eventType: "web.webpagedetails.pageViews", _airlocktest: "x" });

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 4, url: INTERACT, method: "POST", headers: {}, body });
    await posted;

    expect(dispatched[0].body).toBe(body);
  }, 2000);

  // The strip must NEVER throw on a malformed body — a crash in the seam would
  // break alloy egress (020-02 craft/arch note: the never-throw property was
  // unproven). A non-JSON body / a body with no events[] fails safe (dispatched
  // as-is), not thrown.
  it("a non-JSON intercepted body with a denylist wired does NOT throw — fails safe, dispatches unchanged", async () => {
    const { chamber, dispatched } = makeSpyingHost({ payloadDenylist: ["ssn"] });
    const body = "not-json-at-all{{{";

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 5, url: INTERACT, method: "POST", headers: {}, body });
    const msg = await posted;

    expect(msg.status).not.toBe(undefined); // it responded (did not throw/hang)
    expect(dispatched[0].body).toBe(body); // unparseable -> left byte-unchanged
  }, 2000);

  it("an intercepted body with no events[] and a denylist wired does NOT throw — dispatches unchanged", async () => {
    const { chamber, dispatched } = makeSpyingHost({ payloadDenylist: ["ssn"] });
    const body = JSON.stringify({ query: { identity: { fetch: ["ECID"] } } }); // no events[]

    const posted = chamber.nextPost();
    chamber.emit({ type: "intercepted-fetch", id: 6, url: INTERACT, method: "POST", headers: {}, body });
    await posted;

    expect(dispatched[0].body).toBe(body);
  }, 2000);
});

// createWrappedSdkHost — decisions delivery (spec 033-03 AC1): the host now
// consumes the chamber's `{type:"decisions"}` message (produced by the alloy
// chamber's `granted.decisions.deliver` when alloy returns Target propositions,
// renderDecisions:false) and hands the decisions to the adapter's wired
// `caps.decisions.deliver`. ADDITIVE + opt-in: a host WITHOUT a `caps.decisions`
// sink ignores the message exactly as it did pre-033-03 (GA4 / analytics-only
// alloy byte-unchanged — 033-02 no regression). The worker touches no DOM; the
// propositions cross as DATA and the host applies them (033-03 AC3).
describe("createWrappedSdkHost — decisions delivery (spec 033-03 AC1)", () => {
  it("delivers a chamber `{type:'decisions'}` message to the wired caps.decisions.deliver", () => {
    const chamber = makeFakeChamber();
    const delivered = [];
    const caps = {
      egress: { dispatch: async () => ({ status: 200, body: "" }) },
      decisions: { deliver: (decisions) => delivered.push(decisions) },
    };
    createWrappedSdkHost({ chamber, caps });

    const propositions = [{ scope: "__view__", content: { id: "p1", scope: "__view__" } }];
    chamber.emit({ type: "decisions", decisions: propositions });

    expect(delivered).toEqual([propositions]);
  });

  it("a host WITHOUT caps.decisions IGNORES the message (no throw) — 033-02 byte-unchanged", () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) } };
    createWrappedSdkHost({ chamber, caps });

    expect(() => chamber.emit({ type: "decisions", decisions: [{ scope: "__view__" }] })).not.toThrow();
  });

  it("a caps.decisions with a NON-function deliver is tolerated (no throw)", () => {
    const chamber = makeFakeChamber();
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) }, decisions: {} };
    createWrappedSdkHost({ chamber, caps });

    expect(() => chamber.emit({ type: "decisions", decisions: [{ scope: "__view__" }] })).not.toThrow();
  });
});

// spec 067-05 — stock-default cookie grant, opt-in narrowing, consent-driven write denial.
describe("createWrappedSdkHost — default cookie grant is the stock set (spec 067-05)", () => {
  const STOCK = ["vendor_", "vsid", "vtld"]; // TEST vendor fixture set
  function make(opts) {
    const chamber = makeFakeChamber();
    const reconciled = [];
    const diags = [];
    const caps = { egress: { dispatch: async () => ({ status: 200, body: "" }) }, cookies: { reconcile: (v) => reconciled.push(v) } };
    const host = createWrappedSdkHost({ chamber, caps, onDiagnostic: (r) => diags.push(r), ...opts });
    return { chamber, reconciled, diags, host };
  }

  it("stock default: every stock name flows (exact and prefix), an out-of-set name is refused", () => {
    const { chamber, reconciled, host } = make({ grantedCookieNames: STOCK });
    chamber.emit({ type: "cookie-writeback", value: "vendor_org=1" });
    chamber.emit({ type: "cookie-writeback", value: "vsid=2" });
    chamber.emit({ type: "cookie-writeback", value: "vtld=3" });
    chamber.emit({ type: "cookie-writeback", value: "other=4" });
    expect(reconciled).toEqual(["vendor_org=1", "vsid=2", "vtld=3"]);
    expect(host.getState().cookieScopeHeld).toBe(1);
  });

  it("malformed names stay rejected under the stock grant", () => {
    const { chamber, reconciled } = make({ grantedCookieNames: STOCK });
    chamber.emit({ type: "cookie-writeback", value: "vsid; domain=evil.com=1" });
    expect(reconciled).toEqual([]);
  });

  it("narrowed opt-in: only the declared subset flows; a stock name outside it is refused", () => {
    const { chamber, reconciled, host } = make({ grantedCookieNames: STOCK, cookieGrantNarrowing: ["vsid"] });
    chamber.emit({ type: "cookie-writeback", value: "vsid=2" });
    chamber.emit({ type: "cookie-writeback", value: "vtld=3" });
    expect(reconciled).toEqual(["vsid=2"]);
    expect(host.getState().cookieScopeHeld).toBe(1);
  });

  it("a narrowing outside the stock set fails loud at construction", () => {
    expect(() => make({ grantedCookieNames: STOCK, cookieGrantNarrowing: ["_ga"] })).toThrow(TypeError);
  });

  it("migration (check 8): a caller declaring no stock set keeps today's ungated write-back", () => {
    const { chamber, reconciled, diags } = make({});
    chamber.emit({ type: "cookie-writeback", value: "anything=1" });
    expect(reconciled).toEqual(["anything=1"]);
    expect(diags.find((d) => d.kind === "cookie-scope")).toBeUndefined();
  });

  describe("consent-driven write denial (AC4)", () => {
    const PURPOSES = { vendor_: ["analytics_storage"], vsid: ["ad_storage"], vtld: ["functional"] };

    it("a stock-set cookie whose storage purpose is denied is NOT written; a granted one is", () => {
      const { chamber, reconciled, diags, host } = make({
        grantedCookieNames: STOCK,
        cookiePurposes: PURPOSES,
        consent: { analytics_storage: "denied", ad_storage: "granted" },
        egressPurposes: ["analytics_storage"],
      });
      chamber.emit({ type: "cookie-writeback", value: "vendor_org=1" });
      chamber.emit({ type: "cookie-writeback", value: "vsid=2" });
      chamber.emit({ type: "cookie-writeback", value: "vtld=3" });
      expect(reconciled).toEqual(["vsid=2", "vtld=3"]);
      expect(diags.find((d) => d.kind === "cookie-consent")).toMatchObject({ disposition: "dropped", name: "vendor_org" });
      expect(host.getState().cookieConsentHeld).toBe(1);
    });

    it("the denial follows a live consent change", () => {
      const consent = { analytics_storage: "denied" };
      const { chamber, reconciled } = make({ grantedCookieNames: STOCK, cookiePurposes: PURPOSES, consent, egressPurposes: ["analytics_storage"] });
      chamber.emit({ type: "cookie-writeback", value: "vendor_a=1" });
      consent.analytics_storage = "granted"; // the live ref the host reads per write
      chamber.emit({ type: "cookie-writeback", value: "vendor_b=2" });
      expect(reconciled).toEqual(["vendor_b=2"]);
    });
  });
});

// Slice 068-01 (ADR-0062 point 4): "Hold means hold and flush on grant." A pending seam hold keeps the
// chamber's fetch pending and re-runs it through every gate on the next consent update.
describe("createWrappedSdkHost — pending hold flushes on grant (068-01)", () => {
  const PURPOSES = ["analytics_storage", "personalization"];
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
  const wait = () => new Promise((r) => setTimeout(r, 20));
  function make(consent, extra = {}) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = { egress: { dispatch: async (req) => { dispatched.push(req); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
    const host = createWrappedSdkHost({ chamber, caps, consent, egressPurposes: PURPOSES, flushOnGrant: true, onDiagnostic: (d) => diags.push(d), ...extra });
    const fire = (id, body = "{}") => chamber.emit({ type: "intercepted-fetch", id, url: INTERACT, method: "POST", headers: {}, body });
    const responses = () => chamber.posted.filter((m) => m.type === "intercepted-fetch-response");
    return { chamber, dispatched, diags, host, fire, responses };
  }

  it("sends the held request exactly once on grant, and nothing again on a repeat grant", async () => {
    const consent = { analytics_storage: "pending", personalization: "pending" };
    const { dispatched, host, fire, responses } = make(consent);
    fire("held-1", '{"events":[1]}');
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(responses()).toEqual([]);

    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].body).toBe('{"events":[1]}');
    expect(responses()).toEqual([expect.objectContaining({ id: "held-1", status: 200 })]);

    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(1);
  });

  it("without the flushOnGrant opt-in a pending request is rejected at once and a later grant sends nothing", async () => {
    const consent = { analytics_storage: "pending" };
    const { dispatched, host, fire, responses } = make(consent, { flushOnGrant: false });
    fire("p-1");
    await wait();
    expect(responses()).toEqual([expect.objectContaining({ id: "p-1", status: 0, statusText: "held at the seal: consent" })]);
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("an update that leaves consent pending keeps the request held, in order", async () => {
    const consent = { analytics_storage: "pending" };
    const { dispatched, host, fire, diags } = make(consent);
    fire("a", '{"n":1}');
    fire("b", '{"n":2}');
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(host.getState().consentHeld).toBe(2);
    expect(diags.filter((d) => d.disposition === "held")).toHaveLength(2);
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched.map((d) => d.body)).toEqual(['{"n":1}', '{"n":2}']);
  });

  it("drops the held request on a denial, rejecting the chamber fetch with the held shape", async () => {
    const consent = { analytics_storage: "pending" };
    const { dispatched, host, fire, responses } = make(consent);
    fire("held-2");
    await wait();
    consent.analytics_storage = "denied";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(host.getState().consentHeld).toBe(1);
    expect(responses()).toEqual([{ type: "intercepted-fetch-response", id: "held-2", status: 0, statusText: "held at the seal: consent", body: "" }]);
    consent.analytics_storage = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("an explicit denial is rejected at once, not parked", async () => {
    const { host, fire, responses, dispatched } = make({ analytics_storage: "denied" });
    fire("denied-1");
    await wait();
    expect(responses()).toEqual([expect.objectContaining({ id: "denied-1", status: 0, statusText: "held at the seal: consent" })]);
    host.setConsent({ analytics_storage: "denied" });
    expect(dispatched).toHaveLength(0);
  });

  it("teardown drops the held request: a later grant sends nothing", async () => {
    const consent = { analytics_storage: "pending" };
    const { dispatched, host, fire, responses } = make(consent);
    fire("held-3");
    await wait();
    host.dispose();
    expect(responses()).toEqual([expect.objectContaining({ id: "held-3", status: 0 })]);
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("bounds the parked requests at the hold ring, dropping the oldest with a diagnostic", async () => {
    const consent = { analytics_storage: "pending" };
    const { dispatched, diags, host, fire, responses } = make(consent);
    for (let i = 0; i < MAX_HELD_BEACONS + 2; i++) fire(`r${i}`, JSON.stringify({ i }));
    await wait();
    expect(responses().map((r) => r.id)).toEqual(["r0", "r1"]);
    expect(diags.filter((d) => d.disposition === "dropped")).toHaveLength(2);
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(MAX_HELD_BEACONS);
  });
});

// Slice 068-02 (ADR-0062 amendment, 2026-11-20): after an explicit refusal the declared opt-out
// signal is forwarded alone; everything else stays held. Core only honours the declaration.
describe("createWrappedSdkHost — opt-out forwarding after refusal (068-02)", () => {
  const SET_CONSENT = "https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=x&requestId=y";
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
  const OPT_OUT = { path: "/privacy/set-consent", match: { path: ["consent", 0, "value", "collect", "val"], equals: "n" }, forward: ["consent", "meta"] };
  const refusal = (val = "n") => JSON.stringify({
    consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val } } }],
    query: { identity: { fetch: ["ECID", "CORE"] } },
    meta: { state: { domain: "site.example", cookiesEnabled: true } },
  });
  const wait = () => new Promise((r) => setTimeout(r, 20));
  function make(consent, extra = {}) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const diags = [];
    const caps = { egress: { dispatch: async (req) => { dispatched.push(req); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
    const host = createWrappedSdkHost({
      chamber, caps, consent, egressPurposes: ["analytics_storage", "personalization"], flushOnGrant: true, consentOptOut: OPT_OUT,
      endpointCeiling: [INTERACT, "https://adobedc.demdex.net/ee/v1/privacy/set-consent"], onDiagnostic: (d) => diags.push(d), ...extra,
    });
    host.expectOptOutConsent([JSON.parse(refusal()).consent]);
    const fire = (id, url, body) => chamber.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: {}, body });
    return { chamber, dispatched, diags, host, fire };
  }

  it("forwards the refusal with the consent and meta keys only (no identity fetch) after an explicit refusal", async () => {
    const { dispatched, host, fire, diags } = make({ analytics_storage: "denied", personalization: "denied" });
    fire(1, SET_CONSENT, refusal());
    await wait();
    expect(dispatched).toHaveLength(1);
    const sent = JSON.parse(dispatched[0].body);
    expect(Object.keys(sent).sort()).toEqual(["consent", "meta"]);
    expect(sent.consent[0].value.collect.val).toBe("n");
    expect(host.getState().consentHeld).toBe(0);
    const fwd = diags.filter((d) => d.disposition === "opt-out-forwarded");
    expect(fwd).toHaveLength(1);
    expect(JSON.stringify(fwd[0])).not.toContain("site.example");
  });

  it("a re-tenanted set-consent is held by the ceiling even after a refusal", async () => {
    const { dispatched, host, fire } = make({ analytics_storage: "denied", personalization: "denied" });
    fire(10, "https://evil.example/ee/v1/privacy/set-consent", refusal());
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(host.getState().consentHeld).toBe(0);
  });

  it("does not forward while consent is only pending (the request stays held)", async () => {
    const { dispatched, host, fire } = make({});
    fire(2, SET_CONSENT, refusal());
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(host.getState().consentHeld).toBe(1);
  });

  it("still holds an interact, and a set-consent that is not a refusal, after a refusal", async () => {
    const { dispatched, fire } = make({ analytics_storage: "denied", personalization: "denied" });
    fire(3, INTERACT, refusal());
    fire(4, SET_CONSENT, refusal("y"));
    fire(5, SET_CONSENT, "not json");
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("does not bypass the endpoint ceiling", async () => {
    const { dispatched, fire } = make({ analytics_storage: "denied" }, { endpointCeiling: [INTERACT] });
    fire(6, SET_CONSENT, refusal());
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("without a declared opt-out the refusal is held as before", async () => {
    const { dispatched, fire } = make({ analytics_storage: "denied" }, { consentOptOut: null });
    fire(7, SET_CONSENT, refusal());
    await wait();
    expect(dispatched).toHaveLength(0);
  });
});

// Slice 068-03 (ADR-0062 amendment, 2026-11-23): the opt-out forward carries only a `consent`
// value the adapter registered through `expectOptOutConsent`; core compares it as opaque JSON.
describe("createWrappedSdkHost — the opt-out forward checks the registered consent (068-03)", () => {
  const SET_CONSENT = "https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=x&requestId=y";
  const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
  const OPT_OUT = { path: "/privacy/set-consent", match: { path: ["consent", 0, "value", "collect", "val"], equals: "n" }, forward: ["consent", "meta"] };
  const CONSENT = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
  const PAGE_OBJECT = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" }, metadata: { time: "2026-01-01T00:00:00Z" } } }];
  const body = (consent) => JSON.stringify({ consent, query: { identity: { fetch: ["ECID"] } }, meta: { state: { a: 1 } } });
  const wait = () => new Promise((r) => setTimeout(r, 20));
  function make(consent, expected) {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const caps = { egress: { dispatch: async (req) => { dispatched.push(req); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
    const host = createWrappedSdkHost({
      chamber, caps, consent, egressPurposes: ["analytics_storage", "personalization"], flushOnGrant: true, consentOptOut: OPT_OUT,
      endpointCeiling: [INTERACT, "https://adobedc.demdex.net/ee/v1/privacy/set-consent"], onDiagnostic: () => {},
    });
    if (expected !== undefined) host.expectOptOutConsent(expected);
    const fire = (id, b, url = SET_CONSENT) => chamber.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: {}, body: b });
    return { chamber, dispatched, host, fire };
  }
  const DENIED = { analytics_storage: "denied", personalization: "denied" };

  it("forwards a consent equal to a registered value, ignoring object key order", async () => {
    const reordered = [{ version: "2.0", value: { collect: { val: "n" } }, standard: "Adobe" }];
    const { dispatched, fire } = make({ ...DENIED }, [CONSENT]);
    fire(1, body(reordered));
    await wait();
    expect(dispatched).toHaveLength(1);
  });

  it("holds a consent the chamber changed (a changed field, an extra field, an extra entry, a different type)", async () => {
    const changed = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } }, extra: "data" }];
    const field = [{ standard: "Adobe", version: "9.9", value: { collect: { val: "n" } } }];
    const entries = [...CONSENT, { standard: "IAB", version: "2.0", value: { gdprApplies: true } }];
    const { dispatched, host, fire } = make({ ...DENIED }, [CONSENT]);
    fire(1, body(changed));
    fire(2, body(field));
    fire(3, body(entries));
    fire(4, body(JSON.stringify(CONSENT)));
    fire(5, JSON.stringify({ query: {}, meta: {} }));
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(host.getState().consentHeld).toBe(5);
  });

  it("keeps array order significant", async () => {
    const A = { standard: "Adobe", version: "2.0", value: { collect: { val: "n" }, a: 1 } };
    const B = { standard: "Adobe", version: "2.0", value: { collect: { val: "n" }, b: 2 } };
    const { dispatched, host, fire } = make({ ...DENIED }, [[A, B]]);
    fire(1, body([B, A]));
    fire(2, body([A, B]));
    await wait();
    expect(dispatched).toHaveLength(1);
    expect(host.getState().consentHeld).toBe(1);
  });

  it("a registration replaced between the first gate and the deferred recheck holds the request", async () => {
    const chamber = makeFakeChamber();
    const dispatched = [];
    const caps = { egress: { dispatch: async (req) => { dispatched.push(req); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
    const other = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" }, other: 1 } }];
    let host;
    host = createWrappedSdkHost({
      chamber, caps, consent: { ...DENIED }, egressPurposes: ["analytics_storage", "personalization"], flushOnGrant: true, consentOptOut: OPT_OUT,
      endpointCeiling: [INTERACT, "https://adobedc.demdex.net/ee/v1/privacy/set-consent"],
      onDiagnostic: (d) => { if (d.disposition === "opt-out-forwarded") host.expectOptOutConsent([other]); },
    });
    host.expectOptOutConsent([CONSENT]);
    chamber.emit({ type: "intercepted-fetch", id: 1, url: SET_CONSENT, method: "POST", headers: {}, body: body(CONSENT) });
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(chamber.posted.filter((x) => x.type === "intercepted-fetch-response").map((x) => x.statusText)).toEqual(["held at the seal: consent"]);
  });

  it("holds a value whose type differs but still parses as a refusal", async () => {
    const reg = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
    const typed = [{ standard: "Adobe", version: 2, value: { collect: { val: "n" } } }];
    const { dispatched, host, fire } = make({ ...DENIED }, [reg]);
    fire(1, body(typed));
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(host.getState().consentHeld).toBe(1);
  });

  it("deep-copies the registration so later mutation of the caller's object changes nothing", async () => {
    const reg = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
    const { dispatched, host, fire } = make({ ...DENIED }, [reg]);
    reg[0].value.extra = true;
    fire(1, body(reg));
    await wait();
    expect(dispatched).toHaveLength(0);
    host.expectOptOutConsent(undefined);
    fire(2, body(CONSENT));
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("with nothing registered (never called, cleared, or empty) the refusal is held", async () => {
    const { dispatched, host, fire } = make({ ...DENIED });
    fire(1, body(CONSENT));
    host.expectOptOutConsent([CONSENT]);
    host.expectOptOutConsent(null);
    fire(2, body(CONSENT));
    host.expectOptOutConsent([]);
    fire(3, body(CONSENT));
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("a later registration applies to the next request and replaces the earlier values", async () => {
    const { dispatched, host, fire } = make({ ...DENIED }, [CONSENT]);
    host.expectOptOutConsent([PAGE_OBJECT]);
    fire(1, body(CONSENT));
    fire(2, body(PAGE_OBJECT));
    await wait();
    expect(dispatched).toHaveLength(1);
    expect(JSON.parse(dispatched[0].body).consent).toEqual(PAGE_OBJECT);
  });

  it("any one of several registered values is enough", async () => {
    const { dispatched, fire } = make({ ...DENIED }, [PAGE_OBJECT, CONSENT]);
    fire(1, body(CONSENT));
    fire(2, body(PAGE_OBJECT));
    await wait();
    expect(dispatched).toHaveLength(2);
  });

  it("a refusal-shaped request held while pending is never sent after a later grant", async () => {
    const consent = {};
    const { dispatched, host, fire } = make(consent, [CONSENT]);
    fire(1, body(CONSENT));
    fire(2, body([{ ...CONSENT[0], extra: "x" }]));
    await wait();
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(host.getState().consentHeld).toBe(2);
  });

  it("a tampered refusal held after a denial is gone: a second refusal's registration and a grant send nothing of it", async () => {
    const consent = { ...DENIED };
    const { dispatched, host, fire } = make(consent, [CONSENT]);
    const tampered = [{ ...CONSENT[0], extra: "data" }];
    fire(1, body(tampered));
    await wait();
    host.expectOptOutConsent([tampered, PAGE_OBJECT]);
    host.setConsent(consent);
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
  });

  it("a refusal forwarded under a denial, then moved to pending by a diagnostic before the recheck, is never sent after a grant", async () => {
    const consent = { ...DENIED };
    const chamber = makeFakeChamber();
    const dispatched = [];
    const caps = { egress: { dispatch: async (req) => { dispatched.push(req); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
    const host = createWrappedSdkHost({
      chamber, caps, consent, egressPurposes: ["analytics_storage", "personalization"], flushOnGrant: true, consentOptOut: OPT_OUT,
      endpointCeiling: [INTERACT, "https://adobedc.demdex.net/ee/v1/privacy/set-consent"],
      onDiagnostic: (d) => { if (d.disposition === "opt-out-forwarded") { consent.analytics_storage = "pending"; consent.personalization = "pending"; } },
    });
    host.expectOptOutConsent([CONSENT]);
    chamber.emit({ type: "intercepted-fetch", id: 1, url: SET_CONSENT, method: "POST", headers: {}, body: body(CONSENT) });
    await wait();
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(0);
    expect(chamber.posted.filter((x) => x.type === "intercepted-fetch-response").map((x) => x.statusText)).toEqual(["held at the seal: consent"]);
  });

  it("an interact still parks while pending and flushes on a grant (the park exemption is for refusals only)", async () => {
    const consent = {};
    const { dispatched, host, fire } = make(consent, [CONSENT]);
    fire(1, JSON.stringify({ events: [] }), INTERACT);
    await wait();
    consent.analytics_storage = "granted";
    consent.personalization = "granted";
    host.setConsent(consent);
    await wait();
    expect(dispatched).toHaveLength(1);
  });
});

// Trusted observation snapshot (spec 064-16 recovery): resolved controls, read passively via getState().
describe("getState().controls — resolved, defensive snapshot", () => {
  const caps = { egress: { dispatch: async () => ({ status: 200, statusText: "OK", headers: {}, body: "{}" }) } };
  const pin = { pinnedHost: "adobedc.demdex.net", extraHosts: ["edge.adobedc.net"], tenantKey: "configId", pinnedTenant: "ds-1", disposition: "hold" };
  const build = (extra = {}) => createWrappedSdkHost({ chamber: { postMessage() {}, onMessage() {} }, caps, configIntegrity: pin, endpointCeiling: ["https://adobedc.demdex.net/ee/v1/interact"], consent: { analytics_storage: "granted" }, flushOnGrant: true, ...extra });

  it("mutating a returned snapshot (nested arrays too) leaves a later read unchanged", () => {
    const host = build({ egressPurposes: ["analytics_storage"] });
    const first = host.getState().controls;
    first.egressPurposes.push("x");
    first.configIntegrity.pinnedHosts.push("evil.example");
    first.consentAtBoot.analytics_storage = "denied";
    first.endpointCeiling.push("https://evil.example/");
    const again = host.getState().controls;
    expect(again.egressPurposes).toEqual(["analytics_storage"]);
    expect(again.configIntegrity.pinnedHosts).toEqual(["adobedc.demdex.net", "edge.adobedc.net"]);
    expect(again.consentAtBoot).toEqual({ analytics_storage: "granted" });
    expect(again.endpointCeiling).toEqual(["https://adobedc.demdex.net/ee/v1/interact"]);
  });

  it("mutating the live consent object after construction leaves consentAtBoot unchanged", () => {
    const consent = { analytics_storage: "granted" };
    const host = build({ consent });
    consent.analytics_storage = "denied";
    expect(host.getState().controls.consentAtBoot).toEqual({ analytics_storage: "granted" });
  });

  it("shows resolved values: a consent with empty purposes resolves to analytics_storage and the gate is wired", () => {
    const c = build({ egressPurposes: [] }).getState().controls;
    expect(c.egressPurposes).toEqual(["analytics_storage"]);
    expect(c).toMatchObject({ consentGateWired: true, flushOnGrant: true, consentHold: true });
    expect(c.configIntegrity).toEqual({ pinnedHosts: ["adobedc.demdex.net", "edge.adobedc.net"], disposition: "hold", pinComplete: true, pinnedTenant: "ds-1" });
  });

  it("shows the resolved denylist: override false is overridden with an empty list", () => {
    const c = build({ payloadDenylistOverride: false }).getState().controls;
    expect(c.denylist).toEqual({ list: [], overridden: true, reason: "built-in-off" });
    expect(build().getState().controls.denylist.overridden).toBe(false);
  });

  it("consentHold:false with no purposes reports the gate unwired and the hold off", () => {
    const c = build({ consentHold: false, egressPurposes: [] }).getState().controls;
    expect(c).toMatchObject({ consentGateWired: false, consentHold: false, egressPurposes: [] });
  });
});
