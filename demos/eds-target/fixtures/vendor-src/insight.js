/* Local stand-in for the LinkedIn Insight tag core (not LinkedIn's code): partner ids -> base-tag beacon; lintrk('track') -> conversion beacon. */
(function () {
  var ids = window._linkedin_data_partner_ids || [];
  function send(extra) {
    ids.forEach(function (pid) {
      var q = 'pid=' + encodeURIComponent(pid) + (extra || '') + '&fmt=gif';
      var img = new Image(); img.src = 'https://px.ads.linkedin.com/collect?' + q;
    });
  }
  var old = window.lintrk && window.lintrk.q ? window.lintrk.q : [];
  window.lintrk = function (cmd, o) { if (cmd === 'track' && o && o.conversion_id) send('&conversionId=' + encodeURIComponent(o.conversion_id)); };
  send('');
  old.forEach(function (a) { window.lintrk.apply(null, a); });
})();
