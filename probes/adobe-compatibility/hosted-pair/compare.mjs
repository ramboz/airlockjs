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
});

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
});

// Presence, structural kind and required format are checked BEFORE any mask: a field present on one side only, present
// with a different structural kind, or malformed for its mask, is always a difference. A mask or incomparable rule only
// applies to a field present on both sides with the same kind and a valid format.
function diffMaps(A, B, masks, incomparable = []) {
  const a = A.values, b = B.values;
  const result = { identical: 0, masked: [], incomparable: [], different: [], malformed: [] };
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

export function compareRequest(stock, airlock) {
  const s = urlParts(stock.url), a = urlParts(airlock.url);
  const url = diffMaps(plain({ host: s.host, path: s.path, ...s.query }), plain({ host: a.host, path: a.path, ...a.query }), REQUEST_URL_MASKS);
  const lower = (h) => Object.fromEntries(Object.entries(h ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const headers = diffMaps(plain(lower(stock.headers)), plain(lower(airlock.headers)), REQUEST_HEADER_MASKS);
  const body = diffMaps(shaped(stock.body), shaped(airlock.body), REQUEST_BODY_MASKS);
  return { method: stock.method === airlock.method ? "identical" : { left: stock.method, right: airlock.method }, url, headers, body };
}

export function compareResponse(stock, airlock) {
  const body = diffMaps(shaped(stock.body), shaped(airlock.body), {}, responseRule);
  const lower = (h) => Object.fromEntries(Object.entries(h ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const headers = diffMaps(plain(lower(stock.headers)), plain(lower(airlock.headers)), RESPONSE_HEADER_MASKS, INCOMPARABLE_RESPONSE_HEADERS);
  return { status: stock.status === airlock.status ? "identical" : { left: stock.status, right: airlock.status }, headers, body };
}

// Compare one live arm with the frozen recorded S1 exchange (live drift against the baseline).
export function compareToBaseline(recorded, live) {
  return {
    request: compareRequest({ url: recorded.url, method: recorded.method, headers: recorded.request_headers, body: recorded.request_body }, live),
    response: compareResponse({ status: recorded.status, headers: recorded.response_headers, body: recorded.response_body }, { status: live.status, headers: live.response_headers, body: live.response_body }),
  };
}

// Summary that is safe to print: counts and paths only, never values.
export function summarize(cmp) {
  const count = (d) => ({ identical: d.identical, masked: d.masked.length, malformed: d.malformed.length, incomparable: d.incomparable.length, different: d.different.map((x) => x.path) });
  return {
    method: cmp.request?.method,
    request: cmp.request && { url: count(cmp.request.url), headers: count(cmp.request.headers), body: count(cmp.request.body) },
    response: cmp.response && { status: cmp.response.status, headers: count(cmp.response.headers), body: count(cmp.response.body) },
    note: "drift: none among comparable fields; incomparable identity/state fields are unknown, not equal; not a parity claim",
  };
}
