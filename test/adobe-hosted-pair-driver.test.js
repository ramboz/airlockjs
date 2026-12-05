import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { makeFake, nativeProps } from "./helpers/fake-hosted-browser.js";
import { setupPairRepo } from "./helpers/pair-repo.js";

// Executes the REAL production `playwrightDriver` (through the real `runPair`/`runArm`) against a fake browser, fake
// network routes and the real DevTools collector fed by a scripted endpoint. No browser, page or vendor is ever contacted.
const AIRLOCK_URL = /^https:\/\/main--aem-eds-airlock-poc--adobe-rnd\.aem\.page\/\?airlock-pair=v1&arm=airlock&run=airlock064-[a-f0-9]{32}&state=S1&google-ads=off&meta-pixel=off$/;

let ctx, base, airlockState, mod, repo, receipt, pair;
beforeAll(async () => {
  ctx = await setupPairRepo();
  ({ base, airlockState, mod, repo, receipt, pair } = ctx);
});
afterAll(() => ctx.cleanup());

describe("real driver: the Airlock arm loads the pair URL (F1)", () => {
  it("navigates the stock arm to the baseline URL and the Airlock arm to the airlock-pair opt-in URL", async () => {
    const { f } = await pair();
    expect(f.gotos[0]).toBe(base.pageUrl);
    expect(f.gotos[1]).toMatch(AIRLOCK_URL);
    expect(new URL(f.gotos[1]).searchParams.get("run")).toBe(new URL(base.pageUrl).searchParams.get("run"));
  });
});

describe("real driver: governed boot consent is held, not aborted, by the pre-vendor gate (F2)", () => {
  it("lets the page-supplied boot consent reach the wire after the gate opens, and asserts configure settled", async () => {
    const { f, raw } = await pair();
    expect(f.aborted.filter((a) => a.rec === "set-consent")).toEqual([]);
    const a = raw("airlock");
    expect(a.wire.some((w) => /\/privacy\/set-consent/.test(w.url) && w.status === 200)).toBe(true);
    expect(a.problems.join()).not.toMatch(/pre-vendor|consent/i);
  });

  it("does not release the held consent before the gate verdict (nothing spent while undecided)", async () => {
    const { f, raw } = await pair((s) => { s.state.controls.configIntegrity.pinComplete = false; });
    const a = raw("airlock");
    expect(a.gate_problems.length).toBeGreaterThan(0);
    expect(f.wire.filter((w) => !w.failed)).toEqual([]);
    expect(a.spent).toMatchObject({ "set-consent": 0, interact: 0 });
  });

  it("rejects a run whose chamber never reported configure settled, even when `ready` is an empty array", async () => {
    const { raw } = await pair((s) => { s.afterRun = (st) => { st.summary.configureSettled = undefined; st.ready = []; }; });
    expect(raw("airlock").problems.join()).toMatch(/configure/i);
  });
});

describe("real driver: each arm has its own fresh profile (F3)", () => {
  it("launches stock and Airlock in distinct, empty profiles inside the private run tree", async () => {
    const { f, out } = await pair();
    expect(f.launches).toHaveLength(2);
    const [s, a] = f.launches.map((l) => l.profile);
    expect(s).not.toBe(a);
    for (const l of f.launches) { expect(l.preexisting).toEqual([]); expect(l.profile.startsWith(out + sep)).toBe(true); }
  });
});

describe("real driver: the settled controls are actually enforced (F4)", () => {
  const unsafe = {
    "extra egress purpose": (s) => { s.state.controls.egressPurposes = ["analytics_storage", "personalization", "marketing"]; },
    "overridden denylist": (s) => { s.state.controls.denylist = { ...s.state.controls.denylist, overridden: true }; },
    "emptied denylist": (s) => { s.state.controls.denylist = { ...s.state.controls.denylist, list: [] }; },
    "other tenant pin": (s) => { s.state.controls.configIntegrity.pinnedTenant = "other-datastream"; },
    "release disposition": (s) => { s.state.controls.configIntegrity.disposition = "release"; },
    "consent gate not wired": (s) => { s.state.controls.consentGateWired = false; },
    "consent not held": (s) => { s.state.controls.consentHold = false; },
    "consent at boot not the granted vector": (s) => { s.state.controls.consentAtBoot = { analytics_storage: "denied", personalization: "denied" }; },
  };
  for (const [name, tweak] of Object.entries(unsafe)) {
    it(`refuses before any vendor spend: ${name}`, async () => {
      const { f, raw } = await pair(tweak);
      expect(raw("airlock").gate_problems.length).toBeGreaterThan(0);
      expect(f.wire.filter((w) => !w.failed)).toEqual([]);
    });
  }

  const settledStateMutations = {
    held: (s) => { s.held = 1; },
    consentHeld: (s) => { s.consentHeld = 1; },
    overridden: (s) => { s.overridden = 1; },
    "mismatched main dispatch count": (s) => { s.mainDispatch.count = 7; },
  };
  for (const [name, mutate] of Object.entries(settledStateMutations)) {
    it(`fails a completed run whose state shows ${name}`, async () => {
      const { raw } = await pair((s) => { s.afterRun = (st) => mutate(st); });
      expect(raw("airlock").problems.length).toBeGreaterThan(0);
    });
  }
});

describe("real driver: failures keep every accumulated receipt (F7)", () => {
  it("a thrown step keeps the steps, wire (boot consent) and closes the context and collector", async () => {
    const { f, raw } = await pair((s) => { s.failPush = true; });
    const a = raw("airlock");
    expect(a.error).toBeTruthy();
    expect(a.steps.length).toBeGreaterThan(0);
    expect(a.wire.length).toBeGreaterThan(0);
    expect(a.problems.join()).not.toMatch(/driver returned nothing/);
    expect(f.closed).toBeGreaterThanOrEqual(2);
    expect(f.collectorClosed).toBeGreaterThanOrEqual(2);
  });

  it("a termination signal during an arm writes the final result, finishes the ledger and cleans up before exiting", async () => {
    let release;
    const hold = new Promise((r) => { release = r; });
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined);
    const f = makeFake({ base, airlockState, tweak: (s) => { s.holdGoto = hold; } });
    const r = await receipt();
    const run = mod.runPair({ out: r.out, readiness: r.file, repo, driver: (a) => mod.playwrightDriver(a, f.deps) });
    await new Promise((res) => setTimeout(res, 50));
    process.emit("SIGTERM", "SIGTERM");
    await new Promise((res) => setTimeout(res, 100));
    try {
      expect(existsSync(join(r.out, "result.json"))).toBe(true);
      expect(JSON.parse(readFileSync(join(r.out, "ledger.json"), "utf8")).arms.stock.state).toBe("FINISHED");
      expect(f.closed).toBeGreaterThanOrEqual(1);
    } finally { release(); await run.catch(() => {}); exit.mockRestore(); }
  });
});

describe("real driver: the native journey selects the owned offer from the page-wide response", () => {
  const withProps = (props, extra = {}) => (f) => { f.props = props; Object.assign(f, extra); };
  const native = (tweak) => pair(tweak, "native");

  it("completes with three __view__ propositions when the owned one is rendered into the slot (stock and Airlock arms)", async () => {
    const { f, result, raw } = await native(withProps(nativeProps()));
    expect(f.armsSeen).toEqual(["stock", "airlock"]);
    expect(raw("stock").problems).toEqual([]);
    expect(raw("airlock").problems).toEqual([]);
    expect(result.outcome).toBe("complete");
    expect(raw("stock").diag.slotDiag).toMatchObject({ present: true, empty: false });
    expect(raw("stock").diag.ownDiag).toEqual({ code: null, count: 1 });
  });

  it("records whether the page authored the slot, so a created fallback does not hide its absence", async () => {
    expect((await native(withProps(nativeProps()))).raw("stock").diag.slotDiag.preexisting).toBe(false);
    expect((await native(withProps(nativeProps(), { pageSlot: true }))).raw("stock").diag.slotDiag.preexisting).toBe(true);
  });

  it("fails the stock arm with the slot code, and never runs the Airlock arm, when the DOM differs from the owned offer", async () => {
    const { f, raw } = await native(withProps(nativeProps(), { sdkRender: '<span data-airlock-readiness="true">other</span>' }));
    expect(f.armsSeen).toEqual(["stock"]);
    const step = raw("stock").steps.find((x) => x.name === "render");
    expect(step).toMatchObject({ status: "rejected", error: "E_SLOT", detail: "slot-mismatch" });
  });

  it("fails an Airlock arm whose slot does not carry the owned offer", async () => {
    const { raw } = await native(withProps(nativeProps(), { airlockRender: '<span data-airlock-readiness="true">other</span>' }));
    expect(raw("airlock").problems.join()).toMatch(/render/);
  });

  it("fails with the specific safe code and count when the owned offer is missing or duplicated", async () => {
    const missing = await native(withProps(nativeProps().slice(1)));
    expect(missing.raw("stock").steps.find((x) => x.name === "render")).toMatchObject({ error: "E_OWN_OFFER", detail: "own-offer-missing" });
    expect(missing.raw("stock").diag.ownDiag).toEqual({ code: "own-offer-missing", count: 0 });
    const [own, ...rest] = nativeProps();
    const dup = await native(withProps([own, { ...own, id: "AT:dup" }, ...rest]));
    expect(dup.raw("stock").steps.find((x) => x.name === "render")).toMatchObject({ error: "E_OWN_OFFER", detail: "own-offer-ambiguous" });
    expect(dup.raw("stock").diag.ownDiag).toEqual({ code: "own-offer-ambiguous", count: 2 });
  });

  it("gates the native Airlock arm on the __view__ effective scope, and the proxy arm on the custom scope", async () => {
    const CUSTOM = "airlock.readiness.2e2319c8";
    const scoped = (scopes) => (f) => { f.props = nativeProps(); f.state.sdkConfig = { ...f.state.sdkConfig, decisionScopes: scopes }; };
    const ok = await native(scoped(["__view__"]));
    expect(ok.raw("airlock").problems).toEqual([]);
    const wrong = await native(scoped([CUSTOM]));
    expect(wrong.f.armsSeen).toEqual(["stock", "airlock"]);
    expect(wrong.raw("airlock").problems.join() + wrong.raw("airlock").gate_problems.join()).toMatch(/decisionScopes/);
  });

  it("keeps the last state, the chamber summary and a whitelisted no-display code when the product emits no display", async () => {
    const { raw } = await native((f) => { f.props = nativeProps(); f.noAirlockDisplay = true; f.pending = Promise.resolve(); setTimeout(() => { f.state.summary = { ...(f.state.summary ?? {}), sendEventSettled: "fulfilled" }; }, 0); });
    const a = raw("airlock");
    expect(a.steps.find((x) => x.name === "display")).toMatchObject({ status: "rejected", error: "E_NO_DISPLAY", detail: "no-display" });
    expect(a.state.summary.sendEventSettled).toBe("fulfilled");
    expect(a.state.mainDispatch.count).toBeGreaterThanOrEqual(1);
  });

  it("takes the failure state after the LAST drain, so state that lands during that drain is kept", async () => {
    let f0;
    const { raw } = await native((f) => { f0 = f; f.props = nativeProps(); f.noAirlockDisplay = true; f.onDrain = () => { f.state.summary = { ...(f.state.summary ?? {}), lastDrain: f.drains }; }; });
    const a = raw("airlock");
    expect(a.steps.find((x) => x.name === "display")).toMatchObject({ error: "E_NO_DISPLAY" });
    expect(a.state.summary.lastDrain).toBe(f0.drains);
    expect(a.state.mainDispatch.count).toBeGreaterThanOrEqual(1);
    expect(a.diag).toHaveProperty("slotDiag");
    expect(a.diag).toHaveProperty("ownDiag");
  });

  it("serializes Airlock slot and own-offer diagnostics and SDK display provenance, on success and on failure", async () => {
    const ok = (await native(withProps(nativeProps()))).raw("airlock");
    expect(ok.diag.slotDiag).toMatchObject({ preexisting: null, present: true, empty: false });
    expect(ok.diag.slotDiag.slotSha256).toBe(ok.diag.slotDiag.ownedSha256);
    expect(ok.diag.ownDiag).toEqual({ code: null, count: 1 });
    expect(ok.diag.display).toMatchObject({ displayEvents: 1, markerPresent: true, ownedRefs: 1, harnessExplicit: 0, notifierSource: "airlock-eds:render>notifyDisplayed>displayNotificationXdm" });
    const bad = (await native((f) => { f.props = nativeProps(); f.noAirlockDisplay = true; })).raw("airlock");
    expect(bad.diag.slotDiag).toMatchObject({ present: true });
    expect(bad.diag.slotDiag.slotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(bad.diag.display).toMatchObject({ displayEvents: 0, harnessExplicit: 0 });
    expect(JSON.stringify(ok.diag)).not.toMatch(/<[a-z]/i);
  });

  it("fails a native arm whose display lacks the SDK marker", async () => {
    const { raw } = await native((f) => { f.props = nativeProps(); f.noSdkMarker = true; });
    expect(raw("stock").problems.join()).toMatch(/display-provenance/);
  });

  it("takes the final state after the LAST drain on the normal display path too", async () => {
    let f0;
    const { raw } = await native((f) => { f0 = f; f.props = nativeProps(); f.onDrain = () => { f.state.summary = { ...(f.state.summary ?? {}), lastDrain: f.drains }; }; });
    const a = raw("airlock");
    expect(a.steps.find((x) => x.name === "display")?.error ?? null).toBeNull();
    expect(a.state.summary.lastDrain).toBe(f0.drains);
  });
});
