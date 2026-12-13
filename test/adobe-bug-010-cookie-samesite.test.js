// Bug 010 (S-01): a state:store handle's server-given SameSite reaches the page cookie jar. Real Chromium replay of the
// recorded s1-base capture; gated like the other replays (AIRLOCK_REAL_CHROMIUM=1).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { serverAttrForm, createWrappedSdkHost } from "../core/wrapped-sdk-host.js";
import { writeBackCookie } from "../adapters/eds/index.js";
import { loadFixture, replayFixture } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;

describe.runIf(real)("bug 010: state:store SameSite (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  it("bug 010: the recorded state:store SameSite is written to the page cookie", async () => {
    const r = await replayFixture(browser, "s1-base");
    const fixture = await loadFixture("s1-base");
    const stores = fixture.requests.filter((q) => q.method === "POST")
      .flatMap((q) => JSON.parse(q.response_body).handle.filter((h) => h.type === "state:store")).flatMap((h) => h.payload);
    expect(stores.length).toBeGreaterThan(0);
    for (const s of stores) {
      const c = r.pageCookies.find((x) => x.name === s.key);
      expect(c, s.key).toBeDefined();
      expect(c.sameSite).toBe(s.attrs.SameSite);
    }
  }, T);
});


describe("bug 010: server attribute allowlist (owner decision A)", () => {
  it("carries SameSite (Lax/Strict/None, any case) and Secure only; None forces Secure; Domain is never honoured", () => {
    expect(serverAttrForm("a=b; Domain=x.example; SameSite=none; Path=/").form).toBe("a=b; Path=/; SameSite=None; Secure");
    expect(serverAttrForm("a=b; samesite=LAX").form).toBe("a=b; SameSite=Lax");
    expect(serverAttrForm("a=b; SameSite=Strict; Secure").form).toBe("a=b; SameSite=Strict; Secure");
    expect(serverAttrForm("a=b; Domain=x.example; Path=/").form).toBeUndefined();
  });
  it("a SameSite value outside the allowlist is rejected (safe form only)", () => {
    expect(serverAttrForm("a=b; SameSite=Bogus")).toEqual({ form: undefined, rejected: "Bogus" });
  });
});

describe("bug 010: sink picks the form by isSecureContext", () => {
  it("http origin: an updated value and an opt-out persist via the safe form", () => {
    const doc = { cookie: "" };
    writeBackCookie("c=2; Path=/", "c=2; Path=/; SameSite=None; Secure", doc, false);
    expect(doc.cookie).toBe("c=2; Path=/");
    writeBackCookie("c=; Max-Age=0", "c=; Max-Age=0; Secure", doc, false);
    expect(doc.cookie).toBe("c=; Max-Age=0");
  });
  it("https origin: SameSite=None plus Secure is written; no server attrs writes the safe form", () => {
    const doc = { cookie: "" };
    writeBackCookie("c=2", "c=2; SameSite=None; Secure", doc, true);
    expect(doc.cookie).toBe("c=2; SameSite=None; Secure");
    writeBackCookie("d=1", undefined, doc, true);
    expect(doc.cookie).toBe("d=1");
  });
});

describe("bug 010: host write-back", () => {
  const run = (value) => {
    let handler = null;
    const chamber = { postMessage() {}, onMessage: (cb) => { handler = cb; } };
    const calls = [];
    const diags = [];
    createWrappedSdkHost({
      chamber,
      caps: { egress: { dispatch: async () => ({ status: 200, body: "" }) }, cookies: { reconcile: (...a) => calls.push(a) } },
      onDiagnostic: (d) => diags.push(d),
    });
    handler({ type: "cookie-writeback", value });
    return { calls, diags };
  };
  it("passes the allowlisted attribute form as the second argument", () => {
    expect(run("a=b; Domain=x; SameSite=None; Path=/").calls).toEqual([["a=b; Path=/", "a=b; Path=/; SameSite=None; Secure"]]);
  });
  it("a rejected SameSite value passes only the safe form and emits a diagnostic", () => {
    const { calls, diags } = run("a=b; SameSite=Bogus");
    expect(calls).toEqual([["a=b", undefined]]);
    expect(diags.some((d) => d.kind === "cookie-attr")).toBe(true);
  });
});
