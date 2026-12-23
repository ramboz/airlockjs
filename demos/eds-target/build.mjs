// Builds the Airlock files the demo serves into scripts/airlock/ (gitignored): the martech library, the reserve
// module, the Alloy chamber worker, and the pinned stock Alloy bundle (copied from AIRLOCK_ALLOY_BUNDLE after a
// SHA-256 check; it is never downloaded here). Spec 072-07: also the direct-Alloy baseline's plugins/martech/src/
// (gitignored): stock aem-martech index.js and acdl.min.js at the pinned commit (downloaded and SHA-checked by
// rig/adobe-b5-martech.mjs), plus the same pinned Alloy in place of the alloy.min.js aem-martech ships.
import { build, transform } from "esbuild";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureMartechAsset } from "../../rig/adobe-b5-martech.mjs";
import { DEFERRED_SIBLINGS, assertCriticalPath, measureCriticalPath } from "../../rig/critical-path-budget.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// Concurrent builds (parallel test files, a perf run) rewrite the same scripts/ and .min/ trees; serialize them with an exclusive lock directory.
const lock = join(tmpdir(), `airlock-eds-target-build-${createHash("sha256").update(here).digest("hex").slice(0, 12)}.lock`);
for (let waited = 0; ; waited += 100) {
  try { mkdirSync(lock); break; } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let age = 0;
    try { age = Date.now() - statSync(lock).mtimeMs; } catch { continue; }
    if (age > 300000) { rmSync(lock, { recursive: true, force: true }); continue; }
    await new Promise((r) => setTimeout(r, 100));
  }
}
process.on("exit", () => rmSync(lock, { recursive: true, force: true }));
const root = resolve(here, "../..");
const out = join(here, "scripts/airlock");
const ALLOY_SHA256 = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";

// The Airlock bundles. `minify` builds the same entry points with esbuild minification (spec 072-08 symmetric build).
async function buildAirlock(outdir, minify) {

await build({
  entryPoints: {
    martech: join(root, "adapters/eds/martech-loader.js"), // the lean loader (spec 072-08)
    "martech-core": join(root, "adapters/eds/martech.js"), // the full library, an extra request (fetched by the loader)
    "hub-start": join(root, "adapters/eds/hub-start.js"), // opt-in early hub session (airlock.hubSession), fetched only on opt-in
    "early-context": join(root, "adapters/eds/early-context.js"), // the head's stock-context collector, imported dynamically by early-boot (never critical path)
    "early-boot": join(root, "adapters/eds/early-boot.js"), // opt-in head early hub boot (declarative window.__airlockEarly), a tiny module beside hub-start
    "reserve-personalization": join(root, "adapters/eds/reserve-personalization.js"),
    eds: join(root, "adapters/eds/helix-rum-stub.js"), // the RUM sampling stub (OpTel airlock variant, 072-04; 072-08 S1)
    "eds-rum": join(root, "adapters/eds/eds-rum.js"), // the real RUM boot, fetched only by a sampled page
    "airlock-tags": join(here, "third-party/airlock-tags.js"), // spec 072-08 f-4f: the third-party tags through connectors (?tags=1), a separate import never awaited by the page
  },
  outdir,
  bundle: true,
  external: [...DEFERRED_SIBLINGS, "./eds-rum.js", "./early-context.js"], // eds.js (the stub) imports eds-rum.js only on a sampled page
    minify,
  format: "esm",
  platform: "browser",
  target: "es2022",
});

await build({
  entryPoints: { "alloy-chamber.worker": join(root, "connectors/alloy/alloy-chamber.worker.js") },
  outdir,
  bundle: true,
    minify,
  format: "iife",
  platform: "browser",
  target: "es2022",
  banner: { js: '"use strict";' },
});

// The trusted hub (ADR-0075) is a module worker the head snippet spawns beside the chamber; the demo opts in with airlock.hubSession.
await build({
  entryPoints: { "hub.worker": join(root, "core/hub.worker.js") },
  outdir,
  bundle: true,
    minify,
  format: "esm",
  platform: "browser",
  target: "es2022",
});

// The connector chambers the tags arm spawns (core/airlock.js resolves them beside the bundle that imports it).
await build({
  entryPoints: {
    "ga4-gtag-chamber.worker": join(root, "core/ga4-gtag-chamber.worker.js"),
    "google-ads-chamber.worker": join(root, "core/google-ads-chamber.worker.js"),
    "pixel-chamber.worker": join(root, "core/pixel-chamber.worker.js"),
  },
  outdir,
  bundle: true,
    minify,
  format: "esm",
  platform: "browser",
  target: "es2022",
});

// The RUM chamber is spawned as a module worker beside eds.js (same-origin file, as the CSP requires).
await build({
  entryPoints: { "helix-rum-chamber.worker": join(root, "core/helix-rum-chamber.worker.js") },
  outdir,
  bundle: true,
    minify,
  format: "esm",
  platform: "browser",
  target: "es2022",
});
}

mkdirSync(out, { recursive: true });
await buildAirlock(out, false);

const bundle = process.env.AIRLOCK_ALLOY_BUNDLE;
if (!bundle) {
  console.error("Set AIRLOCK_ALLOY_BUNDLE to the pinned alloy-2.31.1.min.js (see README).");
  process.exit(1);
}
const sha = createHash("sha256").update(readFileSync(bundle)).digest("hex");
if (sha !== ALLOY_SHA256) {
  console.error(`Alloy bundle SHA mismatch: ${sha}`);
  process.exit(1);
}
copyFileSync(bundle, join(out, "alloy.min.js"));

const plugin = join(here, "plugins/martech/src");
mkdirSync(plugin, { recursive: true });
for (const name of ["index.js", "acdl.min.js"]) writeFileSync(join(plugin, name), await ensureMartechAsset(name));
copyFileSync(bundle, join(plugin, "alloy.min.js"));

// Spec 072-08 f-4f/f-4g: the hand-built Launch containers (fixtures/launch/src), one minified file per tier served by the local stub as
// https://assets.adobedtm.com/launch-demo[-M|-L].min.js. Each bundles the same pinned Alloy and acdl, so they are built after those are in place.
// The vendor stand-ins (fixtures/vendor-gen) are generated first; the larger tiers prepend generated extension modules.
{
  const { buildVendors } = await import("./fixtures/vendor-gen/build-vendors.mjs");
  const { ballast } = await import("./fixtures/vendor-gen/gen.mjs");
  const { TIERS, buildContainer } = await import("./fixtures/launch/src/tiers.js");
  for (const v of await buildVendors()) console.log(`vendor stand-in ${v.host}/${v.file}: ${v.min} B min, ${v.gzip} B gzip`);
  const launchDir = join(here, "fixtures/third-party/assets.adobedtm.com");
  mkdirSync(launchDir, { recursive: true });
  const genDir = join(here, "fixtures/launch/.gen");
  mkdirSync(genDir, { recursive: true });
  for (const tier of Object.keys(TIERS)) {
    const ext = join(genDir, `ext-${tier}.js`);
    writeFileSync(ext, TIERS[tier].extModules ? ballast({ seed: 9100, units: TIERS[tier].extModules, eager: Math.round(TIERS[tier].extModules / 3), tag: "x", listeners: false }) : "");
    const launchOut = join(launchDir, tier === "S" ? "launch-demo.min.js" : `launch-demo-${tier}.min.js`);
    await build({
      stdin: { contents: `import ${JSON.stringify(ext)};\nimport ${JSON.stringify(join(here, "fixtures/launch/src/index.js"))};`, resolveDir: here, loader: "js" },
      outfile: launchOut, bundle: true, minify: true, format: "iife", platform: "browser", target: "es2022", legalComments: "none", define: { __TIER__: JSON.stringify(tier) },
    });
    const { rules, dataElements } = buildContainer(tier);
    const bytes = readFileSync(launchOut);
    console.log(`Launch container ${tier}: ${bytes.length} B min, ${gzipSync(bytes, { level: 6 }).length} B gzip, ${rules.length} rules, ${dataElements.length} data elements`);
  }
}

// Spec 072-08: the same site with EVERY demo and plugin script minified, in .min/ (gitignored). Plain and minified are
// served the same way (perf-072.mjs --tree plain|min), so an arm is never minified without the other: the page
// scripts, the aem-martech plugin and the Airlock bundles are all minified; Alloy and acdl ship minified (byte-identical
// copies of upstream) and are left as they are.
const minRoot = join(here, ".min");
rmSync(minRoot, { recursive: true, force: true });
mkdirSync(minRoot, { recursive: true });
for (const e of readdirSync(here)) if (!/^(node_modules|\.min|perf|\.git)$/.test(e)) cpSync(join(here, e), join(minRoot, e), { recursive: true });
await buildAirlock(join(minRoot, "scripts/airlock"), true);
const minifyTree = async (dir) => {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) { if (file !== join(minRoot, "scripts/airlock")) await minifyTree(file); continue; }
    if (!name.endsWith(".js") || name.endsWith(".min.js")) continue;
    const isConfig = file.includes(`${join("airlock", "chambers")}`);
    const { code } = await transform(readFileSync(file, "utf8"), { minify: true, target: "es2022", format: isConfig ? "iife" : "esm" });
    writeFileSync(file, code);
  }
};
await minifyTree(minRoot);
// Spec 072-08: the build check. The Airlock JS awaited before the reveal (the lean loader, the reserve module and the inline head
// scripts) must stay within 20 KiB gzip; the 8 KiB target is reported.
const critical = await measureCriticalPath();
console.log(`Airlock JS awaited before the reveal (martech-core and eds.js not counted): ${critical.total} B gzip (hard limit ${critical.hardLimit}, target ${critical.target}, ${critical.targetMet ? "met" : "not met"})`);
assertCriticalPath(critical);
console.log("demo build ok ->", out, "and", minRoot);
