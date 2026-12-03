import {test,expect,type Page} from '@playwright/test';
import {prepareInteractiveApp} from './helpers/unlock';
async function boot(page:Page,theme:string){
 await page.addInitScript(theme=>{sessionStorage.setItem('lunartide_auth_unlocked','true');sessionStorage.setItem('lunartide_session','true');localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false},theme,language:'zh-TW',providers:[],conversations:[],messages:[],memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[]},version:2}));localStorage.setItem('lunartide-rune-stash-v1',JSON.stringify({state:{items:[]},version:1}));},theme);
 await page.route('**://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));await page.route('**://fonts.gstatic.com/**',r=>r.fulfill({body:'',contentType:'font/woff2'}));await page.goto('/stash');await prepareInteractiveApp(page);
}
async function open(page:Page,kind:string){await page.getByRole('button',{name:kind==='cursor'?'指針模擬器':'聊天外觀工作台',exact:true}).click();const root=page.locator(kind==='cursor'?'.rune-sheet:has(.cursor-studio)':'.cts-studio');await expect(root).toBeVisible();return root;}
async function settle(page:Page){await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));}
test('capture: unchanged baseline editor palette',async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});await boot(page,'light');for(const kind of ['cursor','chat']){await open(page,kind);await settle(page);await page.screenshot({path:info.outputPath(`${kind}-baseline.png`),fullPage:true});await page.keyboard.press('Escape');}
});
for(const theme of ['light','dark'])for(const width of [320,375,390,430,1440])for(const scale of [.85,1,1.25])test(`editor chrome contrast ${theme} ${width} ${scale}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});await boot(page,theme);await page.emulateMedia({reducedMotion:'reduce'});await page.evaluate(s=>document.documentElement.style.setProperty('--font-scale',String(s)),scale);
 for(const kind of ['cursor','chat']){
  const root=await open(page,kind);await settle(page);
  const metrics=await root.evaluate((node,kind)=>{
   const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d',{willReadFrequently:true})!;
   const rgba=(s:string)=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=s;ctx.fillRect(0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data).map((v,i)=>i===3?v/255:v);};
   const mix=(a:number[],b:number[])=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
   const background=(n:Element|null):number[]=>n?mix(rgba(getComputedStyle(n).backgroundColor),background(n.parentElement)):[255,255,255,1];
   const lum=(v:number[])=>v.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
   const selector=kind==='cursor'?':scope>h2,.cursor-studio-tools h3,.cursor-studio-tools>small,.cursor-studio-slider,.cursor-studio-slider output,.cursor-studio-presets button,.cursor-studio-footer label,.cursor-studio-footer p,.cursor-studio-footer button':'.cts-header h2,.cts-header small,.cts-save-hint,.cts-bubble-section h3,.cts-tabs button,.cts-advanced-toggle,.cts-preview>header span,.cts-preview>header small,.cts-use-footer button';
   return {panel:rgba(getComputedStyle(node).backgroundColor),overflow:node.scrollWidth-node.clientWidth,rows:Array.from(node.querySelectorAll<HTMLElement>(selector)).filter(n=>n.getClientRects().length&&!n.matches(':disabled')).map(n=>{const bg=background(n),fg=mix(rgba(getComputedStyle(n).color),bg);const a=lum(fg),b=lum(bg);return {text:n.textContent?.trim().slice(0,28),ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};})};
  },kind);
  expect(metrics.overflow).toBeLessThanOrEqual(0);for(const row of metrics.rows)expect(row.ratio,`${kind} ${row.text}`).toBeGreaterThanOrEqual(4.5);
  if(theme==='light')expect(metrics.panel[0]).toBeGreaterThan(200);else expect(metrics.panel[0]).toBeLessThan(80);
  const use=root.getByRole('button',{name:'使用',exact:true});await expect(use).toBeInViewport();await use.focus();await expect(use).toBeFocused();
  if(scale===1&&(width===390||width===1440))await page.screenshot({path:info.outputPath(`${kind}-${theme}-${width}.png`),fullPage:true});
  await info.attach(`${kind}-contrast.json`,{body:JSON.stringify(metrics),contentType:'application/json'});await page.keyboard.press('Escape');
 }
});
