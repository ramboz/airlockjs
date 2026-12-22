(window.__alloyNS ||= []).push('alloy');
window.alloy = window.alloy || function alloyQueue(...args) {
  return new Promise((resolve, reject) => { window.alloy.q.push([resolve, reject, args]); });
};
window.alloy.q = window.alloy.q || [];
