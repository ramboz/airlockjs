// Pure checker for docs/delivery/acceptance-map.md (slice 071-55). Takes text and
// small accessors so the mutant probe can run it on in-memory variants.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { computeBindings, EVIDENCE, EVIDENCE_DIR, readLedgers, sha256, verifyEvidenceFiles } from "./offline-evidence.js";

export const MAP = "docs/delivery/acceptance-map.md";
export const REVIEW = "docs/delivery/acceptance-review-071-55.md";
export const REVIEW_56 = "docs/delivery/acceptance-review-071-56.md";
export const DECISION = "docs/decisions/owner-decision-offline-chromium.md";
export const DECISION_SHA = "0f2de15b9f4822c3627ecdbd90f993ad97b39de5a59294e3d83b185f9350888f";
export const REVIEW_60 = "docs/delivery/acceptance-review-071-60.md";
export const REVIEW_61 = "docs/delivery/acceptance-review-071-61.md";
export const REVIEW_62 = "docs/delivery/acceptance-review-071-62.md";
export const REVIEW_63 = "docs/delivery/acceptance-review-071-63.md";
export const REVIEW_64 = "docs/delivery/acceptance-review-071-64.md";
export const REVIEW_65 = "docs/delivery/acceptance-review-071-65.md";
export const REVIEW_66 = "docs/delivery/acceptance-review-071-66.md";
export const REVIEW_71 = "docs/delivery/acceptance-review-071-71.md";
export const REVIEW_72 = "docs/delivery/acceptance-review-071-72.md";
export const REVIEW_74 = "docs/delivery/acceptance-review-071-74.md";
export const EVIDENCE_SLICES = new Set(["071-56", "071-57", "071-60", "071-61", "071-62", "071-63", "071-64", "071-65", "071-66", "071-71", "071-72", "071-74", "071-84", "071-85", "071-86", "071-87", "071-100", "071-97", "071-98", "071-110", "071-104", "071-83", "071-90", "071-93", "071-94", "071-95", "071-99", "071-103", "071-102", "071-101", "071-105", "071-118", "071-119", "071-114", "071-113", "071-115", "071-116", "071-117", "071-120", "071-121", "071-122", "071-123", "072-03"]);
export const REVIEW_84 = "docs/delivery/acceptance-review-071-84.md";
export const REVIEW_85 = "docs/delivery/acceptance-review-071-85.md";
export const REVIEW_86 = "docs/delivery/acceptance-review-071-86.md";
export const REVIEW_87 = "docs/delivery/acceptance-review-071-87.md";
export const REVIEW_99 = "docs/delivery/acceptance-review-071-99.md";
export const REVIEW_100 = "docs/delivery/acceptance-review-071-100.md";
export const REVIEW_97 = "docs/delivery/acceptance-review-071-97.md";
export const REVIEW_98 = "docs/delivery/acceptance-review-071-98.md";
export const REVIEW_104 = "docs/delivery/acceptance-review-071-104.md";
export const REVIEW_105 = "docs/delivery/acceptance-review-071-105.md";
export const REVIEW_118 = "docs/delivery/acceptance-review-071-118.md";
export const REVIEW_119 = "docs/delivery/acceptance-review-071-119.md";
export const REVIEW_113 = "docs/delivery/acceptance-review-071-113.md";
export const REVIEW_115 = "docs/delivery/acceptance-review-071-115.md";
export const REVIEW_114 = "docs/delivery/acceptance-review-071-114.md";
export const REVIEW_116 = "docs/delivery/acceptance-review-071-116.md";
export const REVIEW_117 = "docs/delivery/acceptance-review-071-117.md";
export const REVIEW_120 = "docs/delivery/acceptance-review-071-120.md";
export const REVIEW_121 = "docs/delivery/acceptance-review-071-121.md";
export const REVIEW_122 = "docs/delivery/acceptance-review-071-122.md";
export const REVIEW_123 = "docs/delivery/acceptance-review-071-123.md";
export const REVIEW_072_03 = "docs/delivery/acceptance-review-072-03.md";
export const REVIEW_110 = "docs/delivery/acceptance-review-071-110.md";
export const REVIEW_102 = "docs/delivery/acceptance-review-071-102.md";
export const REVIEW_103 = "docs/delivery/acceptance-review-071-103.md";
export const REVIEW_101 = "docs/delivery/acceptance-review-071-101.md";
export const REVIEW_90 = "docs/delivery/acceptance-review-071-90.md";
export const REVIEW_83 = "docs/delivery/acceptance-review-071-83.md";
export const REVIEW_93 = "docs/delivery/acceptance-review-071-93.md";
export const REVIEW_94 = "docs/delivery/acceptance-review-071-94.md";
export const REVIEW_95 = "docs/delivery/acceptance-review-071-95.md";
// The 84 rows 071-55 left `unanchored`; 071-56 must settle each one.
export const FORMER_UNANCHORED = ["SR-03.1", "SR-03.2", "SR-03.3", "SR-03.4", "SR-05.1", "SR-05.2", "SR-05.3", "SR-05.4", "SR-05.5", "SR-05.6", "SR-05.7", "SR-05.8", "SR-05.9", "SR-05.10", "SR-05.11", "SR-05.12", "SR-05.13", "SR-05.14", "SR-05.15", "SR-05.16", "SR-05.17", "SR-05.18", "SR-05.19", "SR-05.20", "SR-05.21", "SR-05.22", "SR-05.23", "SR-05.24", "SR-05.25", "SR-05.26", "SR-05.27", "SR-06", "SR-07", "SR-08.1", "SR-08.2", "SR-08.3", "SR-09.1", "SR-09.2", "SR-09.3", "SR-09.4", "SR-09.5", "SR-09.6", "SR-13", "SR-25.3", "SR-25.7", "SR-26.1", "SR-26.2", "SR-26.3", "SR-26.4", "SR-26.5", "SR-26.6", "SR-26.7", "SR-26.8", "SR-29.1", "SR-29.2", "SR-29.3", "SR-29.4", "SR-29.5", "SR-29.6", "SR-29.7", "SR-30.2", "SR-30.3", "SR-41.5", "SR-41.7", "E-05", "E-06.1", "E-06.2", "E-07", "E-35", "E-37", "S-08.1", "S-08.2", "S-09", "S-12.1", "S-12.2", "S-12.3", "S-12.4", "S-13", "S-15.1", "S-15.2", "S-15.3", "S-16.1", "S-16.2", "S-17"];
const SPEC_DIR = "docs/specs/071-alloy-full-parity-completion";


export const PIN = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";
export const CAVEAT = "release closeout blockers 3 and 4 remain open";
export const OPEN_CATEGORIES = [
  "live-only", "media", "push", "conversation", "streaming",
  "no-evidence", "partial", "unanchored", "residual",
  "differential", "synthetic", "no-replay-assertion", "asserted-in-superseded-evidence",
];
export const LIVE_ONLY = ["SR-38", "SR-39", "SR-40"];
export const DIFFERENTIAL_ITEMS = ["CMD-04", "CMD-10", "CMD-11", "CMD-12", "WIRE-02", "PERS-01", "LIFE-01", "LAUNCH-01"];
const FAMILY_ITEMS = ["MED-01", "PUSH-01", "CONV-01", "STRM-01"];

const RETIRED = [
  "SR-04", "SR-09", "SR-16", "SR-19", "SR-21", "SR-22", "SR-23", "SR-24", "SR-25", "SR-26", "SR-29", "SR-31",
  "E-04", "E-17", "E-27", "E-36", "S-04", "S-08", "S-12", "S-15", "S-16", "S-19",
  "S-04.2", "E-23", "E-24", "E-08", "E-09", "E-38", "S-11",
  "SR-30", "SR-34", "E-06", "SR-28", "SR-32", "SR-33", "E-40", "E-19",
  "SR-02", "SR-05", "SR-10", "SR-11", "SR-12", "SR-14", "SR-27", "SR-03", "SR-08", "E-31", "SR-17", "E-28",
];

const range = (p, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${p}.${a + i}`);
export const FAMILY = [
  "SR-15", ...range("SR-15", 1, 2), ...range("SR-16", 1, 26), ...range("SR-17", 1, 28), "SR-18",
  ...range("SR-19", 1, 3), "SR-20", ...range("SR-24", 1, 2), ...range("SR-32", 1, 4), ...range("SR-33", 1, 3),
  ...range("SR-34", 1, 3), "E-22", "E-25", "E-26", ...range("E-27", 1, 5), ...range("E-28", 1, 5), "E-29", "E-30",
  "E-31.1", "E-31.2", "E-32", "E-06.5", "E-06.7", "E-06.8", "E-06.10", "S-10", "S-20", "S-21",
  "S-12.1", "S-12.2", "S-12.3",
];
// Keyword hits that name datastreamId, unsubscribe, beacons or ordinary words, not the families.
export const KEYWORD_FALSE_POSITIVES = ["E-05", "E-06.1", "E-06.2", "E-39", "S-12.4", "SR-03.2", "SR-06", "SR-25.3", "SR-25.7"];
const KEYWORD = /streamingMedia|pushNotifications|BrandConcierge|conversation|onStreamResponse|stickyConversationSession|streamTimeout|vapid|push|media|stream/i;

const ID_RE = /^(?:SR|E|S)-\d+(?:\.\d+)?$/;

export function parseRegister(text) {
  const defined = new Map();
  const rows = new Map();
  const items = new Set();
  for (const line of text.split("\n")) {
    const im = line.match(/^- ([A-Z]+-\d\d): /);
    if (im) items.add(im[1]);
    const m = line.match(/^\|\s*((?:SR|E|S)-\d+(?:\.\d+)?)\s*\|(.*)$/);
    if (!m || defined.has(m[1])) continue;
    defined.set(m[1], m[2]);
    rows.set(m[1], m[2].split("|").map((c) => c.trim()));
  }
  const owner = new Map();
  for (const [id, cells] of rows) {
    const o = cells.find((c) => items.has(c));
    if (o) owner.set(id, o);
  }
  const ownerOf = (id) => owner.get(id) ?? owner.get(id.replace(/\.\d+$/, "")) ?? null;
  const active = [...defined.keys()].filter((i) => !RETIRED.includes(i));
  return { defined, rows, active, ownerOf };
}

export function parseMap(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim().replace(/^`|`$/g, ""));
    if (cells.length >= 8 && ID_RE.test(cells[0])) {
      const [id, disposition, category, slice, file, name, commit, note] = cells;
      rows.push({ id, disposition, category, slice, file, name, commit, note });
    }
  }
  return rows;
}

export function parseReview(text) {
  const verdicts = new Map();
  for (const line of text.split("\n")) {
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.length >= 2 && ID_RE.test(cells[0]) && /^(PASS|FAIL)$/.test(cells[1])) {
      verdicts.set(cells[0], [...(verdicts.get(cells[0]) ?? []), cells[1]]);
    }
  }
  return verdicts;
}

// Per-ID verdict entries across named review files. The header block is the first 10 lines of a
// file; DRAFT (case-insensitive) and "Review date:" are read from it only. A DRAFT file counts as a PASS or superseding review only for a row whose map cell is exactly
// PENDING-REVIEW-COMMIT, not once it holds a SHA. A FAIL stands unless a PASS for the
// same ID, in a strictly later review file (later date, or the same date and a higher slice number),
// names that file's exact stem ("supersedes acceptance-review-071-NN"). A FAIL then PASS in one file is still a FAIL.
export function reviewEntries(files) {
  const entries = new Map();
  for (const f of files) {
    const lines = f.text.split("\n");
    const header = lines.slice(0, 10).join("\n");
    const draft = /\bDRAFT\b/i.test(header);
    const date = /^(?:>\s*)?Review date:\s*(\d{4}-\d{2}-\d{2})/m.exec(header)?.[1] ?? null;
    for (const line of lines) {
      const cells = line.split("|").slice(1, -1).map((c) => c.trim());
      if (cells.length >= 2 && ID_RE.test(cells[0]) && /^(PASS|FAIL)$/.test(cells[1])) {
        entries.set(cells[0], [...(entries.get(cells[0]) ?? []), { file: f.name, verdict: cells[1], draft, date, line }]);
      }
    }
  }
  return entries;
}

export function reviewProblem(list, pending = false) {
  const stem = (n) => n.replace(/^.*\//, "").replace(/\.md$/, "");
  // A draft review's PASS counts only while the map cell is still PENDING-REVIEW-COMMIT.
  const passes = list.filter((e) => e.verdict === "PASS" && (pending || !e.draft));
  if (!passes.length) return "has no non-draft PASS review line";
  for (const f of list.filter((e) => e.verdict === "FAIL")) {
    const num = (n) => Number(/-(\d+)$/.exec(stem(n))?.[1] ?? -1);
    const later = (p) => p.date > f.date || (p.date === f.date && num(p.file) > num(f.file));
    const names = (p) => new RegExp(`supersedes ${esc(stem(f.file))}(?![\\w-])`).test(p.line);
    const ok = passes.some((p) => p.file !== f.file && p.date && f.date && later(p) && names(p));
    if (!ok) return `has an unsuperseded FAIL in ${stem(f.file)}`;
  }
  return null;
}

// True when the named title lies lexically inside a describe.skip/skipIf/runIf/todo block
// (block end = the next line closing at the describe's own indentation).
export function gatedAt(text, name) {
  const call = new RegExp(`\\b(?:it|test)(?:\\.\\w+)*\\(\\s*(["'\`])${esc(name)}\\1`, "g");
  const ats = [...text.matchAll(call)].map((m) => m.index);
  if (!ats.length) return false;
  const re = /^([ \t]*)describe\.(?:skip|skipIf|runIf|todo)\(/gm;
  let m;
  while ((m = re.exec(text))) {
    const end = new RegExp(`^${m[1]}\\}\\);`, "m").exec(text.slice(m.index + m[0].length));
    const stop = end ? m.index + m[0].length + end.index : text.length;
    if (ats.some((at) => at > m.index && at < stop)) return true;
  }
  return false;
}

// Text of the it()/test() body for the exact title, up to the call's closing line at the same indentation.
export function testBody(text, name) {
  const call = new RegExp(`^([ \\t]*)(?:it|test)(?:\\.\\w+)*\\(\\s*(["'\`])${esc(name)}\\2`, "m");
  const m = call.exec(text);
  if (!m) return null;
  const rest = text.slice(m.index);
  const end = new RegExp(`^${m[1]}\\}[^\\n]*\\);`, "m").exec(rest.slice(m[0].length));
  return rest.slice(0, end ? m[0].length + end.index : rest.length);
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ctx: { register, map, status, review, specMd, readFile(rel), exists(rel), covers(sha, slice) -> true|false|null }
export function checkAcceptance(ctx) {
  const err = { "R55-1": [], "R55-2": [], "R55-3": [], "R55-4": [], "R55-5": [], "R55-6": [], "R55-7": [], "R55-8": [], "R56-1": [], "R56-2": [], "R56-6": [] };
  const notes = [];
  const reg = parseRegister(ctx.register);
  const rows = parseMap(ctx.map);
  const activeSet = new Set(reg.active);
  const count = (p) => reg.active.filter((i) => i.startsWith(`${p}-`)).length;

  // R55-1: derived active set and exactly-once coverage.
  const stats = [reg.defined.size, RETIRED.length, reg.active.length, count("SR"), count("E"), count("S")];
  if (stats.join() !== "353,49,304,206,66,32") err["R55-1"].push(`register tally ${stats.join("/")} != 353/49/304/206/66/32`);
  const seen = new Map();
  for (const r of rows) seen.set(r.id, (seen.get(r.id) ?? 0) + 1);
  for (const id of reg.active) if (seen.get(id) !== 1) err["R55-1"].push(`${id} appears ${seen.get(id) ?? 0} times`);
  for (const id of seen.keys()) if (!activeSet.has(id) && !RETIRED.includes(id)) err["R55-1"].push(`${id} is not an active ID`);
  // R55-2
  for (const id of seen.keys()) if (RETIRED.includes(id)) err["R55-2"].push(`${id} is retired`);

  const byIdAll = new Map(rows.map((r) => [r.id, r]));
  const gatedAtRow = (c, r) => { try { return r.file && gatedAt(c.readFile(r.file), r.name); } catch { return false; } };
  const accepted = rows.filter((r) => r.disposition === "accepted");
  const open = rows.filter((r) => r.disposition === "open");
  const descoped = rows.filter((r) => r.disposition === "de-scoped");
  for (const r of rows) if (!["accepted", "open", "de-scoped"].includes(r.disposition)) err["R55-7"].push(`${r.id} disposition ${r.disposition}`);

  // R55-3 / R55-4 / R55-7 per accepted row.
  const reviews = reviewEntries(ctx.reviewFiles ?? [{ name: "review", text: ctx.review ?? "" }]);
  for (const r of accepted) {
    const bad = (k, m) => err[k].push(`${r.id}: ${m}`);
    const fileOk = /^test\/[^/]+\.test\.js$/.test(r.file) && ctx.exists(r.file);
    if (!fileOk) bad("R55-3", `test file ${r.file} missing or outside the vitest include set`);
    let testText = "";
    if (fileOk) {
      testText = ctx.readFile(r.file);
      const titled = new RegExp(`(?<![.\\w])(?:it|test)\\(\\s*(["'\`])${esc(r.name)}\\1`).test(testText);
      if (/synthetic/i.test(r.name)) bad("R55-3", `test "${r.name}" is labelled SYNTHETIC and cannot accept a row`);
      if (!r.name || !titled) bad("R55-3", `test name "${r.name}" not a plain it/test title in ${r.file}`);
      if (r.name && gatedAt(testText, r.name)) {
        const ev = (ctx.evidence?.tests ?? []).find((t) => t.file === r.file && t.title === r.name);
        const ok = ev && ev.status === "passed" && ev.nonFixtureRequests === 0 && ev.syntheticFulfils === 0;
        if (!ok) bad("R55-3", `test "${r.name}" sits inside a skipped or gated describe in ${r.file} with no passed, executed, fully offline evidence entry`);
      }
    }
    const sm = /^(071|072)-(\d\d\d?)$/.exec(r.slice);
    if (!sm) bad("R55-4", `slice ${r.slice} is not a 071 or 072 slice`);
    else {
      const dir = sm[1] === "072" ? "docs/specs/072-eds-target-demo" : "docs/specs/071-alloy-full-parity-completion";
      const sliceFile = ctx.sliceFile?.(sm[2], sm[1]);
      const fm = sliceFile ? /^---\n([\s\S]*?)\n---/.exec(ctx.readFile(sliceFile))?.[1] ?? "" : "";
      const deferred = EVIDENCE_SLICES.has(r.slice) && !/^status:\s*done\s*$/m.test(fm);
      if (deferred) notes.push(`${r.id}: ${r.slice} done-flip and Jig-Review commit deferred to the coordinator`);
      else if (!/^status:\s*done\s*$/m.test(fm)) bad("R55-4", `${r.slice} slice file is not status: done`);
      if (!deferred && sm[1] === "071" && !new RegExp(`^- \\[${esc(r.slice)} [^\\n]*— DONE\\s*$`, "m").test(ctx.specMd)) bad("R55-4", `${r.slice} row in ${dir}/spec.md is not DONE`);
      if (deferred) { /* review commit is stamped when the coordinator closes the slice */ }
      else if (!/^[0-9a-f]{7,40}$/.test(r.commit)) bad("R55-4", `review commit ${r.commit} is not a sha`);
      else {
        const c = ctx.covers(r.commit, r.slice);
        if (c === false) bad("R55-4", `commit ${r.commit} has no Jig-Review: pass covering ${r.slice}`);
        if (c === null) notes.push(`review-commit check skipped for ${r.id}: git object ${r.commit} not present`);
      }
    }
    // R55-7 anchor provenance.
    const [a, assertion] = r.note.split("; assert: ");
    if (EVIDENCE_SLICES.has(r.slice)) {
      const body = testText ? testBody(testText, r.name) : null;
      if (!assertion || !body || !body.includes(assertion)) bad("R56-6", `assertion anchor "${assertion}" is not inside the it() body of "${r.name}"`);
      else {
        // The test must itself say which row the anchored assertion is for: the ID within two lines of the anchor.
        const lines = body.split("\n");
        const at = lines.findIndex((l) => l.includes(assertion));
        const idRe = new RegExp(`(?<![\\w.-])${esc(r.id)}(?![\\w-]|\\.\\d)`);
        if (!lines.slice(Math.max(0, at - 2), at + 3).some((l) => idRe.test(l))) bad("R56-6", `${r.id} is not cited within two lines of its anchor in "${r.name}"`);
      }
    }
    if (!a || !a.startsWith("test/fixtures/adobe-capture/") || /synthetic|PENDING-RERECORD/i.test(a) || !ctx.exists(a)) bad("R55-7", `anchor "${a}" is not a committed capture fixture`);
    else {
      let j = null;
      try { j = JSON.parse(ctx.readFile(a)); } catch { /* handled below */ }
      const loads = j?.capture?.alloy_loads;
      if (!Array.isArray(loads) || !loads.length || !loads.every((l) => l.sha256 === PIN)) bad("R55-7", `anchor ${a} capture.alloy_loads is empty or not the pin`);
      if (testText && !testText.includes(path.basename(a, ".json"))) bad("R55-7", `${r.file} does not reference ${path.basename(a)}`);
    }
    if (r.category !== "-") bad("R55-7", `accepted row category ${r.category} must be -`);
    const own = reg.ownerOf(r.id);
    // 071-112 (OD-3 = b): a differential-owned row counts only on the 071-56 replay conditions.
    if (DIFFERENTIAL_ITEMS.includes(own)) {
      const ev = (ctx.evidence?.tests ?? []).find((t) => t.file === r.file && t.title === r.name);
      if (!EVIDENCE_SLICES.has(r.slice)) bad("R55-7", `differential item ${own}: slice ${r.slice} is not an offline-replay evidence slice`);
      if (ctx.evidence?.alloyBundleSha256 !== PIN) bad("R55-7", `differential item ${own}: evidence does not bind the pinned stock bundle`);
      if (!ev || ev.status !== "passed" || ev.nonFixtureRequests !== 0 || ev.syntheticFulfils !== 0) bad("R55-7", `differential item ${own}: no passed executed evidence entry with zero outbound and no synthetic response`);
    }
    // R55-8
    const v = reviews.get(r.id) ?? [];
    const problem = reviewProblem(v, r.commit === "PENDING-REVIEW-COMMIT");
    if (problem) err["R55-8"].push(`${r.id} ${problem}`);
  }
  if (!ctx.map.includes("acceptance-review-071-56.md")) err["R55-8"].push("map header does not cite acceptance-review-071-56.md");
  if (!ctx.map.includes("acceptance-review-071-60.md")) err["R55-8"].push("map header does not cite acceptance-review-071-60.md");
  if (!ctx.map.includes("acceptance-review-071-61.md")) err["R55-8"].push("map header does not cite acceptance-review-071-61.md");
  if (!ctx.map.includes("acceptance-review-071-62.md")) err["R55-8"].push("map header does not cite acceptance-review-071-62.md");
  if (!ctx.map.includes("acceptance-review-071-63.md")) err["R55-8"].push("map header does not cite acceptance-review-071-63.md");
  if (!ctx.map.includes("acceptance-review-071-64.md")) err["R55-8"].push("map header does not cite acceptance-review-071-64.md");
  if (!ctx.map.includes("acceptance-review-071-65.md")) err["R55-8"].push("map header does not cite acceptance-review-071-65.md");
  if (!ctx.map.includes("acceptance-review-071-66.md")) err["R55-8"].push("map header does not cite acceptance-review-071-66.md");
  if (!ctx.map.includes("acceptance-review-071-55.md")) err["R55-8"].push("map header does not cite acceptance-review-071-55.md");

  for (const r of [...open, ...descoped]) {
    if (!OPEN_CATEGORIES.includes(r.category)) err["R55-7"].push(`${r.id}: open category "${r.category}" not in the closed set`);
    if (!r.note || r.note === "-") err["R55-7"].push(`${r.id}: open row has no reason`);
  }

  // R56-1: decision record verified by hash.
  if (ctx.decisionSha !== DECISION_SHA) err["R56-1"].push(`${DECISION} sha256 ${ctx.decisionSha} != ${DECISION_SHA}`);
  // R56-2: the executed-evidence file is fresh, offline, and backs every evidence-slice row.
  const backed = rows.filter((r) => r.disposition === "accepted" && (EVIDENCE_SLICES.has(r.slice) || gatedAtRow(ctx, r)));
  if (backed.length) {
    if (!ctx.evidence) err["R56-2"].push("no offline-replay evidence file");
    for (const e of ctx.evidenceErrors ?? []) err["R56-2"].push(e);
    for (const r of backed) {
      const ev = (ctx.evidence?.tests ?? []).find((t) => t.file === r.file && t.title === r.name);
      if (!ev || ev.status !== "passed") err["R56-2"].push(`${r.id}: no passed executed evidence entry for ${r.file} "${r.name}"`);
      else if (ev.nonFixtureRequests !== 0 || ev.syntheticFulfils !== 0) err["R56-2"].push(`${r.id}: evidence entry saw non-fixture traffic`);
    }
  }
  // R56-3: every former-unanchored row is settled: accepted with evidence, or open in a real category with a reason.
  for (const id of FORMER_UNANCHORED) {
    const r = byIdAll.get(id);
    if (!r) err["R56-1"].push(`${id}: former unanchored row missing from the map`);
    else if (r.disposition !== "accepted" && r.category === "unanchored") err["R56-1"].push(`${id}: still unanchored`);
  }

  // R55-5: forced-open set, its sub-assertions, and the open rows.
  const forced = new Set([...LIVE_ONLY, ...FAMILY]);
  // ADR-0072: the de-scoped set is exactly the 105 forced rows, no more.
  if (forced.size !== 105) err["R55-5"].push(`forced set size ${forced.size}, expected 105`);
  for (const r of descoped) if (!forced.has(r.id)) err["R55-5"].push(`${r.id} is de-scoped but not in the ADR-0072 set`);
  if (FAMILY.length !== 102 || new Set(FAMILY).size !== 102) err["R55-5"].push(`family set size ${new Set(FAMILY).size}, expected 102`);
  for (const id of forced) if (!activeSet.has(id)) err["R55-5"].push(`${id} in the forced set is not active`);
  const mixed = new Set(["E-06.5", "E-06.7", "E-06.8", "E-06.10", "S-12.1", "S-12.2", "S-12.3"]);
  for (const id of reg.active) {
    if (FAMILY_ITEMS.includes(reg.ownerOf(id)) && !FAMILY.includes(id)) err["R55-5"].push(`${id} is owned by ${reg.ownerOf(id)} but not in the family set`);
    if (!FAMILY.includes(id) && !KEYWORD_FALSE_POSITIVES.includes(id) && KEYWORD.test(reg.defined.get(id) ?? "")) err["R55-5"].push(`${id} matches the family keyword scan but is neither listed nor a reviewed false positive`);
  }
  for (const id of FAMILY) if (!mixed.has(id) && activeSet.has(id) && !FAMILY_ITEMS.includes(reg.ownerOf(id))) err["R55-5"].push(`${id} listed but its owner ${reg.ownerOf(id)} is not a family item`);
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of forced) {
    const r = byId.get(id);
    if (!r) continue;
    if (r.disposition !== "de-scoped") err["R55-5"].push(`${id} must be de-scoped (ADR-0072), is ${r.disposition}`);
    if (LIVE_ONLY.includes(id) && r.category !== "live-only") err["R55-5"].push(`${id} category must be live-only`);
  }

  // R55-6: counts and the qualified caveat.
  const n = accepted.length;
  const grab = (text, re) => { const m = re.exec(text); return m ? Number(m[1]) : null; };
  const regAll = [...ctx.register.matchAll(/\*\*Accepted on head evidence: (\d+) of 304\*\*/g)].map((m) => Number(m[1]));
  const regN = regAll.length >= 2 && regAll.every((v) => v === n) ? n : (regAll.find((v) => v !== n) ?? null);
  const statusLast = grab(ctx.status, /Last update:[^\n]*?(\d+) of 304 accepted on head evidence/);
  const mapN = grab(ctx.map, /Accepted on head evidence: (\d+) of 304/);
  const mapOpen = grab(ctx.map, /Open: (\d+) of 304/);
  const statusM = /\|\s*(\d+)% \((\d+) of 304\)/.exec(ctx.status);
  if (regN !== n) err["R55-6"].push(`register bold counts ${regAll.join("/")} (need at least two, each ${n})`);
  if (statusLast !== n) err["R55-6"].push(`status.md Last update says ${statusLast}, map accepts ${n}`);
  if (mapN !== n) err["R55-6"].push(`map tally says ${mapN}, rows accept ${n}`);
  if (mapOpen !== open.length) err["R55-6"].push(`map open tally ${mapOpen}, rows ${open.length}`);
  if (n + open.length + descoped.length !== 304) err["R55-6"].push(`accepted + open + de-scoped = ${n + open.length + descoped.length}, total is 304`);
  // ADR-0072 denominator rule: in scope = 304 - de-scoped.
  const inScope = 304 - descoped.length;
  const mapDescoped = grab(ctx.map, /De-scoped: (\d+) of 304/);
  const mapInScope = /In scope: (\d+) of (\d+)/.exec(ctx.map);
  if (mapDescoped !== descoped.length) err["R55-6"].push(`map de-scoped tally ${mapDescoped}, rows ${descoped.length}`);
  if (!mapInScope || Number(mapInScope[1]) !== n || Number(mapInScope[2]) !== inScope) err["R55-6"].push(`map in-scope tally ${mapInScope?.[0]}, expected "In scope: ${n} of ${inScope}"`);
  for (const [where, text] of [["register", ctx.register], ["status.md", ctx.status], ["map", ctx.map], ["spec.md", ctx.specMd]]) {
    if (!text.includes("ADR-0072") && !text.includes("adr-0072")) err["R55-6"].push(`${where} does not cite ADR-0072`);
    if (!text.includes(`${n} of ${inScope} in scope`) && where !== "map") err["R55-6"].push(`${where} lacks "${n} of ${inScope} in scope"`);
  }
  if (!statusM || Number(statusM[2]) !== n) err["R55-6"].push(`status.md Track 2 says ${statusM?.[2]}, map accepts ${n}`);
  else if (Number(statusM[1]) !== Math.floor((n / 304) * 100)) err["R55-6"].push(`status.md percent ${statusM[1]} != floor(${n}/304)`);
  const spec55 = /^- \[071-55[^\n]*$/m.exec(ctx.specMd)?.[0] ?? "";
  for (const [where, text] of [["register", ctx.register], ["status.md", ctx.status], ["map", ctx.map]]) {
    if (!text.includes(CAVEAT)) err["R55-6"].push(`${where} lacks the caveat "${CAVEAT}"`);
  }
  if (!spec55.includes(CAVEAT)) err["R55-6"].push("spec.md 071-55 row lacks the caveat");
  const spec56 = /^- \[071-56[^\n]*$/m.exec(ctx.specMd)?.[0] ?? "";
  if (!spec56.includes(`${n} of 304`)) err["R55-6"].push(`spec.md 071-56 row lacks "${n} of 304"`);
  if (!spec55.includes(`${n} of 304`)) err["R55-6"].push(`spec.md 071-55 row lacks "${n} of 304"`);
  const readme55 = /^\|[^\n]*071-55 [^\n]*$/m.exec(ctx.readme ?? "")?.[0] ?? "";
  if (!readme55.includes(CAVEAT) || !readme55.includes(`${n} of 304`)) err["R55-6"].push(`specs README 071-55 row lacks "${n} of 304" or the caveat`);
  return { err, notes, accepted: n, open: open.length, descoped: descoped.length };
}

export function diskCtx(root) {
  const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
  return {
    register: read("docs/delivery/gap-register.md"),
    map: read(MAP),
    status: read("docs/delivery/status.md"),
    reviewFiles: [REVIEW_072_03, REVIEW, REVIEW_56, REVIEW_60, REVIEW_61, REVIEW_62, REVIEW_63, REVIEW_64, REVIEW_65, REVIEW_66, REVIEW_71, REVIEW_72, REVIEW_74, REVIEW_83, REVIEW_84, REVIEW_85, REVIEW_86, REVIEW_87, REVIEW_100, REVIEW_104, REVIEW_97, REVIEW_98, REVIEW_90, REVIEW_93, REVIEW_94, REVIEW_95, REVIEW_110, REVIEW_99, REVIEW_103, REVIEW_102, REVIEW_101, REVIEW_105, REVIEW_118, REVIEW_119, REVIEW_114, REVIEW_113, REVIEW_115, REVIEW_116, REVIEW_117, REVIEW_120, REVIEW_121, REVIEW_122, REVIEW_123].filter((f) => f === REVIEW || fs.existsSync(path.join(root, f))).map((f) => ({ name: f, text: read(f) })),
    decisionSha: fs.existsSync(path.join(root, DECISION)) ? sha256(fs.readFileSync(path.join(root, DECISION))) : null,
    evidence: fs.existsSync(path.join(root, EVIDENCE)) ? JSON.parse(read(EVIDENCE)) : null,
    evidenceErrors: evidenceErrors(root),
    specMd: read(`${SPEC_DIR}/spec.md`),
    readme: read("docs/specs/README.md"),
    readFile: read,
    exists: (p) => fs.existsSync(path.join(root, p)),
    sliceFile: (nn, series = "071") => { const dir = series === "072" ? "docs/specs/072-eds-target-demo" : SPEC_DIR; return fs.readdirSync(path.join(root, dir)).filter((f) => f.startsWith(`slice-${nn}-`)).map((f) => `${dir}/${f}`)[0]; },
    covers(sha, slice) {
      const r = spawnSync("git", ["log", "-1", "--format=%B", sha], { cwd: root, encoding: "utf8" });
      if (r.status !== 0) return null;
      return r.stdout.split("\n").some((l) => /^Jig-Review: pass /.test(l) && new RegExp(`covers:[^\\s]*\\b${slice}\\b`).test(l));
    },
  };
}

// Staleness: recompute every binding recorded in the evidence file and check the ledgers of the files it backs.
export function evidenceErrors(root) {
  const f = path.join(root, EVIDENCE);
  if (!fs.existsSync(f)) return [];
  const ev = JSON.parse(fs.readFileSync(f, "utf8"));
  // Evidence only has to be current while an accepted row rests on it.
  if (!parseMap(fs.readFileSync(path.join(root, MAP), "utf8")).some((r) => r.disposition === "accepted")) return [];
  const errs = [];
  const now = computeBindings(root, Object.keys(ev.bindings.testFiles));
  for (const [file, h] of Object.entries(ev.bindings.testFiles)) if (now.testFiles[file] !== h) errs.push(`evidence stale: ${file} hash changed`);
  for (const k of ["fixturesSha256", "guardSha256", "productSha256"]) if (now[k] !== ev.bindings[k]) errs.push(`evidence stale: ${k} changed`);
  const t = spawnSync("git", ["cat-file", "-t", ev.tree], { cwd: root, encoding: "utf8" });
  if (t.stdout.trim() !== "tree") errs.push(`evidence tree ${ev.tree} is not a git tree`);
  if (ev.vitestExit === undefined) errs.push("evidence lacks vitestExit");
  errs.push(...verifyEvidenceFiles(root, ev));
  const acceptedRows = parseMap(fs.readFileSync(path.join(root, MAP), "utf8")).filter((r) => r.disposition === "accepted");
  const backing = new Set(acceptedRows.map((r) => path.basename(r.file)));
  for (const base of backing) {
    const led = readLedgers(path.join(root, EVIDENCE_DIR))[base];
    if (!led) { errs.push(`no guard ledger for ${base}`); continue; }
    errs.push(...ledgerErrors(led, acceptedRows.filter((r) => path.basename(r.file) === base).map((r) => r.name), base));
  }
  return errs;
}

/** A file backing an accepted row: the accepted tests' own entries and the file's "<hook>" entry must have no violations. Other tests in the file may use synthetic fulfils and stay unaccepted. */
export function ledgerErrors(led, titles, base) {
  const dirty = (v) => v.total !== 0 || v.fulfils.synthetic !== 0;
  const errs = [];
  for (const [name, v] of Object.entries(led)) {
    if ((titles.some((t) => name.endsWith(t)) || name === "<hook>") && dirty(v)) errs.push(`${base} ledger: "${name}" saw non-fixture traffic`);
  }
  return errs;
}
