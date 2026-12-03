import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compareRequest, pageUrlInfo } from "../probes/adobe-compatibility/hosted-pair/compare.mjs";
import { setupPairRepo } from "./helpers/pair-repo.js";

// Live-shaped pair: fresh per-request IDs, the page URL each arm actually loads (stock opts in with airlock-capture,
// Airlock with airlock-pair), and the full header set including the `:path` pseudo-header. Production runPair +
// playwrightDriver + real CDP collector + compareArms. Nothing is contacted.
let ctx, pair;
beforeAll(async () => { ctx = await setupPairRepo(); pair = ctx.pair; });
afterAll(() => ctx.cleanup());

const isQuery = (x) => typeof x.body === "string" && !x.body.includes("propositionDisplay");
const compareFailures = (r) => r.result.failures.filter((p) => /^compare:/.test(p));

describe("live-shaped comparison", () => {
  it("reports no harness drift for genuinely comparable arms", async () => {
    const r = await pair();
    expect(compareFailures(r)).toEqual([]);
    expect(r.result.failures).toEqual([]);
    expect(r.result.outcome).toBe("complete");
  });

  it("sends distinct fresh request IDs and the real arm page URLs on the wire", async () => {
    const r = await pair();
    const ids = r.f.wire.map((w) => new URL(w.url).searchParams.get("requestId")).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
    expect(r.f.gotos[0]).toMatch(/airlock-capture=v1/);
    expect(r.f.gotos[1]).toMatch(/airlock-pair=v1&arm=airlock/);
  });

  it("still fails a genuine header difference", async () => {
    const r = await pair((f) => { f.mutate = (x) => (x.arm === "airlock" && x.kind === "interact" && isQuery(x) ? { ...x, headers: { ...x.headers, "x-extra": "1" } } : undefined); });
    expect(compareFailures(r).join()).toMatch(/drift in a comparable field/);
  });

  it("still fails a genuine body difference", async () => {
    const r = await pair((f) => { f.mutate = (x) => { if (x.arm !== "airlock" || x.kind !== "interact" || !isQuery(x)) return undefined; const b = JSON.parse(x.body); b.events[0].xdm.eventType = "web.other"; const body = JSON.stringify(b); return { ...x, body, headers: { ...x.headers, "content-length": String(Buffer.byteLength(body)) } }; }; });
    expect(compareFailures(r).join()).toMatch(/drift in a comparable field/);
  });

  it("still fails a genuine query difference (configId)", async () => {
    const r = await pair((f) => { f.mutate = (x) => { if (x.arm !== "airlock" || x.kind !== "interact" || !isQuery(x)) return undefined; const u = new URL(x.url); u.searchParams.set("configId", "other"); return { ...x, url: u.toString(), headers: { ...x.headers, ":path": u.pathname + u.search } }; }; });
    // The guard denies the wrong datastream before it leaves the browser, so the pair can never complete.
    expect(r.result.outcome).toBe("incomplete");
    expect(r.result.failures.length).toBeGreaterThan(0);
  });

  it("still fails a :path that disagrees with the request URL", async () => {
    const r = await pair((f) => { f.mutate = (x) => (x.arm === "airlock" && x.kind === "interact" && isQuery(x) ? { ...x, headers: { ...x.headers, ":path": "/ee/other" } } : undefined); });
    expect(compareFailures(r).join()).toMatch(/drift in a comparable field/);
  });

  it("still fails when the referer is not the page the arm loaded", async () => {
    const r = await pair((f) => { f.mutate = (x) => (x.arm === "airlock" && x.kind === "interact" && isQuery(x) ? { ...x, headers: { ...x.headers, referer: "https://evil.example/?airlock-pair=v1&arm=airlock" } } : undefined); });
    expect(compareFailures(r).length).toBeGreaterThan(0);
  });

  it("still fails when the wire page URL is not the loaded page", async () => {
    const r = await pair((f) => { f.mutate = (x) => { if (x.arm !== "airlock" || x.kind !== "interact" || !isQuery(x)) return undefined; const b = JSON.parse(x.body); b.events[0].xdm.web.webPageDetails.URL = "https://example.invalid/"; const body = JSON.stringify(b); return { ...x, body, headers: { ...x.headers, "content-length": String(Buffer.byteLength(body)) } }; }; });
    expect(compareFailures(r).length).toBeGreaterThan(0);
  });

  it("still fails a different page run or an extra page parameter", async () => {
    const run = await pair((f) => { f.mutate = (x) => { if (x.arm !== "airlock" || x.kind !== "interact" || !isQuery(x)) return undefined; const u = new URL(x.headers.referer); u.searchParams.set("run", "airlock064-" + "0".repeat(32)); return { ...x, headers: { ...x.headers, referer: u.toString() } }; }; });
    expect(compareFailures(run).length).toBeGreaterThan(0);
    const extra = await pair((f) => { f.mutate = (x) => { if (x.arm !== "airlock" || x.kind !== "interact" || !isQuery(x)) return undefined; const u = new URL(x.headers.referer); u.searchParams.set("extra", "1"); return { ...x, headers: { ...x.headers, referer: u.toString() } }; }; });
    expect(compareFailures(extra).length).toBeGreaterThan(0);
  });
});

describe("stock page defines window.alloy after load", () => {
  it("waits for the page's own entry to define window.alloy before the first SDK call", async () => {
    const r = await pair((f) => { f.stockAlloyDelayMs = 40; });
    expect(r.result.failures).toEqual([]);
    expect(r.result.outcome).toBe("complete");
    expect(r.f.calls.map((c) => c.cmd)).toEqual(["configure", "getLibraryInfo", "setConsent", "sendEvent", "sendEvent"]);
    const query = r.f.calls.find((c) => c.cmd === "sendEvent" && c.opts?.decisionScopes);
    expect(query.opts.personalization).toEqual({ defaultPersonalizationEnabled: false });
    expect(query.opts.renderDecisions).toBe(false);
  });

  it("fails closed with no vendor request when the page never defines window.alloy", async () => {
    const r = await pair((f) => { f.stockAlloyDelayMs = 3_600_000; f.waitCapMs = 200; });
    expect(r.result.outcome).toBe("incomplete");
    expect(r.f.calls).toEqual([]);
    expect(r.result.arms.stock.spent).toEqual({ interact: 0, "set-consent": 0 });
  });
});

describe("page identity and :path strictness", () => {
  const run = "airlock064-" + "a".repeat(32);
  const stockUrl = `https://h.example/?airlock-capture=v1&run=${run}&state=S1&google-ads=off`;
  const airUrl = `https://h.example/?airlock-pair=v1&arm=airlock&run=${run}&state=S1&google-ads=off`;
  const req = (page, extra = {}) => ({ url: "https://e.example/ee/v1/interact?configId=c&requestId=r", method: "POST", headers: { referer: page, ":path": "/ee/v1/interact?configId=c&requestId=r", ...extra }, body: "{}" });
  const diffs = (c) => c.headers.different.map((d) => d.path);

  it("accepts the stock and Airlock opt-in pages of the same run and state, and reports the equivalence", () => {
    const c = compareRequest(req(stockUrl), req(airUrl));
    expect(diffs(c)).toEqual([]);
    expect(c.headers.equivalent.map((e) => e.path)).toEqual(["referer"]);
  });
  it("rejects the wrong selector, another state or another page parameter", () => {
    expect(diffs(compareRequest(req(stockUrl), req(stockUrl.replace("airlock-capture=v1", "airlock-pair=v1"))))).toContain("referer");
    expect(diffs(compareRequest(req(stockUrl), req(airUrl.replace("state=S1", "state=S2"))))).toContain("referer");
    expect(diffs(compareRequest(req(stockUrl), req(airUrl.replace("google-ads=off", "google-ads=on"))))).toContain("referer");
    expect(pageUrlInfo(`https://h.example/?airlock-capture=v1&airlock-pair=v1&arm=airlock&run=${run}&state=S1`)).toBeNull();
  });
  it("rejects a :path present on one side only, or one that disagrees with its own request URL", () => {
    const noPath = req(airUrl); delete noPath.headers[":path"];
    expect(diffs(compareRequest(req(stockUrl), noPath)).some((p) => p.startsWith(":path"))).toBe(true);
    expect(diffs(compareRequest(req(stockUrl), req(airUrl, { ":path": "/ee/v1/interact?configId=c&requestId=other" })))).toContain(":path");
  });
  it("masks only the :path requestId, never another :path query value", () => {
    const a = req(stockUrl), b = req(airUrl);
    b.url = "https://e.example/ee/v1/interact?configId=c&requestId=zzz"; b.headers[":path"] = "/ee/v1/interact?configId=c&requestId=zzz";
    expect(diffs(compareRequest(a, b))).toEqual([]);
    b.url = "https://e.example/ee/v1/interact?configId=d&requestId=zzz"; b.headers[":path"] = "/ee/v1/interact?configId=d&requestId=zzz";
    expect(diffs(compareRequest(a, b))).toContain(":path?configId");
  });
});
