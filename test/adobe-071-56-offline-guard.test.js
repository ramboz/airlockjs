// 071-56 AC2: the offline guard fails a run on any request that is not served from a recorded fixture
// or a static repo file, for every request class. Run under vitest.offline.config.js with
// AIRLOCK_REAL_CHROMIUM=1; skipped otherwise.
import http from "node:http";
import net from "node:net";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { chromium } from "playwright";
import { assertClean, clearViolations, launchArgsUsed, violations } from "./helpers/offline-guard.js";

const guarded = process.env.AIRLOCK_REAL_CHROMIUM === "1" && globalThis.__airlockOfflineGuard === true;
const T = 30000;
const kinds = () => violations().map((v) => v.kind);

/** The run-level proof: the guard throws from its afterEach hook while a violation stands. */
function expectRunFails(kind) {
  expect(kinds()).toContain(kind);
  expect(() => assertClean()).toThrow(/offline guard/);
  clearViolations();
  expect(() => assertClean()).not.toThrow();
}

describe.runIf(guarded)("071-56 offline guard (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });
  afterEach(() => clearViolations());

  const fresh = async (opts) => {
    const context = await browser.newContext(opts);
    return { context, page: await context.newPage() };
  };

  it("navigation to a non-fixture origin fails the run", async () => {
    const { context, page } = await fresh();
    await page.goto("http://nonfixture.invalid/").catch(() => {});
    expectRunFails("request");
    await context.close();
  }, T);

  it("a subresource request to a non-fixture origin fails the run", async () => {
    const { context, page } = await fresh();
    await page.route("http://fixture.test/", (r) => r.fulfill({ contentType: "text/html", body: "" }));
    await page.goto("http://fixture.test/");
    await page.evaluate(() => { const i = new Image(); i.src = "http://nonfixture.invalid/p.png"; return new Promise((res) => setTimeout(res, 300)); });
    expectRunFails("request");
    await context.close();
  }, T);

  it("fetch/XHR to a non-fixture origin fails the run", async () => {
    const { context, page } = await fresh();
    await page.route("http://fixture.test/", (r) => r.fulfill({ contentType: "text/html", body: "" }));
    await page.goto("http://fixture.test/");
    await page.evaluate(() => fetch("http://nonfixture.invalid/x").catch(() => {}));
    expectRunFails("request");
    await context.close();
  }, T);

  it("a request issued from a worker fails the run", async () => {
    const { context, page } = await fresh();
    await page.route("http://fixture.test/", (r) => r.fulfill({ contentType: "text/html", body: "" }));
    await page.goto("http://fixture.test/");
    await page.evaluate(() => new Promise((res) => {
      const w = new Worker(URL.createObjectURL(new Blob(["fetch('http://nonfixture.invalid/w').catch(()=>{});postMessage(1)"])));
      w.onmessage = () => setTimeout(res, 300);
    }));
    expectRunFails("request");
    await context.close();
  }, T);

  it("a WebSocket to a non-fixture origin fails the run", async () => {
    const { context, page } = await fresh();
    await page.route("http://fixture.test/", (r) => r.fulfill({ contentType: "text/html", body: "" }));
    await page.goto("http://fixture.test/");
    await page.evaluate(() => new Promise((res) => { const s = new WebSocket("ws://nonfixture.invalid/s"); s.onerror = s.onclose = () => res(); setTimeout(res, 1000); }));
    expectRunFails("websocket");
    await context.close();
  }, T);

  it("a page that tries to register a service worker cannot (blocked at the context)", async () => {
    const { context, page } = await fresh();
    await page.route("http://localhost:4000/**", (r) => r.fulfill({ contentType: r.request().url().endsWith("sw.js") ? "text/javascript" : "text/html", body: "" }));
    await page.goto("http://localhost:4000/");
    await page.evaluate(() => navigator.serviceWorker.register("/sw.js").then(() => "registered", () => "blocked"));
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);
    expect(context.serviceWorkers()).toHaveLength(0);
    await context.close();
  }, T);

  it("Chromium background networking is disabled at launch", () => {
    const args = launchArgsUsed().join(" ");
    for (const flag of ["--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings", "--disable-domain-reliability", "--host-resolver-rules="]) {
      expect(args).toContain(flag);
    }
  });

  it("a page-level handler that fulfils a non-fixture body is recorded and the test is ineligible", async () => {
    const { context, page } = await fresh();
    await page.route("**/*", (r) => r.fulfill({ contentType: "application/json", body: '{"invented":true}' }));
    await page.goto("http://fixture.test/").catch(() => {});
    expectRunFails("synthetic-fulfil");
    await context.close();
  }, T);

  it("a page-level handler that continue()s fails the run (it would reach the network)", async () => {
    const { context, page } = await fresh();
    await page.route("**/*", (r) => r.continue());
    await page.goto("http://nonfixture.invalid/").catch(() => {});
    expectRunFails("continue");
    await context.close();
  }, T);

  it("a context-level handler that continue()s fails the run", async () => {
    const { context, page } = await fresh();
    await context.route("**/*", (r) => r.continue());
    await page.goto("http://nonfixture.invalid/").catch(() => {});
    expectRunFails("continue");
    await context.close();
  }, T);

  it("a loopback harness origin does not proxy: route.fetch() to it fails the run", async () => {
    const server = http.createServer((_q, s) => { s.end("proxied"); });
    await new Promise((res) => server.listen(0, "127.0.0.1", res));
    const { port } = server.address();
    const { context, page } = await fresh();
    await page.route("http://fixture.test/**", (r) => r.fetch({ url: `http://127.0.0.1:${port}/` }).then((resp) => r.fulfill({ response: resp })).catch(() => {}));
    await page.goto("http://fixture.test/").catch(() => {});
    expectRunFails("fetch");
    await context.close();
    await new Promise((res) => server.close(res));
  }, T);

  it("a fulfil of a recorded fixture body is allowed and classified as fixture", async () => {
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/adobe-capture/s3-base.json", import.meta.url), "utf8"));
    const rec = fixture.requests.find((r) => r.method === "POST");
    expect(createHash("sha256").update(rec.response_body).digest("hex")).toMatch(/^[0-9a-f]{64}$/);
    const { context, page } = await fresh();
    await page.route("**/*", (r) => r.fulfill({ contentType: "application/json", body: rec.response_body }));
    await page.goto(rec.url).catch(() => {});
    expect(violations()).toEqual([]);
    await context.close();
  }, T);
});

describe.runIf(process.env.AIRLOCK_REAL_CHROMIUM === "1" && globalThis.__airlockOfflineGuard === true)("071-56 offline guard (Node side)", () => {
  afterEach(() => clearViolations());

  it("a non-loopback socket from the vitest process fails the run", () => {
    expect(() => net.connect(80, "203.0.113.7")).toThrow(/offline guard/);
    expectRunFails("node-socket");
  });

  it("a loopback socket is allowed", async () => {
    const server = net.createServer((s) => s.end());
    await new Promise((res) => server.listen(0, "127.0.0.1", res));
    await new Promise((res, rej) => { const c = net.connect(server.address().port, "127.0.0.1", res); c.on("error", rej); c.on("connect", () => c.end()); });
    expect(violations()).toEqual([]);
    await new Promise((res) => server.close(res));
  });
});
