import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { unlockWithDefaults } from './helpers/unlock';

const errors = new WeakMap<Page, string[]>();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const manifest = { format: 'rune-bubble-skin', version: 1, meta: { id: 'source-package', name: 'Round Trip' }, variants: {
  self: { mode: 'image', image: { file: 'self.png', slice: { top: 0, right: 0, bottom: 0, left: 0 }, contentInsets: { top: 8, right: 12, bottom: 8, left: 12 }, edgeMode: 'round', mirror: { allowed: false }, tail: { kind: 'integrated' } } },
  other: { mode: 'image', image: { file: 'other.png', slice: { top: 0, right: 0, bottom: 0, left: 0 }, contentInsets: { top: 8, right: 12, bottom: 8, left: 12 }, edgeMode: 'round', mirror: { allowed: false }, tail: { kind: 'integrated' } } },
} };

test.beforeEach(async ({ page }) => {
  const captured: string[] = []; errors.set(page, captured);
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) captured.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => captured.push(`pageerror:${error.message}`));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED__', event.reason)));
  await unlockWithDefaults(page); await page.goto('/'); await page.locator('#pre-splash').waitFor({ state: 'detached' });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

test('image skin export is read-only and round-trips bytes with fresh canonical asset IDs', async ({ page }) => {
  const zip = new JSZip(); zip.file('manifest.json', JSON.stringify(manifest)); zip.file('self.png', png); zip.file('other.png', png);
  const bytes = [...await zip.generateAsync({ type: 'uint8array' })];
  const result = await page.evaluate(async (payload) => {
    const importer = await import('/src/features/chat/bubbleSkin/runeSkinImporter.ts');
    const exporter = await import('/src/features/chat/bubbleSkin/runeSkinExporter.ts');
    const assets = await import('/src/store/assets.ts');
    const themes = await import('/src/store/useChatThemeStore.ts');
    await themes.useChatThemeStore.persist.rehydrate();
    const first = await importer.importRuneSkinAssets(await importer.validateRuneSkinPackage(await importer.parseRuneSkinPackage(new Blob([new Uint8Array(payload)]))));
    importer.applyBubbleSkinToTheme(first.skin);
    const beforeExportTheme = JSON.stringify(themes.useChatThemeStore.getState().currentTheme);
    const beforeExportAssets = await assets.getAllAssetIds();
    const exported = await exporter.exportRuneSkinPackage(first.skin, { name: '../ Round Trip', author: 'Rune', description: '<plain data>' });
    const afterExportTheme = JSON.stringify(themes.useChatThemeStore.getState().currentTheme);
    const afterExportAssets = await assets.getAllAssetIds();
    const validated = await importer.validateRuneSkinPackage(await importer.parseRuneSkinPackage(exported.blob));
    const second = await importer.importRuneSkinAssets(validated);
    const bytesOf = async (id: string) => [...new Uint8Array(await (await assets.getAsset(id))!.arrayBuffer())];
    return {
      filename: exported.filename,
      firstIds: first.importedAssets,
      secondIds: second.importedAssets,
      sameMeaning: JSON.stringify(exporter.normalizeBubbleSkinMeaning(first.skin)) === JSON.stringify(exporter.normalizeBubbleSkinMeaning(second.skin)),
      sameBytes: JSON.stringify(await Promise.all(first.importedAssets.map(bytesOf))) === JSON.stringify(await Promise.all(second.importedAssets.map(bytesOf))),
      zeroThemeWrite: beforeExportTheme === afterExportTheme,
      zeroAssetWrite: JSON.stringify(beforeExportAssets) === JSON.stringify(afterExportAssets),
      portableManifest: !JSON.stringify(exported.manifest).includes(first.importedAssets[0]),
    };
  }, bytes);
  expect(result.filename).toBe('Round-Trip.runeskin');
  expect(result.firstIds).toHaveLength(2); expect(result.secondIds).toHaveLength(2);
  expect(result.secondIds).not.toEqual(result.firstIds);
  expect(result.sameMeaning).toBe(true); expect(result.sameBytes).toBe(true);
  expect(result.zeroThemeWrite).toBe(true); expect(result.zeroAssetWrite).toBe(true); expect(result.portableManifest).toBe(true);
  await page.reload();
  const mode = await page.evaluate(async () => (await import('/src/store/useChatThemeStore.ts')).useChatThemeStore.getState().currentTheme.bubbleSkin?.mode);
  expect(mode).toBe('image');
});
