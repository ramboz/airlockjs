// Spec 072-08 S1: the page's RUM entry is a sampling stub. An unselected page loads only the stub (no chamber,
// no web-vitals, no Alloy); a selected page imports the real RUM boot. Sampling must match bootHelixRum exactly.
import { describe, it, expect, vi, afterEach } from "vitest";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bootHelixRum as fullBoot } from "../adapters/eds/eds-rum.js";

const ROOT = join(import.meta.dirname, "..");
const STUB = "adapters/eds/helix-rum-stub.js";
const stubUrl = new URL("../adapters/eds/helix-rum-stub.js", import.meta.url);

async function bundle(entry, external = ["./eds-rum.js"]) {
  return build({ absWorkingDir: ROOT, entryPoints: [entry], bundle: true, write: false, metafile: true, external, format: "esm", platform: "browser", target: "es2022" });
}

describe("072-08 S1: eds.js is built from the sampling stub", () => {
  it("the demo build points the eds entry at the stub and ships the real RUM boot as eds-rum.js", () => {
    const src = readFileSync(join(ROOT, "demos/eds-target/build.mjs"), "utf8");
    expect(src).toContain('eds: join(root, "adapters/eds/helix-rum-stub.js")');
    expect(src).toContain('"eds-rum": join(root, "adapters/eds/eds-rum.js")');
  });

  it("the stub bundle contains no bootAlloy and none of the vendor connectors", async () => {
    const r = await bundle(STUB);
    const code = r.outputFiles[0].text;
    expect(code).not.toContain("bootAlloy");
    const inputs = Object.keys(r.metafile.inputs);
    expect(inputs.every((p) => p.startsWith("adapters/eds/helix-rum-stub.js") || p.startsWith("connectors/helix-rum/map.js"))).toBe(true);
  });

  it("the real RUM boot bundle (eds-rum) contains no bootAlloy", async () => {
    const r = await bundle("adapters/eds/eds-rum.js", []);
    expect(r.outputFiles[0].text).not.toContain("bootAlloy");
  });
});

describe("072-08 S1: unselected page loads only the stub", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never imports the RUM boot and returns the unsampled shape", async () => {
    const { bootHelixRum } = await import(stubUrl.href);
    const load = vi.fn();
    const h = bootHelixRum({ forceSelect: false, load });
    expect(load).not.toHaveBeenCalled();
    expect(Object.keys(h).sort()).toEqual(["dispose", "flushNow", "getState", "pushCritical", "push", "sampled", "setConsent", "stats"].sort());
    expect(h.sampled).toBe(false);
    expect(h.stats()).toEqual({});
    expect(h.getState()).toBeUndefined();
  });

  it("a selected page imports the real boot once with the minted sampling, replays early calls, then forwards", async () => {
    const { bootHelixRum } = await import(stubUrl.href);
    const real = { push: vi.fn(), pushCritical: vi.fn(), setConsent: vi.fn(), flushNow: vi.fn(), dispose: vi.fn(), getState: vi.fn(() => "s"), stats: vi.fn(() => ({ n: 1 })), sampled: true };
    const boot = vi.fn(() => real);
    const load = vi.fn(() => Promise.resolve({ bootHelixRum: boot }));
    const h = bootHelixRum({ forceSelect: true, weight: 100, collectBaseURL: "https://rum.example", load });
    expect(h.sampled).toBe(true);
    h.push({ event: "x" });
    h.setConsent({ measurement: "denied" });
    expect(boot).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(boot).toHaveBeenCalledTimes(1));
    const arg = boot.mock.calls[0][0];
    expect(arg).toMatchObject({ weight: 100, forceSelect: true, collectBaseURL: "https://rum.example" });
    expect(typeof arg.id).toBe("string");
    expect(arg.id).toHaveLength(9);
    expect(real.push).toHaveBeenCalledWith({ event: "x" });
    expect(real.setConsent).toHaveBeenCalledWith({ measurement: "denied" });
    h.pushCritical({ event: "y" });
    expect(real.pushCritical).toHaveBeenCalledWith({ event: "y" });
    expect(h.stats()).toEqual({ n: 1 });
  });

  it("a failed import never throws into the page and degrades to a noop", async () => {
    const { bootHelixRum } = await import(stubUrl.href);
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    const h = bootHelixRum({ forceSelect: true, load });
    h.push({ event: "x" });
    await new Promise((r) => setTimeout(r, 0));
    expect(() => h.push({ event: "y" })).not.toThrow();
  });
});

describe("072-08 S1: sampling parity with bootHelixRum", () => {
  afterEach(() => vi.unstubAllGlobals());

  const cases = [
    { weight: 100 }, { weight: 1 }, { weight: 0 }, { weight: 1000 },
    { rate: "on" }, { rate: "off" }, { rate: "high" }, { rate: "medium" }, { rate: "low" },
    { rate: "bogus" }, {}, { rate: "low", weight: 10 },
  ];
  const draws = [0, 0.0001, 0.0099, 0.01, 0.0999, 0.1, 0.5, 0.999];

  it("selects the same pages as bootHelixRum for every rate/weight and random draw", async () => {
    const { bootHelixRum: stubBoot } = await import(stubUrl.href);
    vi.stubGlobal("Worker", class { postMessage() {} terminate() {} });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true })));
    vi.stubGlobal("addEventListener", () => {});
    vi.stubGlobal("document", { visibilityState: "visible", referrer: "" });
    vi.stubGlobal("requestIdleCallback", () => {});
    const noopVital = () => {};
    for (const c of cases) {
      for (const d of draws) {
        const spy = vi.spyOn(Math, "random").mockReturnValue(d);
        const load = () => new Promise(() => {});
        const a = fullBoot({ ...c, onLCP: noopVital, onCLS: noopVital, onINP: noopVital });
        const b = stubBoot({ ...c, load });
        spy.mockRestore();
        expect(b.sampled, JSON.stringify([c, d])).toBe(a.sampled);
        a.dispose();
      }
    }
  });
});
