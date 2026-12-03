import { expect } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';

for (const width of [360, 390, 430, 1024, 1440]) for (const theme of ['light', 'dark'] as const) {
  test(`${width} ${theme}: geometry, identity, keyboard, daily status and navigation`, async ({ page, browserName }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await seedHeader(page);
    await openHeader(page);
    const toggle = page.locator('.home-theme-toggle');
    if (await page.locator('html').getAttribute('data-theme') !== theme) await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const companion = page.locator('.capsule-companion');
    const status = page.locator('.capsule-status');
    const trigger = page.getByTestId('top-utility-main');
    await expect(companion).toHaveCount(1);
    await expect(status).toHaveCount(1);
    await expect(companion.getByRole('img', { name: '當前智能體：智能體' })).toBeVisible();
    await expect(companion.getByRole('img', { name: '目前使用者：shuri' })).toBeVisible();
    await expect(trigger).toContainText('未報備');
    const geometry = await page.evaluate(() => {
      const rect = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height }; };
      const clipped = [...document.querySelectorAll<HTMLElement>('.usage-ctrl-checkin-label,.capsule-status time')].map(el => ({ text:el.textContent, scroll:el.scrollWidth, client:el.clientWidth }));
      return { frame:rect('#app'), bar:rect('.system-top-bar'), companion:rect('.capsule-companion'), status:rect('.capsule-status'), launcher:rect('[data-testid="route-status-island"]'), clipped,
        controls:[...document.querySelectorAll<HTMLElement>('.system-top-bar button')].map(el=>({name:el.getAttribute('aria-label'),width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})),
        surfaces:['.capsule-companion','.capsule-status'].map(s=>{const c=getComputedStyle(document.querySelector(s)!);return {radius:c.borderRadius,border:c.borderTopWidth,background:c.backgroundColor}}), overflow:document.documentElement.scrollWidth-innerWidth };
    });
    expect(geometry.launcher.right).toBeLessThanOrEqual(geometry.companion.left);
    expect(geometry.companion.right).toBeLessThanOrEqual(geometry.status.left);
    expect(geometry.status.right).toBeLessThanOrEqual(geometry.frame.right);
    expect(geometry.overflow).toBe(0);
    for (const c of geometry.controls) { expect(c.width,c.name || '').toBeGreaterThanOrEqual(44); expect(c.height,c.name || '').toBeGreaterThanOrEqual(44); }
    for (const c of geometry.clipped) expect(c.scroll,c.text || '').toBeLessThanOrEqual(c.client+1);
    for (const s of geometry.surfaces) { expect(s.border).toBe('1px'); expect(s.radius).toBe('999px'); expect(s.background).not.toBe('rgba(0, 0, 0, 0)'); }
    await info.attach('frame-geometry', { body:JSON.stringify(geometry,null,2),contentType:'application/json' });
    await page.screenshot({path:info.outputPath('header.png')});

    // Tab into the controls, verify the visible focus indicator, and operate them.
    // macOS WebKit uses Option+Tab for full control traversal.
    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await trigger.focus();
    await page.keyboard.press(tabKey);
    await expect(toggle).toBeFocused();
    expect(await toggle.evaluate(el=>{const s=getComputedStyle(el);return el.matches(':focus-visible') && (parseFloat(s.outlineWidth)>0 || s.boxShadow!=='none')})).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme==='light'?'dark':'light');
    await page.keyboard.press('Space');
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('dialog',{name:'今日狀態'});
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCount(1);
    await expect(trigger).toHaveAttribute('aria-expanded','true');
    await panel.evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)); });
    await expect(panel).toHaveAttribute('data-motion', 'open');
    const r = await panel.boundingBox();
    expect(r!.x).toBeGreaterThanOrEqual(0);expect(r!.x+r!.width).toBeLessThanOrEqual(width+1);
    expect(r!.y).toBeGreaterThanOrEqual(0);expect(r!.y+r!.height).toBeLessThanOrEqual(901);
    if (width < 768) {
      await expect(panel).toHaveAttribute('aria-modal','true');
      for(let i=0;i<12;i++){await page.keyboard.press(tabKey);expect(await panel.evaluate(el=>el.contains(document.activeElement))).toBe(true);}
    } else {
      expect(r!.y).toBeGreaterThanOrEqual(geometry.bar.bottom);
    }
    await page.getByTestId('report-action').click();
    await expect(trigger).toContainText('已報備');
    await expect(page.getByTestId('report-today-result')).toContainText('今日已報備');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);await expect(trigger).toBeFocused();

    for (const id of ['agent-avatar-button','user-avatar']) {
      const avatar=page.getByTestId(id);await avatar.focus();await page.keyboard.press('Enter');
      await expect(avatar).toHaveAttribute('aria-expanded','true');
      await expect(page.getByRole('dialog')).toHaveCount(1);
      // The owner focuses its editor on an animation frame. Finish opening
      // before Escape, so return-focus cannot pass on the still-focused trigger.
      await expect.poll(() => page.getByRole('dialog').evaluate(el => el.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape');await expect(avatar).toHaveAttribute('aria-expanded','false');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(avatar).toBeFocused();
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await trigger.click();await expect(panel).toBeVisible();
    expect(await panel.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
    await page.keyboard.press('Escape');
    await page.locator('[data-tab-id="calendar"]').click();
    await expect(page).toHaveURL(/calendar/);
    await expect(trigger).toContainText('已報備');
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await page.locator('[data-tab-id="home"]').click();
    await expect(companion).toBeVisible();
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(companion).toBeVisible();
    await expect(trigger).toContainText('已報備');
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  });
}


test('invalid legacy hash remains protected even with a stale unlocked session', async ({ page }) => {
  await seedHeader(page);
  await page.addInitScript(() => {
    const data = JSON.parse(localStorage.getItem('lunartide_data')!);
    data.state.auth.passwordHash = 'x';
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    sessionStorage.setItem('lunartide_session', 'true');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Rune 身份資料暫時無法讀取', { exact: true })).toBeVisible();
  await expect(page.getByTestId('pair-identity-capsule')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data')!).state.auth.quarantine.reason)).toBe('corrupt');
});
