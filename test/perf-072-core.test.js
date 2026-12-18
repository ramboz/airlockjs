// Spec 072-07: the pure stats, trace and chart helpers behind rig/perf-072.mjs.
import { describe as suite, expect, it } from "vitest";
import {
  bootstrapMedianDiff, cumulativeLayoutShift, describe, groupStats, quantile, renderChartSvg, schedule, summarizeTrace, totalBlockingTime,
} from "../rig/perf-072-core.mjs";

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
    const { startShapingProxy } = await import("../rig/perf-072.mjs");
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
    const { startShapingProxy } = await import("../rig/perf-072.mjs");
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
