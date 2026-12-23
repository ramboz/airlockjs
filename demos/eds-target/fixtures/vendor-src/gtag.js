/* Local stand-in for the vendor gtag.js (not Google's code): the same wire contract the container tag has,
   i.e. a /g/collect beacon per event and an AW ccm/collect beacon for the conversion id, with Consent Mode state. */
(function () {
  window.dataLayer = window.dataLayer || [];
  var gcs = 'G111', cids = {}, cid = (document.cookie.match(/_ga=GA1\.1\.(\d+\.\d+)/) || [])[1] || (Math.floor(Math.random() * 1e9) + '.' + Math.floor(Date.now() / 1000));
  function send(base, params) {
    var q = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    var img = new Image(); img.src = base + '?' + q;
  }
  function handle(args) {
    var cmd = args[0];
    if (cmd === 'js') return;
    if (cmd === 'consent') { gcs = args[2].analytics_storage === 'granted' ? 'G111' : 'G100'; return; }
    if (cmd === 'config') { cids[args[1]] = args[2] || {}; return; }
    if (cmd === 'event') {
      var to = (args[2] || {}).send_to;
      Object.keys(cids).forEach(function (id) {
        if (to && to !== id) return;
        var p = { v: '2', tid: id, gtm: 'demo', cid: cid, gcs: gcs, en: args[1], dl: location.href, dt: document.title, sr: screen.width + 'x' + screen.height, ul: navigator.language };
        var extra = args[2] || {}; Object.keys(extra).forEach(function (k) { p['ep.' + k] = extra[k]; });
        send(id.indexOf('AW-') === 0 ? 'https://www.google.com/ccm/collect' : 'https://www.google-analytics.com/g/collect', p);
      });
    }
  }
  var existing = window.dataLayer.slice();
  window.dataLayer.push = function () { for (var i = 0; i < arguments.length; i++) handle(arguments[i]); return Array.prototype.push.apply(window.dataLayer, arguments); };
  existing.forEach(handle);
})();
