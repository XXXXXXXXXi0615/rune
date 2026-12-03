import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

for (const width of [360, 390, 430, 1200]) {
  test(`BARD pointer ownership at viewport ${width}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: {
        auth: { authEnabled: false, isUnlocked: true }, language: 'zh-TW', userName: 'QA',
        profile: { displayName: 'QA', avatarInitial: 'Q', avatarColor: 'user' },
        partner: { name: 'Rune', displayName: 'Rune' }, todos: [], conversations: [], messages: [],
      }, version: 0 }));
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    });
    await page.goto('/music/library');
    await page.locator('#pre-splash').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
    await page.locator('input[accept*="audio"]').setInputFiles(['voice-input.wav', 'test-track-b.wav'].map(name => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))));
    await page.locator('.rune-library__track').filter({ hasText: 'voice-input' }).last().click();
    await expect(page.locator('.mc-seek')).toBeEnabled();
    if (process.env.BARD_BEFORE) await page.addStyleTag({ content: '.im-page { inset: 0 !important; }' });
    await page.locator('.im-content').evaluate(e => { e.scrollTop = e.scrollHeight; });
    const geometry = await page.evaluate(() => {
      const selectors = ['#app', '.im-page', '.im-content', '.hifi-console__footer', '.mc-ctrl--play', '.mc-seek', '.mobile-tab-bar', '[data-tab-id="chat"]'];
      const ancestors = []; let ancestor: Element | null = document.querySelector('.mc-ctrl--play');
      while (ancestor) { const c = getComputedStyle(ancestor); ancestors.push({ tag: ancestor.tagName, className: ancestor.className, z: c.zIndex, overflow: c.overflow, transform: c.transform, filter: c.filter, isolation: c.isolation, backdropFilter: c.backdropFilter }); ancestor = ancestor.parentElement; }
      return { viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, ancestors, elements: selectors.map(selector => {
        const e = document.querySelector(selector)!; const rect = e.getBoundingClientRect(); const c = getComputedStyle(e);
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return { selector, rect: rect.toJSON(), hit: hit?.closest('button,input')?.outerHTML.slice(0, 250), z: c.zIndex, position: c.position, pointer: c.pointerEvents, overflow: c.overflow, paddingBottom: c.paddingBottom, transform: c.transform, inset: c.getPropertyValue('--dock-effective-inset') };
      }) };
    });
    console.log(JSON.stringify(geometry));
    await testInfo.attach('geometry', { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
    if (process.env.BARD_BEFORE) {
      const box = await page.locator('.mc-ctrl--play').boundingBox();
      await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
      console.log('before-click-url', page.url());
      return;
    }
    for (const selector of ['.mc-ctrl--play', '.mc-ctrl[aria-label="上一首"]', '.mc-ctrl[aria-label="下一首"]', '.mc-seek']) {
      const control = page.locator(selector);
      expect(await control.evaluate(e => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit === e || e.contains(hit); })).toBe(true);
    }
    if (process.env.BARD_GEOMETRY_ONLY) return;
    await page.locator('.mc-ctrl--play').click();
    await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
    await page.locator('.mc-ctrl--play').click();
    await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(true);
    const a = await page.evaluate(() => (window as any).__e2e_musicStore.getState().currentTrackId);
    await page.locator('.mc-ctrl[aria-label="下一首"]').click();
    await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().currentTrackId)).not.toBe(a);
    await page.locator('.mc-ctrl[aria-label="上一首"]').click();
    await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().currentTrackId)).toBe(a);
    await expect(page.locator('.mc-seek')).toBeEnabled();
    const seek = await page.locator('.mc-seek').boundingBox();
    await page.mouse.click(seek!.x + seek!.width / 2, seek!.y + seek!.height / 2);
    await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(1);
    await page.locator('[data-tab-id="chat"]').click();
    await expect(page).toHaveURL(/\/chat/);
    await page.locator('[data-tab-id="music"]').click();
    await expect(page).toHaveURL(/\/music/);
    await page.locator('[data-tab-id="home"]').click();
    await expect(page).toHaveURL(/\/$/);
    await page.locator('[data-tab-id="music"]').click();
    await page.goto(`/music/listen/${encodeURIComponent(a)}`);
    await page.locator('.mc-ctrl--play').scrollIntoViewIfNeeded();
    await page.locator('.mc-ctrl--play').click();
    await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
    expect(errors).toEqual([]);
  });
}
