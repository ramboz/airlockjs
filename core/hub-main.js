// Main-side router for hub -> main messages (spec 072-08 S6c-2, ADR-0075). Egress requests and cancels go ONLY to
// the egress pump, which re-checks consent and the endpoint ceiling on main before any fetch. Host command results go
// to the RemoteHost. Render, flush-ack and stats go to sinks (the render applier is a later step), as do cookie and
// storage write-backs and diagnostics. Anything else is dropped and counted, so the hub has no path to the network
// or the page except these.
export function createHubMainRouter({ pump, remoteHost, onCookieWrite = () => {}, onStorageWrite = () => {}, onDiag = () => {}, onRender = () => {}, onDecisions = () => {}, onFlushAck = () => {}, onStats = () => {}, onConsentOutcome = () => {} } = {}) {
  const dropped = {};
  const count = (k) => { dropped[k] = (dropped[k] || 0) + 1; };
  const run = (fn, m) => {
    try { fn(m); } catch (e) { onDiag({ v: 1, t: "diag", ts: Date.now(), code: "main-sink-error", detail: { t: m.t, message: String(e && e.message) } }); }
  };
  return {
    /** Counts of messages dropped silently, by reason, so a misbehaving hub is visible. */
    drops: () => ({ ...dropped }),
    handle(m) {
      if (!m || typeof m !== "object" || m.v !== 1 || typeof m.t !== "string") { count("malformed"); return; }
      switch (m.t) {
        case "egress-req": run((x) => pump.onEgressReq(x), m); break;
        case "egress-cancel": run((x) => pump.onEgressCancel(x), m); break;
        case "unload-cache": run((x) => pump.onUnloadCache(x), m); break;
        case "result": run((x) => remoteHost.onResult(x), m); break;
        case "cookie-write": run(onCookieWrite, m); break;
        case "storage-write": run(onStorageWrite, m); break;
        case "diag": run(onDiag, m); break;
        case "decisions": run(onDecisions, m); break;
        case "render": run(onRender, m); break;
        case "flush-ack": run(onFlushAck, m); break;
        case "stats": run(onStats, m); break;
        case "consent-outcome": run(onConsentOutcome, m); break;
        default: count("unknown"); break;
      }
    },
  };
}
