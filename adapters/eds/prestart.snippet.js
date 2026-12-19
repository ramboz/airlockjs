(function () {
  var u = "/scripts/airlock/alloy-chamber.worker.js", h = new URL(u, location.href).href, w, failed = null, claimed = false;
  try {
    var t = window.trustedTypes, p = t && t.createPolicy && t.createPolicy("airlock-prestart", { createScriptURL: function (s) { if (s !== u) throw new TypeError("airlock prestart: unexpected worker URL"); return s; } });
    w = new Worker(p ? p.createScriptURL(u) : u);
    w.addEventListener("error", function (e) { failed = e; });
  } catch (e) { return; }
  Object.defineProperty(window, "__airlockPrestart", { value: Object.freeze({ claim: function (url) {
    if (claimed || url !== h) return null;
    claimed = true;
    if (failed) setTimeout(function () { w.dispatchEvent(new ErrorEvent("error", { message: failed.message })); }, 0);
    return w;
  } }) });
})();
