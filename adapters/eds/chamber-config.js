// ADR-0074 (071-81): map a chamber `fatal{phase:"config"}` detail to the boot error bootAlloy rejects with.
// `detail.code` first (modes 5 and 6 own it, message unchanged), then NetworkError (mode 1), then mode 2.

const FILE = "airlock/chambers/alloy.config.js";

export function chamberConfigBootError(detail) {
  const d = detail && typeof detail === "object" ? detail : {};
  const message = String(d.message == null ? "" : d.message);
  if (typeof d.code === "string" && d.code) return Object.assign(new Error(message), { code: d.code });
  if (d.name === "NetworkError") {
    return new Error(`airlock bootAlloy: chamber config ${FILE} is required but could not be loaded (${message}); create it (defineChamberConfig({}) is enough)`);
  }
  return new Error(`airlock bootAlloy: chamber config ${FILE} failed to load: ${message}`);
}
