(function () {
  var b = "/scripts/airlock/", u = b + "alloy-chamber.worker.js", g = b + "hub.worker.js", h = window.__airlockHubOptIn, ws = {}, failed = null;
  try {
    var t = window.trustedTypes, p = t && t.createPolicy && t.createPolicy("airlock-prestart", { createScriptURL: function (s) { if (s !== u && !(h && s === g)) throw new TypeError("airlock prestart: unexpected worker URL"); return s; } });
    var mk = function (s, o) { return new Worker(p ? p.createScriptURL(s) : s, o); };
    ws[new URL(u, location.href).href] = mk(u);
    ws[new URL(u, location.href).href].addEventListener("error", function (e) { failed = e; });
    if (h) try { ws[new URL(g, location.href).href] = mk(g, { type: "module" }); } catch (e) {}
  } catch (e) { return; }
  Object.defineProperty(window, "__airlockPrestart", { value: Object.freeze({ claim: function (url) {
    var w = ws[url];
    if (!w) return null;
    ws[url] = 0;
    if (failed && url.indexOf("alloy-chamber") > 0) setTimeout(function () { w.dispatchEvent(new ErrorEvent("error", { message: failed.message })); }, 0);
    return w;
  } }) });
})();
