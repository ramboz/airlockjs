// Spec 072-07: the pure half of the EDS Target demo performance comparison (airlock+alloy vs direct alloy). No browser
// and no network here (only spentReasons and claimMarker touch the file system), so test/perf-072-core.test.js covers it directly;
// demos/eds-target/perf/perf-072.mjs does the runs and calls these.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Linear-interpolated quantile (q in [0,1]) of the finite numbers in xs; null when there are none. */
export function quantile(xs, q) {
  const s = xs.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** n, median, p25, p75, min, max of one metric column. */
export function describe(xs) {
  const v = xs.filter((x) => typeof x === "number" && Number.isFinite(x));
  return {
    n: v.length,
    median: quantile(v, 0.5),
    p25: quantile(v, 0.25),
    p75: quantile(v, 0.75),
    min: v.length ? Math.min(...v) : null,
    max: v.length ? Math.max(...v) : null,
  };
}

/** Deterministic PRNG (mulberry32), so a schedule or a bootstrap is reproducible from its seed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Interleaved run order: for each profile and each round, every variant runs once, in a seeded random order inside the
 * round, and profiles alternate round by round. So drift over the session (network, thermal) lands on both variants.
 */
export function schedule({ runs, variants, profiles, seed = 72 }) {
  const rand = rng(seed);
  const out = [];
  for (let round = 0; round < runs; round += 1) {
    for (const profile of profiles) {
      const order = [...variants];
      for (let i = order.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      for (const variant of order) out.push({ round, profile, variant });
    }
  }
  return out;
}

/** Seeded bootstrap 95% interval of median(b) - median(a). */
export function bootstrapMedianDiff(a, b, { iterations = 2000, seed = 7 } = {}) {
  const va = a.filter(Number.isFinite);
  const vb = b.filter(Number.isFinite);
  if (!va.length || !vb.length) return null;
  const rand = rng(seed);
  const pick = (v) => Array.from(v, () => v[Math.floor(rand() * v.length)]);
  const diffs = [];
  for (let i = 0; i < iterations; i += 1) diffs.push(quantile(pick(vb), 0.5) - quantile(pick(va), 0.5));
  return { diff: quantile(vb, 0.5) - quantile(va, 0.5), lo: quantile(diffs, 0.025), hi: quantile(diffs, 0.975) };
}

/** Total blocking time the Lighthouse way (sum of the part of each main-thread long task over 50 ms), from fcp on. */
export function totalBlockingTime(longTasks, fcp) {
  return longTasks.filter((t) => t.start >= (fcp || 0)).reduce((s, t) => s + Math.max(0, t.duration - 50), 0);
}

/** CLS as the largest session window (gap < 1 s, window < 5 s) of shifts without recent input. */
export function cumulativeLayoutShift(shifts) {
  let best = 0;
  let cur = 0;
  let first = null;
  let last = null;
  for (const s of shifts.filter((x) => !x.hadRecentInput).sort((x, y) => x.start - y.start)) {
    if (first !== null && s.start - last < 1000 && s.start - first < 5000) cur += s.value;
    else { cur = s.value; first = s.start; }
    last = s.start;
    best = Math.max(best, cur);
  }
  return best;
}

const PARSE_COMPILE = new Set(["v8.compile", "v8.compileModule", "v8.parseOnBackground", "V8.ParseFunction", "V8.PreParse", "V8.CompileIgnition", "V8.CompileIgnitionFinalization", "V8.CompileCode", "V8.CompileLazy"]);
const SCRIPT_EVAL = new Set(["EvaluateScript", "v8.evaluateModule", "FunctionCall", "TimerFire", "EventDispatch", "FireAnimationFrame", "FireIdleCallback", "RunMicrotasks", "V8.Execute"]);

// Thread CPU time (tdur) of the outermost events: excludes time the thread was blocked (e.g. a worker's synchronous
// importScripts fetch) or descheduled.
function outermostCpuMs(events) {
  let end = -Infinity;
  let total = 0;
  for (const e of [...events].sort((x, y) => x.ts - y.ts)) {
    if (e.ts >= end) { total += typeof e.tdur === "number" ? e.tdur : e.dur; end = e.ts + e.dur; } else end = Math.max(end, e.ts + e.dur);
  }
  return total / 1000;
}

// Sum of the outermost intervals of a set of complete events, so a nested event is not counted twice.
function outermostMs(events) {
  let end = -Infinity;
  let total = 0;
  for (const e of [...events].sort((x, y) => x.ts - y.ts)) {
    const eEnd = e.ts + e.dur;
    if (e.ts >= end) { total += e.dur; end = eEnd; } else if (eEnd > end) { total += eEnd - end; end = eEnd; }
  }
  return total / 1000;
}

/**
 * Main-thread and worker-thread CPU from a Chrome trace. The page renderer is the process that sent the request for
 * the page's document (the `Document` ResourceSendRequest whose URL is `documentUrl`, or the first Document request
 * when no URL is given), and the clock starts at that request; failing that, the process with the most script
 * evaluation. Its CrRendererMain thread is the main thread and its "DedicatedWorker thread"s are the workers.
 * Returns milliseconds: busy (top-level tasks, wall), cpu (the same tasks' thread time), parse/compile, script evaluation, per thread kind, up to endTs.
 */
export function summarizeTrace(traceEvents, { documentUrl, navStartTs, endTs = Infinity } = {}) {
  const threads = new Map();
  for (const e of traceEvents) {
    if (e.ph === "M" && e.name === "thread_name") threads.set(`${e.pid}:${e.tid}`, e.args.name);
  }
  const docReq = traceEvents.find((e) => e.name === "ResourceSendRequest" && e.args && e.args.data && e.args.data.resourceType === "Document"
    && /^https?:/.test(e.args.data.url || "") && (!documentUrl || e.args.data.url === documentUrl));
  let pid = docReq && docReq.pid;
  if (pid === undefined) {
    const counts = new Map();
    for (const e of traceEvents) if (SCRIPT_EVAL.has(e.name) || PARSE_COMPILE.has(e.name)) counts.set(e.pid, (counts.get(e.pid) || 0) + 1);
    pid = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  }
  const t0 = navStartTs ?? (docReq ? docReq.ts : 0);
  const kind = (e) => {
    if (e.pid !== pid) return null;
    const n = threads.get(`${e.pid}:${e.tid}`) || "";
    if (n === "CrRendererMain") return "main";
    if (n.startsWith("DedicatedWorker")) return "worker";
    return null;
  };
  const acc = { main: { tasks: [], parse: [], evalx: [] }, worker: { tasks: [], parse: [], evalx: [] } };
  for (const e of traceEvents) {
    if (e.ph !== "X" || typeof e.dur !== "number" || e.ts < t0 || e.ts > endTs) continue;
    const k = kind(e);
    if (!k) continue;
    if (e.name === "RunTask" || e.name === "ThreadControllerImpl::RunTask") acc[k].tasks.push(e);
    if (PARSE_COMPILE.has(e.name)) acc[k].parse.push(e);
    if (SCRIPT_EVAL.has(e.name)) acc[k].evalx.push(e);
  }
  const sum = (k) => ({ busyMs: outermostMs(acc[k].tasks), cpuMs: outermostCpuMs(acc[k].tasks), parseCompileMs: outermostMs(acc[k].parse), scriptEvalMs: outermostMs(acc[k].evalx) });
  return { main: sum("main"), worker: sum("worker"), navStartTs: t0 };
}

/** Group run rows by `${profile}|${variant}` (and optionally by hero arm) and describe each metric. */
export function groupStats(rows, metrics, { byArm = false } = {}) {
  const groups = new Map();
  for (const r of rows) {
    const key = byArm ? `${r.profile}|${r.variant}|${r.arm}` : `${r.profile}|${r.variant}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const out = {};
  for (const [key, rs] of groups) {
    out[key] = { n: rs.length };
    for (const m of metrics) out[key][m] = describe(rs.map((r) => r[m]));
  }
  return out;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * A self-contained SVG: one panel per metric, one row per profile, a median bar with a p25-p75 whisker per variant.
 * `stats` is groupStats output; `metrics` is [{ key, label }].
 */
export function renderChartSvg(stats, { metrics, profiles, variants, title }) {
  const colors = { airlock: "#1f6feb", direct: "#bf8700" };
  const panelW = 260;
  const rowH = 26;
  const panelH = 30 + profiles.length * (variants.length * rowH + 14);
  const width = 20 + metrics.length * (panelW + 20);
  const height = 50 + panelH + 30;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="sans-serif" font-size="11">`,
    `<rect width="100%" height="100%" fill="#fff"/>`, `<text x="20" y="22" font-size="14" font-weight="bold">${esc(title)}</text>`];
  metrics.forEach(({ key, label }, mi) => {
    const x0 = 20 + mi * (panelW + 20);
    const y0 = 44;
    const maxV = Math.max(1e-9, ...profiles.flatMap((p) => variants.map((v) => (stats[`${p}|${v}`] && stats[`${p}|${v}`][key] && stats[`${p}|${v}`][key].p75) || 0)));
    const scale = (panelW - 120) / maxV;
    parts.push(`<text x="${x0}" y="${y0}" font-weight="bold">${esc(label)}</text>`);
    let y = y0 + 14;
    for (const p of profiles) {
      parts.push(`<text x="${x0}" y="${y + 10}" fill="#555">${esc(p)}</text>`);
      y += 14;
      for (const v of variants) {
        const d = stats[`${p}|${v}`] && stats[`${p}|${v}`][key];
        const bx = x0 + 60;
        parts.push(`<text x="${x0 + 4}" y="${y + 14}">${esc(v)}</text>`);
        if (d && d.median !== null) {
          parts.push(`<rect x="${bx}" y="${y + 4}" width="${Math.max(1, d.median * scale)}" height="14" fill="${colors[v] || "#888"}"/>`);
          parts.push(`<line x1="${bx + d.p25 * scale}" x2="${bx + d.p75 * scale}" y1="${y + 11}" y2="${y + 11}" stroke="#000"/>`);
          const shown = key === "cls" ? d.median.toFixed(3) : Math.round(d.median);
          parts.push(`<text x="${bx + Math.max(d.median, d.p75) * scale + 4}" y="${y + 15}">${shown}</text>`);
        } else parts.push(`<text x="${bx}" y="${y + 15}" fill="#999">n/a</text>`);
        y += rowH - 6;
      }
      y += 8;
    }
  });
  parts.push(`<text x="20" y="${height - 10}" fill="#555">Bar: median. Line: p25 to p75.</text>`, "</svg>");
  return parts.join("\n");
}

// ------------------------------------------------------------------------------------------------- live guards
// The owner's grant covers at most 200 loads of the hosted demo, smoke included, to the airlock-072-demo datastream.

export const LIVE_HOSTS = Object.freeze(["main--airlock-eds-demo--adobe-rnd.aem.page", "edge.adobedc.net", "adobedc.demdex.net", "ot.aem.live"]);
export const MAX_LIVE_LOADS = 200;
export const SMOKE_LOADS = 2;

export const parseMode = (m) => (m === "offline" || m === "live" ? m : null);

/** The live proxy route: allowlisted hosts on 443 only; null makes the proxy answer 403. */
export function liveRoute(host, port) {
  const h = String(host).toLowerCase();
  return LIVE_HOSTS.includes(h) && port === 443 ? { host: h, port } : null;
}

export const plannedLoads = ({ runs, variants, profiles, smoke = SMOKE_LOADS }) => runs * variants * profiles + smoke;

export function liveRefusals({ env, head, dirty, spent = [], loads, runs = 1, warm = false }) {
  const r = [];
  if (warm) r.push("--warm is not allowed in live mode (its priming load would double the traffic)");
  if (env.AIRLOCK_PERF_072_LIVE_GRANT !== "1") r.push("no owner grant (AIRLOCK_PERF_072_LIVE_GRANT=1)");
  if (!Number.isInteger(runs) || runs < 1) r.push("--runs must be a positive integer");
  else if (!(loads <= MAX_LIVE_LOADS)) r.push(`plan of ${loads} loads exceeds the ${MAX_LIVE_LOADS}-load cap`);
  const go = typeof env.AIRLOCK_072_GO_SHA === "string" ? env.AIRLOCK_072_GO_SHA.trim() : "";
  if (!go || go !== head) r.push("HEAD is not AIRLOCK_072_GO_SHA");
  if (dirty) r.push("dirty worktree");
  for (const s of spent) r.push(`run already spent: ${s}`);
  return r;
}

/** Creates a marker only if it does not exist yet (O_EXCL), so two concurrent runs cannot both claim it. */
export function claimMarker(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, text, { flag: "wx" });
    return true;
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  }
}

/** The 072-08 live attempt's own spent markers (072-07's are separate and already used). */
export const spentMarkers = ({ root, home }) => ({
  "worktree marker": join(root, "rig/out/perf-072/live-072-08.started"),
  "shared marker": join(home, ".airlock/perf-072-08-live.started"),
  "report written": join(root, "docs/delivery/perf-072-08/live-report.md"),
});

/** markers: { reason: path }; a run is spent once any of them exists. */
export const spentReasons = (markers) => Object.entries(markers).filter(([, p]) => existsSync(p)).map(([k]) => k);

/** Edge reports an upstream (Target) failure as 207 Multi-Status, so that counts as an error with failures and >= 400. */
export const edgeErrorCount = (requests) => requests.filter((r) => r.edge && (r.failed || r.status === 207 || r.status >= 400)).length;

/** A smoke load passes only if it ran, showed a hero, martech did not fail and no Edge call errored. */
export const smokeOk = (row) => row.done === true && !row.error && !row.failed && row.edgeErrors === 0 && row.heroShown !== null && row.heroShown !== undefined;

/** Stop rule: more than 10 failed loads (not done, errored or martech failed) in a row, or Edge errors on more than 20% of loads (judged from the 10th load). */
export function createStopRule({ maxConsecutiveFailures = 10, maxEdgeErrorShare = 0.2, minLoads = 10 } = {}) {
  let consecutive = 0;
  let loads = 0;
  let edgeErrorLoads = 0;
  return {
    record(row) {
      loads += 1;
      consecutive = row.done === true && !row.error && !row.failed ? 0 : consecutive + 1;
      if (row.edgeErrors > 0) edgeErrorLoads += 1;
      if (consecutive > maxConsecutiveFailures) return `more than ${maxConsecutiveFailures} consecutive failed loads`;
      if (loads >= minLoads && edgeErrorLoads / loads > maxEdgeErrorShare) return `Edge errors on more than ${Math.round(maxEdgeErrorShare * 100)}% of loads`;
      return null;
    },
  };
}

/** Outputs are numbers, booleans and the hero heading: anything ID-, URL- or path-shaped is a leak. */
export function outputLeakFindings(text, { secrets = [] }) {
  const found = [];
  const needles = secrets.flatMap((s) => [s, encodeURIComponent(s), ...(s.includes("@") ? [s.split("@")[0]] : [])]).filter((s) => s && s.length >= 4);
  if (needles.some((s) => text.includes(s))) found.push("secret-value");
  if (/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(text)) found.push("uuid");
  if (/\b[0-9A-F]{24}@AdobeOrg\b/i.test(text)) found.push("org-shape");
  if (/https?:\/\/(?!www\.w3\.org\/)/.test(text)) found.push("url");
  if (/\/(?:Users|home|private\/var|var\/folders)\//.test(text)) found.push("local-path");
  if (/\beyJ[A-Za-z0-9_-]{8,}\.eyJ/.test(text)) found.push("jwt");
  if (/\b\d{38}\b/.test(text)) found.push("ecid-shape");
  return found;
}

// The hub arm must really run the hub path and the other arms must not; anything else is a failed load, never a median.
export const hubArmMismatch = (variant, hubSession, hubFallback) => (variant.startsWith("hub") ? !hubSession || !!hubFallback : !!hubSession);

// The hub arm declares a head early config, so it must also have adopted the early session (no early fallback, takeEarly taken); otherwise it would silently measure the ordinary hub boot.
export const hubFallbackOf = ({ hubSession, hubFallback, earlyFallback, earlyAdopted }) =>
  hubFallback || earlyFallback || (hubSession && !earlyAdopted ? "early session not adopted" : null);

// Spec 072-08 f-4g: a variant is `<base>[@<tier>][-returning]` (launch@M, airlock-tags@L-returning); the tier is S, M or L.
export const parseVariant = (variant) => {
  const returning = /-returning$/.test(variant);
  const [base, tier = null] = variant.replace(/-returning$/, "").split("@");
  return { base, tier, returning };
};

// Spec 072-08 f-4f/f-4g: the third-party stub hosts, by the kind of request they carry.
const THIRD_PARTY_KIND = {
  "assets.adobedtm.com": "launch", "www.googletagmanager.com": "gtag", "connect.facebook.net": "fbevents", "www.google-analytics.com": "ga",
  "www.google.com": "ads", "www.googleadservices.com": "ads", "www.facebook.com": "fb", "static.heatmap-demo.example": "heatmap", "cmp.consent-demo.example": "cmp",
  "snap.licdn.com": "liinsight", "px.ads.linkedin.com": "linkedin", "bat.bing.com": "bing", "widget.chat-demo.example": "chat", "analytics.video-demo.example": "video",
};
const KINDS = ["launch", "gtag", "fbevents", "ga", "ads", "fb", "heatmap", "cmp", "liinsight", "linkedin", "bing", "chat", "video"];
export const thirdPartyCounts = (reqs) => {
  const out = Object.fromEntries(KINDS.map((k) => [k, 0]));
  for (const r of reqs) if (THIRD_PARTY_KIND[r.host]) out[THIRD_PARTY_KIND[r.host]] += 1;
  return out;
};

// The vendor traffic a tag arm must have produced, by tier: S is the original four, M adds LinkedIn, Bing and the chat widget, L adds the video tag.
const TIER_NEED = { S: ["ga", "ads", "fb", "heatmap"], M: ["ga", "ads", "fb", "heatmap", "linkedin", "bing", "chat"] };
TIER_NEED.L = [...TIER_NEED.M, "video"];

// The arms that run the third-party tags (Launch, and the Airlock arms with ?tags=1) must have actually sent every vendor's traffic, and the arms
// that do not must have none: a tag arm that silently dropped a tag would flatter itself. The banner appears only when no CMP choice is stored.
export const tagArmMismatch = (variant, { tp, satellite, tagsFailed, scriptsFailed = [] }) => {
  const { base, tier, returning } = parseVariant(variant);
  const runsTags = base === "launch" || base.endsWith("-tags");
  if (!runsTags) return Object.entries(tp).some(([, n]) => n > 0) ? "unexpected third-party traffic in an arm without tags" : null;
  if (tagsFailed) return `tags failed: ${tagsFailed}`;
  if (scriptsFailed.length) return `vendor script failed to load: ${scriptsFailed.join(", ")}`;
  if (base === "launch" && !satellite) return "the Launch container did not start (no _satellite)";
  const need = [...TIER_NEED[tier || "S"], ...(returning ? [] : ["cmp"])];
  const missing = need.filter((k) => !tp[k]);
  return missing.length ? `tag traffic missing: ${missing.join(", ")}` : null;
};

// The tag events a load sent, as sorted "kind:key" strings with their counts, from the third-party requests (host, path, query, body). The key is what the
// vendor calls the event: GA4 and Ads `en`, Meta `ev`, Bing `evt`, LinkedIn a conversion id (lead) or none (page view); chat, video and the recorder count
// one event per beacon. Script fetches and config pings with no event name are not events. A batched GA4 POST (shared params on the query, one `en=` line
// per event in the body, as gtag and the Airlock coalescer send it) counts one event per body line, so batching never hides or merges events.
const SCRIPT_PATH = /\.m?js$/;
// Vendor script requests (a tag host, a .js path) that failed to load; a tag arm whose script never arrived is not running that tag.
export const failedVendorScripts = (reqs) => reqs.filter((r) => r.failed && THIRD_PARTY_KIND[r.host] && SCRIPT_PATH.test(r.path)).map((r) => `${r.host}${r.path}`);
// The recorded body of a request: Chrome omits postData for some bodies and says so with hasPostData, which must never read as "no body".
export const requestBodyFields = (request) => ({ body: request.postData || "", bodyMissing: !!request.hasPostData && !request.postData });
export const tagEventKeys = ({ host, path, query = "", body = "", bodyMissing = false }) => {
  const kind = THIRD_PARTY_KIND[host];
  if (!kind || ["launch", "gtag", "fbevents", "liinsight", "cmp"].includes(kind) || SCRIPT_PATH.test(path)) return [];
  if (kind === "ga" || kind === "ads") {
    // A POST whose body the tracer could not read is flagged, never silently counted as zero events; so is a body that is not form-encoded lines.
    if (bodyMissing) return [`${kind}:body-missing`];
    if (/^\s*[[{]/.test(body)) return [`${kind}:json-body`];
    const lines = body ? String(body).split(/\r?\n/).filter(Boolean) : [];
    const fromBody = lines.map((l) => new URLSearchParams(l).get("en")).filter(Boolean);
    // A single-event hit carries its name on the query even when it also has a body (for example a user-property line); body lines with `en` win.
    const names = fromBody.length ? fromBody : [new URLSearchParams(query).get("en")];
    return names.filter(Boolean).map((n) => `${kind}:${n}`);
  }
  const q = new URLSearchParams(query);
  if (kind === "bing") return q.get("evt") ? [`bing:${q.get("evt")}`] : [];
  if (kind === "fb") return [`fb:${q.get("ev") || "?"}`];
  if (kind === "linkedin") return [`linkedin:${q.get("conversionId") ? "lead" : "page_view"}`];
  return [kind];
};
export const tagEventKey = (r) => tagEventKeys(r)[0] ?? null;
export const tagEvents = (reqs) => {
  const out = {};
  for (const r of reqs) for (const k of tagEventKeys(r)) out[k] = (out[k] || 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
};

// Per-run parity: the Launch and Airlock arms of one tier must send the same tag events. `allowed` lists the documented, unavoidable differences
// (key -> reason); an allowed key may differ, anything else is a mismatch. Returns the differences (an empty array is parity).
export const tagEventParity = (a, b, allowed = {}, optional = {}) => {
  const out = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] || 0, y = b[k] || 0;
    if (x === y) continue;
    // An allowed key may differ in count, but never in presence: an arm that drops the event entirely (or invents it) is still a mismatch.
    if (k in allowed && x > 0 && y > 0) continue;
    // An optional key is timer-driven: it may be absent from either arm in a single load, but when both arms send it the counts must be equal (handled by x === y above).
    if (k in optional && (x === 0 || y === 0)) continue;
    out.push(`${k}: ${x} vs ${y}`);
  }
  return out;
};

// f-4g: per-load tag-event parity. For each (profile, tier, visitor kind) the reference is the most common tag-event signature of the Launch loads; every
// tag-arm load of the same group must send exactly those events (ANY documented, unavoidable difference goes in PARITY_ALLOWED with its reason).
// A mismatching load is marked failed so it never reaches a median, and the run exits non-zero.
export const PARITY_ALLOWED = {
  // Counts of these may differ between arms, never presence: the key must be sent at least once in both. Events are counted per event (batched GA4 bodies are decoded), so a difference here is not request batching. ga:scroll and chat are NOT here: both are exact (4 and 1) in every tag-arm load.
  "heatmap": "the recorder flushes on a timer and on unload; its beacon count depends on when the load is read",
};
export const PARITY_OPTIONAL = {
  "ga:user_engagement": "GA4's 10 s engagement timer races the end of the load, so the event is present in some loads and absent in others; when both arms send it the counts must match (Launch used to send 2 because its 10 s timer also ran the 30 s rule)",
};
const modal = (xs) => { const c = new Map(); for (const x of xs) c.set(x, (c.get(x) || 0) + 1); return [...c.entries()].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0]?.[0]; };
export function enforceTagParity(rows) {
  const groupOf = (r) => { const v = parseVariant(r.variant); return `${r.profile}|${v.tier || "S"}|${v.returning}`; };
  const sig = (r) => JSON.stringify(r.tagEvents || {});
  const ref = {};
  const counts = {};
  for (const r of rows) if (r.done && !r.failed && parseVariant(r.variant).base === "launch") { const g = groupOf(r); counts[g] = counts[g] || {}; counts[g][sig(r)] = (counts[g][sig(r)] || 0) + 1; }
  for (const [g, c] of Object.entries(counts)) ref[g] = JSON.parse(Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]);
  const live = (r) => r.done && !r.failed && (parseVariant(r.variant).base === "launch" || parseVariant(r.variant).base.endsWith("-tags"));
  const mismatches = [];
  // Optional keys are compared across every load of the group, not against the modal Launch signature (which may lack the key): the non-zero counts of
  // an optional key must agree across arms; Launch's own non-zero count is the reference when it has one.
  const optRef = {};
  for (const k of Object.keys(PARITY_OPTIONAL)) {
    const byGroup = {};
    for (const r of rows) if (live(r) && (r.tagEvents || {})[k] > 0) { const g = groupOf(r); (byGroup[g] = byGroup[g] || { launch: [], all: [] }); byGroup[g].all.push(r.tagEvents[k]); if (parseVariant(r.variant).base === "launch") byGroup[g].launch.push(r.tagEvents[k]); }
    for (const [g, v] of Object.entries(byGroup)) (optRef[g] = optRef[g] || {})[k] = modal(v.launch.length ? v.launch : v.all);
  }
  for (const r of rows) {
    if (!live(r)) continue;
    const g = groupOf(r);
    const diffs = ref[g] ? tagEventParity(ref[g], r.tagEvents || {}, PARITY_ALLOWED, PARITY_OPTIONAL) : ["no Launch reference"];
    for (const k of Object.keys(PARITY_OPTIONAL)) { const n = (r.tagEvents || {})[k] || 0; if (n > 0 && optRef[g]?.[k] !== n) diffs.push(`${k}: ${n} vs group reference ${optRef[g]?.[k]}`); }
    if (diffs.length) { mismatches.push({ variant: r.variant, profile: r.profile, seq: r.seq, diffs }); r.done = false; r.failed = true; r.error = `tag-event parity: ${diffs.join("; ")}`; }
  }
  return { reference: ref, allowed: PARITY_ALLOWED, optional: PARITY_OPTIONAL, mismatches, ...optionalPresence(rows) };
}

// Per tag arm (launch, airlock-tags, hub-tags; all tiers, profiles and visitor kinds): how many loads sent each optional key. An arm that never sends a key
// another arm sends is a failure of the whole run, however the per-load comparison went. Rows are read as recorded (done/failed flags are ignored).
export function optionalPresence(rows) {
  const presence = {};
  for (const k of Object.keys(PARITY_OPTIONAL)) {
    presence[k] = {};
    for (const r of rows) { const base = parseVariant(r.variant).base; if (!(base === "launch" || base.endsWith("-tags"))) continue; const e = (presence[k][base] = presence[k][base] || { present: 0, loads: 0 }); e.loads++; if ((r.tagEvents || {})[k] > 0) e.present++; }
  }
  const armFailures = [];
  for (const [k, arms] of Object.entries(presence)) { const any = Object.values(arms).some((e) => e.present > 0); for (const [arm, e] of Object.entries(arms)) if (any && e.present === 0) armFailures.push(`${arm} never sent ${k} in ${e.loads} loads while another arm did`); }
  return { presence, armFailures };
}


// Spec 072-08 f-4g: the Event Timing / long-task summary of the post-load interaction. Event Timing reports only events of 16 ms or more, so a click
// with none above that is recorded as 0 ("under 16 ms"), not dropped; ixDurationMs is the longest event of any type, not the click.
export const summarizeInteraction = (ix, longTasks) => {
  const clicks = ix.filter((e) => e.name === "click" || e.name === "pointerup" || e.name === "mouseup");
  const worst = (xs, f) => (xs.length ? Math.max(...xs.map(f)) : 0);
  return {
    ixEvents: ix.length, ixDurationMs: worst(ix, (e) => e.duration), ixClickDurationMs: worst(clicks, (e) => e.duration),
    ixInputDelayMs: worst(ix, (e) => e.processingStart - e.start), ixProcessingMs: worst(ix, (e) => e.processingEnd - e.processingStart),
    ixLongTaskCount: longTasks.length, ixLongTaskMs: longTasks.reduce((n, t) => n + t.duration, 0),
  };
};
