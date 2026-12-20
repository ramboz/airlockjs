// Main-side hub session (spec 072-08 S6c-3a, ADR-0075). Links the prestarted hub and Alloy chamber, posts `hello` with
// ONLY the 064-18 grant-scoped cookies and storage, and routes hub messages: egress goes to the pump (which re-checks
// consent and the endpoint ceiling on main), host command results to the RemoteHost, renders to a queue the render
// applier drains. Not used by bootAlloy yet; adoption is a later step.
import { createEgressPump } from "../../core/egress-pump.js";
import { createHubMainRouter } from "../../core/hub-main.js";
import { linkHubAndChamber } from "../../core/hub-link.js";
import { createRemoteHost } from "../../connectors/alloy/remote-host.js";
import { scopeSeedCookies, resolveCookieGrant } from "../../core/cookie-scope.js";
import { resolveStorageGrant, scopeSeedStorage } from "../../core/storage-scope.js";

const MAX_RENDERS = 100;

const parseJar = (jar) => {
  const out = {};
  for (const pair of jar.split(";")) {
    const i = pair.indexOf("=");
    const name = i > 0 ? pair.slice(0, i).trim() : "";
    if (name && name !== "__proto__") out[name] = pair.slice(i + 1).trim();
  }
  return out;
};

export function createHubSession({
  hubWorker, chamberWorker, makeChannel,
  page = { url: "", ref: "" }, config = {}, consent = {},
  cookieJar = "", cookieNames, cookieGrantNarrowing,
  storages = {}, storageStock, storageGrantNarrowing,
  stock = {}, pumpOptions = {},
  onCookieWrite, onStorageWrite, onDiag, onFlushAck, onStats, now = Date.now,
} = {}) {
  const post = (m, transfer) => hubWorker.postMessage(m, transfer);
  const renders = [];
  const pump = createEgressPump({ ...pumpOptions, respond: (m) => post(m) });
  const remote = createRemoteHost({ post: (m) => post(m), now });
  const router = createHubMainRouter({
    pump, remoteHost: remote, onCookieWrite, onStorageWrite, onDiag, onFlushAck, onStats,
    onRender: (m) => { if (renders.length < MAX_RENDERS) renders.push(m); },
  });
  hubWorker.addEventListener("message", (e) => router.handle(e.data));

  linkHubAndChamber(hubWorker, chamberWorker, makeChannel);

  const cookies = parseJar(scopeSeedCookies(cookieJar, resolveCookieGrant(cookieNames, cookieGrantNarrowing).names));
  const storage = scopeSeedStorage(storages, resolveStorageGrant(storageStock, storageGrantNarrowing).areas);
  pump.setConsent(consent, 0);
  post({ v: 1, t: "hello", ts: now(), page, config, consent, cookies, storage, stock });

  return {
    pump,
    remote,
    sendConsent(vector, gen) {
      pump.setConsent(vector, gen);
      post({ v: 1, t: "consent", ts: now(), vector, gen });
    },
    /** Hands over the queued `render` messages (the render applier is S7). */
    takeRenders: () => renders.splice(0),
    drops: () => router.drops(),
  };
}
