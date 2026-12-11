// 071-48: executes each documented mutant against test/adobe-071-48-hook-drop-click.test.js and requires the test to FAIL (non-equivalent).
// Usage: node probes/h5-hook-drop-mutants.mjs   (offline; restores the sources afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const BR = "adapters/eds/alloy-bridge.js";
const IX = "adapters/eds/index.js";
const files = { [BR]: fs.readFileSync(BR, "utf8"), [IX]: fs.readFileSync(IX, "utf8") };

// [name, file, from, to]
const M = [
  ["M1 no consumeClick call", BR, 'if (clickReachable() && typeof handle.consumeClick === "function") handle.consumeClick(content.xdm);', ""],
  ["M2 only non-throw", BR, "if (clickReachable() && typeof", "if (ran.error === undefined && clickReachable() && typeof"],
  ["M3 no name check", IX, "if (!disposed && pageNameOf(params))", "if (!disposed)"],
  ["M4 no webinteraction exclusion", IX, ' && !(prm.xdm && /^web\\.webinteraction\\./.test(prm.xdm.eventType || ""))', ""],
  ["M5 clear instead of recall", IX, 'uninstallClicks.recall({ type: "page_view", params });', "uninstallClicks.clear();"],
  ["M7 no guard", BR, "if (clickReachable() && typeof", "if (typeof"],
  ["M8 no invalid/badScopes", BR, "if (Object.keys(invalidOptions).length || badScopes !== undefined || !strList(decisionScopes)) return false;", "if (!strList(decisionScopes)) return false;"],
  ["M9 no duplicate scopes", BR, "&& new Set(v).size === v.length);", ");"],
  ["M10 no unknown-option check", BR, "if (STOCK_OPTION_KEYS.has(k)) continue;", "continue;"],
  ["M11 no personalization check", BR, "if (personalizationRejected(personalization) || (", "if ((" ],
  ["M12a no surfaces check", BR, "|| !strList(p.surfaces)", ""],
  ["M12b no p.decisionScopes check", BR, "|| !strList(p.decisionScopes)", ""],
  ["M13 no decisionContext check", BR, "|| !(nil(p.decisionContext) || isObj(p.decisionContext))", ""],
  ["M14 no edgeConfigOverrides check", BR, "|| (!nil(edgeConfigOverrides) && !isObj(edgeConfigOverrides))", ""],
  ["M14b truthy-only edgeConfigOverrides", BR, "(!nil(edgeConfigOverrides) && !isObj(edgeConfigOverrides))", "(edgeConfigOverrides && !isObj(edgeConfigOverrides))"],
  ["M15 no identityMap check", BR, "if (identityMapRejected(objXdm ? xdm.identityMap : undefined)) return false;", ""],
  ["M16 identityMap no non-object test", BR, "if (!isObj(m)) return true;", ""],
  ["M17 no authenticatedState", BR, '|| !(nil(e.authenticatedState) || ["ambiguous", "authenticated", "loggedOut"].includes(e.authenticatedState))', ""],
  ["M18 no unknown-key", BR, '|| Object.keys(e).some((k) => !["authenticatedState", "id", "namespace", "primary", "xid"].includes(k))', ""],
  ["M19 null not nil", BR, "const nil = (v) => v === undefined || v === null;", "const nil = (v) => v === undefined;"],
  ["M21 no id test", BR, "|| !(nil(e.id) || typeof e.id === \"string\")", ""],
  ["M22 unknown keys skip undefined", BR, "        for (const k of Object.keys(options)) {", "        for (const k of Object.keys(options).filter((x) => options[x] !== undefined)) {"],
  ["M23 eventType from clone", BR, "const userEventType = ownEventType ? xdm.eventType : readEventType;", "const userEventType = content.xdm.eventType;"],
  ["M24 no namespace check", BR, "|| !(nil(e.namespace) || (isObj(e.namespace) && Object.keys(e.namespace).every((k) => k === \"code\") && (nil(e.namespace.code) || typeof e.namespace.code === \"string\")))", ""],
  ["M25 namespace extra key", BR, "Object.keys(e.namespace).every((k) => k === \"code\") && ", ""],
  ["M26 namespace code type", BR, " && (nil(e.namespace.code) || typeof e.namespace.code === \"string\")", ""],
  ["M27 no primary", BR, "|| !(nil(e.primary) || typeof e.primary === \"boolean\")", ""],
  ["M28 no xid", BR, "|| !(nil(e.xid) || typeof e.xid === \"string\")", ""],
  ["M29 null entry rejected", BR, "list.some((e) => !nil(e) && (", "list.some((e) => (" ],
  ["M30 null namespace list accepted", BR, "!Array.isArray(list) || list.some", "(!nil(list) && !Array.isArray(list)) || (list || []).some"],
  ["M32 isObj accepts arrays", BR, "const isObj = (v) => v !== null && typeof v === \"object\" && !Array.isArray(v);", "const isObj = (v) => v !== null && typeof v === \"object\";"],
  ["M33 no defaultPersonalizationEnabled", BR, '["sendDisplayEvent", "includeRenderedPropositions", "defaultPersonalizationEnabled"]', '["sendDisplayEvent", "includeRenderedPropositions"]'],
  ["M34 strList rejects null entries", BR, "v.every((x) => nil(x) || typeof x === \"string\")", "v.every((x) => typeof x === \"string\")"],
  ["M35 no mergeId type", BR, 'if (!nil(options.mergeId) && typeof options.mergeId !== "string") return false;', ""],
  ["M36 no initializePersonalization type", BR, 'if (!nil(options.initializePersonalization) && typeof options.initializePersonalization !== "boolean") return false;', ""],
  ["M37 no datasetId type", BR, 'if (!nil(datasetId) && typeof datasetId !== "string") return false;', ""],
];

let survivors = 0;
try {
  for (const [name, file, from, to] of M.filter((m) => !process.argv[2] || m[0].startsWith(process.argv[2]))) {
    const src = files[file];
    if (!src.includes(from)) { console.log(`SKIP  ${name}: pattern not found`); survivors++; continue; }
    fs.writeFileSync(file, src.replace(from, to));
    const r = spawnSync("npx", ["vitest", "run", "test/adobe-071-48-hook-drop-click.test.js"], { encoding: "utf8" });
    fs.writeFileSync(file, src);
    if (process.env.DBG) console.log(r.stdout.slice(-600), r.stderr.slice(-300));
    const killed = r.status !== 0;
    if (!killed) survivors++;
    console.log(`${killed ? "KILLED" : "SURVIVED"}  ${name}`);
  }
} finally {
  for (const [f, s] of Object.entries(files)) fs.writeFileSync(f, s);
}
process.exit(survivors ? 1 : 0);
