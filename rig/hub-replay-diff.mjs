// 072-08 S6f f-3b: every difference between the hub-mode and flag-off offline replays must be classified in rig/hub-replay-triage.json.
//   node rig/hub-replay-diff.mjs   (reads the two committed vitest reports; exits 1 on an unclassified or stale entry)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => JSON.parse(readFileSync(new URL(p, `file://${ROOT}/`), "utf8"));
const flat = (report) => {
  const out = new Map();
  for (const f of report.testResults) {
    const file = f.name.split("/test/").pop();
    for (const t of f.assertionResults) out.set(`${file}\u0000${t.fullName}`, { status: t.status, message: ((t.failureMessages || [""])[0] || "").replace(/\s+/g, " ") });
  }
  return out;
};

// Request ids and hex tokens differ run to run; the first failure is compared without them.
const norm = (m) => m.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>").replace(/\b[0-9a-f]{16,}\b/g, "<hex>").slice(0, 160);

/** Every test whose status differs, or that fails in both with a different first failure, with the hub-side failure text. */
export function diffReports(flagOff, hub) {
  const a = flat(flagOff);
  const b = flat(hub);
  const out = [];
  for (const [key, off] of a) {
    const on = b.get(key);
    const reasonChanged = on && on.status === "failed" && off.status === "failed" && norm(on.message) !== norm(off.message);
    if (on && (on.status !== off.status || reasonChanged)) { const [file, test] = key.split("\u0000"); out.push({ file, test, flagOff: off.status, hub: on.status, message: on.message, flagOffMessage: off.message }); }
  }
  return out;
}

/** Diffs the triage does not name (or names with another assertion), and triage entries that no longer differ. */
export function checkTriage(diffs, triage) {
  const key = (e) => `${e.file}\u0000${e.test}`;
  const entries = new Map(triage.tests.map((e) => [key(e), e]));
  // A named test whose first failure varies run to run is exempt only while both modes still fail at the offline guard; a different reason is a difference.
  const GUARD = "Error: offline guard:";
  const isVolatile = (x) => (triage.volatile || []).some((v) => x.file === v.file && x.test === v.test);
  const unclassified = diffs.filter((d) => {
    if (d.flagOff === "failed" && d.hub === "failed" && isVolatile(d) && d.message.startsWith(GUARD) && (d.flagOffMessage || "").startsWith(GUARD)) return false;
    const e = entries.get(key(d));
    return !e || e.flagOff !== d.flagOff || e.hub !== d.hub || (d.hub === "failed" && !d.message.startsWith(e.assertion));
  });
  const live = new Set(diffs.map(key));
  const stale = triage.tests.filter((e) => !live.has(key(e)));
  return { unclassified, stale };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const diffs = diffReports(read("docs/delivery/offline-replay-evidence/vitest-report.json"), read("docs/delivery/offline-replay-evidence-hub/vitest-report.json"));
  const { unclassified, stale } = checkTriage(diffs, read("rig/hub-replay-triage.json"));
  console.log(JSON.stringify({ diffs: diffs.length, unclassified: unclassified.length, stale: stale.length }));
  process.exit(unclassified.length || stale.length ? 1 : 0);
}
