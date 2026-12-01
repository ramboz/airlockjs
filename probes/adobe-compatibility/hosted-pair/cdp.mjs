// Passive network evidence over the browser's own DevTools endpoint: every request of the page AND of every
// auto-attached worker (flat sessions), with its initiator scripts, request body, status, response headers and body
// digest, plus any WebSocket creation. It observes; it never routes, fulfils, mutates or sends a request itself.
import { createHash } from "node:crypto";

const WORKER_TYPES = new Set(["worker", "shared_worker", "service_worker"]);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

function initiatorScripts(init) {
  const urls = new Set();
  if (init?.url) urls.add(init.url);
  const walk = (stack) => {
    for (let s = stack; s; s = s.parent) for (const f of s.callFrames ?? []) if (f.url) urls.add(f.url);
  };
  walk(init?.stack);
  return [...urls];
}

export async function connectCollector(wsUrl, { timeoutMs = 10000 } = {}) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("timeout: devtools connect")), timeoutMs);
    ws.addEventListener("open", () => { clearTimeout(t); res(); }, { once: true });
    ws.addEventListener("error", () => { clearTimeout(t); rej(new Error("devtools connect failed")); }, { once: true });
  });
  let seq = 0;
  const waiting = new Map();
  const sessions = new Map(); // sessionId -> "page" | "worker"
  const reqs = new Map();
  const sockets = [];
  const scriptSha = {};
  const errors = [];
  const pending = new Set();
  const track = (p) => { const t = p.catch((e) => errors.push(String(e?.message ?? e))).finally(() => pending.delete(t)); pending.add(t); return t; };

  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  const record = (sessionId, requestId) => {
    const k = `${sessionId}:${requestId}`;
    if (!reqs.has(k)) reqs.set(k, { sessionId, requestId, target: sessions.get(sessionId) ?? "page", headers: {}, responseHeaders: {}, finished: false });
    return reqs.get(k);
  };

  const attach = async (sessionId, targetInfo) => {
    sessions.set(sessionId, WORKER_TYPES.has(targetInfo.type) ? "worker" : "page");
    await send("Network.enable", {}, sessionId);
    await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId).catch(() => {});
    await send("Runtime.runIfWaitingForDebugger", {}, sessionId).catch(() => {});
  };

  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(String(ev.data));
    if (m.id && waiting.has(m.id)) {
      const w = waiting.get(m.id); waiting.delete(m.id);
      if (m.error) w.reject(new Error(`${w.method}: ${m.error.message}`)); else w.resolve(m.result);
      return;
    }
    const { method, params, sessionId } = m;
    if (method === "Target.attachedToTarget") { track(attach(params.sessionId, params.targetInfo)); return; }
    if (!sessionId) return;
    if (method === "Network.requestWillBeSent") {
      const r = record(sessionId, params.requestId);
      Object.assign(r, { method: params.request.method, url: params.request.url, body: params.request.postData ?? null, hasBody: Boolean(params.request.hasPostData), type: params.type, initiatorScripts: initiatorScripts(params.initiator) });
      if (r.hasBody && r.body == null) track(send("Network.getRequestPostData", { requestId: params.requestId }, sessionId).then((x) => { r.body = x.postData; }));
    } else if (method === "Network.requestWillBeSentExtraInfo") {
      Object.assign(record(sessionId, params.requestId).headers, Object.fromEntries(Object.entries(params.headers ?? {}).filter(([k]) => !k.startsWith(":"))));
    } else if (method === "Network.responseReceived") {
      const r = record(sessionId, params.requestId);
      r.status = params.response.status; r.mimeType = params.response.mimeType;
      Object.assign(r.responseHeaders, params.response.headers ?? {});
    } else if (method === "Network.responseReceivedExtraInfo") {
      const r = record(sessionId, params.requestId);
      if (params.statusCode) r.status = params.statusCode;
      Object.assign(r.responseHeaders, params.headers ?? {});
    } else if (method === "Network.loadingFinished") {
      const r = record(sessionId, params.requestId);
      r.finished = true;
      if (r.method === "GET" || r.method === "POST") {
        track(send("Network.getResponseBody", { requestId: params.requestId }, sessionId).then((x) => {
          const buf = Buffer.from(x.body, x.base64Encoded ? "base64" : "utf8");
          if (r.method === "GET") scriptSha[r.url] = sha256(buf);
          r.responseBody = buf.toString("utf8");
        }).catch((e) => { r.observeError = String(e?.message ?? e); }));
      }
    } else if (method === "Network.loadingFailed") {
      const r = record(sessionId, params.requestId);
      r.failed = true; r.failure = params.errorText ?? "failed";
    } else if (method === "Network.webSocketCreated") {
      sockets.push({ url: params.url, target: sessions.get(sessionId) ?? "page" });
    }
  });

  await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });

  const snapshot = () => ({
    wire: [...reqs.values()].filter((r) => r.url && r.method).map((r) => ({
      target: r.target, method: r.method, url: r.url, body: r.body, headers: r.headers, status: r.status, responseHeaders: r.responseHeaders,
      responseBody: r.responseBody ?? null, failed: Boolean(r.failed) || r.observeError !== undefined || (r.finished === false && r.status === undefined),
      failure: r.failure ?? r.observeError ?? null, initiatorScripts: r.initiatorScripts ?? [], type: r.type,
    })),
    sockets: sockets.slice(), scriptSha: { ...scriptSha }, errors: errors.slice(),
  });
  return {
    async drain() { while (pending.size) await Promise.all([...pending]); },
    snapshot,
    close() { try { ws.close(); } catch (e) { errors.push(String(e?.message ?? e)); } },
  };
}
