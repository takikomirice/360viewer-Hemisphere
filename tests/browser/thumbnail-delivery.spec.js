const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

const imageResponse = {
  contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160"/>'
};

async function openLargeTour(page, mode) {
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const images = Array.from({ length: 100 }, (_, i) => ({
      id: 'scene-' + i, name: '写真' + i, type: '360', displayOrder: i + 1
    }));
    __HARNESS_BEHAVIOR__.getConfig = { response: { images } };
    __HARNESS_BEHAVIOR__.prepareSceneThumbnail = { delay: 300 };
    window.cardInsertions = 0;
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.matches?.('.scene-item')) window.cardInsertions++;
      }
    }).observe(document.getElementById('scene-list'), { childList: true });
  }));
  await page.goto('/?mode=' + mode + '&delivery=direct&perf=1');
  await expect(page.locator('#loading')).toBeHidden();
}

for (const width of [390, 1360]) test(`100枚を閉じた一覧で一括取得しない ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 810 });
  const thumbnails = [], originals = [];
  let active = 0, peak = 0;
  await page.route('https://lh3.googleusercontent.com/d/**', async route => {
    const [id, size] = route.request().url().split('/').at(-1).split('=');
    if (size === 'w320') {
      thumbnails.push(id);
      peak = Math.max(peak, ++active);
    } else originals.push(id);
    await route.fulfill(imageResponse);
    if (size === 'w320') active--;
  });
  await openLargeTour(page, 'public');
  await expect(page.locator('#scene-list')).toBeHidden();
  await page.waitForTimeout(1000);
  const initial = await page.evaluate(() => ({
    insertions: window.cardInsertions,
    metadata: __HARNESS_CALLS__.filter(c => c.method === 'loadHotspots').length,
    gasImages: __HARNESS_CALLS__.filter(c => /SceneThumbnail$|getImageDataUri/.test(c.method)).length
  }));
  console.log({ width, ...initial, thumbnails: thumbnails.length, originals: originals.length });
  expect.soft(initial.insertions).toBe(100);
  expect(initial.metadata).toBeGreaterThan(0);
  expect(initial.gasImages).toBe(0);
  expect(originals).toEqual(['scene-0']);
  expect(thumbnails).toHaveLength(0);

  await page.locator('#scene-list-toggle').click();
  for (const position of [0, 0.5, 1]) {
    const before = position === 0 ? 0 : thumbnails.length;
    const visible = await page.locator('#scene-list').evaluate((list, fraction) => {
      list.scrollLeft = (list.scrollWidth - list.clientWidth) * fraction;
      const bounds = list.getBoundingClientRect();
      return Array.from(list.children).filter(card => {
        const rect = card.getBoundingClientRect();
        return rect.right > bounds.left && rect.left < bounds.right;
      }).map(card => card.dataset.id);
    }, position);
    await page.waitForFunction(ids => ids.every(id => {
      const img = document.querySelector('[data-id="' + id + '"] .scene-thumbnail');
      return img.naturalWidth > 0;
    }), visible);
    await page.waitForTimeout(100);
    const first = Number(visible[0].split('-')[1]);
    const allowed = ['scene-' + (first - 1), ...visible, 'scene-' + (first + visible.length)];
    const requested = thumbnails.slice(before);
    console.log({ width, position, visible: visible.length, requested: requested.length, peak });
    expect(requested).toEqual(expect.arrayContaining(visible));
    expect(requested.filter(id => !allowed.includes(id))).toEqual([]);
    expect(new Set(requested).size).toBe(requested.length);
  }
  expect(peak).toBeLessThanOrEqual(2);
  await expect(page.locator('.scene-thumbnail').last()).toBeVisible();
  expect(originals).toEqual(['scene-0']);
});

test('閉じた編集一覧は新しい生成を止め、再表示で末尾の写真を優先する', async ({ page }) => {
  await page.route('https://lh3.googleusercontent.com/d/**', route => route.fulfill(imageResponse));
  await openLargeTour(page, 'edit');
  const prepared = () => page.evaluate(() => __HARNESS_CALLS__
    .filter(c => c.method === 'prepareSceneThumbnail').map(c => c.args[0]));
  await page.locator('#scene-list-toggle').click();
  await expect.poll(prepared).toHaveLength(2);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  expect(await prepared()).toHaveLength(2);
  await page.locator('#scene-list-toggle').click();
  await page.locator('#scene-list').evaluate(list => { list.scrollLeft = list.scrollWidth; });
  await expect(page.locator('.scene-thumbnail').last()).toHaveClass(/loaded/);
  const calls = await prepared();
  expect(calls.every(c => c.__editToken === 'playwright-edit-token')).toBe(true);
  expect(calls.some(c => c.fileId === 'scene-99')).toBe(true);
  expect(calls.length).toBeLessThan(20);
});

test('子フォルダの自動フォーカスで原画像を読まず、再訪時に縮小画像を再利用する', async ({ page }) => {
  await page.goto('/?mode=public&delivery=base64&thumbnailDelivery=gas');
  await expect(page.locator('#loading')).toBeHidden();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [
      { id: 'child', name: '別館の写真', type: '360', displayOrder: 1 },
      { id: 'second', name: '次の写真', type: '360', displayOrder: 2 }
    ] } };
  });
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await page.locator('.scene-folder-item').click();
    await expect(page.locator('.scene-item-name').first()).toBeFocused();
    await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(2);
    if (!i) {
      await page.locator('#sidebar-back-btn').click();
      await expect(page.locator('.scene-folder-item')).toBeVisible();
      await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(2);
    }
  }
  await page.waitForTimeout(300);
  const reads = () => page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').map(c => c.args[0]));
  expect(await reads()).toEqual(['fixture-scene-360']);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getSceneThumbnail').length)).toBe(4);
  await page.keyboard.press('Tab');
  await expect(page.locator('.scene-item-name').last()).toBeFocused();
  await expect.poll(reads).toEqual(['fixture-scene-360', 'second']);
});

test('再訪時に直リンクが失敗しても同時2件以内でGASへ切り替える', async ({ page }) => {
  let revisit = false, active = 0, peak = 0, failures = 0;
  await page.route('https://lh3.googleusercontent.com/d/*=w320', async route => {
    if (!revisit) return route.fulfill(imageResponse);
    failures++;
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 100));
    active--;
    await route.abort();
  });
  await page.goto('/?mode=public');
  await expect(page.locator('#loading')).toBeHidden();
  await page.evaluate(() => {
    const images = Array.from({ length: 5 }, (_, i) => ({ id: 'child-' + i, name: '別館' + i, type: '360' }));
    __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images } };
  });
  await page.locator('#scene-list-toggle').click();
  await page.locator('.scene-folder-item').click();
  await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(5);
  await page.locator('#sidebar-back-btn').click();
  await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(2);
  revisit = true;
  await page.locator('.scene-folder-item').click();
  await expect.poll(() => failures).toBe(5);
  expect.soft(peak).toBeLessThanOrEqual(2);
  await expect(page.locator('.scene-thumbnail.loaded[src^="data:image/jpeg"]')).toHaveCount(5);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getSceneThumbnail').length)).toBe(5);
});

test('手動更新中の旧画像を再利用せず、取得失敗後も名前で移動できる', async ({ page }) => {
  await page.goto('/?mode=public&thumbnailDelivery=gas');
  await expect(page.locator('#loading')).toBeHidden();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.getSceneThumbnail = { queue: [
      { delay: 300 }, { delay: 300 }, { outcome: 'failure' }, { outcome: 'failure' }
    ] };
    __HARNESS_BEHAVIOR__.getConfig = { delay: 600 };
  });
  await page.locator('#scene-list-toggle').click();
  await page.waitForFunction(() => __HARNESS_CALLS__.filter(c => c.method === 'getSceneThumbnail').length === 2);
  await page.locator('#scene-refresh-btn').click();
  await expect(page.locator('#scene-refresh-btn')).toBeEnabled();
  await page.waitForFunction(() => __HARNESS_CALLS__.filter(c => c.method === 'getSceneThumbnail' && c.completedAt).length === 4,
    undefined, { timeout: 2500 });
  await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(0);
  await page.getByRole('button', { name: '避難経路図', exact: true }).click();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#scene-place')).toHaveText('避難経路図');
});

test('focusing a visited direct scene never switches its revisit to a pending Base64 request', async ({ page }) => {
  await page.goto('/?mode=public&sceneType=360&perf=1&imageDelay=10&base64Delay=5000');
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#scene-list-toggle').click();
  await page.getByRole('button', { name: '避難経路図', exact: true }).click();
  await expect(page.locator('#loading')).toBeHidden();
  await page.evaluate(() => { window.__HARNESS_IMAGE_BEHAVIOR__ = { delay: 1500 }; });
  await page.locator('#scene-list-toggle').click();
  await page.getByRole('button', { name: '中庭パノラマ', exact: true }).hover();
  await expect.poll(() => page.evaluate(() => scenePrefetchActive)).toBe(true);
  await page.getByRole('button', { name: '中庭パノラマ', exact: true }).click();
  await expect(page.locator('#loading')).toBeHidden();
  const state = await page.evaluate(() => ({
    calls: window.__HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length,
    record: window.__SCENE_PERF_RECORDS__.at(-1)
  }));
  expect(state.calls).toBe(0);
  expect(state.record.marks.imagePreloadComplete).toBeDefined();
  expect(state.record.marks.imagePreparationComplete).toBeUndefined();
});

for (const setting of ['direct', 'default']) test(`public thumbnails use small direct images without thumbnail GAS calls (${setting})`, async ({ page }) => {
  await page.route('https://lh3.googleusercontent.com/d/*=w320', route => route.fulfill({
    contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160"><rect width="320" height="160" fill="teal"/></svg>'
  }));
  await page.goto('/?mode=public&sceneType=360' + (setting === 'default' ? '' : '&thumbnailDelivery=direct'));
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(2);
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter(c => /SceneThumbnail$/.test(c.method)).length)).toBe(0);
  expect(await page.locator('.scene-thumbnail').first().evaluate(n => n.naturalWidth)).toBe(320);
  await expect(page.locator('.scene-thumbnail').first()).toHaveAttribute('crossorigin', 'anonymous');
});

test('inaccessible direct thumbnails fall back while scene and metadata caches remain usable', async ({ page }) => {
  await page.route('https://lh3.googleusercontent.com/d/*=w320', route => route.abort());
  await page.goto('/?mode=public&sceneType=360&perf=1&thumbnailDelivery=direct');
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-thumbnail.loaded')).toHaveCount(2);
  expect(await page.locator('.scene-thumbnail').first().getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/);
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter(c => c.method === 'getSceneThumbnail').length)).toBe(2);
  await page.getByRole('button', { name: '避難経路図', exact: true }).click();
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#scene-list-toggle').click();
  await page.getByRole('button', { name: '中庭パノラマ', exact: true }).click();
  await expect(page.locator('#loading')).toBeHidden();
  expect(await page.evaluate(() => window.__SCENE_PERF_RECORDS__.at(-1).hotspotSource)).toBe('cache');
  expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
});
