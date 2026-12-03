import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import fs from 'node:fs';
const image = 'public/assets/navigation/rune-chat-moon-orb.png';
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
async function boot(page: Page) {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error'); if (m.text() === '__avatar_rejection__') errors.push('unhandledrejection'); });
  page.on('pageerror', () => errors.push('pageerror'));
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    addEventListener('unhandledrejection', () => console.debug('__avatar_rejection__'));
    const revoke = URL.revokeObjectURL;
    (window as any).__revokedAvatarUrls = [];
    URL.revokeObjectURL = url => { (window as any).__revokedAvatarUrls.push(url); revoke.call(URL, url); };
  });
  await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  return () => expect(errors).toEqual([]);
}
async function save(page: Page, key: string) {
  await page.evaluate(async ({ bytes, key }) => {
    const { savePetImage } = await import('/src/store/petImages.ts');
    const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
    await savePetImage(key, blob);
    (window as any).__store.getState().updateProfile({ displayName: 'Avatar QA', avatarInitial: 'Q', avatarImage: { key, storage: 'indexeddb', name: 'fixture.png', type: blob.type, size: blob.size, updatedAt: Date.now() } });
  }, { bytes: [...fs.readFileSync(image)], key });
}
test('canonical new record / legacy decoder / readback / reload / atomic failed overwrite', async ({ page, browserName }) => {
  const clean = await boot(page); await save(page, 'avatar-one');
  const inspect = () => page.evaluate(async () => {
    const { getPetImage } = await import('/src/store/petImages.ts');
    const blob = await getPetImage('avatar-one');
    const raw: any = await new Promise(resolve => { const r = indexedDB.open('lunartide-pet-images', 1); r.onsuccess = () => { const d = r.result, q = d.transaction('images').objectStore('images').get('avatar-one'); q.onsuccess = () => { d.close(); resolve(q.result); }; }; });
    const bytes = await blob!.arrayBuffer();
    return { version: raw.version, arrayBuffer: raw.data instanceof ArrayBuffer, type: blob!.type, bytes: Array.from(new Uint8Array(bytes)) };
  });
  const before = await inspect(); expect(before).toMatchObject({ version: 1, arrayBuffer: true, type: 'image/png', bytes: [...fs.readFileSync(image)] });
  await page.reload(); await prepareInteractiveApp(page); expect(await inspect()).toEqual(before);
  const legacy = await page.evaluate(async ({ bytes, attemptWrite }) => {
    const { decodePetImageRecord, getPetImage } = await import('/src/store/petImages.ts');
    const old = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
    const decoded = decodePetImageRecord(old)!;
    let storage: any = { attempted: false };
    if (attemptWrite) {
      await new Promise<void>((resolve, reject) => { const r = indexedDB.open('lunartide-pet-images', 1); r.onsuccess = () => { const d = r.result, t = d.transaction('images', 'readwrite'); t.objectStore('images').put(old, 'legacy-avatar'); t.oncomplete = () => { d.close(); resolve(); }; t.onabort = () => { d.close(); reject(t.error); }; }; });
      const result = await getPetImage('legacy-avatar');
      storage = { attempted: true, bytes: Array.from(new Uint8Array(await result!.arrayBuffer())) };
    }
    return { sameBlob: decoded === old, bytes: Array.from(new Uint8Array(await decoded.arrayBuffer())), storage };
  }, { bytes: [...fs.readFileSync(image)], attemptWrite: browserName === 'chromium' });
  expect(legacy.sameBlob).toBe(true); expect(legacy.bytes).toEqual(before.bytes);
  if (browserName === 'chromium') {
    expect(legacy.storage.bytes).toEqual(before.bytes);
    await page.reload(); await prepareInteractiveApp(page);
    expect(await page.evaluate(async () => {
      const { getPetImage } = await import('/src/store/petImages.ts');
      return Array.from(new Uint8Array(await (await getPetImage('legacy-avatar'))!.arrayBuffer()));
    })).toEqual(before.bytes);
  }
  await test.info().attach('legacy-coverage', { body: JSON.stringify({ engine: browserName, realLegacyIdbRead: browserName === 'chromium', sharedBlobDecoderVerified: true }), contentType: 'application/json' });
  // A real aborted IDB transaction must not replace even the same key's bytes.
  const failed = await page.evaluate(async () => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(...args: Parameters<typeof original>) { const request = original.apply(this, args); if (this.name === 'images') this.transaction.abort(); return request; };
    try { await (await import('/src/store/petImages.ts')).savePetImage('avatar-one', new Blob(['replacement'], { type: 'image/png' })); return false; }
    catch { return true; } finally { IDBObjectStore.prototype.put = original; }
  });
  expect(failed).toBe(true); expect(await inspect()).toEqual(before); clean();
});
test('real shared user editor upload / replacement / cross-surface display / failure / fallback / URL lifecycle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); const clean = await boot(page);
  await page.goto('/settings/us/user'); await prepareInteractiveApp(page);
  const editor = page.getByTestId('profile-editor'); await expect(editor).toBeVisible();
  await editor.getByLabel('顯示名稱').fill('Avatar QA');
  await editor.locator('input[type=file]').setInputFiles(image);
  await expect(editor.locator('.profile-edit-avatar-row img')).toBeVisible();
  await editor.getByRole('button', { name: '儲存', exact: true }).click(); await expect(editor).toHaveCount(0);
  const first = await page.evaluate(() => (window as any).__store.getState().profile.avatarImage.key);
  await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  await page.evaluate(async () => { await (await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts')).useMomentsStore.getState().publishPost({ text: 'avatar shared consumer', media: [], visibility: 'only-me' }); });
  const cover = page.getByTestId('moments-cover-identity').locator('img');
  await expect(cover).toBeVisible(); await expect(page.locator('.moment-post-header > .capsule-avatar img')).toBeVisible();
  await page.reload(); await prepareInteractiveApp(page); await expect(cover).toBeVisible(); await expect(page.locator('.moment-post-header > .capsule-avatar img')).toBeVisible();
  const coverUrl = await cover.getAttribute('src');
  await page.evaluate(() => (window as any).__store.getState().updateProfile({ signature: 'rerender' })); expect(await cover.getAttribute('src')).toBe(coverUrl);
  await page.getByRole('link', { name: '訊息', exact: true }).click(); await expect(page.locator('.chat-landing-header .capsule-avatar img')).toBeVisible();
  expect(await page.evaluate(url => (window as any).__revokedAvatarUrls.includes(url), coverUrl)).toBe(true);
  await page.goto('/'); await prepareInteractiveApp(page); await expect(page.getByTestId('user-avatar').first().locator('img')).toBeVisible();
  await page.goto('/settings/us/user'); await prepareInteractiveApp(page); await editor.locator('input[type=file]').setInputFiles(image);
  await expect.poll(() => editor.locator('.profile-edit-avatar-row img').getAttribute('src')).not.toBeNull();
  await editor.getByRole('button', { name: '儲存', exact: true }).click(); await expect(editor).toHaveCount(0);
  const second = await page.evaluate(() => (window as any).__store.getState().profile.avatarImage.key); expect(second).not.toBe(first);
  await page.reload(); await prepareInteractiveApp(page); expect(await page.evaluate(() => (window as any).__store.getState().profile.avatarImage.key)).toBe(second);
  await page.goto('/settings/us/user'); await prepareInteractiveApp(page);
  await page.evaluate(() => { (window as any).__originalAvatarPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function(...args: Parameters<IDBObjectStore['put']>) { if (this.name === 'images') throw new Error('controlled avatar storage failure'); return (window as any).__originalAvatarPut.apply(this, args); }; });
  await editor.locator('input[type=file]').setInputFiles(image); await expect(editor.getByText('頭像無法儲存，原本的頭像已保留。')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__store.getState().profile.avatarImage.key)).toBe(second);
  await expect(editor.locator('.profile-edit-avatar-row img')).toBeVisible();
  await page.evaluate(() => { IDBObjectStore.prototype.put = (window as any).__originalAvatarPut; });
  await editor.locator('input[type=file]').setInputFiles(image);
  await expect(editor.getByText('頭像無法儲存，原本的頭像已保留。')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__store.getState().profile.avatarImage.key)).toBe(second);
  await editor.getByRole('button', { name: '儲存', exact: true }).click(); await expect(editor).toHaveCount(0);
  await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  for (const key of ['missing-avatar', 'corrupt-avatar']) {
    await page.evaluate(async key => {
      if (key === 'corrupt-avatar') { const { savePetImage } = await import('/src/store/petImages.ts'); await savePetImage(key, new Blob(['not PNG'], { type: 'image/png' })); }
      const s = (window as any).__store.getState(); s.updateProfile({ avatarInitial: 'Q', avatarImage: { ...s.profile.avatarImage, key } });
    }, key);
    await expect(page.getByTestId('moments-cover-identity').locator('.capsule-avatar__initial')).toHaveText('Q');
    expect(await page.evaluate(() => (window as any).__store.getState().profile.avatarImage.key)).toBe(key);
  }
  await page.reload(); await prepareInteractiveApp(page); await expect(page.getByTestId('moments-cover-identity').locator('.capsule-avatar__initial')).toHaveText('Q');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); clean();
});

test('Agent uploader shares binary repository but retains separate Agent identity reference', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); const clean = await boot(page); await save(page, 'independent-user-avatar');
  const agentKey = await page.evaluate(async bytes => {
    const { storeAgentAvatar } = await import('/src/features/agentIdentity/agentAvatar.ts');
    const meta = await storeAgentAvatar(new File([new Uint8Array(bytes)], 'fixture.png', { type: 'image/png' }));
    (window as any).__store.getState().updateAgentProfile({ displayName: 'Agent QA', avatarImage: meta });
    return meta.key;
  }, [...fs.readFileSync(image)]);
  expect(agentKey).not.toBe('independent-user-avatar');
  await page.goto('/'); await prepareInteractiveApp(page);
  await expect(page.getByTestId('agent-avatar-button').first().locator('img')).toBeVisible();
  await expect(page.getByTestId('user-avatar').first().locator('img')).toBeVisible();
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.getByTestId('agent-avatar-button').first().locator('img')).toBeVisible();
  expect(await page.evaluate(() => ({ user: (window as any).__store.getState().profile.avatarImage.key, agent: (window as any).__store.getState().partner.avatarImage.key }))).toEqual({ user: 'independent-user-avatar', agent: agentKey });
  clean();
});
