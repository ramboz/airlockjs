// Spec 072-07: the pure stats, trace and chart helpers behind demos/eds-target/perf/perf-072.mjs.
import { describe as suite, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootstrapMedianDiff, claimMarker, hubArmMismatch, hubFallbackOf, createStopRule, cumulativeLayoutShift, describe, groupStats, LIVE_HOSTS, liveRefusals, liveRoute, MAX_LIVE_LOADS,
  edgeErrorCount, tagArmMismatch, thirdPartyCounts, outputLeakFindings, parseMode, plannedLoads, quantile, renderChartSvg, schedule, SMOKE_LOADS, smokeOk, spentMarkers, spentReasons, summarizeTrace, totalBlockingTime,
} from "../demos/eds-target/perf/perf-072-core.mjs";

suite("072-07 perf core: stats", () => {
  it("interpolates quantiles and ignores non-numbers", () => {
    expect(quantile([4, 1, 3, 2, null, NaN], 0.5)).toBe(2.5);
    expect(quantile([10, 20, 30, 40, 50], 0.75)).toBe(40);
    expect(quantile([], 0.5)).toBeNull();
    expect(describe([5, 1, 3, undefined])).toEqual({ n: 3, median: 3, p25: 2, p75: 4, min: 1, max: 5 });
  });

  it("bootstraps the median difference (b - a) reproducibly, with the point estimate inside the interval", () => {
    const a = [100, 102, 98, 101, 99, 103, 97];
    const b = a.map((x) => x + 50);
    const r = bootstrapMedianDiff(a, b);
    expect(r.diff).toBe(50);
    expect(r.lo).toBeLessThanOrEqual(50);
    expect(r.hi).toBeGreaterThanOrEqual(50);
    expect(bootstrapMedianDiff(a, b)).toEqual(r);
    expect(bootstrapMedianDiff([], b)).toBeNull();
  });

  it("groups rows by profile and variant, and by hero arm on request", () => {
    const rows = [
      { profile: "m", variant: "airlock", arm: "A", lcp: 1 }, { profile: "m", variant: "airlock", arm: "B", lcp: 3 },
      { profile: "m", variant: "direct", arm: "A", lcp: 2 },
    ];
    expect(groupStats(rows, ["lcp"])["m|airlock"].lcp.median).toBe(2);
    const byArm = groupStats(rows, ["lcp"], { byArm: true });
    expect(Object.keys(byArm).sort()).toEqual(["m|airlock|A", "m|airlock|B", "m|direct|A"]);
  });
});

suite("072-07 perf core: schedule", () => {
  it("interleaves every variant once per round and profile, alternating profiles, deterministically", () => {
    const plan = schedule({ runs: 4, variants: ["airlock", "direct"], profiles: ["mobile", "desktop"], seed: 3 });
    expect(plan).toHaveLength(16);
    for (let i = 0; i < plan.length; i += 2) {
      expect(plan[i].profile).toBe(plan[i + 1].profile);
      expect(new Set([plan[i].variant, plan[i + 1].variant])).toEqual(new Set(["airlock", "direct"]));
      expect(plan[i].profile).toBe(i % 4 === 0 ? "mobile" : "desktop");
    }
    expect(schedule({ runs: 4, variants: ["airlock", "direct"], profiles: ["mobile", "desktop"], seed: 3 })).toEqual(plan);
    const firsts = new Set(plan.filter((_, i) => i % 2 === 0).map((s) => s.variant));
    expect(firsts.size).toBe(2); // the order inside a round is shuffled, not fixed
  });
});

suite("072-07 perf core: web vitals from entries", () => {
  it("TBT sums the part of each long task over 50 ms from FCP on", () => {
    expect(totalBlockingTime([{ start: 10, duration: 200 }, { start: 100, duration: 80 }, { start: 300, duration: 50 }], 50)).toBe(30);
    expect(totalBlockingTime([], 0)).toBe(0);
  });

  it("CLS is the worst session window and skips shifts after input", () => {
    const shifts = [
      { start: 0, value: 0.1 }, { start: 500, value: 0.1 }, // one window: 0.2
      { start: 2000, value: 0.05 }, // gap > 1 s: new window
      { start: 2100, value: 0.5, hadRecentInput: true },
    ];
    expect(cumulativeLayoutShift(shifts)).toBeCloseTo(0.2);
    expect(cumulativeLayoutShift([])).toBe(0);
  });
});

suite("072-07 perf core: trace summary", () => {
  const M = (pid, tid, name) => ({ ph: "M", name: "thread_name", pid, tid, args: { name } });
  const X = (pid, tid, name, ts, dur, tdur) => ({ ph: "X", pid, tid, name, ts, dur, ...(tdur === undefined ? {} : { tdur }) });
  const events = [
    M(1, 1, "CrRendererMain"), M(1, 2, "DedicatedWorker thread"), M(9, 1, "CrRendererMain"),
    { ph: "X", name: "ResourceSendRequest", pid: 1, tid: 1, ts: 1000, dur: 1, args: { data: { resourceType: "Document", url: "https://site/direct.html" } } },
    X(1, 1, "RunTask", 500, 5000), // before the document request: ignored
    X(1, 1, "RunTask", 2000, 10000, 8000), X(1, 1, "ThreadControllerImpl::RunTask", 2100, 9000), X(1, 1, "v8.compile", 2200, 3000),
    X(1, 1, "EvaluateScript", 6000, 4000), X(1, 1, "FunctionCall", 6500, 1000), // nested: counted once
    X(1, 2, "RunTask", 20000, 30000, 5000), X(1, 2, "EvaluateScript", 20000, 30000),
    X(9, 1, "RunTask", 2000, 99000), // another renderer: ignored
  ];

  it("finds the page renderer by its document request and splits main and worker time", () => {
    const t = summarizeTrace(events, { documentUrl: "https://site/direct.html" });
    expect(t.navStartTs).toBe(1000);
    expect(t.main).toEqual({ busyMs: 10, cpuMs: 8, parseCompileMs: 3, scriptEvalMs: 4 });
    expect(t.worker).toEqual({ busyMs: 30, cpuMs: 5, parseCompileMs: 0, scriptEvalMs: 30 });
  });

  it("stops counting at endTs", () => {
    const t = summarizeTrace(events, { documentUrl: "https://site/direct.html", endTs: 15000 });
    expect(t.worker.busyMs).toBe(0);
    expect(t.main.busyMs).toBe(10);
  });
});

suite("072-07 perf core: chart", () => {
  it("renders a self-contained SVG with one bar per variant and profile, and escapes text", () => {
    const stats = { "mobile|airlock": { lcp: describe([1, 2, 3]) }, "mobile|direct": { lcp: describe([2, 3, 4]) } };
    const svg = renderChartSvg(stats, { metrics: [{ key: "lcp", label: "LCP <ms>" }], profiles: ["mobile"], variants: ["airlock", "direct"], title: "a & b" });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("a &amp; b");
    expect(svg).toContain("LCP &lt;ms&gt;");
    expect(svg.match(/<rect x=/g)).toHaveLength(2);
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
});

suite("072-07 perf runner: shaping proxy", () => {
  it("delivers every queued byte before forwarding the upstream's FIN", async () => {
    const { createServer, connect } = await import("node:net");
    const { startShapingProxy } = await import("../demos/eds-target/perf/perf-072.mjs");
    const body = Buffer.alloc(400 * 1024, 7);
    const upstream = createServer((s) => s.end(body));
    await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
    const proxy = await startShapingProxy({ rttMs: 20, downKbps: 8192, upKbps: 8192, route: () => ({ host: "127.0.0.1", port: upstream.address().port }) });
    try {
      const got = await new Promise((resolve, reject) => {
        const c = connect(proxy.port, "127.0.0.1", () => c.write("CONNECT x.test:443 HTTP/1.1\r\nHost: x.test:443\r\n\r\n"));
        let buf = Buffer.alloc(0);
        c.on("data", (d) => { buf = Buffer.concat([buf, d]); });
        c.on("end", () => resolve(buf.subarray(buf.indexOf("\r\n\r\n") + 4).length));
        c.on("error", reject);
      });
      expect(got).toBe(body.length);
    } finally {
      await proxy.close();
      upstream.close();
    }
  }, 15000);
});

suite("072-07 perf runner: shaping proxy shutdown", () => {
  it("closes even when an upstream ignores the client's FIN", async () => {
    const { createServer, connect } = await import("node:net");
    const { startShapingProxy } = await import("../demos/eds-target/perf/perf-072.mjs");
    const upstream = createServer({ allowHalfOpen: true }, (s) => { s.on("data", () => {}); s.on("end", () => {}); });
    await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
    const proxy = await startShapingProxy({ rttMs: 20, downKbps: 8192, upKbps: 8192, route: () => ({ host: "127.0.0.1", port: upstream.address().port }) });
    const c = connect(proxy.port, "127.0.0.1", () => c.write("CONNECT x.test:443 HTTP/1.1\r\nHost: x.test:443\r\n\r\n"));
    c.on("error", () => {});
    await new Promise((r) => c.once("data", r));
    c.end();
    await new Promise((r) => setTimeout(r, 100));
    const closed = await Promise.race([proxy.close().then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
    upstream.close();
    expect(closed).toBe(true);
  }, 10000);
});

suite("072-07 live-mode guards", () => {
  const ok = { env: { AIRLOCK_PERF_072_LIVE_GRANT: "1", AIRLOCK_072_GO_SHA: "abc123" }, head: "abc123", dirty: false, spent: [], loads: 102 };

  it("accepts only offline or live as the mode", () => {
    expect(parseMode("offline")).toBe("offline");
    expect(parseMode("live")).toBe("live");
    for (const m of ["Live", "prod", "", undefined, "--runs"]) expect(parseMode(m)).toBeNull();
  });

  it("routes only the four allowlisted hosts on 443 and refuses everything else", () => {
    expect(LIVE_HOSTS).toEqual(["main--airlock-eds-demo--adobe-rnd.aem.page", "edge.adobedc.net", "adobedc.demdex.net", "ot.aem.live"]);
    for (const h of LIVE_HOSTS) expect(liveRoute(h, 443)).toEqual({ host: h, port: 443 });
    expect(liveRoute("EDGE.ADOBEDC.NET", 443)).toEqual({ host: "edge.adobedc.net", port: 443 });
    expect(liveRoute("edge.adobedc.net", 80)).toBeNull();
    for (const h of ["main--other--adobe-rnd.aem.page", "assets.adobedtm.com", "edge.adobedc.net.evil.test", "127.0.0.1", "rum.hlx.page"]) expect(liveRoute(h, 443)).toBeNull();
  });

  it("counts the smoke loads into the plan and caps it at 200", () => {
    expect(SMOKE_LOADS).toBe(2);
    expect(MAX_LIVE_LOADS).toBe(200);
    expect(plannedLoads({ runs: 25, variants: 2, profiles: 2 })).toBe(102);
    expect(liveRefusals({ ...ok, loads: 200 })).toEqual([]);
    expect(liveRefusals({ ...ok, loads: 201 })).toEqual(["plan of 201 loads exceeds the 200-load cap"]);
    expect(liveRefusals({ ...ok, runs: 0 })).toEqual(["--runs must be a positive integer"]);
    expect(liveRefusals({ ...ok, runs: 2.5 })).toEqual(["--runs must be a positive integer"]);
  });

  it("refuses without the grant, off the GO SHA, on a dirty tree or once spent", () => {
    expect(liveRefusals(ok)).toEqual([]);
    expect(liveRefusals({ ...ok, env: { AIRLOCK_072_GO_SHA: "abc123" } })).toEqual(["no owner grant (AIRLOCK_PERF_072_LIVE_GRANT=1)"]);
    expect(liveRefusals({ ...ok, env: { AIRLOCK_PERF_072_LIVE_GRANT: "1" } })).toEqual(["HEAD is not AIRLOCK_072_GO_SHA"]);
    expect(liveRefusals({ ...ok, head: "def456" })).toEqual(["HEAD is not AIRLOCK_072_GO_SHA"]);
    expect(liveRefusals({ ...ok, dirty: true })).toEqual(["dirty worktree"]);
    expect(liveRefusals({ ...ok, spent: ["worktree marker"] })).toEqual(["run already spent: worktree marker"]);
  });

  it("refuses --warm in live mode (the priming load would double the traffic past the cap)", () => {
    const ok = { env: { AIRLOCK_PERF_072_LIVE_GRANT: "1", AIRLOCK_072_GO_SHA: "abc" }, head: "abc", dirty: false, loads: 10, runs: 2 };
    expect(liveRefusals(ok)).toEqual([]);
    expect(liveRefusals({ ...ok, warm: true }).join()).toMatch(/--warm is not allowed in live mode/);
  });

  it("uses 072-08 specific spent markers, not 072-07's", () => {
    const m = spentMarkers({ root: "/r", home: "/h" });
    expect(Object.values(m).every((p) => p.includes("072-08") || p.includes("perf-072-08"))).toBe(true);
    expect(Object.values(m).some((p) => p.includes("072-07"))).toBe(false);
  });

  it("finds every spent marker", () => {
    const d = mkdtempSync(join(tmpdir(), "perf072-"));
    const markers = { "worktree marker": join(d, "a"), "shared marker": join(d, "b"), "report written": join(d, "c") };
    expect(spentReasons(markers)).toEqual([]);
    writeFileSync(markers["shared marker"], "x");
    writeFileSync(markers["report written"], "x");
    expect(spentReasons(markers)).toEqual(["shared marker", "report written"]);
  });

  it("stops after more than 10 consecutive failed loads", () => {
    const rule = createStopRule();
    for (let i = 0; i < 10; i++) expect(rule.record({ done: false })).toBeNull();
    expect(rule.record({ done: false, error: "Error" })).toBe("more than 10 consecutive failed loads");
    const reset = createStopRule();
    for (let i = 0; i < 10; i++) reset.record({ done: false });
    expect(reset.record({ done: true, edgeErrors: 0 })).toBeNull();
    for (let i = 0; i < 10; i++) expect(reset.record({ done: false })).toBeNull();
  });

  it("counts a load where martech failed as a failed load", () => {
    const rule = createStopRule();
    for (let i = 0; i < 10; i++) expect(rule.record({ done: true, failed: true, edgeErrors: 0 })).toBeNull();
    expect(rule.record({ done: true, failed: true, edgeErrors: 0 })).toBe("more than 10 consecutive failed loads");
  });

  it("treats a failed Edge call, a status >= 400 and a 207 (an upstream such as Target failed) as Edge errors", () => {
    const edge = (o) => ({ edge: true, ...o });
    expect(edgeErrorCount([edge({ status: 200 }), edge({ status: 204 }), { edge: false, status: 500 }])).toBe(0);
    expect(edgeErrorCount([edge({ status: 207 }), edge({ status: 404 }), edge({ failed: true }), edge({ status: 503 })])).toBe(4);
  });

  it("passes a smoke load only with a hero, no martech failure and no Edge error", () => {
    const good = { done: true, heroShown: 900, failed: false, edgeErrors: 0 };
    expect(smokeOk(good)).toBe(true);
    for (const bad of [{ done: false }, { heroShown: null }, { failed: true }, { edgeErrors: 1 }, { error: "Error" }]) expect(smokeOk({ ...good, ...bad })).toBe(false);
  });

  it("stops once Edge errors hit more than 20% of loads, from the 10th load on", () => {
    const rule = createStopRule();
    for (let i = 0; i < 3; i++) expect(rule.record({ done: true, edgeErrors: 1 })).toBeNull();
    for (let i = 0; i < 6; i++) expect(rule.record({ done: true, edgeErrors: 0 })).toBeNull();
    expect(rule.record({ done: true, edgeErrors: 0 })).toBe("Edge errors on more than 20% of loads");
    const under = createStopRule();
    for (let i = 0; i < 2; i++) under.record({ done: true, edgeErrors: 2 });
    for (let i = 0; i < 20; i++) expect(under.record({ done: true, edgeErrors: 0 })).toBeNull();
  });

  it("flags secrets, IDs, URLs and local paths in outputs, and passes numbers-only output", () => {
    expect(outputLeakFindings('{"lcp":2664,"arm":"Challenger hero","chrome":"Google Chrome 140"}', { secrets: ["s3cr3t-value"] })).toEqual([]);
    expect(outputLeakFindings('<svg xmlns="http://www.w3.org/2000/svg"></svg>', { secrets: [] })).toEqual([]);
    expect(outputLeakFindings("x s3cr3t-value y", { secrets: ["s3cr3t-value"] })).toContain("secret-value");
    expect(outputLeakFindings("ds 0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0", { secrets: [] })).toContain("uuid");
    expect(outputLeakFindings("see https://edge.adobedc.net/ee/v1/interact", { secrets: [] })).toContain("url");
    expect(outputLeakFindings("/Users/someone/x", { secrets: [] })).toContain("local-path");
    expect(outputLeakFindings("DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", { secrets: [] })).toContain("org-shape");
  });

  it("the CLI refuses an unknown mode, live without the grant and a plan over the cap, before any marker or browser", () => {
    const cli = (args, env = {}) => spawnSync(process.execPath, ["demos/eds-target/perf/perf-072.mjs", ...args], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env } });
    const marker = "rig/out/perf-072/live-072-08.started";
    const had = existsSync(marker);
    const bogus = cli(["--mode", "prod"]);
    expect(bogus.status).toBe(1);
    expect(bogus.stderr).toMatch(/--mode must be offline or live/);
    const noGrant = cli(["--mode", "live", "--runs", "1"]);
    expect(noGrant.status).toBe(1);
    expect(noGrant.stderr).toMatch(/no owner grant/);
    const over = cli(["--mode", "live", "--runs", "50"], { AIRLOCK_PERF_072_LIVE_GRANT: "1" });
    expect(over.status).toBe(1);
    expect(over.stderr).toMatch(/plan of 202 loads exceeds the 200-load cap/);
    expect(over.stdout).not.toMatch(/loads \(/);
    const typo = cli(["--mode", "live", "--runs", "1", "--profiles", "mobile,dekstop"], { AIRLOCK_PERF_072_LIVE_GRANT: "1" });
    expect(typo.status).toBe(1);
    expect(typo.stderr).toMatch(/unknown profile "dekstop"/);
    expect(existsSync(marker)).toBe(had);
  });

  it("claims a spent marker atomically: the second claim on the same path fails", () => {
    const dir = mkdtempSync(join(tmpdir(), "perf-072-marker-"));
    const p = join(dir, "nested", "live.started");
    expect(claimMarker(p, "first")).toBe(true);
    expect(claimMarker(p, "second")).toBe(false);
    expect(readFileSync(p, "utf8")).toBe("first");
  });
});

suite("072-08 S6d: hub arm guard", () => {
  it("a hub run that did not adopt its early session reports a fallback, so it never becomes a median", () => {
    const ok = { hubSession: true, hubFallback: null, earlyFallback: null, earlyAdopted: true };
    expect(hubArmMismatch("hub", true, hubFallbackOf(ok))).toBe(false);
    expect(hubArmMismatch("hub", true, hubFallbackOf({ ...ok, earlyAdopted: false }))).toBe(true);
    expect(hubArmMismatch("hub", true, hubFallbackOf({ ...ok, earlyFallback: "does not match" }))).toBe(true);
    expect(hubFallbackOf({ ...ok, hubFallback: "invalid hub config" })).toBe("invalid hub config");
  });
  it("flags a hub run that fell back or never opted in, and any other arm that took the hub path", () => {
    expect(hubArmMismatch("hub", true, null)).toBe(false);
    expect(hubArmMismatch("hub", true, "invalid hub config")).toBe(true);
    expect(hubArmMismatch("hub", false, null)).toBe(true);
    expect(hubArmMismatch("airlock", false, null)).toBe(false);
    expect(hubArmMismatch("airlock", true, null)).toBe(true);
  });
});

suite("072-08 f-4f: four-arm guards", () => {
  const req = (host) => ({ host, path: "/x" });
  const tpFull = thirdPartyCounts([req("www.google-analytics.com"), req("www.google.com"), req("www.facebook.com"), req("static.heatmap-demo.example"), req("cmp.consent-demo.example"), req("www.googletagmanager.com"), req("connect.facebook.net"), req("edge.adobedc.net")]);

  it("counts third-party requests by vendor kind and ignores every other host", () => {
    expect(tpFull).toMatchObject({ ga: 1, ads: 1, fb: 1, heatmap: 1, cmp: 1, gtag: 1, fbevents: 1 });
    expect(Object.values(thirdPartyCounts([req("edge.adobedc.net")])).every((n) => n === 0)).toBe(true);
  });
  it("a tag arm that did not send every vendor beacon fails, so a missing tag never flatters an arm", () => {
    for (const variant of ["launch", "airlock-tags", "hub-tags-returning"]) {
      expect(tagArmMismatch(variant, { tp: tpFull, satellite: variant.startsWith("launch"), tagsFailed: null })).toBeNull();
      expect(tagArmMismatch(variant, { tp: { ...tpFull, heatmap: 0 }, satellite: true, tagsFailed: null })).toMatch(/heatmap/);
      expect(tagArmMismatch(variant, { tp: { ...tpFull, ga: 0 }, satellite: true, tagsFailed: null })).toMatch(/ga/);
    }
    expect(tagArmMismatch("airlock-tags", { tp: tpFull, satellite: false, tagsFailed: "boom" })).toMatch(/boom/);
    expect(tagArmMismatch("launch", { tp: tpFull, satellite: false, tagsFailed: null })).toMatch(/satellite/);
  });
  it("arms without tags must not carry any third-party traffic", () => {
    for (const variant of ["vanilla", "direct", "airlock", "hub-returning"]) {
      expect(tagArmMismatch(variant, { tp: thirdPartyCounts([]), satellite: false, tagsFailed: null })).toBeNull();
      expect(tagArmMismatch(variant, { tp: tpFull, satellite: false, tagsFailed: null })).toMatch(/unexpected third-party/);
    }
  });
  it("the cold consent banner is only expected when no CMP choice is stored", () => {
    const { cmp, ...noCmp } = tpFull;
    expect(tagArmMismatch("launch-returning", { tp: { ...noCmp, cmp: 0 }, satellite: true, tagsFailed: null })).toBeNull();
    expect(tagArmMismatch("launch", { tp: { ...noCmp, cmp: 0 }, satellite: true, tagsFailed: null })).toMatch(/cmp/);
  });
});

import { PARITY_ALLOWED, PARITY_OPTIONAL, enforceTagParity, failedVendorScripts, requestBodyFields, parseVariant, summarizeInteraction, tagEventKey, tagEvents, tagEventParity, tagArmMismatch as tierMismatch } from "../demos/eds-target/perf/perf-072-core.mjs";
suite("072-08 f-4g: tier variants and tag-event parity", () => {
  it("parses <base>[@tier][-returning]", () => {
    expect(parseVariant("launch@M")).toEqual({ base: "launch", tier: "M", returning: false });
    expect(parseVariant("hub-tags@L-returning")).toEqual({ base: "hub-tags", tier: "L", returning: true });
    expect(parseVariant("direct")).toEqual({ base: "direct", tier: null, returning: false });
  });
  it("keys tag events by what the vendor calls them and ignores script fetches and config pings", () => {
    expect(tagEventKey({ host: "www.google-analytics.com", path: "/g/collect", query: "en=page_view" })).toBe("ga:page_view");
    expect(tagEventKey({ host: "www.google-analytics.com", path: "/g/collect", query: "v=2" })).toBeNull();
    expect(tagEventKey({ host: "bat.bing.com", path: "/action/0", query: "evt=custom" })).toBe("bing:custom");
    expect(tagEventKey({ host: "bat.bing.com", path: "/bat.js", query: "" })).toBeNull();
    expect(tagEventKey({ host: "widget.chat-demo.example", path: "/widget.js", query: "" })).toBeNull();
    expect(tagEventKey({ host: "widget.chat-demo.example", path: "/ping", query: "" })).toBe("chat");
    expect(tagEventKey({ host: "px.ads.linkedin.com", path: "/c", query: "conversionId=1" })).toBe("linkedin:lead");
    expect(tagEventKey({ host: "www.googletagmanager.com", path: "/gtag/js", query: "" })).toBeNull();
    expect(tagEvents([{ host: "www.facebook.com", path: "/tr", query: "ev=Lead" }, { host: "www.facebook.com", path: "/tr", query: "ev=Lead" }])).toEqual({ "fb:Lead": 2 });
  });
  it("flags a differing count unless the key is documented as allowed", () => {
    expect(tagEventParity({ "ads:page_view": 2 }, { "ads:page_view": 1 })).toEqual(["ads:page_view: 2 vs 1"]);
    expect(tagEventParity({ heatmap: 2 }, { heatmap: 1 }, { heatmap: "timing" })).toEqual([]);
    expect(tagEventParity({ "ga:scroll": 4 }, { "ga:scroll": 1 }, PARITY_ALLOWED, PARITY_OPTIONAL)).toEqual(["ga:scroll: 4 vs 1"]);
    expect(tagEventParity({ chat: 1 }, { chat: 2 }, PARITY_ALLOWED, PARITY_OPTIONAL)).toEqual(["chat: 1 vs 2"]);
    expect(tagEventParity({ "fb:Lead": 1 }, {})).toEqual(["fb:Lead: 1 vs 0"]);
  });
  it("requires each tier's vendor traffic", () => {
    const tp = { ga: 1, ads: 1, fb: 1, heatmap: 1, linkedin: 0, bing: 0, chat: 0, video: 0, cmp: 0 };
    expect(tierMismatch("launch@S-returning", { tp, satellite: true })).toBeNull();
    expect(tierMismatch("hub-tags@M-returning", { tp, satellite: true })).toMatch(/linkedin, bing, chat/);
  });
  it("counts one event per line of a batched GA4 POST body", () => {
    const body = "en=scroll&epn.percent_scrolled=25\r\nen=scroll&epn.percent_scrolled=50\r\nen=page_view";
    expect(tagEvents([{ host: "www.google-analytics.com", path: "/g/collect", query: "?v=2&tid=G-1", body }])).toEqual({ "ga:page_view": 1, "ga:scroll": 2 });
  });
  it("an allowed key may differ in count but never in presence", () => {
    const allowed = { "ga:scroll": "x" };
    expect(tagEventParity({ "ga:scroll": 4 }, { "ga:scroll": 1 }, allowed)).toEqual([]);
    expect(tagEventParity({ "ga:scroll": 4 }, {}, allowed)).toEqual(["ga:scroll: 4 vs 0"]);
    expect(tagEventParity({ "ga:user_engagement": 2 }, {}, {}, { "ga:user_engagement": "timer" })).toEqual([]);
    // Optional means presence-optional: Launch's old double fire (2 vs 1) is still a mismatch.
    expect(tagEventParity({ "ga:user_engagement": 2 }, { "ga:user_engagement": 1 }, {}, { "ga:user_engagement": "timer" })).toEqual(["ga:user_engagement: 2 vs 1"]);
    expect(tagEventParity({ "ga:scroll": 2 }, {}, {}, { "ga:user_engagement": "timer" })).toEqual(["ga:scroll: 2 vs 0"]);
    expect(tagEventParity({}, { heatmap: 1 }, { heatmap: "x" })).toEqual(["heatmap: 0 vs 1"]);
  });
  it("enforceTagParity fails a load that drops an allowed key, and keeps the others", () => {
    const ev = { "ads:page_view": 1, "ga:scroll": 4, heatmap: 2, chat: 1 };
    const row = (variant, tagEvents, seq) => ({ variant, profile: "desktop", seq, done: true, failed: false, tagEvents });
    const rows = [row("launch@M", ev, 1), row("launch@M", ev, 2), row("launch@M", ev, 3), row("airlock-tags@M", { ...ev, heatmap: 1 }, 4), row("hub-tags@M", { "ads:page_view": 1, "ga:scroll": 4, chat: 1 }, 5), row("airlock-tags@M", { ...ev, "ga:scroll": 1 }, 6)];
    const { mismatches } = enforceTagParity(rows);
    expect(mismatches.map((m) => m.seq)).toEqual([5, 6]);
    expect(rows[4]).toMatchObject({ done: false, failed: true });
    expect(rows[5]).toMatchObject({ done: false, failed: true });
    expect(rows[3].done).toBe(true);
  });
  suite("the optional key is compared across every load of the group, whatever the modal Launch signature is", () => {
    const UE = "ga:user_engagement";
    const base = { "ads:page_view": 1, "ga:scroll": 4, heatmap: 1 };
    const row = (variant, tagEvents, seq) => ({ variant, profile: "desktop", seq, done: true, failed: false, tagEvents });
    const launch = (n) => Array.from({ length: n }, (_, i) => row("launch@M", base, i));
    it("catches Launch 2 vs Airlock 1 when the modal Launch signature lacks the key", () => {
      const rows = [...launch(3), row("launch@M", { ...base, [UE]: 2 }, 10), row("launch@M", { ...base, [UE]: 2 }, 11), row("airlock-tags@M", { ...base, [UE]: 1 }, 20), row("airlock-tags@M", { ...base, [UE]: 1 }, 21)];
      const { mismatches } = enforceTagParity(rows);
      expect(mismatches.map((m) => m.seq).sort()).toEqual([20, 21]);
    });
    it("catches a single Airlock load at 2 when the others send 1", () => {
      const rows = [...launch(3), row("launch@M", { ...base, [UE]: 1 }, 10), row("airlock-tags@M", { ...base, [UE]: 1 }, 20), row("airlock-tags@M", { ...base, [UE]: 2 }, 21)];
      expect(enforceTagParity(rows).mismatches.map((m) => m.seq)).toEqual([21]);
    });
    it("fails the run when a tag arm never sends the key while another does", () => {
      const rows = [...launch(2), row("launch@M", { ...base, [UE]: 1 }, 10), row("airlock-tags@M", base, 20), row("airlock-tags@M", base, 21)];
      const r = enforceTagParity(rows);
      expect(r.presence[UE]).toEqual({ launch: { present: 1, loads: 3 }, "airlock-tags": { present: 0, loads: 2 } });
      expect(r.armFailures).toEqual([`airlock-tags never sent ${UE} in 2 loads while another arm did`]);
    });
    it("passes when nobody sends the key, or all agree", () => {
      expect(enforceTagParity([...launch(2), row("airlock-tags@M", base, 20)])).toMatchObject({ mismatches: [], armFailures: [] });
      expect(enforceTagParity([row("launch@M", { ...base, [UE]: 1 }, 1), row("airlock-tags@M", { ...base, [UE]: 1 }, 2)])).toMatchObject({ mismatches: [], armFailures: [] });
    });
  });
  it("a failed vendor script load fails the tag arm", () => {
    const reqs = [{ host: "static.heatmap-demo.example", path: "/recorder.js", failed: true }, { host: "static.heatmap-demo.example", path: "/recorder2.js", failed: false }, { host: "www.google-analytics.com", path: "/g/collect", failed: true }, { host: "example.test", path: "/x.js", failed: true }];
    expect(failedVendorScripts(reqs)).toEqual(["static.heatmap-demo.example/recorder.js"]);
    expect(tierMismatch("launch@S", { tp: { ga: 1, ads: 1, fb: 1, heatmap: 1, cmp: 1 }, satellite: true, tagsFailed: null, scriptsFailed: ["x.example/recorder.js"] })).toMatch(/vendor script failed/);
  });
  it("records a missing POST body as missing, not as empty", () => {
    expect(requestBodyFields({ postData: "a=1", hasPostData: true })).toEqual({ body: "a=1", bodyMissing: false });
    expect(requestBodyFields({ hasPostData: true })).toEqual({ body: "", bodyMissing: true });
    expect(requestBodyFields({})).toEqual({ body: "", bodyMissing: false });
  });
  it("honors the query name beside a body, and flags JSON or unreadable bodies instead of dropping them", () => {
    const base = { host: "www.google-analytics.com", path: "/g/collect", query: "?v=2&en=page_view" };
    expect(tagEvents([{ ...base, body: "_ss=1&_fv=1" }])).toEqual({ "ga:page_view": 1 });
    expect(tagEvents([{ ...base, body: '{"events":[{"name":"x"}]}' }])).toEqual({ "ga:json-body": 1 });
    expect(tagEvents([{ ...base, body: "", bodyMissing: true }])).toEqual({ "ga:body-missing": 1 });
    expect(tagEventParity({ "ga:page_view": 1 }, { "ga:body-missing": 1 }, PARITY_ALLOWED, PARITY_OPTIONAL)).toHaveLength(2);
  });
  it("summarizes the interaction: click duration separate from the longest event", () => {
    const ix = [{ name: "pointerdown", duration: 16, start: 10, processingStart: 12, processingEnd: 14 }, { name: "click", duration: 8, start: 20, processingStart: 20, processingEnd: 25 }];
    expect(summarizeInteraction(ix, [{ duration: 60 }])).toMatchObject({ ixEvents: 2, ixDurationMs: 16, ixClickDurationMs: 8, ixProcessingMs: 5, ixLongTaskCount: 1, ixLongTaskMs: 60 });
    expect(summarizeInteraction([], [])).toMatchObject({ ixDurationMs: 0, ixClickDurationMs: 0 });
  });
});
