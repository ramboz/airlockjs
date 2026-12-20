// Main-side router for hub -> main messages (spec 072-08 S6c-2, ADR-0075). Egress requests and cancels go ONLY to the
// egress pump, which re-checks consent and the endpoint ceiling on main before any fetch; host command results go to the
// RemoteHost; cookie/storage write-backs and diagnostics go to named sinks. Anything else is dropped, so the hub has no
// path to the network or the page except these.
export function createHubMainRouter({ pump, remoteHost, onCookieWrite = () => {}, onStorageWrite = () => {}, onDiag = () => {} } = {}) {
  const run = (fn, m) => {
    try { fn(m); } catch (e) { onDiag({ v: 1, t: "diag", ts: Date.now(), code: "main-sink-error", detail: { t: m.t, message: String(e && e.message) } }); }
  };
  return {
    handle(m) {
      if (!m || typeof m !== "object" || m.v !== 1 || typeof m.t !== "string") return;
      switch (m.t) {
        case "egress-req": run((x) => pump.onEgressReq(x), m); break;
        case "egress-cancel": run((x) => pump.onEgressCancel(x), m); break;
        case "unload-cache": run((x) => pump.onUnloadCache(x), m); break;
        case "result": run((x) => remoteHost.onResult(x), m); break;
        case "cookie-write": run(onCookieWrite, m); break;
        case "storage-write": run(onStorageWrite, m); break;
        case "diag": run(onDiag, m); break;
        default: break;
      }
    },
  };
}
