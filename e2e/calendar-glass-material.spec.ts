import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

test('verify rendered backdrop blur against unfiltered pixels', async ({ page, browserName }, info) => {
  await page.setViewportSize({ width: 390, height: 844 }); await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-11-07&range=month'); await prepareInteractiveApp(page);
  await page.evaluate(() => {
    document.documentElement.dataset.wallpaperImage = 'true';
    const base = document.querySelector<HTMLElement>('.global-wallpaper__base')!;
    base.style.backgroundImage = 'repeating-conic-gradient(from 35deg,#735e99 0% 15%,#b4c9df 15% 30%,#ded2bf 30% 50%)'; base.style.backgroundSize = '190px 210px';
  });
  await page.waitForTimeout(800);
  const blurred = (await page.screenshot()).toString('base64');
  // Keep saturation unchanged so the A/B isolates the blur itself.
  const noBlur = await page.addStyleTag({ content: '#calendar-view .lg-surface{-webkit-backdrop-filter:saturate(1.7)!important;backdrop-filter:saturate(1.7)!important}' });
  const saturationOnly = (await page.screenshot()).toString('base64');
  await noBlur.evaluate(n => n.remove());
  const meanRgbDelta = await page.evaluate(async ({ blurred, saturationOnly }) => {
    const decode = async (png: string) => {
      const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const a = await decode(blurred), b = await decode(saturationOnly);
    let sum = 0;
    // Sample the panel interior, excluding the rim, outer shadow and toolbar.
    for (let y = 130; y < 520; y++) for (let x = 30; x < 360; x++) for (let k = 0; k < 3; k++) {
      const i = (y * 390 + x) * 4 + k; sum += Math.abs(a[i] - b[i]);
    }
    return sum / (390 * 330 * 3);
  }, { blurred, saturationOnly });
  writeFileSync(`/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107/acceptance/blur-render-${info.project.name}.json`, JSON.stringify({ meanRgbDelta, comparison: 'blur+saturate vs saturate only; card interior' }, null, 2));
  if (browserName === 'webkit' && meanRgbDelta <= .25) {
    const blank = await page.context().newPage();
    await blank.setViewportSize({ width: 390, height: 844 });
    await blank.setContent(`<style>body{background:repeating-linear-gradient(90deg,#000 0 45px,#fff 45px 90px)}div{position:absolute;inset:100px 30px;background:#9996;backdrop-filter:blur(28px);-webkit-backdrop-filter:blur(28px)}</style><div></div>`);
    const active = await blank.screenshot({ path: `/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107/acceptance/minimal-blur-${info.project.name}.png` });
    await blank.addStyleTag({ content: 'div{backdrop-filter:blur(0px);-webkit-backdrop-filter:blur(0px)}' });
    const off = await blank.screenshot({ path: `/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107/acceptance/minimal-no-blur-${info.project.name}.png` });
    await blank.close();
    const equal = active.equals(off);
    writeFileSync(`/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107/acceptance/blur-minimal-${info.project.name}.json`, JSON.stringify({ equal }));
    test.skip(equal, 'This WebKit screenshot environment also renders the standalone blur control identically at 28px and 0px. Physical Safari verification required.');
  }
  expect(meanRgbDelta).toBeGreaterThan(.25);
});
