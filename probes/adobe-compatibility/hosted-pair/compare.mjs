// Stock-vs-Airlock comparison with explicit, individually justified volatility masks.
// Anything not masked below must match exactly. Identity and state values are reported as incomparable, never
// normalized away, and equality alone is never reported as parity (the result only lists the differences found).

export const REQUEST_BODY_MASKS = Object.freeze({
  ".events[0].xdm.timestamp": "event time; differs between any two runs",
  ".events[0].xdm.placeContext.localTime": "local wall-clock time; differs between any two runs",
  ".meta.queueTimeMillis": "time the event waited in Alloy's queue; scheduler timing",
});

export const REQUEST_URL_MASKS = Object.freeze({
  requestId: "random per-request id Alloy generates",
});

export const REQUEST_HEADER_MASKS = Object.freeze({
  "content-length": "derived from the body; any body difference is reported by the body comparison",
  ":path?requestId": "the :path pseudo-header repeats the request URL; its requestId is the same random per-request id the URL mask covers",
});

// The only fields that carry the page the arm loaded. The two arms legitimately load different opt-in URLs of the same
// page (stock `airlock-capture=v1`, Airlock `airlock-pair=v1&arm=airlock`), so these, and only these, are compared as
// page identities instead of as raw strings.
export const PAGE_URL_FIELDS = Object.freeze(["referer", ".events[0].xdm.web.webPageDetails.URL"]);

export const RESPONSE_HEADER_MASKS = Object.freeze({
  date: "response wall-clock time",
  "x-request-id": "random per-request id the edge generates",
  "content-length": "derived from the body; any body difference is reported by the body comparison",
});

export const INCOMPARABLE_RESPONSE_HEADERS = [/^set-cookie$/, /^x-adobe-edge$/, /^x-konductor$/];

// Fields whose values legitimately differ because each arm starts a fresh profile; they stay visible. A rule only applies
// to the handle type that owns the field and to a value of the required format: a malformed value is a difference even
// when both arms agree on it, and a same-named field under another handle type is compared exactly.
const nonEmpty = (v) => typeof v === "string" && v.length > 0;
const REQUEST_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(-[0-9a-f]{8,32})?$/i;
export const INCOMPARABLE_RESPONSE_RULES = Object.freeze([
  { re: /^\.requestId$/, type: null, valid: (v) => typeof v === "string" && REQUEST_ID.test(v) },
  { re: /^\.handle\[(\d+)\]\.payload\[\d+\]\.id$/, type: "identity:result", valid: (v) => typeof v === "string" && /^\d{18,}$/.test(v) },
  { re: /^\.handle\[(\d+)\]\.payload\[\d+\]\.(key|value)$/, type: "state:store", valid: nonEmpty },
  { re: /^\.handle\[(\d+)\]\.payload\[\d+\]\.maxAge$/, type: "state:store", valid: (v) => Number.isInteger(v) && v >= 0 },
  { re: /^\.handle\[(\d+)\]\.payload\[\d+\]\.cookies\[\d+\]\.key$/, type: "state:store", valid: nonEmpty },
  { re: /^\.handle\[(\d+)\]\.payload\[\d+\]\.cookies\[\d+\]\.value$/, type: "state:store", valid: nonEmpty },
  { re: /^\.handle\[(\d+)\]\.payload\[\d+\]\.cookies\[\d+\]\.maxAge$/, type: "state:store", valid: (v) => Number.isInteger(v) && v >= 0 },
]);
export const INCOMPARABLE_RESPONSE_PATHS = INCOMPARABLE_RESPONSE_RULES.map((r) => r.re);
const responseRule = (p, A, B) => {
  for (const r of INCOMPARABLE_RESPONSE_RULES) {
    const m = r.re.exec(p);
    if (!m) continue;
    if (r.type === null) return r;
    const t = `.handle[${m[1]}].type`;
    if (A.values[t] === r.type && B.values[t] === r.type) return r;
  }
  return null;
};

// The request echoes the profile's identity cookie back in `.meta.state.entries[i].value`. It is minted fresh per profile
// by the edge, so two honest runs can never carry the same bytes. It is validated against the SDK's real encoding
// (URL-decoded, `_`/`-` normalized, standard base64, protobuf whose first field-1 is the ECID) and then reported as
// incomparable, never as equal. Only the entry whose key is the identity key qualifies; every other state entry
// (cluster, consent, ...) and every malformed or missing value stays an exact comparison.
// The identity key is the governed org's own: derived from the pinned org id, never matched by pattern, so an
// identical identity under a foreign org (or any other key) stays an exact comparison.
export const governedIdentityKey = (orgId) => {
  const m = /^([0-9A-Fa-f]{24})@AdobeOrg$/.exec(orgId ?? "");
  return m ? `kndctr_${m[1]}_AdobeOrg_identity` : null;
};
const ENTRY_VALUE = /^\.meta\.state\.entries\.([A-Za-z0-9_]+)\.value$/;

export function isValidKndctrIdentity(value) {
  if (typeof value !== "string" || value.length === 0) return false;
  let text;
  try { text = decodeURIComponent(value); } catch { return false; }
  text = text.replace(/_/g, "/").replace(/-/g, "+");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4 !== 0) return false;
  const bytes = Buffer.from(text, "base64");
  if (bytes.length === 0 || bytes.toString("base64") !== text) return false;
  const varint = (at) => {
    let n = 0, shift = 0, i = at;
    for (; i < bytes.length && shift < 35; i++, shift += 7) { n += (bytes[i] & 0x7f) * 2 ** shift; if (!(bytes[i] & 0x80)) return { n, next: i + 1 }; }
    return null;
  };
  let at = 0;
  while (at < bytes.length) {
    const tag = varint(at);
    if (!tag) return false;
    at = tag.next;
    const field = Math.floor(tag.n / 8), wire = tag.n % 8;
    if (wire === 0) { const v = varint(at); if (!v) return false; at = v.next; }
    else if (wire === 1) at += 8;
    else if (wire === 5) at += 4;
    else if (wire === 2) {
      const len = varint(at);
      if (!len || len.next + len.n > bytes.length) return false;
      if (field === 1) return /^\d{38}$/.test(bytes.subarray(len.next, len.next + len.n).toString("utf8"));
      at = len.next + len.n;
    } else return false;
    if (at > bytes.length) return false;
  }
  return false;
}

const identityRule = { valid: isValidKndctrIdentity };
const requestBodyRule = (identityKey) => (p, A, B) => {
  const m = ENTRY_VALUE.exec(p);
  if (!m || !identityKey) return null;
  return m[1] === identityKey ? identityRule : null;
};

const kindOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

// Leaves and empty containers keep a value; `types` records the structural kind of EVERY node (containers included),
// so an empty object, an empty array and the strings "{}" / "[]" are never conflated.
export function flatten(value, path = "", out = {}, types = {}) {
  types[path] = kindOf(value);
  if (Array.isArray(value)) {
    if (value.length === 0) out[path] = "[]";
    value.forEach((v, i) => flatten(v, `${path}[${i}]`, out, types));
  } else if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length === 0) out[path] = "{}";
    for (const k of keys) flatten(value[k], `${path}.${k}`, out, types);
  } else out[path] = value;
  return out;
}

function parse(text) {
  if (typeof text !== "string") return text ?? null;
  try { return JSON.parse(text); } catch { return text; }
}

const shaped = (text) => { const types = {}; const values = flatten(parse(text), "", {}, types); return { values, types }; };
// `meta.state.entries` is a keyed list: the pinned SDK builds it from its cookie store (Object.keys order, not a contract),
// so list order carries no meaning. Server-side order semantics are NOT established by any source read here, so the raw
// order is retained in the captured bodies and only the comparison is key-aware. The entries are compared by governed key
// (cluster, consent and identity of the pinned org). A duplicate, malformed or foreign key is reported as a difference and
// the list is then left index-keyed, so nothing is hidden.
export function governedStateKeys(identityKey) {
  const m = /^(kndctr_[0-9A-Fa-f]{24}_AdobeOrg)_identity$/.exec(identityKey ?? "");
  return m ? [`${m[1]}_cluster`, `${m[1]}_consent`, identityKey] : null;
}
function shapedKeyed(text, identityKey) {
  const keys = governedStateKeys(identityKey);
  const doc = parse(text);
  const entries = doc?.meta?.state?.entries;
  const problems = [];
  let body = doc;
  if (keys && Array.isArray(entries)) {
    const seen = new Set();
    for (const [i, e] of entries.entries()) {
      const k = e && typeof e === "object" && !Array.isArray(e) ? e.key : undefined;
      if (typeof k !== "string") problems.push({ path: `.meta.state.entries[${i}]`, why: "state entry is malformed" });
      else if (!keys.includes(k)) problems.push({ path: `.meta.state.entries[${i}].key`, why: "state entry key is not governed", left: k });
      else if (seen.has(k)) problems.push({ path: `.meta.state.entries[${i}].key`, why: "duplicate state entry key", left: k });
      else seen.add(k);
    }
    if (!problems.length) body = { ...doc, meta: { ...doc.meta, state: { ...doc.meta.state, entries: Object.fromEntries(entries.map((e) => [e.key, e])) } } };
  }
  const types = {};
  return { shape: { values: flatten(body, "", {}, types), types }, problems };
}
const plain = (o) => ({ values: o, types: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, kindOf(v)])) });

// A mask never hides a malformed value: a masked field must also have its required format.
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
export const MASK_FORMATS = Object.freeze({
  ".events[0].xdm.timestamp": (v) => typeof v === "string" && ISO_TIME.test(v),
  ".events[0].xdm.placeContext.localTime": (v) => typeof v === "string" && ISO_TIME.test(v),
  ".meta.queueTimeMillis": (v) => typeof v === "number" && Number.isFinite(v) && v >= 0,
  requestId: (v) => typeof v === "string" && v.length > 0,
  date: (v) => typeof v === "string" && !Number.isNaN(Date.parse(v)),
  "x-request-id": (v) => typeof v === "string" && v.length > 0,
  "content-length": (v) => /^\d+$/.test(String(v)),
  ":path?requestId": (v) => typeof v === "string" && v.length > 0,
});

const RUN_ID = /^airlock064-[a-f0-9]{32}$/;
const STATE_ID = /^S\d+$/;
// Parse a page URL into its arm kind plus everything that must match exactly. Any selector shape other than the two
// known opt-ins, or a missing/malformed run or state, yields null (never equivalent).
export function pageUrlInfo(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const q = u.searchParams;
  const capture = q.get("airlock-capture"), pair = q.get("airlock-pair"), arm = q.get("arm");
  let kind = null;
  if (capture === "v1" && pair === null && arm === null) kind = "stock";
  else if (pair === "v1" && arm === "airlock" && capture === null) kind = "airlock";
  const run = q.get("run"), state = q.get("state");
  if (!kind || !RUN_ID.test(run ?? "") || !STATE_ID.test(state ?? "")) return null;
  const rest = new URLSearchParams();
  for (const [k, v] of q) if (!["airlock-capture", "airlock-pair", "arm", "run", "state"].includes(k)) rest.append(k, v);
  rest.sort();
  return { kind, run, state, base: `${u.origin}${u.pathname}?${rest.toString()}` };
}

// Page-URL equivalence. "arms": stock page vs Airlock page of the same run and state. "baseline": a live page vs the
// frozen capture, which was recorded in another run (and, for consent, another state) - only run/state may differ.
const pageEquivalence = (mode) => (a, b) => {
  const l = typeof a === "string" ? pageUrlInfo(a) : null, r = typeof b === "string" ? pageUrlInfo(b) : null;
  if (!l || !r || l.kind !== "stock" || l.base !== r.base) return false;
  if (mode === "arms") return r.kind === "airlock" && l.run === r.run && l.state === r.state;
  return true;
};

// Presence, structural kind and required format are checked BEFORE any mask: a field present on one side only, present
// with a different structural kind, or malformed for its mask, is always a difference. A mask or incomparable rule only
// applies to a field present on both sides with the same kind and a valid format.
function diffMaps(A, B, masks, incomparable = [], equivalences = {}) {
  const a = A.values, b = B.values;
  const result = { identical: 0, masked: [], equivalent: [], incomparable: [], different: [], malformed: [] };
  const paths = new Set([...Object.keys(A.types), ...Object.keys(B.types)]);
  for (const p of paths) {
    const inA = p in A.types, inB = p in B.types;
    if (inA !== inB) { result.different.push({ path: p, why: "present on one side only", left: inA ? a[p] : undefined, right: inB ? b[p] : undefined }); continue; }
    if (A.types[p] !== B.types[p]) { result.different.push({ path: p, why: "different structural kind", left: A.types[p], right: B.types[p] }); continue; }
    if (!(p in a) && !(p in b)) continue; // a non-empty container: its children carry the comparison
    if (p in masks) {
      const ok = MASK_FORMATS[p];
      if (!ok || !ok(a[p]) || !ok(b[p])) { const m = { path: p, why: "masked field is malformed", left: a[p], right: b[p] }; result.malformed.push(m); result.different.push(m); continue; }
      if (a[p] === b[p]) { result.identical += 1; continue; }
      result.masked.push({ path: p, reason: masks[p] });
      continue;
    }
    if (typeof incomparable === "function") {
      const rule = incomparable(p, A, B);
      if (rule) {
        if (!rule.valid(a[p]) || !rule.valid(b[p])) { const m = { path: p, why: "identity/state value is malformed", left: a[p], right: b[p] }; result.malformed.push(m); result.different.push(m); continue; }
        result.incomparable.push({ path: p, why: "fresh profile per arm; identity/state value, never treated as equal" });
        continue;
      }
    } else if (incomparable.some((re) => re.test(p))) { result.incomparable.push({ path: p, why: "fresh profile per arm; identity/state value, never treated as equal" }); continue; }
    if (a[p] === b[p]) { result.identical += 1; continue; }
    if (equivalences[p]?.(a[p], b[p])) { result.equivalent.push({ path: p, why: "same page, arm-specific opt-in selector" }); continue; }
    result.different.push({ path: p, left: a[p], right: b[p] });
  }
  return result;
}

function urlParts(url) {
  const u = new URL(url);
  const query = {};
  for (const [k, v] of u.searchParams) query[k] = v;
  return { host: u.host, path: u.pathname, query };
}

export const compareBodies = (left, right) => diffMaps(shaped(left), shaped(right), REQUEST_BODY_MASKS);

// The `:path` pseudo-header carries the request line. It must equal the request URL's own path and query, and is then
// compared per component so only its requestId is masked.
function expandPath(headers, url) {
  const out = { ...headers };
  const bad = [];
  if (":path" in out) {
    const raw = String(out[":path"]);
    const u = new URL(url);
    if (raw !== u.pathname + u.search) bad.push(":path");
    delete out[":path"];
    let p;
    try { p = new URL(raw, "https://x.invalid"); } catch { p = null; }
    out[":path"] = p ? p.pathname : raw;
    if (p) for (const [k, v] of p.searchParams) out[`:path?${k}`] = v;
  }
  return { headers: out, bad };
}

export function compareRequest(stock, airlock, { mode = "arms", identityKey = null } = {}) {
  const s = urlParts(stock.url), a = urlParts(airlock.url);
  const url = diffMaps(plain({ host: s.host, path: s.path, ...s.query }), plain({ host: a.host, path: a.path, ...a.query }), REQUEST_URL_MASKS);
  const lower = (h) => Object.fromEntries(Object.entries(h ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const eqv = pageEquivalence(mode);
  const sp = expandPath(lower(stock.headers), stock.url), ap = expandPath(lower(airlock.headers), airlock.url);
  const headers = diffMaps(plain(sp.headers), plain(ap.headers), REQUEST_HEADER_MASKS, [], { referer: eqv });
  for (const [side, bad] of [["left", sp.bad], ["right", ap.bad]]) for (const path of bad) {
    const m = { path, why: "does not match the request URL", side };
    headers.malformed.push(m); headers.different.push(m);
  }
  const L = shapedKeyed(stock.body, identityKey), R = shapedKeyed(airlock.body, identityKey);
  const body = diffMaps(L.shape, R.shape, REQUEST_BODY_MASKS, requestBodyRule(identityKey), { ".events[0].xdm.web.webPageDetails.URL": eqv });
  for (const [side, problems] of [["left", L.problems], ["right", R.problems]]) for (const pr of problems) {
    const m = { ...pr, side };
    body.malformed.push(m); body.different.push(m);
  }
  return { method: stock.method === airlock.method ? "identical" : { left: stock.method, right: airlock.method }, url, headers, body };
}

export function compareResponse(stock, airlock) {
  const body = diffMaps(shaped(stock.body), shaped(airlock.body), {}, responseRule);
  const lower = (h) => Object.fromEntries(Object.entries(h ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const headers = diffMaps(plain(lower(stock.headers)), plain(lower(airlock.headers)), RESPONSE_HEADER_MASKS, INCOMPARABLE_RESPONSE_HEADERS);
  return { status: stock.status === airlock.status ? "identical" : { left: stock.status, right: airlock.status }, headers, body };
}

// Compare one live arm with the frozen recorded S1 exchange (live drift against the baseline).
export function compareToBaseline(recorded, live, { identityKey = null } = {}) {
  return {
    request: compareRequest({ url: recorded.url, method: recorded.method, headers: recorded.request_headers, body: recorded.request_body }, live, { mode: "baseline", identityKey }),
    response: compareResponse({ status: recorded.status, headers: recorded.response_headers, body: recorded.response_body }, { status: live.status, headers: live.response_headers, body: live.response_body }),
  };
}

// Summary that is safe to print: counts and paths only, never values.
export function summarize(cmp) {
  const count = (d) => ({ identical: d.identical, masked: d.masked.length, equivalent: d.equivalent.length, malformed: d.malformed.length, incomparable: d.incomparable.length, different: d.different.map((x) => x.path) });
  return {
    method: cmp.request?.method,
    request: cmp.request && { url: count(cmp.request.url), headers: count(cmp.request.headers), body: count(cmp.request.body) },
    response: cmp.response && { status: cmp.response.status, headers: count(cmp.response.headers), body: count(cmp.response.body) },
    note: "drift: none among comparable fields; incomparable identity/state fields are unknown, not equal; not a parity claim",
  };
}
