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

// Fields whose values legitimately differ because each arm starts a fresh profile; they stay visible.
export const INCOMPARABLE_RESPONSE_PATHS = [
  /^\.requestId$/,
  /^\.handle\[\d+\]\.payload\[\d+\]\.id$/,
  /^\.handle\[\d+\]\.payload\[\d+\]\.key$/,
  /^\.handle\[\d+\]\.payload\[\d+\]\.value$/,
  /^\.handle\[\d+\]\.payload\[\d+\]\.maxAge$/,
  /^\.handle\[\d+\]\.payload\[\d+\]\.cookies\[\d+\]\./,
  /^\.handle\[\d+\]\.payload\[\d+\]\.scopeDetails/,
];

export function flatten(value, path = "", out = {}) {
  if (Array.isArray(value)) {
    if (value.length === 0) out[path] = "[]";
    value.forEach((v, i) => flatten(v, `${path}[${i}]`, out));
  } else if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length === 0) out[path] = "{}";
    for (const k of keys) flatten(value[k], `${path}.${k}`, out);
  } else out[path] = value;
  return out;
}

function parse(text) {
  if (typeof text !== "string") return text ?? null;
  try { return JSON.parse(text); } catch { return text; }
}

// Presence and shape are checked BEFORE any mask: a field present on one side only, or present with a different type,
// is always a difference. A mask or incomparable rule applies only to a field present on both sides with the same shape.
function diffMaps(a, b, masks, incomparable = []) {
  const result = { identical: 0, masked: [], incomparable: [], different: [] };
  for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const inA = p in a, inB = p in b;
    if (inA !== inB) { result.different.push({ path: p, why: "present on one side only", left: inA ? a[p] : undefined, right: inB ? b[p] : undefined }); continue; }
    if (a[p] === b[p]) { result.identical += 1; continue; }
    if (typeof a[p] !== typeof b[p]) { result.different.push({ path: p, why: "different shape", left: a[p], right: b[p] }); continue; }
    if (p in masks) { result.masked.push({ path: p, reason: masks[p] }); continue; }
    if (incomparable.some((re) => re.test(p))) { result.incomparable.push({ path: p, why: "fresh profile per arm; identity/state value" }); continue; }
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

export function compareRequest(stock, airlock) {
  const s = urlParts(stock.url), a = urlParts(airlock.url);
  const url = diffMaps({ host: s.host, path: s.path, ...s.query }, { host: a.host, path: a.path, ...a.query }, REQUEST_URL_MASKS);
  const lower = (h) => Object.fromEntries(Object.entries(h ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const headers = diffMaps(lower(stock.headers), lower(airlock.headers), REQUEST_HEADER_MASKS);
  const body = diffMaps(flatten(parse(stock.body)), flatten(parse(airlock.body)), REQUEST_BODY_MASKS);
  return { method: stock.method === airlock.method ? "identical" : { left: stock.method, right: airlock.method }, url, headers, body };
}

export function compareResponse(stock, airlock) {
  const body = diffMaps(flatten(parse(stock.body)), flatten(parse(airlock.body)), {}, INCOMPARABLE_RESPONSE_PATHS);
  const lower = (h) => Object.fromEntries(Object.entries(h ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const headers = diffMaps(lower(stock.headers), lower(airlock.headers), RESPONSE_HEADER_MASKS, INCOMPARABLE_RESPONSE_HEADERS);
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
  const count = (d) => ({ identical: d.identical, masked: d.masked.length, incomparable: d.incomparable.length, different: d.different.map((x) => x.path) });
  return {
    method: cmp.request?.method,
    request: cmp.request && { url: count(cmp.request.url), headers: count(cmp.request.headers), body: count(cmp.request.body) },
    response: cmp.response && { status: cmp.response.status, headers: count(cmp.response.headers), body: count(cmp.response.body) },
    note: "listing differences only; absence of differences is not a parity claim",
  };
}
