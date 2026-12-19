/**
 * Seal-bypass diagnostic (spec 072-08 S0). A bypass is a deliberate, recorded weakening of a seal. Any
 * call site needs a row in the "Seal bypasses (SB-n)" table in docs/refinement-todo.md; the registry test
 * (test/seal-bypass-registry.test.js) fails otherwise. There are no call sites today.
 *
 * Emits once per page per code through the diagnostics seam: an injected `onDiagnostic`, else the same
 * console-backed default `core/airlock.js` uses.
 */
const warned = new Set();

function consoleDiagnostic(record) {
  const fn = record.level === "error" ? console.error : console.warn;
  fn("airlock:", record);
}

/**
 * @param {{ code: string, seal: string, location: string, saferPath: string, followUp: string, onDiagnostic?: (record: object) => void }} spec
 *   `seal` says what is weaker; `followUp` is the registry id (SB-n).
 */
export function sealBypass({ code, seal, location, saferPath, followUp, onDiagnostic }) {
  if (warned.has(code)) return;
  warned.add(code);
  const diagnose = typeof onDiagnostic === "function" ? onDiagnostic : consoleDiagnostic;
  diagnose({
    level: "warn",
    code: "seal-bypass",
    bypass: code,
    seal,
    location,
    saferPath,
    followUp,
    message: `seal bypass "${code}" is active: ${seal}. This path is deprecated; use ${saferPath}. Tracked as ${followUp}.`,
  });
}

/** Test seam: forget which codes have warned. */
export function resetSealBypassWarnings() {
  warned.clear();
}
