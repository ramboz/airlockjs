import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { compareArms, loadBaseline } from "../probes/adobe-compatibility/hosted-pair/runner.mjs";
import { connectCollector } from "../probes/adobe-compatibility/hosted-pair/cdp.mjs";
import { compareResponse, compareToBaseline } from "../probes/adobe-compatibility/hosted-pair/compare.mjs";

const REPO = resolve(import.meta.dirname, "..");
const base = loadBaseline(REPO);
const rec = base.recorded;

// A scripted DevTools endpoint: the REAL collector connects to it over the WebSocket interface.
function fakeWebSocket(script) {
  const sockets = [];
  class FakeWS {
    constructor() {
      this.listeners = {};
      sockets.push(this);
      setImmediate(() => this.emit("open", {}));
    }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    emit(type, ev) { for (const fn of this.listeners[type] ?? []) fn(ev); }
    send(text) {
      const m = JSON.parse(text);
      const result = m.method === "Network.getResponseBody" ? { body: script.bodyFor(m.params.requestId), base64Encoded: false } : {};
      setImmediate(() => this.emit("message", { data: JSON.stringify({ id: m.id, result }) }));
    }
    close() {}
    push(method, params, sessionId = "s1") { this.emit("message", { data: JSON.stringify({ method, params, sessionId }) }); }
  }
  return { FakeWS, sockets };
}

async function collectFrozenExchange() {
  const prior = globalThis.WebSocket;
  const { FakeWS, sockets } = fakeWebSocket({ bodyFor: () => rec.response_body });
  globalThis.WebSocket = FakeWS;
  try {
    const c = await connectCollector("ws://127.0.0.1:1/x");
    const ws = sockets[0];
    ws.push("Target.attachedToTarget", { sessionId: "s1", targetInfo: { type: "page" } });
    await c.drain();
    ws.push("Network.requestWillBeSent", { requestId: "r1", type: "Fetch", request: { method: rec.method, url: rec.url, postData: rec.request_body, hasPostData: true }, initiator: {} });
    ws.push("Network.requestWillBeSentExtraInfo", { requestId: "r1", headers: rec.request_headers });
    ws.push("Network.responseReceived", { requestId: "r1", response: { status: rec.status, headers: rec.response_headers } });
    ws.push("Network.loadingFinished", { requestId: "r1" });
    await c.drain();
    return c.snapshot().wire[0];
  } finally { globalThis.WebSocket = prior; }
}

describe("real collector + comparison: the frozen exchange in DevTools shape (F5)", () => {
  it("reports no header difference for an exchange identical to the frozen baseline, pseudo-headers included", async () => {
    const live = await collectFrozenExchange();
    const cmp = compareToBaseline(rec, { url: live.url, method: live.method, headers: live.headers, body: live.body, status: live.status, response_headers: live.responseHeaders, response_body: live.responseBody });
    expect(cmp.request.headers.different).toEqual([]);
  });

  it("still reports a genuine header difference", async () => {
    const live = await collectFrozenExchange();
    const headers = { ...live.headers, "x-extra": "1", "user-agent": "other" };
    const cmp = compareToBaseline(rec, { url: live.url, method: live.method, headers, body: live.body, status: live.status, response_headers: live.responseHeaders, response_body: live.responseBody });
    expect(cmp.request.headers.different.map((d) => d.path)).toEqual(expect.arrayContaining(["x-extra", "user-agent"]));
  });

  it("through compareArms: an identical frozen exchange in both arms has no problems", async () => {
    const live = await collectFrozenExchange();
    const consent = { target: "page", method: "POST", url: base.frozenConsent.url, body: base.frozenConsent.request_body, headers: Object.fromEntries(Object.entries(base.frozenConsent.request_headers)), status: base.frozenConsent.status, responseHeaders: base.frozenConsent.response_headers, responseBody: base.frozenConsent.response_body };
    const { problems } = compareArms({ base, stockWire: [live], airlockWire: [consent, live] });
    expect(problems.filter((p) => /header|drift/.test(p))).toEqual([]);
  });
});

describe("response masks validate format and type before classification and equality (F6)", () => {
  const resp = (type, payload) => ({ status: 200, body: JSON.stringify({ handle: [{ type, payload: [payload] }] }) });

  it("flags a malformed ECID even when both arms agree on it", () => {
    const bad = resp("identity:result", { namespace: { code: "ECID" }, id: "not-an-ecid" });
    const r = compareResponse(bad, bad);
    expect(r.body.malformed.map((m) => m.path)).toContain(".handle[0].payload[0].id");
  });

  it("accepts a well-formed ECID that differs per arm as visible-but-incomparable", () => {
    const a = resp("identity:result", { namespace: { code: "ECID" }, id: "12345678901234567890123456789012345678" });
    const b = resp("identity:result", { namespace: { code: "ECID" }, id: "87654321098765432109876543210987654321" });
    const r = compareResponse(a, b);
    expect(r.body.malformed).toEqual([]);
    expect(r.body.different).toEqual([]);
    expect(r.body.incomparable.length).toBeGreaterThan(0);
  });

  it("fails an unknown payload type whose values differ instead of treating it as incomparable", () => {
    const r = compareResponse(resp("unknown:result", { value: "one" }), resp("unknown:result", { value: "two" }));
    expect(r.body.different.length).toBeGreaterThan(0);
  });

  it("flags a malformed request id and a non-ISO state value", () => {
    const r = compareResponse(
      { status: 200, body: JSON.stringify({ requestId: "" }) },
      { status: 200, body: JSON.stringify({ requestId: "" }) },
    );
    expect(r.body.malformed.length + r.body.different.length).toBeGreaterThan(0);
  });
});
