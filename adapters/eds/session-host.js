// The host bootAlloy drives when it adopts the hub session (spec 072-08 S6c-3c-2b-ii, ADR-0075): the same surface as the
// wrapped-SDK host, backed by the hub's RemoteHost. The real host lives in the hub; nothing here touches the network.
const EMPTY_STATE = Object.freeze({ phases: [], mainDispatch: { requests: [] } });

export function createSessionHost(remote, { onDiagnostic } = {}) {
  let state = EMPTY_STATE;
  let settle;
  // A real promise (bootAlloy races it): it settles from the hub's answer once `init` has been sent.
  const configSettled = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  configSettled.catch(() => {});
  const refresh = () => remote.getState().then((s) => { state = s; }, () => {});
  const report = (e) => {
    if (typeof onDiagnostic === "function") onDiagnostic({ level: "warn", kind: "hub-session", disposition: "not-bridged", reason: `the hub session refused a host command: ${e && e.message}` });
  };
  return {
    configSettled,
    /** Fire-and-forget like the real host: the config outcome arrives through `configSettled`. */
    init(args) {
      const { consent: _live, ...rest } = args || {}; // consent reaches the hub as its own message, never inside init
      remote.init(rest).then(() => remote.configSettled()).then(settle.resolve, settle.reject);
    },
    async driveEvent(e) { try { return await remote.driveEvent(e); } finally { refresh(); } },
    reconsider: (...a) => remote.reconsider(...a),
    expectEdgeConsent: (...a) => remote.expectEdgeConsent(...a),
    expectOptOutConsent: (...a) => remote.expectOptOutConsent(...a),
    /** Consent reaches the hub from the loader (`consent` message); the main-side ref is not the hub's. */
    setConsent() {},
    /** The last snapshot the hub answered (it is refreshed after each event); exact live reads are S6c-3c-2c. */
    getState: () => state,
    dispose() { remote.dispose().catch(report); },
  };
}
