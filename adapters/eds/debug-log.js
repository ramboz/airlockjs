// Spec 071-85 (ADR-0074 D1): the main-thread side of the chamber's debug log. The chamber is untrusted, so its lines are scrubbed here
// before they reach the page console: a known level only, string arguments only, capped, control characters removed, and long
// identifiers and credentials redacted. The chamber posts nothing unless Alloy's own debug switch is on.
export const DEBUG_LOG_MESSAGE = "debug-log";
const LEVELS = new Set(["log", "info", "warn", "error", "debug"]);
const MAX_ARGS = 20;
const MAX_LEN = 2000;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

const redact = (text) => text
  .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, "$1 [redacted]")
  .replace(/\b([\w-]*(?:authorization|token|secret|password|api[_-]?key))(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1$2[redacted]")
  .replace(/(\bkndctr_[\w-]*_identity["']?(?:\s*[:=]\s*|%3[Dd])["']?)[^\s"';,}%\\]+/gi, "$1[redacted]")
  // The same cookie in Alloy's state:store / meta.state.entries shape: {"key":"kndctr_..._identity","value":"..."} (also escaped).
  .replace(/(\bkndctr_[\w-]*_identity\\?["']\s*,\s*\\?["']value\\?["']\s*:\s*\\?["'])[^"'\\]+/gi, "$1[redacted]")
  .replace(/(?<!\d)\d{20,}(?!\d)/g, "[redacted-id]");

/** @returns {{level: string, args: string[]} | null} the line to write to the page console, or null to drop it. */
export function scrubDebugLog(message) {
  const m = message || {};
  if (!LEVELS.has(m.level) || !Array.isArray(m.args)) return null;
  const args = m.args.slice(0, MAX_ARGS).map((a) => redact(String(a).replace(CONTROL, "")).slice(0, MAX_LEN));
  return { level: m.level, args };
}

/** Writes each scrubbed `debug-log` the worker posts to the page console. */
export function relayDebugLog(worker, sink = globalThis.console) {
  worker.addEventListener("message", (e) => {
    const m = e && e.data;
    if (!m || m.type !== DEBUG_LOG_MESSAGE) return;
    const line = scrubDebugLog(m);
    if (!line) return;
    try { sink[line.level](...line.args); } catch (_) { /* a console that throws never breaks the chamber */ }
  });
}
