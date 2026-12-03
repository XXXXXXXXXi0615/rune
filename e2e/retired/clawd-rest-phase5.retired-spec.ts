import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) { await page.addInitScript(() => { sessionStorage.setItem('lunartide_session','true'); sessionStorage.setItem('lunartide_auth_unlocked','true'); localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15'); localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false},profile:{displayName:'Rest'},memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[],chatContacts:[],providers:[],conversations:[],messages:[],aiPrompting:{worldBookEntries:[]}},version:0})); }); }
async function ready(page: Page) { await page.goto('/',{waitUntil:'commit'}); await expect(page.locator('html')).toHaveAttribute('data-shell-ready','true',{timeout:15_000}); }
async function emit(page: Page,event:Record<string,unknown>){await page.evaluate(async value=>{const mod=await import('/src/features/agentActivity/agentActivityState.ts');mod.emitAgentActivity(value as never);},event);}
async function dragTo(page:Page,x:number,y:number){const pet=page.locator('.companion-pet'),box=await pet.boundingBox();await page.mouse.move(box!.x+20,box!.y+20);await page.mouse.down();await page.mouse.move(x,y,{steps:8});await page.mouse.up();await page.clock.runFor(180);}
test.beforeEach(async({page})=>{await page.clock.install();await seed(page);});

test('fake-time autonomous lifecycle sleeps, wakes, and critical runtime wins',async({page})=>{
 const errors:string[]=[];page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('pageerror',e=>errors.push(e.message));await ready(page);const host=page.getByTestId('companion-pet-host');
 await expect(host).toHaveAttribute('data-clawd-rest-state','awake');await page.screenshot({path:'artifacts/clawd-rest-awake.png'});
 await page.clock.runFor(20_000);await expect(host).toHaveAttribute('data-clawd-rest-state','quiet');await page.screenshot({path:'artifacts/clawd-rest-quiet.png'});
 await page.clock.runFor(40_000);await expect(host).toHaveAttribute('data-clawd-rest-state','yawning');await page.screenshot({path:'artifacts/clawd-rest-yawning.png'});
 await page.clock.runFor(540_000);await expect(host).toHaveAttribute('data-clawd-rest-state','sleeping');await expect(host).toHaveAttribute('data-clawd-presentation','rest:sleeping');await page.screenshot({path:'artifacts/clawd-rest-sleeping.png'});
 const pet=page.getByRole('button',{name:'桌寵正在休息'});const box=await pet.boundingBox();await page.mouse.click(box!.x+box!.width/2,box!.y+box!.height/2);await expect(host).toHaveAttribute('data-clawd-rest-state','waking');await page.screenshot({path:'artifacts/clawd-rest-waking.png'});await page.clock.runFor(1_500);await expect(host).toHaveAttribute('data-clawd-rest-state','awake');
 await page.clock.runFor(600_000);await expect(host).toHaveAttribute('data-clawd-rest-state','sleeping');await emit(page,{type:'request_failed',requestId:'rest-error',at:Date.now()});await expect(host).toHaveAttribute('data-clawd-runtime-state','error');await expect(host).toHaveAttribute('data-clawd-rest-state','awake');expect(errors).toEqual([]);
});

test('Mini sides retain peek and runtime semantics while sleeping',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await ready(page);const host=page.getByTestId('companion-pet-host');
 await dragTo(page,5,430);await expect(host).toHaveAttribute('data-clawd-presentation-mode','mini-left');await page.clock.runFor(600_000);await expect(host).toHaveAttribute('data-clawd-rest-state','sleeping');await page.screenshot({path:'artifacts/clawd-rest-mini-left-sleeping.png'});
 await dragTo(page,1437,430);await expect(host).toHaveAttribute('data-clawd-presentation-mode','mini-right');await page.clock.runFor(600_000);await expect(host).toHaveAttribute('data-clawd-rest-state','sleeping');await page.screenshot({path:'artifacts/clawd-rest-mini-right-sleeping.png'});
 const pet=page.getByRole('button',{name:'桌寵正在休息'});const box=await pet.boundingBox();expect(box!.width).toBeGreaterThanOrEqual(44);await page.mouse.move(500,100);await pet.hover();await expect(host).toHaveAttribute('data-clawd-rest-state','waking');
 await emit(page,{type:'request_started',requestId:'wake-working',at:Date.now()});await emit(page,{type:'tool_call_started',requestId:'wake-working',toolId:'t',at:Date.now()+1});await expect(host).toHaveAttribute('data-clawd-runtime-state','working');await page.clock.runFor(1_500);await expect(host).toHaveAttribute('data-clawd-rest-state','awake');await expect(host).toHaveAttribute('data-clawd-presentation','clawd-typing');
});

test('390px sleeping remains visible above dock with no overflow',async({page})=>{
 await page.setViewportSize({width:390,height:844});await ready(page);const host=page.getByTestId('companion-pet-host');await page.clock.runFor(600_000);await expect(host).toHaveAttribute('data-clawd-rest-state','sleeping');await page.screenshot({path:'artifacts/clawd-rest-mobile-sleeping.png'});
 const pet=page.locator('.companion-pet'),dock=page.locator('.mobile-tab-bar');const [a,b]=await Promise.all([pet.boundingBox(),dock.boundingBox()]);const area=Math.max(0,Math.min(a!.x+a!.width,b!.x+b!.width)-Math.max(a!.x,b!.x))*Math.max(0,Math.min(a!.y+a!.height,b!.y+b!.height)-Math.max(a!.y,b!.y));expect(area).toBe(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
});

test('Reduced Motion preserves sleeping semantics with static rendering',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await ready(page);const host=page.getByTestId('companion-pet-host');await page.clock.runFor(600_000);await expect(host).toHaveAttribute('data-clawd-rest-state','sleeping');await expect(page.locator('.companion-pet img')).toHaveAttribute('src',/clawd-static-base\.svg/);
});
