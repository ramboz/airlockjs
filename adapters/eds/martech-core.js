// The full Airlock martech library (spec 072-08). The lean loader (./martech-loader.js, served as martech.js) imports this
// file, so it is a sibling served next to it and fetched as an extra request, not awaited before the reveal (it is modulepreloaded and runs on the main thread).
export * from "./martech.js";
