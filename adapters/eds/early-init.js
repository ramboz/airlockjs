// The pure part of the early hub boot (spec 072-08 S6f f-4b, arch-s6f-v2 R1/R4/R7). DOM-free: the head module (early-boot.js) builds the
// chamber init from a declarative page config with it, and core (bootAlloy) recomputes the same key from its own resolved options before it
// adopts the session. Equal keys mean the early init is exactly the one core would have sent; any difference falls back to the normal path.
import { buildInitConfig, buildPageRaw } from "./init-args.js";
import { findConfigFunction } from "./chamber-config.js";
import { alloyClickDataKey, allowlistForEdgeDomain, isSafeEdgeBasePath } from "../../connectors/alloy/connector.js";

/** Key-sorted JSON, so two equal values give one string whatever their key order. Undefined members are dropped like JSON does. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : canonical(x))).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/** 071-10: the click collector's own opt-in key is split out of the storage narrowing before the chamber (and the hub) see it. */
export function chamberNarrowingOf({ orgId, clickCollection, storageGrantNarrowing }) {
  const clickKey = clickCollection && clickCollection.sessionStorageEnabled === true && clickCollection.eventGroupingEnabled === true ? alloyClickDataKey(orgId) : null;
  let chamberNarrowing = storageGrantNarrowing;
  let clickGranted = !!clickKey;
  if (clickKey && storageGrantNarrowing && typeof storageGrantNarrowing === "object" && Array.isArray(storageGrantNarrowing.sessionStorage)) {
    clickGranted = storageGrantNarrowing.sessionStorage.includes(clickKey);
    chamberNarrowing = { ...storageGrantNarrowing, sessionStorage: storageGrantNarrowing.sessionStorage.filter((k) => k !== clickKey) };
  }
  return { clickKey, clickGranted, chamberNarrowing };
}

/**
 * What identifies an early init. The seed cookie, the storage seed and the apex domain are deliberately not in it: the hub seeds from the page jar
 * at hello (head time on the early path; the ordinary path reads the jar when core runs, so a cookie written in between can differ, as stock Alloy's configure-time read allows), and the apex is a function of the page's host that the head and core compute
 * with the one `probeApexDomain` from the same granted names (both are in the key). The stock context is not in it either: core still sends it ahead of its first event.
 */
export function earlyKey({ bundleUrl, config, pageRaw, environment, cookieGrantNarrowing, chamberNarrowing, storedGrant, payloadDenylist, payloadDenylistOverride }) {
  // B1: the site denylist governs the stock context the first request carries, so it is part of what must agree with core.
  return canonical({ storedGrant: storedGrant === true, payloadDenylist: Array.isArray(payloadDenylist) ? payloadDenylist : [], payloadDenylistOverride, bundleUrl, config, pageRaw: pageRaw && Object.keys(pageRaw).length ? pageRaw : undefined, environment, cookieGrantNarrowing, chamberNarrowing });
}

/** The descriptor core queues for `sendEvent({ type: "decisioning.propositionFetch", renderDecisions: false, personalization: { sendDisplayEvent: false, decisionScopes } })`, and its fingerprint. */
export function firstEventOf(decisionScopes) {
  const descriptor = { type: "page_view", params: { xdm: { eventType: "decisioning.propositionFetch" }, personalization: { sendDisplayEvent: false, ...(decisionScopes && decisionScopes.length ? { decisionScopes: [...decisionScopes] } : {}) }, renderDecisions: false } };
  return { descriptor, fp: canonical(descriptor) };
}

// Everything the declarative head config may carry: data only. Host-owned options (`allowEdgeConfigOverrides`, per-event or configuration
// `edgeConfigOverrides`, callbacks) are not on this list, so naming one refuses the early path and the normal boot reports it as it always did (R5).
const ALLOWED = new Set(["bundleUrl", "datastreamId", "orgId", "edgeDomain", "edgeBasePath", "context", "thirdPartyCookiesEnabled", "targetMigrationEnabled", "personalizationStorageEnabled",
  "clickCollectionEnabled", "clickCollection", "downloadLinkQualifier", "minimalXdm", "decisionScopes", "cookieGrantNarrowing", "storageGrantNarrowing", "storedConsent", "environment", "firstEvent", "payloadDenylist", "payloadDenylistOverride"]);
const BOOLEANS = ["thirdPartyCookiesEnabled", "targetMigrationEnabled", "personalizationStorageEnabled", "clickCollectionEnabled", "minimalXdm", "storedConsent"];

/**
 * Build the early init from the declarative options. Returns `{ ok: false, reason }` for anything that is not plain, valid data: the caller then
 * starts nothing and the page's own initMartech runs the ordinary boot (and its refusals) untouched.
 */
export function buildEarlyInit(options, { storedGrant = false } = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) return { ok: false, reason: "the early config is not an object" };
  for (const k of Object.keys(options)) if (!ALLOWED.has(k)) return { ok: false, reason: `the early config does not carry "${k}"` };
  const o = options;
  if (typeof o.bundleUrl !== "string" || !o.bundleUrl) return { ok: false, reason: "bundleUrl is required" };
  if (typeof o.datastreamId !== "string" || !o.datastreamId) return { ok: false, reason: "datastreamId is required" };
  if (typeof o.orgId !== "string" || !o.orgId) return { ok: false, reason: "orgId is required" };
  for (const k of BOOLEANS) if (o[k] !== undefined && typeof o[k] !== "boolean") return { ok: false, reason: `${k} must be a boolean` };
  if (o.edgeBasePath !== undefined && !isSafeEdgeBasePath(o.edgeBasePath)) return { ok: false, reason: "edgeBasePath is not a safe path segment" };
  if (o.context !== undefined && !(Array.isArray(o.context) && o.context.every((c) => typeof c === "string"))) return { ok: false, reason: "context must be a list of names" };
  if (o.decisionScopes !== undefined && !(Array.isArray(o.decisionScopes) && o.decisionScopes.every((c) => typeof c === "string"))) return { ok: false, reason: "decisionScopes must be a list of names" };
  if (o.payloadDenylist !== undefined && !(Array.isArray(o.payloadDenylist) && o.payloadDenylist.every((c) => typeof c === "string"))) return { ok: false, reason: "payloadDenylist must be a list of names" };
  if (o.payloadDenylistOverride !== undefined && o.payloadDenylistOverride !== null && o.payloadDenylistOverride !== false && !(Array.isArray(o.payloadDenylistOverride) && o.payloadDenylistOverride.every((c) => typeof c === "string"))) return { ok: false, reason: "payloadDenylistOverride must be null (the built-in list), false or a list of names" };
  if (o.firstEvent !== undefined && o.firstEvent !== "propositionFetch") return { ok: false, reason: 'firstEvent may only be "propositionFetch"' };
  // The head's denylist governs the early request and its context; core's may differ, so it must be stated (even as []) whenever a first event is declared.
  if (o.firstEvent === "propositionFetch" && o.payloadDenylist === undefined) return { ok: false, reason: "payloadDenylist must be declared (even as []) when firstEvent is set" };
  if (o.firstEvent === "propositionFetch" && o.payloadDenylistOverride === undefined) return { ok: false, reason: "payloadDenylistOverride must be declared (null for the built-in list) when firstEvent is set" };
  if (o.downloadLinkQualifier !== undefined && typeof o.downloadLinkQualifier !== "string") return { ok: false, reason: "downloadLinkQualifier must be a string" };
  let edgeDomainHost = null;
  if (o.edgeDomain != null) {
    try { allowlistForEdgeDomain(o.edgeDomain); edgeDomainHost = String(o.edgeDomain).trim().toLowerCase(); } catch { return { ok: false, reason: "edgeDomain is not a host" }; }
  }
  // A callback would be dropped by the data copy below, so the hub would boot without it while initMartech rejects the page: refuse it here and let initMartech report it.
  const fn = findConfigFunction(o);
  if (fn) return { ok: false, reason: `the early config carries a function at ${fn}` };
  let plain;
  try { plain = JSON.parse(JSON.stringify(o)); } catch { return { ok: false, reason: "the early config is not plain data" }; }
  // The loader's own default (martech.js), not the stock Alloy one: it does not carry placeContext, and the key must match what core derives.
  const context = plain.context || ["web", "device", "environment"];
  const decisionScopes = plain.decisionScopes && plain.decisionScopes.length ? plain.decisionScopes : [];
  const config = buildInitConfig({
    datastreamId: plain.datastreamId, orgId: plain.orgId, context, edgeDomainHost, edgeBasePath: plain.edgeBasePath, 
    thirdPartyCookiesEnabled: plain.thirdPartyCookiesEnabled, targetMigrationEnabled: plain.targetMigrationEnabled, personalizationStorageEnabled: plain.personalizationStorageEnabled,
    clickCollectionEnabled: plain.clickCollectionEnabled, downloadLinkQualifier: plain.downloadLinkQualifier, clickCollection: plain.clickCollection, minimalXdm: plain.minimalXdm, decisionScopes,
  });
  const pageRaw = buildPageRaw({ edgeDomain: plain.edgeDomain, edgeBasePath: plain.edgeBasePath });
  const { chamberNarrowing } = chamberNarrowingOf({ orgId: plain.orgId, clickCollection: plain.clickCollection, storageGrantNarrowing: plain.storageGrantNarrowing });
  const key = earlyKey({ bundleUrl: plain.bundleUrl, config, pageRaw, environment: plain.environment, cookieGrantNarrowing: plain.cookieGrantNarrowing, chamberNarrowing, storedGrant, payloadDenylist: plain.payloadDenylist, payloadDenylistOverride: plain.payloadDenylistOverride ?? undefined });
  // What `helloConfigOf` reads (the carried keys) and the narrowings the hub applies from hello (R7: the chamber narrowing, click key already split out).
  const webSDKConfig = { orgId: plain.orgId, datastreamId: plain.datastreamId, context, ...(plain.edgeDomain != null ? { edgeDomain: plain.edgeDomain } : {}),
    ...(plain.edgeBasePath !== undefined ? { edgeBasePath: plain.edgeBasePath } : {}), ...(plain.thirdPartyCookiesEnabled !== undefined ? { thirdPartyCookiesEnabled: plain.thirdPartyCookiesEnabled } : {}),
    ...(plain.clickCollectionEnabled !== undefined ? { clickCollectionEnabled: plain.clickCollectionEnabled } : {}), ...(plain.targetMigrationEnabled !== undefined ? { targetMigrationEnabled: plain.targetMigrationEnabled } : {}),
    ...(plain.personalizationStorageEnabled !== undefined ? { personalizationStorageEnabled: plain.personalizationStorageEnabled } : {}) };
  // The one first event the head may declare: the propositions fetch aem-martech's `applyPropositions` sends (the descriptor core builds for it, byte for byte; core claims
  // the hub-fired request only when its own first event has this fingerprint).
  const event = plain.firstEvent === "propositionFetch"
    ? firstEventOf(decisionScopes)
    : null;
  return {
    ok: true,
    key,
    contextGroups: context,
    denylist: { payloadDenylist: plain.payloadDenylist, payloadDenylistOverride: plain.payloadDenylistOverride ?? undefined },
    event,
    cookieGrantNarrowing: plain.cookieGrantNarrowing,
    chamberNarrowing,
    webSDKConfig,
    init: { bundleUrl: plain.bundleUrl, config, ...(Object.keys(pageRaw).length ? { pageRaw } : {}), ...(plain.environment !== undefined ? { environment: plain.environment } : {}) },
    storedConsent: plain.storedConsent === true,
    orgId: plain.orgId,
  };
}
