// 072-08 S6f f-4b R3: the demo page's head declaration must produce the very key core derives from the demo's own initMartech options,
// so a perf run on the demo measures the adopted early path and not the silent fallback.
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { bootAlloy } from "../adapters/eds/index.js";
import { createMartech } from "../adapters/eds/martech.js";
import { buildEarlyInit } from "../adapters/eds/early-init.js";
import { WEB_SDK_CONFIG, MARTECH_CONFIG, AIRLOCK_URLS, RESERVE_CONFIG } from "../demos/eds-target/scripts/demo-config.js";

const html = readFileSync(new URL("../demos/eds-target/index.html", import.meta.url), "utf8");
const headOptions = () => {
  const m = /window\.__airlockEarly = (\{ v: 1, options: \{[\s\S]*?\} \});/.exec(html);
  expect(m).toBeTruthy();
  return new Function(`return (${m[1]})`)().options;
};

describe("demo head config vs core's derivation", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("adopts: the early key equals the key bootAlloy derives from the demo's initMartech options", async () => {
    let captured = null; let err = null;
    const m = createMartech(undefined, { onDiagnostic() {}, boot: async (o) => { captured = o; throw new Error("stop"); } });
    await m.initMartech(WEB_SDK_CONFIG, { ...MARTECH_CONFIG, airlock: { ...AIRLOCK_URLS, reservedPlacements: Object.fromEntries(RESERVE_CONFIG.connectors[0].placements.map((p) => [p.scope, {}])) } }).catch((e) => { err = e; });
    expect(captured, String(err && err.stack)).toBeTruthy();
    const built = buildEarlyInit(headOptions());
    expect(built.ok).toBe(true);
    const release = vi.fn();
    const takeEarly = vi.fn(async () => ({ started: true }));
    const session = { remote: { takeEarly, configSettled: async () => ({}), init: vi.fn(), driveEvent: vi.fn(), reconsider: vi.fn(), expectEdgeConsent: vi.fn(), expectOptOutConsent: vi.fn(), getState: async () => ({ phases: [], mainDispatch: { requests: [] } }) },
      chamber: { postMessage() {}, addEventListener() {}, removeEventListener() {}, terminate() {} }, consent: vi.fn(), helloConfig: vi.fn(() => true), release, early: { key: built.key } };
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true, __airlockHub: session });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), head: { appendChild() {} } });
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no fetch"); }));
    await bootAlloy(captured).catch(() => {});
    expect(release).not.toHaveBeenCalled();
    expect(takeEarly).toHaveBeenCalledTimes(1);
  });
});
