// The host bootAlloy drives when it adopts the hub session (spec 072-08 S6c-3c-2b-ii, ADR-0075): the same surface as the
// wrapped-SDK host, backed by the hub's RemoteHost. The real host lives in the hub; nothing here touches the network.
import { resolveConsent } from "../../core/consent.js";

const EMPTY_STATE = Object.freeze({ phases: [], mainDispatch: { requests: [] } });

export function createSessionHost(remote, { onDiagnostic, sendConsent, helloConfig, onDisposed, expectEdge, expectOptOut, onDisposing, early = false } = {}) {
  let state = EMPTY_STATE;
  let live = null; // main's live consent ref (the strict gate reads it); its every change reaches the hub as a `consent` message
  const pushConsent = () => { if (live && typeof sendConsent === "function") sendConsent({ ...live }); };
  let settle;
  let started = false;
  // Events handed over before `init` went out wait here and are sent in call order right after it (hello-config, init, then the events).
  const waiting = [];
  let disposed = false;
  // Queued events that will never be sent (init threw, or the host was disposed first) settle with the reason instead of hanging.
  const failWaiting = (err) => { for (const w of waiting.splice(0)) w(err); };
  // A real promise (bootAlloy races it): it settles from the hub's answer once `init` has been sent.
  const configSettled = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  configSettled.catch(() => {});
  const refresh = () => remote.getState().then((s) => { state = s; }, () => {});
  const report = (e) => {
    if (typeof onDiagnostic === "function") onDiagnostic({ level: "warn", kind: "hub-session", disposition: "not-bridged", reason: `the hub session refused a host command: ${e && e.message}` });
  };
  const api = {
    configSettled,
    /** Fire-and-forget like the real host: the config outcome arrives through `configSettled`. */
    init(args) {
      if (disposed) throw new Error("session host disposed");
      // Consent reaches the hub as its own message. Init carries only an empty marker that a vector is wired: the hub boots the chamber from its own vector.
      const { consent: ref, ...rest } = args || {};
      if (ref && typeof ref === "object") { live = ref; rest.consent = {}; }
      if (early) {
        // The hub already started the chamber from the key-matched early init (core compared the key before it adopted): only the vector goes on, and the
        // hub reports whether that init took. Neither hello-config nor `init` is sent again (the hub refuses a second init).
        pushConsent();
        started = true;
        remote.takeEarly().then(
          (r) => { if (r && r.started === true && !r.error) { try { window.__airlockEarlyAdopted = true; } catch (e) { void e; /* no window */ } return remote.configSettled().then(settle.resolve, settle.reject); } settle.reject(Object.assign(new Error(`the early init did not start${r && r.error ? `: ${r.error}` : ""}`), { detail: { code: "hub-early-init-failed" } })); },
          settle.reject,
        );
        for (const w of waiting.splice(0)) w();
        return;
      }
      try {
        // The hub takes hello-config only after it holds a consent snapshot, so consent goes first.
        if (typeof helloConfig === "function") { pushConsent(); helloConfig(); }
      } catch (err) { failWaiting(err); throw err; }
      started = true;
      remote.init(rest).then(
        () => remote.configSettled().then(settle.resolve, settle.reject),
        settle.reject, // events queued before init were already sent behind it; the hub answers them itself
      );
      for (const w of waiting.splice(0)) w();
    },
    async driveEvent(e) {
      if (disposed) throw new Error("session host disposed");
      if (!started) return new Promise((resolve, reject) => { waiting.push((err) => (err ? reject(err) : api.driveEvent(e).then(resolve, reject))); });
      // Defence in depth: only a refusal stops here. Unset or pending consent goes on to the hub's seal, which holds the event until a grant.
      if (live && resolveConsent(live, "analytics_storage") === "denied") {
        if (typeof onDiagnostic === "function") onDiagnostic({ level: "warn", kind: "hub-session", disposition: "dropped", reason: "an event was not driven: the page's consent is denied" });
        return undefined;
      }
      try { return await remote.driveEvent(e); } finally { refresh(); }
    },
    /** The hub-fired first request, claimed by its fingerprint: `{ fired:false }` (drive your own), `{ fired:true, discarded:true }` (refused in flight), or `{ fired:true, driven }`. */
    takeEarlyEvent: (fp, stockFp) => remote.takeEarlyEvent(fp, stockFp),
    // The Edge verdict and the opt-out change the ref and then call this: the hub must see the same vector before it reconsiders.
    reconsider(...a) { pushConsent(); return remote.reconsider(...a); },
    // Main's own pump needs the same registration: it lets the pending consent request past the seal only against these arrays.
    expectEdgeConsent: (...a) => { if (typeof expectEdge === "function") expectEdge(a[0]); return remote.expectEdgeConsent(...a); },
    expectOptOutConsent: (...a) => { if (typeof expectOptOut === "function") expectOptOut(a[0], a[1]); return remote.expectOptOutConsent(...a); },
    /** A vector change on main (handle.setConsent, setAdobeConsent): the hub gets a plain copy before the next command. */
    setConsent(ref) { if (ref && typeof ref === "object") live = ref; pushConsent(); },
    /** The last snapshot the hub answered (it is refreshed after each event); exact live reads are S6c-3c-2c. */
    getState: () => state,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof onDisposing === "function") { try { onDisposing(); } catch (e) { /* a sink never blocks dispose */ } }
      const err = new Error("session host disposed");
      failWaiting(err);
      settle.reject(err);
      remote.dispose().catch(report).finally(() => { if (typeof onDisposed === "function") onDisposed(); });
    },
  };
  return api;
}
