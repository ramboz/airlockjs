import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { GUARD_DEFINITION, armBudget, classifyRequest, assertJourney, displayProvenance, selectOwned } from "../probes/adobe-compatibility/hosted-pair/guard.mjs";

const DS = "11111111-2222-4333-8444-555555555555";
const SCOPE = "airlock.readiness.2e2319c8";
const HTML = "<div>offer</div>";
const HASH = createHash("sha256").update(HTML).digest("hex");
const C65 = '<span data-airlock-readiness="true">Airlock inactive access-check offer</span>';
const C65H = createHash("sha256").update(C65).digest("hex");
const OLD = '<span data-airlock-readiness="true">Airlock inactive comparison offer</span>';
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
    expect(GUARD_DEFINITION.version).toBe(7);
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

describe("native __view__ journey assertion", () => {
  const VIEW = "__view__", SEL = GUARD_DEFINITION.journey_slot, native = GUARD_DEFINITION.journey_native;
  const ID = { activity: { id: native.activity }, experience: { id: native.experience }, correlationID: `${native.activity}:${native.experience}:0` };
  const act = (over = {}, sd = ID) => ({ ...proposition, scope: VIEW, scopeDetails: { ...proposition.scopeDetails, ...sd }, items: [{ id: native.item, schema: native.schema, data: { type: native.action, selector: SEL, content: C65, ...over } }] });
  const other = (id) => ({ id, scope: VIEW, scopeDetails: { activity: { id: "999" }, experience: { id: "0" } }, items: [{ schema: "https://ns.adobe.com/personalization/default-content-item", data: { content: "x" } }] });
  const run = (payload, shown = [PID], rh = C65H, patchWire = (w) => w, extra = {}) => {
    const q = { ...query, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [VIEW] } } }] }), responseBody: JSON.stringify({ handle: [{ type: "personalization:decisions", payload }] }) };
    const d = { ...display, body: JSON.stringify({ events: [{ xdm: { eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: shown.map((id) => ({ id, scope: VIEW })), propositionEventType: { display: 1 } } } } }] }) };
    return assertJourney({ wire: patchWire([consent, q, d]), scope: VIEW, native, expectedOfferHashes: [HASH], rendered: [{ scope: VIEW, hash: rh, ok: true }], ...extra });
  };
  it("accepts exactly one owned dom-action setHtml on the slot", () => expect(run([act()])).toEqual([]));
  it("accepts unrelated propositions and their display references beside the one owned offer", () => {
    expect(run([act(), other("a"), other("b")], ["a", PID, "b"])).toEqual([]);
  });
  it("rejects a missing, wrong-owner or ambiguous owned offer, a wrong selector, a wrong action and an unknown offer", () => {
    expect(run([other("a"), other("b")], ["a"]).join()).toMatch(/exactly the one owned dom-action/);
    expect(run([act({}, { activity: { id: "1" }, experience: ID.experience, correlationID: "1:0:0" })]).join()).toMatch(/exactly the one owned dom-action/);
    expect(run([act(), act()]).join()).toMatch(/own-offer-ambiguous/);
    expect(run([act({ selector: "#other" })]).join()).toMatch(/exactly the one owned dom-action/);
    expect(run([act({ type: "appendHtml" })]).join()).toMatch(/exactly the one owned dom-action/);
    expect(run([act({ content: "<div>other</div>" })]).join()).toMatch(/offer hash/);
  });
  it("binds the keyed-state comparison and display-marker semantics in the canonical definition", () => {
    expect(GUARD_DEFINITION.comparison_policy).toContain("state-entries-by-governed-key/1");
    expect(GUARD_DEFINITION.display_marker).toMatch(/not proof against explicit/);
  });

  it("requires the display marker on the native display and records provenance without it", () => {
    const strip = (w) => w.map((x) => (x.body.includes("propositionDisplay") ? { ...x, body: x.body.replace(',"propositionEventType":{"display":1}', "") } : x));
    expect(run([act()], [PID], C65H, strip).join()).toMatch(/display-provenance/);
    const forged = (w) => w.map((x) => (x.body.includes("propositionDisplay") ? { ...x, body: x.body.replace('"display":1', '"display":1,"click":1') } : x));
    expect(run([act()], [PID], C65H, forged).join()).toMatch(/display-provenance/);
    const wire = [display];
    expect(displayProvenance({ wire: wire.map((x) => ({ ...x, body: x.body })), ownId: PID, scope: SCOPE })).toMatchObject({ displayEvents: 1, markerPresent: false, ownedRefs: 1 });
  });
  it("accepts only the current c65 offer natively, not the historical proxy-only offer", () => {
    expect(GUARD_DEFINITION.journey_native.offer_sha256).toBe(C65H);
    expect(run([act({ content: OLD })], [PID], createHash("sha256").update(OLD).digest("hex")).join()).toMatch(/offer hash/);
  });
  it("rejects a correlation, item or experience mismatch and keeps the match count", () => {
    expect(run([act({}, { ...ID, correlationID: "999:0:0" })]).join()).toMatch(/own-offer-missing/);
    expect(run([act({}, { ...ID, experience: { id: "1" } })]).join()).toMatch(/own-offer-missing/);
    const wrongItem = act(); wrongItem.items[0].id = "other-item";
    expect(run([wrongItem]).join()).toMatch(/own-offer-shape/);
    expect(selectOwned([act(), act()])).toMatchObject({ ok: false, code: "own-offer-ambiguous", count: 2 });
    expect(selectOwned([])).toMatchObject({ ok: false, code: "own-offer-missing", count: 0 });
  });
  it("never claims success when the query or the display has no successful response", () => {
    const drop = (i) => (w) => w.map((x, n) => (n === i ? { ...x, status: undefined } : x));
    expect(run([act()], [PID], C65H, drop(1)).join()).toMatch(/response/);
    expect(run([act()], [PID], C65H, drop(2)).join()).toMatch(/response/);
  });
  it("requires exactly one owned display reference", () => {
    expect(run([act(), other("a")], ["a"]).join()).toMatch(/returned proposition/);
    expect(run([act()], [PID, PID]).join()).toMatch(/returned proposition/);
  });
});
