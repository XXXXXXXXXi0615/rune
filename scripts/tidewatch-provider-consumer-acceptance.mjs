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
const output = 'docs/reports/tidewatch-provider-phase2a/existing-consumer'; fs.mkdirSync(output,{recursive:true});
const evidence = { synthetic:false, fixtureWorkspace:workspace, turnLimit:0, snapshots:[], traces:[], browsers:[], security:[], stale:null, restart:null };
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
async function markUnmount(b) { if(await b.page.locator('[data-testid="rune-pixel-world"]').count())await wait(async()=>await b.page.locator('[data-testid="rune-pixel-world"]').getAttribute('data-art-state')==='available','real Home art loaded');for(const request of b.activeRequests)b.unmountRequests.add(request); }
async function unmount(b) {
  await markUnmount(b);
  if(await b.page.locator('[data-testid="home-agent-capsule"]').count()){
    await b.page.locator('[data-testid="home-agent-capsule"]').click();
    await b.page.locator('[data-testid="tidewatch-agent-view"]').waitFor();
  }
  await markUnmount(b);await b.page.getByRole('tab',{name:'USER',exact:true}).click();await b.page.locator('[data-testid="tidewatch-user-view"]').waitFor();
}
async function mountHome(b){await b.page.locator('.tidewatch-header .view-back').click();await b.page.locator('[data-testid="home-agent-capsule"]').waitFor();}
async function attach(){}
async function seen(page,connection) {return await page.locator('[data-testid="home-agent-capsule"]').getAttribute('data-state')===connection;}
async function both(connection) {await wait(async()=> (await Promise.all(browsers.map(b=>seen(b.page,connection)))).every(Boolean),'capsule '+connection);}
async function collect(label) {
 for(const b of browsers)evidence.browsers.push({engine:b.engine,label,state:await b.page.locator('[data-testid="home-agent-capsule"]').getAttribute('data-state'),content:await b.page.locator('[data-testid="home-agent-capsule"]').textContent()});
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
    page.on('requestfailed',r=>{activeRequests.delete(r);failures.push({scenario:requestScenarios.get(r),url:r.url(),method:r.method(),failure:r.failure()?.errorText,consumerUnmount:unmountRequests.has(r),at:Date.now()});});
    page.on('console',m=>{if(m.type()==='error')errors.push({scenario,text:m.text(),url:m.location().url,at:Date.now()});});page.on('pageerror',e=>pageErrors.push(e.message));
    await page.addInitScript(()=>{const Native=window.EventSource;window.__activeSse=0;window.__maxActiveSse=0;window.EventSource=class extends Native{constructor(...args){super(...args);this.__counted=String(args[0])==='http://127.0.0.1:47832/events';if(this.__counted){window.__activeSse++;window.__maxActiveSse=Math.max(window.__maxActiveSse,window.__activeSse);}}close(){if(this.__counted){this.__counted=false;window.__activeSse--;}super.close();}};});
    await page.addInitScript(()=>{window.__applicationConsoleErrorCount=0;const original=console.error;console.error=(...args)=>{window.__applicationConsoleErrorCount++;original.apply(console,args);};window.__relayUnhandled=[];window.addEventListener('unhandledrejection',e=>window.__relayUnhandled.push(String(e.reason)));});
    await page.addInitScript(()=>{sessionStorage.setItem('lunartide_auth_unlocked','true');localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false},memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[],chatContacts:[],providers:[],conversations:[],messages:[],activeConversationId:null,aiPrompting:{worldBookEntries:[]}},version:0}));localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');});
    await page.goto('http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
    await page.locator('#pre-splash').waitFor({state:'detached',timeout:20000});
    await page.locator('[data-testid="home-agent-capsule"]').waitFor();
    browsers.push({engine,browser,page,errors,pageErrors,failures,requests,activeRequests,unmountRequests});await attach(page);
  }
  await both('disconnected');
  await wait(()=>browsers.every(b=>b.failures.some(f=>f.url===TELEMETRY_ENDPOINT)),'actual endpoint refusal');
  await collect('relay-absent');
  // Stop absent consumers before changing scenario: no ambiguous in-flight failure allowance.
  for(const b of browsers)await unmount(b);
  scenario='relay-present';await launchRelay();
  for(const b of browsers)await mountHome(b);
  await both('ready');await collect('ready-before-remount');
  for(const b of browsers){
    const capsule=b.page.locator('[data-testid="home-agent-capsule"]');
    await capsule.focus();await markUnmount(b);await b.page.keyboard.press('Enter');
    await b.page.locator('[data-testid="tidewatch-agent-view"]').waitFor();
    assert.equal(await b.page.getByRole('tab',{name:'AGENT',exact:true}).getAttribute('aria-selected'),'true');
    await unmount(b);assert.equal(await b.page.getByRole('tab',{name:'USER',exact:true}).getAttribute('aria-selected'),'true');
    await mountHome(b);
    await b.page.locator('[data-testid="home-agent-capsule"]').focus();await markUnmount(b);await b.page.keyboard.press('Space');
    await b.page.locator('[data-testid="tidewatch-agent-view"]').waitFor();await unmount(b);await mountHome(b);
  }
  await both('ready');await collect('keyboard-navigation-and-single-owner');
  evidence.errors=[];
  for(const b of browsers){
    evidence.geometry ??= [];
    for(const width of [360,390,430,1024,1440]){
      await b.page.setViewportSize({width,height:({360:800,390:844,430:932,1024:768,1440:900})[width]});
      for(const theme of ['light','dark']){
        const toggle=b.page.locator('.home-theme-toggle');if(await toggle.getAttribute('data-theme-target')===theme)await toggle.click();
        await b.page.waitForFunction(theme=>document.documentElement.dataset.theme===theme,theme);
        const transitionMs=await b.page.locator('[data-testid="home-agent-capsule"]').evaluate(el=>Math.max(...getComputedStyle(el).transitionDuration.split(',').map(v=>parseFloat(v)*(v.trim().endsWith('ms')?1:1000))));
        await b.page.waitForTimeout(transitionMs+32);
        assert(await b.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await b.page.waitForFunction(()=>{const e=document.querySelector('[data-testid="home-agent-capsule"]');if(!e)return false;const r=e.getBoundingClientRect();return r.x>=15.9&&r.right<=innerWidth-15.9;},{},{timeout:5000});
        const geometry=await b.page.locator('[data-testid="home-agent-capsule"]').evaluate(el=>{const r=el.getBoundingClientRect();const world=document.querySelector('[data-testid="home-widget-stack"]')?.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,worldTop:world?.top,viewport:innerWidth};});
        assert(geometry.height>=44);assert(geometry.x>=15.9);assert(geometry.x+geometry.width<=width-15.9);assert(geometry.y+geometry.height<=geometry.worldTop);assert(geometry.width<=340);
        evidence.geometry.push({engine:b.engine,viewportWidth:width,theme,...geometry});
        await b.page.screenshot({path:output+'/'+b.engine+'-'+theme+'-'+width+'.png'});
      }
    }
    await b.page.emulateMedia({reducedMotion:'reduce'});assert.equal(await b.page.locator('[data-testid="home-agent-capsule"]').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    assert(await b.page.evaluate(()=>window.__maxActiveSse<=1));
    evidence.sse ??= [];evidence.sse.push({engine:b.engine,maxActive:await b.page.evaluate(()=>window.__maxActiveSse)});
    const classification=classifyDiagnostics(b.errors,b.failures);
    const applicationConsoleErrors=await b.page.evaluate(()=>window.__applicationConsoleErrorCount);
    const unhandled=await b.page.evaluate(()=>window.__relayUnhandled);
    evidence.errors.push({engine:b.engine,...classification,applicationConsoleErrors,pageErrors:b.pageErrors,unhandled,requests:b.requests,failedRequests:b.failures});
  }
  for(const result of evidence.errors){
    assert.equal(result.applicationConsoleErrors,0);assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.unhandled,[]);
    result.homeArtRequestCancellations=result.unexpectedResourceFailures.filter(f=>['http://127.0.0.1:5173/assets/home/rune-world/day.png','http://127.0.0.1:5173/assets/home/rune-world/night.png'].includes(f.url)&&['net::ERR_ABORTED','cancelled'].includes(f.failure)&&['HEAD','GET'].includes(f.method));
    assert.deepEqual(result.unexpectedResourceFailures.filter(f=>!result.homeArtRequestCancellations.includes(f)),[]);assert.deepEqual(result.unexpectedConsoleErrors,[]);assert.deepEqual(result.unexpectedEndpointFailures,[]);
    assert(result.expectedNetworkDiagnosticCount>=1);
  }
  const allowed=new Set(['source','ownership','connection','threadId','turnId','startedAt','updatedAt','completedAt','activity','historical']);
  for(const s of evidence.snapshots){assert(Object.keys(s).every(k=>allowed.has(k)));assert.equal(s.historical,false);}
  evidence.scope='real-ready-only-visual';evidence.result='PASS'; evidence.runtimeErrors=0;
  console.log(JSON.stringify({result:'PASS',engines:['chromium','webkit'],realTurns:0,states:['ready','disconnected'],scope:'real-ready-only-visual'}));
} catch(error) {evidence.failedGeometry=await Promise.all(browsers.map(async b=>({engine:b.engine,geometry:await b.page.locator('[data-testid="home-agent-capsule"]').evaluate(e=>({r:e.getBoundingClientRect().toJSON(),scrollX,scrollY,viewport:innerWidth,theme:document.documentElement.dataset.theme,transform:getComputedStyle(e.parentElement).transform})),screenshot:await b.page.screenshot({path:output+'/failed-'+b.engine+'.png'}).then(()=>true)})));evidence.debug=browsers.map(b=>({engine:b.engine,console:b.errors,pageErrors:b.pageErrors,failures:b.failures}));evidence.result='BLOCKED';evidence.failure=error.message;evidence.failureLocation=error.stack;console.log(JSON.stringify({result:'BLOCKED',reason:error.message}));process.exitCode=1;}
finally {
  fs.writeFileSync(output+'/ready-only-visual-evidence.json',JSON.stringify(evidence,null,2)+'\n');
  for(const b of browsers){await unmount(b).catch(()=>{});await b.browser.close();}
  await stopRelay();
}
