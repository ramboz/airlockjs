// Main-thread unload mapper for this connector (spec 072-08 S2). The adapter that boots the connector injects it into
// createAirlock as `unloadMapper`, so core/airlock.js imports no vendor connector. Returns the createCriticalDispatcher
// option the connector needs (`mapper` or `requestMapper`), built once per airlock instance.
import { createGoogleAdsConnector } from "./connector.js";

export const connector = "google-ads";
export const unloadMapper = (connectorConfig) => ({ requestMapper: createGoogleAdsConnector(connectorConfig || {}).handle });
