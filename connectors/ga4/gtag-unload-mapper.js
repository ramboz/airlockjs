// Main-thread unload mapper for this connector (spec 072-08 S2). The adapter that boots the connector injects it into
// createAirlock as `unloadMapper`, so core/airlock.js imports no vendor connector. Returns the createCriticalDispatcher
// option the connector needs (`mapper` or `requestMapper`), built once per airlock instance.
import { createGa4GtagConnector } from "./gtag.js";

export const connector = "ga4-gtag";
export const unloadMapper = (connectorConfig) => ({ requestMapper: createGa4GtagConnector(connectorConfig || {}).handle });
