// ADR-0070: the forwarded form of a pending Edge-verdict request. Shared by the wrapped-SDK host (where the hub or the page seal
// decides) and the main-thread egress pump (which re-checks the same request before any fetch). One copy, DOM-free.
/**
 * ADR-0070 — the forwarded form of a pending Edge-verdict request, or null: the request is on the declared
 * path and its `consent` deep-equals a registered value. Identity is stripped (declared drop paths; state
 * entries filtered to the declared key pattern), credentials are always omitted, and any Cookie header is dropped.
 * Never throws.
 */
export function edgeForward(m, edge, expected) {
  let parsed;
  try {
    if (!new URL(m.url).pathname.endsWith(edge.path) || typeof m.body !== "string") return null;
    parsed = JSON.parse(m.body);
  } catch (e) {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || !Object.hasOwn(parsed, "consent")) return null;
  if (!expected.some((v) => jsonEqual(v, parsed.consent))) return null;
  for (const path of edge.dropPaths) {
    let node = parsed;
    for (const key of path.slice(0, -1)) node = node && typeof node === "object" ? node[key] : undefined;
    if (node && typeof node === "object") delete node[path[path.length - 1]];
  }
  const body = edgeAllowBody(parsed, edge);
  const headers = {};
  for (const [k, v] of Object.entries(m.headers || {})) if (k.toLowerCase() !== "cookie") headers[k] = v;
  return { ...m, headers, body: JSON.stringify(body), init: { ...(m.init || {}), credentials: "omit" } };
}

export const filterStateEntries = (entries, pattern) => {
  const re = new RegExp(pattern);
  return entries.filter((e) => e && typeof e.key === "string" && re.test(e.key));
};
export const isPlainJson = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const jsonLeaf = (v, depth) => {
  if (v === null || ["string", "number", "boolean"].includes(typeof v)) return typeof v !== "number" || Number.isFinite(v);
  if (depth <= 0) return false;
  if (Array.isArray(v)) return v.every((x) => jsonLeaf(x, depth - 1));
  return isPlainJson(v) && Object.values(v).every((x) => jsonLeaf(x, depth - 1));
};

/**
 * 071-53 — rebuild the exempt body from an allowlist (nothing the chamber added beside it leaves): `consent`,
 * `query: {}`, and `meta` reduced to state.domain / state.cookiesEnabled / the key-filtered state.entries (omitted when absent)
 * and the stock consent-call fields configOverrides (a bounded plain JSON object), sdkConfig.datastream.original and queueTimeMillis.
 */
function edgeAllowBody(parsed, edge) {
  const meta = {};
  const src = isPlainJson(parsed.meta) ? parsed.meta : {};
  const st = isPlainJson(src.state) ? src.state : {};
  const state = {};
  if (typeof st.domain === "string") state.domain = st.domain;
  if (typeof st.cookiesEnabled === "boolean") state.cookiesEnabled = st.cookiesEnabled;
  if (Array.isArray(st.entries)) state.entries = filterStateEntries(st.entries, edge.filterEntries.keyPattern);
  if (Object.keys(state).length) meta.state = state;
  const co = src.configOverrides;
  if (isPlainJson(co) && jsonLeaf(co, 4) && JSON.stringify(co).length <= 4096) meta.configOverrides = co;
  const orig = isPlainJson(src.sdkConfig) && isPlainJson(src.sdkConfig.datastream) ? src.sdkConfig.datastream.original : undefined;
  if (typeof orig === "string") meta.sdkConfig = { datastream: { original: orig } };
  if (typeof src.queueTimeMillis === "number" && Number.isFinite(src.queueTimeMillis)) meta.queueTimeMillis = src.queueTimeMillis;
  return { consent: parsed.consent, query: {}, meta };
}

/** Deep equality for JSON values: object key order is ignored, array order is kept. */
export function jsonEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => jsonEqual(v, b[i]));
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && jsonEqual(a[k], b[k]));
}
