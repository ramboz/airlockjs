// 071-50: executes each documented mutant against test/adobe-071-50-tcf-consent-edge-verdict.test.js and requires the test to FAIL (non-equivalent).
// Usage: node probes/tcf-consent-mutants.mjs   (offline; restores the sources afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const CN = "connectors/alloy/connector.js";
const IX = "adapters/eds/index.js";
const BR = "adapters/eds/alloy-bridge.js";
const WH = "core/wrapped-sdk-host.js";
const files = { [CN]: fs.readFileSync(CN, "utf8"), [IX]: fs.readFileSync(IX, "utf8"), [BR]: fs.readFileSync(BR, "utf8"), [WH]: fs.readFileSync(WH, "utf8") };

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
