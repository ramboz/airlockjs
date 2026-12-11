// Offline probe for ADR-0070: what stock Alloy does with an `IAB TCF` setConsent entry.
// Imports the unmodified stock sources (default ~/Projects/misc/alloy, 2.21.1; override with ALLOY_SRC, e.g. the alloy-core 1.2.2
// `src` under probes/alloy-worker/node_modules/@adobe/alloy-core; the component dir is `Privacy` or `Consent`, detected) and
// drives the real consent component with a stubbed network. No network, no browser. Run: node probes/alloy-tcf-stock/stock-tcf-offline.mjs
import { homedir } from "node:os";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SRC = process.env.ALLOY_SRC || join(homedir(), "Projects/misc/alloy/src");
const COMP = existsSync(join(SRC, "components/Consent")) ? "Consent" : "Privacy";
const load = async (p) => (await import(pathToFileURL(join(SRC, p)).href)).default;

const validate = await load(`components/${COMP}/validateSetConsentOptions.js`);
const createConsentRequestPayload = await load(`components/${COMP}/createConsentRequestPayload.js`);
const createConsentHashStore = await load(`components/${COMP}/createConsentHashStore.js`);
const createComponent = await load(`components/${COMP}/createComponent.js`);
const createConsent = await load("core/consent/createConsent.js");
const createStateMachine = await load("core/consent/createConsentStateMachine.js");
const createTaskQueue = await load("utils/createTaskQueue.js");

const out = {};
const tcf = (value, extra = {}) => ({ standard: "IAB TCF", version: "2.0", value, gdprApplies: true, ...extra });
const adobe2 = { standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } };

// 1. Validation: any array of objects is accepted; nothing looks inside `value`.
const tryValidate = (o) => { try { return { ok: validate(o) !== undefined }; } catch (e) { return { rejected: e.message.split("\n")[0] }; } };
out.validation = {
  tcfOnly: tryValidate({ consent: [tcf("CO052l-O052l-DGAMBFRACBgAIBAAAAAAIYgEawAQEagAAAA")] }),
  notATcString: tryValidate({ consent: [tcf("not-a-tc-string")] }),
  emptyArray: tryValidate({ consent: [] }),
  tcfPlusAdobe2: tryValidate({ consent: [tcf("x"), adobe2] }),
};

// 2. Request body: the entry travels verbatim under `consent`.
const payload = createConsentRequestPayload();
payload.setConsent([tcf("not-a-tc-string", { gdprContainsPersonalData: true })]);
out.requestBody = JSON.parse(JSON.stringify(payload));

// 3. Hash key: per standard.version, so TCF and Adobe 2.0 are tracked separately.
const store = new Map();
const hashes = createConsentHashStore({ storage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), clear: () => store.clear() } });
hashes.lookup([tcf("A"), adobe2]).save();
out.hashKeys = [...store.keys()];

// 4. State: the client never decodes the string. Consent stays pending until the Edge's consent cookie says in/out.
// `persisted` simulates a returning visitor: the consent hash is already stored and the consent cookie is seeded.
const run = async (cookieAfterSend, persisted = false) => {
  let cookie = persisted ? cookieAfterSend : undefined;
  const sent = [];
  const consent = createConsent({ generalConsentState: createStateMachine({ logger: { info() {}, warn() {} } }), logger: { warn() {} } });
  const component = createComponent({
    storedConsent: { read: () => (cookie ? { general: cookie } : {}), clear() {} },
    taskQueue: createTaskQueue(),
    defaultConsent: "pending",
    consent,
    sendSetConsentRequest: async ({ consentOptions }) => { sent.push(consentOptions); cookie = cookieAfterSend; },
    validateSetConsentOptions: validate,
    consentHashStore: persisted ? { lookup: () => ({ isNew: () => false, save() {} }) } : createConsentHashStore({ storage: { getItem: () => null, setItem() {}, clear() {} } }),
    doesIdentityCookieExist: () => true,
  });
  const before = consent.current().state;
  await component.commands.setConsent.run({ consent: [tcf("anything")] });
  return { before, after: consent.current().state, sentEntries: sent.length };
};
out.stateAfterEdgeCookie = { edgeSaysIn: await run("in"), edgeSaysOut: await run("out"), edgeSetsNoCookie: await run(undefined) };
// 5. Repeat visit (hash hit, cookie seeded): stock sends nothing and the state is already resolved, so a verdict read from a set-consent response never arrives.
out.repeatVisit = await run("in", true);
// 6. Same-page repeated identical TCF call with the REAL hash store: the second call sends nothing.
{
  const mem = new Map();
  const real = createConsentHashStore({ storage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), clear: () => mem.clear() } });
  let cookie, sent = 0;
  const consent = createConsent({ generalConsentState: createStateMachine({ logger: { info() {}, warn() {} } }), logger: { warn() {} } });
  const component = createComponent({
    storedConsent: { read: () => (cookie ? { general: cookie } : {}), clear() {} }, taskQueue: createTaskQueue(), defaultConsent: "pending", consent,
    sendSetConsentRequest: async () => { sent += 1; cookie = "in"; }, validateSetConsentOptions: validate, consentHashStore: real, doesIdentityCookieExist: () => true,
  });
  await component.commands.setConsent.run({ consent: [tcf("same")] });
  await component.commands.setConsent.run({ consent: [tcf("same")] });
  await component.commands.setConsent.run({ consent: [tcf("changed")] });
  out.repeatedCall = { sentAfterThreeCalls: sent, note: "identical repeat sends nothing; a changed string sends again" };
}

out.source = { SRC, component: COMP };
console.log(JSON.stringify(out, null, 2));
