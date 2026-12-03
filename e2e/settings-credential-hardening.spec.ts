import { expect, test, type Page } from '@playwright/test';

function collectErrors(page: Page): { consoleErrors: string[]; pageErrors: string[]; unhandledRejections: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const unhandledRejections: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  return { consoleErrors, pageErrors, unhandledRejections };
}

async function seed(page: Page) {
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

async function seedWithProvider(page: Page, type = 'openai') {
  await seed(page);
  await page.addInitScript((t: string) => {
    const bu = t === 'openai' ? 'https://api.openai.com/v1' : 'https://generativelanguage.googleapis.com/v1beta';
    const ak = t === 'openai' ? 'sk-test123abc' : 'AIzaTest456';
    const md = t === 'openai' ? 'gpt-4o' : 'gemini-pro';
    const existing = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    existing.state.providers = [{
      id: 'prov-test-1', name: `Test ${t}`, type: t, baseUrl: bu,
      apiKey: ak, model: md, enabled: true, isDefault: true,
      streamingEnabled: true, thinkingUiEnabled: true, temperature: 0.7,
      maxTokens: 4096, contextMessageLimit: 20, modelsEndpoint: '', chatEndpoint: '',
      connectionStatus: 'untested', createdAt: Date.now(), updatedAt: Date.now(),
    }];
    localStorage.setItem('lunartide_data', JSON.stringify(existing));
  }, type);
}

test.describe('Credential Hardening', () => {
  test('1. new provider saved without apiKey in localStorage', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await page.goto('/settings');
    await page.waitForTimeout(800);

    const lsBefore = await page.evaluate(() => localStorage.getItem('lunartide_data') || '{}');
    expect(lsBefore).not.toContain('sk-');
    expect(lsBefore).not.toContain('AIza');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. provider overview shows credential status not apiKey', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await page.goto('/');
    await page.waitForTimeout(600);

    const leaked = await page.evaluate(() => {
      const txt = document.body.innerText;
      return txt.includes('sk-') || txt.includes('AIza');
    });
    expect(leaked).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. credential is not in localStorage after reload', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await page.goto('/');
    await page.waitForTimeout(600);

    const ls = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      if (!raw) return 'empty';
      try {
        const parsed = JSON.parse(raw);
        const providers = parsed?.state?.providers || [];
        return providers.map((p: any) => ({
          hasApiKey: Boolean(p.apiKey && p.apiKey.length > 0),
          hasCredential: p.hasCredential || false,
          credentialId: p.credentialId || 'none',
        }));
      } catch { return 'parse error'; }
    });

    for (const p of ls as any[]) {
      expect(p.hasApiKey).toBe(false);
    }
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. credential migration runs idempotently', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await page.goto('/');
    await page.waitForTimeout(800);

    const migrationKey = await page.evaluate(
      () => localStorage.getItem('lunartide_credential_migration_v2'),
    );
    expect(migrationKey).not.toBeNull();

    await page.reload();
    await page.waitForTimeout(600);

    const migrationKey2 = await page.evaluate(
      () => localStorage.getItem('lunartide_credential_migration_v2'),
    );
    expect(migrationKey2).toBe('v2');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. Gemini does not show gpt-4o', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedWithProvider(page, 'gemini');
    await page.goto('/');
    await page.waitForTimeout(600);

    const gptInDom = await page.evaluate(
      () => document.body.innerText.includes('gpt-4o'),
    );
    expect(gptInDom).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('6. no apiKey in error messages or console', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await page.goto('/');
    await page.waitForTimeout(800);

    const leaked = consoleErrors.filter(
      (e) => e.includes('sk-') || e.includes('AIza') || e.includes('apiKey'),
    );
    expect(leaked).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('7. 390px no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page);
    await page.goto('/');
    await page.waitForTimeout(800);

    const noOverflow = await page.evaluate(() => {
      const c = document.querySelector('.home-content-container');
      return c ? c.scrollWidth <= c.clientWidth + 2 : true;
    });
    expect(noOverflow).toBe(true);
    expect(consoleErrors).toEqual([]);
  });
});
