// Stand-in for @adobe/helix-rum-enhancer (spec 072-04). The real script is never fetched. Like the enhancer, it
// reports through stock sampleRUM's own sendPing: an experiment checkpoint and an interaction checkpoint.
(() => {
  const { sampleRUM } = window.hlx.rum;
  sampleRUM.sendPing('experiment', performance.now(), { source: 'demo-hero', target: 'challenger' });
  sampleRUM.sendPing('click', performance.now(), { source: 'main .hero', target: '/pricing' });
})();
