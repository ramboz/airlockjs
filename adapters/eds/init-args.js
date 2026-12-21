// The pure part of bootAlloy's chamber init: scope derivation and the Alloy config object. DOM-free, and its only import is chamber-config.js (never core), so the
// hub worker can run the same copy (072-08 S6f f-2, design v3 §3). Inputs are plain data (scope NAMES, not handle promises).
import { pageClickData } from "./chamber-config.js";

/**
 * Derive the personalization scope set the connector requests on the interact (spec 034-02) from the declared `placements[].scope` plus any
 * handed-off reserved scope names, deduped and order-preserving (placements first). Empty when no personalization is configured, so
 * `bootAlloy` omits `decisionScopes` and alloy keeps its `__view__` default (byte-unchanged, 033-02/033-03).
 *
 * @param {Array<{ scope?: unknown }> | undefined} placements the alloy entry's placements.
 * @param {unknown[] | undefined} scopeNames the handed-off reserved scope names (`Object.keys(reservedPlacements)`).
 * @returns {string[]}
 */
export function deriveDecisionScopes(placements, scopeNames) {
  const fromPlacements = Array.isArray(placements) ? placements.map((p) => p && p.scope) : [];
  const fromReserved = Array.isArray(scopeNames) ? scopeNames : [];
  const out = [];
  const seen = new Set();
  for (const s of [...fromPlacements, ...fromReserved]) {
    if (typeof s === "string" && s && !seen.has(s)) { seen.add(s); out.push(s); }
  }
  return out;
}

/** The Alloy `configure` object the chamber boots with. Only values that are set cross; the result is a structured clone. */
export function buildInitConfig({ datastreamId, orgId, context, edgeDomainHost, edgeBasePath, defaultConsent, thirdPartyCookiesEnabled, targetMigrationEnabled, personalizationStorageEnabled, clickCollectionEnabled, downloadLinkQualifier, clickCollection, minimalXdm, decisionScopes }) {
  return structuredClone({ datastreamId, orgId, context, ...(edgeDomainHost ? { edgeDomain: edgeDomainHost } : {}), ...(edgeBasePath !== undefined ? { edgeBasePath } : {}), ...(defaultConsent !== undefined ? { defaultConsent } : {}), ...(typeof thirdPartyCookiesEnabled === "boolean" ? { thirdPartyCookiesEnabled } : {}), ...(targetMigrationEnabled === true ? { targetMigrationEnabled } : {}), ...(personalizationStorageEnabled === true ? { personalizationStorageEnabled } : {}), ...(typeof clickCollectionEnabled === "boolean" ? { clickCollectionEnabled } : {}), ...(typeof downloadLinkQualifier === "string" ? { downloadLinkQualifier } : {}), ...pageClickData(clickCollection), ...(minimalXdm ? { minimalXdm: true } : {}), ...(decisionScopes && decisionScopes.length ? { decisionScopes } : {}) });
}

/** ADR-0074: the page values exactly as set, for the file-vs-page equality check (the config carries the normalised edgeDomain). */
export function buildPageRaw({ edgeDomain, edgeBasePath, edgeConfigOverrides }) {
  return {
    ...(edgeDomain == null ? {} : { edgeDomain: String(edgeDomain) }),
    ...(edgeBasePath !== undefined ? { edgeBasePath } : {}),
    ...(edgeConfigOverrides !== undefined ? { edgeConfigOverrides } : {}),
  };
}
