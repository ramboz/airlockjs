// Spec 071-85 (ADR-0074 D1): Alloy logs through `console` only while its own debug switch is on. Route those lines to the main
// thread, which scrubs them before the page console; the worker console itself stays silent for them. Anything else written to the
// worker console (a chamber-file hook's own output) stays on the worker console as before (071-83).
const LEVELS = ["log", "info", "warn", "error", "debug"];
// Stock Alloy 2.31.1 prefixes each line with its instance name (always "alloy" in the chamber) and, for a component logger, a
// bracketed component name: "[alloy]" or "[alloy] [Identity]", either as its own first argument or ahead of the message.
const STOCK_PREFIX = /^\[alloy\](?: \[[^\]]+\])*(?:\s|$)/;

const text = (a) => { if (typeof a === "string") return a; try { return JSON.stringify(a); } catch (e) { return String(a); } };

export const isStockLogLine = (args) => typeof args[0] === "string" && STOCK_PREFIX.test(args[0]);

/** Replaces the console methods on `scope`; `post(type, data)` sends a line to the main thread. */
export function routeDebugLog(scope, post) {
  for (const level of LEVELS) {
    try {
      const native = scope.console[level];
      scope.console[level] = (...args) => {
        if (isStockLogLine(args)) post("debug-log", { level, args: args.map(text) });
        else { try { native.apply(scope.console, args); } catch (e) { /* a console that throws never breaks the chamber */ } }
      };
    } catch (e) { /* a frozen console stays as it is */ }
  }
}
