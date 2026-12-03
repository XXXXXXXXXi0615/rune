import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import type { useAppStore } from '../src/store/useAppStore';

test.skip(true, 'Historical coverage: the Chat journal route now redirects to the inbox.');
type Store = typeof useAppStore;
const evidence = '/Users/shidaoxiang/Documents/Rune-Journal-Account-J1-20261106';
const key = 'journal-j1-isolated-fixture';
async function boot(page: Page, theme = 'dark') {
  await page.addInitScript(({ hash, theme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ version: 3, state: {
      auth: { authEnabled: false, passwordHash: hash, username: 'fixture', onboardingComplete: true },
      profile: { displayName: '映月', avatarInitial: 'Y' }, userName: '備援名稱', theme,
    } }));
  }, { hash: createHash('sha256').update(key).digest('hex'), theme });
  await page.goto('/chat/journal');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
}
async function openGate(page: Page) {
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await expect(page.getByLabel('Access Key', { exact: true })).toBeFocused();
}
async function unlock(page: Page) {
  await openGate(page);
  await page.getByLabel('Access Key', { exact: true }).fill(key);
  await page.getByRole('button', { name: '解鎖日記', exact: true }).click();
  await expect(page.locator('.daily-log-library')).toBeVisible();
}
async function names(page: Page, displayName: string, userName: string) {
  await page.evaluate(async ({ displayName, userName }) => {
    const useAppStore = (window as unknown as { __store: Store }).__store;
    useAppStore.setState(state => ({ profile: { ...state.profile, displayName }, userName }));
  }, { displayName, userName });
}
for (const width of [320,375,390,430,1440]) for (const theme of ['light','dark']) {
  test(`${width} ${theme}: locked, recovery, dynamic title, fonts, focus and reload`, async ({ page }, info) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await boot(page, theme);
    const header = page.locator('.chat-mobile-nav-header h1');
    await expect(header).toHaveText('日記');
    await expect(page.locator('#daily-log-cover-title')).toHaveText('日記');
    await openGate(page);
    const input = page.getByLabel('Access Key', { exact: true });
    await expect(input).toHaveAttribute('autocomplete','current-password');
    await page.keyboard.press('Shift+Tab'); await expect(page.getByRole('button',{name:'忘記密碼？',exact:true})).toBeFocused();
    await page.keyboard.press('Tab'); await expect(input).toBeFocused();
    await input.fill('incorrect'); await page.getByRole('button',{name:'解鎖日記',exact:true}).click();
    await expect(page.getByRole('alert')).toContainText('憑證不正確');
    await expect(page.locator('.daily-log-library')).toHaveCount(0); await expect(header).toHaveText('日記');
    await page.getByRole('button',{name:'顯示憑證'}).click(); await expect(input).toHaveAttribute('type','text'); await expect(input).toBeFocused();
    await page.getByRole('button',{name:'忘記密碼？',exact:true}).click();
    await expect(page.getByRole('button',{name:'返回解鎖'})).toBeFocused();
    await expect(page.locator('.daily-log-recovery')).toContainText('不是秘密恢復憑證');
    await page.screenshot({path:`${evidence}/${info.project.name}-${width}-${theme}-recovery.png`});
    await page.getByRole('button',{name:'返回解鎖'}).click(); await expect(page.getByRole('button',{name:'忘記密碼？',exact:true})).toBeFocused();
    await page.getByRole('button',{name:'取消',exact:true}).click(); await expect(page.getByRole('button',{name:'解鎖札記',exact:true})).toBeFocused();
    await unlock(page); await expect(header).toHaveText('映月 的日記'); await expect(page.locator('#daily-log-library-title')).toHaveText('映月 的日記');
    await expect(page.locator('.daily-log-welcome')).toHaveText('歡迎回來，映月。');
    await page.screenshot({path:`${evidence}/${info.project.name}-${width}-${theme}-normal-unlocked.png`});
    await names(page,'新名稱','備援名稱'); await expect(header).toHaveText('新名稱 的日記'); await expect(page.locator('.daily-log-welcome')).toHaveText('歡迎回來，新名稱。');
    await names(page,'   ','備援名稱'); await expect(header).toHaveText('備援名稱 的日記');
    await names(page,'   ','  '); await expect(header).toHaveText('我的日記'); await expect(page.locator('.daily-log-welcome')).toHaveText('歡迎回來。');
    await names(page,'很長的名字測試手機換行與字級顯示','備援名稱');
    for (const scale of [.85,1,1.25]) {
      await page.evaluate(async scale => { const useAppStore=(window as unknown as {__store:Store}).__store;useAppStore.getState().setThemeConfig({fontScale:scale}); },scale);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.screenshot({path:`${evidence}/${info.project.name}-${width}-${theme}-${scale}-unlocked.png`});
    }
    await page.getByRole('button',{name:'鎖定私人札記',exact:true}).click();await expect(header).toHaveText('日記');
    await openGate(page);
    await page.screenshot({path:`${evidence}/${info.project.name}-${width}-${theme}-locked.png`});
    await page.keyboard.press('Escape'); await expect(page.getByRole('button',{name:'解鎖札記',exact:true})).toBeFocused();
    await page.reload(); await expect(header).toHaveText('日記');expect(errors).toEqual([]);
  });
}
test('history and attachments unchanged by login, recovery disclosure and navigation',async({page})=>{
  await boot(page);
  const before=await page.evaluate(async()=>{
    const useAppStore=(window as unknown as {__store:Store}).__store;
    useAppStore.getState().addJournalWorkspaceEntry({title:'歷史',content:'合成歷史內容',kind:'diary',source:'manual',origin:'user',author:'user',purpose:'daily-log',access:'private',aiAccess:'private',occurredOn:'2026-01-01',attachments:[{id:'fixture-file',type:'file',url:'data:text/plain;base64,SlE=',name:'fixture.txt'}]});
    return JSON.stringify(useAppStore.getState().journalWorkspaceEntries);
  });
  await unlock(page);await expect(page.locator('.daily-log-library-list')).toContainText('合成歷史內容');
  await page.getByRole('button',{name:'開啟聊天導航'}).click();await page.getByRole('link',{name:'訊息',exact:true}).click();
  await page.getByRole('button',{name:'開啟聊天導航'}).click();await page.getByRole('link',{name:'日記',exact:true}).click();await expect(page.locator('#daily-log-cover-title')).toHaveText('日記');
  const after=await page.evaluate(async()=>{const useAppStore=(window as unknown as {__store:Store}).__store;return JSON.stringify(useAppStore.getState().journalWorkspaceEntries);});expect(after).toBe(before);
});
