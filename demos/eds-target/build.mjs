// Builds the Airlock files the demo serves into scripts/airlock/ (gitignored): the martech library, the reserve
// module, the Alloy chamber worker, and the pinned stock Alloy bundle (copied from AIRLOCK_ALLOY_BUNDLE after a
// SHA-256 check; it is never downloaded here). Spec 072-07: also the direct-Alloy baseline's plugins/martech/src/
// (gitignored): stock aem-martech index.js and acdl.min.js at the pinned commit (downloaded and SHA-checked by
// rig/adobe-b5-martech.mjs), plus the same pinned Alloy in place of the alloy.min.js aem-martech ships.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureMartechAsset } from "../../rig/adobe-b5-martech.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const out = join(here, "scripts/airlock");
const ALLOY_SHA256 = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";

mkdirSync(out, { recursive: true });

await build({
  entryPoints: {
    martech: join(root, "adapters/eds/martech.js"),
    "reserve-personalization": join(root, "adapters/eds/reserve-personalization.js"),
    eds: join(root, "adapters/eds/index.js"), // bootHelixRum (OpTel airlock variant, 072-04)
  },
  outdir: out,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
});

await build({
  entryPoints: { "alloy-chamber.worker": join(root, "connectors/alloy/alloy-chamber.worker.js") },
  outdir: out,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  banner: { js: '"use strict";' },
});

// The RUM chamber is spawned as a module worker beside eds.js (same-origin file, as the CSP requires).
await build({
  entryPoints: { "helix-rum-chamber.worker": join(root, "core/helix-rum-chamber.worker.js") },
  outdir: out,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
});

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
console.log("demo build ok ->", out);
