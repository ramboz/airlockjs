// The head's stock-context collector (spec 072-08 S6f f-4b stage 4). A separate, non-critical chunk: early-boot.js imports it dynamically, so it is never in the
// first-paint set. It collects with the same function core calls before each event (core/stock-context.js), so the two cannot drift; core compares fingerprints
// before it claims the hub-fired first request.
import { collectGovernedStock, claimStockFingerprint } from "../../core/stock-context.js";
import { resolveDenylist, DEFAULT_DENYLIST } from "../../core/payload-governance.js";

/**
 * @param {readonly string[]} groups the page's listed context groups
 * @param {object} [win]
 * @param {{ payloadDenylist?: string[], payloadDenylistOverride?: false | string[] }} [deny] the site's denylist, resolved exactly as core resolves it (B1)
 * @returns {{ context: Record<string, Record<string, unknown>>, fp: string }} fp is "" when nothing was collected (core then has no fingerprint either)
 */
export function collectEarlyStock(groups, win = globalThis, deny = {}) {
  const override = resolveDenylist(deny.payloadDenylistOverride);
  const context = collectGovernedStock({ groups, win, denylist: deny.payloadDenylist, builtin: override.overridden ? override.list : DEFAULT_DENYLIST });
  if (!Object.values(context).some((r) => r && Object.keys(r).length)) return { context: {}, fp: "" };
  return { context, fp: claimStockFingerprint(context) };
}
