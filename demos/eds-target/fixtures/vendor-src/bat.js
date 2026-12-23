/* Local stand-in for the Bing UET tag core (not Microsoft's code): new UET({ti}) -> pageLoad beacon; uetq.push('event', ...) -> custom beacon. */
(function () {
  var q = window.uetq && window.uetq.push ? window.uetq : [];
  var ti = null;
  function send(evt, extra) {
    var s = 'ti=' + encodeURIComponent(ti) + '&evt=' + evt + (extra || '');
    var img = new Image(); img.src = 'https://bat.bing.com/action/0?' + s;
  }
  function handle(a) {
    if (a && a.ti) { ti = a.ti; send('pageLoad'); return; }
    if (a && a[0] === 'event' && ti) send('custom', a[2] && a[2].event_category ? '&ec=' + encodeURIComponent(a[2].event_category) : '');
  }
  window.UET = function (o) { ti = o.ti; send('pageLoad'); };
  window.uetq = { push: function () { handle(arguments.length > 1 ? Array.prototype.slice.call(arguments) : arguments[0]); } };
  for (var i = 0; i < q.length; i++) handle(q[i]);
})();
