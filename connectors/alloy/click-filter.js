// ADR-0074 / spec 071-84: the link-click filters (`clickCollection.filterClickDetails` and the deprecated `onBeforeLinkClickSend`)
// come from the chamber config file, so they run here in the chamber, never on the main thread. The main thread sends a plain-data
// copy of the click details (`clickedElement` is a plain snapshot, not a node: a documented divergence from stock) and gets back a
// plain-data verdict. Pure functions; no DOM, no globals.

const OMIT = Symbol("omit");
const isDomLike = (v) => typeof v.nodeType === "number" && typeof v.nodeName === "string";
const PRIMITIVE = ["string", "number", "boolean"];
export const MODERN_KEYS = ["pageName", "pageIDType", "linkUrl", "linkType", "linkRegion", "linkName"];

// A filter's replacement xdm/data may only carry plain data. Functions, symbols, class instances, DOM-like objects and the
// given nodes are omitted; `__proto__` keys are dropped; a cycle or excess depth throws.
export function dataOnly(v, nodes, seen, depth = 0) {
  if (depth > 20) throw new Error("replacement is nested too deeply");
  if (v === null || PRIMITIVE.includes(typeof v)) return v;
  if (typeof v !== "object" || nodes.includes(v)) return OMIT;
  if (seen.includes(v)) throw new Error("replacement contains a cycle");
  if (Array.isArray(v)) {
    seen.push(v);
    const arr = [];
    for (let i = 0; i < v.length; i++) { const c = dataOnly(v[i], nodes, seen, depth + 1); arr.push(c === OMIT ? null : c); }
    seen.pop();
    return arr;
  }
  const proto = Object.getPrototypeOf(v);
  if ((proto !== Object.prototype && proto !== null) || isDomLike(v)) return OMIT;
  seen.push(v);
  const out = {};
  for (const k of Object.keys(v)) {
    if (k === "__proto__") continue;
    const c = dataOnly(v[k], nodes, seen, depth + 1);
    if (c !== OMIT) Object.defineProperty(out, k, { value: c, enumerable: true, writable: true, configurable: true });
  }
  seen.pop();
  return out;
}

// Absent (null/undefined) stays absent; anything else must be a plain-data object, or this throws.
export function plainObject(v, nodes = []) {
  if (v === undefined || v === null) return undefined;
  const c = dataOnly(v, nodes, []);
  if (c === OMIT || c === null || typeof c !== "object" || Array.isArray(c)) throw new Error("replacement is not a plain-data object");
  return c;
}

const message = (e) => (e && e.message ? e.message : String(e));

/**
 * Run the filter for one click. `filters` is `{ modern, legacy }` (functions or undefined); the modern one wins when both are set.
 * `req` is `{ kind, props, xdm, data, element }`. Returns a plain-data verdict:
 *  - `{ result: "none" }` no filter is configured
 *  - `{ result: "drop" }` the filter returned the literal false
 *  - `{ result: "threw", option, message }` the filter threw
 *  - `{ result: "invalid", option, reason }` the filter left a result that is not plain data
 *  - `{ result: "keep", props }` (modern) the six properties after the filter, non-primitive values read as null
 *  - `{ result: "keep", xdm, data }` (legacy) the plain-data xdm and data after the filter
 */
export function runLinkFilter(filters, req) {
  const modern = typeof filters.modern === "function" ? filters.modern : null;
  const legacy = !modern && typeof filters.legacy === "function" ? filters.legacy : null;
  if (!modern && !legacy) return { result: "none" };
  const option = modern ? "filterClickDetails" : "onBeforeLinkClickSend";
  const call = (fn, arg) => {
    try { return { value: fn(arg) }; } catch (e) { return { threw: message(e) }; }
  };
  if (modern) {
    const f = { ...req.props, clickedElement: req.element };
    const r = call(modern, f);
    if (r.threw !== undefined) return { result: "threw", option, message: r.threw };
    if (r.value === false) return { result: "drop" };
    const props = {};
    try {
      for (const k of Object.keys(req.props)) { const v = f[k]; props[k] = v === undefined || v === null || PRIMITIVE.includes(typeof v) ? v : null; }
    } catch (e) {
      return { result: "invalid", option, reason: `${option} left properties that could not be read (${message(e)}); the link click was not sent` };
    }
    return { result: "keep", props };
  }
  const opts = { clickedElement: req.element };
  if (req.xdm) opts.xdm = req.xdm;
  if (req.data) opts.data = req.data;
  const r = call(legacy, opts);
  if (r.threw !== undefined) return { result: "threw", option, message: r.threw };
  if (r.value === false) return { result: "drop" };
  try {
    return { result: "keep", xdm: plainObject(opts.xdm), data: plainObject(opts.data) };
  } catch (e) {
    return { result: "invalid", option, reason: `${option} left an xdm/data that is not plain data (${e.message}); the link click was not sent` };
  }
}
