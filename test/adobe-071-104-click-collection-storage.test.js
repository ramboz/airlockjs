// Spec 071-104 (SR-26.1 to SR-26.8, S-09; owner decision OD-3 = (b) / OD-4 = (a), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a):
// every `clickCollection` key and the link classification, compared between the pinned stock bundle recorded locally with its request held
// (test/fixtures/adobe-capture/local-recording-071-104.json, `rig/adobe-local-recording.mjs --slice=071-104`, 0 outbound, no response served)
// and the Airlock arm: real <a> clicks through the REAL chamber and seam in real Chromium. Each step's request count, the link details on the
// request and the sessionStorage click keys are compared. The Airlock arm aborts every request and reads the event from the aborted request's body.
// Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run (071-56).
// Each anchored assertion carries its row ID within two lines (R56-6); a row whose arms diverge is pinned open and NOT accepted.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { CLICK_KEYS_104 } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-104.json", "utf8"));
const stock = (name) => RECORDING.scenarios[name].result;
const ORIGIN = "https://local-recording.test";
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const project = (e) => {
  const am = e?.data?.__adobe?.analytics?.contextData?.a?.activitymap;
  return { eventType: e?.xdm?.eventType, webInteraction: e?.xdm?.web?.webInteraction || null, activitymap: am ? { link: am.link, region: am.region } : null };
};
// The page URL and origin differ between the arms (the replay page carries a capture query), so they are replaced before comparing.
const norm = (v, origin, href) => JSON.parse((href ? JSON.stringify(v).split(href).join(`${ORIGIN}/`) : JSON.stringify(v)).split(origin).join(ORIGIN));
// A stored value is compared as data, not as text: the key order is not part of the behavior.
const storedData = (stored) => stored.map((s) => ({ key: s.key, value: JSON.parse(s.value) }));
const stepsOf = (steps) => steps.map((s) => ({ requests: s.requests, events: s.events, stored: s.stored }));
const typesOf = (steps) => steps.flatMap((s) => s.events.flat().map((e) => e.webInteraction && e.webInteraction.type));

describe("071-104 the recording is local, held and answers nothing", () => {
  it("071-104 the recording made no outbound request and served no response", () => {
    expect(RECORDING.provenance.slice).toBe("071-104");
    expect(RECORDING.provenance.outbound_requests).toBe(0);
    for (const [name, sc] of Object.entries(RECORDING.scenarios)) {
      expect(sc.outbound, name).toEqual([]);
      expect(JSON.stringify(sc)).not.toMatch(/"response_body"|"response":/);
    }
    expect(Object.keys(RECORDING.scenarios).sort()).toEqual(Object.keys(CLICK_KEYS_104).sort());
  });
});

describe.runIf(real)("071-104 click-collection keys: stock recording versus the real chamber (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  // One Airlock-arm run of a recorded scenario's plain-data spec; returns the same per-step shape the recorder stores.
  const viaAirlock = async (name) => {
    const spec = CLICK_KEYS_104[name];
    const seen = [];
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null,
      respond: (req) => { if (req.method() === "POST" && /\/v1\/interact\?/.test(req.url())) seen.push(req.postData()); return "abort"; },
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>window.__diag=[];AirlockEds.bootAlloy(Object.assign(${JSON.stringify(BASE)},{clickCollectionEnabled:true},${JSON.stringify(spec.config || {})},{onDiagnostic:(d)=>window.__diag.push(d)})).then((h)=>{window.__handle=h;window.__boot="ok"},(e)=>{window.__boot="rej:"+e.message});</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        const origin = await page.evaluate(() => location.origin);
        const href = await page.evaluate(() => location.href);
        await page.evaluate(({ links, origin, from }) => {
          for (const l of links) {
            const el = document.createElement("a");
            el.id = l.id; el.href = l.href.startsWith(from) ? origin + l.href.slice(from.length) : l.href; el.textContent = l.id;
            for (const [k, v] of Object.entries(l.attrs || {})) el.setAttribute(k, v);
            document.body.appendChild(el);
          }
          document.addEventListener("click", (e) => e.preventDefault());
        }, { links: spec.links, origin, from: ORIGIN });
        const steps = [];
        for (const step of spec.steps) {
          await page.evaluate((s) => {
            if (s.click) document.getElementById(s.click).click();
            else window.__handle.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "next-page" } } } }).catch(() => {});
          }, step);
          await page.waitForTimeout(1200);
          const bodies = [...new Set(seen)].map((b) => JSON.parse(b));
          const stored = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => /click/i.test(k)).sort().map((k) => ({ key: k, value: sessionStorage.getItem(k) })));
          steps.push({ requests: bodies.length, events: bodies.map((b) => b.events.map(project)), stored });
        }
        return { origin, href, boot: await page.evaluate(() => window.__boot), steps };
      },
    });
    const run = r.results.run;
    return { boot: run.boot, steps: norm(run.steps, run.origin, run.href) };
  };
  const both = async (name) => ({ rec: stock(name), air: await viaAirlock(name) });
  const same = (name, rec, air) => {
    expect(air.boot, name).toBe("ok");
    const sh = (steps) => stepsOf(steps).map((x) => ({ ...x, stored: storedData(x.stored) }));
    expect(sh(air.steps), name).toEqual(sh(norm(rec.steps, ORIGIN)));
  };

  it("071-104 SR-26.1 clickCollectionEnabled false sends no link event; on, the click is sent as an exit link", async () => {
    const off = await both("collection-off-external");
    const offInt = await both("collection-off-internal");
    const on = await both("collection-on-external");
    // SR-26.1: stock sends nothing for an external or internal link when off, and one exit link when on; the chamber does the same.
    expect([off.rec.steps[0].requests, offInt.rec.steps[0].requests, on.rec.steps[0].requests]).toEqual([0, 0, 1]);
    expect([off.air.steps[0].requests, offInt.air.steps[0].requests, on.air.steps[0].requests]).toEqual([0, 0, 1]);
    for (const [n, x] of [["collection-off-external", off], ["collection-off-internal", offInt], ["collection-on-external", on]]) same(n, x.rec, x.air);
    expect(typesOf(on.air.steps)).toEqual(["exit"]);
  }, T * 3);

  it("071-104 SR-26.2 internalLinkEnabled false suppresses internal links only; true sends them", async () => {
    const off = await both("internal-off");
    const on = await both("internal-on");
    // SR-26.2: with it off only the external click is sent (type exit), with it on the internal click is sent (type other), as recorded.
    expect(typesOf(off.rec.steps)).toEqual(["exit"]);
    expect(typesOf(off.air.steps)).toEqual(["exit"]);
    expect(typesOf(on.rec.steps)).toEqual(["other"]);
    expect(typesOf(on.air.steps)).toEqual(["other"]);
    same("internal-off", off.rec, off.air);
    same("internal-on", on.rec, on.air);
  }, T * 2);

  it("071-104 SR-26.3 externalLinkEnabled false suppresses external links only; true sends them", async () => {
    const off = await both("external-off");
    const on = await both("external-on");
    // SR-26.3: with it off only the internal click is sent, with it on the external click is sent, as recorded.
    expect(typesOf(off.rec.steps)).toEqual(["other"]);
    expect(typesOf(off.air.steps)).toEqual(["other"]);
    expect(typesOf(on.rec.steps)).toEqual(["exit"]);
    expect(typesOf(on.air.steps)).toEqual(["exit"]);
    same("external-off", off.rec, off.air);
    same("external-on", on.rec, on.air);
  }, T * 2);

  it("071-104 SR-26.4 downloadLinkEnabled false suppresses download links only; true sends them", async () => {
    const off = await both("download-off");
    const on = await both("download-on");
    // SR-26.4: with it off the pdf click is not sent and the external click is; with it on the pdf click is sent as a download, as recorded.
    expect(typesOf(off.rec.steps)).toEqual(["exit"]);
    expect(typesOf(off.air.steps)).toEqual(["exit"]);
    expect(typesOf(on.rec.steps)).toEqual(["download"]);
    expect(typesOf(on.air.steps)).toEqual(["download"]);
    same("download-off", off.rec, off.air);
    same("download-on", on.rec, on.air);
  }, T * 2);

  it("071-104 SR-26.5 eventGroupingEnabled sends an internal click at once when off and with the next page-view event when on; an external click is always sent at once", async () => {
    const off = await both("grouping-off-internal");
    const on = await both("grouping-on-internal");
    const ext = await both("grouping-on-external");
    // SR-26.5: grouping off sends one request at once; on, the click step sends none and the page-view step sends one that carries the link.
    expect(off.rec.steps.map((s) => s.requests)).toEqual([1]);
    expect(off.air.steps.map((s) => s.requests)).toEqual([1]);
    expect(on.rec.steps.map((s) => s.requests)).toEqual([0, 1]);
    expect(on.air.steps.map((s) => s.requests)).toEqual([0, 1]);
    expect(on.air.steps[1].events[0][0].eventType).toBe("web.webpagedetails.pageViews");
    expect(typesOf(ext.air.steps)).toEqual(["exit"]);
    same("grouping-off-internal", off.rec, off.air);
    same("grouping-on-internal", on.rec, on.air);
    same("grouping-on-external", ext.rec, ext.air);
  }, T * 3);

  it("071-104 SR-26.6 sessionStorageEnabled keeps the saved click in sessionStorage; off keeps nothing", async () => {
    const off = await both("storage-off");
    const on = await both("storage-on");
    // SR-26.6: on, the click is stored under the click-data key after the click step; off, no click key exists; the chamber matches key and value.
    expect(off.rec.steps[0].stored).toEqual([]);
    expect(off.air.steps[0].stored).toEqual([]);
    expect(on.rec.steps[0].stored).toHaveLength(1);
    expect(storedData(on.air.steps[0].stored)).toEqual(storedData(on.rec.steps[0].stored));
    expect(on.rec.steps[0].stored[0].key).toBe("com.adobe.alloy.908936ED5D35CC220A495CD4@AdobeOrgclickData");
    same("storage-off", off.rec, off.air);
  }, T * 2);

  // S-09 is OPEN (partial): the key and its click value agree, but after the next page-view event stock overwrites the entry with the page
  // *name* (pageIDType 1) and the chamber leaves the page URL (pageIDType 0). Neither arm removes the key. Pinned, not accepted; a Tier A question.
  it("071-104 S-09 (open, not accepted) after the next page-view event stock keeps a page-name record and the chamber keeps a page-URL record", async () => {
    const on = await both("storage-on");
    const after = on.rec.steps[1].stored;
    expect(after).toHaveLength(1);
    expect(JSON.parse(after[0].value)).toEqual({ pageName: "next-page", pageIDType: 1 });
    expect(on.air.steps[1].stored).toHaveLength(1);
    expect(on.air.steps[1].stored[0].key).toBe(after[0].key);
    expect(JSON.parse(on.air.steps[1].stored[0].value)).toEqual({ pageName: `${ORIGIN}/`, pageIDType: 0 });
  }, T);

  it("071-104 SR-26.7 downloadLinkQualifier defaults to document extensions; a custom one matches the lowercased, query-trimmed URL and replaces the default", async () => {
    const names = ["qualifier-default-download", "qualifier-default-page", "qualifier-custom-match", "qualifier-custom-replaces-default"];
    const r = {};
    for (const n of names) r[n] = await both(n);
    // SR-26.7: pdf is a download and html is other by default; the custom pattern makes DATA.XYZ a download and turns the pdf into other, as recorded.
    expect(names.map((n) => typesOf(r[n].rec.steps))).toEqual([["download"], ["other"], ["download"], ["other"]]);
    expect(names.map((n) => typesOf(r[n].air.steps))).toEqual([["download"], ["other"], ["download"], ["other"]]);
    for (const n of names) same(n, r[n].rec, r[n].air);
  }, T * 4);

  it("071-104 SR-26.8 a download attribute makes a link a download even when the qualifier does not match; an empty one does not", async () => {
    const names = ["download-attribute-named", "download-attribute-empty", "download-attribute-absent"];
    const r = {};
    for (const n of names) r[n] = await both(n);
    // SR-26.8: stock types the named attribute as download and the empty and absent ones as other; the chamber must agree.
    expect(names.map((n) => typesOf(r[n].rec.steps))).toEqual([["download"], ["other"], ["other"]]);
    expect(names.map((n) => typesOf(r[n].air.steps))).toEqual([["download"], ["other"], ["other"]]);
    for (const n of names) same(n, r[n].rec, r[n].air);
  }, T * 3);
});
