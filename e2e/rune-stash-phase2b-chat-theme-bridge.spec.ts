import { expect, test, type Page } from '@playwright/test';

const runtimeErrors = new WeakMap<Page, string[]>();
const stashItems = [
  { id: 'blue', type: 'color', title: '月霧藍', value: '#5B717C', tags: ['冷色'], favorite: false, createdAt: 1, updatedAt: 1 },
  { id: 'coral', type: 'color', title: '珊瑚月', value: '#CC785C', tags: ['暖色'], favorite: false, createdAt: 2, updatedAt: 2 },
  { id: 'cream', type: 'color', title: '月乳白', value: '#FAF9F5', tags: [], favorite: false, createdAt: 3, updatedAt: 3 },
  { id: 'ink', type: 'color', title: '潮墨', value: '#171515', tags: [], favorite: false, createdAt: 4, updatedAt: 4 },
  { id: 'palette', type: 'palette', title: '月潮配色', value: '月潮配色', tags: [], favorite: false, colorIds: ['cream','blue','coral','ink'], createdAt: 5, updatedAt: 5 },
];

test.beforeEach(async ({ page }) => {
  const errors: string[] = []; runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) errors.push(`console.error:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
  await page.addInitScript((items) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
    if (sessionStorage.getItem('rune-stash-2b-seeded')) return;
    const now=Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth:{authEnabled:false,isUnlocked:true},theme:'light',language:'zh-TW',conversations:[{id:'bridge',title:'Bridge',messages:[],createdAt:now,updatedAt:now}],activeConversationId:'bridge',providers:[],aiRoles:{},messages:[],chatContacts:[],memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[],aiPrompting:{worldBookEntries:[]} }, version:2 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({state:{items},version:1}));
    localStorage.removeItem('lunartide-chat-theme-v1');
    sessionStorage.setItem('rune-stash-2b-seeded', 'true');
  }, stashItems);
  await page.route('**/*', (route) => /fonts\.(googleapis|gstatic)\.com/.test(route.request().url()) ? route.abort() : route.continue());
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page)).toEqual([]));

async function readyStash(page: Page, width=430) {
  await page.setViewportSize({width,height:width===1440?900:844});
  await page.goto('/stash'); await page.waitForSelector('#pre-splash',{state:'detached'});
  await page.evaluate(() => history.replaceState({ ...history.state, usr: { stashContext: { filter:'color', workspaceTab:'library', scrollY:0 } } }, '', '/stash'));
  await page.reload(); await page.waitForSelector('#pre-splash',{state:'detached'});
  await expect(page.getByRole('status')).toContainText('色彩相容工作區');
  await page.getByRole('tab',{name:'所有顏色'}).click();
}
const storedTheme = (page: Page) => page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'));

test('single color is a cancel-safe draft; apply copies HEX and remains independent from Stash', async ({page}) => {
  await readyStash(page);
  const stashBefore=await page.evaluate(()=>localStorage.getItem('lunartide-rune-stash-v1'));
  const themeBefore=await storedTheme(page);
  const card=page.getByRole('button',{name:'複製 月霧藍'});
  await card.getByRole('button',{name:'更多操作'}).click(); await page.getByRole('menuitem',{name:'設計聊天氣泡'}).click();
  const studio=page.getByRole('dialog',{name:'Chat Theme Studio'});
  await expect(studio).toBeVisible(); await expect(studio.getByText(/來自 Rune Stash.*月霧藍/)).toBeVisible();
  await expect(studio.getByLabel('My Bubble Color HEX')).toHaveValue('#5B717C'); expect(await storedTheme(page)).toBe(themeBefore);
  await studio.getByRole('button',{name:'關閉'}).click();
  await expect(page).toHaveURL(/\/stash$/); await expect(page.getByRole('status')).toContainText('色彩相容工作區'); await expect(page.getByRole('tab',{name:'所有顏色'})).toHaveAttribute('aria-selected','true'); expect(await storedTheme(page)).toBe(themeBefore);
  await page.getByRole('button',{name:'複製 月霧藍'}).getByRole('button',{name:'更多操作'}).click(); await page.getByRole('menuitem',{name:'設計聊天氣泡'}).click();
  await studio.getByLabel('My Bubble Color HEX').fill('#334455'); await studio.getByRole('button',{name:'套用主題'}).click();
  expect(JSON.parse((await storedTheme(page))!).state.currentTheme.myBubble.fill).toMatchObject({kind:'solid',color:'#334455'});
  expect(await page.evaluate(()=>localStorage.getItem('lunartide-rune-stash-v1'))).toBe(stashBefore);
  await page.evaluate(()=>{const raw=JSON.parse(localStorage.getItem('lunartide-rune-stash-v1')!);raw.state.items=raw.state.items.map((item:{id:string;value:string})=>item.id==='blue'?{...item,value:'#FFFFFF'}:item);localStorage.setItem('lunartide-rune-stash-v1',JSON.stringify(raw));});
  expect(JSON.parse((await storedTheme(page))!).state.currentTheme.myBubble.fill.color).toBe('#334455');
  await page.evaluate(()=>{const raw=JSON.parse(localStorage.getItem('lunartide-rune-stash-v1')!);raw.state.items=raw.state.items.filter((item:{id:string})=>item.id!=='blue');localStorage.setItem('lunartide-rune-stash-v1',JSON.stringify(raw));});
  await page.reload(); expect(JSON.parse((await storedTheme(page))!).state.currentTheme.myBubble.fill.color).toBe('#334455');
});

test('two-color selection creates deterministic gradient without writing before Apply', async ({page}) => {
  await readyStash(page,390); const before=await storedTheme(page);
  await page.getByRole('button',{name:'選擇',exact:true}).click(); const toolbar=page.locator('.stash-selection-toolbar'); await expect(toolbar).toBeVisible(); expect(await toolbar.evaluate((node)=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  await page.getByRole('button',{name:'選擇 月霧藍'}).click(); await page.getByRole('button',{name:'選擇 珊瑚月'}).click(); await toolbar.getByRole('button',{name:'設計聊天氣泡'}).click();
  const studio=page.getByRole('dialog',{name:'Chat Theme Studio'}); await expect(studio).toBeVisible();
  await expect(studio.getByLabel('My Bubble Color A HEX')).toHaveValue('#5B717C'); await expect(studio.getByLabel('My Bubble Color B HEX')).toHaveValue('#CC785C');
  await studio.getByRole('button',{name:'More appearance'}).click(); await expect(studio.getByLabel('My Bubble Angle')).toHaveValue('135'); expect(await storedTheme(page)).toBe(before);
  await studio.getByRole('button',{name:'清除帶入色'}).click(); await expect(studio.getByText(/來自 Rune Stash/)).toHaveCount(0); await studio.getByRole('button',{name:'關閉'}).click(); expect(await storedTheme(page)).toBe(before);
});

test('palette entry reuses Palette Mapping and responsive bridge stays overflow-safe', async ({page},testInfo) => {
  await readyStash(page); await page.getByLabel('色彩工作區').getByRole('tab',{name:'已存配色',exact:true}).click(); await page.getByRole('button',{name:'設計聊天主題'}).click(); const before=await storedTheme(page);
  const mapping=page.getByRole('dialog',{name:'Palette mapping'}); await expect(mapping).toBeVisible(); await mapping.getByRole('button',{name:'Apply'}).click(); expect(await storedTheme(page)).toBe(before);
  const studio=page.getByRole('dialog',{name:'Chat Theme Studio'}); await studio.getByRole('button',{name:'套用主題'}).click();
  const applied=JSON.parse((await storedTheme(page))!).state.currentTheme; expect(applied.myBubble.fill.kind).toBe('gradient'); expect(applied.background.color).toBe('#FAF9F5');
  for(const mode of ['light','dark']) for(const width of [390,430,1440]) {
    await readyStash(page,width); await page.evaluate((value)=>document.documentElement.setAttribute('data-theme',value),mode); await page.getByLabel('色彩工作區').getByRole('tab',{name:'已存配色',exact:true}).click(); await page.getByRole('button',{name:'設計聊天主題'}).click();
    await expect(page.getByRole('dialog',{name:'Palette mapping'})).toBeVisible(); expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
    await page.screenshot({path:`artifacts/rune-stash-2b-${width}-${mode}-${testInfo.project.name}.png`,fullPage:false}); await page.getByRole('dialog',{name:'Chat Theme Studio'}).getByRole('button',{name:'關閉'}).click();
  }
});
