/**
 * RUM handler for the hub (spec 072-08 S5, ADR-0075). Vendor-neutral: the connector's own `map(event) -> EgressRequest[]`
 * is injected, so the requests are byte-for-byte what the connector produces today. RUM is not consent-gated
 * (default `measurement`, granted unless explicitly denied, 067-11), and is confined: the hub pre-filters against the handler's endpoint
 * ceiling and the main egress pump re-checks it per send.
 *
 * Pre-filter: kind must be accepted, `map` returns [] for an unsampled page, and off-ceiling urls never leave the hub.
 * Batching (ADR-0021): RUM has no coalescer today, so one event is one request; an optional `coalesce(requests)` hook
 * groups the requests of ONE event, same contract as core/coalescing-broker. Every event sends immediately (critical ones
 * too, as today); `cacheUnload(evt)` additionally pre-maps an event into the unload cache posted to main as `unload-cache`,
 * where the pump sends it synchronously at pagehide after the same consent + ceiling re-check.
 */
import { egressVerdict } from "./consent.js";
import { checkEndpointCeiling } from "./endpoint-ceiling.js";

const MAX_HELD = 200;

export function createRumHandler({
  id = "rum",
  accepts,
  map,
  ceiling = [],
  purposes = ["measurement"], // today's RUM (067-11): default-granted, an explicit deny holds
  holdOnDenied = true,
  coalesce = null,
  cacheUnload = () => false, // evt -> bool: also pre-map this event into the unload cache (it is still sent now if critical)
  unloadKey = null, // evt -> string: replace the cached entry with the same key; absent = append
  toEvent = (evt) => ({ type: evt.kind, ts: evt.ts, params: evt.data }),
} = {}) {
  let io = null;
  let seq = 0;
  let held = []; // requests held at the hub while the verdict is "hold" (flushed when it turns "send")
  const unload = new Map();
  let unloadN = 0;

  function prefilter(requests) {
    const ok = [];
    for (const r of requests || []) {
      const c = checkEndpointCeiling(r.url, ceiling);
      if (c.verdict === "allow") ok.push(r);
      else io.diag("rum-off-ceiling", { destination: c.destination });
    }
    return ok;
  }

  function emit(requests, gen) {
    const out = typeof coalesce === "function" ? prefilter(coalesce(requests) || []) : requests;
    for (const r of out) {
      io.send("egress-req", {
        id: `${id}-${++seq}`,
        url: r.url,
        method: r.method || "POST",
        headers: r.headers ? { ...r.headers } : {},
        ...(r.body === undefined ? {} : { body: r.body }),
        keepalive: true,
        purposes: [...purposes],
        gen,
      });
    }
  }

  const verdict = (consent) => egressVerdict(consent.vector, purposes, { holdOnDenied });

  return {
    id,
    accepts,
    attach(hubIo) { io = hubIo; },
    decide(evt, consent) {
      if (!io) return;
      const requests = prefilter(map(toEvent(evt)));
      if (!requests.length) return;
      if (cacheUnload(evt)) {
        unload.set(unloadKey ? unloadKey(evt) : `#${unloadN++}`, requests);
        io.send("unload-cache", { handler: id, requests: [...unload.values()].flat(), gen: consent.gen, purposes: [...purposes] });
      }
      const v = verdict(consent);
      if (v === "send") emit(requests, consent.gen);
      else if (v === "hold") {
        held.push(...requests);
        if (held.length > MAX_HELD) { const n = held.length - MAX_HELD; held = held.slice(n); io.diag("held-overflow", { dropped: n, cap: MAX_HELD }); }
      }
    },
    onConsent(consent) {
      if (!held.length) return;
      const v = verdict(consent);
      if (v === "send") { const q = held; held = []; emit(q, consent.gen); }
      else if (v === "drop") held = [];
    },
  };
}
