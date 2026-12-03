import { expect, test, type Page } from '@playwright/test';

const LEGACY_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

async function seedReturning(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript(({ hash, initialTheme }) => {
    if (sessionStorage.getItem('__moonGateVisualSeeded')) return;
    sessionStorage.setItem('__moonGateVisualSeeded', 'true');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme: initialTheme,
        auth: { authEnabled: true, username: 'QA', passwordHash: hash, isUnlocked: false },
        memoryEntries: [], todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    document.documentElement.setAttribute('data-theme', initialTheme);
  }, { hash: LEGACY_HASH, initialTheme: theme });
}

async function readPresentation(page: Page) {
  return page.evaluate(() => {
    const gate = document.querySelector<HTMLElement>('.rune-login-gate')!;
    const panel = document.querySelector<HTMLElement>('.rlg-panel')!;
    const heading = document.querySelector<HTMLElement>('.rlg-greeting h1')!;
    const input = document.querySelector<HTMLInputElement>('.rlg-field input')!;
    const frost = document.querySelector<HTMLElement>('.interactive-blur-reveal__static-frost')!;
    const portrait = document.querySelector<HTMLElement>('[data-testid="rune-login-portrait"]')!;
    const canvas = document.querySelector<HTMLCanvasElement>('.interactive-blur-reveal__canvas');
    const art = document.querySelector<HTMLImageElement>('.interactive-blur-reveal__art')!;
    const frostRect = frost.getBoundingClientRect();
    const portraitRect = portrait.getBoundingClientRect();
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      gateBackground: getComputedStyle(gate).backgroundImage,
      panelBackground: getComputedStyle(panel).backgroundColor,
      headingColor: getComputedStyle(heading).color,
      inputBackground: getComputedStyle(input).backgroundColor,
      frostDisplay: getComputedStyle(frost).display,
      frostMask: getComputedStyle(frost).maskImage || getComputedStyle(frost).webkitMaskImage,
      frostPointerEvents: getComputedStyle(frost).pointerEvents,
      frostExpanded: frostRect.width > portraitRect.width && frostRect.height > portraitRect.height,
      canvasDisplay: canvas ? getComputedStyle(canvas).display : 'missing',
      artFilter: getComputedStyle(art).filter,
      artNaturalWidth: art.naturalWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
  { width: 390, height: 500 },
]) {
  test(`light/dark presentation, detail preservation, and overflow at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedReturning(page, 'light');
    await page.goto('/login');
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });

    const light = await readPresentation(page);
    expect(light.theme).toBe('light');
    expect(light.frostDisplay).toBe('block');
    expect(light.frostMask).not.toBe('none');
    expect(light.frostPointerEvents).toBe('none');
    expect(light.frostExpanded).toBe(true);
    expect(light.canvasDisplay).toBe('none');
    expect(light.artFilter).not.toContain('blur');
    expect(light.artNaturalWidth).toBeGreaterThan(0);
    expect(light.scrollWidth).toBeLessThanOrEqual(light.clientWidth);

    await page.getByTestId('rune-login-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const dark = await readPresentation(page);
    expect(dark.gateBackground).not.toBe(light.gateBackground);
    expect(dark.panelBackground).not.toBe(light.panelBackground);
    expect(dark.headingColor).not.toBe(light.headingColor);
    expect(dark.inputBackground).not.toBe(light.inputBackground);
    expect(dark.scrollWidth).toBeLessThanOrEqual(dark.clientWidth);

    const input = page.getByTestId('rune-access-input');
    await input.click();
    await input.pressSequentially('wrong-local-credential');
    await expect(input).toHaveValue('wrong-local-credential');
    await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();
  });
}

