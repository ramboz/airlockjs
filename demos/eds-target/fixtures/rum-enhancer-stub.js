// Stand-in for @adobe/helix-rum-enhancer (spec 072-04). The real script is never fetched. Like the enhancer, it
// reports through stock sampleRUM's own sendPing: an experiment checkpoint and an interaction checkpoint.
// The experiment checkpoint is a transport proof only (it shows enhancer-originated pings reach the collector); it
// is not a model of the real enhancer's experiment payload.
(() => {
  const { sampleRUM } = window.hlx.rum;
  sampleRUM.sendPing('experiment', performance.now(), { source: 'demo-hero', target: 'challenger' });
  sampleRUM.sendPing('click', performance.now(), { source: 'main .hero', target: '/pricing' });
})();
