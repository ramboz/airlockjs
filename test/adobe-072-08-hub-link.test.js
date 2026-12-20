// 072-08 S6c-2: main wires the hub and the Alloy chamber together with one MessageChannel (ADR-0075).
import { describe, it, expect } from "vitest";
import { createLatePort } from "../core/hub-port.js";
import { linkHubAndChamber } from "../core/hub-link.js";

const fakePort = () => ({ sent: [], onmessage: null, postMessage(m) { this.sent.push(m); } });

describe("createLatePort (hub side)", () => {
  it("queues chamber-bound messages until the port arrives, in order, then posts directly", () => {
    const lp = createLatePort();
    lp.chamber.postMessage({ type: "init" });
    lp.chamber.postMessage({ type: "event" });
    const port = fakePort();
    lp.attach(port);
    lp.chamber.postMessage({ type: "setConsent" });
    expect(port.sent.map((m) => m.type)).toEqual(["init", "event", "setConsent"]);
  });

  it("delivers port messages to the handler's listener, whether registered before or after the attach", () => {
    const got = [];
    const before = createLatePort();
    before.chamber.onMessage((m) => got.push(["b", m.type]));
    const p1 = fakePort();
    before.attach(p1);
    p1.onmessage({ data: { type: "phase" } });
    const after = createLatePort();
    const p2 = fakePort();
    after.attach(p2);
    after.chamber.onMessage((m) => got.push(["a", m.type]));
    p2.onmessage({ data: { type: "decision" } });
    expect(got).toEqual([["b", "phase"], ["a", "decision"]]);
  });

  it("attaches at most once", () => {
    const lp = createLatePort();
    const a = fakePort(), b = fakePort();
    expect(lp.attach(a)).toBe(true);
    expect(lp.attach(b)).toBe(false);
    lp.chamber.postMessage({ type: "x" });
    expect(b.sent).toEqual([]);
  });
});

describe("linkHubAndChamber (main side)", () => {
  it("transfers one end to each worker and never keeps either", () => {
    const hubPosts = [], chPosts = [];
    const hub = { postMessage: (m, t) => hubPosts.push([m, t]) };
    const chamber = { postMessage: (m, t) => chPosts.push([m, t]) };
    const p1 = fakePort(), p2 = fakePort();
    linkHubAndChamber(hub, chamber, () => ({ port1: p1, port2: p2 }));
    expect(chPosts).toEqual([[{ type: "connect-port" }, [p1]]]);
    expect(hubPosts).toEqual([[{ t: "chamber-port" }, [p2]]]);
  });
});
