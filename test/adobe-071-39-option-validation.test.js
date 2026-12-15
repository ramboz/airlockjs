// 071-39 (R2, 071-35 residual): a non-conforming top-level `decisionScopes`, `renderDecisions`, `documentUnloading` or `type` the stock-shaped
// alloy("sendEvent") bridge consumes is forwarded to Alloy (decisionScopes on its own key, the other three under `invalidOptions`), so Alloy's
// own validation rejects the call, as stock does. null/undefined and valid values are unchanged; generic push never reaches the new carry path.
// Claim boundary: the options the bridge hands to its handle and the connector hands to a fake Alloy applying the carried stock rules. No real-SDK claim.
// R39-* tests are RED at 6eca34ba (by assertion); G39-* tests are green before and after.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { bootAlloy } from "../adapters/eds/index.js";
import { hookedBridge } from "./helpers/hooked-bridge.js";

const quiet = { onDiagnostic: () => {} };
const fakeHandle = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  return { handle, sent };
};
const bridge = () => { const h = fakeHandle(); return { ...h, alloy: hookedBridge(h.handle, quiet) }; };
const rejection = async (p) => { try { await p; } catch (e) { return e; } return undefined; };

const BAD = {
  decisionScopes: ["s", "", 1, true, false, {}],
  renderDecisions: ["x", 0, 1, {}],
  documentUnloading: ["", "x", 1, {}],
  type: [2, 0, false, true, {}],
};
const carried = (e, key) => (key === "decisionScopes" ? e.decisionScopes : e.invalidOptions && e.invalidOptions[key]);

describe("071-39 bridge: a non-conforming option reaches the handle as passed", () => {
  for (const key of Object.keys(BAD)) {
    it(`R39 (${key}): carried as given; the call goes on to Alloy`, async () => {
      for (const bad of BAD[key]) {
        const { alloy, sent } = bridge();
        await alloy("sendEvent", { xdm: {}, [key]: bad });
        expect(sent, `${key}=${JSON.stringify(bad)}`).toHaveLength(1);
        expect(carried(sent[0], key)).toStrictEqual(bad);
      }
    });
  }

  it("R39-5: a function or Symbol as any of the four rejects with DataCloneError; hook and handle never run", async () => {
    for (const key of Object.keys(BAD)) {
      for (const bad of [() => 1, Symbol("s")]) {
        const { alloy, sent, handle } = bridge();
        const hook = vi.fn();
        await alloy("configure", { onBeforeEventSend: hook });
        const err = await rejection(alloy("sendEvent", { xdm: {}, [key]: bad }));
        expect(err, key).toBeDefined();
        expect(err.name, key).toBe("DataCloneError");
        expect(hook).not.toHaveBeenCalled();
        expect(sent).toHaveLength(0);
        expect(handle.push).not.toHaveBeenCalled();
      }
    }
  });

  it("G39-a: null and undefined for each of the four equal the call without the option", async () => {
    const base = bridge();
    await base.alloy("sendEvent", { xdm: { a: 1 } });
    expect(base.sent[0].renderDecisions).toBe(false);
    for (const key of Object.keys(BAD)) {
      for (const v of [null, undefined]) {
        const { alloy, sent } = bridge();
        await alloy("sendEvent", { xdm: { a: 1 }, [key]: v });
        expect(sent[0], `${key}=${v}`).toStrictEqual(base.sent[0]);
        expect("invalidOptions" in sent[0]).toBe(false);
      }
    }
  });

  it("G39-b: valid values behave as at base and add no invalidOptions", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", ""], renderDecisions: true, documentUnloading: true, type: "t" });
    await alloy("sendEvent", { xdm: {}, renderDecisions: false, documentUnloading: false, type: "" });
    expect(sent[0].decisionScopes).toEqual(["a", ""]);
    expect(sent[0].renderDecisions).toBe(true);
    expect(sent[0].documentUnloading).toBe(true);
    expect(sent[0].xdm.eventType).toBe("t");
    expect(sent[1].renderDecisions).toBe(false);
    expect("documentUnloading" in sent[1]).toBe(false);
    expect("eventType" in sent[1].xdm).toBe(false);
    for (const e of sent) expect("invalidOptions" in e).toBe(false);
  });
});

// Connector level: a fake Alloy applying the carried stock rules (strict top level, null-safe validators).
const KNOWN = new Set(["xdm", "data", "type", "documentUnloading", "decisionScopes", "personalization", "renderDecisions", "edgeConfigOverrides", "datasetId"]);
function validatingAlloy() {
  const calls = [];
  const fn = vi.fn((command, options) => {
    calls.push({ command, options });
    if (command === "sendEvent") {
      const o = options || {};
      for (const k of Object.keys(o)) if (!KNOWN.has(k)) return Promise.reject(new Error(`unknown option ${k}`));
      if (o.type != null && typeof o.type !== "string") return Promise.reject(new Error("type must be a string"));
      for (const k of ["renderDecisions", "documentUnloading"]) if (o[k] != null && typeof o[k] !== "boolean") return Promise.reject(new Error(`${k} must be a boolean`));
      if (o.decisionScopes != null && !Array.isArray(o.decisionScopes)) return Promise.reject(new Error("decisionScopes must be an array"));
      fn.sent += 1;
    }
    return Promise.resolve();
  });
  fn.calls = calls;
  fn.sent = 0;
  return fn;
}
const baseConfig = () => ({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg" });
const event = (params = {}) => ({
  seq: 1, type: "page_view", ts: 10,
  params: { page_location: "https://airlock.example/", page_title: "airlock", xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "p" } } }, ...params },
  payload: {}, snapshot: {},
});
const run = async (...events) => {
  const alloy = validatingAlloy();
  const connector = createAlloyConnector({ ...baseConfig(), alloy });
  await connector.init({});
  const outcomes = [];
  for (const e of events) { try { outcomes.push({ ok: true, value: await connector.handle(e) }); } catch (err) { outcomes.push({ ok: false, error: err }); } }
  return { alloy, outcomes, options: alloy.calls.filter((c) => c.command === "sendEvent").map((c) => c.options) };
};

describe("071-39 connector: invalidOptions reaches Alloy, only when non-conforming", () => {
  for (const key of ["type", "renderDecisions", "documentUnloading"]) {
    it(`R39 (${key}): carried from invalidOptions as given and rejected by Alloy; nothing sent`, async () => {
      for (const bad of BAD[key]) {
        const { alloy, outcomes, options } = await run(event({ invalidOptions: { [key]: bad } }));
        expect(outcomes[0].ok, `${key}=${JSON.stringify(bad)}`).toBe(false);
        expect(alloy.sent).toBe(0);
        expect(options).toHaveLength(1);
        expect(options[0][key]).toStrictEqual(bad);
      }
    });
  }

  it("R39-1: a non-array decisionScopes still reaches Alloy and is rejected", async () => {
    for (const bad of ["s", "", 1, true, false, {}]) {
      const { alloy, outcomes } = await run(event({ decisionScopes: bad }));
      expect(outcomes[0].ok, JSON.stringify(bad)).toBe(false);
      expect(alloy.sent).toBe(0);
    }
  });

  it("G39-c: top-level params type, renderDecisions and documentUnloading never reach Alloy options (renderDecisions stays false)", async () => {
    const base = await run(event());
    const { options, outcomes } = await run(event({ type: "x", renderDecisions: true, documentUnloading: false }));
    expect(outcomes[0].ok).toBe(true);
    expect(options[0]).toStrictEqual(base.options[0]);
    expect(options[0].renderDecisions).toBe(false);
    expect("type" in options[0]).toBe(false);
    expect("documentUnloading" in options[0]).toBe(false);
  });

  it("G39-d2: still-conforming values (and null) inside invalidOptions are ignored: options equal base", async () => {
    const base = await run(event());
    for (const invalidOptions of [
      { renderDecisions: true, documentUnloading: true, type: "x" },
      { renderDecisions: false, documentUnloading: false, type: "" },
      { renderDecisions: null, documentUnloading: null, type: null },
      { renderDecisions: undefined },
    ]) {
      const { options, outcomes } = await run(event({ invalidOptions }));
      expect(outcomes[0].ok, JSON.stringify(invalidOptions)).toBe(true);
      expect(options[0]).toStrictEqual(base.options[0]);
    }
  });

  it("G39-d2: a non-object invalidOptions (null, string, array) is ignored and never throws", async () => {
    const base = await run(event());
    const withKeys = Object.assign([], { type: 2, renderDecisions: "x" });
    for (const invalidOptions of [null, "x", [], withKeys, 5, true]) {
      const { options, outcomes } = await run(event({ invalidOptions }));
      expect(outcomes[0].ok, JSON.stringify(invalidOptions)).toBe(true);
      expect(options[0]).toStrictEqual(base.options[0]);
    }
  });

  it("G39-d2: inherited invalidOptions keys are not read", async () => {
    const base = await run(event());
    const a = await run(event({ invalidOptions: Object.create({ type: 2, renderDecisions: "x", documentUnloading: 1 }) }));
    expect(a.options[0]).toStrictEqual(base.options[0]);
  });

  it("R39-6: each invalidOptions value is read once, and that value is the one checked and copied", async () => {
    let reads = 0;
    const flaky = { get type() { reads += 1; return reads === 1 ? 2 : "ok"; } };
    const b = await run(event({ invalidOptions: flaky }));
    expect(reads).toBe(1);
    expect(b.options[0].type).toBe(2);
    expect(b.outcomes[0].ok).toBe(false);
  });
});

class Worker {
  constructor() { this.handlers = []; this.messages = []; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0);
  }
}
const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { analytics_storage: "granted", personalization: "granted" };

describe("071-39 through bootAlloy: generic push never reaches the new carry path", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const boot = () => bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
  const eventMessages = () => Worker.last.messages.filter((m) => m.type === "event");
  // The event message the chamber gets is handed to the connector; the Alloy options it produces are compared with a plain push's.
  const optionsFor = async (msg) => (await run(msg.event)).options[0];

  it("G39-d: push and pushCritical of event:cart with type, renderDecisions or documentUnloading give Alloy options equal to base", async () => {
    const handle = await boot();
    for (const send of ["push", "pushCritical"]) {
      if (typeof handle[send] !== "function") continue;
      const before = eventMessages().length;
      handle[send]({ event: "cart" });
      for (const extra of [{ type: 2 }, { renderDecisions: "x" }, { documentUnloading: 1 }, { invalidOptions: { renderDecisions: true, documentUnloading: true, type: "x" } }, { invalidOptions: null }, { invalidOptions: "x" }, { invalidOptions: [] }]) handle[send]({ event: "cart", ...extra });
      await vi.waitFor(() => expect(eventMessages().length - before, send).toBe(8), { timeout: 2000, interval: 5 });
      await new Promise((r) => setTimeout(r, 30));
      const msgs = eventMessages().slice(before);
      expect(msgs.length, send).toBe(8);
      const base = await optionsFor(msgs[0]);
      for (const m of msgs.slice(1)) {
        const o = await optionsFor(m);
        expect(o, `${send} ${JSON.stringify(m.event.params)}`).toStrictEqual(base);
      }
    }
  });

  it("R39 end to end: a non-conforming type, renderDecisions, documentUnloading and decisionScopes reach the chamber event message as passed", async () => {
    const handle = await boot();
    const alloy = hookedBridge(handle, quiet);
    await alloy("sendEvent", { xdm: { eventType: "decisioning.propositionFetch" }, type: 2, renderDecisions: "x", documentUnloading: 1, decisionScopes: "s" });
    const [m] = eventMessages();
    expect(m.event.params.invalidOptions).toStrictEqual({ type: 2, renderDecisions: "x", documentUnloading: 1 });
    expect(m.event.params.decisionScopes).toBe("s");
    const { outcomes } = await run(m.event);
    expect(outcomes[0].ok).toBe(false);
  });
});
