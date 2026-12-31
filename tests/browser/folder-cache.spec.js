const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

async function openFolders(page, mode = 'public') {
  await page.goto(`/?mode=${mode}&sceneType=360`);
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('.scene-folder-item')).toBeVisible();
}

async function waitForFolderCalls(page, count) {
  await page.waitForFunction(n => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder' && c.completedAt).length >= n, count);
}

test('子フォルダを二度押しても履歴は一段', async ({ page }) => {
  await openFolders(page);
  const pendingDepth = await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { delay: 100 };
    const folder = document.querySelector('.scene-folder-item');
    folder.click();
    folder.click();
    return folderStack.length;
  });
  await waitForFolderCalls(page, 1);
  const [calls, depth] = await page.evaluate(() => [
    __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder').length, folderStack.length
  ]);
  expect([calls, depth]).toEqual([1, 1]);
  expect(pendingDepth).toBe(0);
  await page.locator('#sidebar-back-btn').click();
  await expect(page.locator('.scene-folder-item')).toBeVisible();
});

test('ルート画像を含まない二階層下からホームでルート一覧と写真を復元する', async ({ page }) => {
  await openFolders(page);
  const rootHomeId = await page.evaluate(() => {
    const scene = { ...allImages.find(img => img.type === '2D'), id: 'child-map', parentFolderId: 'floor', isRootScene: false };
    __HARNESS_BEHAVIOR__.navigateToFolder = { queue: [
      { response: { images: [{ id: 'floor', type: 'folder', name: '二階' }] } },
      { response: { images: [scene] } }
    ] };
    return currentFileId;
  });
  await page.getByRole('button', { name: '別館' }).click();
  await page.getByRole('button', { name: '二階' }).click();
  await page.locator('[data-id="child-map"] .scene-item-name').click();
  await page.waitForFunction(() => currentFileId === 'child-map' && !isSwitching);
  expect(await page.evaluate(() => folderStack.length)).toBe(2);
  await page.locator('#btn-home').click();
  expect(await page.evaluate(() => [currentFileId, folderStack.length])).toEqual([rootHomeId, 0]);
  await expect(page.locator('.scene-item.active')).toHaveAttribute('data-id', rootHomeId);
  await expect(page.locator('#sidebar-back-btn')).toBeHidden();
  await expect(page.getByRole('button', { name: '別館' })).toBeVisible();
});

test('子フォルダの取得中は戻る・更新・写真選択・並べ替えを受け付けない', async ({ page }) => {
  await openFolders(page, 'edit');
  await page.locator('#mode-toggle').click();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [
      { id: 'floor', type: 'folder', name: '二階' }, ...allImages.filter(img => img.type !== 'folder')
    ] } };
  });
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 1);
  const state = await page.evaluate(() => {
    const before = __HARNESS_CALLS__.length;
    __HARNESS_BEHAVIOR__.navigateToFolder = { delay: 100, response: { images: [] } };
    document.querySelector('.scene-folder-item').click();
    goBackFolder();
    refreshSceneList();
    document.querySelectorAll('.scene-item-name')[1].click();
    document.querySelector('.scene-drag-handle').dispatchEvent(new DragEvent('dragstart', { cancelable: true }));
    return [getCurrentFolderId(), currentFileId, sceneReorderState.draggedId,
      __HARNESS_CALLS__.slice(before).filter(c => c.method === 'getConfig').length];
  });
  expect(state).toEqual(['fixture-subfolder', 'fixture-scene-360', '', 0]);
  await waitForFolderCalls(page, 2);
  expect(await page.evaluate(() => [getCurrentFolderId(), folderStack.length])).toEqual(['floor', 2]);
  await page.locator('#sidebar-back-btn').click();
  await expect(page.getByRole('button', { name: '二階' })).toBeVisible();
});

test('一覧更新中に子フォルダを開いても更新後のルートが残る', async ({ page }) => {
  await openFolders(page);
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.getConfig = { delay: 100 };
    refreshSceneList();
    document.querySelector('.scene-folder-item').click();
  });
  await page.waitForFunction(() => !isRefreshingSceneList);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder'))).toHaveLength(0);
  await expect(page.locator('.scene-folder-item')).toBeVisible();
});

for (const outcome of ['success', 'failure']) test(`ホーム後に遅れて届く子フォルダの応答を無視する (${outcome})`, async ({ page }) => {
  await openFolders(page);
  await page.evaluate(outcome => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { queue: [
      { delay: 150, outcome, response: { images: [{ id: 'old', type: 'folder', name: '旧一覧' }] } },
      { response: { images: [{ id: 'new', type: 'folder', name: '新一覧' }] } }
    ] };
    document.querySelector('.scene-folder-item').click();
    goHome();
    document.querySelector('.scene-folder-item').click();
  }, outcome);
  await waitForFolderCalls(page, 2);
  expect(await page.evaluate(() => [allImages[0].id, folderStack.length])).toEqual(['new', 1]);
  await expect(page.locator('.scene-folder-item')).toHaveText('新一覧');
  expect(await page.locator('#toast').evaluate(el => el.classList.contains('error'))).toBe(false);
  await page.locator('#sidebar-back-btn').click();
  expect(await page.evaluate(() => getCurrentFolderId())).toBe('fixture-root-folder');
});

test('入力中のホーム操作で子フォルダの履歴やフォームを破棄しない', async ({ page }) => {
  await openFolders(page, 'edit');
  await page.locator('#mode-toggle').click();
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 1);
  const result = await page.evaluate(() => {
    pendingPitch = 10;
    pendingYaw = 20;
    openPopup(220, 180);
    goHome();
    return [isHotspotFormSessionActive(), folderStack.length, getCurrentFolderId()];
  });
  expect(result).toEqual([true, 1, 'fixture-subfolder']);
});

test('子フォルダの取得中にフォームを開いても一覧が変わらず、取消後は更新できる', async ({ page }) => {
  await openFolders(page, 'edit');
  await page.locator('#mode-toggle').click();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { delay: 100 };
    document.querySelector('.scene-folder-item').click();
    pendingPitch = 10;
    pendingYaw = 20;
    openPopup(220, 180);
  });
  await waitForFolderCalls(page, 1);
  const state = await page.evaluate(() => {
    const refresh = document.querySelector('#scene-refresh-btn');
    const locked = refresh.disabled;
    closePopup();
    return [folderStack.length, locked, refresh.disabled];
  });
  expect(state).toEqual([0, true, false]);
});

for (const outcome of ['failure', 'error']) test(`failed folder refresh (${outcome}) retries fresh data and only successful refresh enables reuse`, async ({ page }) => {
  await openFolders(page);
  await page.getByRole('button', { name: 'シーン一覧を更新', exact: true }).click();
  await page.waitForFunction(() => !isRefreshingSceneList);
  await page.evaluate(outcome => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { queue: [{ outcome }, { outcome: 'success' }] };
    openSubfolder(allImages.find(item => item.type === 'folder'));
  }, outcome);
  await waitForFolderCalls(page, 1);
  expect(await page.evaluate(() => folderStack.length)).toBe(0);
  await expect(page.locator('#scene-refresh-btn')).toBeEnabled();
  await page.evaluate(() => openSubfolder(allImages.find(item => item.type === 'folder')));
  await waitForFolderCalls(page, 2);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder').map(c => c.args[1]))).toEqual([true, true]);
  await page.evaluate(() => { goBackFolder(); openSubfolder(allImages.find(item => item.type === 'folder')); });
  await waitForFolderCalls(page, 3);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder')[2].args[1])).toBe(false);
});

for (const mode of ['public', 'edit']) test(`folder navigation ${mode} uses cache and honors explicit refresh`, async ({ page }) => {
  await openFolders(page, mode);
  await page.evaluate(() => openSubfolder(allImages.find(item => item.type === 'folder')));
  await waitForFolderCalls(page, 1);
  expect(await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'navigateToFolder').args[1])).toBe(mode === 'edit');
  await page.getByRole('button', { name: 'シーン一覧を更新', exact: true }).click();
  await expect.poll(() => page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getConfig' && c.args[1] === true).length)).toBeGreaterThan(0);
  await page.waitForFunction(() => !isRefreshingSceneList);
  await page.evaluate(() => openSubfolder(allImages.find(item => item.type === 'folder')));
  await waitForFolderCalls(page, 2);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder')[1].args[1])).toBe(true);
  await page.evaluate(() => { goBackFolder(); openSubfolder(allImages.find(item => item.type === 'folder')); });
  await waitForFolderCalls(page, 3);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder')[2].args[1])).toBe(mode === 'edit');
});
