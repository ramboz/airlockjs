/**
 * Main-thread link-click collection — spec 064-20 (B4). The chamber has no DOM (ADR-0014), so Alloy's own
 * click collection cannot run there; a page's `clickCollectionEnabled` is forwarded unchanged to the chamber's
 * config (bug 008) and is left unset when absent. The click side of stock Alloy's ActivityCollector runs HERE: one capture-phase
 * `document` click listener that reads the clicked link and hands ONE event to the mediated queue: the
 * `web.webinteraction.linkClicks` details with, when personalization rendered a click-tracked or decorated item, the
 * `decisioning.propositionInteract` data merged in (064-25; a click on a non-link sends the interact alone). Nothing leaves the page from here; the event goes through the same seam gate as every other push.
 * Mirrors stock Alloy 2.31.1 (`web.webInteraction`, `__adobe.analytics.contextData.a.activitymap`).
 */
import { plainObject } from "../../connectors/alloy/click-filter.js";
import { interactNotificationXdm } from "./personalization-render.js";
const DEFAULT_DOWNLOAD_QUALIFIER = "\\.(exe|zip|wav|mp3|mov|mpg|avi|wmv|pdf|doc|docx|xls|xlsx|ppt|pptx)$";
const LANDMARK = /^(HEADER|MAIN|FOOTER|NAV)$/i;
const UNSUPPORTED = /^(SCRIPT|STYLE|LINK|CANVAS|NOSCRIPT|#COMMENT)$/i;

const clean = (s) => (s && String(s).replace(/\s+/g, " ").trim()) || "";
const stripQueryHash = (u) => {
  const q = u.indexOf("?"); const h = u.indexOf("#");
  return q >= 0 && (q < h || h < 0) ? u.substring(0, q) : h >= 0 ? u.substring(0, h) : u;
};

const isLink = (e) => !!e.href && (e.tagName === "A" || e.tagName === "AREA") && !(e.onclick && e.protocol && e.protocol.toLowerCase().indexOf("javascript") >= 0);
const isSubmit = (e) => (e.tagName === "INPUT" && (e.getAttribute("type") === "submit" || (e.getAttribute("type") === "image" && e.src))) || (e.tagName === "BUTTON" && e.type === "submit");

function findClickable(el) {
  let n = el;
  while (n && (!n.nodeName || n.nodeName !== "BODY")) {
    if (isLink(n) || !!n.onclick || isSubmit(n)) return n;
    n = n.parentNode;
  }
  return null;
}

function supportedNodes(node, acc = { nodes: [], unsupported: false }) {
  if (node && node.nodeName && UNSUPPORTED.test(node.nodeName)) { acc.unsupported = true; return acc; }
  acc.nodes.push(node);
  for (const c of Array.from((node && node.childNodes) || [])) supportedNodes(c, acc);
  return acc;
}

function linkName(el) {
  let name = clean(el.innerText || el.textContent);
  const { nodes, unsupported } = supportedNodes(el);
  if (!name || unsupported) {
    const f = { texts: [] };
    for (const n of nodes) {
      if (n.getAttribute) {
        f.alt = f.alt || clean(n.getAttribute("alt"));
        f.title = f.title || clean(n.getAttribute("title"));
        f.inputValue = f.inputValue || (n.tagName === "INPUT" ? clean(n.getAttribute("value")) : "");
        f.imgSrc = f.imgSrc || (n.tagName === "IMG" ? clean(n.getAttribute("src")) : "");
        f.ariaLabel = f.ariaLabel || clean(n.getAttribute("aria-label"));
        f.name = f.name || clean(n.getAttribute("name"));
      }
      if (n.nodeValue) f.texts.push(n.nodeValue);
    }
    name = clean(f.texts.join("")) || f.alt || f.title || f.inputValue || f.imgSrc || f.ariaLabel || f.name;
  }
  return name || "";
}

function linkRegion(el) {
  let n = el.parentNode;
  while (n) {
    const r = clean(n.id || (n.role === "region" && n["aria-label"]) || (n.nodeName && LANDMARK.test(n.nodeName) ? n.nodeName : ""));
    if (r) return r;
    n = n.parentNode;
  }
  return "BODY";
}

function linkType(win, qualifier, url, el) {
  if (!url) return "other";
  if (el && el.download) return "download";
  if (qualifier && new RegExp(qualifier).test(stripQueryHash(url).toLowerCase())) return "download";
  const host = win.location && win.location.hostname && win.location.hostname.toLowerCase();
  if (host && stripQueryHash(url).toLowerCase().indexOf(host) < 0) return "exit";
  return "other";
}

const isFn = (f) => typeof f === "function";

const FILTER_THREW = Symbol("filter-threw");
// The plain-data copy of the clicked node the chamber filter sees in place of `clickedElement` (a documented divergence from stock).
function elementSnapshot(node) {
  const snap = { tagName: String(node.nodeName || ""), id: String(node.id || ""), className: typeof node.className === "string" ? node.className : "", href: typeof node.href === "string" ? node.href : "", text: String(node.textContent || "").trim().slice(0, 256), attributes: {} };
  try {
    const attrs = node.attributes ? Array.from(node.attributes).slice(0, 32) : [];
    for (const a of attrs) snap.attributes[a.name] = String(a.value).slice(0, 1024);
  } catch (e) { /* a snapshot without attributes is still plain data */ }
  return snap;
}
const obj = (v) => (v && typeof v === "object" ? v : undefined);

/**
 * Install the collector.
 * @param {{ document: Document, window?: Window, enqueue: (evt: object) => void, config?: object, linkClicksEnabled?: boolean, collectInteraction?: (target: Element) => { metas: object[], label?: string, token?: string, viewName?: string }, getPageName?: () => string | undefined, onDiagnostic?: (record: object) => void }} deps
 * @returns {() => void} uninstall
 */
export function installLinkClickCollection({ document: doc, window: win = globalThis.window, enqueue, config = {}, collectInteraction, getPageName, linkClicksEnabled = true, onDiagnostic, consentOpen = () => true, persist = null, chamberFilter = null }) {
  if (!doc || typeof doc.addEventListener !== "function") return () => {};
  const cc = { internalLinkEnabled: true, externalLinkEnabled: true, downloadLinkEnabled: true, ...(config.clickCollection || {}) };
  const qualifier = typeof config.downloadLinkQualifier === "string" ? config.downloadLinkQualifier : DEFAULT_DOWNLOAD_QUALIFIER;
  const grouped = cc.eventGroupingEnabled === true;
  const modernFilter = isFn(cc.filterClickDetails) ? cc.filterClickDetails : null;
  const legacyFilter = !modernFilter && isFn(config.onBeforeLinkClickSend) ? config.onBeforeLinkClickSend : null;
  // 071-08: one data-only snapshot of the latest groupable link (stock's transient memory); never a node, function or xdm/data object.
  let pending = null;
  // 071-36: bumped on every recall and every change to the saved link, so a restore after a validation rejection refuses once anything moved.
  let gen = 0;
  // 071-10: optional sessionStorage persistence of the data-only snapshot (stock createClickActivityStorage). Every access is guarded.
  let disposed = false;
  let loaded = false;
  const canPersist = () => !!persist && grouped && !disposed && persist.allowed();
  const store = () => { try { return win.sessionStorage || null; } catch (e) { return null; } };
  const drop = (st) => { try { st.removeItem(persist.key); } catch (e) { /* memory only */ } };
  const ensureLoaded = () => {
    if (loaded || !canPersist()) return;
    const st = store();
    if (!st) return;
    loaded = true;
    let raw;
    try { raw = st.getItem(persist.key); } catch (e) { return; }
    if (raw === null || raw === undefined || raw === "") return;
    let v;
    try { v = JSON.parse(raw); } catch (e) { drop(st); return; }
    const plain = v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length <= 8 && Object.values(v).every((x) => x === undefined || x === null || ["string", "number", "boolean"].includes(typeof x));
    const pageOnly = plain && Object.keys(v).every((k) => k === "pageName" || k === "pageIDType");
    if (pageOnly) return;
    if (plain && (valid(v) || mapValid(v))) { if (!pending) pending = v; return; }
    drop(st);
  };
  const save = (obj) => {
    if (!canPersist()) return;
    const st = store();
    if (!st) return;
    try { st.setItem(persist.key, JSON.stringify(obj)); } catch (e) { /* memory only */ }
  };
  const savePage = (pageName, pageIDType) => save({ pageName, pageIDType });
  const SAVED = Symbol("saved");
  const sameHost = (u) => { try { return new URL(u).hostname.toLowerCase() === String((win.location && win.location.hostname) || "").toLowerCase(); } catch (e) { return false; } };
  const ok = (v) => !!v && ["string", "number", "boolean"].includes(typeof v);
  const valid = (p) => ok(p.linkUrl) && ok(p.linkType) && ok(p.linkName) && ok(p.linkRegion);
  const mapValid = (p) => ok(p.pageName) && ok(p.linkName) && ok(p.linkRegion) && p.pageIDType !== undefined && p.pageIDType !== null && ["string", "number", "boolean"].includes(typeof p.pageIDType);
  const enabled = (type) => !((type === "download" && !cc.downloadLinkEnabled) || (type === "exit" && !cc.externalLinkEnabled) || (type === "other" && !cc.internalLinkEnabled));
  const diagnose = (record) => { if (typeof onDiagnostic === "function") { try { onDiagnostic({ level: "warn", ...record }); } catch (e) { /* a sink must not break the page */ } } };
  const buildXdm = (props) => ({ eventType: "web.webinteraction.linkClicks", web: { webInteraction: { name: props.linkName, region: props.linkRegion, type: props.linkType, URL: props.linkUrl, linkClicks: { value: 1 } } } });
  const buildData = (props) => ({ __adobe: { analytics: { contextData: { a: { activitymap: { page: props.pageName, link: props.linkName, region: props.linkRegion, pageIDType: props.pageIDType } } } } } });
  const listener = (event) => {
    try {
      if (event.s_fe) return;
      const target = typeof event.composedPath === "function" && event.composedPath().length > 0 ? event.composedPath()[0] : event.target;
      if (!target) return;
      if (doc.getElementById && doc.getElementById("cppXYctnr")) return;
            // Stock builds ONE event per click: the link click and the proposition interact are merged into it.
      const interaction = collectInteraction ? collectInteraction(target) : null;
      const interact = interaction && interaction.metas.length ? interactNotificationXdm(interaction) : null;
      const finish = (link) => {
        // A throwing filter stops the whole event, Target segment included (stock's failure path); it was already diagnosed.
        if (link === FILTER_THREW) return;
        if (link === SAVED) link = null;
        if (link && interact) {
          const { web: iw, _experience: ie, ...rest } = interact;
          const lw = link.xdm.web || {};
          const le = link.xdm._experience || {};
          // Target's event type and notification fields stay authoritative; nonconflicting legacy siblings survive.
          const web = { ...lw, ...(iw || {}), ...(iw?.webPageDetails ? { webPageDetails: { ...lw.webPageDetails, ...iw.webPageDetails } } : {}) };
          const _experience = { ...le, ...ie, decisioning: { ...le.decisioning, ...ie.decisioning } };
          enqueue({ event: "page_view", xdm: { ...link.xdm, ...rest, web, _experience }, data: link.data });
        } else if (link) enqueue({ event: "page_view", ...link });
        else if (interact) enqueue({ event: "page_view", xdm: interact });
      };
      const link = linkClicksEnabled ? linkClick(target) : null;
      // 071-84: with chamber filters the verdict arrives asynchronously; the rest of the click is finished then.
      if (link && typeof link.then === "function") link.then(finish).catch(() => { /* click collection must never break the page */ });
      else finish(link);
    } catch (e) { /* click collection must never break the page */ }
  };
  const linkClick = (target) => {
    const el = findClickable(target);
    if (!el) return null;
    const url = (() => { try { return new URL(el.href || "", win.location.href).href; } catch (e) { return win.location.href; } })();
    const remembered = getPageName && getPageName();
    const props = { pageName: remembered || win.location.href, pageIDType: remembered ? 1 : 0, linkUrl: url, linkType: linkType(win, qualifier, url, el), linkRegion: linkRegion(el), linkName: linkName(el) };
    // 071-84: the filters live in the chamber file. Until the chamber says which exist, the click waits for it.
    if (!modernFilter && !legacyFilter && chamberFilter && ((chamberFilter.engaged && !chamberFilter.known) || chamberFilter.modern || chamberFilter.legacy)) {
      return chamberFilter.whenKnown().then(() => (chamberFilter.modern || chamberFilter.legacy ? viaChamber(target, el, props) : complete(target, el, props, props)));
    }
    return viaMainThread(target, el, props);
  };
  const diagnoseThrew = (option, message) => diagnose({ kind: "click-filter-threw", option, reason: `${option} threw; the click event was not sent: ${message}` });
  const diagnoseInvalid = (option, reason) => diagnose({ kind: "click-filter-invalid-result", option, reason });
  // The chamber filters get a plain-data copy; the verdict is plain data too.
  const viaChamber = (target, el, props) => {
    const legacyOnly = !chamberFilter.modern;
    const req = { kind: legacyOnly ? "legacy" : "modern", element: elementSnapshot(target) };
    if (legacyOnly) {
      if (valid(props)) req.xdm = buildXdm(props);
      if (mapValid(props)) req.data = buildData(props);
      if (!req.xdm && !req.data) return complete(target, el, props, props);
    } else req.props = props;
    return chamberFilter.run(req).then((v) => {
      if (v.result === "none") return complete(target, el, props, props);
      if (v.result === "threw") { diagnoseThrew(v.option, v.message); return FILTER_THREW; }
      if (v.result === "invalid") { diagnoseInvalid(v.option, v.reason); return null; }
      if (v.result === "drop") return null;
      if (legacyOnly) return fromLegacy(target, el, props, v.xdm, v.data);
      return complete(target, el, props, { ...props, ...(v.props || {}) });
    });
  };
  // Stock rebuilds the properties from the filtered xdm/data alone (pageName only from data).
  const fromLegacy = (target, el, props, xdm, data) => {
    const effective = {};
    const wi = obj(xdm?.web?.webInteraction);
    if (wi) { effective.linkName = wi.name; effective.linkRegion = wi.region; effective.linkType = wi.type; effective.linkUrl = wi.URL; }
    const am = obj(data?.__adobe?.analytics?.contextData?.a?.activitymap);
    if (am) {
      effective.pageName = am.page || effective.pageName;
      effective.linkName = am.link || effective.linkName;
      effective.linkRegion = am.region || effective.linkRegion;
      if (am.pageIDType !== undefined) effective.pageIDType = am.pageIDType;
    }
    return complete(target, el, props, effective, xdm, data);
  };
  const viaMainThread = (target, el, props) => {
    let xdm; let data; let effective = props;
    if (modernFilter || legacyFilter) {
      const option = modernFilter ? "filterClickDetails" : "onBeforeLinkClickSend";
      const call = (fn, arg) => {
        try { return { value: fn(arg) }; } catch (e) {
          diagnoseThrew(option, e && e.message ? e.message : String(e));
          return null;
        }
      };
      if (modernFilter) {
        const f = { ...props, clickedElement: target };
        const r = call(modernFilter, f);
        if (!r) return FILTER_THREW;
        if (r.value === false) return null;
        effective = {};
        try {
          for (const k of Object.keys(props)) effective[k] = f[k];
        } catch (e) {
          diagnoseInvalid(option, `${option} left properties that could not be read (${e && e.message ? e.message : String(e)}); the link click was not sent`);
          return null;
        }
      } else {
        const opts = { clickedElement: target };
        if (valid(props)) opts.xdm = buildXdm(props);
        if (mapValid(props)) opts.data = buildData(props);
        if (opts.xdm || opts.data) {
          const r = call(legacyFilter, opts);
          if (!r) return FILTER_THREW;
          if (r.value === false) return null;
          try {
            const nodes = [target, el];
            xdm = plainObject(opts.xdm, nodes);
            data = plainObject(opts.data, nodes);
          } catch (e) {
            diagnoseInvalid(option, `${option} left an xdm/data that is not plain data (${e.message}); the link click was not sent`);
            return null;
          }
          return fromLegacy(target, el, props, xdm, data);
        }
      }
    }
    return complete(target, el, props, effective, xdm, data);
  };
  // Stages 3 and 4: the saved-link rules and the event build, on the properties the filter (if any) left.
  const complete = (target, el, props, effective, xdm, data) => {
    const filtering = !!(modernFilter || legacyFilter || (chamberFilter && (chamberFilter.modern || chamberFilter.legacy)));
    const legacyOnly = !!legacyFilter || (!modernFilter && !!chamberFilter && !chamberFilter.modern && chamberFilter.legacy);
    if (!valid(effective)) {
      // Stock saves valid activity-map data that is not a link (createInjectClickedElementProperties.js:76-77); nothing is sent.
      if (grouped && mapValid(effective) && consentOpen()) {
        const { pageName, pageIDType, linkName, linkRegion } = effective;
        gen++;
        pending = { pageName, pageIDType, linkName, linkRegion };
        save(pending);
        return SAVED;
      }
      return null;
    }
    if (!enabled(effective.linkType)) return null;
    if (grouped) {
      // Stock saves a same-domain internal link unless only the legacy filter is set (its bypass); anything else valid is sent now and overwrites the saved link.
      if (!legacyOnly && effective.linkType === "other" && sameHost(effective.linkUrl) && consentOpen()) {
        const { linkName, linkRegion, linkType, linkUrl, pageName, pageIDType } = effective;
        gen++;
        pending = { linkName, linkRegion, linkType, linkUrl, pageName, pageIDType };
        save(pending);
        return SAVED;
      }
      gen++;
      pending = null;
      savePage(effective.pageName, effective.pageIDType);
    }
    // Stock falls back to the properties-built xdm/data when the filter left none.
    const builtData = data || (filtering && !mapValid(effective) ? undefined : buildData(effective));
    return { xdm: xdm || buildXdm(effective), ...(builtData ? { data: builtData } : {}) };
  };
  // Adds the saved link once to a named event's params; the event's own fields win and its eventType is never touched.
  // 071-36: returns { event, token }; the token (only when a link was merged) lets restore() undo the take if Alloy rejects the call's options.
  const recall = (event) => {
    ensureLoaded();
    gen++;
    const p = pending;
    pending = null;
    if (!p || !event || !event.params || !consentOpen()) return { event };
    // 071-118: stock overwrites the stored click with the event's page name (pageIDType 1).
    const xp = event.params;
    const pageName = (xp.xdm && xp.xdm.web && xp.xdm.web.webPageDetails && xp.xdm.web.webPageDetails.name) || xp.page_title;
    if (pageName) savePage(pageName, 1);
    else savePage(p.pageName, p.pageIDType);
    const prm = event.params;
    const withXdm = valid(p);
    const withMap = mapValid(p);
    if (!withXdm && !withMap) return { event };
    const am = withMap ? buildData(p).__adobe.analytics.contextData.a.activitymap : null;
    const mapOnly = !withXdm;
    const merged = (d) => {
      const an = (d.__adobe && d.__adobe.analytics) || {};
      const cd = an.contextData || {};
      const a = cd.a || {};
      return { ...d, __adobe: { ...d.__adobe, analytics: { ...an, contextData: { ...cd, a: { ...a, activitymap: { ...am, ...(a.activitymap || {}) } } } } } };
    };
    // A data-only recall leaves params.xdm alone so the connector builds its default.
    const token = { link: p, gen, used: false };
    if (mapOnly) return { event: { ...event, params: { ...prm, data: merged(prm.data || {}) } }, token };
    const wi = buildXdm(p).web.webInteraction;
    // Without a site xdm the connector builds the default pageViews xdm itself (connectors/alloy toXdm);
    // an object xdm would replace it, so seed the same base here.
    const own = prm.xdm && typeof prm.xdm === "object" && !Array.isArray(prm.xdm);
    const url = prm.page_location || prm.URL;
    const nm = prm.page_title || prm.name;
    const details = { ...(url ? { URL: url } : {}), ...(nm ? { name: nm } : {}) };
    const xdm = own ? prm.xdm : { eventType: "web.webpagedetails.pageViews", ...(Object.keys(details).length ? { web: { webPageDetails: details } } : {}) };
    const web = xdm.web || {};
    return { token, event: { ...event, params: { ...prm, xdm: { ...xdm, web: { ...web, webInteraction: { ...wi, ...(web.webInteraction || {}) } } }, ...(withMap ? { data: merged(prm.data || {}) } : {}) } } };
  };
  // Puts a taken link back only if nothing moved since the take (no later recall, click save, clear or dispose); single use.
  const restore = (token) => {
    if (!token || token.used || disposed || token.gen !== gen || pending) return false;
    token.used = true;
    pending = token.link;
    save(pending);
    return true;
  };
  doc.addEventListener("click", listener, true);
  const uninstall = () => { disposed = true; gen++; pending = null; doc.removeEventListener("click", listener, true); };
  uninstall.recall = grouped ? recall : (event) => ({ event });
  uninstall.restore = grouped ? restore : () => false;
  uninstall.clear = () => {
    gen++;
    pending = null;
    if (persist && !disposed) {
      const st = store();
      if (st) drop(st);
      loaded = true;
    }
  };
  ensureLoaded();
  return uninstall;
}
