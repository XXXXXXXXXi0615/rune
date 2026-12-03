import { expect, test, type Page } from '@playwright/test';
import { createRuneDefaultChatTheme } from '../src/store/useChatThemeStore';

async function openStudio(page: Page, width: number) {
  const theme = createRuneDefaultChatTheme();
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.addInitScript((payload) => {
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('chat-theme-phase1-seeded', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false }, theme: 'light', language: 'zh-TW',
        profile: { displayName: 'QA', avatarColor: 'user' }, partner: { name: 'LUNARIS' },
        conversations: [{ id: 'theme', title: 'QA', messages: [], createdAt: now, updatedAt: now }],
        activeConversationId: 'theme', messages: [], chatContacts: [], providers: [], aiRoles: {}, memoryEntries: [], activityLogs: [],
      }, version: 0,
    }));
    localStorage.setItem('lunartide-chat-theme-v1', JSON.stringify({ state: { currentTheme: payload.theme, savedThemes: [], recentColors: [] }, version: 1 }));
  }, { theme });
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/chat/theme');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: 'Chat Theme Studio' }).click();
  await expect(page.getByRole('dialog', { name: 'Chat Theme Studio' })).toBeVisible();
  await page.waitForTimeout(200);
}

async function studioGeometry(page: Page) {
  return page.evaluate(() => {
    const studio = document.querySelector<HTMLElement>('.cts-studio')!;
    const controls = studio.querySelector<HTMLElement>('.cts-controls')!;
    const preview = studio.querySelector<HTMLElement>('.cts-preview')!;
    const tabs = studio.querySelector<HTMLElement>('.cts-tabs')!;
    const advanced = studio.querySelector('.cts-advanced');
    // Find elements that are independently scrollable inside the dialog.
    const scrollers: Array<{ cls: string; sh: number; ch: number }> = [];
    studio.querySelectorAll<HTMLElement>('*').forEach((el) => {
      const cs = getComputedStyle(el);
      const scrollable = ['auto', 'scroll'].includes(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
      if (scrollable) scrollers.push({ cls: el.className?.toString().slice(0, 40) || el.tagName, sh: el.scrollHeight, ch: el.clientHeight });
    });
    const vr = studio.getBoundingClientRect();
    const pr = preview.getBoundingClientRect();
    const tr = tabs.getBoundingClientRect();
    const cr = controls.getBoundingClientRect();
    return {
      studioW: Math.round(vr.width),
      viewportW: innerWidth,
      noHorizontalOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      previewVisibleInViewport: pr.top >= 0 && pr.bottom <= innerHeight,
      previewBottomGap: Math.round(innerHeight - pr.bottom),
      tabsSticky: tr.top === vr.top || tr.top <= 0,
      advancedCollapsed: advanced === null,
      scrollOwners: scrollers,
      controlsScrollable: controls.scrollHeight > controls.clientHeight,
      previewHeight: Math.round(pr.height),
      controlsBottomGapToPreview: Math.round(pr.top - (cr.top + 0)),
    };
  });
}

for (const width of [390, 430]) {
  test(`[${width}] Studio mobile scroll architecture: one owner, preview reachable, advanced collapsed`, async ({ page }) => {
    await openStudio(page, width);
    const g = await studioGeometry(page);
    const report = JSON.stringify(g);
    expect(g.viewportW === width, `${report}`).toBe(true);
    expect(g.noHorizontalOverflow, `${report}`).toBe(true);
    // Preview floats above the bottom edge, fully on-screen (easy to reach).
    expect(g.previewVisibleInViewport, `${report}`).toBe(true);
    expect(g.previewBottomGap <= 12, `${report}`).toBe(true);
    // Advanced appearance controls stay collapsed by default.
    expect(g.advancedCollapsed, `${report}`).toBe(true);
    // At most ONE overflow-y scroll owner (the controls pane); no nested scroll.
    expect(g.scrollOwners.length <= 1, `${report}`).toBe(true);
    if (g.scrollOwners.length === 1) expect(g.scrollOwners[0].cls.includes('cts-controls'), `${report}`).toBe(true);
  });
}
