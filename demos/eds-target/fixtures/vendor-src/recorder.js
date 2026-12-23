/* Local stand-in for a session-recording vendor script (not a real vendor's code). It does what such recorders do:
   snapshot the DOM once, then record mutations, pointer moves, clicks and scrolls, and post batches. */
(function () {
  var host = 'https://static.heatmap-demo.example';
  var buf = [];
  var t0 = performance.now();
  var sid = Math.random().toString(36).slice(2);
  function push(type, data) { buf.push({ t: Math.round(performance.now() - t0), type: type, data: data }); if (buf.length > 500) flush(); }
  function path(el) {
    var parts = [];
    while (el && el.nodeType === 1 && parts.length < 6) {
      var p = el.tagName.toLowerCase();
      if (el.id) { parts.unshift(p + '#' + el.id); break; }
      var i = 1; var s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName) i++;
      parts.unshift(p + ':nth-of-type(' + i + ')');
      el = el.parentElement;
    }
    return parts.join('>');
  }
  function flush() {
    if (!buf.length) return;
    var body = JSON.stringify({ sid: sid, url: location.href, events: buf });
    buf = [];
    if (navigator.sendBeacon) navigator.sendBeacon(host + '/collect', body);
    else fetch(host + '/collect', { method: 'POST', body: body, keepalive: true });
  }
  push('snapshot', { html: document.documentElement.outerHTML.length, w: innerWidth, h: innerHeight });
  new MutationObserver(function (ms) {
    ms.forEach(function (m) { push('mut', { k: m.type, p: path(m.target) }); });
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  var lastMove = 0;
  addEventListener('mousemove', function (e) {
    var n = performance.now();
    if (n - lastMove < 100) return;
    lastMove = n; push('move', { x: e.clientX, y: e.clientY });
  }, { passive: true, capture: true });
  addEventListener('click', function (e) { push('click', { x: e.clientX, y: e.clientY, p: path(e.target) }); }, { passive: true, capture: true });
  var lastScroll = 0;
  addEventListener('scroll', function () {
    var n = performance.now();
    if (n - lastScroll < 100) return;
    lastScroll = n; push('scroll', { y: scrollY });
  }, { passive: true, capture: true });
  setInterval(flush, 5000);
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(); });
})();
