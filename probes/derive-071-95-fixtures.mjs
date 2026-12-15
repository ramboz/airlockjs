// 071-95: derive the committed, redacted replay fixture from the staged live capture of the one granted SR-12.5 run. Offline only:
// reads one local file, makes no request. Run AFTER the live run.
//   node probes/derive-071-95-fixtures.mjs <dir holding 95-pending-in-flight.json>
// The staged file can carry Adobe-returned `eventToken` values that trip gitleaks, so the raw file is never committed. Every distinct
// token becomes a deterministic placeholder (`redacted-event-token-NN`), the same everywhere, and the capture's `REDACTEDORGA` label is
// mapped to the replay harness org id so cookie names line up. Only the requests of the `consent-in-flight` page load (its Alloy
// bundle load and everything after it) are kept, seeded with the cookies that page request carried.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PHASE = "consent-in-flight";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const dir = process.argv[2];
if (!dir) throw new Error("usage: node probes/derive-071-95-fixtures.mjs <staged dir>");

const bytes = readFileSync(join(dir, "95-pending-in-flight.json"));
let text = bytes.toString("utf8");
const tokens = [];
for (const m of text.matchAll(/\\?"eventToken\\?":\s*\\?"([^"\\]+)\\?"/g)) if (!tokens.includes(m[1])) tokens.push(m[1]);
tokens.forEach((t, i) => { text = text.split(t).join(`redacted-event-token-${String(i + 1).padStart(2, "0")}`); });
text = text.split("REDACTEDORGA").join("908936ED5D35CC220A495CD4");
const data = JSON.parse(text);
// The recorder keeps the Alloy bundle load of each page load (same-origin page requests are not recorded): the second one starts the phase.
const loads = data.requests.map((r, i) => [r, i]).filter(([r]) => /\/alloy(\.min)?\.js$/.test(new URL(r.url).pathname));
if (loads.length < 2) throw new Error(`no second Alloy bundle load for phase ${PHASE}`);
const from = loads[1][1];
data.requests = data.requests.slice(from);
const seqs = data.requests.map((r) => Number(r.seq));
const cookie = data.requests[0].request_headers?.cookie || "";
data.manifest.input_state.url = data.manifest.input_state.url.replace(/phase=[^&]*/, `phase=${PHASE}`);
data.manifest.input_state.storage_before.cookies = cookie.split("; ").filter(Boolean).map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1), domain: "127.0.0.1", path: "/" }));
for (const r of data.requests) {
  if (typeof r.response_body === "string") r.response_body_bytes = Buffer.byteLength(r.response_body, "utf8");
  if (typeof r.request_body === "string") r.request_body_bytes = Buffer.byteLength(r.request_body, "utf8");
}
data.capture.alloy_loads = data.capture.alloy_loads.slice(0, 1);
data.capture.derivation = {
  slice: "071-95",
  source: "95-pending-in-flight.json (071-95 live stock capture, booted defaultConsent pending, staged, never committed)",
  requestSeqs: seqs,
  sourceSha256: sha256(bytes),
  tokenPolicy: `${tokens.length} distinct eventToken values replaced by redacted-event-token-NN (order of first appearance), consistently everywhere`,
  orgLabel: "REDACTEDORGA mapped to the replay harness org id 908936ED5D35CC220A495CD4",
  script: "probes/derive-071-95-fixtures.mjs",
};
writeFileSync(join(ROOT, "test/fixtures/adobe-capture/071-95-pending-in-flight.json"), `${JSON.stringify(data, null, 2)}\n`);
console.log(`071-95-pending-in-flight: ${tokens.length} tokens, ${seqs.length} requests, source sha256 ${sha256(bytes)}`);
