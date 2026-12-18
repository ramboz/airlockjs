// Hosted stock-vs-Airlock pair runner (spec 064-16, scenario S1 page-view-library).
//   node runner.mjs --describe
//   node runner.mjs --live --readiness <receipt.json> --out <new private dir outside the repo> [--window-start <iso> --window-end <iso>]
// With a window the runner refuses (E_WINDOW, exit 2) before consuming the receipt when now is outside [start, end).
// Both arms load the REAL hosted page, headed. The stock arm drives the page's own stock Alloy; the Airlock arm drives the
// page's own opted-in Airlock bootstrap through its public `window.airlock` API only. Nothing is fulfilled, replaced,
// injected or pre-seeded: the harness observes the page's and workers' network over the browser DevTools endpoint and
// reads the product's own state. Vendor requests are aborted until the executable pre-vendor gate has passed; the spend
// is persisted before a vendor request continues. The gate and the run outcome are decided by guard.mjs from trusted
// product state plus the passive wire evidence. Exit codes: 0 complete, 1 usage, 2 refused, 3 incomplete, 4 unsettled,
// 5 source custody (dirty tree / head / tree / git failure). A final ledger record and result are written on every path.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, constants, fsyncSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GUARD_DEFINITION, GUARD_SHA256, STOCK_ALLOY_SHA256, assertJourney, displayProvenance, selectOwned, validateOfferHtml, armBudget, assertBaselineUnchanged, assertEffectiveConfig, assertEquivalentArms, assertGovernance,
  assertHostedEds, assertPrivateTree, assertRunOutcome, assertStockRun, checkReadiness, classifyRequest, collectEdsEvidence, consumeAuthorization,
  errCode, safeDetail, finishArm, gitPreflight, initLedger, ledgerPath, normalizeTarget, pageViewEvent, preparePrivateRun, profilePath, recordAbort,
  spendRequest, spentFor, startArm, tightenPrivateTree,
} from "./guard.mjs";
import { pageUrlInfo, compareBodies, compareRequest, compareResponse, compareToBaseline, governedIdentityKey, summarize } from "./compare.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASELINE = "test/fixtures/adobe-capture/s1-base.json";
const BASELINE_SHA = "02403e1ac7e3a8a9bceee359a00553d0bcea04e31bce6cf5ae36882d6cebc4dc";
const CONSENT_FIXTURE = "test/fixtures/adobe-capture/s6-in.json";
// The governed, consented stock baseline: a verbatim actual stock-arm capture (consent, then interact) made by this harness.
// It is NOT an SDK recording; its provenance block says which run it came from. Pinned so it can never be swapped silently.
const CONSENTED_BASELINE = "test/fixtures/adobe-capture/consented-stock-attempt3.json";
export const CONSENTED_BASELINE_SHA = "e34d77de8248a2d0963092ac7d8ca9bfc9e4e52143394c0afe0cb1f6130f79c5";
export const PV = { xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } } } };
export const STOCK_CONSENT = { consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }] };
// The one query the stock arm sends: the owned scope only, no SDK render, and no default (__view__/surface) personalization,
// equivalent to the boot-scope query the Airlock connector emits.
export const stockQueryOptions = (scope, native = false) => (native
  ? { renderDecisions: true, xdm: PV.xdm }
  : { renderDecisions: false, decisionScopes: [scope], personalization: { defaultPersonalizationEnabled: false }, xdm: PV.xdm });
// "proxy": the page renders and notifies the display itself (historical). "native": the product/SDK renders the returned
// dom-action proposition and emits its own propositionDisplay; the harness only observes (needs a renderer-eligible offer).
export const JOURNEYS = Object.freeze(["proxy", "native"]);
const ARM_DEADLINE_MS = 120000;
const SETTLE_MS = 45000;
export const EXIT = Object.freeze({ OK: 0, USAGE: 1, REFUSED: 2, INCOMPLETE: 3, UNSETTLED: 4, SOURCE: 5 });
// The edge region is identity-bearing: only these path regions are accepted, and both arms must resolve the same one.
export const ALLOWED_REGIONS = Object.freeze(["", "or2"]);

const sha = (b) => createHash("sha256").update(b).digest("hex");
const withTimeout = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`timeout: ${what}`)), ms); })]).finally(() => clearTimeout(t)); };

export function writePrivate(dir, name, text) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const fd = openSync(join(dir, name), constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o600);
  writeSync(fd, text); fsyncSync(fd); closeSync(fd);
  return { name, sha256: sha(text), bytes: Buffer.byteLength(text) };
}

export function loadBaseline(repo = REPO) {
  const bytes = readFileSync(join(repo, BASELINE));
  const problems = assertBaselineUnchanged({ expectedSha: BASELINE_SHA, actualSha: sha(bytes) });
  if (problems.length) throw new Error(problems.join("; "));
  const fixture = JSON.parse(bytes.toString("utf8"));
  const recorded = fixture.requests.find((r) => r.method === "POST");
  const input = fixture.manifest.input_state;
  const pageUrl = new URL(input.url);
  const libInfo = fixture.capture.steps.find((x) => x.step === "getLibraryInfo")?.result?.libraryInfo;
  const consentFixture = JSON.parse(readFileSync(join(repo, CONSENT_FIXTURE), "utf8"));
  const frozenConsent = consentFixture.requests.find((r) => r.method === "POST" && /\/privacy\/set-consent/.test(r.url));
  const consentedBytes = readFileSync(join(repo, CONSENTED_BASELINE));
  if (sha(consentedBytes) !== CONSENTED_BASELINE_SHA) throw new Error("consented stock baseline changed");
  const consentedFixture = JSON.parse(consentedBytes.toString("utf8"));
  const consented = { consent: consentedFixture.consent, interact: consentedFixture.interact, provenance: consentedFixture.provenance, sha256: CONSENTED_BASELINE_SHA };
  return {
    fixture, recorded, input, consented, baselineConfigs: libInfo?.configs ? withOrg(libInfo.configs) : null, pageUrl: pageUrl.toString(), frozenConsent,
    datastreamId: new URL(recorded.url).searchParams.get("configId"),
    orgId: liveOrgId() ?? PLACEHOLDER_ORG,
  };
}

// Committed fixtures carry a placeholder org ID; live runs read the real one from the environment.
const PLACEHOLDER_ORG = "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg";
const liveOrgId = () => process.env.AIRLOCK_DEMO_ORG_ID || null;
const withOrg = (v) => { const o = liveOrgId(); return o ? JSON.parse(JSON.stringify(v).split(PLACEHOLDER_ORG).join(o)) : v; };

export const regionOf = (url) => { const m = /^\/ee\/(?:([^/]+)\/)?v1\//.exec(new URL(url).pathname); return m ? (m[1] ?? "") : null; };
const interactOf = (wire) => wire.filter((w) => w.method === "POST" && /\/v1\/interact$/.test(new URL(w.url).pathname));
const isDisplayBody = (b) => { try { return JSON.parse(b)?.events?.some((e) => e?.xdm?.eventType === "decisioning.propositionDisplay"); } catch { return false; } };
const queryOf = (wire) => interactOf(wire).filter((w) => !isDisplayBody(w.body));
const displayOf = (wire) => interactOf(wire).filter((w) => isDisplayBody(w.body));
const consentOf = (wire) => wire.find((w) => w.method === "POST" && /\/privacy\/set-consent$/.test(new URL(w.url).pathname));
const sha256 = (t) => (typeof t === "string" ? createHash("sha256").update(t).digest("hex") : null);
// Redacted slot boundary diagnostics (hashes and booleans only, never the content). `preexisting` is null when the harness does not author the slot.
export const slotDiagOf = ({ preexisting = null, html = null, owned = null }) => ({ preexisting, present: html !== null, empty: html === "", slotSha256: sha256(html), ownedSha256: sha256(owned) });
const decisionsOf = (wire) => {
  const q = queryOf(wire).find((w) => w.status !== undefined && w.responseBody);
  try { return q ? (JSON.parse(q.responseBody)?.handle ?? []).filter((h) => h?.type === "personalization:decisions").flatMap((h) => h.payload ?? []) : []; } catch { return []; }
};
const asRecord = (w) => w && ({ url: w.url, method: w.method, headers: w.headers, body: w.body, status: w.status, response_headers: w.responseHeaders, response_body: w.responseBody });

// Compare the live interacts with each other and each live exchange with its applicable frozen baseline. Any region
// outside the allowed set, or a region that differs between the arms, is a failure, never a mask.
// The page a request claims (referer, interact body URL) must be the page that arm actually loaded: a wire value that
// merely looks equivalent to the other arm's page is never accepted in place of it.
const headerOf = (h, name) => Object.entries(h ?? {}).find(([k]) => k.toLowerCase() === name)?.[1];
const bodyPageUrl = (body) => { try { return JSON.parse(body)?.events?.[0]?.xdm?.web?.webPageDetails?.URL; } catch { return undefined; } };
function pageProblems(pageUrls, arm, interact, consent) {
  const loaded = pageUrls?.[arm];
  const info = typeof loaded === "string" ? pageUrlInfo(loaded) : null;
  if (!info || info.kind !== arm) return [`${arm} page URL is not a valid ${arm} opt-in page`];
  const out = [];
  if (interact && (headerOf(interact.headers, "referer") !== loaded || bodyPageUrl(interact.body) !== loaded)) out.push(`${arm} request page identity is not the loaded page`);
  if (consent && headerOf(consent.headers, "referer") !== loaded) out.push(`${arm} consent page identity is not the loaded page`);
  return out;
}

const HISTORICAL = Object.freeze(["stock_vs_baseline", "airlock_vs_baseline", "stock_vs_consented", "airlock_vs_consented", "airlock_consent_vs_baseline", "stock_consent_vs_baseline"]);

export function compareArms({ base, stockWire, airlockWire, pageUrls = null }) {
  const problems = [];
  const s = queryOf(stockWire), a = queryOf(airlockWire), sd = displayOf(stockWire), ad = displayOf(airlockWire);
  if (s.length !== 1 || a.length !== 1 || sd.length !== 1 || ad.length !== 1) return { comparison: null, problems: ["no stock/airlock interact pair to compare"] };
  const rs = regionOf(s[0].url), ra = regionOf(a[0].url), rb = regionOf(base.recorded.url), rc = regionOf(base.consented.interact.url);
  const rsd = regionOf(sd[0].url), rad = regionOf(ad[0].url);
  for (const r of [rs, ra, rb, rc, rsd, rad]) if (r === null || !ALLOWED_REGIONS.includes(r)) problems.push("edge region is outside the allowed set");
  if (rs !== ra || rsd !== rad) problems.push("edge region differs between the arms");
  const S = asRecord(s[0]), A = asRecord(a[0]);
  if (pageUrls) problems.push(...pageProblems(pageUrls, "stock", S, consentOf(stockWire)), ...pageProblems(pageUrls, "airlock", A, consentOf(airlockWire)));
  const ik = { identityKey: governedIdentityKey(base.orgId) };
  const comparison = {
    arms: { request: compareRequest(S, A, ik), response: compareResponse({ status: S.status, headers: S.response_headers, body: S.response_body }, { status: A.status, headers: A.response_headers, body: A.response_body }) },
    arms_display: { request: compareRequest(asRecord(sd[0]), asRecord(ad[0]), ik), response: compareResponse({ status: sd[0].status, headers: sd[0].responseHeaders, body: sd[0].responseBody }, { status: ad[0].status, headers: ad[0].responseHeaders, body: ad[0].responseBody }, ik) },
    stock_vs_baseline: compareToBaseline(base.recorded, S, ik),
    airlock_vs_baseline: compareToBaseline(base.recorded, A, ik),
    stock_vs_consented: compareToBaseline(base.consented.interact, S, ik),
    airlock_vs_consented: compareToBaseline(base.consented.interact, A, ik),
  };
  const consent = consentOf(airlockWire), stockConsent = consentOf(stockWire);
  if (base.frozenConsent && consent) comparison.airlock_consent_vs_baseline = compareToBaseline(base.frozenConsent, asRecord(consent), ik);
  else if (consent) problems.push("no frozen set-consent baseline to compare");
  if (base.frozenConsent && stockConsent) comparison.stock_consent_vs_baseline = compareToBaseline(base.frozenConsent, asRecord(stockConsent), ik);
  else if (stockConsent) problems.push("no frozen set-consent baseline to compare");
  if (stockConsent) comparison.stock_consent_vs_consented = compareToBaseline(base.consented.consent, asRecord(stockConsent), ik);
  if (consent) comparison.airlock_consent_vs_consented = compareToBaseline(base.consented.consent, asRecord(consent), ik);
  if (!consent || !stockConsent) problems.push("matched consent: both arms must send one set-consent");
  else comparison.arms_consent = { request: compareRequest(asRecord(stockConsent), asRecord(consent), ik), response: compareResponse({ status: stockConsent.status, headers: stockConsent.responseHeaders, body: stockConsent.responseBody }, { status: consent.status, headers: consent.responseHeaders, body: consent.responseBody }) };
  // Gating: the arms against each other and each live exchange against the consented stock baseline of the same step.
  // The historical S1 (stateless, no consent) and s6 recordings describe a different scenario and a different cache
  // environment (cache-control/pragma); they stay in the output unchanged but cannot gate a consent-then-interact run.
  comparison.historical = { gating: false, note: "S1, s6 and the consented single-interact baselines are a different scenario (no personalization query, no display); reported, never masked, never gating. The journey is gated by arm-vs-arm comparison and the structural journey assertions", keys: HISTORICAL };
  const GATING = ["arms", "arms_display", "arms_consent", "stock_consent_vs_consented", "airlock_consent_vs_consented"];
  const all = GATING.flatMap((k) => (comparison[k] ? [comparison[k].request, comparison[k].response] : []));
  const bad = (d) => d && typeof d === "object" && ((d.different?.length ?? 0) > 0 || (d.malformed?.length ?? 0) > 0);
  for (const c of all) for (const part of [c.url, c.headers, c.body]) if (bad(part)) problems.push("drift in a comparable field");
  for (const c of all) if (c.status && typeof c.status === "object") problems.push("status differs");
  for (const c of all) if (c.method && typeof c.method === "object") problems.push("method differs");
  return { comparison, problems: [...new Set(problems)] };
}

// Pre-vendor executable gate. Nothing vendor-bound may leave before it passes; it reads only the product's own resolved
// state and the digests of what the browser actually loaded.
export function preVendorGate({ arm, base, evidence, bundleSha, native = false }) {
  const p = [];
  const eds = assertHostedEds(evidence.eds ?? {});
  for (const e of eds) p.push(String(e));
  if (arm === "stock") {
    const cfg = evidence.config;
    if (!cfg || cfg.defaultConsent !== "in") p.push("effective config: stock defaultConsent is not in");
    for (const k of ["datastreamId", "orgId", "clickCollectionEnabled"]) if (!cfg || JSON.stringify(cfg[k]) !== JSON.stringify(base.baselineConfigs?.[k])) p.push(`effective config: ${k} differs`);
    if (!evidence.alloyShas?.includes(STOCK_ALLOY_SHA256)) p.push("alloy bytes do not match the pin");
    return p;
  }
  if (!bundleSha || evidence.bundleSha !== bundleSha) p.push("bundle digest does not match the clean-head build digest");
  p.push(...assertEffectiveConfig({ baseline: base.baselineConfigs, state: evidence.state, native }).map(String));
  return p;
}

// ---- the real browser driver (Playwright launches the headed browser; every observation is passive) ----
export async function playwrightDriver({ arm, base, pageUrl, profile, gate, onVendor, deadline, signal, journey = "proxy" }, deps = {}) {
  if (!JOURNEYS.includes(journey)) throw new Error("unknown journey mode");
  if (!deps.chromium && !liveOrgId()) throw new Error("AIRLOCK_DEMO_ORG_ID is not set; run with node --env-file=<private env file>");
  const native = journey === "native";
  const chromium = deps.chromium ?? (await import("playwright")).chromium;
  const connectCollector = deps.connectCollector ?? (await import("./cdp.mjs")).connectCollector;
  const context = await chromium.launchPersistentContext(profile, {
    headless: false, viewport: base.input.viewport, locale: base.input.locale, timezoneId: base.input.timezone, serviceWorkers: "block",
    args: ["--remote-debugging-port=0"],
  });
  let collector;
  const out = { steps: [], settled: false, evidence: { eds: null, config: null, state: null, alloyShas: [], bundleSha: null, mainScripts: [] } };
  const cancelled = new Promise((_, rej) => {
    const stop = () => rej(new Error("arm cancelled by signal"));
    if (signal?.aborted) stop(); else signal?.addEventListener("abort", stop, { once: true });
  });
  cancelled.catch(() => {});
  const live = (p) => Promise.race([p, cancelled]);
  try {
    const pageOrigin = new URL(pageUrl).origin;
    await context.route("**/*", async (route) => {
      const req = route.request();
      const d = classifyRequest({ url: req.url(), method: req.method(), pageOrigin, datastreamId: base.datastreamId, budget: gate.budget, spent: spentFor(gate.ledger, arm) });
      if (d.action === "abort") { recordAbort(gate.ledger, arm, d.reason); return route.abort("blockedbyclient"); }
      if (d.spend) {
        // Held, not aborted: the page's governed boot consent is real and must reach the wire once the gate verdict is in.
        const released = gate.open || await gate.decision;
        if (!released) { recordAbort(gate.ledger, arm, "pre-vendor-gate-closed"); return route.abort("blockedbyclient"); }
        try { spendRequest(gate.ledger, arm, d.kind, gate.budget); } catch { return route.abort("blockedbyclient"); }
        onVendor?.(d.kind);
      }
      return route.continue();
    });
    const page = context.pages()[0] ?? await context.newPage();
    const [port, wsPath] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n");
    const wsUrl = `ws://127.0.0.1:${port}${wsPath}`;
    collector = await connectCollector(wsUrl);
    await live(withTimeout(page.goto(pageUrl, { waitUntil: "load" }), 30000, "goto"));
    const collectEds = () => live(page.evaluate(`(${collectEdsEvidence.toString()})(window)`));
    let eds = await collectEds();
    for (let n = 0; n < 40 && assertHostedEds(eds).length; n++) { await live(page.waitForTimeout(500)); eds = await collectEds(); }
    out.evidence.eds = eds;
    out.evidence.mainScripts = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean));
    const step = async (name, fn) => {
      try { const v = await live(withTimeout(fn(), 25000, name)); out.steps.push({ name, status: "fulfilled" }); return v; }
      catch (e) { out.steps.push({ name, status: "rejected", error: errCode(e), detail: safeDetail(e) }); throw new Error(`sdk call failed: ${name}`); }
    };
    if (arm === "stock") {
      // The page's own entry defines window.alloy after load (config fetch), so a call right after navigation can precede it.
      await live(withTimeout(page.waitForFunction(() => typeof window.alloy === "function", null, { timeout: 40000 }), 45000, "stock alloy api"));
      const call = (c, o) => page.evaluate(async ([c, o]) => JSON.parse(JSON.stringify((await window.alloy(c, o)) ?? null)), [c, o]);
      await step("configure", () => call("configure", { datastreamId: base.datastreamId, orgId: base.orgId, defaultConsent: "in", clickCollectionEnabled: false }));
      const info = await step("getLibraryInfo", () => call("getLibraryInfo"));
      out.evidence.config = info?.libraryInfo?.configs ?? null;
    } else {
      // The boot is synchronous and the chamber settles asynchronously (held behind the gate), so only the API's presence is
      // awaited here; `ready` is an empty-array vacuity and is not evidence. The chamber outcome is asserted after the run.
      await live(withTimeout(page.waitForFunction(() => Boolean(window.airlock && window.airlock.getState), null, { timeout: 40000 }), 45000, "airlock api"));
      out.evidence.state = await page.evaluate(() => JSON.parse(JSON.stringify(window.airlock.getState())));
    }
    await live(collector.drain());
    const snap0 = collector.snapshot();
    out.evidence.alloyShas = Object.entries(snap0.scriptSha).filter(([u]) => /alloy/i.test(u)).map(([, h]) => h);
    out.evidence.bundleSha = Object.entries(snap0.scriptSha).find(([u]) => /\/eds\.js(\?|$)/.test(u))?.[1] ?? null;
    out.evidence.snap0 = snap0;
    const problems = gate.verify(out.evidence);
    if (problems.length) { out.gateProblems = problems; return out; }
    gate.open = true;
    gate.decide(true);
    // Airlock arm: what the product actually left in the page-owned slot, taken at the boundary on success and on failure alike.
    const airlockDiag = async () => {
      const html = await page.evaluate((sel) => document.querySelector(sel)?.innerHTML ?? null, GUARD_DEFINITION.journey_slot);
      const own = native ? selectOwned(decisionsOf(collector.snapshot().wire)) : null;
      out.evidence.slotDiag = slotDiagOf({ html, owned: own?.ok ? own.content : null });
      if (own) out.evidence.ownDiag = { code: own.code, count: own.count ?? 0 };
    };
    out.evidence.harnessDisplay = 0;
    if (arm === "stock") {
      // Matched consent: the same single real consent the governed Airlock arm sends, ahead of the one interact.
      await step("setConsent", () => page.evaluate((c) => window.alloy("setConsent", c).then(() => null), STOCK_CONSENT));
      const SLOT = GUARD_DEFINITION.journey_slot, SCOPE = native ? GUARD_DEFINITION.journey_native.scope : GUARD_DEFINITION.journey_scope;
      // Whether the page itself authored the slot is recorded, so a harness-created fallback never hides its absence.
      const slotPreexisting = await page.evaluate((sel) => {
        let s = document.querySelector(sel);
        const pre = Boolean(s);
        if (!s) { s = document.createElement("div"); s.id = sel.slice(1); s.style.minHeight = "40px"; document.body.appendChild(s); }
        return pre;
      }, SLOT);
      // Query: only the owned scope. Proxy journey: the page-side safe render below is ours. Native: the SDK renders what it is returned.
      const res = await step("query", () => page.evaluate((a) => window.alloy("sendEvent", a).then((x) => JSON.parse(JSON.stringify(x ?? null))), stockQueryOptions(SCOPE, native)));
      // Native: the page-wide response may carry other activities' propositions; the owned one is picked by its real identity.
      const own = native ? selectOwned(res?.propositions) : null;
      const prop = native ? (own.ok ? [own.proposition] : []) : (res?.propositions ?? []).filter((x) => x?.scope === SCOPE);
      const html = native ? (own.ok ? own.content : null) : prop.length === 1 ? prop[0]?.items?.[0]?.data?.content : null;
      await step("render", async () => {
        if (native) {
          // The SDK rendered the returned dom-action itself; only what it left in the slot is read and hash-bound.
          await page.waitForFunction((sel) => (document.querySelector(sel)?.innerHTML ?? "") !== "", SLOT, { timeout: 10000 }).catch(() => null);
          out.evidence.ownDiag = { code: own.code, count: own.count ?? 0 };
          if (!own.ok) throw new Error(own.code);
          const got = await page.evaluate((sel) => document.querySelector(sel)?.innerHTML ?? null, SLOT);
          out.evidence.slotDiag = slotDiagOf({ preexisting: slotPreexisting, html: got, owned: html });
          if (got === null) throw new Error("slot-absent");
          if (got === "") throw new Error("slot-empty");
          if (!validateOfferHtml(got) || got !== html) throw new Error("slot-mismatch");
          const hash = createHash("sha256").update(got).digest("hex");
          if (hash !== GUARD_DEFINITION.journey_native.offer_sha256) throw new Error("offer hash unknown");
          (out.evidence.rendered ??= []).push({ scope: SCOPE, hash, ok: true });
          return;
        }
        if (!validateOfferHtml(html)) throw new Error("offer is not safe to render");
        const hash = createHash("sha256").update(html).digest("hex");
        if (!GUARD_DEFINITION.journey_offer_hashes.includes(hash)) throw new Error("offer hash unknown");
        await page.evaluate(([sel, h]) => { document.querySelector(sel).innerHTML = h; return null; }, [SLOT, html]);
        (out.evidence.rendered ??= []).push({ scope: SCOPE, hash, ok: true });
      });
      await step("display", native
        ? async () => {
          for (let n = 0; n < 60; n++) {
            await live(collector.drain());
            if (displayOf(collector.snapshot().wire).length) return;
            await live(page.waitForTimeout(250));
          }
          throw new Error("the SDK emitted no display");
        }
        : () => { out.evidence.harnessDisplay += 1; return page.evaluate((a) => window.alloy("sendEvent", a).then(() => null), {
          xdm: { eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: [{ id: prop[0].id, scope: prop[0].scope, scopeDetails: prop[0].scopeDetails }] } } },
        }); });
    }
    else {
      await step("push(page_view)", () => page.evaluate((ev) => { window.airlock.push(ev); return null; }, pageViewEvent(PV.xdm)));
      // The product fills a reserved box but sends no Edge display for it (alloy-only boot), so the page notifies the display
      // through the same airlock push, from the proposition the real response returned; never from a recording.
      await step("display", async () => {
        if (native) {
          for (let n = 0; n < 60; n++) {
            await live(collector.drain());
            if (displayOf(collector.snapshot().wire).length) return;
            await live(page.waitForTimeout(250));
          }
          await live(collector.drain());
          out.evidence.state = await live(page.evaluate(() => JSON.parse(JSON.stringify(window.airlock.getState()))));
          await airlockDiag().catch(() => null);
          throw new Error("no-display");
        }
        const SCOPE = native ? GUARD_DEFINITION.journey_native.scope : GUARD_DEFINITION.journey_scope, SLOT = GUARD_DEFINITION.journey_slot;
        let prop = null;
        for (let n = 0; n < 60 && !prop; n++) {
          await live(collector.drain());
          const q = queryOf(collector.snapshot().wire).find((w) => w.status !== undefined && w.responseBody);
          const decisions = q ? JSON.parse(q.responseBody)?.handle?.find((h) => h?.type === "personalization:decisions")?.payload : null;
          prop = (decisions ?? []).find((x) => x?.scope === SCOPE) ?? null;
          if (prop && !(await page.evaluate((sel) => Boolean(document.querySelector(sel)?.getAttribute("data-airlock-filled")), SLOT))) prop = null;
          if (!prop) await live(page.waitForTimeout(250));
        }
        if (!prop) { await airlockDiag().catch(() => null); throw new Error("no filled offer to display"); }
        out.evidence.harnessDisplay += 1;
        await page.evaluate((ev) => { window.airlock.push(ev); return null; }, pageViewEvent({ eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: [{ id: prop.id, scope: prop.scope, scopeDetails: prop.scopeDetails }] } } }));
      });
    }
    const until = Date.now() + SETTLE_MS;
    if (arm === "airlock") {
      for (;;) {
        const s = await live(page.evaluate(() => JSON.parse(JSON.stringify(window.airlock.getState()))));
        const sum = s.summary ?? {};
        await live(collector.drain());
        const answered = interactOf(collector.snapshot().wire).filter((w) => w.status !== undefined || w.failed).length;
        if (s.fatal || interactOf(collector.snapshot().wire).some((w) => w.failed) || (sum.sendEventSettled && sum.consentDriven && answered >= 2)) { out.settled = true; out.evidence.state = s; break; }
        if (Date.now() > Math.min(until, deadline)) { out.evidence.state = s; break; }
        await live(page.waitForTimeout(500));
      }
    } else {
      for (;;) {
        await live(collector.drain());
        if (interactOf(collector.snapshot().wire).filter((w) => w.status !== undefined || w.failed).length >= 2) { out.settled = true; break; }
        if (Date.now() > Math.min(until, deadline)) break;
        await live(page.waitForTimeout(500));
      }
    }
    await live(page.waitForTimeout(1500));
    await live(collector.drain());
    if (arm === "airlock") out.evidence.state = await live(page.evaluate(() => JSON.parse(JSON.stringify(window.airlock.getState()))));
    if (arm === "airlock") {
      await airlockDiag();
      const slot = await page.evaluate((sel) => { const s = document.querySelector(sel); return s ? { filled: s.getAttribute("data-airlock-filled"), html: s.innerHTML } : null; }, GUARD_DEFINITION.journey_slot);
      // The slot subtree the product actually rendered is hashed and must equal the returned, allowlisted offer (assertJourney).
      if (slot && (native || slot.filled) && validateOfferHtml(slot.html)) (out.evidence.rendered ??= []).push({ scope: native ? GUARD_DEFINITION.journey_native.scope : GUARD_DEFINITION.journey_scope, hash: createHash("sha256").update(slot.html).digest("hex"), ok: true });
    }
    return out;
  } catch (e) {
    // Everything accumulated so far (steps, wire, evidence) travels with the failure; nothing is lost to the throw.
    if (e && typeof e === "object") e.partial = out;
    throw e;
  } finally {
    gate.decide(Boolean(gate.open));
    if (collector) { out.snapshot = collector.snapshot(); collector.close(); }
    await context.close().catch((e) => { out.closeError = errCode(e); });
  }
}

// One arm: persist the start, run the driver, always persist a final outcome (every exit path loses no evidence).
async function runArm({ arm, base, pageUrl, runDir, ledger, driver, bundleSha, deadline, signal, journey }) {
  startArm(ledger, arm);
  const gate = { open: false, ledger, budget: armBudget(arm), verify: (evidence) => preVendorGate({ arm, base, evidence, bundleSha, native: journey === "native" }) };
  gate.decision = new Promise((resolve) => { gate.decide = resolve; });
  const rec = { arm, error: null, error_code: null, problems: [], gate_problems: [], steps: [], wire: [], settled: false };
  let result = null;
  try {
    result = await driver({ arm, base, pageUrl, profile: profilePath(runDir, arm), gate, deadline, signal, journey });
  } catch (e) {
    rec.error = String(e?.message ?? e); rec.error_code = errCode(e);
    result = e?.partial ?? null;
  } finally { gate.decide(Boolean(gate.open)); }
  if (result) {
    Object.assign(rec, { steps: result.steps ?? [], settled: Boolean(result.settled), gate_problems: result.gateProblems ?? [], closeError: result.closeError ?? null });
    const snap = result.snapshot ?? result.evidence?.snap0 ?? { wire: [], sockets: [], scriptSha: {}, errors: [] };
    rec.wire = snap.wire; rec.sockets = snap.sockets; rec.observeErrors = snap.errors;
    const ev = result.evidence ?? {};
    if (rec.gate_problems.length) rec.problems.push(...rec.gate_problems);
    else if (arm === "stock") rec.problems.push(...assertStockRun({ wire: snap.wire, steps: rec.steps, frozenConsent: base.frozenConsent?.request_body }), ...assertRunOutcome({ arm, steps: rec.steps, wire: snap.wire, settled: rec.settled }).map(String));
    else rec.problems.push(
      ...assertGovernance({ state: ev.state, wire: snap.wire, sockets: snap.sockets, budget: armBudget(arm), bundleSha, scriptSha: snap.scriptSha, alloyShas: [...new Set([...(ev.alloyShas ?? []), ...Object.entries(snap.scriptSha ?? {}).filter(([u]) => /alloy/i.test(u)).map(([, h]) => h)])], mainScripts: ev.mainScripts ?? [], frozenConsent: base.frozenConsent?.request_body }).map(String),
      ...assertRunOutcome({ arm, steps: rec.steps, state: ev.state, wire: snap.wire, settled: rec.settled }).map(String),
    );
    if (!rec.gate_problems.length) rec.problems.push(...assertJourney({ wire: snap.wire, scope: journey === "native" ? GUARD_DEFINITION.journey_native.scope : GUARD_DEFINITION.journey_scope, native: journey === "native" ? GUARD_DEFINITION.journey_native : null, expectedOfferHashes: GUARD_DEFINITION.journey_offer_hashes, rendered: ev.rendered ?? [] }));
    rec.problems = rec.problems.map(String);
    rec.state = ev.state ?? null;
    const ownNow = journey === "native" ? selectOwned(decisionsOf(snap.wire)) : null;
    rec.diag = { slotDiag: ev.slotDiag ?? null, ownDiag: ev.ownDiag ?? null, display: { ...displayProvenance({ wire: snap.wire, ownId: ownNow?.ok ? ownNow.proposition.id : null, scope: journey === "native" ? GUARD_DEFINITION.journey_native.scope : GUARD_DEFINITION.journey_scope }), harnessExplicit: ev.harnessDisplay ?? 0, notifierSource: arm === "stock" ? "sdk:notificationHandler>collect>mergeDecisionsMeta" : "airlock-eds:render>notifyDisplayed>displayNotificationXdm" } };
    if (snap.errors?.length) rec.problems.push("evidence-lost: devtools observer error");
  } else rec.problems.push("evidence-lost: the driver returned nothing");
  rec.spent = spentFor(ledger, arm);
  const outcome = rec.error ? `ERROR:${rec.error_code}` : rec.problems.length ? "INCOMPLETE" : "COMPLETED";
  const file = writePrivate(runDir, `raw-${arm}.json`, JSON.stringify(rec, null, 2));
  finishArm(ledger, arm, outcome);
  return { rec, file };
}

// The Airlock arm loads the page's own opt-in URL (the pair marker plus the per-run id the stock arm carries).
export function airlockPageUrl(base) {
  const src = new URL(base.pageUrl);
  const u = new URL(src.origin);
  u.pathname = "/";
  const run = src.searchParams.get("run");
  u.search = `?airlock-pair=v1&arm=airlock&run=${run}&state=S1&google-ads=off&meta-pixel=off`;
  return u.toString();
}

// The one-shot hosted activation is only served inside its window; a launch outside it can never observe the page and
// would burn the single-use authorization, so it is refused before any custody or ledger side effect.
export function assertInWindow(window, now) {
  if (!window) return;
  const start = Date.parse(window.start), end = Date.parse(window.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new Error("activation window is not a valid start/end range");
  if (now < start || now >= end) throw new Error("outside the activation window");
}

export async function runPair({ out, readiness, repo = REPO, driver = playwrightDriver, bundleSha = null, headed = true, mode = "live", clock = () => Date.now(), window = null, journey = "proxy" }) {
  const base = loadBaseline(repo);
  if (!base.baselineConfigs) throw new Error("frozen baseline has no recorded library info");
  if (!headed) throw new Error("live mode is headed only");
  const pre = gitPreflight(repo);
  if (pre.length) { const e = new Error(`source tree: ${pre.join("; ")}`); e.preflight = pre; throw e; }
  const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" }).trim();
  const head = git("rev-parse", "HEAD"), tree = git("rev-parse", "HEAD^{tree}");
  const target = normalizeTarget(base.pageUrl);
  let receipt;
  try { receipt = JSON.parse(readFileSync(readiness ?? "", "utf8")); } catch { throw new Error("live mode needs the readiness receipt"); }
  const bad = checkReadiness(receipt, { head, tree, guardSha: GUARD_SHA256, out, assets: { bundle: bundleSha ?? receipt.assets_sha256?.bundle }, target, journey });
  if (bad.length) throw new Error(`readiness receipt refused: ${bad.length} binding(s) differ`);
  const expectedBundle = receipt.assets_sha256?.bundle;
  if (!expectedBundle) throw new Error("readiness receipt carries no bundle digest");
  const pageUrls = { stock: base.pageUrl, airlock: airlockPageUrl(base) };
  const canonical = (arm) => { const i = pageUrlInfo(pageUrls[arm]); return i && i.kind === arm ? `${i.base}|${i.run}|${i.state}` : `invalid ${arm} page`; };
  const inputOf = (arm) => ({ url: canonical(arm), viewport: base.input.viewport, locale: base.input.locale, timezone: base.input.timezone, headed: true, referrer: null, pageReplaced: false, arm });
  const eq = assertEquivalentArms({ input: inputOf("stock") }, { input: inputOf("airlock") });
  if (eq.length) throw new Error(`arms not equivalent: ${eq.join("; ")}`);

  assertInWindow(window, clock());
  const runDir = preparePrivateRun(out, { repo });
  consumeAuthorization(readiness);
  const ledger = ledgerPath(runDir);
  initLedger(ledger, { guardSha: GUARD_SHA256, runSha: sha(runDir) });
  writePrivate(runDir, "run.json", JSON.stringify({ mode, head, tree, source_dirty: false, bundle_sha256: expectedBundle, target_sha256: target, guard_sha256: GUARD_SHA256, run_location_sha256: sha(runDir), created: new Date().toISOString() }, null, 2));
  const results = {}, failures = [], files = {};
  let comparison = null, unsettled = false;
  let armNow = null;
  const abortAll = (reason) => { if (armNow) { try { finishArm(ledger, armNow, `ABORTED:${reason}`); } catch { /* arm already finished */ } } };
  // A signal cancels the in-flight arm; the normal path below then records the arm, writes the result and cleans up
  // before the process exits.
  const cancel = new AbortController();
  let signalled = null;
  const onSignal = (sig) => { signalled = String(sig); cancel.abort(); };
  process.once("SIGINT", onSignal); process.once("SIGTERM", onSignal);
  try {
    for (const arm of ["stock", "airlock"]) {
      armNow = arm;
      const r = await runArm({ arm, base, pageUrl: pageUrls[arm], runDir, ledger, driver, bundleSha: expectedBundle, deadline: clock() + ARM_DEADLINE_MS, signal: cancel.signal, journey });
      armNow = null;
      results[arm] = r; files[arm] = r.file;
      if (r.rec.error) failures.push(`${arm}: ${r.rec.error_code}`);
      if (!r.rec.settled) unsettled = true;
      for (const p of r.rec.problems) failures.push(`${arm}: ${p}`);
      // Any stock-arm problem (incl. whole-set journey problems) stops the run before the Airlock arm makes vendor requests.
      if (r.rec.error || r.rec.gate_problems.length || (arm === "stock" && r.rec.problems.length)) break;
    }
    if (results.stock && results.airlock) {
      const c = compareArms({ base, stockWire: results.stock.rec.wire, airlockWire: results.airlock.rec.wire, pageUrls });
      comparison = c.comparison;
      for (const p of c.problems) failures.push(`compare: ${p}`);
      if (comparison) files.comparison = writePrivate(runDir, "comparison.json", JSON.stringify(comparison, null, 2));
    } else failures.push("no stock/airlock pair to compare");
  } catch (e) {
    abortAll(errCode(e));
    failures.push(`runner: ${errCode(e)}`);
    files.sealed_errors = writePrivate(runDir, "sealed-errors.txt", String(e?.stack || e));
  }
  process.off("SIGINT", onSignal); process.off("SIGTERM", onSignal);
  if (signalled) failures.push(`runner: terminated by ${signalled}`);
  // Every browser has exited (context.close awaited), so the tree is final: tighten browser-default modes, then judge it.
  let custody = null;
  try { tightenPrivateTree(runDir); assertPrivateTree(runDir); } catch (e) { custody = e; }
  if (custody) {
    failures.push(`runner: ${errCode(custody)}`);
    files.sealed_custody = writePrivate(runDir, "sealed-custody.txt", String(custody.stack || custody));
  }
  const outcome = failures.length ? "incomplete" : "complete";
  const result = {
    outcome, failures, journey, guard_sha256: GUARD_SHA256, head, tree, files, unsettled, live_evidence: outcome === "complete",
    arms: Object.fromEntries(Object.entries(results).map(([n, r]) => [n, { error: r.rec.error_code, spent: r.rec.spent, steps: r.rec.steps.map((s) => `${s.name}:${s.status}`), problems: r.rec.problems.length }])),
    summary: comparison ? {
      arms: summarize(comparison.arms), arms_display: summarize(comparison.arms_display), stock_vs_consented: summarize(comparison.stock_vs_consented), airlock_vs_consented: summarize(comparison.airlock_vs_consented),
      stock_consent_vs_consented: comparison.stock_consent_vs_consented && summarize(comparison.stock_consent_vs_consented), airlock_consent_vs_consented: comparison.airlock_consent_vs_consented && summarize(comparison.airlock_consent_vs_consented),
      historical_non_gating: Object.fromEntries(HISTORICAL.filter((k) => comparison[k]).map((k) => [k, summarize(comparison[k])])),
    } : null,
  };
  files.result = writePrivate(runDir, "result.json", JSON.stringify(result, null, 2));
  if (signalled) process.exit(EXIT.INCOMPLETE);
  return result;
}

export async function describe(repo = REPO, journey = null) {
  const { buildAirlock } = await import(join(repo, "build.mjs"));
  const outdir = mkdtempSync(join(tmpdir(), "airlock-describe-"));
  try {
    await buildAirlock({ outdir });
    const base = loadBaseline(repo);
    const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" }).trim();
    return { journey, head: git("rev-parse", "HEAD"), tree: git("rev-parse", "HEAD^{tree}"), guard_sha256: GUARD_SHA256, target_sha256: normalizeTarget(base.pageUrl), bundle_sha256: sha(readFileSync(join(outdir, "eds.js"))), consented_baseline_sha256: base.consented.sha256, consented_baseline_provenance: base.consented.provenance.kind };
  } finally { rmSync(outdir, { recursive: true, force: true }); }
}

export async function main(argv = process.argv.slice(2), repo = REPO) {
  const flag = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
  // Source custody first: no argument side effect, ledger, bundle or browser work before the exact clean head and tree.
  const pre = gitPreflight(repo);
  if (pre.length) { console.error(`refused: ${pre.map((x) => String(x).split(":")[0]).join(",")}`); return EXIT.SOURCE; }
  if (argv.includes("--describe")) { const dj = flag("--journey") ?? null; if (dj !== null && !JOURNEYS.includes(dj)) { console.error(`usage: --journey must be one of ${JOURNEYS.join("|")}`); return EXIT.USAGE; } console.log(JSON.stringify(await describe(repo, flag("--journey") ?? null), null, 2)); return EXIT.OK; }
  if (!argv.includes("--live") || !flag("--readiness") || !flag("--out")) { console.error("usage: runner.mjs --describe | --live --readiness <receipt> --out <dir> [--journey proxy|native]"); return EXIT.USAGE; }
  try {
    const [ws, we] = [flag("--window-start"), flag("--window-end")];
    if ((ws === undefined) !== (we === undefined)) { console.error("usage: --window-start and --window-end go together"); return EXIT.USAGE; }
    const journey = flag("--journey");
    if (!JOURNEYS.includes(journey)) { console.error(`usage: --journey must be one of ${JOURNEYS.join("|")}`); return EXIT.USAGE; }
    const result = await runPair({ out: flag("--out"), readiness: flag("--readiness"), repo, window: ws !== undefined ? { start: ws, end: we } : null, journey });
    console.log(JSON.stringify({ outcome: result.outcome, failures: result.failures, arms: result.arms, summary: result.summary }, null, 2));
    return result.outcome === "complete" ? EXIT.OK : result.unsettled ? EXIT.UNSETTLED : EXIT.INCOMPLETE;
  } catch (e) {
    console.error(`refused: ${errCode(e)}`);
    return e.preflight ? EXIT.SOURCE : EXIT.REFUSED;
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main();
