import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { GUARD_DEFINITION, armBudget, classifyRequest, assertJourney } from "../probes/adobe-compatibility/hosted-pair/guard.mjs";

const DS = "11111111-2222-4333-8444-555555555555";
const SCOPE = "airlock.readiness.2e2319c8";
const HTML = "<div>offer</div>";
const HASH = createHash("sha256").update(HTML).digest("hex");
const PID = "AT:eyJhY3Rpdml0eUlkIjoiMSJ9";
const url = (p) => `https://adobedc.demdex.net${p}?configId=${DS}&requestId=r`;
const proposition = { id: PID, scope: SCOPE, scopeDetails: { decisionProvider: "TGT" } };

const consent = { target: "page", method: "POST", url: url("/ee/v1/privacy/set-consent"), body: "{}", status: 200 };
const query = {
  target: "page", method: "POST", url: url("/ee/v1/interact"), status: 200,
  body: JSON.stringify({ events: [{ xdm: { eventType: "web.webpagedetails.pageViews" }, query: { personalization: { decisionScopes: [SCOPE] } } }] }),
  responseBody: JSON.stringify({ handle: [{ type: "personalization:decisions", payload: [{ ...proposition, items: [{ data: { content: HTML } }] }] }] }),
};
const display = {
  target: "page", method: "POST", url: url("/ee/v1/interact"), status: 200,
  body: JSON.stringify({ events: [{ xdm: { eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: [{ id: PID, scope: SCOPE }] } } } }] }),
};
const ok = () => ({ wire: [consent, query, display], scope: SCOPE, expectedOfferHashes: [HASH], rendered: [{ scope: SCOPE, hash: HASH, ok: true }] });

describe("journey budget and assertion", () => {
  it("budgets one consent and two interacts per arm, and the 3rd interact is refused", () => {
    expect(armBudget("stock")).toEqual({ interact: 2, "set-consent": 1 });
    expect(armBudget("airlock")).toEqual({ interact: 2, "set-consent": 1 });
    expect(GUARD_DEFINITION.version).toBe(5);
    const base = { arm: "airlock", pageOrigin: "https://p.example", datastreamId: DS, budget: armBudget("airlock"), url: url("/ee/v1/interact"), method: "POST" };
    expect(classifyRequest({ ...base, spent: { interact: 1, "set-consent": 1 } }).action).toBe("continue");
    expect(classifyRequest({ ...base, spent: { interact: 2, "set-consent": 1 } }).reason).toBe("budget-exhausted:interact");
  });

  it("passes the exact journey: consent, one owned-scope query with a known offer, safe render, one display", () => {
    expect(assertJourney(ok())).toEqual([]);
  });

  it("rejects zero displays, two displays and a third interact", () => {
    expect(assertJourney({ ...ok(), wire: [consent, query] }).join()).toMatch(/exactly one propositionDisplay/);
    expect(assertJourney({ ...ok(), wire: [consent, query, display, display] }).join()).toMatch(/exactly one propositionDisplay|exactly two interacts/);
    expect(assertJourney({ ...ok(), wire: [consent, query, query] }).join()).toMatch(/exactly one propositionDisplay|exactly one query/);
  });

  it("rejects a wrong scope, an unknown offer hash, no render, and a display for another proposition", () => {
    const q = (s) => ({ ...query, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [s] } } }] }) });
    expect(assertJourney({ ...ok(), wire: [consent, q("other"), display] }).join()).toMatch(/owned scope/);
    const extra = { ...query, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: ["__view__", SCOPE], surfaces: ["web://x/"] } } }] }) };
    expect(assertJourney({ ...ok(), wire: [consent, extra, display] }).join()).toMatch(/owned scope/);
    expect(assertJourney({ ...ok(), wire: [consent, { ...query, body: JSON.stringify({ query: { personalization: { decisionScopes: [SCOPE] } } }) }, display] }).join()).toMatch(/owned scope/);
    expect(assertJourney({ ...ok(), expectedOfferHashes: ["0".repeat(64)] }).join()).toMatch(/offer hash/);
    expect(assertJourney({ ...ok(), rendered: [] }).join()).toMatch(/safe render/);
    expect(assertJourney({ ...ok(), rendered: [{ scope: SCOPE, ok: true }] }).join()).toMatch(/safe render/);
    expect(assertJourney({ ...ok(), rendered: [{ scope: SCOPE, hash: "1".repeat(64), ok: true }] }).join()).toMatch(/safe render/);
    const d = { ...display, body: JSON.stringify({ events: [{ xdm: { eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: [{ id: "x", scope: SCOPE }] } } } }] }) };
    expect(assertJourney({ ...ok(), wire: [consent, query, d] }).join()).toMatch(/returned proposition/);
  });

  it("requires consent before the query", () => {
    expect(assertJourney({ ...ok(), wire: [query, consent, display] }).join()).toMatch(/consent/);
  });
});
