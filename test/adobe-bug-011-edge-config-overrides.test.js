// Bug 011 (SR-04.5): per-event edgeConfigOverrides reach the Edge request only when the HOST boot config opts in (ADR-0071).
// Real Chromium replay against the recorded s9-00 capture; gated like the other replays (AIRLOCK_REAL_CHROMIUM=1).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture, PAGE_VIEW } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const interacts = (r) => r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url));
const OVERRIDES = { com_adobe_target: { enabled: false }, com_adobe_analytics: { enabled: false } };

describe.runIf(real)("bug 011: per-event edgeConfigOverrides are host-opt-in (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  // `boot` is a source text for extra boot options (the host's config); `run` is the page's own code.
  const send = async (boot, run) => {
    const r = await replayFixture(browser, "s9-00", {
      event: null,
      bootExpr: `{ ${boot ? `${boot},` : ""} onDiagnostic: (d) => (window.__diags ||= []).push(d) }`,
      run: (page) => page.evaluate(async ({ run, xdm, overrides }) => {
        const out = await new Function("h", "xdm", "overrides", `return (${run})(h, xdm, overrides)`)(window.__handle, xdm, overrides);
        return { out: JSON.parse(JSON.stringify(out ?? null)), diags: window.__diags || [] };
      }, { run, xdm: PAGE_VIEW.xdm, overrides: OVERRIDES }),
    });
    const bodies = interacts(r).map((n) => JSON.parse(n.body));
    return { r, bodies, diags: r.results.run.diags.filter((d) => d.kind === "unsupported-option"), configOverrides: bodies[0]?.meta?.configOverrides };
  };
  const direct = "(h, xdm, o) => h.sendEvent({ xdm, edgeConfigOverrides: o })";

  it("bug 011: by default the overrides are dropped and diagnosed (the page is not the host)", async () => {
    const { configOverrides, diags } = await send("", direct);
    expect(configOverrides).toBeUndefined();
    expect(diags.map((d) => d.option)).toEqual(["edgeConfigOverrides"]);
  }, T);

  it("bug 011: with allowEdgeConfigOverrides:true the request carries meta.configOverrides exactly as the recorded stock request did", async () => {
    const recorded = JSON.parse((await loadFixture("s9-00")).requests.filter((q) => q.method === "POST")[0].request_body).meta.configOverrides;
    expect(recorded).toEqual(OVERRIDES);
    const { configOverrides, diags, r } = await send("allowEdgeConfigOverrides: true", direct);
    expect(configOverrides).toEqual(recorded);
    expect(diags).toEqual([]);
    expect(r.results.run.out).toEqual((await loadFixture("s9-00")).capture.steps.find((s) => s.step === "sendEvent").result);
  }, T);

  it("bug 011: a key allowlist carries only the listed top-level keys and diagnoses the filtered ones", async () => {
    const { configOverrides, diags } = await send(`allowEdgeConfigOverrides: ["com_adobe_target"]`, direct);
    expect(configOverrides).toEqual({ com_adobe_target: { enabled: false } });
    expect(diags.map((d) => d.option)).toEqual(["edgeConfigOverrides"]);
    expect(JSON.stringify(diags)).toContain("com_adobe_analytics");
    const none = await send(`allowEdgeConfigOverrides: ["com_adobe_identity"]`, direct);
    expect(none.configOverrides).toBeUndefined();
  }, T);

  const PAGE_PATHS = {
    "configure option": `async (h, xdm, o) => { const a = window.AirlockEds.createAlloyCommandBridge(h); await a("configure", { allowEdgeConfigOverrides: true }); await a("sendEvent", { xdm, edgeConfigOverrides: o }); }`,
    "bridge sendEvent option": `async (h, xdm, o) => { await window.AirlockEds.createAlloyCommandBridge(h)("sendEvent", { xdm, edgeConfigOverrides: o, allowEdgeConfigOverrides: true }).catch(() => {}); }`,
    "handle sendEvent option": `async (h, xdm, o) => { await h.sendEvent({ xdm, edgeConfigOverrides: o, allowEdgeConfigOverrides: true }).catch(() => {}); }`,
    "generic push": `async (h, xdm, o) => { h.push({ event: "page_view", xdm, edgeConfigOverrides: o, allowEdgeConfigOverrides: true }); await new Promise((res) => setTimeout(res, 800)); }`,
  };
  for (const [name, page] of Object.entries(PAGE_PATHS)) {
    it(`bug 011: page code cannot set the opt-in (${name}) and still gets the drop`, async () => {
      const { bodies, diags } = await send("", page);
      // The unknown `allowEdgeConfigOverrides` option may make Alloy reject the call before any request (stock behaviour); either way nothing is carried.
      for (const b of bodies) expect(b.meta?.configOverrides).toBeUndefined();
      if (name === "configure option" || name === "generic push") expect(bodies).toHaveLength(1);
      if (name !== "generic push") expect(diags.map((d) => d.option)).toContain("edgeConfigOverrides");
    }, T);
  }

  it("bug 011: a bridge call carries the overrides under the host opt-in", async () => {
    const { configOverrides } = await send("allowEdgeConfigOverrides: true", `(h, xdm, o) => window.AirlockEds.createAlloyCommandBridge(h)("sendEvent", { xdm, edgeConfigOverrides: o })`);
    expect(configOverrides).toEqual(OVERRIDES);
  }, T);

  it("bug 011: an undefined override value is omitted and a non-serialisable one is diagnosed, never thrown", async () => {
    const odd = `(h, xdm, o) => h.sendEvent({ xdm, edgeConfigOverrides: { com_adobe_target: o.com_adobe_target, com_adobe_analytics: () => 1, com_adobe_identity: undefined } })`;
    const { configOverrides, diags, r } = await send("allowEdgeConfigOverrides: true", odd);
    expect(configOverrides).toEqual({ com_adobe_target: { enabled: false } });
    expect(JSON.stringify(diags)).toContain("com_adobe_analytics");
    expect(JSON.stringify(diags)).not.toContain("com_adobe_identity");
    expect(r.results.run.out).toBeTruthy();
  }, T);

  it("bug 011: through the bridge an override that cannot be copied is diagnosed and dropped, never rejecting the event (opt-in off)", async () => {
    const circ = `(h, xdm) => { const c = { enabled: false }; c.self = c; return window.AirlockEds.createAlloyCommandBridge(h, { onDiagnostic: (d) => (window.__diags ||= []).push(d) })("sendEvent", { xdm, edgeConfigOverrides: { com_adobe_target: c } }); }`;
    const off = await send("", circ);
    expect(off.bodies).toHaveLength(1);
    expect(off.configOverrides).toBeUndefined();
    expect(off.r.results.run.out).toBeTruthy();
    expect(JSON.stringify(off.diags)).toContain("com_adobe_target");
  }, T);

  it("bug 011: through the bridge a function or BigInt override is diagnosed and dropped under the opt-in", async () => {
    const odd = `(h, xdm, o) => window.AirlockEds.createAlloyCommandBridge(h, { onDiagnostic: (d) => (window.__diags ||= []).push(d) })("sendEvent", { xdm, edgeConfigOverrides: { com_adobe_target: o.com_adobe_target, com_adobe_analytics: () => 1, com_adobe_identity: { n: 1n } } })`;
    const on = await send("allowEdgeConfigOverrides: true", odd);
    expect(on.configOverrides).toEqual({ com_adobe_target: { enabled: false } });
    expect(JSON.stringify(on.diags)).toContain("com_adobe_analytics");
    expect(JSON.stringify(on.diags)).toContain("com_adobe_identity");
  }, T);

  it("bug 011: a malformed host opt-in fails the boot", async () => {
    const r = await replayFixture(browser, "s9-00", { event: null, run: (page) => page.evaluate(async () => {
      const bad = [];
      for (const v of ["yes", 1, [1], {}]) { try { await window.AirlockEds.bootAlloy({ datastreamId: "d", orgId: "o@AdobeOrg", allowEdgeConfigOverrides: v, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" }); } catch (e) { bad.push(String(e.message)); } }
      return bad;
    }) });
    expect(r.results.run).toHaveLength(4);
    for (const m of r.results.run) expect(m).toContain("allowEdgeConfigOverrides");
  }, T);
});
