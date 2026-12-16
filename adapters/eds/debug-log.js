// Spec 071-85 (ADR-0074 D1): the main-thread side of the chamber's debug log. The chamber is untrusted, so its lines are scrubbed here
// before they reach the page console: a known level only, string arguments only, capped, control characters removed, and long
// identifiers and credentials redacted. The chamber posts nothing unless Alloy's own debug switch is on.
export const DEBUG_LOG_MESSAGE = "debug-log";
const LEVELS = new Set(["log", "info", "warn", "error", "debug"]);
const MAX_ARGS = 20;
const MAX_LEN = 2000;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

// Bounded quantifiers keep every pattern linear on the capped input; redaction runs after the cap so nothing super-linear sees raw chamber text.
const IDENTITY_KEY = /kndctr_[\w-]{0,64}_identity/gi;
const OBJECT_WINDOW = 1500;
const VALUE_FIELD = /(\\*["']value\\*["']\s*:\s*)(\{[^{}]*\}?|\\*["'][^"'\\]*|[^\s,}\]"'\\]+)/gi;

// Redacts every "value" inside the object that carries a kndctr identity key, whatever the field order or nesting. The object is found by
// brace matching within a bounded window either side of the key; an object the length cap left open runs to the end of the text.
function redactIdentityObjects(text) {
  let out = text;
  let from = 0;
  for (;;) {
    IDENTITY_KEY.lastIndex = from;
    const m = IDENTITY_KEY.exec(out);
    if (!m) return out;
    const idx = m.index;
    let start = idx;
    for (let i = idx - 1, depth = 0; i >= 0 && i >= idx - OBJECT_WINDOW; i--) {
      const c = out[i];
      if (c === "}") depth++;
      else if (c === "{") { if (depth === 0) { start = i; break; } depth--; }
    }
    let end = out.length;
    for (let j = idx, depth = 0; j < out.length && j < idx + OBJECT_WINDOW; j++) {
      const c = out[j];
      if (c === "{") depth++;
      else if (c === "}") { if (depth === 0) { end = j + 1; break; } depth--; }
      if (j === idx + OBJECT_WINDOW - 1) end = j + 1;
    }
    const span = out.slice(start, end).replace(VALUE_FIELD, "$1[redacted]");
    out = out.slice(0, start) + span + out.slice(end);
    from = start + span.length;
  }
}

const redact = (text) => redactIdentityObjects(text
  .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, "$1 [redacted]")
  .replace(/\b([\w-]{0,64}(?:authorization|token|secret|password|api[_-]?key))(\\*["']?\s*[:=]\s*\\*["']?)[^\s"',}\\]+/gi, "$1$2[redacted]")
  .replace(/(\bkndctr_[\w-]{0,64}_identity\\*["']?(?:\s*[:=]\s*|%3[Dd])\\*["']?)[^\s"';,}%\\]+/gi, "$1[redacted]"))
  .replace(/(?<!\d)\d{20,}(?!\d)/g, "[redacted-id]");

/** @returns {{level: string, args: string[]} | null} the line to write to the page console, or null to drop it. */
export function scrubDebugLog(message) {
  const m = message || {};
  if (!LEVELS.has(m.level) || !Array.isArray(m.args)) return null;
  const args = m.args.slice(0, MAX_ARGS).map((a) => {
    const text = String(a).replace(CONTROL, "");
    // A digit run cut by the cap may be a fragment of a long identifier too short to match the redaction rule, so drop it.
    return redact(text.length > MAX_LEN ? text.slice(0, MAX_LEN).replace(/\d+$/, "") : text);
  });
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
