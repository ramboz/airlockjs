// Early hub start (spec 072-08 S6c-3b, ADR-0075). The lean loader imports this ONLY when a page opts in with
// `martechConfig.airlock.hubSession: true`. It claims the prestarted hub + chamber, links them, and posts `hello`
// (grant-scoped cookies and storage only, 064-18) so consent can reach the hub before martech-core initializes.
// Event/push replay into the session is S6c-3c (3b replays consent only). Until core adopts the session (S6c-3c) the page marker below makes bootAlloy refuse a second chamber.
import { createHubSession } from "./hub-session.js";
import { alloyCookieNames, alloyStorageGrant, stockEndpointsForBasePath, allowlistForEdgeDomain, isSafeEdgeBasePath } from "../../connectors/alloy/connector.js";

const BASE = "/scripts/airlock/";
const PURPOSES = { collect: "analytics_storage", personalize: "personalization" };

/** The page's `{ collect, personalize }` consent as the seal vector (the same mapping the handle derives from the Adobe 2.0 object). */
export const consentVectorOf = (consent) => {
  const out = {};
  for (const [k, p] of Object.entries(PURPOSES)) out[p] = consent && consent[k] === true ? "granted" : "denied";
  return out;
};

// The options the library carries into the Alloy boot (martech.js CARRIED_WEBSDK). `defaultConsent` is deliberately absent: "in" is
// not honoured (consent stays pending until a call grants it) and "out" is the library's own gate.
const HELLO_KEYS = ["orgId", "datastreamId", "edgeConfigId", "edgeDomain", "thirdPartyCookiesEnabled", "clickCollectionEnabled", "targetMigrationEnabled"];

/** The `hello` config: carried keys only, the library's default context, and the `edgeBasePath` string. */
export function helloConfigOf(webSDKConfig = {}) {
  const out = {};
  for (const k of HELLO_KEYS) if (webSDKConfig[k] !== undefined) out[k] = webSDKConfig[k];
  out.context = Array.isArray(webSDKConfig.context) ? [...webSDKConfig.context] : ["web", "device", "environment"];
  // An unsafe value is passed on as-is so the hub diagnoses it and fails closed; the main-side ceiling below only uses a safe one.
  if (typeof webSDKConfig.edgeBasePath === "string") out.edgeBasePath = webSDKConfig.edgeBasePath;
  return JSON.parse(JSON.stringify(out));
}

const storageOf = (name) => { try { return globalThis[name]; } catch { return undefined; } };

export function startHubSession(webSDKConfig = {}, _martechConfig = {}, env = {}) {
  const win = env.win || (typeof window !== "undefined" ? window : undefined);
  const loc = env.location || (typeof location !== "undefined" ? location : undefined);
  const doc = env.document || (typeof document !== "undefined" ? document : undefined);
  const prestart = win && win.__airlockPrestart;
  if (!prestart || typeof prestart.claim !== "function" || !loc) return null;
  const abs = (f) => new URL(BASE + f, loc.href).href;
  const hubWorker = prestart.claim(abs("hub.worker.js"));
  if (!hubWorker) return null;
  // Claimed only once the hub is in hand: a failed hub spawn leaves the chamber for bootAlloy.
  const chamberWorker = prestart.claim(abs("alloy-chamber.worker.js"));
  if (!chamberWorker) { try { hubWorker.terminate(); } catch (e) { /* already gone */ } return null; }
  win.__airlockHubSession = true;

  const config = helloConfigOf(webSDKConfig);
  const basePath = isSafeEdgeBasePath(config.edgeBasePath) ? config.edgeBasePath : "ee";
  const edgeDomain = config.edgeDomain;
  let gen = 0;
  let last = {};
  const session = createHubSession({
    hubWorker, chamberWorker,
    page: { url: loc.href, ref: (doc && doc.referrer) || "" },
    config,
    cookieJar: (doc && doc.cookie) || "",
    cookieNames: alloyCookieNames(config.targetMigrationEnabled === true),
    storages: { localStorage: storageOf("localStorage"), sessionStorage: storageOf("sessionStorage") },
    storageStock: alloyStorageGrant(config.orgId, { personalizationStorageEnabled: webSDKConfig.personalizationStorageEnabled === true }).names,
    pumpOptions: { strict: true, ceiling: [...stockEndpointsForBasePath(basePath), ...(edgeDomain ? allowlistForEdgeDomain(edgeDomain, basePath) : [])] },
  });
  return {
    session,
    /** A consent call (before or after martech-core loads); the generation bumps only when a granted purpose is withdrawn. */
    consent(consent) {
      const vector = consentVectorOf(consent);
      if (Object.keys(vector).some((p) => last[p] === "granted" && vector[p] === "denied")) gen++;
      last = vector;
      session.sendConsent(vector, gen);
    },
  };
}
