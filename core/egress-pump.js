/**
 * Main-thread egress pump (spec 072-08 S5, ADR-0075): the ONLY network path once the hub owns the logic. The hub
 * has no network, so every `egress-req` and every cached unload body ends here. The pump never trusts the hub's
 * pre-filter: per send it RE-RUNS `egressVerdict` on its own current consent vector and `checkEndpointCeiling` on
 * the url, and drops a stale opt-out `gen`. With a `requiredPurposes` registry (main's own, copied at construction) it also requires every
 * request to claim at least the purposes registered for its endpoint, and refuses an unregistered endpoint: the hub's claim is never the source. A `hold` verdict is a drop here (the pump has no buffer; the hub holds).
 * A seal that guards data leaving the page runs in the realm that sends (arch-08 §4.1).
 *
 * Wire shapes: contracts/bridge-protocol.d.ts (experimental). Wiring `flushUnload` to pagehide /
 * visibilitychange is the booting adapter's job (later step); this module installs no listeners.
 */
import { egressVerdict, resolveConsent, DEFAULT_GRANTED_PURPOSES } from "./consent.js";
import { checkEndpointCeiling, originPath } from "./endpoint-ceiling.js";
import { stripPersonalizationQuery } from "./personalization-split.js";
import { edgeForward, optOutForward } from "./edge-consent.js";
import { createKeepaliveTracker, fetchInit, sanitizeFetchInit } from "./egress.js";

const ENCODER = new TextEncoder();

export function createEgressPump({
  ceiling = [],
  strict = false,
  holdOnDenied = false,
  requiredPurposes = null, // main's own registry: [{ endpoint, purposes }]; when set, a request must claim every purpose registered for its endpoint (never trust the hub's claim), and an unregistered endpoint is refused
  purposesFor = {}, // handler id -> governing purposes for its unload-cache requests; falls back to the cache message's own `purposes`, else the cache is dropped (fail closed)
  fetchImpl = typeof fetch !== "undefined" ? fetch : null,
  diagnose = () => {},
  respond = null, // posts an `egress-res` to the hub for a request that asked for a reply (round-trip egress.dispatch)
  keepaliveTracker = createKeepaliveTracker(),
  consentEdge: edgeDecl = null, // the connector's declared ADR-0070 Edge-verdict request (path, drop paths, state-entry filter); absent: no exemption
  consentOptOut: optOutDecl = null, // the connector's declared 068-02 opt-out signal (path, match, forwarded keys); absent: no exemption
  onEdgeResponse: edgeSink = null, // main's own read of an exempt request's outcome: ({ request, ok, body }); the verdict is never taken from the hub
} = {}) {
  // Copied and frozen: main's registry cannot be moved after construction through the caller's array.
  const registry = Array.isArray(requiredPurposes)
    ? Object.freeze(requiredPurposes.map((r) => Object.freeze({ endpoint: r && r.endpoint, purposes: Object.freeze(Array.isArray(r && r.purposes) ? [...r.purposes] : []) })))
    : null;
  let vector = {};
  let consentEdge = edgeDecl;
  let onEdgeResponse = edgeSink;
  const consentOptOut = optOutDecl;
  let optOutExpected = []; // main's registered opt-out `consent` values (and companions); the hub's claim never widens them
  let optOutCompanions = [];
  const optOutReported = new Set();
  let edgeExpected = []; // the consent arrays MAIN registered (oldest first); the hub's claim never widens this
  let gen = 0;
  const inflight = new Map(); // reply request id -> AbortController, so a hub-side timeout can cancel the fetch
  const caches = new Map(); // handler -> { requests, gen }
  const stat = { sent: 0, dropped: 0 };
  let closed = false;

  const drop = (diag) => { stat.dropped++; diagnose({ level: "warn", disposition: "dropped", ...diag }); return "dropped"; };

  const reportEdge = (request, res) => {
    if (typeof onEdgeResponse !== "function") return;
    try { onEdgeResponse({ request, ok: res.status >= 200 && res.status < 300 && !res.networkError, body: res.body }); } catch { /* a throwing sink must not stop the answer */ }
  };

  // The purposes main requires for a url: the union over every registry entry whose endpoint admits it; null when none does.
  const requiredFor = (url) => {
    let need = null;
    for (const r of registry) {
      if (!r || typeof r.endpoint !== "string" || !Array.isArray(r.purposes)) continue;
      if (checkEndpointCeiling(url, [r.endpoint]).verdict === "allow") need = [...new Set([...(need || []), ...r.purposes])];
    }
    return need;
  };

  // The one send path: stale gen -> consent verdict -> endpoint ceiling -> one fetch, no retry.
  function send(req, purposes, reqGen, onResponse, ctl, exempt = false) {
    if (closed) return drop({ kind: "pump-closed", reason: "the pump was closed at release — nothing leaves after it", destination: originPath(req.url) });
    if (typeof reqGen !== "number") return drop({ kind: "bad-gen", reason: "request carries no opt-out generation", destination: originPath(req.url) });
    // Coarse-consent split (034-01, as core/wrapped-sdk-host.js `applyConsent`): personalization un-granted while another governing purpose remains
    // is dropped from the gated set and its per-event query stripped below. The decision reads main's own vector and main's own required
    // purposes for the endpoint (never the hub's claim), so a padded claim cannot change it.
    const need = registry ? requiredFor(req.url) : null;
    const claimedAll = purposes;
    const basis = registry ? need : purposes;
    const split = Array.isArray(basis) && basis.includes("personalization") && resolveConsent(vector, "personalization") !== "granted" && basis.some((p) => p !== "personalization");
    if (split && Array.isArray(purposes)) purposes = purposes.filter((p) => p !== "personalization");
    // A stale generation is exempt only for purposes that are default-granted AND still granted (RUM); gated data is purged.
    if (reqGen < gen && (purposes || []).some((p) => !DEFAULT_GRANTED_PURPOSES.includes(p) || resolveConsent(vector, p) !== "granted")) {
      return drop({ kind: "stale-gen", reason: `opt-out generation ${reqGen} < current ${gen}`, destination: originPath(req.url) });
    }
    if (registry) {
      const claimed = Array.isArray(claimedAll) ? claimedAll : [];
      if (!need) return drop({ kind: "purposes-unregistered", reason: "no purposes are registered on main for this endpoint — fail closed", destination: originPath(req.url) });
      if (need.length === 0 || need.some((p) => !claimed.includes(p))) {
        return drop({ kind: "purposes-narrower", claimed: claimed.join(","), reason: `claimed purposes [${claimed.join(",")}] do not cover the [${need.join(",")}] main requires — fail closed`, destination: originPath(req.url) });
      }
    }
    let v = egressVerdict(vector, purposes, { strict, holdOnDenied });
    let optOutForwarded = false;
    // ADR-0070: while consent is pending, the one request the Edge must answer before the seal can decide may leave. It is rebuilt from
    // main's own registration and the declared allowlist here, so nothing the hub added beside it goes out; a refusal never takes this path.
    if (v !== "send" && exempt === "edge" && consentEdge && resolveConsent(vector, "analytics_storage") === "pending") {
      const forwarded = edgeForward(req, consentEdge, edgeExpected);
      if (forwarded) { req = forwarded; v = "send"; if (onResponse) { const inner = onResponse; onResponse = (res) => { inner(res); reportEdge(req, res); }; } }
    }
    // 068-02 (ADR-0064), ported from the flag-off seal: after an explicit refusal (never pending) the declared opt-out signal leaves alone, rebuilt here from
    // main's registration. A failed rebuild stays held. The refusal is read from main's own vector for analytics_storage, never from the hub's claimed purposes.
    if (v !== "send" && exempt === "optout" && consentOptOut && resolveConsent(vector, "analytics_storage") === "denied") {
      const forwarded = optOutForward(req, consentOptOut, optOutExpected, optOutCompanions);
      if (forwarded) {
        req = forwarded; v = "send"; optOutForwarded = true;
        const rid = String(req.id);
        if (!optOutReported.has(rid)) {
          if (optOutReported.size >= 256) optOutReported.clear();
          optOutReported.add(rid);
          diagnose({ level: "warn", kind: "consent", disposition: "opt-out-forwarded", purpose: (purposes || []).join(","), reason: "explicit refusal — the declared opt-out signal is forwarded alone, everything else stays held", destination: originPath(req.url) });
        }
      }
    }
    if (v !== "send") return drop({ kind: "consent", purpose: (purposes || []).join(","), reason: `pump re-check: verdict ${v}`, destination: originPath(req.url) });
    const c = checkEndpointCeiling(req.url, ceiling);
    if (c.verdict !== "allow") return drop({ kind: "endpoint-ceiling", destination: c.destination, reason: c.reason });
    // The rebuilt opt-out carries only the declared keys (no per-event query to strip), as the flag-off forward which skips the split.
    if (split && !optOutForwarded && req.body != null) {
      // Fail closed: a body the strip cannot verify (not a string, or not clean JSON) never leaves while personalization is un-granted.
      let parsed = null;
      if (typeof req.body === "string") { try { parsed = JSON.parse(req.body); } catch (e) { parsed = null; } }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return drop({ kind: "personalization-unverifiable", purpose: "personalization", reason: "personalization un-granted and the body cannot be verified to carry no personalization query — fail closed", destination: originPath(req.url) });
      // Always send the re-serialized copy: the parse the strip verified is the parse that leaves, so duplicate keys cannot differ downstream.
      const body = stripPersonalizationQuery(JSON.stringify(parsed), () => diagnose({ level: "warn", kind: "consent", disposition: "personalization-stripped", purpose: "personalization", reason: "personalization un-granted — per-event query stripped; analytics-only interact dispatched", destination: originPath(req.url) }));
      req = { ...req, body };
      v = egressVerdict(vector, purposes, { strict, holdOnDenied });
      if (v !== "send") return drop({ kind: "consent", purpose: (purposes || []).join(","), reason: `pump re-check after strip: verdict ${v}`, destination: originPath(req.url) });
    }
    const bytes = req.method === "GET" || req.body == null ? 0 : ENCODER.encode(req.body).length;
    // A hub-hosted handler carries the 064-18 transport init; the pump re-sanitizes it (never trusts it) and, when one is present
    // (even empty), keepalive is opt-in as on the main-thread engine. Without an init (RUM, unload cache) keepalive stays the default.
    const extra = req.init ? sanitizeFetchInit(req.init) : null;
    const wantKeepalive = !extra || extra.keepalive === true;
    const slot = wantKeepalive ? keepaliveTracker.reserve(bytes) : { keepalive: false, release() {} };
    const init = fetchInit(req.method, req.body);
    if (extra) { const { keepalive, ...rest } = extra; Object.assign(init, rest); }
    if (!slot.keepalive) delete init.keepalive;
    if (req.headers && Object.keys(req.headers).length) init.headers = { ...req.headers };
    if (ctl) init.signal = ctl.signal;
    try {
      const p = fetchImpl(req.url, init);
      if (p && typeof p.then === "function") {
        p.then(slot.release, slot.release);
        if (onResponse) {
          p.then(async (res) => {
            const headers = {};
            if (res.headers && typeof res.headers.forEach === "function") res.headers.forEach((v, k) => { headers[k] = v; });
            onResponse({ status: res.status || 0, statusText: res.statusText || "", headers, body: typeof res.text === "function" ? await res.text() : "" });
          }).catch(() => onResponse({ status: 0, statusText: "network error", headers: {}, body: "", networkError: true }));
        }
      }
    } catch (e) {
      slot.release();
      return drop({ kind: "egress-failure", destination: originPath(req.url) });
    }
    stat.sent++;
    return "sent";
  }

  return {
    /** The CMP callback's synchronous mirror of the consent forwarded to the hub; `gen` is the opt-out generation. */
    setConsent(next, nextGen) {
      vector = next || {};
      if (typeof nextGen === "number" && nextGen > gen) gen = nextGen;
    },
    /** The adopting adapter declares the connector's edge request and where main reads its outcome; the first declaration wins, the hub cannot reach this. */
    configureEdge(o) {
      if (consentEdge || !o || typeof o !== "object") return false;
      consentEdge = o.consentEdge || null;
      if (typeof o.onEdgeResponse === "function") onEdgeResponse = o.onEdgeResponse;
      return !!consentEdge;
    },
    /** Main's registered Edge-consent arrays (the hub's host mirrors them); each call replaces the list, empty clears it. */
    expectEdge(values) {
      try { edgeExpected = Array.isArray(values) ? structuredClone(values) : []; } catch { edgeExpected = []; }
    },
    /** Main's registered opt-out `consent` values and companions (as the host's `expectOptOutConsent`); each call replaces them, empty clears. */
    expectOptOut(values, companions) {
      try {
        optOutExpected = Array.isArray(values) ? structuredClone(values) : [];
        optOutCompanions = Array.isArray(values) && Array.isArray(companions) ? structuredClone(companions) : [];
      } catch { optOutExpected = []; optOutCompanions = []; }
    },
    onEgressReq(m) {
      if (m.reply !== true || typeof respond !== "function") return send(m, m.purposes, m.gen);
      // Round trip: the same send path, then the answer (status 0 for a refusal or a failure) goes back to the hub.
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      if (ctl) inflight.set(m.id, ctl);
      const exempt = m.exempt === "edge" || m.exempt === "optout" ? m.exempt : false;
      // Only a claim main itself registered owns an outcome; an unregistered claim is just another refused request (no rollback).
      const registered = exempt === "edge" && !!consentEdge && !!edgeForward(m, consentEdge, edgeExpected);
      const outcome = send(m, m.purposes, m.gen, (res) => { inflight.delete(m.id); respond({ v: 1, t: "egress-res", ts: Date.now(), id: m.id, ...res }); }, ctl, exempt);
      // A refused or failed exempt request leaves no verdict: main rolls its sent-hashes back as for any failed one.
      if (registered && outcome !== "sent") reportEdge(m, { status: 0, body: "", networkError: true });
      if (outcome !== "sent") inflight.delete(m.id);
      if (outcome !== "sent") respond({ v: 1, t: "egress-res", ts: Date.now(), id: m.id, status: 0, statusText: "dropped at the pump", headers: {}, body: "" });
      return outcome;
    },
    /** The hub gave up waiting for a round trip: abort the fetch if it is still in flight (a no-op once answered). */
    onEgressCancel(m) {
      const ctl = inflight.get(m && m.id);
      if (!ctl) return;
      inflight.delete(m.id);
      ctl.abort();
    },
    onUnloadCache(m) {
      caches.set(m.handler, { requests: Array.isArray(m.requests) ? m.requests : [], gen: typeof m.gen === "number" ? m.gen : gen, purposes: m.purposes });
    },
    /** Synchronous: every cached body is issued before this returns (the point of the cache at teardown). */
    flushUnload() {
      let sent = 0;
      let dropped = 0;
      for (const [handler, entry] of caches) {
        const purposes = Array.isArray(purposesFor[handler]) ? purposesFor[handler] : entry.purposes;
        for (const r of entry.requests) {
          const outcome = Array.isArray(purposes)
            ? send(r, purposes, entry.gen)
            : drop({ kind: "consent", reason: `unload cache for ${handler}: purposes unknown — fail closed`, destination: originPath(r.url) });
          if (outcome === "sent") sent++; else dropped++;
        }
      }
      caches.clear();
      return { sent, dropped };
    },
    /** Release: abort what is in flight, drop the unload caches, and refuse every later request. Idempotent. */
    close() {
      closed = true;
      for (const ctl of inflight.values()) { try { ctl.abort(); } catch { /* already settled */ } }
      inflight.clear();
      caches.clear();
    },
    stats: () => ({ ...stat, keepaliveBytesInFlight: keepaliveTracker.inFlight() }),
  };
}
