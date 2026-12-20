// 072-08 S6c-2: core/hub.worker.js wires a late chamber port and the Alloy handler.
import { describe, it, expect, vi, afterEach } from "vitest";

async function load() {
  vi.resetModules();
  const posted = [];
  const scope = { postMessage: (m) => posted.push(m), onmessage: null, fetch: () => {}, importScripts: undefined };
  for (const k of ["self"]) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  globalThis.self = scope;
  await import("../core/hub.worker.js?" + Math.random());
  return { scope, posted };
}
const saved = {};
afterEach(() => { for (const k of Object.keys(saved)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; } });
const hello = { v: 1, t: "hello", ts: 1, consent: {}, config: { datastreamId: "abc" } };

describe("hub worker entry", () => {
  it("installs a message handler and attaches a late chamber port once", async () => {
    const { scope } = await load();
    expect(typeof scope.onmessage).toBe("function");
    scope.onmessage({ data: hello, ports: [] });
    const sent = [];
    const mk = () => ({ postMessage: (m) => sent.push(m), onmessage: null });
    const p1 = mk(), p2 = mk();
    scope.onmessage({ data: { t: "chamber-port" }, ports: [p1] });
    expect(typeof p1.onmessage).toBe("function");
    scope.onmessage({ data: { t: "chamber-port" }, ports: [p2] });
    expect(p2.onmessage).toBeNull();
  });

  it("hosts the Alloy handler: a hello with consent is accepted by the hub (no bad-envelope diag)", async () => {
    const { scope, posted } = await load();
    scope.onmessage({ data: hello, ports: [] });
    expect(posted.filter((m) => m && m.t === "diag" && m.code === "bad-envelope")).toEqual([]);
  });
});
