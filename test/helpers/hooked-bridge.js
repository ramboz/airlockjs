// 071-82 (ADR-0074): a page can no longer install a hook through the public bridge. The hook machinery these tests pin is the
// library's own, so this helper wraps the module-internal `createLibraryAlloyBridge`: `alloy("configure", { onBeforeEventSend })`
// installs the hook on the library bridge. Every other command and option is the bridge's own.
import { createLibraryAlloyBridge } from "../../adapters/eds/alloy-bridge.js";

export function hookedBridge(handle, opts = {}) {
  let inner = createLibraryAlloyBridge(handle, opts);
  return (command, options) => {
    if (command === "configure" && options && typeof options.onBeforeEventSend === "function") {
      const { onBeforeEventSend, ...rest } = options;
      inner = createLibraryAlloyBridge(handle, { ...opts, onBeforeEventSend });
      return inner("configure", rest);
    }
    return inner(command, options);
  };
}
