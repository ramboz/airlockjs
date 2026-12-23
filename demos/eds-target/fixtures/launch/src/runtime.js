// A Launch-style runtime ("Core"): rule engine, data-element resolver with per-event caching, an event bus for the
// standard Core event types, and the _satellite global. Written to follow how a published Launch library behaves,
// not as a copy of Adobe's code (see docs/delivery/perf-072-08/f4f-four-arm.md for the composition and caveats).
const log = (level, ...a) => { if (window.__launchDebug) console[level]('[launch]', ...a); };

export function createRuntime({ dataElements, rules, extensions }) {
  const vars = Object.create(null);
  let eventSeq = 0;
  let cache = new Map();
  const deDefs = new Map(dataElements.map((d) => [d.name, d]));
  const listeners = [];
  const ctxFor = () => ({ seq: eventSeq, getVar: getVar });

  function getVar(name) {
    if (name in vars) return vars[name];
    const def = deDefs.get(name);
    if (!def) return undefined;
    const hit = cache.get(name);
    if (hit && (def.cache === 'session' || hit.seq === eventSeq)) return hit.value;
    let value;
    try {
      value = def.resolve(ctxFor());
    } catch (e) {
      log('warn', 'data element failed', name, e);
    }
    if (value === undefined || value === '') value = def.default;
    if (def.transform) value = def.transform(value);
    cache.set(name, { seq: eventSeq, value });
    return value;
  }

  const bySelector = (target, selector) => {
    const el = target && target.closest ? target.closest(selector) : null;
    return el;
  };

  function run(rule, event) {
    eventSeq += 1;
    try {
      for (const cond of rule.conditions || []) {
        const ok = cond({ getVar, event });
        if (!ok) return false;
      }
      for (const action of rule.actions) action({ getVar, event, ext: extensions });
      return true;
    } catch (e) {
      log('error', 'rule failed', rule.name, e);
      return false;
    }
  }

  function dispatch(type, event = {}) {
    for (const rule of rules) {
      if (rule.event.type !== type) continue;
      if (type === 'timer' && rule.event.ms !== event.ms) continue;
      if (rule.event.selector && !bySelector(event.target, rule.event.selector)) continue;
      if (rule.event.filter && !rule.event.filter(event)) continue;
      run(rule, event);
    }
  }

  // Event sources, registered only for the types some rule listens to (as Core does).
  const wanted = new Set(rules.map((r) => r.event.type));
  const once = (fn) => { let done = false; return (...a) => { if (!done) { done = true; fn(...a); } }; };

  function attach() {
    if (wanted.has('click')) {
      document.addEventListener('click', (e) => dispatch('click', { target: e.target, nativeEvent: e }), true);
    }
    if (wanted.has('submit')) {
      document.addEventListener('submit', (e) => dispatch('submit', { target: e.target, nativeEvent: e }), true);
    }
    if (wanted.has('scroll-depth')) {
      const marks = new Set();
      const onScroll = () => {
        const h = document.documentElement.scrollHeight - innerHeight;
        if (h <= 0) return;
        const pct = Math.round((scrollY / h) * 100);
        for (const m of [25, 50, 75, 90]) {
          if (pct >= m && !marks.has(m)) { marks.add(m); dispatch('scroll-depth', { depth: m }); }
        }
      };
      let ticking = false;
      addEventListener('scroll', () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => { ticking = false; onScroll(); });
      }, { passive: true });
    }
    if (wanted.has('timer')) {
      for (const ms of new Set(rules.filter((r) => r.event.type === 'timer').map((r) => r.event.ms))) {
        setTimeout(() => dispatch('timer', { ms }), ms);
      }
    }
    if (wanted.has('visibility-hidden')) {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') dispatch('visibility-hidden', {}); });
    }
    if (wanted.has('history-change')) {
      for (const m of ['pushState', 'replaceState']) {
        const orig = history[m];
        history[m] = function patched(...a) { const r = orig.apply(this, a); dispatch('history-change', { method: m }); return r; };
      }
      addEventListener('popstate', () => dispatch('history-change', { method: 'popstate' }));
    }
    if (wanted.has('error')) {
      addEventListener('error', (e) => dispatch('error', { message: e.message }));
    }
  }

  const satellite = {
    getVar,
    setVar(name, value) { vars[name] = value; },
    track(name, detail) { dispatch('direct-call', { name, detail }); },
    logger: { log: (...a) => log('log', ...a), warn: (...a) => log('warn', ...a), error: (...a) => log('error', ...a) },
    cookie: {
      get(n) { const m = document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`)); return m ? decodeURIComponent(m[1]) : undefined; },
    },
    buildInfo: { turbineVersion: 'demo', environment: 'production' },
  };

  function start() {
    window._satellite = satellite;
    attach();
    dispatch('library-loaded');
    const ready = once(() => dispatch('dom-ready'));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
    const loaded = once(() => dispatch('window-loaded'));
    if (document.readyState === 'complete') loaded(); else addEventListener('load', loaded);
    return satellite;
  }

  return { start, dispatch, getVar, listeners };
}
