// Airlock JS awaited before the reveal (martech-core and eds.js are not counted) budget (spec 072-08, lean loader). Offline: builds the Airlock modules the demo's eager
// phase awaits before the reveal, plus the inline head scripts, and gzips them. Nothing leaves the machine.
//
// Airlock JS awaited before the reveal = the inline <script> blocks of demos/eds-target/index.html (Airlock's worker prestart) + the static-import
// closure of each module `scripts.js` awaits before `body.appear` (esbuild bundle, minified, gzip level 9, summed).
// Workers, Alloy and any `import()` the page does not await before the reveal are not counted (they are extra requests).
//
// Usage: node rig/critical-path-budget.mjs   (exit 1 above the hard limit)
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const HARD_LIMIT_BYTES = 20 * 1024;
export const TARGET_BYTES = 8 * 1024;

// Imports the loader fetches as extra requests (kept out of the bundle: esbuild `external`); each is a served sibling.
export const DEFERRED_SIBLINGS = ["./martech-core.js", "./hub-start.js"];

// The served name (scripts/airlock/<name>.js) -> its source entry.
export const CRITICAL_ENTRIES = {
  martech: "adapters/eds/martech-loader.js",
  "reserve-personalization": "adapters/eds/reserve-personalization.js",
};

const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;

export function inlineHeadScripts(html) {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.trim());
}

export async function measureCriticalPath({ entries = CRITICAL_ENTRIES, indexHtml = join(ROOT, "demos/eds-target/index.html") } = {}) {
  const result = await build({
    absWorkingDir: ROOT,
    entryPoints: Object.entries(entries).map(([out, input]) => ({ in: input, out })),
    outdir: "/virtual-out",
    bundle: true,
    external: DEFERRED_SIBLINGS,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
  });
  const modules = result.outputFiles.map((f) => ({ name: f.path.split("/").pop(), raw: f.contents.length, gzip: gz(f.contents) }));
  const inline = inlineHeadScripts(readFileSync(indexHtml, "utf8")).map(Buffer.from);
  const inlineGzip = inline.reduce((sum, b) => sum + gz(b), 0);
  const total = modules.reduce((sum, m) => sum + m.gzip, 0) + inlineGzip;
  return { modules, inlineGzip, total, hardLimit: HARD_LIMIT_BYTES, target: TARGET_BYTES, withinLimit: total <= HARD_LIMIT_BYTES, targetMet: total <= TARGET_BYTES };
}

export function assertCriticalPath(report) {
  if (!report.withinLimit) {
    throw new Error(`Airlock JS awaited before the reveal (martech-core and eds.js not counted) is ${report.total} B gzip, over the ${report.hardLimit} B (20 KiB) hard limit: ${report.modules.map((m) => `${m.name} ${m.gzip}`).join(", ")}, inline ${report.inlineGzip}`);
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const report = await measureCriticalPath();
  console.log(JSON.stringify(report, null, 2));
  assertCriticalPath(report);
}
