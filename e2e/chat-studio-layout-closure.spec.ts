import {test,expect,type Page} from '@playwright/test';
import {prepareInteractiveApp} from './helpers/unlock';
async function boot(page:Page,theme:string){
 await page.addInitScript(theme=>{sessionStorage.setItem('lunartide_auth_unlocked','true');sessionStorage.setItem('lunartide_session','true');localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false},theme,language:'zh-TW',providers:[],conversations:[],messages:[],memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[]},version:2}));localStorage.setItem('lunartide-rune-stash-v1',JSON.stringify({state:{items:[]},version:1}));},theme);
 await page.route('**://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));await page.route('**://fonts.gstatic.com/**',r=>r.fulfill({body:'',contentType:'font/woff2'}));await page.goto('/stash');await prepareInteractiveApp(page);
}
async function open(page:Page,kind:string){await page.getByRole('button',{name:kind==='cursor'?'指針模擬器':'聊天外觀工作台',exact:true}).click();const root=page.locator(kind==='cursor'?'.rune-sheet:has(.cursor-studio)':'.cts-studio');await expect(root).toBeVisible();return root;}

for(const width of [320,390,430,1440])test(`chat layout ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});await boot(page,'light');const root=await open(page,'chat');
 await root.getByRole('button',{name:'氣泡外觀',exact:true}).click();
 await expect(root.getByRole('button',{name:'匯入 .runeskin',exact:true})).toHaveCount(0);
 await expect(root.getByRole('button',{name:'匯出已儲存外觀',exact:true})).toHaveCount(0);
 await root.getByRole('button',{name:'圖片外觀',exact:true}).click();
 for(const button of await root.getByRole('button',{name:'選擇圖片',exact:true}).all()) {await expect(button).toBeVisible(); const box=await button.boundingBox();expect(box!.width).toBeGreaterThan(80);}
 expect(await root.evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(1);
 const splitter=root.getByRole('separator');if(width===1440){await splitter.focus();const before=Number(await splitter.getAttribute('aria-valuenow'));await page.keyboard.press('ArrowRight');await expect(splitter).toHaveAttribute('aria-valuenow',String(before+20));await page.keyboard.press('Home');await expect(splitter).toHaveAttribute('aria-valuenow','300');}else await expect(splitter).toBeHidden();
 await page.screenshot({path:info.outputPath(`chat-${width}.png`),fullPage:true});
});
