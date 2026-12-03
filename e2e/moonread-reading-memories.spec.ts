import { expect, test, type Page } from "@playwright/test";

const BOOK = {
  id: "book-1",
  title: "潮聲與月光",
  author: "林潮",
  description: "",
  format: "txt",
  sourceAssetId: "source-1",
  assetId: "source-1",
  fileName: "tide.txt",
  wordCount: 12000,
  importedAt: Date.now() - 1000,
  lastOpenedAt: Date.now(),
  progress: 0.42,
  tags: [],
  libraryState: "active",
};
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP8z8AARMAgYKSAAAMAAgAB4iG8MwAAAABJRU5ErkJggg==",
  "base64",
);

async function seed(page: Page) {
  await page.addInitScript((book) => {
    sessionStorage.setItem("lunartide_session", "true");
    sessionStorage.setItem("lunartide_auth_unlocked", "true");
    localStorage.setItem("lunartide_update_seen_version_v1", "2026.07.26");
    localStorage.setItem(
      "lunartide_data",
      JSON.stringify({
        state: {
          auth: {
            authEnabled: false,
            username: "",
            passwordHash: "",
            isUnlocked: false,
          },
          profile: {
            displayName: "閱讀者",
            avatarInitial: "讀",
            avatarColor: "user",
          },
          memoryEntries: [],
          activityLogs: [],
          subscriptions: [],
          agentTools: [],
          chatContacts: [],
          providers: [],
          conversations: [],
          messages: [],
          aiPrompting: { worldBookEntries: [] },
        },
        version: 0,
      }),
    );
    localStorage.setItem(
      "lunartide-moonread-v1",
      JSON.stringify({
        state: {
          books: [book],
          annotations: [],
          sessions: {},
          sessionHistory: {},
        },
        version: 0,
      }),
    );
    if (!sessionStorage.getItem("__rm_seeded")) {
      localStorage.removeItem("lunartide-reading-memories-v1");
      sessionStorage.setItem("__rm_seeded", "1");
    }
  }, BOOK);
}
async function ready(page: Page) {
  await expect(page.locator("#pre-splash")).toHaveCount(0, { timeout: 10000 });
  await expect(page.getByTestId("app-shell-ready")).toBeVisible();
  const close = page.locator(
    '[aria-label="关闭更新公告"], [aria-label="關閉更新公告"]',
  );
  if (await close.count()) await close.first().click();
}

test("Reading Memories editorial board transform, history and responsive acceptance", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.addInitScript(() =>
    window.addEventListener("unhandledrejection", () => {
      (window as typeof window & { __rmUnhandled?: number }).__rmUnhandled =
        ((window as typeof window & { __rmUnhandled?: number }).__rmUnhandled ||
          0) + 1;
    }),
  );
  await seed(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/moonread");
  await ready(page);
  await expect(
    page.getByRole("button", { name: "共讀足跡" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /匯入書籍/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "匯入漫畫（CBZ / ZIP）" })).toBeVisible();
  await page.getByRole("button", { name: "共讀足跡" }).click();
  await expect(page.getByTestId("reading-memories-index")).toBeVisible();
  await page.getByRole("button", { name: "建立共讀足跡" }).click();
  await expect(page.getByTestId("reading-memory-board-page")).toBeVisible();
  const boardUrl = page.url();
  await page.getByRole("button", { name: "＋ 閱讀紀錄" }).click();
  await expect(page.getByLabel("從書架選書")).toHaveValue("book-1");
  await page.getByLabel("短評").fill("像潮水一樣，讀完仍在心裡回響。");
  await page.getByLabel("閱讀章節").fill("第一章 · 月下潮聲");
  await page.getByLabel("心情標籤").selectOption("被照亮");
  await page.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(page.getByText("潮聲與月光")).toBeVisible();
  await expect(page.getByText("林潮")).toBeVisible();
  const fileInput = page.locator('input[type=file][accept*="image/png"]');
  await fileInput.setInputFiles({
    name: "memory.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  const image = page.locator(".rm-decoration").first();
  await expect(image).toBeVisible();
  const before = await image.evaluate((el) => ({
    left: parseFloat((el as HTMLElement).style.left),
    top: parseFloat((el as HTMLElement).style.top),
    width: parseFloat((el as HTMLElement).style.width),
    height: parseFloat((el as HTMLElement).style.height),
  }));
  const box = await image.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    box!.x + box!.width / 2 + 90,
    box!.y + box!.height / 2 + 55,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect
    .poll(async () =>
      image.evaluate((el) => parseFloat((el as HTMLElement).style.left)),
    )
    .toBeGreaterThan(before.left);
  await page.getByLabel("圖片寬度").fill("360");
  await expect
    .poll(async () =>
      image.evaluate((el) => parseFloat((el as HTMLElement).style.width)),
    )
    .toBe(360);
  await page.getByRole("button", { name: "撤銷" }).click();
  await page.getByRole("button", { name: "重做" }).click();
  await page.getByLabel("圖片旋轉角度").fill("24");
  await expect(image).toHaveCSS("transform", /matrix/);
  await page.getByLabel("圖片透明度").fill("0.55");
  await expect(image).toHaveCSS("opacity", "0.55");
  await page.locator(".rm-inspector").getByRole("button", { name: "水平翻轉" }).click();
  await page.locator(".rm-inspector").getByRole("button", { name: "垂直翻轉" }).click();
  await page.locator(".rm-inspector").getByRole("button", { name: "置底" }).click();
  await expect(page.locator(".rm-workspace")).toHaveCSS("border-radius", "28px");
  await expect(page.locator(".rm-canvas-scale-wrap")).toHaveCSS("border-radius", "24px");
  await page.evaluate(() => { document.body.style.backgroundImage = 'linear-gradient(125deg,#ff006e,#7b2cff 45%,#00f5d4)'; document.body.style.backgroundAttachment = 'fixed'; });
  await page.screenshot({ path: "test-results/reading-memories-desktop-inspector-wallpaper.png", fullPage: false });
  await fileInput.setInputFiles({
    name: "memory-2.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(page.locator(".rm-decoration")).toHaveCount(2);
  await page.getByRole("button", { name: "下移" }).click();
  const selected = page.locator(".rm-decoration.is-selected");
  await page.getByRole("button", { name: "鎖定" }).click();
  const lockedBefore = await selected.evaluate(
    (el) => (el as HTMLElement).style.left,
  );
  const lockedBox = await selected.boundingBox();
  await page.mouse.move(lockedBox!.x + 20, lockedBox!.y + 20);
  await page.mouse.down();
  await page.mouse.move(lockedBox!.x + 100, lockedBox!.y + 80);
  await page.mouse.up();
  expect(await selected.evaluate((el) => (el as HTMLElement).style.left)).toBe(
    lockedBefore,
  );
  await page.reload();
  await ready(page);
  await expect(page.locator(".rm-decoration")).toHaveCount(2);
  await expect(page.locator(".rm-decoration.is-locked")).toHaveCount(1);
  await expect(page.locator('.rm-decoration[style*="opacity: 0.55"]')).toHaveCount(1);
  await page.getByLabel("顯示模式").selectOption("preview");
  await expect(page.locator(".rm-transform-handle")).toHaveCount(0);
  await page.screenshot({
    path: "test-results/reading-memories-desktop-preview.png",
    fullPage: false,
  });
  await page.getByRole("button", { name: "退出預覽" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await ready(page);
  await expect(page.getByTestId("reading-memory-board-page")).toBeVisible();
  await expect(page.locator(".rm-mobile-bar")).toBeVisible();
  await page.locator(".rm-decoration").first().click();
  await page.getByRole("button", { name: "屬性" }).click();
  await expect(page.locator(".rm-inspector.is-open")).toBeVisible();
  await page.screenshot({ path: "test-results/reading-memories-390-inspector.png", fullPage: false });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await page.screenshot({
    path: "test-results/reading-memories-390-edit.png",
    fullPage: false,
  });
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await page.screenshot({
    path: "test-results/reading-memories-390-dark.png",
    fullPage: false,
  });
  await page.goto("/moonread/book/book-1");
  await ready(page);
  await expect(
    page
      .getByRole("navigation", { name: "書籍功能" })
      .getByRole("button", { name: "共讀足跡" }),
  ).toBeVisible();
  expect(page.url()).not.toBe(boardUrl);
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __rmUnhandled?: number }).__rmUnhandled ||
        0,
    ),
  ).toBe(0);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
