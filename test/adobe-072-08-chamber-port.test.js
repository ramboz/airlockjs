// 072-08 S6c-2: the Alloy chamber can be connected to the hub over a MessagePort; the protocol is unchanged (ADR-0014/0075).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createChamberTransport } from "../connectors/alloy/chamber-port.js";

const fakeScope = () => ({ sent: [], postMessage(m) { this.sent.push(m); }, onmessage: null });
const fakePort = () => ({ sent: [], postMessage(m) { this.sent.push(m); }, onmessage: null });

describe("chamber transport", () => {
  it("posts on the worker scope until a port is connected, then only on the port", () => {
    const scope = fakeScope();
    const seen = [];
    const t = createChamberTransport(scope, (e) => seen.push(e.data));
    t.post({ type: "phase" });
    const port = fakePort();
    t.onMessage({ data: { type: "connect-port" }, ports: [port] });
    t.post({ type: "decision" });
    expect(scope.sent).toEqual([{ type: "phase" }]);
    expect(port.sent).toEqual([{ type: "decision" }]);
  });

  it("after the connect, commands arrive over the port only; the worker scope is closed to them", () => {
    const scope = fakeScope();
    const seen = [];
    const t = createChamberTransport(scope, (e) => seen.push(e.data.type));
    scope.onmessage = t.onMessage;
    const port = fakePort();
    t.onMessage({ data: { type: "connect-port" }, ports: [port] });
    expect(scope.onmessage).toBe(null);
    port.onmessage({ data: { type: "init" } });
    expect(seen).toEqual(["init"]);
  });

  it("connects at most once and passes ordinary messages through", () => {
    const scope = fakeScope();
    const seen = [];
    const t = createChamberTransport(scope, (e) => seen.push(e.data.type));
    const a = fakePort(), b = fakePort();
    t.onMessage({ data: { type: "init" }, ports: [] });
    t.onMessage({ data: { type: "connect-port" }, ports: [a] });
    t.onMessage({ data: { type: "connect-port" }, ports: [b] });
    t.post({ type: "x" });
    expect(seen).toEqual(["init"]);
    expect(a.sent).toEqual([{ type: "x" }]);
    expect(b.sent).toEqual([]);
  });

  it("the chamber worker posts only through the transport", () => {
    const src = readFileSync(new URL("../connectors/alloy/alloy-chamber.worker.js", import.meta.url), "utf8");
    expect(src).not.toMatch(/self\.postMessage/);
    expect(src).toMatch(/createChamberTransport\(self,/);
  });
});
