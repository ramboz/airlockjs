// 072-08 S6c-2: the head snippet starts the hub (module worker) beside the Alloy chamber and hands both over once.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const SRC = readFileSync(new URL("../adapters/eds/prestart.snippet.js", import.meta.url), "utf8");
const CHAMBER = "/scripts/airlock/alloy-chamber.worker.js";
const HUB = "/scripts/airlock/hub.worker.js";

function run({ tt = true } = {}) {
  const workers = [];
  class W { constructor(u, o) { this.u = String(u); this.o = o; workers.push(this); } addEventListener() {} }
  const policies = [];
  const window = { trustedTypes: tt ? { createPolicy: (n, p) => { policies.push(p); return { createScriptURL: p.createScriptURL }; } } : undefined };
  runInNewContext(SRC, { window, Worker: W, URL, location: { href: "https://site.example/page" }, setTimeout, ErrorEvent: class {} });
  return { window, workers, policies };
}

describe("prestart snippet", () => {
  it("starts the chamber (classic) and the hub (module) at parse", () => {
    const { workers } = run();
    expect(workers.map((w) => w.u)).toEqual([CHAMBER, HUB]);
    expect(workers[0].o).toBeUndefined();
    expect(workers[1].o).toEqual({ type: "module" });
  });

  it("hands each worker over once, only for its exact URL", () => {
    const { window } = run();
    const c = window.__airlockPrestart.claim("https://site.example" + CHAMBER);
    const h = window.__airlockPrestart.claim("https://site.example" + HUB);
    expect(c).not.toBe(h);
    expect(c).toBeTruthy();
    expect(h).toBeTruthy();
    expect(window.__airlockPrestart.claim("https://site.example" + CHAMBER)).toBeNull();
    expect(window.__airlockPrestart.claim("https://evil.example" + HUB)).toBeNull();
  });

  it("the Trusted Types policy allows only those two URLs", () => {
    const { policies } = run();
    const allow = policies[0].createScriptURL;
    expect(allow(CHAMBER)).toBe(CHAMBER);
    expect(allow(HUB)).toBe(HUB);
    expect(() => allow("/scripts/evil.js")).toThrow(/unexpected worker URL/);
  });

  it("stays under 1.1 KiB", () => {
    expect(SRC.length).toBeLessThan(1100);
  });
});
