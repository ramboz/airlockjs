// 071-49: executes each documented mutant against test/adobe-071-49-cold-display-returns-propositions.test.js and requires the test to FAIL (non-equivalent).
// Usage: node probes/h1-cold-display-mutants.mjs   (offline; restores the sources afterwards)
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const CN = "connectors/alloy/connector.js";
const IX = "adapters/eds/index.js";
const files = { [CN]: fs.readFileSync(CN, "utf8"), [IX]: fs.readFileSync(IX, "utf8") };

// [name, file, from, to]
const M = [
  ["M1 connector discards a notification's propositions", CN, "const decisions = notification && !queried ? [] : extractDecisions", "const decisions = notification ? [] : extractDecisions"],
  ["M2 host never builds a context for a cold query", IX, "const coldQuery = coldNotification && !(", "const coldQuery = false && !("],
  ["M3 host ignores an explicit page false", IX, "const coldQuery = coldNotification && !(event.params && event.params.personalization && event.params.personalization.defaultPersonalizationEnabled === false);", "const coldQuery = coldNotification;"],
  ["M4 host treats every page notification as a cold query", IX, "const coldNotification = !!pageCall && !!noApplyAtCall && isRenderlessNotification(event) && !warm && !cacheStartedByCall;", "const coldNotification = !!pageCall && isRenderlessNotification(event);"],
  ["M5 host treats a push as a cold query", IX, "const coldNotification = !!pageCall && !!noApplyAtCall &&", "const coldNotification = !!noApplyAtCall &&"],
  ["M6 cold query still skips the sendResult", IX, "const notification = isRenderlessNotification(event) && !coldQuery;", "const notification = isRenderlessNotification(event);"],
  ["M7 cold query renders without renderDecisions:true", IX, "currentEvent = eventContext(event, warm, origin, coldQuery);\n    else {", "currentEvent = (() => { const c = eventContext(event, warm, origin, coldQuery); return c && coldQuery ? { ...c, render: true } : c; })();\n    else {"],
  ["M8 connector and host both ignore an explicit page false", [[CN, "const queried = notification && options.personalization.defaultPersonalizationEnabled === true;", "const queried = notification;"], [IX, "const coldQuery = coldNotification && !(event.params && event.params.personalization && event.params.personalization.defaultPersonalizationEnabled === false);", "const coldQuery = coldNotification;"]]],
  ["M9 the display is never sent for a rendered cold answer", IX, "else notifyDisplayed(displayed, viewName); }", "else { /* mutant: no notifyDisplayed */ } }"],
  ["M10 holdDisplay is ignored for the cold context", IX, "if (displayed.length) { if (ctx && ctx.holdDisplay) holdDisplayed(displayed); else notifyDisplayed", "if (displayed.length) { if (false) holdDisplayed(displayed); else notifyDisplayed"],
];

let survivors = 0;
try {
  for (const [name, a, b, c] of M.filter((m) => !process.argv[2] || m[0].startsWith(process.argv[2]))) {
    const edits = Array.isArray(a) ? a : [[a, b, c]];
    if (edits.some(([f, from]) => !files[f].includes(from))) { console.log(`SKIP  ${name}: pattern not found`); survivors++; continue; }
    for (const [f, from, to] of edits) fs.writeFileSync(f, files[f].replace(from, to));
    const r = spawnSync("npx", ["vitest", "run", "test/adobe-071-49-cold-display-returns-propositions.test.js"], { encoding: "utf8" });
    for (const [f] of edits) fs.writeFileSync(f, files[f]);
    if (process.env.DBG) console.log(r.stdout.slice(-600), r.stderr.slice(-300));
    const failed = (r.stdout.match(/×\s+(\S+)/g) || []).map((x) => x.replace(/×\s+/, "")).join(",");
    const killed = r.status !== 0;
    if (!killed) survivors++;
    console.log(`${killed ? "KILLED" : "SURVIVED"} ${name}${failed ? `  [${failed}]` : ""}`);
  }
} finally {
  for (const [f, s] of Object.entries(files)) fs.writeFileSync(f, s);
}
if (survivors) { console.log(`${survivors} mutant(s) not killed`); process.exit(1); }
console.log("every mutant killed");
