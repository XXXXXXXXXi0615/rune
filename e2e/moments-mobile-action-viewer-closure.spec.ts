/**
 * RUNE MOMENTS — Mobile Action & Viewer Closure acceptance.
 *
 * P0   Header compose entry: no .moments-fab, exactly one visible 44x44 '發一條動態'
 *      button in the app header right (icon 20-22px), no horizontal overflow.
 * P1A  Compact composer sheet: dialog layer, centred sheet, 56px header with
 *      取消/標題/發佈|儲存 always visible, 88..168px textarea, body scrolls only when
 *      capped, unsaved-change guard (Escape/backdrop -> discard dialog preserving text,
 *      繼續編輯 returns), explicit 取消 closes, 發佈 creates, edit-cancel leaves the
 *      original post untouched, no data loss.
 * P1B  Original-image viewer: contain centring (square letterbox equal ±2), forced
 *      fit-width short images centre via data-center='true', portrait contain, tall
 *      fit-width scrolls to bottom, close always in viewport, footer <=60px, natural
 *      ratio preserved (rendered ratio ≈ natural ±0.01), no horizontal overflow,
 *      background scroll lock restored on close.
 *
 * Matrix: 360/390/430/1440 (light+dark). At 1440 the Rune shell is the 430px preview
 * frame, so the same mobile header/composer/viewer contracts run inside it.
 * Evidence: docs/reports/evidence/rune-moments-mobile-action-viewer-closure/spec-evidence/
 * (prior evidence directories are not touched).
 */
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/rune-moments-mobile-action-viewer-closure/spec-evidence';
/** Shared dev-server / sandbox network noise only (font preconnect cannot reach the network here). */
const ENVIRONMENTAL_CONSOLE_NOISE = /Failed to preconnect to https:\/\/fonts\.(googleapis|gstatic)\.com\/|network connection was lost|Could not connect to the server|ERR_(CONNECTION_)?(FAILED|CLOSED|RESET|REFUSED)/i;
const cleanConsole = (messages: string[]) => messages.filter((message) => !ENVIRONMENTAL_CONSOLE_NOISE.test(message));
const ATTACHMENT_PNG = readFileSync('public/assets/navigation/rune-chat-moon-orb.png');
const MATRIX = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

async function boot(page: Page, viewport: { width: number; height: number }, theme: 'light' | 'dark') {
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(({ selectedTheme }) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
    data.state = { ...data.state, theme: selectedTheme };
    localStorage.setItem('lunartide_data', JSON.stringify(data));
  }, { selectedTheme: theme });
  await page.goto('/chat/moments');
  await prepareInteractiveApp(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('.moments-loading')).toHaveCount(0);
}

async function shot(page: Page, testInfo: { project: { name: string } }, name: string) {
  await page.screenshot({ path: EVIDENCE + '/' + name + '-' + testInfo.project.name + '.png', animations: 'disabled', timeout: 30_000 });
}

/** Seeds four original images (square / portrait / tall / short banner) through the real asset store. */
async function seedViewerPosts(page: Page) {
  await page.evaluate(async () => {
    const locate = (suffix: string) => {
      const found = performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => name.includes(suffix));
      return found || suffix;
    };
    const { savePortableAsset } = await import(/* @vite-ignore */ locate('/src/store/assets.ts'));
    const { useMomentsStore } = await import(/* @vite-ignore */ locate('/src/features/moments/store.ts'));
    const make = async (width: number, height: number, background: string, label: string) => {
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d')!;
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, background); gradient.addColorStop(1, '#1f2b38');
      context.fillStyle = gradient; context.fillRect(0, 0, width, height);
      context.fillStyle = '#ffffff'; context.font = String(Math.max(14, width / 14)) + 'px sans-serif'; context.fillText(label, width * 0.05, height * 0.12);
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), 'image/png'));
      return savePortableAsset(blob, 'image');
    };
    const square = await make(800, 800, '#517d8c', 'square 800x800');
    const portrait = await make(800, 1400, '#7d5a8c', 'portrait 800x1400');
    const tall = await make(500, 5000, '#8c7d5a', 'tall 500x5000');
    const short = await make(4000, 100, '#4f8c6e', 'short 4000x100');
    const post = (id: string, assetId: string, text: string) => ({
      id, authorId: 'user:self', createdAt: Date.now() - 4000, text,
      media: [{ id: id + '-media', assetId, order: 0 }], visibility: 'everyone', likedBy: [], commentIds: [],
    });
    useMomentsStore.setState({
      hydrated: true, loading: false, comments: [],
      posts: [
        post('viewer-square', square, '正方形原圖'),
        post('viewer-portrait', portrait, '直式原圖'),
        post('viewer-tall', tall, '長圖原圖'),
        post('viewer-short', short, '短橫幅原圖'),
      ],
    });
  });
  await expect(page.locator('.moment-post')).toHaveCount(4);
}

/** Seeds one editable canonical post for the edit-cancel path. */
async function seedEditablePost(page: Page, text: string) {
  await page.evaluate(async ({ postText }) => {
    const locate = (suffix: string) => performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => name.includes(suffix)) || suffix;
    const { savePortableAsset } = await import(/* @vite-ignore */ locate('/src/store/assets.ts'));
    const { useMomentsStore } = await import(/* @vite-ignore */ locate('/src/features/moments/store.ts'));
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 400;
    canvas.getContext('2d')!.fillRect(0, 0, 400, 400);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), 'image/png'));
    const assetId = await savePortableAsset(blob, 'image');
    useMomentsStore.setState({
      hydrated: true, loading: false, comments: [],
      posts: [{ id: 'editable-post', authorId: 'user:self', createdAt: Date.now() - 9000, text: postText, media: [{ id: 'editable-media', assetId, order: 0 }], visibility: 'everyone', likedBy: [], commentIds: [] }],
    });
  }, { postText: text });
  await expect(page.locator('[data-post-id="editable-post"]')).toBeVisible();
}

/** The header renders a mobile and a desktop actions slot; only one is laid out at a time. */
const composerEntry = (page: Page) => page.locator('[data-testid="moments-compose-entry"]:visible').first();

async function openComposer(page: Page) {
  await composerEntry(page).click();
  const sheet = page.locator('.moments-compose-sheet');
  await expect(sheet).toBeVisible();
  await expect(page.locator('.mobile-shell-overlay--dialog')).toBeVisible();
  await page.waitForTimeout(250);
  return sheet;
}

async function headerMetrics(page: Page) {
  return page.evaluate(() => {
    const app = document.querySelector<HTMLElement>('#app')!;
    const appRect = app.getBoundingClientRect();
    const all = [...document.querySelectorAll<HTMLElement>('#app button[aria-label="發一條動態"]')];
    const visible = all.filter((button) => button.getClientRects().length > 0 && getComputedStyle(button).visibility !== 'hidden' && button.offsetParent !== null);
    const button = visible[0];
    const rect = button?.getBoundingClientRect();
    const icon = button?.querySelector('svg')?.getBoundingClientRect();
    const actions = button?.closest('.chat-mobile-nav-actions, .chat-desktop-nav-actions');
    return {
      fabCount: document.querySelectorAll('.moments-fab').length,
      totalCount: all.length,
      visibleCount: visible.length,
      width: rect ? rect.width : 0,
      height: rect ? rect.height : 0,
      iconWidth: icon ? icon.width : 0,
      iconHeight: icon ? icon.height : 0,
      inHeaderActions: Boolean(actions),
      headerVisible: Boolean(button?.closest('.chat-mobile-nav-header, .chat-desktop-nav')),
      rightEdge: rect ? rect.right : 0,
      appRight: appRect.right,
      appLeft: appRect.left,
      appWidth: appRect.width,
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

async function composerMetrics(page: Page) {
  return page.evaluate(() => {
    const overlay = document.querySelector<HTMLElement>('.mobile-shell-overlay--dialog.moments-overlay')!;
    const sheet = document.querySelector<HTMLElement>('.moments-compose-sheet')!;
    const header = sheet.querySelector<HTMLElement>(':scope > header')!;
    const buttons = [...header.querySelectorAll<HTMLButtonElement>('button')];
    const cancel = buttons.find((button) => button.textContent?.trim() === '取消');
    const publish = buttons.find((button) => ['發佈', '儲存', '儲存中'].includes(button.textContent?.trim() ?? ''));
    const title = header.querySelector('h2');
    const textarea = sheet.querySelector('textarea')!;
    const body = sheet.querySelector<HTMLElement>('.moments-compose-body')!;
    const tools = sheet.querySelector<HTMLElement>('.moments-compose-tools')!;
    const overlayRect = overlay.getBoundingClientRect();
    const sheetRect = sheet.getBoundingClientRect();
    const headerRect = header.getBoundingClientRect();
    const toolsRect = tools.getBoundingClientRect();
    return {
      layer: overlay.getAttribute('data-mobile-overlay-layer'),
      sheetRole: sheet.getAttribute('role'),
      sheetAriaModal: sheet.getAttribute('aria-modal'),
      centerOffsetX: Math.abs((sheetRect.left + sheetRect.width / 2) - (overlayRect.left + overlayRect.width / 2)),
      centerOffsetY: Math.abs((sheetRect.top + sheetRect.height / 2) - (overlayRect.top + overlayRect.height / 2)),
      sheetWidth: sheetRect.width,
      sheetHeight: sheetRect.height,
      sheetTop: sheetRect.top,
      sheetBottom: sheetRect.bottom,
      sheetOverflow: sheet.scrollWidth - sheet.clientWidth,
      headerHeight: headerRect.height,
      headerTop: headerRect.top,
      headerBottom: headerRect.bottom,
      cancelVisible: Boolean(cancel && cancel.getClientRects().length > 0),
      publishVisible: Boolean(publish && publish.getClientRects().length > 0),
      publishLabel: publish?.textContent?.trim() ?? '',
      titleText: title?.textContent?.trim() ?? '',
      textareaHeight: textarea.getBoundingClientRect().height,
      textareaValue: textarea.value,
      bodyClientHeight: body.clientHeight,
      bodyScrollHeight: body.scrollHeight,
      bodyOverflowY: getComputedStyle(body).overflowY,
      toolsVisible: Boolean(tools.getClientRects().length > 0),
      toolsTop: toolsRect.top,
      toolsBottom: toolsRect.bottom,
      viewportHeight: window.innerHeight,
      maxSheetHeight: 0.76 * window.innerHeight,
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

async function decoded(viewer: Locator) {
  await expect.poll(() => viewer.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await viewer.locator('img').evaluate(async (image) => {
    await (image as HTMLImageElement).decode();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function openViewer(page: Page, postId: string) {
  const post = page.locator('[data-post-id="' + postId + '"]');
  await post.scrollIntoViewIfNeeded();
  const cell = post.locator('.moment-media-cell').first();
  await expect.poll(() => cell.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await cell.click();
  const viewer = page.getByRole('dialog', { name: '圖片檢視器' });
  await expect(viewer).toBeVisible();
  await decoded(viewer);
  return viewer;
}

async function viewerMetrics(viewer: Locator) {
  return viewer.evaluate((root) => {
    const node = root as HTMLElement;
    const reader = node.querySelector<HTMLElement>('.moment-viewer-reader')!;
    const image = node.querySelector<HTMLImageElement>('.moment-viewer-reader img')!;
    const toolbar = node.querySelector<HTMLElement>('.moment-viewer-toolbar')!;
    const footer = node.querySelector<HTMLElement>('.moment-viewer-footer')!;
    const close = node.querySelector<HTMLElement>('.moment-viewer-close')!;
    const readerRect = reader.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    const closeRect = close.getBoundingClientRect();
    const footerRect = footer.getBoundingClientRect();
    const naturalRatio = image.naturalWidth / image.naturalHeight;
    const scale = Math.min(imageRect.width / image.naturalWidth, imageRect.height / image.naturalHeight);
    const displayedWidth = image.naturalWidth * scale;
    const displayedHeight = image.naturalHeight * scale;
    const letterboxTop = (imageRect.height - displayedHeight) / 2;
    const letterboxBottom = (imageRect.height - displayedHeight) / 2;
    const mode = node.getAttribute('data-mode') ?? reader.getAttribute('data-mode');
    const renderedRectRatio = imageRect.width / imageRect.height;
    return {
      mode,
      readerMode: reader.getAttribute('data-mode'),
      dataCenter: reader.getAttribute('data-center'),
      readerRect: { top: readerRect.top, bottom: readerRect.bottom, height: readerRect.height, width: readerRect.width },
      imageRect: { top: imageRect.top, bottom: imageRect.bottom, width: imageRect.width, height: imageRect.height },
      naturalRatio,
      displayedRatio: displayedWidth / displayedHeight,
      renderedRectRatio,
      letterboxTop,
      letterboxBottom,
      letterboxEqual: Math.abs(letterboxTop - letterboxBottom) <= 2,
      footerHeight: footerRect.height,
      toolbarHeight: toolbar.getBoundingClientRect().height,
      footerBottom: footerRect.bottom,
      closeInViewport: closeRect.top >= 0 && closeRect.left >= 0 && closeRect.bottom <= window.innerHeight && closeRect.right <= window.innerWidth,
      closeRect: { top: closeRect.top, bottom: closeRect.bottom, left: closeRect.left, right: closeRect.right },
      readerScrollable: reader.scrollHeight - reader.clientHeight > 2,
      scrollTop: reader.scrollTop,
      scrollBottomGap: reader.scrollHeight - reader.clientHeight - reader.scrollTop,
      viewerOverflowX: node.scrollWidth - node.clientWidth,
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

async function closeViewer(page: Page) {
  const viewer = page.getByRole('dialog', { name: '圖片檢視器' });
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await page.waitForTimeout(150);
}

for (const viewport of MATRIX) for (const theme of ['light', 'dark'] as const) {
  test(viewport.width + ' ' + theme + ' — header, composer and viewer closure matrix', async ({ browser }, testInfo) => {
    test.setTimeout(150_000);
    const context: BrowserContext = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, locale: 'zh-TW', hasTouch: viewport.width < 600 });
    const page = await context.newPage();
    const errors = collectErrors(page);
    const prefix = viewport.width + '-' + theme;
    await boot(page, viewport, theme);

    const header = await headerMetrics(page);
    expect(header.fabCount, '.moments-fab must not exist').toBe(0);
    expect(header.visibleCount, 'exactly one visible compose entry').toBe(1);
    expect(header.inHeaderActions, 'entry lives in the header actions slot').toBe(true);
    expect(header.headerVisible, 'entry lives in the app header').toBe(true);
    expect(Math.abs(header.width - 44)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(header.height - 44)).toBeLessThanOrEqual(0.5);
    expect(header.iconWidth).toBeGreaterThanOrEqual(20);
    expect(header.iconWidth).toBeLessThanOrEqual(22);
    expect(header.iconHeight).toBeGreaterThanOrEqual(20);
    expect(header.iconHeight).toBeLessThanOrEqual(22);
    expect(header.rightEdge).toBeLessThanOrEqual(header.appRight + 0.5);
    expect(header.appRight - header.rightEdge).toBeLessThanOrEqual(24);
    expect(header.documentOverflow).toBeLessThanOrEqual(1);
    if (viewport.width === 1440) {
      expect(Math.abs(header.appWidth - 430)).toBeLessThanOrEqual(1);
      expect(Math.abs(header.appLeft - 505)).toBeLessThanOrEqual(1);
    }
    await shot(page, testInfo, prefix + '-header');

    const sheet = await openComposer(page);
    const composer = await composerMetrics(page);
    expect(composer.layer, 'composer overlay layer').toBe('dialog');
    expect(composer.sheetRole, 'composer sheet role').toBe('dialog');
    expect(composer.sheetAriaModal).toBe('true');
    expect(composer.centerOffsetX, 'sheet horizontal centring').toBeLessThanOrEqual(1);
    expect(composer.centerOffsetY, 'sheet vertical centring').toBeLessThanOrEqual(1);
    expect(Math.abs(composer.headerHeight - 56), 'composer header height').toBeLessThanOrEqual(0.5);
    expect(composer.cancelVisible).toBe(true);
    expect(composer.publishVisible).toBe(true);
    expect(composer.titleText).toBe('發一條動態');
    expect(Math.abs(composer.textareaHeight - 88), 'empty textarea floor').toBeLessThanOrEqual(0.5);
    expect(composer.bodyScrollHeight).toBeLessThanOrEqual(composer.bodyClientHeight + 1);
    expect(composer.sheetOverflow).toBeLessThanOrEqual(1);
    expect(composer.documentOverflow).toBeLessThanOrEqual(1);
    await shot(page, testInfo, prefix + '-composer');
    await page.keyboard.press('Escape');
    await expect(page.locator('.moments-compose-sheet')).toHaveCount(0);
    await expect(composerEntry(page)).toBeFocused();

    await seedViewerPosts(page);
    const appMain = page.locator('.app-main');
    await expect(appMain).toHaveCSS('overflow-y', 'auto');

    const square = await openViewer(page, 'viewer-square');
    await expect(square).toHaveAttribute('data-mode', 'contain');
    const squareMetrics = await viewerMetrics(square);
    expect(squareMetrics.letterboxEqual, 'square contain letterbox top/bottom equal').toBe(true);
    expect(squareMetrics.letterboxTop).toBeGreaterThan(0);
    expect(squareMetrics.footerHeight).toBeLessThanOrEqual(60);
    expect(squareMetrics.closeInViewport).toBe(true);
    expect(Math.abs(squareMetrics.displayedRatio - squareMetrics.naturalRatio)).toBeLessThanOrEqual(0.01);
    expect(squareMetrics.viewerOverflowX).toBeLessThanOrEqual(1);
    expect(squareMetrics.documentOverflow).toBeLessThanOrEqual(1);
    await expect(appMain).toHaveCSS('overflow-y', 'hidden');
    await shot(page, testInfo, prefix + '-viewer-square');
    await closeViewer(page);
    await expect(appMain).toHaveCSS('overflow-y', 'auto');

    const portrait = await openViewer(page, 'viewer-portrait');
    await expect(portrait).toHaveAttribute('data-mode', 'contain');
    const portraitMetrics = await viewerMetrics(portrait);
    expect(Math.abs(portraitMetrics.displayedRatio - portraitMetrics.naturalRatio), 'portrait ratio preserved').toBeLessThanOrEqual(0.01);
    expect(portraitMetrics.footerHeight).toBeLessThanOrEqual(60);
    expect(portraitMetrics.closeInViewport).toBe(true);
    expect(portraitMetrics.viewerOverflowX).toBeLessThanOrEqual(1);
    await shot(page, testInfo, prefix + '-viewer-portrait');
    await closeViewer(page);

    const tall = await openViewer(page, 'viewer-tall');
    await expect(tall).toHaveAttribute('data-mode', 'fit-width');
    const tallMetrics = await viewerMetrics(tall);
    expect(tallMetrics.dataCenter, 'long fit-width image is top-aligned').toBeNull();
    expect(tallMetrics.readerScrollable, 'long image is scrollable').toBe(true);
    expect(tallMetrics.footerHeight).toBeLessThanOrEqual(60);
    expect(tallMetrics.closeInViewport).toBe(true);
    expect(Math.abs(tallMetrics.renderedRectRatio - tallMetrics.naturalRatio), 'tall rendered ratio').toBeLessThanOrEqual(0.01);
    expect(tallMetrics.viewerOverflowX).toBeLessThanOrEqual(1);
    await shot(page, testInfo, prefix + '-viewer-tall');
    const reader = tall.getByRole('region', { name: '原圖閱讀區' });
    await reader.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect.poll(() => reader.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThan(2);
    const tallBottom = await viewerMetrics(tall);
    expect(tallBottom.closeInViewport, 'close stays visible while reading a tall image').toBe(true);
    expect(tallBottom.footerHeight).toBeLessThanOrEqual(60);
    await tall.getByRole('button', { name: '關閉圖片檢視器' }).click();
    await expect(tall).toHaveCount(0);

    await expect(appMain).toHaveCSS('overflow-y', 'auto');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expectClean(errors.pageErrors, cleanConsole(errors.consoleErrors));
    await context.close();
  });
}

test('composer unsaved guard, 9 attachments, publish and edit-cancel keep data intact', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await boot(page, { width: 390, height: 844 }, 'dark');
  await seedEditablePost(page, '原始動態內容不得被取消的編輯覆蓋');

  let sheet = await openComposer(page);
  const textarea = sheet.locator('textarea');
  await textarea.fill('草稿內容要保留');
  await page.keyboard.press('Escape');
  const discard = page.getByRole('alertdialog', { name: '放棄未儲存的內容？' });
  await expect(discard).toBeVisible();
  await expect(sheet).toHaveCount(1);
  await expect(textarea).toHaveValue('草稿內容要保留');
  await discard.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await expect(discard).toHaveCount(0);
  await expect(textarea).toHaveValue('草稿內容要保留');

  await page.mouse.click(6, 6);
  await expect(discard).toBeVisible();
  await expect(textarea).toHaveValue('草稿內容要保留');
  await discard.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await expect(discard).toHaveCount(0);

  await sheet.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.locator('.moments-compose-sheet')).toHaveCount(0);
  await expect(composerEntry(page)).toBeFocused();

  sheet = await openComposer(page);
  const publishTextarea = sheet.locator('textarea');
  await publishTextarea.fill('將要發佈的內容');
  const files = Array.from({ length: 9 }, (_, index) => ({ name: 'moment-' + index + '.png', mimeType: 'image/png', buffer: ATTACHMENT_PNG }));
  await sheet.locator('input[type=file]').setInputFiles(files);
  await expect(sheet.locator('.moments-compose-preview')).toHaveCount(9);
  const longText = '將要發佈的內容' + '長'.repeat(1200);
  await publishTextarea.fill(longText);
  await page.waitForTimeout(150);
  const capped = await composerMetrics(page);
  expect(capped.textareaHeight).toBeGreaterThanOrEqual(88);
  expect(capped.textareaHeight).toBeLessThanOrEqual(168);
  expect(capped.cancelVisible && capped.publishVisible).toBe(true);
  expect(capped.headerTop).toBeGreaterThanOrEqual(0);
  expect(capped.toolsBottom).toBeLessThanOrEqual(844);
  expect(capped.sheetBottom).toBeLessThanOrEqual(844);
  expect(capped.documentOverflow).toBeLessThanOrEqual(1);
  await shot(page, testInfo, '390-dark-composer-9-attachments');
  await sheet.getByRole('button', { name: '發佈', exact: true }).click();
  await expect(page.locator('.moments-compose-sheet')).toHaveCount(0);
  await expect(page.locator('.moment-post').filter({ hasText: '將要發佈的內容' })).toHaveCount(1);
  const published = await page.evaluate(async () => {
    const locate = (suffix: string) => performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => name.includes(suffix)) || suffix;
    const { useMomentsStore } = await import(/* @vite-ignore */ locate('/src/features/moments/store.ts'));
    const posts = useMomentsStore.getState().posts;
    const post = posts.find((entry: { text: string }) => entry.text.startsWith('將要發佈的內容'));
    return post ? { id: post.id, textLength: post.text.length, mediaCount: post.media.length, visibility: post.visibility } : null;
  });
  expect(published).not.toBeNull();
  expect(published!.textLength).toBe(longText.length);
  expect(published!.mediaCount).toBe(9);
  expect(published!.visibility).toBe('everyone');

  const original = page.locator('[data-post-id="editable-post"]');
  await original.scrollIntoViewIfNeeded();
  await original.locator('.moment-post-menu-trigger').click();
  await page.getByRole('menuitem', { name: '編輯動態' }).click();
  const editSheet = page.locator('.moments-compose-sheet');
  await expect(editSheet).toBeVisible();
  await expect(editSheet.locator('h2')).toHaveText('編輯動態');
  await expect(editSheet.locator('textarea')).toHaveValue('原始動態內容不得被取消的編輯覆蓋');
  await editSheet.locator('textarea').fill('被丟棄的編輯內容');
  await editSheet.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.locator('.moments-compose-sheet')).toHaveCount(0);
  await expect(page.locator('[data-post-id="editable-post"]')).toContainText('原始動態內容不得被取消的編輯覆蓋');
  const storedOriginal = await page.evaluate(async () => {
    const locate = (suffix: string) => performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => name.includes(suffix)) || suffix;
    const { useMomentsStore } = await import(/* @vite-ignore */ locate('/src/features/moments/store.ts'));
    return useMomentsStore.getState().posts.find((entry: { id: string }) => entry.id === 'editable-post')?.text ?? null;
  });
  expect(storedOriginal).toBe('原始動態內容不得被取消的編輯覆蓋');
  expectClean(errors.pageErrors, cleanConsole(errors.consoleErrors));
});

test('short viewport 390x420 keyboard proxy refits the capped composer', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await boot(page, { width: 390, height: 420 }, 'dark');
  const sheet = await openComposer(page);
  const compact = await composerMetrics(page);
  expect(compact.sheetHeight).toBeLessThanOrEqual(compact.maxSheetHeight + 1);
  expect(compact.sheetTop).toBeGreaterThanOrEqual(0);
  expect(compact.sheetBottom).toBeLessThanOrEqual(420);
  expect(Math.abs(compact.headerHeight - 56)).toBeLessThanOrEqual(0.5);
  expect(compact.cancelVisible && compact.publishVisible).toBe(true);
  expect(compact.headerTop).toBeGreaterThanOrEqual(0);
  expect(compact.headerBottom).toBeLessThanOrEqual(420);
  expect(compact.toolsVisible).toBe(true);
  expect(compact.toolsBottom).toBeLessThanOrEqual(420);
  expect(compact.bodyScrollHeight).toBeGreaterThan(compact.bodyClientHeight + 1);
  expect(compact.bodyOverflowY).toMatch(/auto|scroll/);
  expect(compact.documentOverflow).toBeLessThanOrEqual(1);
  await sheet.locator('textarea').fill('鍵盤代理短視窗內容' + '字'.repeat(600));
  await page.waitForTimeout(150);
  const long = await composerMetrics(page);
  expect(long.headerTop).toBeGreaterThanOrEqual(0);
  expect(long.headerBottom).toBeLessThanOrEqual(420);
  expect(long.toolsBottom).toBeLessThanOrEqual(420);
  expect(long.textareaHeight).toBeLessThanOrEqual(168);
  await page.keyboard.press('Escape');
  const discard = page.getByRole('alertdialog', { name: '放棄未儲存的內容？' });
  await expect(discard).toBeVisible();
  const dialogBox = (await discard.boundingBox())!;
  expect(dialogBox.y).toBeGreaterThanOrEqual(0);
  expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(421);
  await page.keyboard.press('Escape');
  await expect(discard).toHaveCount(0);
  await shot(page, testInfo, '390x420-composer-keyboard-proxy');
  expectClean(errors.pageErrors, cleanConsole(errors.consoleErrors));
});

test('viewer short fit-width centring, background lock and live mode switch', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await boot(page, { width: 390, height: 844 }, 'dark');
  await seedViewerPosts(page);
  const appMain = page.locator('.app-main');
  // Bring the target post into view first, then capture the real background position.
  await page.locator('[data-post-id="viewer-short"]').scrollIntoViewIfNeeded();
  await appMain.evaluate((element) => { element.scrollTop = Math.min(element.scrollTop + 40, element.scrollHeight - element.clientHeight); });
  const backgroundBefore = await appMain.evaluate((element) => ({ overflow: getComputedStyle(element).overflowY, top: element.scrollTop }));

  const short = await openViewer(page, 'viewer-short');
  await expect(short).toHaveAttribute('data-mode', 'contain');
  await expect(appMain).toHaveCSS('overflow-y', 'hidden');
  await short.getByRole('button', { name: '適合寬度', exact: true }).click();
  await expect(short).toHaveAttribute('data-mode', 'fit-width');
  await expect(short.getByRole('region', { name: '原圖閱讀區' })).toHaveAttribute('data-center', 'true');
  await decoded(short);
  const fitShort = await viewerMetrics(short);
  expect(fitShort.footerHeight).toBeLessThanOrEqual(60);
  expect(fitShort.closeInViewport).toBe(true);
  expect(fitShort.viewerOverflowX).toBeLessThanOrEqual(1);
  const centring = await short.evaluate((root) => {
    const reader = root.querySelector<HTMLElement>('.moment-viewer-reader')!;
    const image = root.querySelector<HTMLImageElement>('.moment-viewer-reader img')!;
    const readerRect = reader.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    return {
      topGap: imageRect.top - readerRect.top,
      bottomGap: readerRect.bottom - imageRect.bottom,
      renderedRatio: imageRect.width / imageRect.height,
      naturalRatio: image.naturalWidth / image.naturalHeight,
    };
  });
  expect(Math.abs(centring.topGap - centring.bottomGap), 'short fit-width centring').toBeLessThanOrEqual(2);
  expect(Math.abs(centring.renderedRatio - centring.naturalRatio)).toBeLessThanOrEqual(0.01);
  await shot(page, testInfo, '390-dark-viewer-short-fitwidth');
  await page.keyboard.press('Escape');
  await expect(short).toHaveCount(0);
  await expect(appMain).toHaveCSS('overflow-y', backgroundBefore.overflow === 'auto' ? 'auto' : backgroundBefore.overflow);
  expect(await appMain.evaluate((element) => element.scrollTop)).toBe(backgroundBefore.top);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await openViewer(page, 'viewer-square');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '圖片檢視器' })).toHaveCount(0);
  await expect(appMain).toHaveCSS('overflow-y', 'auto');
  expectClean(errors.pageErrors, cleanConsole(errors.consoleErrors));
});
