import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';
const output='docs/reports/tidewatch-agent-live-phase1a';
const history=JSON.parse(fs.readFileSync('docs/reports/tidewatch-relay-phase0.5/real-history-evidence.json'));
const thread=history.results.flatMap(r=>r.events).find(r=>r.sessionId)?.sessionId;
assert(thread);
const relay=spawn(process.execPath,['scripts/rune-codex-readonly-relay.mjs',thread],{stdio:['ignore','pipe','ignore']});
const results=[];const browsers=[];
try{
 await new Promise((resolve,reject)=>{relay.stdout.once('data',resolve);relay.once('exit',code=>reject(new Error('history_relay_start_failed:'+code)));relay.once('error',reject);});
 for(const [engine,type] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await type.launch();browsers.push(browser);const page=await browser.newPage();const consoleErrors=[],pageErrors=[];
  page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});page.on('pageerror',e=>pageErrors.push(e.message));
  await page.addInitScript(()=>{window.__unhandled=[];window.addEventListener('unhandledrejection',e=>window.__unhandled.push(String(e.reason)));sessionStorage.setItem('lunartide_auth_unlocked','true');localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false},memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[],chatContacts:[],providers:[],conversations:[],messages:[],activeConversationId:null,aiPrompting:{worldBookEntries:[]}},version:0}));localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');});
  await page.goto('http://127.0.0.1:5173/tidewatch');await page.locator('#pre-splash').waitFor({state:'detached',timeout:20000});await page.getByRole('tab',{name:'AGENT',exact:true}).click();
  await page.getByText('COMPLETED · HISTORICAL').first().waitFor();
  assert.equal(await page.locator('[data-testid="tidewatch-codex-bridge"]').getAttribute('data-state'),'disconnected');
  assert.equal(await page.locator('[data-testid="tidewatch-current-run"]').count(),0);
  for(const [width,height] of [[360,800],[390,844],[430,932],[1024,768],[1440,900]]){
   await page.setViewportSize({width,height});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator('[data-testid="tidewatch-agent-history"]').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(output,`${engine}-history-${width}.png`)});
   const ids=await page.locator('.tw-agent-event strong').evaluateAll(nodes=>nodes.map(n=>({width:n.getBoundingClientRect().width,whiteSpace:getComputedStyle(n).whiteSpace})));
   results.push({engine,width,height,history:true,current:false,overflow:0,ids});
  }
  assert.deepEqual(consoleErrors,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(await page.evaluate(()=>window.__unhandled),[]);
 }
 fs.writeFileSync(path.join(output,'real-history-responsive-evidence.json'),JSON.stringify({synthetic:false,result:'PASS',results,runtimeErrors:0},null,2));console.log('Production real history + 10 responsive cases PASS');
}finally{for(const b of browsers)await b.close();if(relay.exitCode===null){const exit=once(relay,'exit');relay.kill('SIGTERM');await exit;}}
