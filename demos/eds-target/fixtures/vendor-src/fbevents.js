/* Local stand-in for the vendor fbevents.js (not Meta's code): fbq('init'|'track') -> the /tr image beacon. */
(function () {
  var old = window.fbq;
  var q = old && old.queue ? old.queue : [];
  var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
  var ids = [];
  function fire(ev, data) {
    ids.forEach(function (id) {
      var p = { id: id, ev: ev, dl: location.href, rl: document.referrer, if: 'false', ts: Date.now(), sw: screen.width, sh: screen.height };
      Object.keys(data || {}).forEach(function (k) { p['cd[' + k + ']'] = data[k]; });
      var q = Object.keys(p).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(p[k]); }).join('&');
      var img = new Image(); img.src = 'https://www.facebook.com/tr?' + q;
    });
  }
  n.callMethod = function (cmd, a, b) { if (cmd === 'init') ids.push(a); else if (cmd === 'track') fire(a, b); };
  n.queue = [];
  q.forEach(function (a) { n.callMethod.apply(n, a); });
})();
