// Acceptance-only boundary. This never changes browser or application logging.
export const TELEMETRY_ENDPOINT = 'http://127.0.0.1:47832/events';
const refusalCodes = new Set(['net::ERR_CONNECTION_REFUSED', 'ERR_CONNECTION_REFUSED', 'Could not connect to the server.']);
const nativeMessages = new Set([
  'Failed to load resource: net::ERR_CONNECTION_REFUSED',
  'Failed to load resource: Could not connect to the server.',
]);
export function expectedRefusal(consoleEvent, failures) {
  if (consoleEvent.scenario !== 'relay-absent' || consoleEvent.url !== TELEMETRY_ENDPOINT || !nativeMessages.has(consoleEvent.text)) return false;
  return failures.some(f => f.scenario === 'relay-absent' && f.url === TELEMETRY_ENDPOINT && refusalCodes.has(f.failure) && Math.abs(f.at-consoleEvent.at)<1000);
}
export function classifyDiagnostics(consoleEvents, failures) {
  const consumerCancellations=failures.filter(f=>f.consumerUnmount===true && f.url===TELEMETRY_ENDPOINT && ['net::ERR_ABORTED','cancelled'].includes(f.failure));
  const expected=consoleEvents.filter(e=>expectedRefusal(e,failures));
  return { expectedNetworkDiagnosticCount:expected.length, expectedNetworkDiagnostics:expected, consumerCancellations,
    unexpectedResourceFailures:failures.filter(f=>f.url!==TELEMETRY_ENDPOINT),
    unexpectedConsoleErrors:consoleEvents.filter(e=>!expected.includes(e)),
    unexpectedEndpointFailures:failures.filter(f=>f.url===TELEMETRY_ENDPOINT && !consumerCancellations.includes(f) && !(f.scenario==='relay-absent' && refusalCodes.has(f.failure))) };
}
