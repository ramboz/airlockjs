// The coarse-consent split's trusted strip (spec 034-01), shared by the main-thread wrapped host and the main-side egress pump (072-08 S6c-3c-2e).
// One implementation: both seals remove the same per-event personalization query, so the hub path matches the old path byte for byte.

/**
 * AC2 (spec 034-01) — parse the intercepted alloy interact body and strip the
 * PER-EVENT personalization query (`events[i].query.personalization`) from
 * EVERY event, then re-serialize. This is the coarse-consent-split's TRUSTED
 * seam-side suppression: when personalization is un-granted but analytics is,
 * the interact still egresses (analytics flows) but must carry NO
 * personalization query — the seam removes it (NOT chamber-trust).
 *
 * PATH PRECISION (grounded against @adobe/alloy@2.35.0): the personalization
 * query is written PER-EVENT — alloy-core `utils/event.js`'s `mergeQuery`
 * deep-assigns `{ personalization: {...} }` into each event's `content.query`,
 * so it lands at `events[i].query.personalization`. The ECID
 * `query.identity.fetch` is TOP-LEVEL (request-scoped) and is LEFT UNTOUCHED. A
 * naive top-level `parsed.query.personalization` delete would be a silent no-op
 * that ships a LEAK, so this iterates `events[]` (mirroring
 * `stripInterceptedXdmBody`'s per-event scaffold, operating on `evt.query`
 * instead of `evt.xdm`).
 *
 * BYTE-MATCH: when removing `personalization` empties an event's `query`, the
 * whole `query` key is deleted — alloy's own personalization-off shape omits
 * `events[i].query` entirely (verified: `defaultPersonalizationEnabled:false`
 * on a fresh boot never merges the query), so the stripped body deep-equals
 * alloy's native analytics-off interact (034-01 AC6). Any OTHER per-event query
 * key is preserved (the strip is minimal).
 *
 * Never throws: a body that is not valid JSON, or carries no `events` array, or
 * no per-event personalization query, is returned UNCHANGED (the identical
 * string reference) — mirroring `stripInterceptedXdmBody`'s no-needless-copy
 * contract. Calls `onStripped()` once per event whose personalization query was
 * removed (redacted — names nothing but the field it already knows).
 * @param {string} rawBody
 * @param {() => void} [onStripped]
 * @returns {string}
 */
export function stripPersonalizationQuery(rawBody, onStripped) {
  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch (e) {
    return rawBody; // not JSON — leave untouched, never throw
  }
  if (!parsed || typeof parsed !== "object") return rawBody;

  let changed = false;
  // Hardening: a request-scoped `query.personalization` is removed as well (alloy never writes it there; a hub could).
  let top = parsed.query;
  if (top && typeof top === "object" && Object.prototype.hasOwnProperty.call(top, "personalization")) {
    changed = true;
    if (typeof onStripped === "function") onStripped();
    top = { ...top };
    delete top.personalization;
  }
  const events = (Array.isArray(parsed.events) ? parsed.events : []).map((evt) => {
    if (!evt || typeof evt !== "object" || evt.query == null || typeof evt.query !== "object") return evt;
    if (!Object.prototype.hasOwnProperty.call(evt.query, "personalization")) return evt;
    changed = true;
    if (typeof onStripped === "function") onStripped();
    const nextQuery = { ...evt.query };
    delete nextQuery.personalization;
    // An emptied per-event `query` is DELETED — byte-match alloy's native
    // personalization-off event shape (no `events[i].query` at all).
    if (Object.keys(nextQuery).length === 0) {
      const nextEvt = { ...evt };
      delete nextEvt.query;
      return nextEvt;
    }
    return { ...evt, query: nextQuery };
  });

  if (!changed) return rawBody;
  const out = { ...parsed };
  if (Array.isArray(parsed.events)) out.events = events;
  if (parsed.query !== top) { if (Object.keys(top).length === 0) delete out.query; else out.query = top; }
  return JSON.stringify(out);
}
