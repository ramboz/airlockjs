// Spec 071-70 (ADR-0073): the local receiving sink harness, no rows. Unit tests run in the default suite
// (the sink is a loopback http server, no browser). The offline-guard proof needs real Chromium under the
// offline config: `AIRLOCK_REAL_CHROMIUM=1 npx vitest run test/adobe-071-70-sink-harness.test.js --config vitest.offline.config.js`.
import http from "node:http";
import net from "node:net";
import os from "node:os";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { chromium } from "playwright";
import { assertClean, clearViolations, launchArgsUsed, violations } from "./helpers/offline-guard.js";
import { BIND_HOST, FIXTURES_DIR, PINNED_BUNDLE_SHA256, createSink, endpointKind, loadFixtureFile, matchKey, runRecordFields, shapeClass, writeSinkLedger } from "./helpers/airlock-sink.js";

const sha = (v) => createHash("sha256").update(v).digest("hex");
const EDGE = "https://edge.adobedc.net/ee/or2/v1/interact";
const recorded = (name) => loadFixtureFile(name).data.requests.filter((r) => r.method === "POST");
const interact = (req, query = "configId=other&requestId=fresh-uuid") => ({ method: "POST", url: `${EDGE}?${query}`, body: req.request_body });
const fakeRoute = (req) => {
  const out = {};
  return {
    out,
    request: () => ({ method: () => req.method, url: () => req.url, postData: () => req.body }),
    fulfill: async (o) => { out.fulfilled = o; },
    abort: async (reason) => { out.aborted = reason; },
  };
};

describe("071-70 sink: matching rule", () => {
  const body = recorded("s6-in")[1].request_body;

  it("the key is method + endpoint kind + origin+pathname + shape class; the query never enters it", () => {
    const a = matchKey("POST", `${EDGE}?configId=A&requestId=1`, body);
    expect(matchKey("POST", `${EDGE}?configId=B&requestId=2&x=3`, body)).toBe(a);
    expect(matchKey("GET", EDGE, body)).not.toBe(a);
    expect(matchKey("POST", "https://adobedc.demdex.net/ee/or2/v1/interact", body)).not.toBe(a);
    expect(matchKey("POST", "https://edge.adobedc.net/ee/or2/v1/collect", body)).not.toBe(a);
    expect(matchKey("POST", "https://edge.adobedc.net/ee/or2/v2/interact", body)).not.toBe(a);
  });

  it("endpoint kinds and the shape class (ordered event types, personalization presence)", () => {
    expect(endpointKind(EDGE)).toBe("interact");
    expect(endpointKind("https://edge.adobedc.net/ee/v1/collect?x=1")).toBe("collect");
    expect(endpointKind("https://adobedc.demdex.net/ee/v1/privacy/set-consent")).toBe("privacy/set-consent");
    expect(endpointKind("https://adobedc.demdex.net/ee/v1/identity/acquire")).toBe("identity/acquire");
    expect(endpointKind("https://cm.everesttech.net/cm/dd")).toBe("other");
    const ev = (...types) => JSON.stringify({ events: types.map((t) => ({ xdm: { eventType: t } })) });
    expect(shapeClass("interact", ev("a", "b"))).not.toBe(shapeClass("interact", ev("b", "a")));
    expect(shapeClass("interact", ev("a"))).not.toBe(shapeClass("interact", JSON.stringify({ events: [{ xdm: { eventType: "a" } }], query: { personalization: { schemas: [] } } })));
    expect(shapeClass("interact", "not json")).toBe("unparseable");
    const consent = (v, g) => JSON.stringify({ consent: [{ standard: "Adobe", version: v, value: { general: g } }] });
    expect(shapeClass("privacy/set-consent", consent("2.0", "in"))).not.toBe(shapeClass("privacy/set-consent", consent("2.0", "out")));
  });
});

describe("071-70 sink: serving", () => {
  let sink;
  afterEach(async () => { await sink?.close(); sink = null; });

  it("serves the next unserved matching body in recording order, byte-equal, whatever requestId and configId the live request carries", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const [, first, second] = recorded("s6-in");
    const a = await sink.handle(interact(first, "configId=not-the-recorded-one&requestId=aaa"));
    const b = await sink.handle(interact(second, "requestId=bbb"));
    expect([a.outcome, b.outcome]).toEqual(["served", "served"]);
    expect(a.body.equals(Buffer.from(first.response_body, "utf8"))).toBe(true);
    expect(b.body.equals(Buffer.from(second.response_body, "utf8"))).toBe(true);
    expect(a.body.equals(b.body)).toBe(false);
    expect(a.status).toBe(first.status);
    expect(a.headers["access-control-allow-origin"]).toBe(first.response_headers["access-control-allow-origin"]);
    expect(a.headers).not.toHaveProperty("content-length");
    const [ra, rb] = sink.ledger().records;
    expect(ra).toMatchObject({ outcome: "served", fixture: "test/fixtures/adobe-capture/s6-in.json", fixtureSha256: sha(readFileSync(join(FIXTURES_DIR, "s6-in.json"))), requestSeq: first.seq, bodySha256: sha(first.response_body), bundleSha256: PINNED_BUNDLE_SHA256, arm: "default", liveConfigId: "not-the-recorded-one", intendedHost: "edge.adobedc.net" });
    expect(ra.recordedConfigId).toBeTruthy();
    expect(ra.capturedAt).toBe(loadFixtureFile("s6-in").data.manifest.captured_at);
    expect(rb.requestSeq).toBe(second.seq);
  });

  it("refuses with no-recorded-match: no nearest body, no synthetic {}, no replay of the last body", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const [, first, second] = recorded("s6-in");
    await sink.handle(interact(first));
    await sink.handle(interact(second));
    const exhausted = await sink.handle(interact(first));
    expect(exhausted).toMatchObject({ outcome: "refused", reason: "no-recorded-match" });
    expect(exhausted).not.toHaveProperty("body");
    const otherShape = await sink.handle({ method: "POST", url: EDGE, body: JSON.stringify({ events: [{ xdm: { eventType: "web.webinteraction.linkClicks" } }] }) });
    expect(otherShape.outcome).toBe("refused");
    const otherHost = await sink.handle({ method: "POST", url: "https://adobedc.demdex.net/ee/or2/v1/interact", body: first.request_body });
    expect(otherHost.outcome).toBe("refused");
    const withPersonalization = JSON.parse(first.request_body);
    withPersonalization.query = { personalization: { schemas: ["x"] } };
    expect((await sink.handle({ method: "POST", url: EDGE, body: JSON.stringify(withPersonalization) })).outcome).toBe("refused");
    expect(sink.ledger()).toMatchObject({ served: 2, refused: 4 });
    expect(sink.refusals().every((r) => r.reason === "no-recorded-match" && r.matchKey)).toBe(true);
    expect(() => sink.assertNoRefusals()).toThrow(/no-recorded-match/);
  });

  it("each arm has its own cursor over the same recording", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const [, first] = recorded("s6-in");
    const stock = await sink.handle({ ...interact(first), arm: "stock" });
    const chamber = await sink.handle({ ...interact(first), arm: "chamber" });
    expect(stock.body.equals(chamber.body)).toBe(true);
    expect(sink.ledger().records.map((r) => r.arm)).toEqual(["stock", "chamber"]);
  });

  it("never serves a lossy-stored binary body, a bodiless 302, or a body from a fixture not named", async () => {
    sink = await createSink({ fixture: "s9-05" });
    const ledger0 = sink.ledger();
    expect(ledger0.excluded.map((e) => e.reason).sort()).toEqual(["lossy-binary", "no-body"]);
    const [, , ibs] = loadFixtureFile("s9-05").data.requests;
    expect((await sink.handle({ method: "GET", url: ibs.url, body: null })).outcome).toBe("refused");
    expect((await sink.handle({ method: "GET", url: "https://cm.everesttech.net/cm/dd?x=1", body: null })).outcome).toBe("refused");
    expect((await sink.handle({ method: "POST", url: "https://adobedc.demdex.net/ee/v1/identity/acquire", body: "{}" })).outcome).toBe("refused");
  });

  it("serves identity/acquire by method, host and pathname alone", async () => {
    sink = await createSink({ fixture: "s5-fresh" });
    const out = await sink.handle({ method: "POST", url: "https://adobedc.demdex.net/ee/v1/identity/acquire?configId=zzz", body: '{"anything":true}' });
    expect(out.outcome).toBe("served");
  });

  it("a recorded failure is answered as an abort, not a body", async () => {
    sink = await createSink({ fixture: "s8-blocked" });
    const failed = loadFixtureFile("s8-blocked").data.requests.find((r) => r.failure);
    const route = fakeRoute({ method: failed.method, url: failed.url, body: failed.request_body });
    await sink.fulfillRoute(route);
    expect(route.out).toEqual({ aborted: "blockedbyclient" });
    expect(sink.ledger().recordedFailures).toBe(1);
  });

  it("fulfillRoute fulfils with the recorded bytes and aborts a refusal", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const [, first] = recorded("s6-in");
    const ok = fakeRoute({ method: "POST", url: `${EDGE}?requestId=1`, body: first.request_body });
    await sink.fulfillRoute(ok, { arm: "stock" });
    expect(ok.out.fulfilled.status).toBe(first.status);
    expect(ok.out.fulfilled.body.equals(Buffer.from(first.response_body, "utf8"))).toBe(true);
    const bad = fakeRoute({ method: "POST", url: EDGE, body: JSON.stringify({ events: [] }) });
    await sink.fulfillRoute(bad, { arm: "stock" });
    expect(bad.out).toEqual({ aborted: "blockedbyclient" });
    expect(bad.out.fulfilled).toBeUndefined();
    expect(violations().map((v) => v.kind)).toContain("no-recorded-match");
    clearViolations();
  });

  it("a refusal records a guard violation by itself, and an unrefused run records none", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const [, first] = recorded("s6-in");
    await sink.fulfillRoute(fakeRoute({ method: "POST", url: EDGE, body: first.request_body }), { arm: "stock" });
    expect(violations()).toEqual([]);
    await sink.fulfillRoute(fakeRoute({ method: "POST", url: EDGE, body: JSON.stringify({ events: [] }) }), { arm: "stock" });
    expect(violations().map((v) => v.kind)).toEqual(["no-recorded-match"]);
    expect(() => assertClean()).toThrow(/offline guard/);
    clearViolations();
  });

  it("the recorded host set excludes the page host, so a relay aimed at it is rejected", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const pageUrl = loadFixtureFile("s6-in").data.manifest.input_state.url;
    expect(sink.ledger().recordedHosts).not.toContain(new URL(pageUrl).hostname);
    await sink.handle({ method: "GET", url: pageUrl, body: "" });
    expect(() => sink.assertReceipt()).toThrow(/intended host/);
  });

  it("concurrent relays get distinct request numbers", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const { port } = sink.ledger();
    const open = Array.from({ length: 3 }, (_, i) => {
      const req = http.request({ host: BIND_HOST, port, method: "POST", path: "/__airlock-sink/relay", agent: false, headers: {
        "x-airlock-method": "POST", "x-airlock-url": encodeURIComponent(`${EDGE}?i=${i}`), "x-airlock-arm": "default", "transfer-encoding": "chunked" } });
      const done = new Promise((resolve) => req.on("response", (res) => { res.resume(); res.on("end", resolve); }));
      req.write("{");
      return { req, done };
    });
    await new Promise((r) => setTimeout(r, 100));
    for (const { req } of open) req.end("}");
    await Promise.all(open.map((o) => o.done));
    const ns = sink.ledger().records.map((r) => r.n);
    expect(ns.sort()).toEqual([1, 2, 3]);
  });

  it("refuses a recording that is not on the pinned bundle", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sink-fx-"));
    const fx = loadFixtureFile("s6-in").data;
    fx.capture.alloy_loads[0].sha256 = "0".repeat(64);
    writeFileSync(join(dir, "bad.json"), JSON.stringify(fx));
    await expect(createSink({ fixture: "bad", dir })).rejects.toThrow(/pinned bundle/);
    cpSync(join(FIXTURES_DIR, "s6-in.json"), join(dir, "good.json"));
    sink = await createSink({ fixture: "good", dir });
  });
});

describe("071-70 sink: bound address, counter and receipt", () => {
  let sink;
  afterEach(async () => { await sink?.close(); sink = null; });

  it("binds 127.0.0.1 only and is not reachable on another interface", async () => {
    sink = await createSink({ fixture: "s6-in" });
    expect(BIND_HOST).toBe("127.0.0.1");
    expect(sink.address).toBe("127.0.0.1");
    const ledger = sink.ledger();
    expect(ledger.boundAddress).toBe("127.0.0.1");
    const external = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal);
    // Under the offline guard a non-loopback connect is itself a violation, so the probe runs only unguarded.
    if (external && globalThis.__airlockOfflineGuard !== true) {
      const code = await new Promise((resolve) => {
        const s = net.connect({ host: external.address, port: ledger.port });
        s.setTimeout(1000, () => { s.destroy(); resolve("timeout"); });
        s.once("connect", () => { s.destroy(); resolve("connected"); });
        s.once("error", (e) => resolve(e.code));
      });
      expect(code).not.toBe("connected");
    }
  });

  it("counts every request it receives and cross-checks against the relays", async () => {
    sink = await createSink({ fixture: "s6-in" });
    const [consent, first] = recorded("s6-in");
    await sink.handle({ method: "POST", url: consent.url, body: consent.request_body });
    await sink.handle(interact(first));
    await sink.handle({ method: "POST", url: EDGE, body: "{}" });
    const ledger = sink.ledger();
    expect(ledger).toMatchObject({ received: 3, relayed: 3, served: 2, refused: 1 });
    expect(sink.receipt()).toEqual({ ok: true, problems: [] });
    expect(() => sink.assertReceipt()).not.toThrow();
  });

  it("a request that reached the sink by another path breaks the receipt", async () => {
    sink = await createSink({ fixture: "s6-in" });
    await sink.handle(interact(recorded("s6-in")[1]));
    await new Promise((resolve, reject) => {
      const req = net.connect({ host: BIND_HOST, port: sink.ledger().port }, () => req.end("GET /elsewhere HTTP/1.0\r\n\r\n"));
      req.on("data", () => {});
      req.on("close", resolve);
      req.on("error", reject);
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(sink.receipt().ok).toBe(false);
    expect(sink.receipt().problems.join(" ")).toMatch(/received 2 != relayed 1/);
    expect(() => sink.assertReceipt()).toThrow(/sink receipt/);
  });

  it("a request whose intended host is not a recorded host breaks the receipt", async () => {
    sink = await createSink({ fixture: "s6-in" });
    await sink.handle({ method: "POST", url: "https://unrecorded.example/ee/v1/interact", body: "{}" });
    expect(sink.receipt().problems.join(" ")).toMatch(/unrecorded\.example/);
  });

  it("the ledger file and the run-record fields", async () => {
    sink = await createSink({ fixture: "s6-in" });
    await sink.handle(interact(recorded("s6-in")[1]));
    await sink.handle({ method: "POST", url: EDGE, body: "{}" });
    const dir = mkdtempSync(join(tmpdir(), "sink-ledger-"));
    const ledger = sink.ledger();
    const written = writeSinkLedger("071-70", ledger, dir);
    expect(written.path.endsWith("sink-ledger-071-70.json")).toBe(true);
    expect(sha(readFileSync(written.path))).toBe(written.sha256);
    const fields = runRecordFields({ ledger, ledgerSha256: written.sha256, launchArgs: ["--host-resolver-rules=MAP * ~NOTFOUND"] });
    expect(fields).toMatchObject({ sinkLedgerSha256: written.sha256, sinkBoundAddress: "127.0.0.1", sinkReceived: 2, outbound: 0, bundleSha256: PINNED_BUNDLE_SHA256 });
    expect(fields.unmatched).toHaveLength(1);
    expect(fields.launchArgs).toEqual(["--host-resolver-rules=MAP * ~NOTFOUND"]);
  });
});

// The offline guard (071-56) is unchanged; routing through the sink must not weaken it.
const guarded = process.env.AIRLOCK_REAL_CHROMIUM === "1" && globalThis.__airlockOfflineGuard === true;
describe.runIf(guarded)("071-70 sink: the offline guard still fails an unmatched request (real Chromium)", () => {
  const T = 30000;
  let browser;
  let sink;
  const origin = new URL(loadFixtureFile("s6-in").data.manifest.input_state.url).origin;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });
  afterEach(async () => { clearViolations(); await sink?.close(); sink = null; });

  const fresh = async () => {
    sink = await createSink({ fixture: "s6-in" });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route(`${origin}/`, (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>x</title>" }));
    await page.route(/adobedc\.net/, (r) => sink.fulfillRoute(r, { arm: "stock" }));
    await page.goto(`${origin}/`);
    return { context, page };
  };
  const post = (page, body) => page.evaluate(([u, b]) => fetch(u, { method: "POST", body: b, headers: { "content-type": "text/plain" } }).then((r) => r.text(), () => "BLOCKED"), [`${EDGE}?configId=c&requestId=r`, body]);

  it("a sink-served recorded body is classified fixture, with no violation and the launch args in force", async () => {
    const { context, page } = await fresh();
    const first = recorded("s6-in")[1];
    expect(await post(page, first.request_body)).toBe(first.response_body);
    expect(violations()).toEqual([]);
    expect(launchArgsUsed().some((a) => a.startsWith("--host-resolver-rules=MAP * ~NOTFOUND"))).toBe(true);
    sink.assertReceipt();
    expect(sink.ledger().received).toBe(1);
    await context.close();
  }, T);

  it("an unmatched Edge request is refused by the sink and never reaches the network", async () => {
    const { context, page } = await fresh();
    expect(await post(page, JSON.stringify({ events: [{ xdm: { eventType: "no.recording" } }] }))).toBe("BLOCKED");
    expect(sink.refusals()).toHaveLength(1);
    expect(() => sink.assertNoRefusals()).toThrow(/no-recorded-match/);
    expect(violations().map((v) => v.kind)).toEqual(["no-recorded-match"]);
    expect(() => assertClean()).toThrow(/offline guard/);
    clearViolations();
    await context.close();
  }, T);

  it("a request no handler serves still fails the run", async () => {
    const { context, page } = await fresh();
    await page.evaluate(() => fetch("https://nonfixture.invalid/x").catch(() => {}));
    expect(violations().map((v) => v.kind)).toContain("request");
    expect(() => assertClean()).toThrow(/offline guard/);
    clearViolations();
    await context.close();
  }, T);

  it("a synthetic fallback answer to an unmatched request still fails the run", async () => {
    const { context, page } = await fresh();
    await page.route(/adobedc\.net/, (r) => r.fulfill({ status: 200, body: "{}" }));
    await post(page, JSON.stringify({ events: [] }));
    expect(violations().map((v) => v.kind)).toContain("synthetic-fulfil");
    expect(() => assertClean()).toThrow(/offline guard/);
    clearViolations();
    await context.close();
  }, T);
});
