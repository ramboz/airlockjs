// 072-08 S6f f-4b A' review R4 (M14): the head's stock context never arrives, and main's claim is bounded, so core sends its own first request.
import { describe, it, expect, vi } from "vitest";
import { earlyBoot } from "../adapters/eds/early-boot.js";

vi.mock("../adapters/eds/early-context.js", () => ({ collectEarlyStock: () => new Promise(() => {}) }));

describe("stockReady is bounded", () => {
  it("settles null after 4 s when the chunk never delivers, so core drives its own first event", async () => {
    vi.useFakeTimers();
    try {
      const posts = [];
      const mk = () => ({ postMessage: (m) => posts.push(m), addEventListener() {}, terminate() {} });
      const hub = mk(); const chamber = mk();
      const win = { __airlockHubOptIn: true, __airlockEarly: { v: 1, options: { bundleUrl: "https://a.test/a.js", datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "O@AdobeOrg", edgeDomain: "edge.example.com", firstEvent: "propositionFetch", payloadDenylist: [], payloadDenylistOverride: null } },
        __airlockPrestart: { claim: (u) => (u.endsWith("hub.worker.js") ? hub : u.endsWith("alloy-chamber.worker.js") ? chamber : null) } };
      expect(earlyBoot({ win, location: { href: "https://s.test/", hostname: "s.test" }, document: { cookie: "", referrer: "" } }).started).toBe(true);
      let v = "pending";
      win.__airlockHub.early.stockReady.then((x) => { v = x; });
      await vi.advanceTimersByTimeAsync(3900);
      expect(v).toBe("pending");
      await vi.advanceTimersByTimeAsync(200);
      expect(v).toBeNull();
    } finally { vi.useRealTimers(); }
  });
});
