// Main-side wiring (spec 072-08 S6c-2, ADR-0075): one MessageChannel, one end transferred to the hub worker and the other
// to the Alloy chamber, so chamber traffic crosses only the hub (the trusted host in front of it). Main keeps neither end.
export function linkHubAndChamber(hubWorker, chamberWorker, makeChannel = () => new MessageChannel()) {
  const { port1, port2 } = makeChannel();
  chamberWorker.postMessage({ type: "connect-port" }, [port1]);
  hubWorker.postMessage({ t: "chamber-port" }, [port2]);
}
