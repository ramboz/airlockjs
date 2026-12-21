// The host command channel of an adopted hub session (spec 072-08 S6f f-3b, ADR-0075). After the chamber moves behind the hub its worker scope no
// longer takes commands, so the host command entry talks to this stand-in instead: each posted command becomes one `hostCommand` call on the
// RemoteHost (the hub re-checks the allowlist and the data, then forwards to the chamber), and its answer comes back as the same `command-result`
// message the entry already reads. The entry's ready and loss latches are fed through `configured` and `lost`.
import { COMMAND_MESSAGE, COMMAND_RESULT_MESSAGE } from "../../connectors/alloy/host-commands.js";

const envelopeOf = (error) => {
  const env = error && error.detail && error.detail.envelope;
  if (env && typeof env === "object") return env;
  return { name: "Error", message: String((error && error.message) || error) };
};

export function createHubCommandPort(remote) {
  const listeners = [];
  const emit = (data) => { for (const fn of listeners.slice()) { try { fn({ data }); } catch { /* a listener never breaks the channel */ } } };
  return {
    postMessage(m) {
      if (!m || m.type !== COMMAND_MESSAGE) return;
      const id = m.id;
      let call;
      try { call = remote.call("hostCommand", m.command, m.options); } catch (e) { call = Promise.reject(e); }
      call.then(
        (result) => emit({ type: COMMAND_RESULT_MESSAGE, id, result }),
        (error) => emit({ type: COMMAND_RESULT_MESSAGE, id, error: envelopeOf(error) }),
      );
    },
    addEventListener(type, fn) { if (type === "message" && typeof fn === "function") listeners.push(fn); },
    /** The chamber's config phase settled (`summary` is "fulfilled" or "rejected: <why>"). */
    configured(summary) { emit({ type: "phase", name: "configured", configureSettled: summary }); },
    /** The chamber or hub is gone. */
    lost(message) { emit({ type: "fatal", phase: "post-load", message }); },
  };
}
