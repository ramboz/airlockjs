// Early hub boot from the page head (spec 072-08 S6f f-4b, arch-s6f-v2 R1/R4/R6/R7). EXPERIMENTAL surface (v1): a page that opts in with
// `window.__airlockHubOptIn` and declares `window.__airlockEarly = { v: 1, options }` gets the hub and the Alloy chamber booted from data alone,
// without waiting for martech-core or initMartech. initMartech later adopts the early session only when its own resolved options give the same key;
// otherwise nothing here is used and the ordinary boot runs. This module must stay small and never import the core adapter (index.js).
import { buildEarlyInit } from "./early-init.js";
import { probeApexDomain } from "./apex-probe.js";
import { startHubSession } from "./hub-start.js";
import { alloyCookieNames } from "../../connectors/alloy/connector.js";
import { storedAlloyGrantIn } from "../../connectors/alloy/consent.js";
import { resolveCookieGrant } from "../../core/cookie-scope.js";

/**
 * @param {{ win?: object, location?: object, document?: object }} [env] the page globals (default: the real ones).
 * @returns {{ started: boolean, reason?: string }} `started` once the hub is on its way; otherwise the reason it was not (also on `win.__airlockEarlyFallback`).
 */
export function earlyBoot(env = {}) {
  const win = env.win || (typeof window !== "undefined" ? window : undefined);
  if (!win || win.__airlockHubOptIn !== true) return { started: false, reason: "no hub opt-in" };
  const fall = (reason) => { win.__airlockEarlyFallback = reason; return { started: false, reason }; };
  if (win.__airlockEarlyDeclined === true) return fall("initMartech ran without hubSession:true");
  const decl = win.__airlockEarly;
  if (!decl || decl.v !== 1) return fall("no versioned early config");
  if (win.__airlockEarlyHub || win.__airlockHub) return fall("a hub session is already started");
  const doc = env.document || win.document;
  const o = decl.options;
  // R6: only a page that declared `storedConsent` and holds a stored Alloy `general=in` consent cookie next to a non-empty identity cookie for its org grants early (stock Alloy clears consent without identity); the key carries that flag so core must agree.
  const storedGrant = !!(o && o.storedConsent === true && typeof o.orgId === "string" && doc && storedAlloyGrantIn(doc.cookie, o.orgId));
  const built = buildEarlyInit(o, { storedGrant });
  if (!built.ok) return fall(built.reason);
  try {
    const granted = resolveCookieGrant(alloyCookieNames(built.webSDKConfig.targetMigrationEnabled === true), built.cookieGrantNarrowing);
    if (storedGrant && granted.narrowed && !granted.names.includes(`kndctr_${o.orgId.replace(/@/g, "_")}_identity`)) return fall("cookie narrowing hides the identity cookie");
    const apex = probeApexDomain(granted.narrowed ? granted.names : null);
    const started = startHubSession(built.webSDKConfig, {
      airlock: { cookieGrantNarrowing: built.cookieGrantNarrowing, storageGrantNarrowing: built.chamberNarrowing, early: { key: built.key, init: { ...built.init, ...(apex ? { apex } : {}) }, awaitContext: true, ...(built.event ? { event: built.event } : {}) } },
    }, { win, location: env.location, document: doc });
    if (!started || !started.session) return fall(win.__airlockHubFallback || "the hub session did not start");
    win.__airlockEarlyHub = started;
    // The page's stock context is collected by a separate chunk (never in the critical path), with the very code core uses; the hub's init waits for it (bounded).
    // A chunk that cannot load sends an empty context and no fingerprint: core then drives its own first event.
    const setStock = (r) => {
      const h = win.__airlockHub;
      if (!h || !h.early) return;
      try { h.early.setStock(r); } catch (e) { try { h.early.setStock(null); } catch (e2) { /* the hub is gone */ } }
    };
    import("./early-context.js").then((m) => m.collectEarlyStock(built.contextGroups, win, built.denylist)).then(setStock, () => setStock(null)).catch(() => {});
    // R6: a stored Alloy consent cookie of `general=in` opens the seal through the one consent entry, seal-only, as core does (071-94).
    if (storedGrant) win.__airlockHub.consent({ analytics_storage: "granted", personalization: "granted" }, { sealOnly: true });
    return { started: true };
  } catch (e) {
    return fall(`the early boot failed: ${e && e.message}`);
  }
}
