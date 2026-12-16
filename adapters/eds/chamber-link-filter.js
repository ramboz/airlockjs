// Spec 071-84: the main-thread side of the chamber link filters. The chamber announces which filters its config file defines
// (`link-filters`); a click then sends one plain-data request and waits for the chamber's verdict (`link-filter-result`).
// The chamber's answer is untrusted data: it settles only the request id still waiting.

/**
 * @param {{ worker: { postMessage: (m: object) => void }, timeoutMs?: number, knownTimeoutMs?: number }} deps
 */
export function createChamberLinkFilter({ worker, timeoutMs = 5000, knownTimeoutMs = 30000 }) {
  const state = { engaged: false, known: false, modern: false, legacy: false };
  const waiting = new Map();
  let nextId = 0;
  const knownWaiters = [];
  const markKnown = (modern, legacy) => {
    if (state.known) return;
    state.known = true;
    state.modern = modern === true;
    state.legacy = legacy === true;
    while (knownWaiters.length) knownWaiters.shift()();
  };
  return {
    /** True once `init` has been posted to the chamber (or it started its install phase): a click then waits for the announcement, bounded by `knownTimeoutMs`. */
    get engaged() { return state.engaged; },
    engage() { state.engaged = true; },
    get known() { return state.known; },
    get modern() { return state.modern; },
    get legacy() { return state.legacy; },
    /** Resolves once the chamber says which filters exist (or after a bounded wait, treated as none). */
    whenKnown() {
      if (state.known) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(() => { markKnown(false, false); }, knownTimeoutMs);
        knownWaiters.push(() => { clearTimeout(timer); resolve(); });
      });
    },
    /** Feed every chamber message here; it ignores the ones that are not its own. */
    accept(m) {
      if (!m || typeof m !== "object") return;
      if (m.type === "phase" && m.name === "install") state.engaged = true;
      if (m.type === "link-filters") markKnown(m.modern, m.legacy);
      else if (m.type === "fatal") markKnown(false, false);
      else if (m.type === "link-filter-result" && typeof m.id === "number") {
        const w = waiting.get(m.id);
        if (!w) return;
        waiting.delete(m.id);
        clearTimeout(w.timer);
        w.resolve(m.verdict && typeof m.verdict === "object" ? m.verdict : { result: "invalid", reason: "the chamber's link filter answer was not data" });
      }
    },
    /** Sends one request; always resolves with a verdict (a silent chamber is an "invalid" verdict, so the click is not sent). */
    run(req) {
      return new Promise((resolve) => {
        const id = ++nextId;
        const timer = setTimeout(() => { waiting.delete(id); resolve({ result: "invalid", option: req.kind === "legacy" ? "onBeforeLinkClickSend" : "filterClickDetails", reason: "the chamber did not answer the link filter in time; the link click was not sent" }); }, timeoutMs);
        waiting.set(id, { resolve, timer });
        try { worker.postMessage({ type: "link-filter", id, ...req }); } catch (e) {
          waiting.delete(id);
          clearTimeout(timer);
          resolve({ result: "invalid", reason: `the link filter request could not be sent (${e && e.message ? e.message : String(e)})` });
        }
      });
    },
  };
}
