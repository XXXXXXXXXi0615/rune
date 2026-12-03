import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

type RuntimeEvidence = {
  consoleErrors: string[];
  pageErrors: string[];
  allConsole: string[];
};

function captureRuntime(page: Page): RuntimeEvidence {
  const evidence: RuntimeEvidence = { consoleErrors: [], pageErrors: [], allConsole: [] };
  page.on('console', (message) => {
    evidence.allConsole.push(message.text());
    if (message.type() === 'error') evidence.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => evidence.pageErrors.push(error.message));
  return evidence;
}

async function prepare(page: Page) {
  await prepareInteractiveApp(page);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height} fresh reload keeps Home, Calendar, Life, and editor clean`, async ({ page }) => {
    const runtime = captureRuntime(page);
    await page.addInitScript(() => {
      (window as Window & { __phaseEUnhandled?: string[] }).__phaseEUnhandled = [];
      window.addEventListener('unhandledrejection', (event) => {
        (window as Window & { __phaseEUnhandled?: string[] }).__phaseEUnhandled!.push(String(event.reason));
      });
    });
    await page.setViewportSize(viewport);
    await unlockWithDefaults(page);

    await page.goto('/');
    await prepare(page);
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/calendar');
    await prepare(page);
    await page.reload();
    await prepare(page);

    const lifeTrigger = page.getByRole('button', { name: '生活', exact: true });
    await lifeTrigger.click();
    const lifePanel = page.getByTestId('calendar-utility-panel');
    await expect(lifePanel).toBeVisible();
    await expect(lifePanel).toHaveAttribute('data-utility', 'life');
    await expect(lifePanel.getByRole('tablist')).toHaveCount(0);
    for (const legacyPill of ['物品', '生命週期', '潮汐帳本', '收據']) {
      await expect(lifePanel.getByRole('button', { name: legacyPill, exact: true })).toHaveCount(0);
    }

    const docked = viewport.width >= 1024;
    if (docked) {
      // Phase 3A-1: the docked Day Inspector is a persistent workspace pane —
      // no dismiss control, and Escape never tears it down.
      await expect(lifePanel.getByRole('button', { name: '關閉生活面板' })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(lifePanel).toBeVisible();
    } else {
      await lifePanel.getByRole('button', { name: '關閉生活面板' }).click();
      await expect(lifePanel).toHaveCount(0);
      await expect(lifeTrigger).toBeFocused();
      await lifeTrigger.click();
    }
    await page.getByTestId('calendar-utility-panel').getByRole('button', { name: '＋ 加入物品' }).click();
    const editor = page.locator('.rew-window');
    await expect(editor).toBeVisible();
    await expect(editor.locator('.rew-title')).toHaveText('加入物品');
    await expect(page.getByPlaceholder('這件物品叫什麼？')).toBeFocused();

    const geometry = await page.evaluate(() => {
      const editorNode = document.querySelector<HTMLElement>('.rew-window')!;
      const body = editorNode.querySelector<HTMLElement>('.rew-body')!;
      const footer = editorNode.querySelector<HTMLElement>('.rew-footer')!;
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar');
      const editorRect = editorNode.getBoundingClientRect();
      const footerRect = footer.getBoundingClientRect();
      const dockRect = dock?.getBoundingClientRect();
      const scrollOwners = [body, ...editorNode.querySelectorAll<HTMLElement>('*')]
        .filter((node, index, nodes) => nodes.indexOf(node) === index)
        .filter((node) => !['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName))
        .filter((node) => /auto|scroll/.test(getComputedStyle(node).overflowY));
      return {
        editor: { left: editorRect.left, top: editorRect.top, right: editorRect.right, bottom: editorRect.bottom },
        footer: { top: footerRect.top, bottom: footerRect.bottom },
        dockTop: dockRect?.top ?? null,
        scrollOwners: scrollOwners.map((node) => node.className),
        bodyOverflowY: getComputedStyle(body).overflowY,
        documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(geometry.editor.left).toBeGreaterThanOrEqual(0);
    expect(geometry.editor.top).toBeGreaterThanOrEqual(0);
    expect(geometry.editor.right).toBeLessThanOrEqual(viewport.width);
    expect(geometry.editor.bottom).toBeLessThanOrEqual(viewport.height);
    expect(geometry.footer.top).toBeGreaterThanOrEqual(geometry.editor.top);
    expect(geometry.footer.bottom).toBeLessThanOrEqual(geometry.editor.bottom + 1);
    expect(geometry.scrollOwners).toEqual(['rew-body']);
    expect(geometry.bodyOverflowY).toBe('auto');
    expect(geometry.documentOverflow).toBe(0);

    await expect(page.getByRole('button', { name: '取消' })).toBeVisible();
    await expect(editor.getByRole('button', { name: '關閉' })).toBeVisible();
    await page.getByRole('button', { name: '取消' }).click();
    await expect(editor).toHaveCount(0);
    if (docked) await expect(lifePanel).toBeVisible();
    else await page.getByTestId('calendar-utility-panel').getByRole('button', { name: '關閉生活面板' }).click();

    const unhandled = await page.evaluate(() => (window as Window & { __phaseEUnhandled?: string[] }).__phaseEUnhandled ?? []);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
    expect(unhandled).toEqual([]);
    expect(runtime.allConsole.filter((line) => /LifeWorkspace\.tsx|Failed to reload|startTime/.test(line))).toEqual([]);
  });
}
