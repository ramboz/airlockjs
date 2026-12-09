/**
 * Main-thread link-click collection — spec 064-20 (B4). The chamber has no DOM (ADR-0014), so Alloy's own
 * click collection cannot run there; a page's `clickCollectionEnabled` is forwarded unchanged to the chamber's
 * config (bug 008) and is left unset when absent. The click side of stock Alloy's ActivityCollector runs HERE: one capture-phase
 * `document` click listener that reads the clicked link and hands ONE event to the mediated queue: the
 * `web.webinteraction.linkClicks` details with, when personalization rendered a click-tracked or decorated item, the
 * `decisioning.propositionInteract` data merged in (064-25; a click on a non-link sends the interact alone). Nothing leaves the page from here; the event goes through the same seam gate as every other push.
 * Mirrors stock Alloy 2.31.1 (`web.webInteraction`, `__adobe.analytics.contextData.a.activitymap`).
 */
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

// A filter's replacement xdm/data may only carry plain data to the chamber: functions, symbols and DOM/class instances are omitted; a cycle or excess depth rejects the replacement.
function dataOnly(v, depth = 0) {
  if (depth > 20) throw new Error("too deep");
  if (v === null || ["string", "number", "boolean"].includes(typeof v)) return v;
  if (Array.isArray(v)) return v.map((x) => { const c = dataOnly(x, depth + 1); return c === undefined ? null : c; });
  if (typeof v !== "object" || (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) return undefined;
  const out = {};
  for (const k of Object.keys(v)) { const c = dataOnly(v[k], depth + 1); if (c !== undefined) out[k] = c; }
  return out;
}
const plain = (v) => { try { const c = dataOnly(v); return c && typeof c === "object" && !Array.isArray(c) ? c : undefined; } catch (e) { return undefined; } };

/**
 * Install the collector.
 * @param {{ document: Document, window?: Window, enqueue: (evt: object) => void, config?: object, linkClicksEnabled?: boolean, collectInteraction?: (target: Element) => { metas: object[], label?: string, token?: string, viewName?: string }, getPageName?: () => string | undefined, onDiagnostic?: (record: object) => void }} deps
 * @returns {() => void} uninstall
 */
export function installLinkClickCollection({ document: doc, window: win = globalThis.window, enqueue, config = {}, collectInteraction, getPageName, linkClicksEnabled = true, onDiagnostic }) {
  if (!doc || typeof doc.addEventListener !== "function") return () => {};
  const cc = { internalLinkEnabled: true, externalLinkEnabled: true, downloadLinkEnabled: true, ...(config.clickCollection || {}) };
  const qualifier = typeof config.downloadLinkQualifier === "string" ? config.downloadLinkQualifier : DEFAULT_DOWNLOAD_QUALIFIER;
  const grouped = cc.eventGroupingEnabled === true;
  const modernFilter = isFn(cc.filterClickDetails) ? cc.filterClickDetails : null;
  const legacyFilter = !modernFilter && isFn(config.onBeforeLinkClickSend) ? config.onBeforeLinkClickSend : null;
  const filtering = !grouped && !!(modernFilter || legacyFilter);
  const str = (v) => typeof v === "string" && v !== "";
  const valid = (p) => str(p.linkUrl) && str(p.linkType) && str(p.linkName) && str(p.linkRegion);
  const mapValid = (p) => str(p.pageName) && str(p.linkName) && str(p.linkRegion) && p.pageIDType !== undefined && p.pageIDType !== null;
  const enabled = (type) => !((type === "download" && !cc.downloadLinkEnabled) || (type === "exit" && !cc.externalLinkEnabled) || (type === "other" && !cc.internalLinkEnabled));
  const listener = (event) => {
    try {
      if (event.s_fe) return;
      const target = typeof event.composedPath === "function" && event.composedPath().length > 0 ? event.composedPath()[0] : event.target;
      if (!target) return;
      if (doc.getElementById && doc.getElementById("cppXYctnr")) return;
            // Stock builds ONE event per click: the link click and the proposition interact are merged into it.
      const interaction = collectInteraction ? collectInteraction(target) : null;
      const interact = interaction && interaction.metas.length ? interactNotificationXdm(interaction) : null;
      let link = null;
      if (linkClicksEnabled) {
        try { link = linkClick(target); } catch (e) {
          // Stock's failure path: a throwing filter stops the whole event, Target segment included.
          if (typeof onDiagnostic === "function") onDiagnostic({ level: "warn", kind: "click-filter-threw", reason: `a click filter threw; the click event was not sent: ${e && e.message ? e.message : String(e)}` });
          return;
        }
      }
      if (link && interact) {
        const { web: interactWeb, ...rest } = interact;
        enqueue({ event: "page_view", xdm: { ...link.xdm, ...rest, web: { ...link.xdm.web, ...(interactWeb || {}) } }, data: link.data });
      } else if (link) enqueue({ event: "page_view", ...link });
      else if (interact) enqueue({ event: "page_view", xdm: interact });
    } catch (e) { /* click collection must never break the page */ }
  };
  const linkClick = (target) => {
    const el = findClickable(target);
    if (!el) return null;
    const url = (() => { try { return new URL(el.href || "", win.location.href).href; } catch (e) { return win.location.href; } })();
    const remembered = getPageName && getPageName();
    const props = { pageName: remembered || win.location.href, pageIDType: remembered ? 1 : 0, linkUrl: url, linkType: linkType(win, qualifier, url, el), linkRegion: linkRegion(el), linkName: linkName(el) };
    const buildXdm = () => ({ eventType: "web.webinteraction.linkClicks", web: { webInteraction: { name: props.linkName, region: props.linkRegion, type: props.linkType, URL: props.linkUrl, linkClicks: { value: 1 } } } });
    const buildData = () => ({ __adobe: { analytics: { contextData: { a: { activitymap: { page: props.pageName, link: props.linkName, region: props.linkRegion, pageIDType: props.pageIDType } } } } } });
    let xdm; let data;
    if (filtering) {
      if (modernFilter) {
        const f = { ...props, clickedElement: target };
        if (modernFilter(f) === false) return null;
        for (const k of Object.keys(props)) props[k] = f[k];
      } else {
        const opts = { clickedElement: target };
        if (valid(props)) opts.xdm = buildXdm();
        if (mapValid(props)) opts.data = buildData();
        if (opts.xdm || opts.data) {
          if (legacyFilter(opts) === false) return null;
          xdm = plain(opts.xdm);
          data = plain(opts.data);
        }
      }
    }
    if (!valid(props) || !enabled(props.linkType)) return null;
    return { xdm: xdm || buildXdm(), ...(filtering && !mapValid(props) ? {} : { data: data || buildData() }) };
  };
  doc.addEventListener("click", listener, true);
  return () => doc.removeEventListener("click", listener, true);
}
