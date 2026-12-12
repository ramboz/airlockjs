// Mutant probe for the 071-55 acceptance-map check. Run: node probes/acceptance-map-mutants.mjs
// The baseline is the real map plus one valid accepted row; every mutant must produce errors.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkAcceptance, diskCtx, parseRegister, FAMILY, DIFFERENTIAL_ITEMS } from "../test/helpers/acceptance-map-check.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const real = diskCtx(root);
const reg = parseRegister(real.register);
const FILE = "test/adobe-069-03-martech.test.js";
const NAME = "(a) a full run never reads, writes or probes window.alloy, window.__alloyNS or the instance name";
const ANCHOR = "test/fixtures/adobe-capture/s10-base.json";
const GOOD = reg.active.find((i) => !FAMILY.includes(i) && !["SR-38", "SR-39", "SR-40"].includes(i) && !DIFFERENTIAL_ITEMS.includes(reg.ownerOf(i)));

const rowFor = (id, over = {}) => {
  const r = { disp: "accepted", cat: "-", slice: "071-54", file: FILE, name: NAME, commit: "86ea0f57", note: ANCHOR, ...over };
  return `| ${id} | ${r.disp} | ${r.cat} | ${r.slice} | ${r.file} | ${r.name} | ${r.commit} | ${r.note} |`;
};
const setRow = (map, id, line) => map.split("\n").map((l) => (l.startsWith(`| ${id} |`) ? line : l)).join("\n");
const countFix = (ctx, n) => ({
  ...ctx,
  map: ctx.map.replace(/Accepted on head evidence: \d+ of 304/g, `Accepted on head evidence: ${n} of 304`).replace(/Open: \d+ of 304/, `Open: ${304 - n} of 304`),
  register: ctx.register.replace(/\*\*Accepted on head evidence: \d+ of 304\*\*/g, `**Accepted on head evidence: ${n} of 304**`),
  status: ctx.status.replace(/\| \d+% \(\d+ of 304\)/, `| ${Math.floor((n / 304) * 100)}% (${n} of 304)`).replace(/\d+ of 304 accepted on head evidence/g, `${n} of 304 accepted on head evidence`),
  specMd: ctx.specMd.replace(/(- \[071-55[^\n]*?)\d+ of 304 accepted/, `$1${n} of 304 accepted`),
  readme: ctx.readme.replace(/(071-55 [^\n]*?)\d+ of 304 accepted/, `$1${n} of 304 accepted`),
});
const withAccepted = (ids, over = {}) => {
  let ctx = { ...real };
  for (const id of ids) ctx = { ...ctx, map: setRow(ctx.map, id, rowFor(id, over)) };
  ctx = countFix(ctx, ids.length);
  ctx.review = ids.map((id) => `| ${id} | PASS | ${ANCHOR} | ok |`).join("\n");
  return ctx;
};
const mutate = (ctx, f) => f({ ...ctx });
const base = withAccepted([GOOD]);
// Accept a forced/owned id on top of a valid baseline, with count and review kept consistent.
const accept = (id) => withAccepted([GOOD, id]);
const ownedBy = (item) => reg.active.find((i) => reg.ownerOf(i) === item && !FAMILY.includes(i));
const child = (parent) => reg.active.find((i) => i.startsWith(`${parent}.`));

const gatedFile = "test/adobe-b3-commands.test.js";
const gatedName = "createEventMergeId returns a UUID and getLibraryInfo reports the pinned build";
const mutants = {
  M1: () => accept("SR-38"),
  M1b: () => accept("SR-17.1"),
  M2: () => mutate(base, (c) => ({ ...c, map: c.map.split("\n").filter((l) => !l.startsWith("| SR-01 |")).join("\n") })),
  M2b: () => mutate(base, (c) => ({ ...c, map: `${c.map}\n| ${reg.active[5]} | open | no-evidence | - | - | - | - | dup |\n` })),
  M3: () => mutate(base, (c) => ({ ...c, map: `${c.map}\n| SR-16 | open | media | - | - | - | - | retired |\n` })),
  M4: () => withAccepted([GOOD], { file: "test/adobe-nope.test.js" }),
  M4b: () => withAccepted([GOOD], { name: "no such title" }),
  M5: () => withAccepted([GOOD], { slice: "071-55" }),
  M6: () => withAccepted([GOOD], { commit: "-" }),
  M7: () => mutate(base, (c) => ({ ...c, register: c.register.replace(/Accepted on head evidence: 1 of 304/, "Accepted on head evidence: 2 of 304") })),
  M7b: () => mutate(base, (c) => ({ ...c, register: c.register.replace(/(Accepted on head evidence: 1 of 304[\s\S]*?)Accepted on head evidence: 1 of 304/, "$1Accepted on head evidence: 2 of 304") })),
  M8: () => mutate(base, (c) => ({ ...c, status: c.status.replace("(1 of 304)", "(2 of 304)") })),
  M8b: () => mutate(base, (c) => ({ ...c, status: c.status.replace(/Last update: ([^\n]*?)1 of 304 accepted/, "Last update: $12 of 304 accepted") })),
  M8c: () => mutate(base, (c) => ({ ...c, status: c.status.replace(/\| 0% \(1 of 304\)/, "| 5% (1 of 304)") })),
  M9: () => mutate(base, (c) => ({ ...c, map: c.map.replace("Open: 303 of 304", "Open: 303 of 305") .replace(/\| ID \|/, "| ID |") + `\n| SR-99 | open | no-evidence | - | - | - | - | extra |\n` })),
  M10: () => withAccepted([GOOD], { note: "-" }),
  M11: () => accept(ownedBy("CMD-10") ?? "SR-07"),
  M11b: () => accept("SR-08.2"),
  M11c: () => accept("SR-09.1"),
  M12: () => mutate(base, (c) => ({ ...c, register: c.register.split("\n").filter((l) => !l.startsWith(`| ${GOOD} |`)).join("\n") })),
  M13: () => mutate(base, (c) => ({ ...c, review: "" })),
  M13b: () => mutate(base, (c) => ({ ...c, review: `${c.review}\n| ${GOOD} | FAIL | x | y |` })),
  M14: () => mutate(base, (c) => ({ ...c, map: c.map.replace("release closeout blockers 3 and 4 remain open", "") })),
  M14b: () => mutate(base, (c) => ({ ...c, map: c.map.replace(/open \| no-evidence/, "open | bogus") })),
  M15: () => withAccepted([GOOD], { note: "test/fixtures/adobe-capture/s4-PENDING-RERECORD.md" }),
  M16: () => withAccepted([GOOD], { note: "test/fixtures/adobe-capture/s12-owner.json" }),
  M16b: () => mutate(base, (c) => ({ ...c, readFile: (f) => (f === ANCHOR ? JSON.stringify({ capture: { alloy_loads: [{ sha256: "00" }] } }) : real.readFile(f)) })),
  M17: () => withAccepted([GOOD], { note: "test/fixtures/adobe-capture/s3-base.json" }),
  M18: () => mutate(base, (c) => ({ ...c, specMd: c.specMd.replace(/(- \[071-55[^\n]*?)1 of 304/, "$12 of 304") })),
  M19: () => mutate(base, (c) => ({ ...c, readme: c.readme.replace(/(071-55 [^\n]*?)1 of 304/, "$12 of 304") })),
  M20: () => withAccepted([GOOD], { file: gatedFile, name: gatedName }),
};

const b = checkAcceptance(base);
const baseErrs = Object.values(b.err).flat();
let bad = 0;
if (baseErrs.length) { console.log("BASELINE not clean:", baseErrs.slice(0, 5)); bad++; }
for (const [name, mk] of Object.entries(mutants)) {
  const n = Object.values(checkAcceptance(mk()).err).flat().length;
  console.log(`${name}: ${n ? "killed" : "SURVIVED"} (${n})`);
  if (!n) bad++;
}
process.exit(bad ? 1 : 0);
