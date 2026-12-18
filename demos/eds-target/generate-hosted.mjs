// Generates the publicly hosted copy of the demo (slice 072-06) into a directory OUTSIDE this repository.
//   AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> node demos/eds-target/generate-hosted.mjs <target-dir> [--env-file <file>]
// The hosted repo is generated output: regenerate it, never edit it by hand. The org ID and datastream ID are read from
// the owner's env file and written only into <target>/scripts/demo-config.js. They are browser-visible client
// identifiers on any Web SDK site, but they never enter this repository or any log line.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const MARKER = ".airlock-generated";
const PLACEHOLDER_ORG = "DEMOPLACEHOLDER000000000@AdobeOrg";
const PLACEHOLDER_DS = "00000000-0000-0000-0000-000000000000";
const COPY = ["index.html", "404.html", "head.html", "airlock", "blocks", "media", "styles", "scripts"];
const NEEDLE_ENV = ["AIRLOCK_DEMO_SANDBOX", "AIRLOCK_DEMO_REPORT_SUITE", "AIRLOCK_TARGET_PROPERTY_TOKEN"];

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

const notice = `    <p class="demo-notice" style="max-width:640px;margin:2rem auto;padding:0 1rem;font:14px/1.4 sans-serif;color:#555">
      Demo site. Loading this page sends analytics and personalization requests to an Adobe test datastream, and a small
      share of loads also sends performance telemetry to ot.aem.live. Nothing here is a product page.
    </p>
`;

function main() {
  const args = process.argv.slice(2);
  const envIdx = args.indexOf("--env-file");
  const envFile = envIdx >= 0 ? args.splice(envIdx, 2)[1] : join(homedir(), ".airlock/demo-072.env");
  const originIdx = args.indexOf("--origin");
  const origin = originIdx >= 0 ? args.splice(originIdx, 2)[1] : "https://main--airlock-eds-demo--ramboz.aem.page";
  if (args.length !== 1) fail("usage: generate-hosted.mjs <target-dir> [--env-file <file>] [--origin <url>]");
  const target = hostedPath(args[0]);

  const env = parseEnv(readFileSync(envFile, "utf8"));
  const org = env.AIRLOCK_DEMO_ORG_ID;
  const ds = env.AIRLOCK_DEMO_DATASTREAM_ID;
  if (!/^[0-9A-F]{24}@AdobeOrg$/i.test(org || "")) fail("AIRLOCK_DEMO_ORG_ID is missing or malformed in the env file");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ds || "")) fail("AIRLOCK_DEMO_DATASTREAM_ID is missing or malformed in the env file");

  execFileSync("node", [join(here, "build.mjs")], { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: process.env });

  prepareTarget(target);
  for (const n of COPY) cpSync(join(here, n), join(target, n), { recursive: true });

  const cfgPath = join(target, "scripts/demo-config.js");
  const cfg = readFileSync(cfgPath, "utf8");
  if (!cfg.includes(PLACEHOLDER_ORG) || !cfg.includes(PLACEHOLDER_DS)) fail("demo-config.js has no placeholders to replace");
  writeFileSync(cfgPath, cfg.split(PLACEHOLDER_ORG).join(org).split(PLACEHOLDER_DS).join(ds));

  const pagePath = join(target, "index.html");
  const page = readFileSync(pagePath, "utf8");
  const next = page
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${origin}/index.html">\n    <meta name="robots" content="noindex">`)
    .replace(/<footer><\/footer>/, `<footer></footer>\n${notice}`);
  if (next === page || !next.includes("demo-notice") || !next.includes('name="robots"')) fail("index.html did not take the hosted edits");
  writeFileSync(pagePath, next);

  writeFileSync(join(target, ".gitignore"), "node_modules\n.DS_Store\n");
  writeFileSync(join(target, "README.md"), readme(origin));
  writeFileSync(join(target, "NOTICE.md"), noticeMd());
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  writeFileSync(join(target, MARKER), `source: ramboz/airlockjs@${head}\n`);

  // Leak check: only the org and datastream IDs may appear, and only in demo-config.js.
  const needles = NEEDLE_ENV.map((n) => env[n]).filter((v) => v && v.length >= 6);
  const walk = (d) => readdirSync(d).flatMap((n) => {
    if (n === ".git") return [];
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  let idFiles = 0;
  for (const f of walk(target)) {
    const txt = readFileSync(f, "utf8");
    if (needles.some((v) => txt.includes(v))) fail("a non-demo identifier leaked into the output; nothing was published");
    if (txt.includes(org) || txt.includes(ds)) {
      idFiles += 1;
      if (relative(target, f) !== "scripts/demo-config.js") fail("an ID appeared outside scripts/demo-config.js");
    }
  }
  if (idFiles !== 1) fail("expected the IDs in exactly one file");
  console.log(`generate-hosted ok -> ${target} (source ${head.slice(0, 12)}, IDs only in scripts/demo-config.js)`);
}

const readme = (origin) => `# Airlock EDS Target demo (hosted)

Generated output. Do not edit by hand: it is rebuilt from [ramboz/airlockjs](https://github.com/ramboz/airlockjs)
(\`demos/eds-target/generate-hosted.mjs\`, spec 072 slice 06). The \`${MARKER}\` file records the source commit.

Open ${origin}/index.html

- \`/index.html?audience=vip\` matches the Target XT audience and shows the VIP offer.
- \`/index.html?rum=stock\` runs the stock OpTel path instead of the Airlock one.
- The page is served from the code bus (a static \`index.html\` in the repo); no authored content is involved.
- The page sends requests to an Adobe test datastream and, on about 1 load in 100, telemetry to ot.aem.live.
`;

const noticeMd = () => `# Notices

\`scripts/airlock/alloy.min.js\` is the Adobe Experience Platform Web SDK (Alloy) 2.31.1, copyright Adobe, licensed
under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). The licence header is kept in the
file. It is pinned by SHA-256 at build time in \`build.mjs\` of ramboz/airlockjs.

\`scripts/aem.js\` and the page scaffolding come from the AEM boilerplate (Apache-2.0, Adobe).
The other files under \`scripts/airlock/\` are built from ramboz/airlockjs.
`;

if (import.meta.url === `file://${process.argv[1]}`) main();
