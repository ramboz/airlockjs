// 071-50: executes each documented mutant against test/adobe-071-50-tcf-consent-edge-verdict.test.js and requires the test to FAIL (non-equivalent).
// Usage: node probes/tcf-consent-mutants.mjs   (offline; restores the sources afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const CN = "connectors/alloy/connector.js";
const IX = "adapters/eds/index.js";
const BR = "adapters/eds/alloy-bridge.js";
const WH = "core/wrapped-sdk-host.js";
const CH = "connectors/alloy/alloy-chamber.worker.js";
const files = { [CN]: fs.readFileSync(CN, "utf8"), [IX]: fs.readFileSync(IX, "utf8"), [BR]: fs.readFileSync(BR, "utf8"), [WH]: fs.readFileSync(WH, "utf8"), [CH]: fs.readFileSync(CH, "utf8") };

// [name, file, from, to]
const M = [
  ["M1 exemption widened to any privacy/set-consent", WH, "if (!expected.some((v) => jsonEqual(v, parsed.consent))) return null;", "if (false) return null;"],
  ["M2 meta.state.entries not filtered (stored ECID leaves)", WH, "re.test(e.key));\n  }", "true);\n  }"],
  ["M3 credentials not omitted on the exempt request", WH, 'credentials: "omit"', 'credentials: "include"'],
  ["M4 identity:result relayed from the exempt response", IX, '.filter((h) => !(h && h.type === "identity:result"))', ".filter(() => true)"],
  ["M5 identity state:store entry relayed", IX, 'h.payload.filter((e) => e && typeof e.key === "string" && /^kndctr_.+_consent$/.test(e.key)) }', "h.payload }"],
  ["M6 stale verdict applied (older registration answers)", IX, "const latest = at === edgeRegs.length - 1;", "const latest = true;"],
  ["M7 an identical repeat sends again (no hash mirror)", IX, "if (![...hashes].some(", "if (false && ![...hashes].some("],
  ["M8 refusal matcher positional", CN, '["consent", "*", "value", "collect", "val"]', '["consent", 0, "value", "collect", "val"]'],
  ["M9 every verdict treated as in", IX, 'if (verdict === "in") {', "if (true) {"],
  ["M10 bridge sends TCF to the vector fallback, not the Edge", BR, "if (!problem && isEdgeConsent(plain)) return", "if (false && isEdgeConsent(plain)) return"],
  ["M11 a missing verdict is silent", IX, 'disposition: "consent-verdict-missing"', 'disposition: "x"'],
  // review v1
  ["M12 (B1) deny-early only for kind edge (the a35948ff condition)", IX, '(r.kind === "edge" || r.kind === "send") && r.vector', 'r.kind === "edge" && r.vector'],
  ["M13 (B2) an in-flight identical repeat re-registers", IX, " && !outstanding(k, h)))", "))"],
  ["M14 (B3) the chamber refuses a TCF array while pending", CH, "if ((!options && !edgeObject)", "if ((!options)"],
  ["M15 (N6) the chamber's edgeConsent flag is trusted", WH, "...(edgeSent ? { edgeConsent: true } : {})", "...(edgeSent || m.edgeConsent ? { edgeConsent: true } : {})"],
  ["M16 (N7) an error-status exempt response is relayed unfiltered", IX, ": relayConsentOnly(body) };", ": body };"],
  ["M17 the reset runs clear()", IX, "        host.setConsent(consentRef);\n        return o;", "        uninstallClicks.clear();\n        host.setConsent(consentRef);\n        return o;"],
  ["M18 an out verdict neither clears the click nor bumps the opt-out generation", IX, "      uninstallClicks.clear();\n      addOptOutGeneration();\n    }\n    host.reconsider();", "    }\n    host.reconsider();"],
  ["M19 the hash mirror is never rolled back", IX, "const rollbackEdgeHashes = () => { sentHashes = new Map(savedHashes); };", "const rollbackEdgeHashes = () => {};"],
  ["M20 the TCF consent hash is granted again", CN, ".consentHashes.Adobe.2.0`]", ".consentHashes.Adobe.2.0`, `${ALLOY_STORAGE_NAMESPACE}${orgId.replace(\"@\", \"_\")}.consentHashes.IAB TCF.2.0`]"],
  // review v2
  ["M21 (B1 v2) a dead same-value registration is kept and shadows the retry", IX, "edgeRegs = edgeRegs.filter((x) => x.key !== reg.key);\n", ""],
  ["M22 (a) a TCF in always grants personalization", IX, "if (reg.vector && reg.vector.personalization) consentRef.personalization = reg.vector.personalization;", 'consentRef.personalization = "granted";'],
  ["M23 (b) an in ignores the Adobe personalization value", IX, "      if (reg.vector && reg.vector.personalization) consentRef.personalization = reg.vector.personalization;\n", ""],
  ["M24 (c) an out leaves personalization", IX, '      consentRef.personalization = "denied";\n      uninstallClicks.clear();', "      uninstallClicks.clear();"],
  ["M25 (d) the reset never sets personalization pending", IX, 'if (r.vector && r.vector.personalization) consentRef.personalization = "pending";', ""],
  ["M28 (v3) the reset always sets personalization pending", IX, 'if (r.vector && r.vector.personalization) consentRef.personalization = "pending";', 'consentRef.personalization = "pending";'],
  ["M29 (v3) a failed exempt request raises no diagnostic", IX, 'disposition: "consent-request-failed"', 'disposition: "x"'],
  ["M26 (e) a last-saved difference is never a reset", IX, "|| (savedHashes.get(k) !== h && !outstanding(k, h))", ""],
  ["M27 (f) deny-early does not mirror the hashes", IX, "for (const [k, h] of entryHashes(r.consent)) { sentHashes.set(k, h); savedHashes.set(k, h); }", ""],
];

let survivors = 0;
let killedCount = 0;
try {
  for (const [name, f, from, to] of M.filter((m) => !process.argv[2] || m[0].startsWith(process.argv[2]))) {
    if (!files[f].includes(from)) { console.log(`SKIP  ${name}: pattern not found`); survivors++; continue; }
    fs.writeFileSync(f, files[f].replace(from, to));
    const r = spawnSync("npx", ["vitest", "run", "test/adobe-071-50-tcf-consent-edge-verdict.test.js"], { encoding: "utf8" });
    fs.writeFileSync(f, files[f]);
    const failed = (r.stdout.match(/×\s+(\S+)/g) || []).map((x) => x.replace(/×\s+/, "")).join(",");
    const killed = r.status !== 0;
    if (killed) killedCount++; else survivors++;
    console.log(`${killed ? "KILLED" : "SURVIVED"} ${name}${failed ? `  [${failed}]` : ""}`);
  }
} finally {
  for (const [f, s] of Object.entries(files)) fs.writeFileSync(f, s);
}
console.log(`${killedCount}/${killedCount + survivors} killed`);
if (survivors) { console.log(`${survivors} mutant(s) not killed`); process.exit(1); }
console.log("every mutant killed");
