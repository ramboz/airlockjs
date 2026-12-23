// Spec 072-08 f-4g: writes the vendor stand-ins (wire-contract core + generated modules, minified) to fixtures/third-party/<host>/<file>.
// The outputs are gitignored; build.mjs calls this, and `node build-vendors.mjs --calibrate` rewrites `units`/`eager` in profiles.json so
// each minified stand-in lands on its target gzip size.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { transform } from "esbuild";
import { vendorSource } from "./gen.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const PROFILES = join(here, "profiles.json");
export const loadProfiles = () => JSON.parse(readFileSync(PROFILES, "utf8"));

export async function render(profile) {
  const core = readFileSync(join(here, "../vendor-src", profile.core), "utf8");
  const { code } = await transform(vendorSource({ core, seed: profile.seed, units: profile.units, eager: profile.eager }), { minify: true, target: "es2022" });
  return code;
}

export async function buildVendors(root = join(here, "../third-party")) {
  const out = [];
  for (const p of loadProfiles()) {
    const code = await render(p);
    const file = join(root, p.host, p.file);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, code);
    out.push({ ...p, min: code.length, gzip: gzipSync(code, { level: 6 }).length });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const profiles = loadProfiles();
  if (process.argv.includes("--calibrate")) {
    for (const p of profiles) {
      const ratio = p.eager / p.units;
      let lo = 1, hi = 2000;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        const g = gzipSync(await render({ ...p, units: mid, eager: Math.round(mid * ratio) }), { level: 6 }).length;
        if (g < p.targetGzipKB * 1024) lo = mid + 1; else hi = mid;
      }
      p.units = lo; p.eager = Math.round(lo * ratio);
    }
    writeFileSync(PROFILES, `${JSON.stringify(profiles, null, 1).replace(/\n\s+("|\})/g, " $1").replace(/\[\n/, "[\n")}\n`);
  }
  for (const r of await buildVendors()) console.log(`${r.host}/${r.file}: ${r.min} B min, ${r.gzip} B gzip (target ${r.targetGzipKB} KB), ${r.units} modules, ${r.eager} eager`);
}
