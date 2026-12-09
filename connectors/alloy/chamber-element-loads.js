// Element `src` loads in the Alloy chamber (064-18 AC2). A worker has no network element, so a load
// is never made here: it is either reported to the seam as a tagged diagnostic or handed to the seam.
// `post` sends a chamber->main message; `schedule` defers the element's callback.
export const LOAD_REASONS = {
  SCRIPT: "script-not-bridged: a script load does not leave the chamber (064-22)",
  IFRAME: "iframe-not-bridged: an iframe load does not leave the chamber (064-22)",
};

// IMG (DS-12): a governed GET through `fetch`, the chamber's intercepted fetch, so the seal's consent
// gate, endpoint ceiling, diagnostics and timeout apply. onload only on a real ok response; a hold,
// refusal, timeout or network failure fires onerror.
export function createElementLoads({ post, fetch, schedule = setTimeout }) {
  function loadImage(el, u) {
    // Settle the outcome first, then call exactly one callback outside the rejection chain; a throw
    // from the callback is rethrown asynchronously and never routed into onerror.
    const fire = (name, arg) => {
      if (typeof el[name] !== "function") return;
      try { el[name](arg); } catch (e) { queueMicrotask(() => { throw e; }); }
    };
    Promise.resolve()
      .then(() => fetch(u, { method: "GET" }))
      .then((res) => !!(res && res.ok), () => false)
      .then((ok) => (ok ? fire("onload") : fire("onerror", new Error("image load failed"))));
  }
  function reportLoad(el, url) {
    const u = String(url);
    if (!u || u.startsWith("about:") || u.startsWith("javascript:")) return;
    if (el.tagName === "IMG") return loadImage(el, u);
    post("unbridged-load", { tag: el.tagName, url: u, reason: LOAD_REASONS[el.tagName] });
    schedule(() => { if (typeof el.onerror === "function") el.onerror(new Error("not bridged")); }, 0);
  }
  return { reportLoad };
}
