import { expect, test, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function openTerminal(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/tidewatch');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('tidewatch-page-root')).toBeVisible();
}

for (const [width, height] of [[390, 844], [430, 932]]) {
  for (const theme of ['light', 'dark']) {
    test(`Terminal at ${width} × ${height}, ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 503 }));
      await page.addInitScript(() => {
        localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify({
          state: { applied: { backgroundKind: 'builtin', builtinId: 'moon-tide' } }, version: 0,
        }));
      });
      await openTerminal(page);
      await page.evaluate(value => {
        const html = document.documentElement;
        html.dataset.theme = value;
        html.dataset.wallpaperImage = 'true';
        const wallpaper = document.querySelector<HTMLElement>('#bg-layer')!;
        wallpaper.style.setProperty('background', 'repeating-linear-gradient(33deg, #e4e0d8 0 12px, #38363d 12px 14px, #e4e0d8 14px 31px)', 'important');
      }, theme);
      const terminal = page.getByTestId('tidewatch-page-root');
      await expect(terminal.locator('.terminal-profile-cover img')).toHaveJSProperty('complete', true);
      expect(await terminal.locator('.terminal-profile-cover img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      const firstCard = terminal.locator('.lo-t-metric').first();
      await expect(firstCard).toBeInViewport({ ratio: 0.5 });
      await expect(terminal.locator('.lo-t-metric').nth(1)).toBeInViewport({ ratio: 0.5 });
      await expect(terminal.getByRole('heading', { name: '終端', exact: true })).toBeVisible();
      await expect(terminal.locator('.terminal-tabs')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      // `.terminal-profile-identity` / `.terminal-profile-data` only exist for the
      // agent view; the user view exposes its identity block through `.terminal-profile-people`.
      for (const selector of ['.terminal-profile-actions', '.terminal-avatar-tabs', '.terminal-profile-people', '.terminal-shelf', '.terminal-command']) {
        await expect(terminal.locator(selector)).toBeInViewport({ ratio: 0.98 });
      }
      const command = (await terminal.locator('.terminal-command').boundingBox())!;
      const dock = (await page.locator('.mobile-tab-bar').boundingBox())!;
      expect(command.y + command.height).toBeLessThan(dock.y);
      const geometry = await terminal.evaluate(root => {
        const values = [...root.querySelectorAll('.lo-t-metric .lo-t-value')].map(node => node.getBoundingClientRect().top);
        const main = root.parentElement!;
        return { values, overflow: main.scrollWidth - main.clientWidth, margin: getComputedStyle(main).marginBottom };
      });
      expect(geometry.overflow).toBe(0);
      expect(geometry.margin).toBe('0px');
      expect(geometry.values[0]).toBe(geometry.values[1]);
      expect(geometry.values[2]).toBe(geometry.values[3]);

      const axePath = process.env.RUNE_TERMINAL_AXE;
      if (axePath) {
        await page.addScriptTag({ path: axePath });
        const result = await page.evaluate(async () => {
          const { axe } = window as unknown as { axe: { run: (selector: string, options: object) => Promise<unknown> } };
          return axe.run('.terminal-page', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } });
        });
        await writeFile(info.outputPath('axe.json'), JSON.stringify(result, null, 2));
        expect((result as { violations: { id: string }[] }).violations.map(item => item.id)).toEqual([]);
      }
      // The profile contrast contract belongs to the agent view (the user view has
      // no profile copy block since the profile redesign). Measure it where the
      // contract actually lives, then return to the user view.
      await terminal.getByRole('tab', { name: 'Rune' }).click();
      await page.waitForTimeout(150);
      const contrast = await terminal.evaluate((root, theme) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        const rgba = (color: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data];
        };
        const luminance = (color: number[]) => color.slice(0, 3).reduce((sum, channel, i) => {
          const s = channel / 255;
          return sum + (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i];
        }, 0);
        const checks = [
          ['.terminal-profile-copy h2', '.terminal-profile-copy h2'],
          ['.terminal-profile-data', '.terminal-profile-data'],
          ['.terminal-profile-actions > a svg', '.terminal-profile-actions > a svg'],
        ];
        return Object.fromEntries(checks.map(([foreground, background]) => {
          const fore = luminance(rgba(getComputedStyle(root.querySelector(foreground)!).color));
          const [r, g, b, opacity] = rgba(getComputedStyle(root.querySelector(background)!).backgroundColor);
          const alpha = opacity / 255;
          const worst = theme === 'light' ? 0 : 255;
          const back = luminance([r, g, b].map(channel => channel * alpha + worst * (1 - alpha)));
          return [foreground, (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05)];
        }));
      }, theme);
      await writeFile(info.outputPath('profile-contrast.json'), JSON.stringify(contrast, null, 2));
      for (const [selector, ratio] of Object.entries(contrast)) expect(ratio).toBeGreaterThanOrEqual(selector.endsWith('svg') ? 3 : 4.5);
      await terminal.getByRole('tab', { name: '你' }).click();
      await page.screenshot({ path: info.outputPath('terminal-user.png'), animations: 'disabled' });

      const shelf = terminal.getByRole('navigation', { name: '終端入口' });
      await shelf.getByRole('button', { name: '趨勢', exact: true }).click();
      for (const section of ['近 7 天', '時段分布', '功能使用', '文字輸入趨勢']) {
        await expect(terminal.getByRole('heading', { name: section, exact: true })).toBeVisible();
      }
      await terminal.locator('.terminal-day').last().click();
      await expect(terminal.locator('.terminal-section').filter({ has: page.getByRole('heading', { name: '近 7 天', exact: true }) }).locator('output')).toBeVisible();
      await terminal.evaluate(root => { root.closest('main')!.scrollTop = 360; });
      await expect(shelf).toHaveAttribute('data-stuck', 'true');
      await expect(shelf.locator('.terminal-shelf-mini')).toHaveCSS('opacity', '1');
      await expect(terminal.locator('.terminal-profile-cover-layer')).not.toHaveCSS('transform', 'none');
      await page.screenshot({ path: info.outputPath('terminal-sticky.png'), animations: 'disabled' });
      await shelf.getByRole('button', { name: '時間線', exact: true }).click();
      await expect(terminal.locator('.terminal-log li').first()).toContainText('開啟 終端');
      await terminal.getByRole('button', { name: 'Rune', exact: true }).click();
      await expect(terminal.locator('.terminal-log')).toHaveCount(0);
      await terminal.getByRole('button', { name: '全部', exact: true }).click();
      await terminal.evaluate(root => { root.closest('main')!.scrollTop = 0; });
      await shelf.getByRole('button', { name: '今天', exact: true }).click();

      const user = terminal.getByRole('tab', { name: '你', exact: true });
      await user.focus();
      await user.press('ArrowRight');
      const agent = terminal.getByRole('tab', { name: 'Rune', exact: true });
      await expect(agent).toBeFocused();
      await expect(agent).toHaveCSS('box-shadow', 'none');
      await expect(agent).toHaveAttribute('aria-selected', 'true');
      await expect(terminal.locator('[data-actor="agent"] .terminal-profile-badges')).toContainText('未連線');
      await page.screenshot({ path: info.outputPath('terminal-agent.png'), animations: 'disabled' });
      // `terminal.more` was renamed to 專注鐘 (Focus timer) in the shelf copy.
      await shelf.getByRole('button', { name: '專注鐘', exact: true }).click();
      const engineering = terminal.getByText('工程資訊', { exact: true });
      await expect(engineering.locator('..')).not.toHaveAttribute('open', '');
      await engineering.click();
      await expect(terminal.getByRole('button', { name: '開啟對話室' })).toBeDisabled();
      const room = terminal.getByRole('button', { name: '開啟對話室' });
      await terminal.evaluate(root => { const main = root.closest('main')!; main.scrollTop = main.scrollHeight; });
      const roomBox = await room.boundingBox();
      expect(roomBox!.y + roomBox!.height).toBeLessThanOrEqual(dock.y);

    });
  }
}

test('event export, retention and clear use only the Terminal database', async ({ page }, info) => {
  await openTerminal(page);
  await page.getByRole('link', { name: '終端設定' }).click();
  await expect(page.getByLabel('事件保留天數')).toHaveValue('90');
  const scrim = page.getByRole('slider', { name: '頭圖壓暗' });
  await expect(scrim).toHaveValue('75');
  await scrim.press('End');
  await expect(scrim).toHaveValue('100');
  await page.getByLabel('事件保留天數').selectOption('30');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出事件' }).click();
  const exported = await download;
  const destination = info.outputPath('export.json');
  await exported.saveAs(destination);
  const events = JSON.parse(await readFile(destination, 'utf8'));
  expect(events).toEqual(expect.arrayContaining([expect.objectContaining({ actor: 'user', target: 'terminal' })]));
  await page.getByRole('button', { name: '清除事件' }).click();
  await expect(page.getByRole('status').filter({ hasText: '已清除終端事件' })).toBeVisible();
  const after = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出事件' }).click();
  const empty = await after;
  const emptyFile = info.outputPath('export-cleared.json');
  await empty.saveAs(emptyFile);
  expect(JSON.parse(await readFile(emptyFile, 'utf8'))).toEqual([]);
  await page.goBack();
  await expect(page.locator('.terminal-profile-hero')).toHaveCSS('--profile-scrim', '1');
});

test('presence thresholds and 30-second foreground heartbeat', async ({ page }) => {
  await openTerminal(page);
  const result = await page.evaluate(async () => {
    const { terminalPresence } = await import('/src/features/tidewatch/terminalEvents.ts');
    return [0, 119_999, 120_000, 900_000, 7_200_000].map(elapsed => terminalPresence(1000, 1000 + elapsed));
  });
  expect(result).toEqual(['online', 'online', 'idle', 'away', 'offline']);
  await page.clock.install();
  await page.reload();
  await prepareInteractiveApp(page);
  await page.clock.fastForward(31_000);
  await expect.poll(() => page.evaluate(async () => {
    const { readTerminalEvents } = await import('/src/features/tidewatch/terminalEvents.ts');
    return (await readTerminalEvents()).some(event => event.meta?.heartbeat === 'visible');
  })).toBe(true);
});

test('canonical daily records, zero versus missing, and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = new Date();
    const stamp = now.toISOString();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, '0')).join('-');
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [{
      id: 'terminal-fixture-checkin', date, kind: 'clock_in', status: 'completed', clockInAt: stamp, clockOutAt: null,
      isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0,
      ticketNumber: 'fixture', createdAt: stamp, updatedAt: stamp,
    }] } }));
  });
  await openTerminal(page);
  await page.evaluate(async () => {
    const { toLocalDateString } = await import('/src/utils/date.ts');
    const { useDailyMoodStore } = await import('/src/store/useDailyMoodStore.ts');
    const { useHydrationStore } = await import('/src/store/useHydrationStore.ts');
    const { useUsageStore } = await import('/src/store/useUsageStore.ts');
    const { recordCommittedText } = await import('/src/features/tidewatch/activityLedgerStore.ts');
    const now = new Date();
    const date = toLocalDateString(now);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    useDailyMoodStore.getState().setValence(date, 8);
    useHydrationStore.setState({ entries: [{ id: 'terminal-water', dateKey: date, amountMl: 250, recordedAt: +now, source: 'quick_add' }] });
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0).getTime();
    useUsageStore.setState({
      dailyRecords: [
        { dateKey: toLocalDateString(yesterday), moduleDurationsMs: {}, totalDurationMs: 0 },
        { dateKey: date, moduleDurationsMs: { calendar: 120_000 }, totalDurationMs: 120_000 },
      ],
      sessions: [{ id: 'terminal-session', moduleId: 'calendar', startedAt: start, endedAt: start + 60_000, dateKey: date }],
    });
    recordCommittedText('chat', 'terminal-fixture-text', '測試', +now);
  });

  const terminal = page.getByTestId('tidewatch-page-root');
  // Life OS · A Pulse: four real status cells, then the compact secondary row.
  await expect(terminal.locator('.lo-t-metric')).toHaveCount(4);
  await expect(terminal.locator('.lo-t-metric[data-tone="water"]')).toContainText('250 mL');
  await expect(terminal.locator('.lo-t-metric[data-tone="activity"]')).toContainText('2');
  await expect(terminal.getByTestId('life-os-checkin')).toContainText('已簽到');
  await expect(terminal.locator('.lo-t-secondary')).toContainText('2 字');
  await terminal.getByRole('button', { name: '時間線', exact: true }).click();
  await expect(terminal.locator('.terminal-log')).toContainText('你 · 已簽到');
  await terminal.getByRole('button', { name: '趨勢', exact: true }).click();
  await expect(terminal.locator('.terminal-week [data-state="zero"]')).toHaveCount(1);
  await expect(terminal.locator('.terminal-week [data-state="missing"]')).toHaveCount(5);
  await expect(terminal.getByRole('meter', { name: '日曆' })).toBeVisible();
  await expect(terminal.getByRole('list', { name: '時段分布' }).getByRole('listitem')).toHaveCount(24);
  await terminal.getByRole('tab', { name: 'Rune' }).click();
  await expect(terminal.getByRole('tab', { name: 'Rune' }).locator('.terminal-avatar-charm')).toBeVisible();
});

test('profile commands and notes survive a reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTerminal(page);
  const input = page.getByRole('textbox', { name: '終端命令或備註' });
  await input.fill('/week');
  await input.press('Enter');
  await expect(page.getByRole('heading', { name: '近 7 天', exact: true })).toBeVisible();
  await input.fill('/mood');
  await input.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: '心境 · 暫無資料' })).toBeVisible();
  await input.fill('手機驗收備註');
  await page.getByRole('button', { name: '記一筆' }).click();
  await expect(page.locator('.terminal-log')).toContainText('手機驗收備註');
  await page.reload();
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: '時間線', exact: true }).click();
  await expect(page.locator('.terminal-log')).toContainText('手機驗收備註');
});

test('Ask Rune opens only an unsent draft in the existing Rune conversation', async ({ page }) => {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.state.conversations.length) return;
    data.state.conversations = [{
      id: 'terminal-rune-fixture', title: 'Rune', kind: 'direct', characterIds: ['builtin-lunaris'],
      messages: [], createdAt: Date.now(), updatedAt: Date.now(),
    }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
  });
  await page.goto('/tidewatch');
  await prepareInteractiveApp(page);
  await page.getByRole('textbox', { name: '終端命令或備註' }).fill('幫我看看今天');
  await page.getByRole('button', { name: '問 Rune' }).click();
  await expect(page).toHaveURL(/\/chat\/terminal-rune-fixture$/);
  const input = page.getByRole('textbox', { name: '輸入訊息' });
  await expect(input).toHaveValue(/幫我看看今天[\s\S]*7 天合計/);
  await expect(page.getByText('幫我看看今天', { exact: true })).toHaveCount(0);
});

test('command bar follows a simulated mobile keyboard viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTerminal(page);
  const input = page.getByRole('textbox', { name: '終端命令或備註' });
  await input.focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, 'height', { configurable: true, value: 470 });
    viewport.dispatchEvent(new Event('resize'));
  });
  const command = page.locator('.terminal-command');
  await expect(command).toHaveAttribute('data-keyboard', 'true');
  const box = (await command.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(470);
  await input.blur();
  await expect(command).toHaveAttribute('data-keyboard', 'false');
});
