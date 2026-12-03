import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { GUARD_DEFINITION, STOCK_ALLOY_SHA256, assertJourney } from "../probes/adobe-compatibility/hosted-pair/guard.mjs";
import { PV, STOCK_CONSENT, stockQueryOptions } from "../probes/adobe-compatibility/hosted-pair/runner.mjs";
import { pageViewEvent } from "../probes/adobe-compatibility/hosted-pair/guard.mjs";

// Real pinned Alloy and the real built Airlock bundle in a real (headless) Chromium. Every vendor request is fulfilled from
// a recorded-shape response inside the browser route, so nothing leaves the machine. The wire is what the pinned SDK serialized.
const FILES = process.env.AIRLOCK_D20_FILES ?? resolve(import.meta.dirname, "../../d20-poc/tools/airlock-stock");
const BUILD = process.env.AIRLOCK_D20_BUILD ?? resolve(import.meta.dirname, "../../d20-build");
const ALLOY = `${FILES}/vendor/aem-martech/alloy.min.js`;
const ORIGIN = "https://main--aem-eds-airlock-poc--adobe-rnd.aem.page";
const DS = "23190fa7-9e6b-4250-b87b-abcdc8ebc297", ORG = "908936ED5D35CC220A495CD4@AdobeOrg";
const SCOPE = GUARD_DEFINITION.journey_scope, SLOT = GUARD_DEFINITION.journey_slot;
const OFFER = '<span data-airlock-readiness="true">Airlock inactive comparison offer</span>';
const HASH = createHash("sha256").update(OFFER).digest("hex");
const PROP = { id: "AT:eyJhY3Rpdml0eUlkIjoiMSJ9", scope: SCOPE, scopeDetails: { decisionProvider: "TGT" }, items: [{ schema: "https://ns.adobe.com/personalization/html-content-item", data: { content: OFFER } }] };
const ready = existsSync(ALLOY) && existsSync(`${BUILD}/eds.js`);

let browser;
beforeAll(async () => { if (ready) browser = await (await import("playwright")).chromium.launch({ headless: true }); }, 60000);
afterAll(() => browser?.close(), 60000);

async function run(arm) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const wire = [];
  await ctx.route("**/*", async (route) => {
    const req = route.request(), u = new URL(req.url());
    const text = (body, type = "text/html") => route.fulfill({ status: 200, contentType: type, body });
    if (u.origin === ORIGIN && u.pathname === "/") return text(`<!doctype html><main></main>`);
    if (u.pathname === "/alloy.min.js") return text(readFileSync(ALLOY), "text/javascript");
    if (u.pathname.startsWith("/airlock/")) return text(readFileSync(`${BUILD}/${u.pathname.slice(9)}`), "text/javascript");
    const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors, body: "" });
    if (/\/ee\/(?:[a-z0-9]+\/)?v1\/(interact|privacy\/set-consent)/.test(u.pathname)) {
      const body = req.postData() ?? "";
      const display = body.includes("propositionDisplay");
      const kind = /set-consent/.test(u.pathname) ? "set-consent" : "interact";
      const entry = { target: "page", method: req.method(), url: req.url(), body, status: 200 };
      const answer = kind === "interact" && !display && /decisionScopes/.test(body)
        ? { requestId: crypto.randomUUID(), handle: [{ type: "personalization:decisions", payload: [PROP] }] } : { requestId: crypto.randomUUID(), handle: kind === "set-consent" ? [{ type: "consent:preferences", payload: [{ collect: { val: "y" } }] }, { type: "identity:result", payload: [{ id: "12345678901234567890123456789012345678", namespace: { code: "ECID" } }] }, { type: "state:store", payload: [{ key: "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_identity", value: "CiYxMjM0NTY3ODkwMTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3OFIPCNKVs50dEAAYASgBMAHwAdKVs50d", maxAge: 34128000, attrs: { SameSite: "None" } }, { key: "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_consent", value: "general=in", maxAge: 15552000, attrs: { SameSite: "None" } }, { key: "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_cluster", value: "or2", maxAge: 1800, attrs: { SameSite: "None" } }] }] : [] };
      entry.responseBody = JSON.stringify(answer);
      wire.push(entry);
      return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: entry.responseBody });
    }
    if (/alloy|adobe|demdex|omtrdc|adobedc/.test(u.host)) return route.fulfill({ status: 204, body: "" });
    return route.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${ORIGIN}/`);
  const rendered = [];
  if (arm === "stock") {
    await page.evaluate(() => { window.__alloyNS = ["alloy"]; const q = []; window.alloy = (...a) => new Promise((res, rej) => q.push([res, rej, a])); window.alloy.q = q; });
    await page.addScriptTag({ url: `${ORIGIN}/alloy.min.js` });
    await page.evaluate(async ([ds, org]) => { window.alloy("configure", { datastreamId: ds, orgId: org, defaultConsent: "in", clickCollectionEnabled: false }); }, [DS, ORG]);
    await page.evaluate((c) => window.alloy("setConsent", c).then(() => null), STOCK_CONSENT);
    await page.evaluate((sel) => { const s = document.createElement("div"); s.id = sel.slice(1); document.body.appendChild(s); }, SLOT);
    const res = await page.evaluate((a) => window.alloy("sendEvent", a).then((x) => JSON.parse(JSON.stringify(x))), stockQueryOptions(SCOPE));
    const p = res.propositions.find((x) => x.scope === SCOPE);
    await page.evaluate(([sel, h]) => { document.querySelector(sel).innerHTML = h; }, [SLOT, p.items[0].data.content]);
    rendered.push({ scope: SCOPE, hash: createHash("sha256").update(p.items[0].data.content).digest("hex"), ok: true });
    await page.evaluate((a) => window.alloy("sendEvent", a).then(() => null), { xdm: { eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: [{ id: p.id, scope: p.scope, scopeDetails: p.scopeDetails }] } } } });
  } else {
    await page.evaluate((sel) => { const s = document.createElement("div"); s.id = sel.slice(1); document.body.appendChild(s); }, SLOT);
    await page.addScriptTag({ type: "module", content: `import { boot } from "/airlock/eds.js";
      import { reservePersonalization } from "/airlock/reserve-personalization.js";
      const bootConfig = { connectors: [{ type: "alloy", bundleUrl: "/alloy.min.js", datastreamId: ${JSON.stringify(DS)}, orgId: ${JSON.stringify(ORG)}, clickCollectionEnabled: false, placements: [{ scope: ${JSON.stringify(SCOPE)}, selector: ${JSON.stringify(SLOT)}, minHeight: 24 }] }], consent: { analytics_storage: "granted", personalization: "granted" } };
      const { reservedPlacements } = reservePersonalization(bootConfig);
      await boot(bootConfig, { reservedPlacements });
      window.__booted = true;` });
    await page.waitForFunction(() => window.__booted === true, null, { timeout: 20000 });
    await page.evaluate((ev) => { window.airlock.push(ev); }, pageViewEvent(PV.xdm));
    await page.waitForFunction(() => window.airlock.getState().summary?.sendEventSettled, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const qw = wire.find((w) => /interact/.test(w.url) && !w.body.includes("propositionDisplay"));
    const prop = JSON.parse(qw.responseBody).handle.find((h) => h.type === "personalization:decisions").payload.find((x) => x.scope === SCOPE);
    await page.evaluate((ev) => { window.airlock.push(ev); }, pageViewEvent({ eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: [{ id: prop.id, scope: prop.scope, scopeDetails: prop.scopeDetails }] } } }));
    await page.waitForTimeout(1500);
    const slot = await page.evaluate((sel) => { const s = document.querySelector(sel); return { filled: s.getAttribute("data-airlock-filled"), html: s.innerHTML }; }, SLOT);
    if (slot.filled) rendered.push({ scope: SCOPE, hash: createHash("sha256").update(slot.html).digest("hex"), ok: true });
  }
  await ctx.close();
  return { wire, rendered, errors };
}

describe.skipIf(!ready)("real pinned SDK, real browser, offline", () => {
  it("pins the real Alloy bytes", () => expect(createHash("sha256").update(readFileSync(ALLOY)).digest("hex")).toBe(STOCK_ALLOY_SHA256));

  for (const arm of ["stock", "airlock"]) {
    it(`${arm}: one consent + query (owned scope only, no __view__/surface) + one display, offer bound to the render`, async () => {
      const r = await run(arm);
      const q = r.wire.filter((w) => /interact/.test(w.url) && !w.body.includes("propositionDisplay"));
      expect(q).toHaveLength(1);
      const personalization = JSON.parse(q[0].body).events[0].query.personalization;
      expect(personalization.decisionScopes).toEqual([SCOPE]);
      expect(personalization.surfaces ?? []).toEqual([]);
      expect(assertJourney({ wire: r.wire, scope: SCOPE, expectedOfferHashes: GUARD_DEFINITION.journey_offer_hashes, rendered: r.rendered })).toEqual([]);
      expect(r.rendered[0].hash).toBe(HASH);
      expect(r.wire.map((w) => (/set-consent/.test(w.url) ? "c" : w.body.includes("propositionDisplay") ? "d" : "q")).join("")).toBe("cqd");
    }, 60000);
  }
});
