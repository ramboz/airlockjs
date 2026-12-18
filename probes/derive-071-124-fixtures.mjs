// 071-125: derive the committed, redacted replay fixture from the staged live capture of the one granted S-04.4 run (071-124). Offline only:
// reads one local file, makes no request. Run AFTER the live run.
//   node probes/derive-071-124-fixtures.mjs <dir holding 124-two-consent-standards.json>
// Every distinct Adobe `eventToken` (if any) becomes a deterministic placeholder (`redacted-event-token-NN`), and the capture's
// `REDACTEDORGA` label is mapped to the replay harness org id so cookie and storage names line up. The two consent-hash values in
// `storage_after.local_storage` are kept (non-identifying); the redactor already ran on the staged file, this only re-labels.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = "124-two-consent-standards.json";
const OUT = "test/fixtures/adobe-capture/071-124-two-consent-standards.json";
const ORG = "908936ED5D35CC220A495CD4";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const dir = process.argv[2];
if (!dir) throw new Error("usage: node probes/derive-071-124-fixtures.mjs <staged dir>");

const bytes = readFileSync(join(dir, SOURCE));
let text = bytes.toString("utf8");
const tokens = [];
for (const m of text.matchAll(/\\?"eventToken\\?":\s*\\?"([^"\\]+)\\?"/g)) if (!tokens.includes(m[1])) tokens.push(m[1]);
tokens.forEach((t, i) => { text = text.split(t).join(`redacted-event-token-${String(i + 1).padStart(2, "0")}`); });
text = text.split("REDACTEDORGA").join(ORG);
const data = JSON.parse(text);
const posts = data.requests.filter((r) => r.method === "POST" && /\/privacy\/set-consent/.test(r.url));
if (posts.length !== 2) throw new Error(`expected 2 set-consent requests, found ${posts.length}`);
const stored = data.manifest.input_state.storage_after.local_storage;
for (const std of ["Adobe.2.0", "Adobe.1.0"]) {
  if (!stored[`com.adobe.alloy.${ORG}_AdobeOrg.consentHashes.${std}`]) throw new Error(`consent hash key ${std} missing from the staged capture`);
}
for (const r of data.requests) {
  if (typeof r.response_body === "string") r.response_body_bytes = Buffer.byteLength(r.response_body, "utf8");
  if (typeof r.request_body === "string") r.request_body_bytes = Buffer.byteLength(r.request_body, "utf8");
}
data.capture.derivation = {
  slice: "071-125",
  source: `${SOURCE} (071-124 live stock capture, booted defaultConsent pending, staged, never committed)`,
  requestSeqs: data.requests.map((r) => Number(r.seq)),
  sourceSha256: sha256(bytes),
  tokenPolicy: `${tokens.length} distinct eventToken values replaced by redacted-event-token-NN (order of first appearance), consistently everywhere`,
  orgLabel: `REDACTEDORGA mapped to the replay harness org id ${ORG}`,
  script: "probes/derive-071-124-fixtures.mjs",
};
writeFileSync(join(ROOT, OUT), `${JSON.stringify(data, null, 2)}\n`);
console.log(`071-124-two-consent-standards: ${tokens.length} tokens, ${data.requests.length} requests, source sha256 ${sha256(bytes)}`);
