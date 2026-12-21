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

/**
 * 068-02 — parse a request that matches a connector's declared opt-out signal (URL path suffix plus
 * one body value equal to the refusal marker), or null. Vendor-neutral. Never throws.
 * @param {{ url: string, body?: string }} m
 * @param {{ path: string, match: { path: readonly (string | number)[], equals: string } }} optOut
 * @returns {object|null} the parsed body
 */
export function optOutParse(m, optOut) {
  let pathname;
  try {
    pathname = new URL(m.url).pathname;
  } catch (e) {
    return null;
  }
  if (!pathname.endsWith(optOut.path) || typeof m.body !== "string") return null;
  let parsed;
  try {
    parsed = JSON.parse(m.body);
  } catch (e) {
    return null;
  }
  // A "*" step matches any array element (ADR-0070: the refusal is found by content, not position).
  const find = (node, steps) => {
    if (!steps.length) return node === optOut.match.equals;
    if (node == null || typeof node !== "object") return false;
    const [key, ...rest] = steps;
    if (key === "*") return Array.isArray(node) && node.some((x) => find(x, rest));
    return find(node[key], rest);
  };
  return find(parsed, optOut.match.path) ? parsed : null;
}

/**
 * 068-02 + 068-03 — build the forwarded form of an opt-out request, or null. The connector declares
 * the signal and the only top-level body keys that may leave; the adapter registers the `consent`
 * value(s) expected on the wire (opaque to core). The request is forwarded only when its `consent`
 * deep-equals one of them. Never throws; anything else returns null (stays held).
 * @param {{ url: string, body?: string }} m
 * @param {{ path: string, match: { path: readonly (string | number)[], equals: string }, forward: readonly string[] }} optOut
 * @param {readonly unknown[]} expected
 * @returns {object|null}
 */
export function optOutForward(m, optOut, expected, companions = []) {
  const parsed = optOutParse(m, optOut);
  if (!parsed || !Object.hasOwn(parsed, "consent")) return null;
  if (!expected.some((v) => jsonEqual(v, parsed.consent))) return null;
  const kept = {};
  for (const key of optOut.forward) if (Object.hasOwn(parsed, key)) kept[key] = parsed[key];
  // 071-52: a checked key leaves only as the registered value the wire contains, never as the chamber built it.
  for (const key of optOut.forwardChecked || []) {
    if (!Object.hasOwn(parsed, key)) continue;
    const candidates = [];
    expected.forEach((v, i) => {
      if (!jsonEqual(v, parsed.consent)) return;
      const list = companions[i] && companions[i][key];
      if (Array.isArray(list)) candidates.push(...list);
    });
    const chosen = pickContained(candidates, parsed[key]);
    if (chosen !== undefined) kept[key] = chosen;
  }
  // 071-53: stored entries leave filtered to the declared key pattern, as on the Edge-verdict request (credentials are kept: ADR-0062 forwards the refusal so Adobe can link it).
  const fe = optOut.filterEntries;
  const st = kept.meta && isPlainJson(kept.meta) && isPlainJson(kept.meta.state) ? kept.meta.state : null;
  if (fe && st && Array.isArray(st.entries)) kept.meta = { ...kept.meta, state: { ...st, entries: filterStateEntries(st.entries, fe.keyPattern) } };
  return { ...m, body: JSON.stringify(kept) };
}

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** `a` is contained in `b`: per key, `a`'s list is a sub-multiset of `b`'s (order-free, duplicates counted). */
export function mapContainedIn(a, b) {
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  return Object.keys(a).every((k) => {
    if (!Array.isArray(a[k]) || !Array.isArray(b[k])) return false;
    const pool = [...b[k]];
    return a[k].every((item) => {
      const at = pool.findIndex((x) => jsonEqual(x, item));
      if (at < 0) return false;
      pool.splice(at, 1);
      return true;
    });
  });
}

/** The maximal registered map the wire map contains (not strictly contained in another contained map); ties to the newest. */
export function pickContained(registered, wire) {
  const contained = registered.filter((r) => mapContainedIn(r, wire));
  const maximal = contained.filter((r) => !contained.some((o) => mapContainedIn(r, o) && !mapContainedIn(o, r)));
  return maximal.length ? maximal[maximal.length - 1] : undefined;
}

