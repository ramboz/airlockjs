/**
 * RUM handler for the hub (spec 072-08 S5, ADR-0075). Vendor-neutral: the connector's own `map(event) -> EgressRequest[]`
 * is injected, so the requests are byte-for-byte what the connector produces today. RUM is not consent-gated
 * (purposes come from the connector, e.g. helix-rum's default-granted purpose, 067-11), and is confined: the hub pre-filters against the handler's endpoint
 * ceiling and the main egress pump re-checks it per send.
 *
 * Pre-filter: kind must be accepted, `map` returns [] for an unsampled page, and off-ceiling urls never leave the hub.
 * Batching (ADR-0021): RUM has no coalescer today, so one event is one request; an optional `coalesce(requests)` hook
 * groups the requests of ONE event, same contract as core/coalescing-broker. An event either sends now or, when `cacheUnload(evt)`
 * is true, is pre-mapped into the unload cache posted to main as `unload-cache` (never both), where the pump sends it
 * synchronously at pagehide after the same consent + ceiling re-check; critical events send now, as pushCritical does today.
 */
import { egressVerdict } from "./consent.js";
import { checkEndpointCeiling } from "./endpoint-ceiling.js";

const MAX_HELD = 200;
const MAX_UNLOAD = 50;

export function createRumHandler({
  id = "rum",
  accepts,
  map,
  ceiling = [],
  purposes, // required, passed by the wiring from the connector (HELIX_RUM_EGRESS_PURPOSES); missing = fail closed
  holdOnDenied = true,
  coalesce = null,
  cacheUnload = () => false, // evt -> bool: the event is cached for the pagehide flush INSTEAD of being sent now (never both)
  unloadKey = null, // evt -> string: replace the cached entry with the same key; absent = append (bounded)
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
      if (!Array.isArray(purposes)) { io.diag("rum-no-purposes", { handler: id }); return; }
      const requests = prefilter(map(toEvent(evt)));
      if (!requests.length) return;
      if (cacheUnload(evt)) {
        unload.set(unloadKey ? unloadKey(evt) : `#${unloadN++}`, requests);
        while (unload.size > MAX_UNLOAD) unload.delete(unload.keys().next().value);
        io.send("unload-cache", { handler: id, requests: [...unload.values()].flat(), gen: consent.gen, purposes: [...purposes] });
        return;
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
