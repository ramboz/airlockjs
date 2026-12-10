// Deterministic capture of unhandled rejections (slice 071-17). Node reports an unhandled rejection only after the microtask queue drains,
// so a rejection raised late could land after a test restored vitest's listener and fail another test (or the run). This swaps vitest's
// listeners for a capturing one, runs `fn`, waits a bounded time (until `expectCount` reasons arrived, else a fixed settle), and restores.
const sleep0 = () => new Promise((r) => setTimeout(r, 0));
const immediate = () => new Promise((r) => setImmediate(r));

export async function captureUnhandled(fn, { expectCount = 0, timeoutMs = 500, settleRounds = 3, onReason } = {}) {
  const saved = process.listeners("unhandledRejection");
  const reasons = [];
  const capture = (reason) => { reasons.push(reason); if (onReason) onReason(reason); };
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", capture);
  try {
    await fn();
    const deadline = Date.now() + timeoutMs;
    if (expectCount > 0) {
      while (reasons.length < expectCount && Date.now() < deadline) { await sleep0(); await immediate(); }
    }
    // Bounded settle so a "no rejection" guard (or an unexpected extra one) is observed before restoring.
    for (let i = 0; i < settleRounds; i += 1) { await sleep0(); await immediate(); }
  } finally {
    process.removeListener("unhandledRejection", capture);
    for (const l of saved) process.on("unhandledRejection", l);
  }
  return reasons;
}
