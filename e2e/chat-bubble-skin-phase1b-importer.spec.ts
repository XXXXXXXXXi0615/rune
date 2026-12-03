import { expect, test } from '@playwright/test';
import JSZip from 'jszip';
import { unlockWithDefaults } from './helpers/unlock';

const pixelPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function packageBytes(manifest: unknown, includeImages = true): Promise<number[]> {
  const zip = new JSZip(); zip.file('manifest.json', JSON.stringify(manifest));
  if (includeImages) { zip.file('self.png', pixelPng); zip.file('other.png', pixelPng); }
  return [...await zip.generateAsync({ type: 'uint8array' })];
}

const manifest = { format: 'rune-bubble-skin', version: 1, meta: { id: 'portable-only', name: 'Pearl' }, variants: {
  self: { mode: 'image', image: { file: 'self.png', slice: { top: 0, right: 0, bottom: 0, left: 0 }, contentInsets: { top: 8, right: 12, bottom: 8, left: 12 }, mirror: { allowed: false }, tail: { kind: 'integrated' } } },
  other: { mode: 'image', image: { file: 'other.png', slice: { top: 0, right: 0, bottom: 0, left: 0 }, contentInsets: { top: 8, right: 12, bottom: 8, left: 12 }, mirror: { allowed: false }, tail: { kind: 'integrated' } } },
} };

test.beforeEach(async ({ page }) => { await unlockWithDefaults(page); await page.goto('/'); await page.locator('#pre-splash').waitFor({ state: 'detached' }); });

test('valid .runeskin stages canonical assets and apply changes only bubbleSkin', async ({ page }) => {
  const bytes = await packageBytes(manifest);
  const result = await page.evaluate(async (payload) => {
    const importer = await import('/src/features/chat/bubbleSkin/runeSkinImporter.ts');
    const assets = await import('/src/store/assets.ts');
    const themes = await import('/src/store/useChatThemeStore.ts');
    await themes.useChatThemeStore.persist.rehydrate();
    const before = structuredClone(themes.useChatThemeStore.getState().currentTheme);
    const parsed = await importer.parseRuneSkinPackage(new Blob([new Uint8Array(payload)]));
    const imported = await importer.importRuneSkinAssets(await importer.validateRuneSkinPackage(parsed));
    const beforeApply = structuredClone(themes.useChatThemeStore.getState().currentTheme);
    const after = importer.applyBubbleSkinToTheme(imported.skin);
    return { skinMode: imported.skin.mode, importedAssets: imported.importedAssets, assetExists: await Promise.all(imported.importedAssets.map((id) => assets.getAsset(id).then(Boolean))), before, beforeApply, after };
  }, bytes);
  expect(result.importedAssets).toHaveLength(2);
  expect(result.skinMode).toBe('image');
  expect(result.assetExists).toEqual([true, true]);
  expect(result.beforeApply).toEqual(result.before);
  const { bubbleSkin: _beforeSkin, updatedAt: _beforeUpdatedAt, id: _beforeId, name: _beforeName, runeDefault: _beforeRuneDefault, ...beforeRest } = result.before;
  const { bubbleSkin: afterSkin, updatedAt: _updatedAt, id: _id, name: _name, runeDefault: _runeDefault, ...afterRest } = result.after;
  expect(afterSkin?.mode).toBe('image');
  expect(afterRest).toEqual(beforeRest);
  await page.reload();
  const persisted = await page.evaluate(async () => (await import('/src/store/useChatThemeStore.ts')).useChatThemeStore.getState().currentTheme.bubbleSkin);
  expect(persisted?.mode).toBe('image');
});

test('cancelled preview and invalid package cause zero theme writes', async ({ page }) => {
  const valid = await packageBytes({ ...manifest, variants: { self: { mode: 'css' }, other: { mode: 'css' } } }, false);
  const invalid = await packageBytes({ ...manifest, version: 99 }, false);
  const result = await page.evaluate(async ({ validBytes, invalidBytes }) => {
    const importer = await import('/src/features/chat/bubbleSkin/runeSkinImporter.ts');
    const themes = await import('/src/store/useChatThemeStore.ts');
    await themes.useChatThemeStore.persist.rehydrate();
    const before = JSON.stringify(themes.useChatThemeStore.getState().currentTheme);
    await importer.validateRuneSkinPackage(await importer.parseRuneSkinPackage(new Blob([new Uint8Array(validBytes)])));
    const afterPreview = JSON.stringify(themes.useChatThemeStore.getState().currentTheme);
    let error = '';
    try { await importer.parseRuneSkinPackage(new Blob([new Uint8Array(invalidBytes)])); } catch (value) { error = value instanceof Error ? value.message : String(value); }
    return { before, afterPreview, afterInvalid: JSON.stringify(themes.useChatThemeStore.getState().currentTheme), error };
  }, { validBytes: valid, invalidBytes: invalid });
  expect(result.afterPreview).toBe(result.before);
  expect(result.afterInvalid).toBe(result.before);
  expect(result.error).toContain('版本');
});
