// Offline producer of the consented-stock baseline: it reads ONE finished hosted-pair run directory (never the network,
// never a browser) and copies, verbatim, the stock arm's only set-consent POST and only interact POST into a new
// fixture that says exactly where it came from. It is a live capture made by this harness, not an SDK recording.
//   node extract-consented-baseline.mjs --run <private run dir> --out <new fixture file>
import { createHash } from "node:crypto";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const CONSENTED_BASELINE_SCHEMA = "airlock.hosted-pair.consented-stock-baseline/1";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const isPost = (w, re) => w.method === "POST" && re.test(new URL(w.url).pathname);
const record = (w) => ({ url: w.url, method: w.method, request_headers: w.headers, request_body: w.body, status: w.status, response_headers: w.responseHeaders, response_body: w.responseBody });

export function extractConsentedBaseline(runDir) {
  const read = (n) => readFileSync(join(runDir, n));
  const rawBytes = read("raw-stock.json"), resultBytes = read("result.json");
  const raw = JSON.parse(rawBytes.toString("utf8")), result = JSON.parse(resultBytes.toString("utf8")), run = JSON.parse(read("run.json").toString("utf8"));
  const ledger = JSON.parse(read("ledger.json").toString("utf8")).arms?.stock;
  const refuse = (why) => { throw new Error(`not an admissible stock capture: ${why}`); };
  if (result.files?.stock?.sha256 !== sha(rawBytes)) refuse("raw-stock.json does not match the run's recorded digest");
  if (raw.error !== null || raw.problems?.length || raw.gate_problems?.length || raw.settled !== true) refuse("the stock arm did not finish cleanly");
  if (ledger?.outcome !== "COMPLETED" || ledger.spent?.interact !== 1 || ledger.spent?.["set-consent"] !== 1) refuse("the stock arm ledger is not one consent plus one interact");
  const names = raw.steps.map((s) => `${s.name}:${s.status}`).join();
  if (names !== "configure:fulfilled,getLibraryInfo:fulfilled,setConsent:fulfilled,sendEvent:fulfilled") refuse("unexpected stock steps");
  const consents = raw.wire.filter((w) => isPost(w, /\/privacy\/set-consent$/)), interacts = raw.wire.filter((w) => isPost(w, /\/v1\/interact$/));
  if (consents.length !== 1 || interacts.length !== 1) refuse("expected exactly one set-consent and one interact");
  for (const w of [...consents, ...interacts]) if (w.status !== 200 || w.failed) refuse("a vendor exchange did not succeed");
  if (raw.wire.indexOf(consents[0]) > raw.wire.indexOf(interacts[0])) refuse("consent did not precede the interact");
  return {
    schema: CONSENTED_BASELINE_SCHEMA,
    provenance: {
      kind: "actual live capture of the hosted-pair STOCK arm (matched consent, then interact); not an SDK recording fixture",
      scenario: "stock Alloy: configure, getLibraryInfo, setConsent, sendEvent on the real hosted page, fresh profile",
      source: { head: run.head, tree: run.tree, guard_sha256: run.guard_sha256, bundle_sha256: run.bundle_sha256, target_sha256: run.target_sha256 },
      run: {
        raw_stock_sha256: sha(rawBytes), raw_stock_bytes: rawBytes.length, result_sha256: sha(resultBytes), run_outcome: result.outcome,
        run_failures: result.failures, stock_arm_started_at: ledger.at, stock_arm_finished_at: ledger.finished_at,
      },
      extraction: "the stock arm's only set-consent POST and only interact POST, copied field for field; every other wire entry is dropped",
    },
    consent: record(consents[0]),
    interact: record(interacts[0]),
  };
}

export function main(argv = process.argv.slice(2)) {
  const flag = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
  if (!flag("--run") || !flag("--out")) { console.error("usage: extract-consented-baseline.mjs --run <run dir> --out <new fixture file>"); return 1; }
  const text = `${JSON.stringify(extractConsentedBaseline(flag("--run")), null, 2)}\n`;
  const fd = openSync(flag("--out"), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
  writeSync(fd, text); fsyncSync(fd); closeSync(fd);
  console.log(JSON.stringify({ out: flag("--out"), sha256: sha(text), bytes: Buffer.byteLength(text) }));
  return 0;
}

if (fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
