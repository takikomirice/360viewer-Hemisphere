const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

test('scene cards use the full photo with a centered translucent name band at its bottom', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/?mode=public&sceneType=360');
  await page.locator('#scene-list-toggle').click();
  const card = page.locator('.scene-item').first();
  await expect(card.locator('.scene-thumbnail')).toHaveClass(/loaded/);
  const geometry = await card.evaluate(n => {
    const photo = n.querySelector('.scene-thumbnail'), label = n.querySelector('.scene-item-name');
    const p = photo.getBoundingClientRect(), l = label.getBoundingClientRect(), c = n.getBoundingClientRect();
    const style = getComputedStyle(label);
    return { photoFraction:p.width/c.width, photoBottom:p.bottom, labelBottom:l.bottom, labelTop:l.top, photoTop:p.top,
      centered:style.textAlign, color:style.color, background:style.backgroundColor };
  });
  expect(geometry.photoFraction).toBeGreaterThan(.95);
  expect(Math.abs(geometry.photoBottom-geometry.labelBottom)).toBeLessThan(2);
  expect(geometry.labelTop).toBeGreaterThan(geometry.photoTop);
  expect(geometry.centered).toBe('center');
  expect(geometry.color).toBe('rgb(255, 255, 255)');
  expect(geometry.background).toMatch(/^rgba\(0, 0, 0, 0\./);
  await card.locator('.scene-item-name').press('Tab');
  await page.locator('.scene-item-name').nth(1).click();
  await expect(page.locator('.scene-item').nth(1)).toHaveClass(/active/);
});

test('mobile editing keeps the card menu above the caption and the card inside the strip', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width:390, height:844 }, isMobile:true, hasTouch:true });
  const page = await context.newPage();
  try {
    await page.goto('http://127.0.0.1:4173/?mode=edit&sceneType=360');
    await expect(page.locator('#loading')).toBeHidden();
    await page.getByRole('button', { name:'編集モードに切り替える', exact:true }).click();
    await page.locator('#scene-list-toggle').click();
    const bounds = await page.locator('.scene-item').first().evaluate(n => {
      const menu=n.querySelector('.scene-menu-button').getBoundingClientRect(), caption=n.querySelector('.scene-item-name').getBoundingClientRect();
      const card=n.getBoundingClientRect(), strip=document.getElementById('scene-sidebar').getBoundingClientRect();
      return { menuBottom:menu.bottom, captionTop:caption.top, cardBottom:card.bottom, stripBottom:strip.bottom, captionHeight:caption.height };
    });
    expect(bounds.menuBottom).toBeLessThanOrEqual(bounds.captionTop);
    expect(bounds.cardBottom).toBeLessThanOrEqual(bounds.stripBottom);
    expect(bounds.captionHeight).toBeGreaterThanOrEqual(44);
  } finally { await context.close(); }
});

test('scene list shows decoded thumbnails with names and restores focus on close and reopen', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/?mode=public&sceneType=360');
  await page.locator('#scene-list-toggle').click();
  const thumb = page.locator('.scene-thumbnail').first();
  await expect(thumb).toHaveClass(/loaded/);
  await expect.poll(() => thumb.evaluate(n => n.naturalWidth)).toBe(320);
  await expect(page.locator('.scene-item-name').first()).toHaveText('中庭パノラマ');
  const toggle = page.locator('#scene-list-toggle');
  await expect(page.locator('.scene-item-name').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(page.locator('#scene-list')).toBeHidden();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.press('Enter');
  await expect(page.locator('.scene-item.active .scene-item-name')).toBeFocused();
  expect(await page.locator('#panorama').boundingBox()).toEqual({ x: 0, y: 0, width: 1200, height: 800 });
});

test('狭い画面での前後移動は同じ順序保存を使い失敗時に表示と内部順を戻す', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?mode=edit&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#mode-toggle').click();
  await page.locator('#scene-list-toggle').click();
  const ids = () => page.evaluate(() => ({
    display: Array.from(document.querySelectorAll('.scene-item'), item => item.dataset.id),
    state: getOrderedSceneImageIds(allImages)
  }));
  const beforeIds = await ids();
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.reorderScenes = { outcome: 'failure', delay: 700 }; });
  await page.locator('.scene-menu-button').first().click();
  await page.getByRole('button', { name: '後ろへ移動' }).click();
  await expect(page.locator('#scene-next')).toBeDisabled();
  expect((await ids()).display).toEqual(beforeIds.display.slice().reverse());
  await expect(page.locator('#scene-next')).toBeEnabled();
  const afterIds = await ids();
  expect(afterIds).toEqual(beforeIds);
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.reorderScenes = { outcome: 'success' }; });
  await page.locator('.scene-menu-button').last().click();
  await page.getByRole('button', { name: '前へ移動' }).press('Enter');
  await expect.poll(() => page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'reorderScenes').length)).toBe(2);
  expect((await ids()).state).toEqual(beforeIds.state.slice().reverse());
});

test('failed thumbnail leaves scene selection usable and another thumbnail can complete', async ({ page }) => {
  await page.goto('/?mode=edit&sceneType=2D');
  await page.evaluate(() => { window.__HARNESS_BEHAVIOR__.prepareSceneThumbnail = { queue: [{ outcome: 'failure' }, { outcome: 'success' }] }; });
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-thumbnail').nth(1)).toHaveClass(/loaded/);
  await expect(page.locator('.scene-thumbnail').first()).not.toHaveClass(/loaded/);
  await page.locator('.scene-item-name').nth(1).click();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('.scene-item').nth(1)).toHaveClass(/active/);
});

test('mobile viewer uses horizontal scrolling without desktop resizing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?mode=public&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('#scene-list')).toHaveCSS('overflow-x', 'auto');
  await expect(page.getByRole('separator')).toHaveCount(0);
  await expect.poll(() => page.locator('#panorama').evaluate(n => Math.round(n.getBoundingClientRect().width))).toBe(390);
});

test('intent prefetch keeps direct delivery on selection without an image GAS call', async ({ page }) => {
  await page.goto('/?mode=public&sceneType=360&imageDelay=10');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#scene-list-toggle').click();
  const next = page.locator('.scene-item-name').nth(1);
  await next.hover();
  await expect.poll(() => page.evaluate(() => window.__HARNESS_IMAGE_REQUESTS__.length)).toBeGreaterThanOrEqual(2);
  await next.click();
  await expect(page.locator('#loading')).toBeHidden();
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length)).toBe(0);
});

test('編集の写真メニューから追加、設定、プロパティ、ホームへ到達できる', async ({ page }) => {
  await page.setViewportSize({ width: 650, height: 320 });
  await page.goto('/?mode=edit&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#mode-toggle').click();
  await page.locator('#scene-list-toggle').click();
  const menu = page.locator('#scene-context-menu');
  const selectAction = async (action, index = 0) => {
    await page.locator('.scene-menu-button').nth(index).press('Enter');
    await menu.locator('[data-action="' + action + '"]').click();
  };
  await selectAction('upload');
  await expect(page.locator('#upload-modal')).toBeVisible();
  await page.evaluate(() => closeUploadModal());
  await selectAction('settings');
  await expect(page.locator('#scene-settings-save-btn')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('.scene-item-name').first()).toBeFocused();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.getImageFileProperties = { response: { success: true, properties: { name: 'test.jpg' } } };
  });
  await selectAction('properties');
  await expect(page.locator('#scene-properties-content')).toContainText('test.jpg');
  await page.keyboard.press('Escape');
  const target = await page.locator('.scene-item').last().getAttribute('data-id');
  await selectAction('set-home', 1);
  await expect.poll(() => page.evaluate(() => homeImageId)).toBe(target);
  expect(await page.evaluate(() => currentFileId)).not.toBe(target);
});

test('タップで360°と2Dのマーカーの外周からも開ける', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    for (const sceneType of ['360', '2D']) {
      await page.goto('/?mode=public&sceneType=' + sceneType);
      await expect(page.locator('#loading')).toBeHidden();
      await page.evaluate(() => {
        const spot = { id: 'test', label: '解説', description: '案内', yaw: is2DMode ? 50 : 0, pitch: is2DMode ? 50 : 0 };
        if (is2DMode) render2DHotspots([spot]);
        else viewer.addHotSpot(createPannellumViewerConfig('', [spot]).hotSpots[0]);
      });
      const r = await page.locator('.hs-marker').boundingBox();
      await page.touchscreen.tap(r.x + r.width / 2 + 20, r.y + r.height / 2);
      await expect(page.locator('#active-info-popup')).toBeVisible();
    }
  } finally { await page.close(); }
});

test('並べ替えハンドルからキーボードで順序変更を選べる', async ({ page }) => {
  await page.goto('/?mode=edit&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#mode-toggle').click();
  await page.locator('#scene-list-toggle').click();
  const handle = page.locator('.scene-drag-handle').first();
  await handle.press('Enter');
  await expect(page.locator('#scene-context-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(handle).toBeFocused();
  await handle.press('Space');
  await page.getByRole('button', { name: '後ろへ移動' }).press('Enter');
  await expect(page.locator('.scene-item').last()).toHaveClass(/active/);
});
