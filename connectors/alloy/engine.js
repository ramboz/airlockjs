/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ../../adapters/eds/martech.js for the license notice.
 */
// The DOM-free Alloy host engine (spec 072-08 S6a, ADR-0075): the consent vector and seal state, the ADR-0070 Edge verdict,
// opt-out generations, the view-cache feed, the `egress.dispatch` capability and the serial event queue. It lived inline in
// `bootAlloy` (adapters/eds/index.js); moving it here changes no behaviour. It names no DOM global: everything realm-bound is
// injected, so the same module can run on the main thread or in the hub worker. The only network access is the injected
// `fetch` (default: the realm's own); the host's seams run before `egress.dispatch` is ever called.
import { resolveConsent } from "../../core/consent.js";

/**
 * @param {object} deps
 * @param {Record<string,string>|null} deps.consentRef  the live consent vector the host reads (null: consent hold off)
 * @param {boolean} deps.consentInputWired  whether the page already gave a consent input at boot
 * @param {() => object} deps.getHost  the wrapped-SDK host (built after the engine, so resolved lazily)
 * @param {(record: object) => void} deps.warnDiagnostic  diagnostic sink
 * @param {{ clear: () => void }} deps.clicks  stops click collection on refusal (a late-bound main-thread object)
 * @param {(candidates: readonly object[], sent: object) => object|undefined} deps.pickContained
 * @param {(consentRef: object) => { consent: object }} deps.shapeAlloyConsent
 * @param {{ store: Function }} deps.viewCache
 * @param {(p: unknown) => boolean} deps.isViewProposition
 * @param {Set<{ matches: Function, issued: Function, failed: Function }>} deps.redirectWatches
 * @param {typeof fetch} [deps.fetch]  the realm's transport; the hub worker has no network, so it injects a round trip to the main-thread pump (ADR-0075)
 * @param {number} deps.maxHeld  the consent-hold ring cap
 * @param {string} deps.purposes  the egress purposes named in the ring-overflow diagnostic
 * @param {(entry: object) => Promise<void>} deps.runEntry  runs one queued event (renderer/DOM bound, stays on the caller's side)
 * @param {(ctx: unknown) => void} deps.onDisplayRan  called after a front-queued display ran while waiting
 * @param {(pageRec: object) => void} deps.acceptPageName
 */
export function createAlloyEngine(deps) {
  const { consentRef, getHost, warnDiagnostic, clicks, pickContained, shapeAlloyConsent, viewCache, isViewProposition, redirectWatches, maxHeld, purposes, runEntry, onDisplayRan, acceptPageName } = deps;
  const doFetch = (...a) => (deps.fetch || fetch)(...a);
  const host = {
    setConsent: (...a) => getHost().setConsent(...a),
    expectEdgeConsent: (...a) => getHost().expectEdgeConsent(...a),
    expectOptOutConsent: (...a) => getHost().expectOptOutConsent(...a),
    reconsider: (...a) => getHost().reconsider(...a),
  };
  // Mutable state the caller's bridge code also reads and writes (the page's consent calls, the stored-hash adoption).
  const s = { edgeRegs: [], consentEpoch: 0, sentHashes: new Map(), savedHashes: new Map(), pageConsentObject: null, pendingIdentityMap: null, consentInputWired: deps.consentInputWired };
  // The vector half of a consent update (also the whole of `handle.setConsent`): (a) the seam's live ref,
  // (b) the chamber message that drives Alloy's own setConsent.
  const applyVector = (v) => {
    if (!consentRef || !v) return;
    s.consentInputWired = true;
    Object.assign(consentRef, v);
    if (resolveConsent(consentRef, "analytics_storage") !== "granted") clicks.clear();
    // 071-53: a page-side refusal outranks any Edge answer still in flight; the registrations stay (hashes, outstanding()) but can no longer grant.
    if (consentRef.analytics_storage === "denied") {
      s.consentEpoch += 1;
      for (const x of s.edgeRegs) x.stale = true;
    }
    addOptOutGeneration();
    host.setConsent(consentRef);
  };

  // ADR-0070 (TCF / Adobe 1.0 consent, vector boots): the Edge's own consent state decides. Registered arrays
  // (oldest first) are the requests the seal lets out while pending; the mirror follows stock's per
  // `standard.version` last-sent hashes (updated at call time, rolled back to the last saved on failure).
  const entryHashes = (array) => new Map(array.filter((c) => c && typeof c === "object").map((c) => [`${c.standard}.${c.version}`, canon(c)]));
  const syncEdgeRegs = () => host.expectEdgeConsent(s.edgeRegs.map((x) => x.array));
  const rollbackEdgeHashes = () => { s.sentHashes = new Map(s.savedHashes); };
  // A failed exempt request leaves no verdict: consent stays pending and events held (ADR-0070 residual) unless stock's own retry or a later changed call re-sends.
  const edgeRequestFailed = (req, why) => {
    if (!req.edgeConsent) return;
    rollbackEdgeHashes();
    warnDiagnostic({ level: "warn", kind: "consent", disposition: "consent-request-failed", reason: `the TCF / Adobe 1.0 consent request failed (${why}) — consent stays pending and events stay held until stock retries or the page makes a changed call` });
  };
  const readEdgeVerdict = (parsed) => {
    for (const h of Array.isArray(parsed && parsed.handle) ? parsed.handle : []) {
      if (!h || h.type !== "state:store" || !Array.isArray(h.payload)) continue;
      for (const e of h.payload) {
        const m = e && typeof e.key === "string" && /^kndctr_.+_consent$/.test(e.key) && typeof e.value === "string" ? /(?:^|;)general=(in|out)(?:;|$)/.exec(e.value) : null;
        if (m) return m[1];
      }
    }
    return null;
  };
  // Seal-only: mutate the live ref and re-run parked requests; the chamber is never messaged, so Alloy sends no second set-consent.
  const applyEdgeVerdict = (reg, verdict) => {
    if (!consentRef) return;
    if (verdict === "in") {
      if (reg.stale || reg.epoch !== s.consentEpoch) {
        warnDiagnostic({ level: "warn", kind: "consent", disposition: "consent-verdict-ignored", reason: "the Edge answered in after the page refused consent — the refusal stands" });
        return;
      }
      consentRef.analytics_storage = "granted";
      if (reg.vector && reg.vector.personalization) consentRef.personalization = reg.vector.personalization;
    } else {
      consentRef.analytics_storage = "denied";
      consentRef.personalization = "denied";
      clicks.clear();
      addOptOutGeneration();
    }
    host.reconsider();
  };
  // The exempt response: the verdict (only from the latest registration's answer) is applied first, then only the consent
  // cookie entry is relayed, whatever the verdict, so the stripped request's fresh ECID never replaces the visitor's.
  const relayConsentOnly = (rawBody) => {
    let parsed;
    try { parsed = JSON.parse(rawBody); } catch { return rawBody; }
    if (!parsed || !Array.isArray(parsed.handle)) return rawBody;
    const handle = parsed.handle
      .filter((h) => !(h && h.type === "identity:result"))
      .map((h) => (h && h.type === "state:store" && Array.isArray(h.payload) ? { ...h, payload: h.payload.filter((e) => e && typeof e.key === "string" && /^kndctr_.+_consent$/.test(e.key)) } : h));
    return JSON.stringify({ ...parsed, handle });
  };
  const finishEdgeResponse = (req, rawBody) => {
    let sentConsent;
    try { sentConsent = JSON.parse(req.body).consent; } catch { sentConsent = undefined; }
    const at = s.edgeRegs.findIndex((x) => x.key === canon(sentConsent));
    let parsed;
    try { parsed = JSON.parse(rawBody); } catch { parsed = null; }
    if (at >= 0) {
      const reg = s.edgeRegs[at];
      for (const [k, h] of entryHashes(reg.array)) s.savedHashes.set(k, h);
      const latest = at === s.edgeRegs.length - 1;
      s.edgeRegs = s.edgeRegs.slice(at + 1);
      syncEdgeRegs();
      if (latest) {
        const verdict = readEdgeVerdict(parsed);
        if (verdict) applyEdgeVerdict(reg, verdict);
        else warnDiagnostic({ level: "warn", kind: "consent", disposition: "consent-verdict-missing", reason: "the Edge answered without a consent cookie entry — consent stays pending, events stay held" });
      }
    }
    return relayConsentOnly(rawBody);
  };

  // The hub path: the exempt request's real answer is read on main (the pump), and main's engine applies it as it would its own.
  const settleEdgeRequest = (request, { ok, body }) => {
    const req = { ...request, edgeConsent: true };
    if (ok) finishEdgeResponse(req, body);
    else edgeRequestFailed(req, "the request failed");
  };

  const egress = {
      // The ADR-0010 capability's orchestrator-side implementation: the REAL
      // fetch of whichever realm runs the engine (ADR-0004). The host runs the endpoint/consent/config
      // gates BEFORE calling this, so a held interact never reaches the network.
      // 064-34: the host's own timeout answered the chamber while this request was still pending, so Alloy saw a failure
      // and may resend: restore the generation now (once; a late failure of the same request then restores nothing).
      onTimeout(req) { restoreOnTimeout.get(req)?.(); },
      async dispatch(req) {
        const matchedGeneration = retireOptOutGenerations(req.body);
        let restored = false;
        const restoreOnce = () => { if (restored) return; restored = true; restoreAfterFailure(matchedGeneration); };
        if (matchedGeneration) restoreOnTimeout.set(req, restoreOnce);
        const watch = redirectWatches.size ? [...redirectWatches].find((w) => w.matches(req.body)) : undefined;
        if (watch) redirectWatches.delete(watch);
        // 064-18 (AC1/AC3): the seam-sanitized transport init (cache / credentials / referrerPolicy /
        // keepalive) is applied, and every response header the page can read is handed back
        // (`x-adobe-edge` and `Retry-After` drive Alloy's edge-cluster state and retry delay).
        let res;
        try {
          const sent = doFetch(req.url, { method: req.method || "POST", headers: req.headers || {}, body: req.body, ...(req.init || {}) }, req.edgeConsent ? { edge: true } : req.optOutConsent ? { optOut: true } : undefined);
          // The display's own watch resolves at issue only for a keepalive request, which the browser may finish after the navigation; any other waits for its answer (bounded by the renderer's timer). No claim that a started plain request survives the navigation.
          if (watch && req.init && req.init.keepalive === true) watch.issued();
          res = await sent;
          if (watch) watch.issued();
        } catch (e) {
          if (watch) watch.failed(e);
          restoreOnce();
          edgeRequestFailed(req, "the request threw");
          throw e;
        }
        // Any rejection after the answer (body read, headers, view cache) is also a failure Alloy never stores.
        try {
          if (res.ok === false) { restoreOnce(); edgeRequestFailed(req, `HTTP ${res.status}`); }
          if (watch && res.ok === false) watch.failed(new Error(`HTTP ${res.status}`));
          const body = typeof res.text === "function" ? await res.text() : "";
          const headers = {};
          if (res.headers && typeof res.headers.forEach === "function") res.headers.forEach((v, k) => { headers[k] = v; });
          if (!headers["content-type"]) headers["content-type"] = "application/json";
          if (res.ok !== false) cacheViewPropositions(req.body, body);
          // Whatever the status, only the consent entry leaves an exempt response; only an OK one is a verdict.
          if (req.edgeConsent) return { status: res.status, statusText: res.statusText, headers, body: res.ok !== false ? finishEdgeResponse(req, body) : relayConsentOnly(body) };
          return { status: res.status, statusText: res.statusText, headers, body };
        } catch (e) {
          restoreOnce();
          edgeRequestFailed(req, "the request threw");
          throw e;
        }
      },
  };

  // The Edge answer carries every view's propositions, but the chamber's Alloy hands back only the page-wide
  // and current-view ones; the main thread reads the rest here, off the response it already relays.
  const viewPropositionsOf = (handles) => {
    const found = [];
    for (const h of Array.isArray(handles) ? handles : []) {
      if (h && h.type === "personalization:decisions" && Array.isArray(h.payload)) found.push(...h.payload.filter(isViewProposition));
    }
    return found;
  };
  const cacheViewPropositions = (requestBody, responseBody) => {
    try {
      const asked = JSON.parse(requestBody);
      if (!(asked && asked.events && asked.events.some((ev) => ev && ev.query && ev.query.personalization))) return;
      viewCache.store(viewPropositionsOf(JSON.parse(responseBody).handle));
    } catch (e) { /* not a personalization exchange */ }
  };
  // 064-28: stock's `applyResponse` runs the personalization `onBeforeEvent`, so an applied response warms the view cache
  // (and initializes it, even with nothing view-scoped in it) exactly as a fetched one does.
  // 064-29: it merges into the cache but is not the "latest" fetched storage a named view is answered from.
  const cacheAppliedResponse = (responseBody) => {
    viewCache.store(viewPropositionsOf(responseBody && responseBody.handle), { fetched: false });
  };

  // 068-03: the consent value Alloy's refusal request carries on the wire, registered so the
  // host forwards an opt-out only when it matches.
  // 064-33: while a page object is posted to the chamber, it is registered too (the vector-shaped consent
  // stays registered for the chamber's one retry after Alloy rejects the object).
  // 064-34: each update adds a generation instead of replacing the last, so a request still in flight for an
  // update a newer one superseded keeps its registration. Every value is one the page itself gave, and the host
  // forwards an opt-out only while consent is denied, so a stale value cannot widen what leaves.
  // Lifetime is request-correlated: Alloy runs setConsent through a serialized task queue and sends a request only
  // when the consent differs from the last one it stored, so a request leaving means its update is settled (an object
  // Alloy rejects sends none; the chamber's vector retry is then the request). When a request leaves, the oldest
  // generation holding its value and every older one are consumed, so a value already sent is held when replayed.
  // A page that gives the same update twice in a row adds no generation, even after the first was consumed
  // (Alloy sends no request for it). Alloy stores a consent only once its request succeeds, so when a request fails
  // (network error, non-ok answer, or any throw reading the answer) the generation it consumed is put back: Alloy's own fallback to its other host
  // and the page's identical repeat both send the same consent again and match it. A failed request for an older
  // update restores only its own generation and leaves a newer one untouched; the host's own timeout (core 068-04, `caps.egress.onTimeout`) restores it the same way, once per request. No timer of ours, no cap;
  // only updates whose request never left linger, and the next request matching a later generation clears them.
  // A value no update produced is in no generation, so it is held as before.
  let optOutGenerations = [];
  let lastUpdateKey = null; // survives consumption: Alloy stores the last consent it sent and sends nothing for a repeat
  // 071-52 (ADR-0062 amendment): the page-validated identity maps (wire form, oldest first) registered beside a generation's page object.
  // A same-consent repeat appends to the generation `lastUpdateKey` last produced, even once it was consumed: a failed request restores that very
  // object, and stock then sends the later map's queued task.
  const genMaps = new WeakMap();
  let lastGeneration = null;
  const registerOptOutConsent = () => {
    const values = [];
    const companions = [];
    for (const g of optOutGenerations) {
      const maps = genMaps.get(g) || [];
      g.forEach((v, i) => { values.push(v); companions.push(i === 0 && g.length === 2 && maps.length ? { identityMap: maps } : null); });
    }
    host.expectOptOutConsent(values, companions);
  };
  // Key-order-free, like the host's own comparison, so a re-serialised value still matches.
  const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const addOptOutGeneration = () => {
    const values = consentRef ? [...(s.pageConsentObject ? [s.pageConsentObject] : []), shapeAlloyConsent(consentRef).consent] : [];
    const key = canon(values);
    const map = s.pendingIdentityMap;
    s.pendingIdentityMap = null;
    if (key === lastUpdateKey) {
      if (map && lastGeneration) {
        const maps = genMaps.get(lastGeneration) || [];
        if (!maps.some((x) => canon(x) === canon(map))) maps.push(map);
        genMaps.set(lastGeneration, maps);
        if (optOutGenerations.includes(lastGeneration)) registerOptOutConsent();
      }
      return;
    }
    lastUpdateKey = key;
    lastGeneration = values;
    genMaps.set(values, map ? [map] : []);
    optOutGenerations.push(values);
    registerOptOutConsent();
  };
  const retireOptOutGenerations = (body) => {
    if (!optOutGenerations.length || typeof body !== "string") return null;
    let sent;
    let sentMap;
    try { const parsed = JSON.parse(body); sent = parsed.consent; sentMap = parsed.identityMap; } catch { return null; }
    if (sent === undefined) return null;
    const want = canon(sent);
    const matching = [];
    optOutGenerations.forEach((g, i) => { if (g.some((v) => canon(v) === want)) matching.push(i); });
    if (!matching.length) return null;
    // The seal forwards the maximal (ties: newest) registered map the request's map contains; retire the generation that holds it, so an
    // Alloy-added ECID on the wire still pairs. With no such map, the oldest holder of the value, as before.
    let at = matching[0];
    if (sentMap && typeof sentMap === "object") {
      const entries = matching.flatMap((i) => (genMaps.get(optOutGenerations[i]) || []).map((m) => ({ i, m })));
      const chosen = pickContained(entries.map((e) => e.m), sentMap);
      if (chosen !== undefined) at = entries.filter((e) => e.m === chosen).pop().i;
    }
    const matched = optOutGenerations[at];
    optOutGenerations = optOutGenerations.slice(at + 1);
    registerOptOutConsent();
    return matched;
  };
  // The request failed, so Alloy stored nothing and sends the same consent again: put its generation back (oldest, by identity).
  const restoreAfterFailure = (matched) => {
    if (!matched || optOutGenerations.includes(matched)) return;
    optOutGenerations.unshift(matched);
    registerOptOutConsent();
  };
  const restoreOnTimeout = new WeakMap(); // request object -> its one-shot restore, for the host's timeout hook
  // The serial event queue (while consent is not granted the first event waits inside Alloy's own pending queue, the rest wait here).
  const waiting = [];
  let running = false;
  let wake = null;
  const nudge = () => { if (wake) wake(); };
  // Waits for `promise`, sending any front-queued display meanwhile: a display queued by a command (applyResponse)
  // that the head entry is gated on must not wait behind that gate (064-29).
  const drainDisplaysUntil = async (promise, ctx) => {
    let done = false;
    const all = promise.then(() => { done = true; });
    while (!done) {
      if (waiting.length && waiting[0].display) {
        await runEntry(waiting.shift());
        onDisplayRan(ctx);
        continue;
      }
      await Promise.race([all, new Promise((r) => { wake = r; })]);
      wake = null;
    }
  };
  const pump = async () => {
    if (running) return;
    running = true;
    while (waiting.length) await runEntry(waiting.shift());
    running = false;
  };
  // Adds an entry (front: a display) and, while consent is closed, bounds the wait by the hold ring (oldest held event dropped).
  const place = (entry, front) => {
    if (front) waiting.unshift(entry); else waiting.push(entry);
    nudge();
    if (consentRef && resolveConsent(consentRef, "analytics_storage") !== "granted") {
      while (waiting.length > maxHeld) {
        // A redirect display (always at the front) is kept: the oldest held event goes instead (064-29); with only displays held, the oldest display.
        const at = waiting.findIndex((w) => !w.display);
        const dropped = waiting.splice(at < 0 ? waiting.length - 1 : at, 1)[0];
        dropped.resolve(undefined);
        if (dropped.markIssued) dropped.markIssued();
        if (dropped.pageRec) acceptPageName(dropped.pageRec);
        if (typeof dropped.onDrop === "function") dropped.onDrop();
        warnDiagnostic({
          level: "warn",
          kind: "consent",
          disposition: "dropped",
          purpose: purposes,
          reason: `consent hold ring full (cap ${maxHeld}) — oldest held event dropped`,
        });
      }
    }
  };

  return { state: s, canon, egress, applyVector, settleEdgeRequest, entryHashes, syncEdgeRegs, registerOptOutConsent, addOptOutGeneration, cacheAppliedResponse, drainDisplaysUntil, pump, place };
}
