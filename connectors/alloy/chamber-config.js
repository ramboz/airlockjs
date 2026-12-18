// ADR-0074 (slice 071-81): the chamber config file's pure logic. Validation of the keys a file may carry,
// the file-vs-page comparison on mirrored keys, the merge, and the transparent callback wrapper. No worker
// globals here: the worker owns loading, this module owns what a loaded file is allowed to say.

export const CONFIG_FILE_PATH = "/airlock/chambers/alloy.config.js";
export const CONFIG_FILE_LABEL = "airlock/chambers/alloy.config.js";
export const CONFIG_KEY_CODE = "chamber-config-key";
export const CONFIG_CONFLICT_CODE = "chamber-config-conflict";
export const CALLBACK_THREW_KIND = "chamber-config-callback-threw";

/** A chamber-file failure that carries its own `code`, so the host passes its message through unchanged. */
export class ChamberConfigError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "ChamberConfigError";
    this.code = code;
  }
}

const PAGE_ONLY = "page-only; it is read on the main thread";
const HOST_OPTION = "an Airlock host option, never forwarded to Alloy";
const CONNECTOR_KEY = "the connector reads it itself and strips it before configure; the host supplies it";

// key -> [reason, where it goes]
const BLOCKED = new Map([
  ["placements", [PAGE_ONLY + " (the host derives decision scopes and reserves boxes)", "the page bootAlloy option `placements` (or chamberConfig.placements)"]],
  ["prehidingStyle", [PAGE_ONLY + " (applied to the page document)", "the page bootAlloy option `prehidingStyle` (or chamberConfig.prehidingStyle)"]],
  ["autoCollectPropositionInteractions", ["not forwarded to Alloy", "the page chamberConfig.autoCollectPropositionInteractions"]],
  ["environment", ["it selects the page override and reaches a function-form file as ctx.environment", "the page chamberConfig.environment"]],
  ...["bundleUrl", "workerUrl", "consent", "consentHold", "payloadDenylist", "payloadDenylistOverride", "cookieGrantNarrowing", "storageGrantNarrowing", "minimalXdm", "reservedPlacements", "compositeEmit", "allowEdgeConfigOverrides", "prehidingTimeoutMs", "redirectDisplayTimeoutMs", "renderDecisions", "chamberConfig", "onDiagnostic", "onDecisions"]
    .map((k) => [k, [HOST_OPTION, `the page bootAlloy option \`${k}\``]]),
  ...["decisionScopes", "personalization", "alloy"].map((k) => [k, [CONNECTOR_KEY, "the page bootAlloy options (placements for decision scopes)"]]),
  ["streamingMedia", ["it needs page or player state the chamber does not have", "call the media tracker on the page and send the result as data"]],
  ["subscribeRulesetItems", ["it is a command, not a configuration option", "the alloy('subscribeRulesetItems', ...) command on the page"]],
  ["__alloyNS", ["no page global exists for an instance name", "nowhere: instance names are not supported"]],
  ["instanceName", ["no page global exists for an instance name", "nowhere: instance names are not supported"]],
]);

// Mirrored keys: the file may repeat the page value, never change it. alias -> canonical page key.
const ALIASES = new Map([["edgeConfigId", "datastreamId"], ["datastream", "datastreamId"]]);
const MIRRORED = new Set(["datastreamId", "orgId", "edgeDomain", "edgeBasePath", "defaultConsent", "edgeConfigOverrides", "thirdPartyCookiesEnabled", "clickCollectionEnabled", "downloadLinkQualifier", "context", "targetMigrationEnabled", "personalizationStorageEnabled"]);
const MIRRORED_CLICK = ["internalLinkEnabled", "externalLinkEnabled", "downloadLinkEnabled", "eventGroupingEnabled", "sessionStorageEnabled"];

// The functions below run with file-controlled values (a function-form config, a Proxy) on the stack, and the built
// chamber is a sloppy classic script: each carries its own directive so `.caller` and `.arguments` expose nothing
// (ADR-0074: the private importScripts reference must stay unreachable from the file).
const isPlain = (v) => {
  "use strict";
  return v !== null && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
};
const sameData = (a, b) => {
  "use strict";
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};
const show = (v) => {
  "use strict";
  try { return JSON.stringify(v); } catch { return String(v); }
};

const keyError = (key, reason, where) => new ChamberConfigError(`airlock bootAlloy: chamber config ${CONFIG_FILE_LABEL} key ${key} is not accepted: ${reason}; ${where}`, CONFIG_KEY_CODE);

function conflictError(key, pageValue, fileValue) {
  if (pageValue === undefined) {
    return new ChamberConfigError(`airlock bootAlloy: ${key} is set in chamber config ${CONFIG_FILE_LABEL} but not on the page; the host enforces it from the page, set it there`, CONFIG_CONFLICT_CODE);
  }
  return new ChamberConfigError(`airlock bootAlloy: ${key} differs between the page (${show(pageValue)}) and chamber config ${CONFIG_FILE_LABEL} (${show(fileValue)}); the page is the single source, so make the file value equal or remove it from the file`, CONFIG_CONFLICT_CODE);
}

/** Mode 5 (blocked keys) first for the whole file, then mode 6 (mirrored keys against the page). */
export function validateChamberConfig(fileConfig, pageConfig, pageRaw) {
  "use strict";
  const page = pageConfig || {};
  // `pageRaw` holds a page value exactly as set where the config carries a normalised form (edgeDomain).
  const raw = pageRaw || {};
  for (const key of Object.keys(fileConfig)) {
    const blocked = BLOCKED.get(key);
    if (blocked) throw keyError(key, blocked[0], blocked[1]);
  }
  for (const key of Object.keys(fileConfig)) {
    const canonical = ALIASES.get(key) || key;
    if (MIRRORED.has(canonical)) {
      if (fileConfig[key] === undefined) continue;
      const pageValue = raw[canonical] !== undefined ? raw[canonical] : page[canonical];
      if (pageValue === undefined || !sameData(pageValue, fileConfig[key])) throw conflictError(key, pageValue, fileConfig[key]);
    } else if (key === "clickCollection" && isPlain(fileConfig[key])) {
      const pageClick = isPlain(page.clickCollection) ? page.clickCollection : {};
      for (const sub of MIRRORED_CLICK) {
        const value = fileConfig[key][sub];
        if (value === undefined) continue;
        if (pageClick[sub] === undefined || !sameData(pageClick[sub], value)) throw conflictError(`clickCollection.${sub}`, pageClick[sub], value);
      }
    }
  }
}

/** The file's options first, then the page's mirrored values on top. `clickCollection` merges shallowly. */
export function mergeChamberConfig(fileConfig, pageConfig) {
  "use strict";
  const page = pageConfig || {};
  const merged = { ...fileConfig };
  for (const alias of ALIASES.keys()) delete merged[alias];
  for (const key of MIRRORED) if (page[key] !== undefined) merged[key] = page[key];
  // ADR-0071: the host's vetted value is the only source; a file value for a key the host dropped never reaches stock.
  if (page.edgeConfigOverrides === undefined) delete merged.edgeConfigOverrides;
  if (isPlain(page.clickCollection)) merged.clickCollection = { ...(isPlain(merged.clickCollection) ? merged.clickCollection : {}), ...page.clickCollection };
  return merged;
}

/**
 * Failure mode 3: every function in the file's config is replaced by a wrapper with the same arguments, `this`,
 * return value and `length`. On a throw it reports the key path once, then rethrows the original error object.
 */
export function wrapCallbacks(config, reportThrew) {
  "use strict";
  const seen = new WeakSet();
  const walk = (value, path) => {
    if (typeof value === "function") {
      const original = value;
      const wrapper = function (...args) {
        try {
          return original.apply(this, args);
        } catch (error) {
          try { reportThrew(path); } catch { /* the diagnostic must never replace the original error */ }
          throw error;
        }
      };
      try { Object.defineProperty(wrapper, "length", { value: original.length, configurable: true }); } catch { /* keep default */ }
      try { Object.defineProperty(wrapper, "name", { value: original.name, configurable: true }); } catch { /* keep default */ }
      return wrapper;
    }
    if (Array.isArray(value)) {
      if (seen.has(value)) return value;
      seen.add(value);
      return value.map((item, i) => walk(item, `${path}[${i}]`));
    }
    if (isPlain(value)) {
      if (seen.has(value)) return value;
      seen.add(value);
      const out = {};
      for (const [k, v] of Object.entries(value)) out[k] = walk(v, path ? `${path}.${k}` : k);
      return out;
    }
    return value;
  };
  return walk(config, "");
}

/** Mode 2 checks on what `defineChamberConfig` was given. Returns the resolved plain object. */
export function resolveDefined(registered, ctx) {
  "use strict";
  if (registered.length === 0) throw new Error("defineChamberConfig was not called");
  if (registered.length > 1) throw new Error("defineChamberConfig was called more than once");
  const given = registered[0];
  const result = typeof given === "function" ? given(ctx) : given;
  if (!isPlain(result)) throw new Error("defineChamberConfig did not resolve to an object");
  return result;
}
