import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { setupPairRepo } from "./helpers/pair-repo.js";

// The REAL production `runPair` -> `playwrightDriver` (journey "native") and the REAL POC `startAirlockPair` entry, in real
// Chromium, with the real pinned Alloy and the real d20 bundle. Every request is served inside the browser route from the POC
// files and recorded-shape vendor answers, so nothing leaves the machine. The offer is a SYNTHETIC renderer-eligible dom-action
// (the owned scope returns a bare html-content-item today); this proves the product path, not the owned live offer.
const POC = process.env.AIRLOCK_D20_POC ?? resolve(import.meta.dirname, "../../d20-poc");
const ORIGIN = "https://main--aem-eds-airlock-poc--adobe-rnd.aem.page";
const ready = existsSync(`${POC}/tools/airlock-stock/vendor/airlock/eds.js`);
const OFFER = '<span data-airlock-readiness="true">Airlock inactive comparison offer</span>';
const MIME = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".html": "text/html" };
const STATE = [{ type: "state:store", payload: [{ key: "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_identity", value: "CiYxMjM0NTY3ODkwMTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3OFIPCNKVs50dEAAYASgBMAHwAdKVs50d", maxAge: 34128000, attrs: { SameSite: "None" } }, { key: "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_consent", value: "general=in", maxAge: 15552000, attrs: { SameSite: "None" } }, { key: "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_cluster", value: "or2", maxAge: 1800, attrs: { SameSite: "None" } }] }];
const sha = (b) => createHash("sha256").update(b).digest("hex");

let ctx, scope, slot;
beforeAll(async () => {
  if (!ready) return;
  ctx = await setupPairRepo();
  ({ journey_slot: slot } = ctx.guard.GUARD_DEFINITION);
  scope = ctx.guard.GUARD_DEFINITION.journey_native.scope;
}, 60000);
afterAll(() => ctx?.cleanup());

const prop = (eligible) => ({
  id: "AT:eyJhY3Rpdml0eUlkIjoiMSJ9", scope, scopeDetails: { decisionProvider: "TGT" },
  items: [eligible
    ? { id: "1-0", schema: "https://ns.adobe.com/personalization/dom-action", data: { type: "setHtml", selector: slot, content: OFFER } }
    : { id: "1-0", schema: "https://ns.adobe.com/personalization/html-content-item", data: { format: "text/html", content: OFFER } }],
});

function scripted(eligible) {
  const log = [];
  const serve = async (route) => {
    const req = route.request(), u = new URL(req.url());
    const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" };
    if (u.origin === ORIGIN) {
      if (u.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><script src="/scripts/aem.js" type="module"></script><script src="/scripts/scripts.js" type="module"></script></head><body><header></header><main><div><p>Airlock proof page</p></div></main><footer></footer></body></html>` });
      if (u.pathname === "/tools/airlock-stock/airlock-pair-config.json") {
        const iso = (t) => new Date(t).toISOString();
        const cfg = { ...JSON.parse(readFileSync(join(POC, u.pathname), "utf8")), enabled: true, decisionScope: scope, windowStart: iso(Date.now() - 60000), windowEnd: iso(Date.now() + 3600000) };
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cfg) });
      }
      const file = join(POC, u.pathname);
      if (file.startsWith(POC) && existsSync(file) && !file.endsWith("/")) return route.fulfill({ status: 200, contentType: MIME[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
      return route.fulfill({ status: 404, body: "" });
    }
    const m = /\/ee\/(?:[a-z0-9]+\/)?v1\/(interact|privacy\/set-consent)$/.exec(u.pathname);
    if (!m) return route.abort("blockedbyclient");
    const body = req.postData() ?? "";
    log.push(m[1] === "interact" ? (body.includes("propositionDisplay") ? "display" : "query") : "consent");
    const answer = m[1] === "privacy/set-consent"
      ? { requestId: crypto.randomUUID(), handle: [{ type: "identity:result", payload: [{ id: "12345678901234567890123456789012345678", namespace: { code: "ECID" } }] }, ...STATE] }
      : { requestId: crypto.randomUUID(), handle: body.includes("decisionScopes") && !body.includes("propositionDisplay") ? [{ type: "personalization:decisions", payload: [prop(eligible)] }] : [] };
    return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(answer) });
  };
  const deps = {
    chromium: {
      launchPersistentContext: async (profile, opts) => {
        const c = await (await import("playwright")).chromium.launchPersistentContext(profile, { ...opts, headless: true });
        const route = c.route.bind(c);
        // The production handler decides (abort/hold/spend); where it would let a request reach the network, the scripted server answers.
        c.route = (pattern, handler) => route(pattern, (r) => handler(new Proxy(r, { get: (t, k) => (k === "continue" ? () => serve(t) : typeof t[k] === "function" ? t[k].bind(t) : t[k]) })));
        return c;
      },
    },
  };
  return { deps, log };
}

async function pairRun(eligible) {
  const s = scripted(eligible);
  const bundle = sha(readFileSync(`${POC}/tools/airlock-stock/vendor/airlock/eds.js`));
  const out = join(ctx.root, `out-${Math.random().toString(36).slice(2)}`);
  const sh = (...a) => execFileSync("git", ["-C", ctx.repo, ...a], { encoding: "utf8" }).trim();
  const receiptFile = join(ctx.root, `receipt-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(receiptFile, JSON.stringify({ verdict: "pass", head: sh("rev-parse", "HEAD"), tree: sh("rev-parse", "HEAD^{tree}"), guard_sha256: ctx.guard.GUARD_SHA256, run_location_sha256: sha(out), assets_sha256: { bundle }, target_sha256: ctx.guard.normalizeTarget(ctx.base.pageUrl), journey: "native" }));
  const result = await ctx.mod.runPair({ out, readiness: receiptFile, repo: ctx.repo, journey: "native", driver: (a) => ctx.mod.playwrightDriver(a, s.deps) });
  const raw = (arm) => JSON.parse(readFileSync(join(out, `raw-${arm}.json`), "utf8"));
  return { result, raw, log: s.log, out };
}

describe.skipIf(!ready)("production playwrightDriver + startAirlockPair, native journey, real pinned SDK, offline", () => {
  it("both arms: one consent, one query, the product/SDK renders the dom-action and emits exactly one display (no page push)", async () => {
    const r = await pairRun(true);
    // The scripted vendor server records no request headers and answers with synthetic bodies, so the comparisons against the
    // recorded real baselines and the referer-identity check cannot hold offline; they are exercised only by the live run.
    // The gating that IS testable offline is the arm-vs-arm comparison, which must show no difference at all.
    const OFFLINE_ONLY = /page identity is not the loaded page|drift in a comparable field/;
    expect(r.result.failures.filter((f) => !OFFLINE_ONLY.test(f))).toEqual([]);
    const cmp = JSON.parse(readFileSync(join(r.out, "comparison.json"), "utf8"));
    for (const k of ["arms", "arms_display"]) for (const side of ["request", "response"]) for (const part of side === "request" ? ["url", "body"] : ["body"]) {
      expect(cmp[k][side][part].different).toEqual([]);
      expect(cmp[k][side][part].malformed).toEqual([]);
    }
    expect(r.result.outcome).toBe("incomplete");
    expect(r.log.join()).toBe("consent,query,display,consent,query,display");
    for (const arm of ["stock", "airlock"]) {
      const rec = r.raw(arm);
      expect(rec.problems).toEqual([]);
      expect(rec.spent).toMatchObject({ "set-consent": 1, interact: 2 });
      expect(rec.steps.every((s) => s.status === "fulfilled")).toBe(true);
    }
    expect(r.raw("airlock").steps.map((s) => s.name)).toEqual(["push(page_view)", "display"]);
  }, 180000);

  it("RED: a renderer-ineligible (bare html-content-item) offer is never rendered natively, so the journey is incomplete", async () => {
    const r = await pairRun(false);
    expect(r.result.outcome).toBe("incomplete");
    expect(r.log).not.toContain("display");
  }, 180000);
});
