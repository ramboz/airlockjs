// The head's stock-context collector (spec 072-08 S6f f-4b stage 4). A separate, non-critical chunk: early-boot.js imports it dynamically, so it is never in the
// first-paint set. It collects with the same function core calls before each event (core/stock-context.js), so the two cannot drift; core compares fingerprints
// before it claims the hub-fired first request.
import { collectGovernedStock, stockContextFingerprint } from "../../core/stock-context.js";

/**
 * @param {readonly string[]} groups the page's listed context groups
 * @param {object} [win]
 * @returns {{ context: Record<string, Record<string, unknown>>, fp: string }} fp is "" when nothing was collected (core then has no fingerprint either)
 */
export function collectEarlyStock(groups, win = globalThis) {
  const context = collectGovernedStock({ groups, win });
  if (!Object.values(context).some((r) => r && Object.keys(r).length)) return { context: {}, fp: "" };
  return { context, fp: stockContextFingerprint(context) };
}
