// 071-70 (ADR-0073): the local receiving sink, an ADR-0039 evidence layer. Test/harness code only.
//
// A Node http server bound to 127.0.0.1 only. The browser never talks to it: the test's route handler for an
// Edge host relays the intercepted request here with Node's http.request to loopback (never route.fetch()),
// and fulfils with what the sink answers, so the offline guard (071-56) still classifies every body.
//
// The sink answers only from a recorded fixture, byte-equal, by the written matching rule:
//   key = method + endpoint kind + origin+pathname (so the host) + shape class
// The URL query is excluded, so `requestId` and `configId` never take part. The next unserved recorded request
// with the same key is served in recording order, per arm. No match is a refusal with a `no-recorded-match`
// record: never a nearest body, never a synthetic `{}`. Lossy-stored binary bodies and bodiless recordings
// are never served.
import http from "node:http";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { recordViolation } from "./offline-guard.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const FIXTURES_DIR = join(ROOT, "test/fixtures/adobe-capture");
export const BIND_HOST = "127.0.0.1";
export const PINNED_BUNDLE_SHA256 = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";
const RELAY_PATH = "/__airlock-sink/relay";
const sha256 = (v) => createHash("sha256").update(v).digest("hex");

// Transport framing is not part of the recorded answer the client acts on (same drop list as the 071-56 replay).
const DROPPED_HEADERS = /^(content-encoding|content-length|set-cookie|date|server|via|strict-transport-security)$/i;
// 071-123 (OD-14, E-36.2 only): the two recorded ID-sync image hops the sink can never answer. Used only when a test opts in.
const ID_SYNC_HOPS = [
  { origin: "https://cm.everesttech.net", path: /^\/cm\/dd$/ },
  { origin: "https://dpm.demdex.net", path: /^\/ibs(?::|$)/ },
];
const BINARY_TYPE = /^(image|audio|video|font)\/|application\/(octet-stream|pdf|zip)/i;

/** The endpoint kind from host and pathname; unknown endpoints are keyed by method, host and pathname alone. */
export function endpointKind(url) {
  const { pathname } = new URL(url);
  if (/\/ee\/(?:[^/]+\/)?v\d+\/interact$/.test(pathname)) return "interact";
  if (/\/ee\/(?:[^/]+\/)?v\d+\/collect$/.test(pathname)) return "collect";
  if (/\/privacy\/set-consent$/.test(pathname)) return "privacy/set-consent";
  if (/\/identity\/acquire$/.test(pathname)) return "identity/acquire";
  return "other";
}

/** The shape class of a request body for the kinds that have one (ADR-0073 Section B). */
export function shapeClass(kind, body) {
  if (kind === "identity/acquire" || kind === "other") return "-";
  let parsed;
  try { parsed = JSON.parse(body); } catch { return "unparseable"; }
  if (!parsed || typeof parsed !== "object") return "unparseable";
  if (kind === "privacy/set-consent") {
    const consent = Array.isArray(parsed.consent) ? parsed.consent : [];
    return `consent:${consent.map((c) => `${c && c.standard}/${c && c.version}/${c && c.value && c.value.general}`).join(",")}`;
  }
  const events = Array.isArray(parsed.events) ? parsed.events : [];
  const types = events.map((e) => (e && e.xdm && e.xdm.eventType) || "");
  const personalization = Boolean(parsed.query && parsed.query.personalization);
  return `events:${types.join(",")}|personalization:${personalization}`;
}

/** method + endpoint kind + origin+pathname + shape class. The query string never enters the key. */
export function matchKey(method, url, body) {
  const u = new URL(url);
  const kind = endpointKind(url);
  return `${String(method).toUpperCase()} ${kind} ${u.origin}${u.pathname} ${shapeClass(kind, body)}`;
}

/** Why a recorded entry can never be served, or null when it is servable. */
export function exclusionReason(entry) {
  if (entry.failure) return null;
  const body = entry.response_body;
  if (typeof body !== "string") return "no-body";
  const type = String((entry.response_headers && entry.response_headers["content-type"]) || "");
  if (BINARY_TYPE.test(type)) return "lossy-binary";
  if (entry.response_body_truncated || Buffer.byteLength(body, "utf8") !== entry.response_body_bytes) return "lossy-length";
  return null;
}

export function loadFixtureFile(name, dir = FIXTURES_DIR) {
  const path = join(dir, `${name}.json`);
  const bytes = readFileSync(path);
  return { name, path: `test/fixtures/adobe-capture/${name}.json`, sha256: sha256(bytes), data: JSON.parse(bytes) };
}

/** Condition 2 of ADR-0073 (a): a captured_at and every alloy load on the pinned bundle. */
export function assertValidRecording(fixture) {
  const { manifest, capture } = fixture.data;
  if (!manifest || !manifest.captured_at) throw new Error(`sink: ${fixture.name} has no captured_at`);
  const loads = (capture && capture.alloy_loads) || [];
  if (!loads.length || loads.some((l) => l.sha256 !== PINNED_BUNDLE_SHA256)) throw new Error(`sink: ${fixture.name} is not recorded on the pinned bundle ${PINNED_BUNDLE_SHA256}`);
}

/** Index the recorded requests of one fixture, in recording order, with the entries that can never be served. */
export function indexFixture(fixture) {
  const pageHost = new URL(fixture.data.manifest.input_state.url).host;
  const entries = [];
  const excluded = [];
  for (const r of fixture.data.requests) {
    if (new URL(r.url).host === pageHost) continue;
    const reason = exclusionReason(r);
    if (reason) { excluded.push({ seq: r.seq, url: `${new URL(r.url).origin}${new URL(r.url).pathname}`, reason }); continue; }
    entries.push({ seq: r.seq, key: matchKey(r.method, r.url, r.request_body), entry: r });
  }
  return { entries, excluded, hosts: new Set(fixture.data.requests.filter((r) => new URL(r.url).host !== pageHost).map((r) => new URL(r.url).hostname)) };
}

/** The excluded (never servable) entry of the fixture that a live GET to an ID-sync hop corresponds to, or null. */
function idSyncHop({ method, url }, index) {
  if (String(method).toUpperCase() !== "GET") return null;
  const u = new URL(url);
  if (!ID_SYNC_HOPS.some((h) => h.origin === u.origin && h.path.test(u.pathname))) return null;
  return index.excluded.find((e) => e.url === `${u.origin}${u.pathname}`) || null;
}

const configIdOf = (url) => { try { return new URL(url).searchParams.get("configId"); } catch { return null; } };

/**
 * Start a sink for one named fixture. `await sink.close()` when done.
 * `idSyncFailure: true` is an explicit, per-sink opt-in (default off) used by the 071-123 test only. With it, a GET to one of the two
 * ID-sync image hops that THIS fixture recorded and the sink can never serve (`no-body`, `lossy-binary`) is aborted and kept in the ledger
 * as `constructed-failure`: a failure the test builds, not one the recording contains. Every other unmatched request is still refused.
 * @param {{ fixture: string, arms?: string[], dir?: string, idSyncFailure?: boolean }} opts
 */
export async function createSink({ fixture: fixtureName, dir, idSyncFailure = false } = {}) {
  const fixture = loadFixtureFile(fixtureName, dir);
  assertValidRecording(fixture);
  const index = indexFixture(fixture);
  const served = new Set();
  const records = [];
  let intercepted = 0;
  let received = 0;

  const answer = (meta, n) => {
    const key = matchKey(meta.method, meta.url, meta.body);
    const host = new URL(meta.url).hostname;
    const base = { n, arm: meta.arm, method: meta.method, intendedHost: host, intendedUrl: `${new URL(meta.url).origin}${new URL(meta.url).pathname}`, matchKey: key, liveConfigId: configIdOf(meta.url) };
    const hit = index.entries.find((e) => e.key === key && !served.has(`${meta.arm}:${e.seq}`));
    if (!hit && idSyncFailure === true) {
      const recordedHop = idSyncHop(meta, index);
      if (recordedHop) {
        records.push({ ...base, outcome: "constructed-failure", reason: "test-constructed-id-sync-failure", fixture: fixture.path, fixtureSha256: fixture.sha256, requestSeq: recordedHop.seq, unservable: recordedHop.reason, bodySha256: null });
        return { outcome: "failure" };
      }
    }
    if (!hit) {
      records.push({ ...base, outcome: "refused", reason: "no-recorded-match" });
      return { outcome: "refused", reason: "no-recorded-match", key };
    }
    served.add(`${meta.arm}:${hit.seq}`);
    const r = hit.entry;
    const common = {
      ...base,
      fixture: fixture.path,
      fixtureSha256: fixture.sha256,
      requestSeq: hit.seq,
      capturedAt: fixture.data.manifest.captured_at,
      bundleSha256: PINNED_BUNDLE_SHA256,
      recordedConfigId: configIdOf(r.url),
    };
    if (r.failure) {
      records.push({ ...common, outcome: "recorded-failure", bodySha256: null });
      return { outcome: "failure" };
    }
    const bodyBytes = Buffer.from(r.response_body, "utf8");
    records.push({ ...common, outcome: "served", bodySha256: sha256(bodyBytes) });
    const headers = Object.fromEntries(Object.entries(r.response_headers || {}).filter(([k]) => !DROPPED_HEADERS.test(k)));
    return { outcome: "served", status: r.status, headers, bodyB64: bodyBytes.toString("base64") };
  };

  const server = http.createServer((req, res) => {
    const n = ++received;
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      let out;
      try {
        if (req.url !== RELAY_PATH) throw new Error("not-a-relay");
        const meta = {
          method: decodeURIComponent(req.headers["x-airlock-method"] || ""),
          url: decodeURIComponent(req.headers["x-airlock-url"] || ""),
          arm: decodeURIComponent(req.headers["x-airlock-arm"] || "default"),
          body: Buffer.concat(chunks).toString("utf8"),
        };
        out = answer(meta, n);
      } catch (e) {
        records.push({ n, arm: null, intendedHost: null, outcome: "refused", reason: String(e.message) });
        out = { outcome: "refused", reason: String(e.message) };
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(out));
    });
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, BIND_HOST, resolve); });
  const bound = server.address();
  const boundAddress = bound.address;
  const port = bound.port;

  const relay = (meta) => new Promise((resolve, reject) => {
    const req = http.request({ host: BIND_HOST, port, method: "POST", path: RELAY_PATH, agent: false, headers: {
      "x-airlock-method": encodeURIComponent(meta.method),
      "x-airlock-url": encodeURIComponent(meta.url),
      "x-airlock-arm": encodeURIComponent(meta.arm || "default"),
    } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))));
    });
    req.on("error", reject);
    req.end(meta.body == null ? "" : meta.body);
  });

  const sink = {
    fixture,
    /** The address the server is bound to right now. */
    get address() { return server.address().address; },
    /**
     * Take one intercepted Edge-host request through the sink. Returns the sink's answer:
     * `{ outcome: "served", status, headers, body: Buffer }`, `{ outcome: "failure" }` (a recorded blocked request) or
     * `{ outcome: "refused", reason: "no-recorded-match", key }`. (`failure` also answers an opted-in, fixture-recorded ID-sync hop.)
     */
    async handle({ method, url, body = null, arm = "default" }) {
      intercepted += 1;
      const out = await relay({ method, url, body, arm });
      return out.outcome === "served" ? { ...out, body: Buffer.from(out.bodyB64, "base64") } : out;
    },
    /** Fulfil or abort a (guard-wrapped) Playwright route through the sink. A refusal aborts and is kept in the ledger. */
    async fulfillRoute(route, { arm = "default" } = {}) {
      const req = route.request();
      const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
      if (out.outcome === "served") return route.fulfill({ status: out.status, headers: out.headers, body: out.body });
      // A refusal fails the test by itself (ADR-0073 (b)): the guard records it as a violation.
      if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
      return route.abort("blockedbyclient");
    },
    refusals: () => records.filter((r) => r.outcome === "refused"),
    /** Fail a test with the refusal records (the row stays open with category no-recorded-body). */
    assertNoRefusals() {
      const r = sink.refusals();
      if (r.length) throw new Error(`sink: ${r.length} no-recorded-match refusal(s): ${r.map((x) => x.matchKey || x.reason).join("; ")}`);
    },
    /** The sink receipt cross-check (ADR-0073 (c)3). */
    receipt() {
      const problems = [];
      if (boundAddress !== BIND_HOST) problems.push(`bound address ${boundAddress} is not ${BIND_HOST}`);
      if (server.address() && server.address().address !== boundAddress) problems.push("bound address changed");
      if (received !== intercepted) problems.push(`received ${received} != relayed ${intercepted}`);
      const hosts = [...index.hosts];
      for (const r of records) if (!r.intendedHost || !hosts.includes(r.intendedHost)) problems.push(`request ${r.n} intended host ${r.intendedHost} is not in the recorded host set`);
      return { ok: problems.length === 0, problems };
    },
    assertReceipt() {
      const { ok, problems } = sink.receipt();
      if (!ok) throw new Error(`sink receipt: ${problems.join("; ")}`);
    },
    /** The sink ledger: bound address, counts, and one record per request. */
    ledger() {
      return {
        schema: "airlock-sink-ledger/1",
        boundAddress,
        port,
        received,
        relayed: intercepted,
        served: records.filter((r) => r.outcome === "served").length,
        recordedFailures: records.filter((r) => r.outcome === "recorded-failure").length,
        ...(idSyncFailure ? { constructedFailures: records.filter((r) => r.outcome === "constructed-failure").length } : {}),
        refused: records.filter((r) => r.outcome === "refused").length,
        recordedHosts: [...index.hosts].sort(),
        excluded: index.excluded,
        records: records.map((r) => ({ ...r })),
      };
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
  return sink;
}

/** Write `sink-ledger-<slice>.json` into `dir`; returns its path and sha256 (the run record carries the hash). */
export function writeSinkLedger(slice, ledger, dir) {
  const text = `${JSON.stringify(ledger, null, 2)}\n`;
  const path = join(dir, `sink-ledger-${slice}.json`);
  writeFileSync(path, text);
  return { path, sha256: sha256(text) };
}

/** The fields the run record gains (ADR-0073 (c)4). `launchArgs` is `launchArgsUsed()` from the offline guard. */
export function runRecordFields({ ledger, ledgerSha256, launchArgs, outbound = 0 }) {
  const unmatched = ledger.records.filter((r) => r.outcome === "refused");
  return {
    launchArgs: [...launchArgs],
    sinkLedgerSha256: ledgerSha256,
    sinkBoundAddress: ledger.boundAddress,
    sinkReceived: ledger.received,
    outbound,
    unmatched: unmatched.length === 0 ? 0 : unmatched.map((r) => r.matchKey || r.reason),
    bundleSha256: PINNED_BUNDLE_SHA256,
  };
}
