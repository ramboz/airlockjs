// createAirlock with the per-connector unload mapper injected, as the EDS
// adapter does (core/airlock.js no longer imports vendor connectors).
import { createAirlock as rawCreateAirlock } from "../../core/airlock.js";
import { unloadMapper as helixRum } from "../../connectors/helix-rum/unload-mapper.js";
import { unloadMapper as ga4Gtag } from "../../connectors/ga4/gtag-unload-mapper.js";
import { unloadMapper as googleAds } from "../../connectors/google-ads/unload-mapper.js";
import { unloadMapper as floodlight } from "../../connectors/floodlight/unload-mapper.js";
import { unloadMapper as pixel } from "../../connectors/pixel/unload-mapper.js";

const MAPPERS = { "helix-rum": helixRum, "ga4-gtag": ga4Gtag, "google-ads": googleAds, floodlight, pixel };

export function createAirlock(opts = {}) {
  const unloadMapper = opts.unloadMapper || MAPPERS[opts.connector];
  return rawCreateAirlock(unloadMapper ? { ...opts, unloadMapper } : opts);
}
