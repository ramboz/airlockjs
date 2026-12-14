// ADR-0074 (071-81): map a chamber `fatal{phase:"config"}` detail to the boot error bootAlloy rejects with.
// `detail.code` first (modes 5 and 6 own it, message unchanged), then NetworkError (mode 1), then mode 2.

const FILE = "airlock/chambers/alloy.config.js";

export function chamberConfigBootError(detail) {
  const d = detail && typeof detail === "object" ? detail : {};
  const message = String(d.message == null ? "" : d.message);
  // The worker never started, so the config file was never read: no config-file wording, whichever mode the error name maps to.
  if (d.code === "chamber-worker-start") return Object.assign(new Error(`airlock bootAlloy: the alloy chamber worker failed to start${message ? ` (${message})` : ""}`), { code: d.code });
  if (typeof d.code === "string" && d.code) return Object.assign(new Error(message), { code: d.code });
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
