// 071-54: executes each documented mutant against the slice's tests and requires them to FAIL (non-equivalent).
// Usage: node probes/scope-cloner-merge-mutants.mjs   (offline; restores the source afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const F = "adapters/eds/alloy-bridge.js";
const TESTS = ["test/adobe-071-54-scope-cloner-merge.test.js", "test/adobe-071-41-decision-scopes-entries.test.js", "test/adobe-071-42-decision-scopes-json-lossy.test.js", "test/adobe-071-43-personalization-scopes.test.js", "test/adobe-071-44-scopes-undefined-eventtype.test.js"].filter((t) => fs.existsSync(t));
const M = [
  ["M1 top-level call site uses whole mode", [F, "scopeListClone(decisionScopes, false)", "scopeListClone(decisionScopes, true)"]],
  ["M1b personalization call site uses per-entry mode", [F, "scopeListClone(v, true)", "scopeListClone(v, false)"]],
  ["M2 per-entry only in both modes (whole branch dead)", [F, "  if (whole) {\n    rejectOpaqueEntries(arr);", "  if (false) {\n    rejectOpaqueEntries(arr);"]],
  ["M3 opaque walk skipped in whole mode", [F, "    rejectOpaqueEntries(arr);\n    try { return structuredClone(arr); }", "    try { return structuredClone(arr); }"]],
  ["M4 per-entry fallback maps undefined to null", [F, "if (e === undefined || e === null || typeof e === \"string\") return e;\n    let c;\n    try { c = lenient(e); } catch { return {}; }\n    return c === null || typeof c === \"string\" ? {} : c;\n  });\n};", "if (e === undefined) return null;\n    if (e === null || typeof e === \"string\") return e;\n    let c;\n    try { c = lenient(e); } catch { return {}; }\n    return c === null || typeof c === \"string\" ? {} : c;\n  });\n};"]],
  ["M5 null/string copy no longer mapped to {}", [F, "return c === null || typeof c === \"string\" ? {} : c;\n  });\n};", "return c;\n  });\n};"]],
  ["M6 per-entry copy throws -> entry dropped to null", [F, "try { c = lenient(e); } catch { return {}; }\n    return c === null || typeof c === \"string\" ? {} : c;\n  });\n};", "try { c = lenient(e); } catch { return null; }\n    return c === null || typeof c === \"string\" ? {} : c;\n  });\n};"]],
];
const orig = fs.readFileSync(F, "utf8");
let survivors = 0;
try {
  for (const [name, [f, from, to]] of M) {
    if (!orig.includes(from)) { console.log(`SKIP  ${name}: pattern not found`); survivors++; continue; }
    fs.writeFileSync(f, orig.replace(from, to));
    const r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8" });
    fs.writeFileSync(f, orig);
    const killed = r.status !== 0;
    if (!killed) survivors++;
    console.log(`${killed ? "KILLED" : "SURVIVED"}  ${name}`);
  }
} finally { fs.writeFileSync(F, orig); }
console.log(survivors ? `${survivors} survivor(s)/skip(s)` : `all ${M.length} mutants killed`);
process.exit(survivors ? 1 : 0);
