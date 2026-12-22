// Main-side hub session (spec 072-08 S6c-3a, ADR-0075). Links the prestarted hub and Alloy chamber, posts `hello` with
// ONLY the 064-18 grant-scoped cookies and storage, and routes hub messages: egress goes to the pump (which re-checks
// consent and the endpoint ceiling on main), host command results to the RemoteHost, renders to a queue the render
// applier drains. Not used by bootAlloy yet; adoption is a later step.
import { createEgressPump } from "../../core/egress-pump.js";
import { createHubMainRouter } from "../../core/hub-main.js";
import { linkHubAndChamber } from "../../core/hub-link.js";
import { createRemoteHost } from "../../connectors/alloy/remote-host.js";
import { scopeSeedCookies, resolveCookieGrant } from "../../core/cookie-scope.js";
import { resolveStorageGrant, scopeSeedStorage } from "../../core/storage-scope.js";

const MAX_RENDERS = 100;

const parseJar = (jar) => {
  const out = {};
  for (const pair of jar.split(";")) {
    const i = pair.indexOf("=");
    const name = i > 0 ? pair.slice(0, i).trim() : "";
    if (name && name !== "__proto__") out[name] = pair.slice(i + 1).trim();
  }
  return out;
};

export function createHubSession({
  hubWorker, chamberWorker, makeChannel,
  page = { url: "", ref: "" }, config = {}, consent = {},
  cookieJar = "", cookieNames, cookieGrantNarrowing,
  storages = {}, storageStock, storageGrantNarrowing,
  stock = {}, early, pumpOptions = {},
  onCookieWrite, onStorageWrite, onDiag, onFlushAck, onStats, onConsentOutcome, onDecisions, now = Date.now,
} = {}) {
  // Resolve both grants first: a bad narrowing throws before any listener or port is wired.
  const cookieNamesGranted = resolveCookieGrant(cookieNames, cookieGrantNarrowing).names;
  const storageAreas = resolveStorageGrant(storageStock, storageGrantNarrowing).areas;

  const post = (m, transfer) => hubWorker.postMessage(m, transfer);
  const renders = [];
  const extraDrops = {};
  const bump = (k) => { extraDrops[k] = (extraDrops[k] || 0) + 1; };
  const userDiagnose = pumpOptions.diagnose;
  const diagnose = (d) => {
    if (d && d.disposition === "dropped") bump(`pump:${d.kind || "dropped"}`);
    if (typeof userDiagnose === "function") userDiagnose(d);
  };
  const pump = createEgressPump({ ...pumpOptions, diagnose, respond: (m) => post(m) });
  const remote = createRemoteHost({ post: (m) => post(m), now });
  let outcomeSink = onConsentOutcome;
  // Outcomes that arrive before any sink exists (an early set-consent answered before core loads) are kept, bounded, and replayed to the first sink.
  const heldOutcomes = [];
  let decisionsSink = onDecisions;
  // Decisions that arrive before main has a sink (an early request answered before core loads) are kept, bounded, and replayed in order to the first sink.
  const heldDecisions = [];
  const router = createHubMainRouter({
    onDecisions: (m) => { if (typeof decisionsSink === "function") decisionsSink(m.decisions); else if (heldDecisions.length < 16) heldDecisions.push(m.decisions); else bump("decisions-overflow"); },
    pump, onConsentOutcome: (m) => { if (typeof outcomeSink === "function") outcomeSink(m); else if (heldOutcomes.length < 16) heldOutcomes.push(m); }, remoteHost: remote, onCookieWrite, onStorageWrite, onDiag, onFlushAck, onStats,
    onRender: (m) => { if (renders.length < MAX_RENDERS) renders.push(m); else bump("render-overflow"); },
  });
  let closed = false;
  const onHubMessage = (e) => { if (!closed) router.handle(e.data); };
  hubWorker.addEventListener("message", onHubMessage);

  const cookies = parseJar(scopeSeedCookies(cookieJar, cookieNamesGranted));
  const storage = scopeSeedStorage(storages, storageAreas);
  pump.setConsent(consent, 0);
  // hello first (arch-08 §4.2); the hub's late chamber port queues anything for the chamber until the link below lands.
  post({ v: 1, t: "hello", ts: now(), page, config, consent, cookies, storage, stock, ...(early ? { early } : {}) });
  linkHubAndChamber(hubWorker, chamberWorker, makeChannel);

  return {
    pump,
    remote,
    /** Release: stop listening to the hub, close the pump (aborts in-flight, drops caches, refuses later requests). Idempotent. */
    close() {
      if (closed) return;
      closed = true;
      heldDecisions.length = 0;
      decisionsSink = null;
      try { hubWorker.removeEventListener("message", onHubMessage); } catch { /* the worker is gone */ }
      pump.close();
    },
    sendConsent(vector, gen, sealOnly = false) {
      pump.setConsent(vector, gen);
      // A refusal takes back the propositions an early request answered before main could use them (its answer is never delivered).
      if (vector && vector.analytics_storage === "denied") heldDecisions.length = 0;
      post({ v: 1, t: "consent", ts: now(), vector, gen, ...(sealOnly ? { sealOnly: true } : {}) });
    },
    /** The page's stock-context groups, relayed to the chamber by the hub. */
    sendStockContext(context) { post({ v: 1, t: "stock-context", ts: now(), context }); },
    /** The page's Adobe consent object, ahead of the consent message that pairs with it; the hub hands it to the chamber. */
    sendAdobeConsent(m) { post({ v: 1, t: "adobe-consent", ts: now(), ...m }); },
    /** Forgets the propositions held for a sink that never came (an early request core did not claim). */
    dropHeldDecisions() { heldDecisions.length = 0; },
    /** Where the chamber's propositions land on main (the same sink the flag-off path wires); held ones are replayed first. */
    setDecisionsSink(fn) {
      if (closed) return;
      decisionsSink = fn;
      if (typeof fn === "function") for (const d of heldDecisions.splice(0)) fn(d);
    },
    /** Where the chamber's setConsent outcomes land on main (bootAlloy settles the page's promise from them). */
    setConsentOutcomeSink(fn) {
      outcomeSink = fn;
      if (typeof fn === "function") for (const m of heldOutcomes.splice(0)) fn(m);
    },
    /** The one-shot narrowing of hello (`edgeBasePath`, grant narrowings); the hub refuses anything wider. */
    sendHelloConfig(config) { post({ v: 1, t: "hello-config", ts: now(), config }); },
    /** Hands over the queued `render` messages (the render applier is S7). */
    takeRenders: () => renders.splice(0),
    drops: () => {
      const out = { ...router.drops() };
      for (const [k, v] of Object.entries(extraDrops)) out[k] = (out[k] || 0) + v;
      return out;
    },
  };
}
