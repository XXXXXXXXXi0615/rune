import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { platform, release } from 'node:os';
import { unlockWithDefaults } from './helpers/unlock';
import type { CursorPack } from '../src/features/cursor/useRuneCursorStore';

const DEFAULT_PATH = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/rune-cursor-phase0a/rune-cursor-default-32-v1.png';
const POINTER_PATH = '/Users/shidaoxiang/Desktop/rune-cursor-pointer 23.33.24.png';
const WAIT_PATH = '/Users/shidaoxiang/Desktop/rune-cursor-wait 22.25.34.png';
const EVIDENCE = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/rune-cursor-phase1-evidence';

type CursorRuntimeWindow = Window & {
  __runeCursorStore: { getState: () => { installedPacks: Record<string, CursorPack> } };
  __phase1Manual?: { clicks: string[]; verdict?: 'precise' | 'imprecise' };
  recordPhase1Manual: (state: { clicks: string[]; verdict?: 'precise' | 'imprecise' }) => Promise<void>;
};

test.skip(process.env.RUNE_CURSOR_MANUAL !== '1', 'Only runs for the visible physical-pointer acceptance.');
test.setTimeout(31 * 60_000);

async function importApprovedPack(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/stash');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('tab', { name: '指針', exact: true }).click();
  await page.getByRole('button', { name: '匯入指針', exact: true }).first().click();
  await page.getByRole('dialog').getByLabel('名稱').fill('Rune Pixel Cursor Pack V1 — Isolated Physical Test');
  await page.getByLabel('DEFAULT PNG').setInputFiles(DEFAULT_PATH);
  await page.getByLabel('POINTER PNG').setInputFiles(POINTER_PATH);
  await page.getByLabel('WAIT PNG').setInputFiles(WAIT_PATH);
  await page.getByRole('button', { name: '預覽', exact: true }).click();
  await page.getByLabel('DEFAULT Hotspot X').fill('4');
  await page.getByLabel('DEFAULT Hotspot Y').fill('4');
  await page.getByLabel('POINTER Hotspot X').fill('6');
  await page.getByLabel('POINTER Hotspot Y').fill('25');
  await page.getByLabel('WAIT Hotspot X').fill('24');
  await page.getByLabel('WAIT Hotspot Y').fill('24');
  await page.getByRole('button', { name: '儲存到素材庫' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const saved = await page.evaluate(() => Object.values((window as CursorRuntimeWindow).__runeCursorStore.getState().installedPacks).find(pack => pack.name.includes('Isolated Physical Test')));
  if (!saved) throw new Error('Isolated pack was not saved.');
  await page.locator(`[data-cursor-pack="${saved.id}"]`).getByRole('button', { name: '套用' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', saved.id);
  return saved;
}

test('visible macOS pointer hotspot confirmation after isolated formal import', async ({ page, browser }) => {
  mkdirSync(EVIDENCE, { recursive: true });
  await page.setViewportSize({ width: 1100, height: 760 });
  const saved = await importApprovedPack(page);
  const evidenceBase = {
    environment: { os: `${platform()} ${release()}`, browser: `Chromium ${browser.version()}`, context: 'Playwright isolated non-persistent context, headed' },
    pack: { id: saved.id, name: saved.name, hotspots: { default: [saved.default.hotspotX, saved.default.hotspotY], pointer: [saved.pointer?.hotspotX, saved.pointer?.hotspotY], wait: [saved.wait?.hotspotX, saved.wait?.hotspotY] } },
    officialRuneProfileTouched: false,
  };
  const writeProgress = (manual: { clicks: string[]; verdict?: 'precise' | 'imprecise' }) => {
    writeFileSync(`${EVIDENCE}/visible-macos-pointer-progress.json`, `${JSON.stringify({ recordedAt: new Date().toISOString(), ...evidenceBase, observedTargets: manual.clicks, physicalPointerVerdict: manual.verdict ?? null }, null, 2)}\n`);
  };
  await page.exposeBinding('recordPhase1Manual', (_source, manual: { clicks: string[]; verdict?: 'precise' | 'imprecise' }) => writeProgress(manual));
  writeProgress({ clicks: [] });

  await page.evaluate(() => {
    const runtime = window as CursorRuntimeWindow;
    runtime.__phase1Manual = { clicks: [] };
    const panel = document.createElement('section');
    panel.id = 'phase1-manual-panel';
    panel.setAttribute('aria-label', 'Rune Cursor Phase 1 實體驗收');
    panel.innerHTML = `
      <style>
        #phase1-manual-panel{position:fixed;inset:24px;z-index:2147483647;background:#101826;color:#f7f1df;border:2px solid #58d5cf;border-radius:20px;padding:28px;font:16px/1.55 system-ui;overflow:auto}
        #phase1-manual-panel h1{font-size:24px;margin:0 0 8px} #phase1-manual-panel p{max-width:760px}
        #phase1-manual-panel .targets{display:flex;gap:52px;align-items:center;margin:36px 0;padding:40px;background:#f8f2e5;color:#172030;border-radius:16px}
        #phase1-manual-panel .tiny{width:18px;height:18px;min-width:18px;padding:0;border:1px solid #172030;background:#fff}
        #phase1-manual-panel .edge{position:absolute;right:0;top:260px;width:28px;height:56px;border:0;background:#ec8d77}
        #phase1-manual-panel a{color:#064db4;text-decoration:underline}
        #phase1-manual-panel .verdict{display:flex;gap:12px;margin-top:28px}
        #phase1-manual-panel .verdict button{min-height:44px;padding:0 18px;border-radius:999px;border:1px solid #58d5cf;background:#183b45;color:white}
        #phase1-manual-status{font-weight:700;color:#78e3dd}
      </style>
      <h1>RUNE CURSOR PHASE 1 — ISOLATED PHYSICAL TEST / SECOND CAPTURE</h1>
      <p>這是 Playwright 的獨立 Browser Context。未登入正式 Rune，也不會讀寫正式 Profile 的 LocalStorage 或 IndexedDB。</p>
      <p>請用實體滑鼠依序點擊：小方塊、文字連結、右側邊界色塊。觀察 Rune 食指尖端是否落在實際點擊點。</p>
      <div class="targets"><button class="tiny" data-target="tiny" aria-label="18px 小按鈕"></button><a href="#" data-target="link">小型文字連結</a></div>
      <button class="edge" data-target="edge" aria-label="右側邊界按鈕"></button>
      <p id="phase1-manual-status">尚未完成三個目標。</p>
      <div class="verdict"><button data-verdict="precise">三處皆精準</button><button data-verdict="imprecise">有一處不精準</button></div>`;
    document.body.append(panel);
    panel.querySelectorAll<HTMLElement>('[data-target]').forEach(target => target.addEventListener('click', event => {
      event.preventDefault();
      const id = target.dataset.target;
      if (id && !runtime.__phase1Manual!.clicks.includes(id)) runtime.__phase1Manual!.clicks.push(id);
      panel.querySelector('#phase1-manual-status')!.textContent = `已完成：${runtime.__phase1Manual!.clicks.join('、') || '无'}`;
      void runtime.recordPhase1Manual(runtime.__phase1Manual!);
    }));
    panel.querySelectorAll<HTMLButtonElement>('[data-verdict]').forEach(button => button.addEventListener('click', () => {
      if (runtime.__phase1Manual!.clicks.length !== 3) {
        panel.querySelector('#phase1-manual-status')!.textContent = '请先完成三个目标。';
        return;
      }
      runtime.__phase1Manual!.verdict = button.dataset.verdict as 'precise' | 'imprecise';
      panel.querySelector('#phase1-manual-status')!.textContent = button.dataset.verdict === 'precise' ? '实体观察：精準' : '实体观察：不精準';
      void runtime.recordPhase1Manual(runtime.__phase1Manual!);
    }));
  });

  await page.waitForFunction(() => Boolean((window as CursorRuntimeWindow).__phase1Manual?.verdict), undefined, { timeout: 30 * 60_000 });
  const manual = await page.evaluate(() => (window as CursorRuntimeWindow).__phase1Manual!);
  const css = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      default: root.getPropertyValue('--rune-cursor-default'),
      pointer: root.getPropertyValue('--rune-cursor-pointer'),
      wait: root.getPropertyValue('--rune-cursor-wait'),
    };
  });
  const record = {
    recordedAt: new Date().toISOString(), ...evidenceBase,
    observedTargets: manual.clicks,
    physicalPointerVerdict: manual.verdict,
    css,
  };
  writeFileSync(`${EVIDENCE}/visible-macos-pointer-result.json`, `${JSON.stringify(record, null, 2)}\n`);
  await page.screenshot({ path: `${EVIDENCE}/visible-macos-pointer-result.png`, fullPage: true, animations: 'disabled' });
  expect(manual.clicks).toEqual(['tiny', 'link', 'edge']);
  expect(manual.verdict).toBe('precise');
});
