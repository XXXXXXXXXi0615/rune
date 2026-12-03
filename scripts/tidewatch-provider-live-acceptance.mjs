import { fork } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
import { classifyDiagnostics, TELEMETRY_ENDPOINT } from './tidewatch-transport-diagnostics.mjs';
const workspace = fs.mkdtempSync(path.join(os.tmpdir(),'rune-live-relay-'));
fs.writeFileSync(path.join(workspace,'fixture.txt'),'Rune read-only fixture\n'.repeat(2048));
const output = 'docs/reports/tidewatch-provider-phase2a'; fs.mkdirSync(output,{recursive:true});
const evidence = { synthetic:false, fixtureWorkspace:workspace, turnLimit:3, snapshots:[], traces:[], browsers:[], security:[], stale:null, restart:null };
let scenario='relay-absent';
let relay, current, owned, diagnostic; const browsers = [];
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function wait(predicate,label,timeout=120000) {
  const end = Date.now()+timeout;
  while(Date.now()<end) { if(diagnostic) throw new Error(diagnostic); if(await predicate())return; await delay(50); }
  throw new Error('timeout:'+label);
}
async function launchRelay() {
  diagnostic = undefined; current = undefined; owned = undefined;
  relay = fork(path.resolve('scripts/rune-codex-live-relay.mjs'),[workspace],{stdio:['ignore','ignore','ignore','ipc']});
  relay.on('message',message=>{
    if(message.type==='owned')owned=message;
    if(message.type==='snapshot'){current=message.snapshot;evidence.snapshots.push(current);console.log(JSON.stringify({connection:current.connection,threadId:current.threadId,turnId:current.turnId}));}
    if(message.type==='trace')evidence.traces.push(message.trace);
    if(message.type==='diagnostic')diagnostic=message.code;
    if(message.type==='stale-result')evidence.stale=message.result;
  });
  await wait(()=>current?.connection==='ready'&&owned,'ready');
}
async function unmount(b) { for(const request of b.activeRequests)b.unmountRequests.add(request);await b.page.getByRole('tab',{name:'USER',exact:true}).click(); }
async function attach() { /* Production owns its EventSource. */ }
async function seen(page,connection,turnId) {
  const status=await page.locator('[data-testid="tidewatch-codex-bridge"]').getAttribute('data-state');
  return status===connection && (!turnId || connection==='disconnected' || (await page.locator('[data-testid="tidewatch-current-run"]').textContent())?.includes(turnId));
}
async function both(connection,turnId) {await wait(async()=> (await Promise.all(browsers.map(b=>seen(b.page,connection,turnId)))).every(Boolean),'production '+connection);}
async function collect(label) {
 for(const b of browsers)evidence.browsers.push({engine:b.engine,label,state:await b.page.locator('[data-testid="tidewatch-codex-bridge"]').getAttribute('data-state'),content:await b.page.locator('[data-testid="tidewatch-agent-view"]').textContent()});
}
async function stopRelay() {
  if(!relay || relay.exitCode!==null)return;
  const exited=once(relay,'exit');relay.kill('SIGTERM');await exited;
}
try {
  for(const [engine,type] of [['chromium',chromium],['webkit',webkit]]) {
    const browser=await type.launch();const page=await browser.newPage();const errors=[],pageErrors=[],failures=[],requests=[];
    const requestScenarios=new WeakMap(), activeRequests=new Set(), unmountRequests=new WeakSet();
    page.on('request',r=>{requestScenarios.set(r,scenario);if(r.url()===TELEMETRY_ENDPOINT)activeRequests.add(r);if(r.url()===TELEMETRY_ENDPOINT)requests.push({scenario,url:r.url(),at:Date.now()});});
    page.on('requestfinished',r=>activeRequests.delete(r));
    page.on('requestfailed',r=>{activeRequests.delete(r);failures.push({scenario:requestScenarios.get(r),url:r.url(),failure:r.failure()?.errorText,consumerUnmount:unmountRequests.has(r),at:Date.now()});});
    page.on('console',m=>{if(m.type()==='error')errors.push({scenario,text:m.text(),url:m.location().url,at:Date.now()});});page.on('pageerror',e=>pageErrors.push(e.message));
    await page.addInitScript(()=>{window.__applicationConsoleErrorCount=0;const original=console.error;console.error=(...args)=>{window.__applicationConsoleErrorCount++;original.apply(console,args);};window.__relayUnhandled=[];window.addEventListener('unhandledrejection',e=>window.__relayUnhandled.push(String(e.reason)));});
    await page.addInitScript(()=>{sessionStorage.setItem('lunartide_auth_unlocked','true');localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false},memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[],chatContacts:[],providers:[],conversations:[],messages:[],activeConversationId:null,aiPrompting:{worldBookEntries:[]}},version:0}));localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');});
    await page.goto('http://127.0.0.1:5173/tidewatch',{waitUntil:'domcontentloaded'});
    await page.locator('#pre-splash').waitFor({state:'detached',timeout:20000});
    await page.getByRole('tab',{name:'AGENT',exact:true}).click();
    browsers.push({engine,browser,page,errors,pageErrors,failures,requests,activeRequests,unmountRequests});await attach(page);
  }
  await both('disconnected');
  await wait(()=>browsers.every(b=>b.failures.some(f=>f.url===TELEMETRY_ENDPOINT)),'actual endpoint refusal');
  await collect('relay-absent');
  // Stop absent consumers before changing scenario: no ambiguous in-flight failure allowance.
  for(const b of browsers)await unmount(b);
  scenario='relay-present';await launchRelay();
  for(const b of browsers)await b.page.getByRole('tab',{name:'AGENT',exact:true}).click();
  await both('ready');await collect('ready-before-remount');
  for(const b of browsers){
    const before=b.requests.length;
    await unmount(b);
    await wait(async()=>await b.page.locator('[data-testid="tidewatch-agent-view"]').count()===0,'actual consumer unmount '+b.engine);
    await b.page.getByRole('tab',{name:'AGENT',exact:true}).click();
    await wait(()=>b.requests.length>before,'new production EventSource request '+b.engine);
  }
  await both('ready');await collect('ready-after-real-consumer-remount');
  relay.send({type:'start'});await wait(()=>current?.connection==='running','A running');const a=current.turnId;const thread=current.threadId;
  await both('running',a);assert.equal(current.connection,'running');process.kill(owned.sourcePid,0);
  await wait(()=>current?.connection==='completed'&&current.turnId===a,'A completed');await both('completed',a);await collect('turn-A');
  assert(evidence.traces.some(t=>t.turnId===a&&t.itemType==='commandExecution'));
  // Reconnect after completion: only current snapshot, never a replay log.
  for(const b of browsers){await unmount(b);await b.page.getByRole('tab',{name:'AGENT',exact:true}).click();}await both('completed',a);await collect('reconnect-after-A');
  await both('completed',a);
  relay.send({type:'start'});await wait(()=>current?.connection==='running'&&current.turnId!==a,'B running');const bId=current.turnId;
  await both('running',bId);assert.equal(current.connection,'running');
  relay.send({type:'replay-last-completed'});await wait(()=>evidence.stale,'real A replay ignored');
  assert.deepEqual(evidence.stale,{applied:false,unchanged:true,originalTurnId:a,currentTurnId:bId});
  await wait(()=>current?.connection==='completed'&&current.turnId===bId,'B completed');await both('completed',bId);await collect('turn-B');
  relay.send({type:'start'});await wait(()=>current?.connection==='running'&&![a,bId].includes(current.turnId),'C running');const c=current.turnId;
  await both('running',c);assert.equal(current.connection,'running');scenario='source-crash';relay.send({type:'crash-source'});
  await wait(()=>current?.connection==='disconnected','source crash');await both('disconnected',c);await collect('source-crash-during-C');
  assert.equal(current.threadId,thread);
  for(const [origin,method,url,status] of [['https://untrusted.example','GET','/events',403],['http://127.0.0.1:5173','POST','/events',405],['http://127.0.0.1:5173','GET','/command',404]]) {
    const response=await fetch('http://127.0.0.1:47832'+url,{method,headers:{Origin:origin}});assert.equal(response.status,status);evidence.security.push({method,url,status});
  }
  for(const b of browsers)await unmount(b);
  await stopRelay();scenario='relay-restart';await launchRelay();const restartedThread=current.threadId;assert.notEqual(restartedThread,thread);
  for(const b of browsers){await b.page.getByRole('tab',{name:'AGENT',exact:true}).click();await attach(b.page);}await both('ready');await collect('relay-restart-no-turn');
  evidence.restart={connection:current.connection,threadId:restartedThread,turnId:current.turnId??null};assert.equal(current.turnId,undefined);
  evidence.errors=[];
  for(const b of browsers){
    for(const width of [360,390,430,1024,1440]){
      await b.page.setViewportSize({width,height:width<500?844:900});
      assert(await b.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await b.page.screenshot({path:output+'/'+b.engine+'-'+width+'.png'});
    }
    const classification=classifyDiagnostics(b.errors,b.failures);
    const applicationConsoleErrors=await b.page.evaluate(()=>window.__applicationConsoleErrorCount);
    const unhandled=await b.page.evaluate(()=>window.__relayUnhandled);
    evidence.errors.push({engine:b.engine,...classification,applicationConsoleErrors,pageErrors:b.pageErrors,unhandled,requests:b.requests,failedRequests:b.failures});
  }
  for(const result of evidence.errors){
    assert.equal(result.applicationConsoleErrors,0);assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.unhandled,[]);
    assert.deepEqual(result.unexpectedResourceFailures,[]);assert.deepEqual(result.unexpectedConsoleErrors,[]);assert.deepEqual(result.unexpectedEndpointFailures,[]);
    assert(result.expectedNetworkDiagnosticCount>=1);
  }
  const allowed=new Set(['source','ownership','connection','threadId','turnId','startedAt','updatedAt','completedAt','activity','historical']);
  for(const s of evidence.snapshots){assert(Object.keys(s).every(k=>allowed.has(k)));assert.equal(s.historical,false);}
  evidence.result='PASS'; evidence.runtimeErrors=0;
  console.log(JSON.stringify({result:'PASS',engines:['chromium','webkit'],realTurns:3,states:['ready','running','completed','disconnected'],staleReplayIgnored:true,restartReady:true}));
} catch(error) {evidence.debug=browsers.map(b=>({engine:b.engine,console:b.errors,pageErrors:b.pageErrors,failures:b.failures}));evidence.result='BLOCKED';evidence.failure=error.message;console.log(JSON.stringify({result:'BLOCKED',reason:error.message}));process.exitCode=1;}
finally {
  fs.writeFileSync(output+'/real-live-evidence.json',JSON.stringify(evidence,null,2)+'\n');
  for(const b of browsers){await b.page.getByRole('tab',{name:'USER',exact:true}).click().catch(()=>{});await b.browser.close();}
  await stopRelay();
}
