// DS-12: the chamber's element-load module. IMG goes to the governed fetch; SCRIPT and IFRAME stay tagged.
import { describe, it, expect, vi } from "vitest";
import { createElementLoads, LOAD_REASONS } from "../connectors/alloy/chamber-element-loads.js";

const setup = (fetchImpl) => {
  const post = vi.fn();
  const fetch = vi.fn(fetchImpl || (async () => ({ ok: true, status: 200 })));
  const schedule = (fn) => fn();
  const { reportLoad } = createElementLoads({ post, fetch, schedule });
  const events = [];
  const el = (tagName) => ({ tagName, onload: () => events.push("load"), onerror: () => events.push("error") });
  return { post, fetch, reportLoad, events, el };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("IMG load", () => {
  it("is requested as a GET through the chamber fetch, not posted as unbridged", async () => {
    const { post, fetch, reportLoad, events, el } = setup();
    reportLoad(el("IMG"), "https://pixel.example.invalid/p?x=1"); // SYNTHETIC
    await flush();
    expect(fetch).toHaveBeenCalledWith("https://pixel.example.invalid/p?x=1", expect.objectContaining({ method: "GET" }));
    expect(post).not.toHaveBeenCalled();
    expect(events).toEqual(["load"]);
  });
  it("fires onerror on a rejected fetch and on a non-ok response", async () => {
    const a = setup(async () => { throw new Error("held at the seal: endpoint-ceiling"); });
    a.reportLoad(a.el("IMG"), "https://cm.example.invalid/x");
    const b = setup(async () => ({ ok: false, status: 500 }));
    b.reportLoad(b.el("IMG"), "https://cm.example.invalid/x");
    await flush();
    expect(a.events).toEqual(["error"]);
    expect(b.events).toEqual(["error"]);
  });
  it("a throwing onload fires only onload; a throwing onerror fires once (thrown asynchronously)", async () => {
    const uncaught = [];
    const onUncaught = (e) => uncaught.push(e.message);
    process.on("uncaughtException", onUncaught);
    const events = [];
    const mk = (fetchImpl) => createElementLoads({ post: vi.fn(), fetch: fetchImpl }).reportLoad;
    mk(async () => ({ ok: true }))({ tagName: "IMG", onload: () => { events.push("load"); throw new Error("x"); }, onerror: () => events.push("error") }, "https://a.example.invalid/");
    mk(async () => { throw new Error("held"); })({ tagName: "IMG", onerror: () => { events.push("error2"); throw new Error("y"); } }, "https://b.example.invalid/");
    await flush(); await flush();
    process.off("uncaughtException", onUncaught);
    expect(events).toEqual(["load", "error2"]);
    expect(uncaught.sort()).toEqual(["x", "y"]);
  });
  it("ignores about: and javascript: sources", async () => {
    const { fetch, reportLoad, events, el } = setup();
    reportLoad(el("IMG"), "about:blank");
    reportLoad(el("IMG"), "javascript:void(0)");
    reportLoad(el("IMG"), "");
    await flush();
    expect(fetch).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });
});

describe("SCRIPT and IFRAME loads are unchanged", () => {
  for (const tag of ["SCRIPT", "IFRAME"]) {
    it(`${tag} posts unbridged-load with its reason and fires onerror, no fetch`, async () => {
      const { post, fetch, reportLoad, events, el } = setup();
      reportLoad(el(tag), "https://x.example.invalid/a");
      await flush();
      expect(post).toHaveBeenCalledWith("unbridged-load", { tag, url: "https://x.example.invalid/a", reason: LOAD_REASONS[tag] });
      expect(fetch).not.toHaveBeenCalled();
      expect(events).toEqual(["error"]);
    });
  }
});
