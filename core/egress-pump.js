/**
 * Main-thread egress pump (spec 072-08 S5, ADR-0075): the ONLY network path once the hub owns the logic. The hub
 * has no network, so every `egress-req` and every cached unload body ends here. The pump never trusts the hub's
 * pre-filter: per send it RE-RUNS `egressVerdict` on its own current consent vector and `checkEndpointCeiling` on
 * the url, and drops a stale opt-out `gen`. A `hold` verdict is a drop here (the pump has no buffer; the hub holds).
 * A seal that guards data leaving the page runs in the realm that sends (arch-08 §4.1).
 *
 * Wire shapes: contracts/bridge-protocol.d.ts (experimental). Wiring `flushUnload` to pagehide /
 * visibilitychange is the booting adapter's job (later step); this module installs no listeners.
 */
import { egressVerdict, resolveConsent, DEFAULT_GRANTED_PURPOSES } from "./consent.js";
import { checkEndpointCeiling, originPath } from "./endpoint-ceiling.js";
import { createKeepaliveTracker, fetchInit, sanitizeFetchInit } from "./egress.js";

const ENCODER = new TextEncoder();

export function createEgressPump({
  ceiling = [],
  strict = false,
  holdOnDenied = false,
  purposesFor = {}, // handler id -> governing purposes for its unload-cache requests; falls back to the cache message's own `purposes`, else the cache is dropped (fail closed)
  fetchImpl = typeof fetch !== "undefined" ? fetch : null,
  diagnose = () => {},
  respond = null, // posts an `egress-res` to the hub for a request that asked for a reply (round-trip egress.dispatch)
  keepaliveTracker = createKeepaliveTracker(),
} = {}) {
  let vector = {};
  let gen = 0;
  const inflight = new Map(); // reply request id -> AbortController, so a hub-side timeout can cancel the fetch
  const caches = new Map(); // handler -> { requests, gen }
  const stat = { sent: 0, dropped: 0 };

  const drop = (diag) => { stat.dropped++; diagnose({ level: "warn", disposition: "dropped", ...diag }); return "dropped"; };

  // The one send path: stale gen -> consent verdict -> endpoint ceiling -> one fetch, no retry.
  function send(req, purposes, reqGen, onResponse, ctl) {
    if (typeof reqGen !== "number") return drop({ kind: "bad-gen", reason: "request carries no opt-out generation", destination: originPath(req.url) });
    // A stale generation is exempt only for purposes that are default-granted AND still granted (RUM); gated data is purged.
    if (reqGen < gen && (purposes || []).some((p) => !DEFAULT_GRANTED_PURPOSES.includes(p) || resolveConsent(vector, p) !== "granted")) {
      return drop({ kind: "stale-gen", reason: `opt-out generation ${reqGen} < current ${gen}`, destination: originPath(req.url) });
    }
    const v = egressVerdict(vector, purposes, { strict, holdOnDenied });
    if (v !== "send") return drop({ kind: "consent", purpose: (purposes || []).join(","), reason: `pump re-check: verdict ${v}`, destination: originPath(req.url) });
    const c = checkEndpointCeiling(req.url, ceiling);
    if (c.verdict !== "allow") return drop({ kind: "endpoint-ceiling", destination: c.destination, reason: c.reason });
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
    onEgressReq(m) {
      if (m.reply !== true || typeof respond !== "function") return send(m, m.purposes, m.gen);
      // Round trip: the same send path, then the answer (status 0 for a refusal or a failure) goes back to the hub.
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      if (ctl) inflight.set(m.id, ctl);
      const outcome = send(m, m.purposes, m.gen, (res) => { inflight.delete(m.id); respond({ v: 1, t: "egress-res", ts: Date.now(), id: m.id, ...res }); }, ctl);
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
    stats: () => ({ ...stat, keepaliveBytesInFlight: keepaliveTracker.inFlight() }),
  };
}
