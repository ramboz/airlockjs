// Generates the publicly hosted copy of the demo (slice 072-06) into a directory OUTSIDE this repository.
//   AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> node demos/eds-target/generate-hosted.mjs <target-dir> [--env-file <file>] [--tree min]
// With --tree min the hosted copy is the minified mirror build.mjs writes to .min/ (spec 072-08: both arms minified).
// The hosted repo is generated output: regenerate it, never edit it by hand. The org ID and datastream ID are read from
// the owner's env file and written only into <target>/scripts/demo-config.js. They are browser-visible client
// identifiers on any Web SDK site, but they never enter this repository or any log line.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const MARKER = ".airlock-generated";
const PLACEHOLDER_ORG = "DEMOPLACEHOLDER000000000@AdobeOrg";
const PLACEHOLDER_DS = "00000000-0000-0000-0000-000000000000";
const COPY = ["404.html", "head.html", "airlock", "blocks", "media", "styles", "scripts", "plugins"];
// Page variants served at /<dest>; each page gets the same hosted edits. direct.html is the 072-07 baseline (stock
// aem-martech, Alloy on the main thread).
const PAGES = [{ src: "index.html", dest: "index.html" }, { src: "direct.html", dest: "direct.html" }];

const fail = (m) => { console.error(`generate-hosted: ${m}`); process.exit(1); };

export const parseEnv = (text) => Object.fromEntries(text.split("\n")
  .map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("="))
  .map((l) => {
    const i = l.indexOf("=");
    return [l.slice(0, i).replace(/^export\s+/, "").trim(), l.slice(i + 1).trim().replace(/^(['"])(.*)\1$/, "$2")];
  }));

export const hostedPath = (target, repoRoot = root) => {
  const t = resolve(target);
  const rel = relative(repoRoot, t);
  if (rel === "" || (!rel.startsWith("..") && !rel.startsWith("/"))) fail("the target must be outside the airlockjs repository");
  if (t === "/" || t === homedir()) fail("refusing to use that directory as a target");
  return t;
};

function prepareTarget(t) {
  if (existsSync(t)) {
    if (!statSync(t).isDirectory()) fail("the target is not a directory");
    const entries = readdirSync(t).filter((n) => n !== ".git");
    if (entries.length && !entries.includes(MARKER)) fail(`refusing to clear a directory that is not generated output (no ${MARKER})`);
    for (const n of entries) rmSync(join(t, n), { recursive: true, force: true });
  } else mkdirSync(t, { recursive: true });
}

const notice = `    <aside class="demo-notice" style="padding:.75rem 1rem;background:#fff4ce;color:#333;font:14px/1.4 sans-serif;text-align:center">
      Demo site. By loading it you agree to its test setup: Adobe's Web SDK sets first-party identifier cookies (ECID and
      related) and sends page and personalization requests to an Adobe test datastream. A small share of loads also sends
      performance telemetry to ot.aem.live. No form or account data is collected. Close the tab to opt out.
    </aside>
`;

export const hostPage = (page, origin, dest) => {
  const next = page
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${origin}/${dest}">\n    <meta name="robots" content="noindex">`)
    .replace(/<body>/, `<body>\n${notice}`);
  if (next === page || !next.includes("demo-notice") || !next.includes('name="robots"')) fail(`${dest} did not take the hosted edits`);
  return next;
};

function main() {
  const args = process.argv.slice(2);
  const envIdx = args.indexOf("--env-file");
  const envFile = envIdx >= 0 ? args.splice(envIdx, 2)[1] : join(homedir(), ".airlock/demo-072.env");
  const treeIdx = args.indexOf("--tree");
  const treeArg = treeIdx >= 0 ? args.splice(treeIdx, 2)[1] : "plain";
  if (treeArg !== "plain" && treeArg !== "min") fail("--tree must be plain or min");
  const srcRoot = treeArg === "min" ? join(here, ".min") : here;
  const originIdx = args.indexOf("--origin");
  const origin = originIdx >= 0 ? args.splice(originIdx, 2)[1] : "https://main--airlock-eds-demo--adobe-rnd.aem.page";
  if (args.length !== 1) fail("usage: generate-hosted.mjs <target-dir> [--env-file <file>] [--origin <url>] [--tree plain|min]");
  const target = hostedPath(args[0]);

  const env = parseEnv(readFileSync(envFile, "utf8"));
  const org = env.AIRLOCK_DEMO_ORG_ID;
  const ds = env.AIRLOCK_DEMO_DATASTREAM_ID;
  if (!/^[0-9A-F]{24}@AdobeOrg$/i.test(org || "")) fail("AIRLOCK_DEMO_ORG_ID is missing or malformed in the env file");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ds || "")) fail("AIRLOCK_DEMO_DATASTREAM_ID is missing or malformed in the env file");

  execFileSync("node", [join(here, "build.mjs")], { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: process.env });

  // Build and check in a staging directory; the target is touched only after the leak check passes.
  const stage = mkdtempSync(join(tmpdir(), "airlock-hosted-stage-"));
  process.on("exit", () => rmSync(stage, { recursive: true, force: true }));
  for (const n of COPY) cpSync(join(srcRoot, n), join(stage, n), { recursive: true });
  // The offline perf harness's third-party tag bundle never ships to the hosted copy.
  rmSync(join(stage, "scripts/airlock/airlock-tags.js"), { force: true });

  // demo-config.js is a shared, ~2 KiB file both arms load; the hosted copy keeps the plain source so its bytes stay
  // identical to the previously hosted file (only the IDs are substituted).
  if (srcRoot !== here) cpSync(join(here, "scripts/demo-config.js"), join(stage, "scripts/demo-config.js"));
  const cfgPath = join(stage, "scripts/demo-config.js");
  const cfg = readFileSync(cfgPath, "utf8");
  if (!cfg.includes(PLACEHOLDER_ORG) || !cfg.includes(PLACEHOLDER_DS)) fail("demo-config.js has no placeholders to replace");
  const hostedCfg = cfg.split(PLACEHOLDER_ORG).join(org).split(PLACEHOLDER_DS).join(ds)
    .replace(/^\/\/ Placeholder configuration[\s\S]*?\n(?=export )/, "// Hosted demo configuration (generated by airlockjs demos/eds-target/generate-hosted.mjs; do not edit by hand).\n// The org and datastream IDs are browser-visible client identifiers of an Adobe test datastream.\n");
  writeFileSync(cfgPath, hostedCfg);

  for (const { src, dest } of PAGES) {
    writeFileSync(join(stage, dest), hostPage(readFileSync(join(srcRoot, src), "utf8"), origin, dest));
  }

  writeFileSync(join(stage, ".gitignore"), "node_modules\n.DS_Store\n");
  writeFileSync(join(stage, "README.md"), readme(origin));
  writeFileSync(join(stage, "NOTICE.md"), noticeMd());
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  writeFileSync(join(stage, MARKER), `source: ramboz/airlockjs@${head}\n`);

  // Leak check: every other env value must be absent; the org and datastream IDs may appear only in demo-config.js.
  const needles = Object.entries(env).filter(([k, v]) => k !== "AIRLOCK_DEMO_ORG_ID" && k !== "AIRLOCK_DEMO_DATASTREAM_ID" && v.length >= 3).map(([, v]) => v);
  const walk = (d) => readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  let idFiles = 0;
  for (const f of walk(stage)) {
    const txt = readFileSync(f, "utf8");
    if (needles.some((v) => txt.includes(v))) { rmSync(stage, { recursive: true, force: true }); fail("a non-demo env value leaked into the output; the target was not touched"); }
    if (txt.includes(org) || txt.includes(ds)) {
      idFiles += 1;
      if (relative(stage, f) !== "scripts/demo-config.js") { rmSync(stage, { recursive: true, force: true }); fail("an ID appeared outside scripts/demo-config.js; the target was not touched"); }
    }
  }
  if (idFiles !== 1) { rmSync(stage, { recursive: true, force: true }); fail("expected the IDs in exactly one file; the target was not touched"); }

  prepareTarget(target);
  cpSync(stage, target, { recursive: true });
  rmSync(stage, { recursive: true, force: true });
  console.log(`generate-hosted ok -> ${target} (source ${head.slice(0, 12)}, IDs only in scripts/demo-config.js)`);
}

const readme = (origin) => `# Airlock EDS Target demo (hosted)

Generated output. Do not edit by hand: it is rebuilt from [ramboz/airlockjs](https://github.com/ramboz/airlockjs)
(\`demos/eds-target/generate-hosted.mjs\`, spec 072 slice 06). The \`${MARKER}\` file records the source commit.

Open ${origin}/index.html

- \`/index.html?audience=vip\` matches the Target XT audience and shows the VIP offer.
- \`/index.html?rum=stock\` runs the stock OpTel path instead of the Airlock one.
- \`/direct.html\` is the performance baseline (spec 072 slice 07): the same page with stock aem-martech and the same
  Alloy running on the main thread, no Airlock.
- The page is served from the code bus (a static \`index.html\` in the repo); no authored content is involved.
- The page sends requests to an Adobe test datastream and, on about 1 load in 100, telemetry to ot.aem.live.
`;

const noticeMd = () => `# Notices

\`scripts/airlock/alloy.min.js\` is the Adobe Experience Platform Web SDK (Alloy) 2.31.1, copyright Adobe, licensed
under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). The licence header is kept in the
file. It is pinned by SHA-256 at build time in \`build.mjs\` of ramboz/airlockjs.

\`scripts/aem.js\` and the page scaffolding come from the AEM boilerplate (Apache-2.0, Adobe). The scripts of this site
(including \`scripts/aem.js\`, the blocks and \`plugins/martech/src/index.js\`) are served minified, and minification
strips their source comments; the unminified sources and their licence headers are in ramboz/airlockjs under
\`demos/eds-target/\`. The other files under \`scripts/airlock/\` are built from ramboz/airlockjs.

\`plugins/martech/src/index.js\` and \`plugins/martech/src/acdl.min.js\` are adobe-rnd/aem-martech at commit
1aa3dee3c4791636efa9ad2994342f861c8e149b (\`index.js\` served minified; Apache-2.0, Adobe; acdl.min.js is the Adobe Client Data Layer, Apache-2.0),
pinned by SHA-256. \`plugins/martech/src/alloy.min.js\` is the same pinned Alloy 2.31.1 as \`scripts/airlock/alloy.min.js\`.
`;

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
