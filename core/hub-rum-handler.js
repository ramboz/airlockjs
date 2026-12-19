/**
 * RUM handler for the hub (spec 072-08 S5, ADR-0075). Vendor-neutral: the connector's own `map(event) -> EgressRequest[]`
 * is injected, so the requests are byte-for-byte what the connector produces today. RUM is not consent-gated
 * (`purposes: []`, lightweight-decisions.md), but is still confined: the hub pre-filters against the handler's endpoint
 * ceiling and the main egress pump re-checks it per send.
 *
 * Pre-filter: kind must be accepted, `map` returns [] for an unsampled page, and off-ceiling urls never leave the hub.
 * Batching (ADR-0021): RUM has no coalescer today, so one event is one request; an optional `coalesce(requests)` hook
 * groups the requests of ONE event, same contract as core/coalescing-broker. Critical events (`evt.critical`) are not
 * sent now: they are pre-mapped into the unload cache (latest per kind+name) and posted to main as `unload-cache`,
 * where the pump sends them synchronously at pagehide after the same consent + ceiling re-check.
 */
import { egressVerdict } from "./consent.js";
import { checkEndpointCeiling } from "./endpoint-ceiling.js";

export function createRumHandler({
  id = "rum",
  accepts,
  map,
  ceiling = [],
  purposes = [],
  coalesce = null,
  toEvent = (evt) => ({ type: evt.kind, ts: evt.ts, params: evt.data }),
} = {}) {
  let io = null;
  let seq = 0;
  const unload = new Map(); // `${kind}:${name}` -> EgressRequest[]

  function prefilter(requests, diag) {
    const ok = [];
    for (const r of requests || []) {
      const c = checkEndpointCeiling(r.url, ceiling);
      if (c.verdict === "allow") ok.push(r);
      else diag("rum-off-ceiling", { destination: c.destination });
    }
    return ok;
  }

  return {
    id,
    accepts,
    attach(hubIo) { io = hubIo; },
    decide(evt, consent) {
      if (!io) return;
      const requests = prefilter(map(toEvent(evt)), io.diag);
      if (!requests.length) return;
      if (evt.critical === true) {
        unload.set(`${evt.kind}:${evt.name}`, requests);
        io.send("unload-cache", { handler: id, requests: [...unload.values()].flat(), gen: consent.gen });
        return;
      }
      if (egressVerdict(consent.vector, purposes) !== "send") return;
      const out = typeof coalesce === "function" ? prefilter(coalesce(requests) || [], io.diag) : requests;
      for (const r of out) {
        io.send("egress-req", {
          id: `${id}-${++seq}`,
          url: r.url,
          method: r.method || "POST",
          headers: r.headers ? { ...r.headers } : {},
          ...(r.body === undefined ? {} : { body: r.body }),
          keepalive: true,
          purposes: [...purposes],
          gen: consent.gen,
        });
      }
    },
  };
}
