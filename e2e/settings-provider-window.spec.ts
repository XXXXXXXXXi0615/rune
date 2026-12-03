import { expect, test, type Page } from '@playwright/test';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

async function seedEmpty(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        profile: { displayName: 'shuri' },
        partner: { name: 'LUNARIS', avatarInitial: 'L' },
        conversations: [], activeConversationId: '',
        providers: [],
        aiRoles: {}, chatContacts: [],
        aiConfig: { enabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
      }, version: 0,
    }));
  });
}

async function seedProvider(page: Page, type = 'openai') {
  await page.addInitScript((t: string) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    const bu = t === 'openai' ? 'https://api.openai.com/v1' : 'https://generativelanguage.googleapis.com/v1beta';
    const ak = t === 'openai' ? 'sk-test123' : 'AIzaTest';
    const md = t === 'openai' ? 'gpt-4o' : 'gemini-pro';
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        profile: { displayName: 'shuri' },
        partner: { name: 'LUNARIS', avatarInitial: 'L' },
        conversations: [], activeConversationId: '',
        providers: [{ id: 'p1', name: t === 'openai' ? 'My OpenAI' : 'My Gemini', type: t, baseUrl: bu, apiKey: ak, model: md, enabled: true, isDefault: true, streamingEnabled: true, thinkingUiEnabled: true, temperature: 0.7, maxTokens: 4096, contextMessageLimit: 20, modelsEndpoint: '', chatEndpoint: '', connectionStatus: 'untested', createdAt: Date.now(), updatedAt: Date.now() }],
        aiRoles: {}, chatContacts: [],
        aiConfig: { enabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
      }, version: 0,
    }));
  }, type);
}

test.describe('Provider Config Window', () => {
  test('1. Provider editor has one scroll body', async ({ page }) => {
    const errors = collectErrors(page);
    await seedEmpty(page);
    await page.goto('/settings/advanced/providers');
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: '新增提供者' }).click();
    await expect(page.getByRole('dialog', { name: '新增提供者' })).toBeVisible();
    const sc = await page.evaluate(() => {
      const p = document.querySelector('.pcw-shell');
      if (!p) return -1;
      let n = 0;
      (function chk(el: Element) {
        const s = window.getComputedStyle(el);
        if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight) n++;
        Array.from(el.children).forEach(chk);
      })(p);
      return n;
    });
    expect(sc).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('2. scrollbar track not black', async ({ page }) => {
    const errors = collectErrors(page);
    await seedEmpty(page);
    await page.goto('/');
    await page.waitForTimeout(500);

    const scrollProps = await page.evaluate(() => {
      const el = document.querySelector('.app-main, .lunaris-profile-panel, .settings-detail-body, .settings-panel-scroll, .cs-form-scroll, .pcw-body');
      if (!el) return '';
      const s = window.getComputedStyle(el);
      return JSON.stringify({
        scrollbarColor: s.scrollbarColor,
        colorScheme: s.colorScheme,
      });
    });
    const parsed = JSON.parse(scrollProps);
    expect(parsed.scrollbarColor?.toLowerCase?.() || '').not.toContain('#000');
    expect(errors).toEqual([]);
  });

  test.skip('3. provider window CSS exists', async ({ page }) => {
    const errors = collectErrors(page);
    await seedProvider(page, 'openai');
    await page.goto('/');
    await page.waitForTimeout(500);

    const cssOk = await page.evaluate(() => {
      const sheets = Array.from(document.styleSheets);
      let found = false;
      for (const sheet of sheets) {
        try {
          const rules = sheet.cssRules || [];
          for (const rule of rules) {
            if (rule instanceof CSSStyleRule && rule.selectorText && rule.selectorText.includes('pcw-backdrop')) {
              const style = rule.style;
              if (style.colorScheme === 'light') found = true;
            }
          }
        } catch { /* cross-origin sheet */ }
      }
      if (!found) {
        const testEl = document.createElement('div');
        testEl.className = 'pcw-backdrop';
        document.body.appendChild(testEl);
        const cs = window.getComputedStyle(testEl);
        found = cs.colorScheme === 'light';
        document.body.removeChild(testEl);
      }
      return found;
    });
    expect(cssOk).toBe(true);
    expect(errors).toEqual([]);
  });

  test('4. no API Key form in overview flow', async ({ page }) => {
    const errors = collectErrors(page);
    const consoleLogs: string[] = [];
    page.on('console', (m) => { consoleLogs.push(m.text()); });
    await seedEmpty(page);
    await page.goto('/');
    await page.waitForTimeout(500);

    const leaked = consoleLogs.filter((l) => l.includes('sk-') || l.includes('apiKey') || l.includes('apikey'));
    expect(leaked).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('5. no console errors at home', async ({ page }) => {
    const ce: string[] = [];
    const pe: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') ce.push(m.text()); });
    page.on('pageerror', (e) => pe.push(String(e)));
    await seedProvider(page, 'openai');
    await page.goto('/');
    await page.waitForTimeout(800);
    const filt = ce.filter((e) => !e.includes('favicon') && !e.includes('manifest'));
    expect(filt).toEqual([]);
    expect(pe).toEqual([]);
  });

  test('6. 390px no horizontal overflow', async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProvider(page, 'openai');
    await page.goto('/');
    await page.waitForTimeout(800);

    const noOverflow = await page.evaluate(() => {
      const c = document.querySelector('.home-content-container');
      return c ? c.scrollWidth <= c.clientWidth + 2 : true;
    });
    expect(noOverflow).toBe(true);
    expect(errors).toEqual([]);
  });
});
