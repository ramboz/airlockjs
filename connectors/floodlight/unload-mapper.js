// Main-thread unload mapper for this connector (spec 072-08 S2). The adapter that boots the connector injects it into
// createAirlock as `unloadMapper`, so core/airlock.js imports no vendor connector. Returns the createCriticalDispatcher
// option the connector needs (`mapper` or `requestMapper`), built once per airlock instance.
import { createFloodlightConnector } from "./connector.js";

export const connector = "floodlight";
export const unloadMapper = (connectorConfig) => ({ requestMapper: createFloodlightConnector(connectorConfig || {}).handle });
