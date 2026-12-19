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
import { egressVerdict } from "./consent.js";
import { checkEndpointCeiling, originPath } from "./endpoint-ceiling.js";
import { createKeepaliveTracker, fetchInit } from "./egress.js";

const ENCODER = new TextEncoder();

export function createEgressPump({
  ceiling = [],
  strict = false,
  holdOnDenied = false,
  purposesFor = {}, // handler id -> governing purposes for its unload-cache requests (absent = ungated)
  fetchImpl = typeof fetch !== "undefined" ? fetch : null,
  diagnose = () => {},
  keepaliveTracker = createKeepaliveTracker(),
} = {}) {
  let vector = {};
  let gen = 0;
  const caches = new Map(); // handler -> { requests, gen }
  const stat = { sent: 0, dropped: 0 };

  const drop = (diag) => { stat.dropped++; diagnose({ level: "warn", disposition: "dropped", ...diag }); return "dropped"; };

  // The one send path: stale gen -> consent verdict -> endpoint ceiling -> one fetch, no retry.
  function send(req, purposes, reqGen) {
    if (typeof reqGen === "number" && reqGen < gen) return drop({ kind: "stale-gen", reason: `opt-out generation ${reqGen} < current ${gen}`, destination: originPath(req.url) });
    const v = egressVerdict(vector, purposes, { strict, holdOnDenied });
    if (v !== "send") return drop({ kind: "consent", purpose: (purposes || []).join(","), reason: `pump re-check: verdict ${v}`, destination: originPath(req.url) });
    const c = checkEndpointCeiling(req.url, ceiling);
    if (c.verdict !== "allow") return drop({ kind: "endpoint-ceiling", destination: c.destination, reason: c.reason });
    const bytes = req.method === "GET" || req.body == null ? 0 : ENCODER.encode(req.body).length;
    const slot = keepaliveTracker.reserve(bytes);
    const init = fetchInit(req.method, req.body);
    if (!slot.keepalive) delete init.keepalive;
    if (req.headers && Object.keys(req.headers).length) init.headers = { ...req.headers };
    try {
      const p = fetchImpl(req.url, init);
      if (p && typeof p.then === "function") p.then(slot.release, slot.release);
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
    onEgressReq: (m) => send(m, m.purposes, m.gen),
    onUnloadCache(m) {
      caches.set(m.handler, { requests: Array.isArray(m.requests) ? m.requests : [], gen: typeof m.gen === "number" ? m.gen : gen });
    },
    /** Synchronous: every cached body is issued before this returns (the point of the cache at teardown). */
    flushUnload() {
      let sent = 0;
      let dropped = 0;
      for (const [handler, entry] of caches) {
        for (const r of entry.requests) {
          if (send(r, purposesFor[handler] || [], entry.gen) === "sent") sent++; else dropped++;
        }
      }
      caches.clear();
      return { sent, dropped };
    },
    stats: () => ({ ...stat, keepaliveBytesInFlight: keepaliveTracker.inFlight() }),
  };
}
