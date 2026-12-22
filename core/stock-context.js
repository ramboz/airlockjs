// Stock-context channel (spec 067-07, ADR-0062 point 2).
//
// A stock vendor tag reads page values the chamber cannot see (it has no DOM,
// ADR-0014): URL, referrer, screen, browser details, local time. The main
// thread collects them here and sends them across the airlock on a dedicated
// `{ type: "stock-context", context }` message. This channel is NOT the
// projection snapshot: the snapshot stays default-deny (ADR-0003), and
// nothing here touches it.
//
// SHAPE (vendor-neutral; each vendor maps groups to its own fields, 067-08
// for Alloy). Every group is a flat record of primitives or string arrays, so
// the whole object is structured-cloneable:
//   web          url, origin, protocol, host, hostname, pathname, search, hash,
//                referrer, title
//   device       screenWidth, screenHeight, screenOrientation, colorDepth,
//                pixelRatio
//   environment  viewportWidth, viewportHeight, visibilityState, userAgent, language,
//                languages, cookieEnabled, doNotTrack, platform, mobile, brands
//   placeContext localTime (ISO 8601 with offset), timezoneOffset (minutes,
//                `Date#getTimezoneOffset` sign), timeZone
// A field the page cannot supply is omitted, never faked.
//
// NARROWING: a site passes `groups` (a list of group names). Value governance
// is opt-in through `denylist` (note: `url`, `search`, `hash` and `referrer`
// carry raw query and fragment values, so a site that wants those governed
// denies each of them) (bare group-field names, or `group.field`
// paths, same match rules as core/payload-governance.js). The built-in
// credentials denylist always applies: a credentials-named field never
// crosses.
//
// COST: collection is a handful of property reads, runs at boot and on
// throttled change events, never inside a capture handler (ADR-0002).
//
// The module has no module-level ambient access: every global is read from
// the injected `win`, so it is testable under Node.
import { DEFAULT_DENYLIST, governPayload } from "./payload-governance.js";

export const STOCK_CONTEXT_MESSAGE = "stock-context";
export const STOCK_CONTEXT_GROUPS = Object.freeze(["web", "device", "environment", "placeContext"]);

const pick = (out, key, value) => {
  if (value !== undefined && value !== null && value !== "") out[key] = value;
};

function webGroup(win) {
  const out = {};
  const loc = win.location;
  if (loc) {
    pick(out, "url", loc.href);
    pick(out, "origin", loc.origin);
    pick(out, "protocol", loc.protocol);
    pick(out, "host", loc.host);
    pick(out, "hostname", loc.hostname);
    pick(out, "pathname", loc.pathname);
    pick(out, "search", loc.search);
    pick(out, "hash", loc.hash);
  }
  const doc = win.document;
  if (doc) {
    // An empty referrer is a real value Alloy reads (`webReferrer.URL: ""`), not an absent one.
    if (typeof doc.referrer === "string") out.referrer = doc.referrer;
    pick(out, "title", doc.title);
  }
  return out;
}

const ORIENTATIONS = ["portrait", "landscape"];

// A recognized `screen.orientation.type` passes through as given; otherwise the page's
// orientation media queries answer, portrait first. Any trouble drops only this field.
function screenOrientation(win, screen) {
  const type = screen.orientation && screen.orientation.type;
  if (typeof type === "string" && ORIENTATIONS.includes(type.split("-")[0])) return type;
  try {
    const matchMedia = win.matchMedia;
    if (typeof matchMedia !== "function") return undefined;
    for (const name of ORIENTATIONS) {
      const result = matchMedia.call(win, `(orientation: ${name})`);
      const matches = result && typeof result === "object" ? result.matches : undefined;
      if (typeof matches !== "boolean") throw new TypeError("malformed");
      if (matches) return name;
    }
  } catch {
    console.warn("airlock: stock-context orientation fallback unavailable; screenOrientation omitted");
  }
  return undefined;
}

function deviceGroup(win) {
  const out = {};
  const s = win.screen;
  if (s) {
    pick(out, "screenWidth", s.width);
    pick(out, "screenHeight", s.height);
    pick(out, "screenOrientation", screenOrientation(win, s));
    pick(out, "colorDepth", s.colorDepth);
  }
  pick(out, "pixelRatio", win.devicePixelRatio);
  return out;
}

function environmentGroup(win) {
  const out = {};
  // Stock Alloy reads `documentElement.clientWidth/Height` (the viewport without a scrollbar).
  const root = win.document && win.document.documentElement;
  // A measured zero is kept; any other falsy root value falls back to the window.
  const rootWidth = root && root.clientWidth;
  const rootHeight = root && root.clientHeight;
  pick(out, "viewportWidth", rootWidth === 0 || rootWidth ? rootWidth : win.innerWidth);
  pick(out, "viewportHeight", rootHeight === 0 || rootHeight ? rootHeight : win.innerHeight);
  pick(out, "visibilityState", win.document && win.document.visibilityState);
  const n = win.navigator;
  if (n) {
    pick(out, "userAgent", n.userAgent);
    pick(out, "language", n.language);
    if (Array.isArray(n.languages) || (n.languages && typeof n.languages.length === "number")) {
      out.languages = Array.from(n.languages);
    }
    if (typeof n.cookieEnabled === "boolean") out.cookieEnabled = n.cookieEnabled;
    pick(out, "doNotTrack", n.doNotTrack);
    const uad = n.userAgentData;
    if (uad) {
      pick(out, "platform", uad.platform);
      if (typeof uad.mobile === "boolean") out.mobile = uad.mobile;
      if (Array.isArray(uad.brands)) out.brands = uad.brands.map((b) => `${b.brand}/${b.version}`);
    }
  }
  return out;
}

const pad = (n, w = 2) => String(Math.abs(n)).padStart(w, "0");

function placeContextGroup(now) {
  const d = now();
  const off = d.getTimezoneOffset();
  const sign = off > 0 ? "-" : "+";
  const local =
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}` +
    `${sign}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
  const out = { localTime: local, timezoneOffset: off };
  try {
    pick(out, "timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    // no Intl: omit rather than fake
  }
  return out;
}

const COLLECTORS = {
  web: (win) => webGroup(win),
  device: (win) => deviceGroup(win),
  environment: (win) => environmentGroup(win),
  placeContext: (_win, now) => placeContextGroup(now),
};

/**
 * Collect the stock-read page context on the main thread.
 *
 * @param {{ groups?: readonly string[], denylist?: readonly string[], builtin?: readonly string[], win?: object, now?: () => Date }} [opts]
 *   `groups` defaults to every group (the stock default). Unknown names are
 *   ignored. `denylist` extends the built-in credentials denylist.
 * @returns {Record<string, Record<string, unknown>>} only the requested groups
 */
export function collectStockContext({ groups = STOCK_CONTEXT_GROUPS, denylist = [], win = globalThis, now = () => new Date(), builtin = DEFAULT_DENYLIST } = {}) {
  const wanted = Array.isArray(groups) ? groups.filter((g) => Object.hasOwn(COLLECTORS, g)) : [];
  const context = {};
  for (const group of new Set(wanted)) {
    let record;
    try {
      record = COLLECTORS[group](win, now);
    } catch {
      record = {}; // a throwing page getter must not break boot
    }
    context[group] = record;
  }
  return governStockContext(context, denylist, builtin);
}

/**
 * The context the page's listed groups send, governed by the denylist. `web` is always collected for the host identity the cookie scope needs; when the
 * site did not list it, only those four fields cross, never the URL or title, and the referrer only when `oneTimeAnalyticsReferrer` is listed (SR-30.6).
 * One function for core (before each event) and for the head's early collection, so the two cannot drift.
 */
export function collectGovernedStock({ groups = [], denylist = [], builtin = DEFAULT_DENYLIST, win = globalThis, now } = {}) {
  const withHost = groups.includes("web") ? groups : [...groups, "web"];
  const collected = collectStockContext({ groups: withHost, denylist, builtin, win, ...(now ? { now } : {}) });
  if (!groups.includes("web") && collected.web) {
    const keep = ["origin", "protocol", "host", "hostname", ...(groups.includes("oneTimeAnalyticsReferrer") ? ["referrer"] : [])];
    collected.web = Object.fromEntries(keep.filter((k) => k in collected.web).map((k) => [k, collected.web[k]]));
  }
  return collected;
}

/**
 * Apply the denylist to a collected context. The built-in credentials list is
 * merged in unless the site set `payloadDenylistOverride` (067-09, passed as
 * `builtin`); otherwise a site can only add to it. Bare names match inside each
 * group record; `group.field` paths match against the whole context.
 */
export function governStockContext(context, denylist = [], builtin = DEFAULT_DENYLIST) {
  const entries = [...builtin, ...(Array.isArray(denylist) ? denylist : [])];
  const out = {};
  for (const [group, record] of Object.entries(context)) out[group] = governPayload(record, entries).governed;
  return governPayload(out, entries).governed;
}

/** Stable form used to dedupe: the clock sample alone never triggers a re-send. */
export function stockContextFingerprint(context) {
  const copy = { ...context };
  if (copy.placeContext) {
    const { localTime: _t, ...rest } = copy.placeContext;
    copy.placeContext = rest;
  }
  return JSON.stringify(copy);
}

// Policy (f-4b A', R2): the viewport and visibility are re-read by every collection and move with the user, not with the page. A hub-fired first request is claimed
// across them (it carries the head-time values, the closest to load); anything else that differs, the URL and hash included, is a different request.
const CLAIM_VOLATILE = ["viewportWidth", "viewportHeight", "visibilityState"];

/** The fingerprint a hub-fired request is claimed against: the stock fingerprint without the viewport and visibility fields. */
export function claimStockFingerprint(context) {
  const copy = { ...context };
  if (copy.environment && typeof copy.environment === "object") {
    copy.environment = { ...copy.environment };
    for (const k of CLAIM_VOLATILE) delete copy.environment[k];
  }
  return stockContextFingerprint(copy);
}

/** The explicit empty value: no context was received. Never a fake page. */
export const EMPTY_STOCK_CONTEXT = Object.freeze({});

/**
 * Chamber-side store: the one place a connector host reads the received
 * context from. `read()` returns `EMPTY_STOCK_CONTEXT` until a valid
 * `stock-context` message arrives.
 */
export function createStockContextStore() {
  let current = EMPTY_STOCK_CONTEXT;
  return {
    /** @returns {boolean} true when `msg` was a stock-context message (consumed) */
    accept(msg) {
      if (!msg || msg.type !== STOCK_CONTEXT_MESSAGE) return false;
      const ctx = msg.context;
      if (ctx && typeof ctx === "object" && !Array.isArray(ctx)) {
        const next = {};
        for (const g of STOCK_CONTEXT_GROUPS) {
          if (ctx[g] && typeof ctx[g] === "object") {
            const rec = { ...ctx[g] };
            for (const k of Object.keys(rec)) if (Array.isArray(rec[k])) rec[k] = Object.freeze([...rec[k]]);
            next[g] = Object.freeze(rec);
          }
        }
        current = Object.freeze(next);
      }
      return true;
    },
    read() {
      return current;
    },
  };
}
