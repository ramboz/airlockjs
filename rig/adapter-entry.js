// Rig-only entry: the production adapter plus the module-internal library bridge (ADR-0074), so a real-Chromium test can install the
// library's own hook. The shipped `adapters/eds/index.js` does not export `createLibraryAlloyBridge`.
export * from "../adapters/eds/index.js";
export { createLibraryAlloyBridge } from "../adapters/eds/alloy-bridge.js";
export { startHubSession } from "../adapters/eds/hub-start.js";
