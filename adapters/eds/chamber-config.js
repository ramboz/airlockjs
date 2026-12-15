// ADR-0074 (071-81): map a chamber `fatal{phase:"config"}` detail to the boot error bootAlloy rejects with.
// `detail.code` first (modes 5 and 6 own it, and only those two codes, message unchanged), then NetworkError (mode 1), then mode 2.

const FILE = "airlock/chambers/alloy.config.js";

export function chamberConfigBootError(detail) {
  const d = detail && typeof detail === "object" ? detail : {};
  const message = String(d.message == null ? "" : d.message);
  if (d.code === "chamber-config-key" || d.code === "chamber-config-conflict") return Object.assign(new Error(message), { code: d.code });
  if (d.name === "NetworkError") {
    return new Error(`airlock bootAlloy: chamber config ${FILE} is required but could not be loaded (${message}); create it (defineChamberConfig({}) is enough)`);
  }
  return new Error(`airlock bootAlloy: chamber config ${FILE} failed to load: ${message}`);
}

const CLICK_DATA_KEYS = ["internalLinkEnabled", "externalLinkEnabled", "downloadLinkEnabled", "eventGroupingEnabled", "sessionStorageEnabled"];

/** The page's `clickCollection` data flags, as the chamber config carries them. The filter functions stay on the main thread. */
export function pageClickData(clickCollection) {
  if (!clickCollection || typeof clickCollection !== "object") return {};
  const out = {};
  for (const k of CLICK_DATA_KEYS) if (typeof clickCollection[k] === "boolean") out[k] = clickCollection[k];
  return Object.keys(out).length ? { clickCollection: out } : {};
}

// ---- 071-82: the page side of ADR-0074 ----

const FILE_PATH = "airlock/chambers/alloy.config.js";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const sameData = (a, b) => { try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; } };
const show = (v) => { try { return JSON.stringify(v); } catch { return String(v); } };

// Airlock's own host options: data or functions, outside the function rule (ADR-0074 section 2).
const HOST_OPTIONS = new Set(["bundleUrl", "workerUrl", "consent", "consentHold", "payloadDenylist", "payloadDenylistOverride", "cookieGrantNarrowing", "storageGrantNarrowing", "minimalXdm", "reservedPlacements", "compositeEmit", "allowEdgeConfigOverrides", "prehidingTimeoutMs", "redirectDisplayTimeoutMs", "renderDecisions", "chamberConfig", "onDiagnostic", "onDecisions"]);
const CLICK_FLAGS = ["internalLinkEnabled", "externalLinkEnabled", "downloadLinkEnabled", "eventGroupingEnabled", "sessionStorageEnabled"];
const DATASTREAM_KEYS = ["datastreamId", "datastream", "edgeConfigId"];
const PLAIN_KEYS = ["orgId", "edgeDomain", "edgeBasePath", "defaultConsent", "edgeConfigOverrides", "thirdPartyCookiesEnabled", "clickCollectionEnabled", "downloadLinkQualifier", "context", "placements", "prehidingStyle", "autoCollectPropositionInteractions"];
const OVERRIDE_KEYS = [...DATASTREAM_KEYS, ...PLAIN_KEYS, "clickCollection", "environment"];

const conflict = (key, top, over) => Object.assign(new Error(`airlock bootAlloy: ${key} differs between the bootAlloy option (${show(top)}) and chamberConfig.${key} (${show(over)}); the page is the single source, so set it once or make both equal`), { code: "chamber-config-conflict" });

/** Failure mode 7: `aem-martech`'s `shouldProcessEvent` is gone. One text for `initMartech` and `bootAlloy`. */
export function debugEnabledError() {
  return new Error("airlock bootAlloy: debugEnabled is set in the chamber config file airlock/chambers/alloy.config.js, not on the page; switch it at run time with handle.command(\"setDebug\", { enabled })");
}

export function shouldProcessEventError() {
  return new Error(`airlock initMartech: shouldProcessEvent was removed; it is aem-martech's option, not an Alloy setting. Gate events before calling the library, or return false from onBeforeEventSend in ${FILE_PATH}`);
}

/** Failure mode 4's text. The path and the file key are the same string. */
export function functionInConfigMessage(path) {
  return `airlock bootAlloy: ${path} is a function; callbacks belong in the chamber config file ${FILE_PATH} under ${path}`;
}

/** The key path of the first function in plain Alloy configure options (objects and arrays), or null. */
export function findConfigFunction(value, path = "", seen = new Set()) {
  if (typeof value === "function") return path || "<root>";
  if (!isObject(value) && !Array.isArray(value)) return null;
  if (seen.has(value)) return null;
  seen.add(value);
  const entries = Array.isArray(value) ? value.map((v, i) => [`${path}[${i}]`, v]) : Object.keys(value).map((k) => [path ? `${path}.${k}` : k, value[k]]);
  for (const [p, v] of entries) {
    const found = findConfigFunction(v, p, seen);
    if (found) return found;
  }
  return null;
}

/** Mode 4 for `bootAlloy`: any function among the Alloy keys (everything that is not a host option) or inside `chamberConfig`. */
export function assertNoPageFunctions(opts) {
  for (const key of Object.keys(opts)) {
    if (HOST_OPTIONS.has(key) && key !== "chamberConfig") continue;
    const found = findConfigFunction(opts[key], key);
    if (found) throw new Error(functionInConfigMessage(found));
  }
}

/**
 * ADR-0074 section 2: validate `opts.chamberConfig` and fold it into the options `bootAlloy` reads. For a mirrored key the page is the
 * single source: one channel is used, two equal values are accepted, two different values are a page-versus-page conflict (mode 6).
 * Returns `{ options, environment, inert }`; `options` is a shallow copy and the caller's object is not changed.
 */
export function resolvePageOptions(opts) {
  const cc = opts.chamberConfig;
  if (cc === undefined) return { options: opts, environment: undefined, inert: [] };
  if (!isObject(cc) || (Object.getPrototypeOf(cc) !== Object.prototype && Object.getPrototypeOf(cc) !== null)) {
    throw new Error(`airlock bootAlloy: chamberConfig must be a plain object; allowed keys: ${OVERRIDE_KEYS.join(", ")}`);
  }
  if (cc.debugEnabled !== undefined) throw debugEnabledError();
  for (const key of Object.keys(cc)) {
    if (!OVERRIDE_KEYS.includes(key)) throw new Error(`airlock bootAlloy: chamberConfig.${key} is not an allowed key; allowed keys: ${OVERRIDE_KEYS.join(", ")}`);
  }
  if (cc.environment !== undefined && typeof cc.environment !== "string") throw new Error("airlock bootAlloy: chamberConfig.environment must be a string");
  const options = { ...opts };
  // The datastream id has three spellings on each channel; the first set one speaks for its channel.
  const topId = DATASTREAM_KEYS.map((k) => opts[k]).find((v) => v !== undefined);
  const overId = DATASTREAM_KEYS.map((k) => cc[k]).find((v) => v !== undefined);
  if (topId !== undefined && overId !== undefined && !sameData(topId, overId)) throw conflict("datastreamId", topId, overId);
  if (topId === undefined && overId !== undefined) options.datastreamId = overId;
  for (const key of PLAIN_KEYS) {
    if (cc[key] === undefined) continue;
    if (opts[key] !== undefined && !sameData(opts[key], cc[key])) throw conflict(key, opts[key], cc[key]);
    if (opts[key] === undefined) options[key] = cc[key];
  }
  if (cc.clickCollection !== undefined) {
    if (!isObject(cc.clickCollection)) throw new Error(`airlock bootAlloy: chamberConfig.clickCollection must be an object; allowed keys: ${CLICK_FLAGS.join(", ")}`);
    for (const sub of Object.keys(cc.clickCollection)) {
      if (!CLICK_FLAGS.includes(sub)) throw new Error(`airlock bootAlloy: chamberConfig.clickCollection.${sub} is not an allowed key; allowed keys: ${CLICK_FLAGS.join(", ")}`);
    }
    const top = isObject(opts.clickCollection) ? opts.clickCollection : {};
    for (const sub of CLICK_FLAGS) {
      if (cc.clickCollection[sub] !== undefined && top[sub] !== undefined && !sameData(top[sub], cc.clickCollection[sub])) throw conflict(`clickCollection.${sub}`, top[sub], cc.clickCollection[sub]);
    }
    options.clickCollection = { ...top, ...cc.clickCollection };
  }
  // Accepted keys whose enforcement belongs to a later slice (ADR-0074 slice plan: 071-86 and 071-87).
  const inert = ["edgeBasePath", "edgeConfigOverrides"].filter((k) => options[k] !== undefined);
  return { options, environment: cc.environment, inert };
}
