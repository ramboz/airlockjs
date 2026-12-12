// 071-53: executes each documented mutant against the slice's tests and requires them to FAIL (non-equivalent).
// Usage: node probes/xrev-consent-egress-mutants.mjs   (offline; restores every source afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const IX = "adapters/eds/index.js";
const WH = "core/wrapped-sdk-host.js";
const TESTS = ["test/adobe-071-53-xrev-consent-egress.test.js", "test/adobe-071-50-tcf-consent-edge-verdict.test.js"];
const MARK = "consentEpoch += 1;\n      for (const x of edgeRegs) x.stale = true;";
const CHECK = "if (reg.stale || reg.epoch !== consentEpoch) {";
const RET = "return { consent: parsed.consent, query: {}, meta };";
// [name, [file, from, to], ...]
const M = [
  ["M1 drop the reset (epoch bump and stale marking)", [IX, MARK, ""]],
  ["M1b trigger widened to explicit pending", [IX, 'if (consentRef.analytics_storage === "denied") {\n      consentEpoch', 'if (consentRef.analytics_storage !== "granted") {\n      consentEpoch']],
  ["M1c reset on every applyVector", [IX, 'if (consentRef.analytics_storage === "denied") {\n      consentEpoch', "if (true) {\n      consentEpoch"]],
  ["M1d delete the registrations instead of marking them stale", [IX, MARK, "consentEpoch += 1;\n      edgeRegs = [];\n      syncEdgeRegs();"]],
  ["M2 drop the epoch / stale check", [IX, CHECK, "if (false) {"]],
  ["M2c a stale out is ignored too", [IX, '    } else {\n      consentRef.analytics_storage = "denied";', '    } else {\n      if (reg.stale || reg.epoch !== consentEpoch) return;\n      consentRef.analytics_storage = "denied";']],
  ["M3 denylist body (no allowlist)", [WH, "const body = edgeAllowBody(parsed, edge);", "const body = parsed;"]],
  ["M3b allow top-level events", [WH, RET, "return { consent: parsed.consent, query: {}, meta, events: parsed.events };"]],
  ["M3c allow an unknown top-level key", [WH, RET, "return { consent: parsed.consent, query: {}, meta, exfil: parsed.exfil };"]],
  ["M3d keep all of meta", [WH, RET, "return { consent: parsed.consent, query: {}, meta: parsed.meta };"]],
  ["M3e1 drop configOverrides", [WH, "meta.configOverrides = co;", "{}"]],
  ["M3e2 drop sdkConfig", [WH, "meta.sdkConfig = { datastream: { original: orig } };", ""]],
  ["M3e3 drop queueTimeMillis", [WH, "meta.queueTimeMillis = src.queueTimeMillis;", ""]],
  ["M3e4 drop state.domain", [WH, "state.domain = st.domain;", ""]],
  ["M3e5 drop state.cookiesEnabled", [WH, "state.cookiesEnabled = st.cookiesEnabled;", ""]],
  ["M3f configOverrides forwarded unchecked", [WH, "if (isPlainJson(co) && jsonLeaf(co, 4) && JSON.stringify(co).length <= 4096)", "if (co !== undefined)"]],
  ["M3g edge entries not filtered", [WH, "state.entries = filterStateEntries(st.entries, edge.filterEntries.keyPattern);", "state.entries = st.entries;"]],
  ["M4 opt-out entries not filtered", [WH, "if (fe && st && Array.isArray(st.entries))", "if (false)"]],
  ["M4b opt-out filters and also omits credentials", [WH, "  return { ...m, body: JSON.stringify(kept) };", '  return { ...m, body: JSON.stringify(kept), init: { ...(m.init || {}), credentials: "omit" } };']],
];
const files = [...new Set(M.flatMap((m) => m.slice(1).map((e) => e[0])))];
const origs = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, "utf8")]));
let survivors = 0;
try {
  for (const [name, ...edits] of M) {
    const next = { ...origs };
    let ok = true;
    for (const [f, from, to] of edits) {
      if (!next[f].includes(from)) { ok = false; break; }
      next[f] = next[f].replace(from, to);
    }
    if (!ok) { console.log(`SKIP  ${name}: pattern not found`); survivors++; continue; }
    for (const f of files) fs.writeFileSync(f, next[f]);
    const r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8" });
    for (const f of files) fs.writeFileSync(f, origs[f]);
    const killed = r.status !== 0;
    if (!killed) survivors++;
    console.log(`${killed ? "KILLED" : "SURVIVED"}  ${name}`);
  }
} finally { for (const f of files) fs.writeFileSync(f, origs[f]); }
console.log(survivors ? `${survivors} survivor(s)/skip(s)` : `all ${M.length} mutants killed`);
process.exit(survivors ? 1 : 0);
