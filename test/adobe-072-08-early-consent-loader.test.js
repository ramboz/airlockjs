// 072-08 S6f f-1 (B1): the real loader and hub-start with a core double that claims synchronously inside updateUserConsent, as core does once booted.
// Exactly one adobe-consent reaches the hub per consent call, whether the call comes right after init, long after it, or before init.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mkWorker = () => { const posts = []; return { posts, postMessage: (m) => posts.push(m), addEventListener() {}, terminate() {} }; };

describe("loader -> hub-start -> core double", () => {
  let hub; let claims; let coreSent;
  beforeEach(() => {
    vi.resetModules();
    hub = mkWorker();
    claims = [];
    coreSent = [];
    vi.stubGlobal("window", { __airlockPrestart: { claim: (u) => (u.endsWith("hub.worker.js") ? hub : mkWorker()) } });
    vi.stubGlobal("location", { href: "https://s.test/p" });
    vi.stubGlobal("document", { cookie: "", referrer: "" });
    vi.doMock("../adapters/eds/martech-core.js", () => ({
      initMartech: async () => {},
      updateUserConsent: (consent) => {
        // what core does: claim synchronously; no claim means it posts its own object
        const { buildConsentObject } = globalThis.__co;
        const id = window.__airlockHub.claimEarlyConsent(JSON.stringify(buildConsentObject(consent)));
        claims.push(id);
        if (id === null) coreSent.push(consent);
        return Promise.resolve({});
      },
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock("../adapters/eds/martech-core.js"); delete globalThis.__co; });
  const load = async () => { globalThis.__co = await import("../adapters/eds/consent-object.js"); return import("../adapters/eds/martech-loader.js"); };
  const objects = () => hub.posts.filter((m) => m.t === "adobe-consent");
  const cfg = { datastreamId: "d", orgId: "O@AdobeOrg" };

  it("a call right after init and a later call each send one object, both claimed", async () => {
    const m = await load();
    await m.initMartech(cfg, { airlock: { hubSession: true } });
    await m.updateUserConsent({ collect: true, personalize: true });
    expect(objects()).toHaveLength(1);
    expect(claims[0]).toBe(objects()[0].id);
    await new Promise((r) => setTimeout(r, 5));
    await m.updateUserConsent({ collect: false, personalize: false });
    expect(objects()).toHaveLength(2);
    expect(claims[1]).toBe(objects()[1].id);
    expect(coreSent).toHaveLength(0);
  });

  it("a call made before init is vector-only, so a later identical call claims its own entry", async () => {
    const m = await load();
    m.updateUserConsent({ collect: true }).catch(() => {});
    await m.initMartech(cfg, { airlock: { hubSession: true } });
    expect(objects()).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 5));
    await m.updateUserConsent({ collect: true });
    expect(objects()).toHaveLength(1);
    expect(claims.at(-1)).toBe(objects()[0].id);
    expect(coreSent).toHaveLength(0);
  });
});
