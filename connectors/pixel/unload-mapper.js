// Main-thread unload mapper for this connector (spec 072-08 S2). The adapter that boots the connector injects it into
// createAirlock as `unloadMapper`, so core/airlock.js imports no vendor connector. Returns the createCriticalDispatcher
// option the connector needs (`mapper` or `requestMapper`), built once per airlock instance.
import { createPixelConnector } from "./connector.js";
import { mergeAdvancedMatching } from "./advanced-matching.js";

// 026-04 (ADR-0022): built once from an advancedMatching-stripped config so the raw boot identity never reaches this
// main-thread connector; the cached hashes (identityCache) are merged into the closing /tr GET synchronously.
export const connector = "pixel";
export const unloadMapper = (connectorConfig, { identityCache }) => {
  const pixelUnloadConnector = createPixelConnector((({ advancedMatching, ...rest }) => rest)(connectorConfig || {}));
  return { requestMapper: (event) => mergeAdvancedMatching(pixelUnloadConnector.handle(event), identityCache) };
};
