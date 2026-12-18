// 071-93: derive the two committed, redacted replay fixtures from the staged 071-92 live capture. Offline only: reads two local
// files, makes no request.
//   node probes/derive-071-93-fixtures.mjs <dir holding 92-or2-consent.json and 92-identity-failure.json>
// The staged files carry Adobe-returned `eventToken` values (opaque display tokens) that trip the gitleaks generic-api-key rule,
// so the raw files are never committed. Every distinct token becomes a deterministic placeholder (`redacted-event-token-NN`, in
// order of first appearance), the same everywhere it occurs, and the capture's redaction label `REDACTEDORGA` is mapped to the
// org id the replay harness uses so the consent and identity cookie names line up. Byte counts are recomputed.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "test/fixtures/adobe-capture");
// The or2 capture is one session of three page loads; a sink serves by request key in order, so each phase a row replays gets its
// own fixture (the page request, then the Edge exchanges of that phase), seeded with the cookies the phase's page request carried.
// The warm-identity phase (seq 1 to 3) is not derived: its Edge exchange is the cookie-less first interact, not needed by a row.
const SOURCES = [
  ["92-or2-consent", "071-93-or2-in-flight", [4, 5, 6], "consent-in-flight"],
  ["92-or2-consent", "071-93-or2-stored-in", [7, 8], "stored-in-beats-default-out"],
  ["92-identity-failure", "071-93-identity-failure", [1, 2, 3, 4, 5, 6], null],
];
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const dir = process.argv[2];
if (!dir) throw new Error("usage: node probes/derive-071-93-fixtures.mjs <staged dir>");

for (const [src, dst, seqs, phase] of SOURCES) {
  const bytes = readFileSync(join(dir, `${src}.json`));
  let text = bytes.toString("utf8");
  const tokens = [];
  for (const m of text.matchAll(/\\?"eventToken\\?":\s*\\?"([^"\\]+)\\?"/g)) if (!tokens.includes(m[1])) tokens.push(m[1]);
  tokens.forEach((t, i) => { text = text.split(t).join(`redacted-event-token-${String(i + 1).padStart(2, "0")}`); });
  text = text.split("REDACTEDORGA").join("DEADBEEFDEADBEEFDEADBEEF");
  const data = JSON.parse(text);
  data.requests = data.requests.filter((r) => seqs.includes(Number(r.seq)));
  if (phase) {
    const cookie = data.requests[0].request_headers.cookie || "";
    data.manifest.input_state.url = data.manifest.input_state.url.replace(/phase=[^&]*/, `phase=${phase}`);
    data.manifest.input_state.storage_before.cookies = cookie.split("; ").filter(Boolean).map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1), domain: "127.0.0.1", path: "/" }));
  }
  for (const r of data.requests) {
    if (typeof r.response_body === "string") r.response_body_bytes = Buffer.byteLength(r.response_body, "utf8");
    if (typeof r.request_body === "string") r.request_body_bytes = Buffer.byteLength(r.request_body, "utf8");
  }
  data.capture.alloy_loads = data.capture.alloy_loads.slice(0, 1);
  data.capture.derivation = {
    slice: "071-93",
    source: `${src}.json (071-92 live stock capture, staged, never committed)`,
    requestSeqs: seqs,
    sourceSha256: sha256(bytes),
    tokenPolicy: `${tokens.length} distinct eventToken values replaced by redacted-event-token-NN (order of first appearance), consistently everywhere`,
    orgLabel: "REDACTEDORGA mapped to the replay harness org id DEADBEEFDEADBEEFDEADBEEF",
    script: "probes/derive-071-93-fixtures.mjs",
  };
  writeFileSync(join(OUT, `${dst}.json`), `${JSON.stringify(data, null, 2)}\n`);
  console.log(`${dst}: ${tokens.length} tokens, source sha256 ${sha256(bytes)}`);
}
