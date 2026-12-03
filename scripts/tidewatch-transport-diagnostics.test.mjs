import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TELEMETRY_ENDPOINT, expectedRefusal } from './tidewatch-transport-diagnostics.mjs';
const e={scenario:'relay-absent',url:TELEMETRY_ENDPOINT,text:'Failed to load resource: net::ERR_CONNECTION_REFUSED',at:100};
const f={scenario:'relay-absent',url:TELEMETRY_ENDPOINT,failure:'net::ERR_CONNECTION_REFUSED',at:101};
test('only exact native absent refusal plus matching failed request is allowed',()=>{
 assert(expectedRefusal(e,[f]));
 for(const url of ['http://localhost:47832/events','http://127.0.0.1:47833/events','http://127.0.0.1:47832/other','http://evil.example/events',''])assert.equal(expectedRefusal({...e,url},[{...f,url}]),false);
 for(const scenario of ['relay-present','source-crash','relay-restart'])assert.equal(expectedRefusal({...e,scenario},[{...f,scenario}]),false);
 for(const text of ['Failed to load resource: net::ERR_FAILED','Failed to load resource: net::ERR_ABORTED','Failed to load resource: the server responded with a status of 403','CORS error','Error: runtime failure'])assert.equal(expectedRefusal({...e,text},[f]),false);
 assert.equal(expectedRefusal(e,[]),false);assert.equal(expectedRefusal(e,[{...f,failure:'net::ERR_FAILED'}]),false);
 assert.equal(expectedRefusal(e,[{...f,at:5000}]),false);
});
import { classifyDiagnostics } from './tidewatch-transport-diagnostics.mjs';
test('explicit consumer cancellation is lifecycle metadata, never a console allowance',()=>{
 const aborted={...f,scenario:'relay-present',failure:'net::ERR_ABORTED',consumerUnmount:true};
 assert.equal(classifyDiagnostics([],[aborted]).consumerCancellations.length,1);
 assert.equal(classifyDiagnostics([],[{...aborted,consumerUnmount:false}]).unexpectedEndpointFailures.length,1);
 assert.equal(classifyDiagnostics([],[{...aborted,failure:'net::ERR_CONNECTION_REFUSED'}]).unexpectedEndpointFailures.length,1);
 assert.equal(classifyDiagnostics([{...e,text:'Failed to load resource: net::ERR_ABORTED'}],[aborted]).unexpectedConsoleErrors.length,1);
});
