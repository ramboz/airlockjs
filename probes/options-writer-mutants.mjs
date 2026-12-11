// 071-51: executes each documented mutant against test/adobe-071-51-options-writer.test.js and requires the test to FAIL (non-equivalent).
// Usage: node probes/options-writer-mutants.mjs   (offline; restores the source afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const BR = "adapters/eds/alloy-bridge.js";
const orig = fs.readFileSync(BR, "utf8");
const THROW = "if (notObject(xdm) || notObject(data) || notObject(edgeConfigOverrides)) throw";
const M = [
  ["M1 truthy-only reject", THROW, "if (notObject(xdm) || notObject(data) || (edgeConfigOverrides && notObject(edgeConfigOverrides))) throw"],
  ["M1b no edgeConfigOverrides reject", THROW, "if (notObject(xdm) || notObject(data)) throw"],
  ["M2 reject after hook", THROW, "if (false) throw"],
  ["M3 no advertising key", ', "initializePersonalization", "advertising"]);', ', "initializePersonalization"]);'],
  ["M4 any handleAdvertisingData", '["disabled", "wait", "auto"].includes(a.handleAdvertisingData)', "true"],
  ["M4b advertising non-object accepted", "!nil(a) && (!isObj(a) || ", "!nil(a) && (false || "],
  ["M4c no advertising check", "|| advertisingRejected(options.advertising)", ""],
  ["M5 reject object overrides", THROW, "if (notObject(xdm) || notObject(data) || (edgeConfigOverrides != null && typeof edgeConfigOverrides === \"object\" && !Array.isArray(edgeConfigOverrides) && Object.keys(edgeConfigOverrides).length) || notObject(edgeConfigOverrides)) throw"],
  ["M5b inner noUnknownFields", "!(nil(a.handleAdvertisingData) ||", "Object.keys(a).some((k) => k !== \"handleAdvertisingData\") || !(nil(a.handleAdvertisingData) ||"],
  ["M5c null handleAdvertisingData rejected", "!(nil(a.handleAdvertisingData) ||", "!("],
];
let survivors = 0;
try {
  for (const [name, from, to] of M) {
    if (!orig.includes(from)) { console.log(`SKIP  ${name}: pattern not found`); survivors++; continue; }
    fs.writeFileSync(BR, orig.replace(from, to));
    const r = spawnSync("npx", ["vitest", "run", "test/adobe-071-51-options-writer.test.js"], { encoding: "utf8" });
    const killed = r.status !== 0;
    if (!killed) survivors++;
    console.log(`${killed ? "KILLED" : "SURVIVED"}  ${name}`);
  }
} finally { fs.writeFileSync(BR, orig); }
process.exit(survivors ? 1 : 0);
