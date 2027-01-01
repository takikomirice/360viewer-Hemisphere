const { openJapaneseTour } = require('./language');
const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

async function openFolders(page, mode = 'public') {
  await openJapaneseTour(page, `/?mode=${mode}&sceneType=360`);
  await expect(page.locator('#loading')).toBeHidden();
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-folder-item')).toBeVisible();
}

async function waitForFolderCalls(page, count) {
  await page.waitForFunction(n => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder' && c.completedAt).length >= n, count);
}

async function addJump(page, targetId) {
  await page.evaluate(jumpSceneId => {
    const center = is2DMode ? 50 : 0;
    addSpotToViewer({ fileId: currentFileId, jumpSceneId, pitch: center, yaw: center }, 'jump');
  }, targetId);
  return page.locator('.hs-marker-jump');
}

test('子フォルダを閲覧しても表示中の360°写真から元の一覧の案内図へジャンプできる', async ({ page }) => {
  await openFolders(page);
  const marker = await addJump(page, 'fixture-scene-2d');
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [] } };
  });
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 1);
  await marker.hover();
  const tooltip = await page.locator('.jump-hover-tooltip').textContent();
  await marker.click();
  expect(await page.evaluate(() => [currentFileId, folderStack.length, getSceneImageById(currentFileId)]))
    .toEqual(['fixture-scene-2d', 1, null]);
  expect(tooltip).toContain('避難経路図');
  await page.waitForFunction(() => is2DMode && !isSwitching);
  await expect(page.locator('#scene-prev')).toBeDisabled();
  await expect(page.locator('#scene-next')).toBeDisabled();
  await page.locator('#btn-home').click();
  expect(await page.evaluate(() => [currentFileId, folderStack.length])).toEqual(['fixture-scene-360', 0]);
});

async function openChildMap(page, mode = 'public') {
  await openFolders(page, mode);
  await page.evaluate(() => {
    const images = allImages.filter(img => img.type !== 'folder').map(img => ({
      ...img, id: 'child-' + img.type, isRootScene: false, isHome: false, parentFolderId: 'fixture-subfolder'
    }));
    __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images } };
  });
  await page.locator('.scene-folder-item').click();
  await page.locator('[data-id="child-2D"] .scene-item-name').click();
  await page.waitForFunction(() => is2DMode && !isSwitching);
}

test('親一覧に戻った後も子の2D案内図から同じ子の写真にジャンプできる', async ({ page }) => {
  await openChildMap(page);
  const marker = await addJump(page, 'child-360');
  await page.locator('#scene-list-toggle').click();
  await page.locator('#sidebar-back-btn').click();
  await marker.click();
  expect(await page.evaluate(() => [currentFileId, folderStack.length, getSceneImageById(currentFileId)]))
    .toEqual(['child-360', 0, null]);
  await page.waitForFunction(() => !is2DMode && !isSwitching);
  await expect(page.locator('#scene-prev')).toBeDisabled();
  await expect(page.locator('#scene-next')).toBeDisabled();
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder'))).toHaveLength(1);
});

test('子の案内図で親一覧から保存した移動先を子一覧のプレビューでも開ける', async ({ page }) => {
  await openChildMap(page, 'edit');
  await page.locator('#mode-toggle').click();
  await page.locator('#scene-list-toggle').click();
  await page.locator('#sidebar-back-btn').click();
  await page.locator('#edit-banner').press('Enter');
  await page.locator('#hs-jump-type').click();
  await page.locator('#input-jump-scene').selectOption('fixture-scene-360');
  await page.locator('#btn-save').click();
  await expect(page.locator('#hotspot-popup')).toBeHidden();
  const saved = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'saveHotspot').args[0]);
  expect(saved).toMatchObject({ fileId: 'child-2D', jumpSceneId: 'fixture-scene-360' });
  await page.locator('#mode-toggle').click();
  await page.locator('#scene-list-toggle').click();
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 2);
  await page.locator('.hs-marker-jump').click();
  expect(await page.evaluate(() => [currentFileId, folderStack.length])).toEqual(['fixture-scene-360', 1]);
});

test('二階層下から取得済みの親とルートへ再ジャンプし、一覧を変えずに画質を切り替える', async ({ page }) => {
  await openFolders(page);
  await page.evaluate(() => {
    const parent = { ...getSceneImageById('fixture-scene-360'), id: 'parent', name: '別館入口.jpg',
      isHome: false, isRootScene: false, parentFolderId: 'fixture-subfolder' };
    const child = { ...getSceneImageById('fixture-scene-2d'), id: 'child', isRootScene: false, parentFolderId: 'floor' };
    __HARNESS_BEHAVIOR__.navigateToFolder = { queue: [
      { response: { images: [parent, { id: 'floor', name: '二階', type: 'folder' }] } },
      { response: { images: [child] } }
    ] };
  });
  await page.locator('.scene-folder-item').click();
  await page.getByRole('button', { name: '二階' }).click();
  await page.locator('[data-id="child"] .scene-item-name').click();
  await page.waitForFunction(() => is2DMode && !isSwitching);
  const marker = await addJump(page, 'parent');
  await marker.hover();
  const tooltip = await page.locator('.jump-hover-tooltip').textContent();
  await marker.click();
  expect(await page.evaluate(() => currentFileId)).toBe('parent');
  expect(tooltip).toContain('別館入口');
  await page.waitForFunction(() => !isSwitching);
  const rootMarker = await addJump(page, 'fixture-scene-2d');
  await rootMarker.click();
  expect(await page.evaluate(() => currentFileId)).toBe('fixture-scene-2d');
  await page.waitForFunction(() => !isSwitching);
  const before = await page.evaluate(() => sceneLoadGeneration);
  await page.locator('#quality-toggle-btn').click();
  await page.waitForFunction(() => !isSwitching);
  expect(await page.evaluate(() => [sceneLoadGeneration, imageQualityMode, currentFileId, getCurrentFolderId(), folderStack.length]))
    .toEqual([before + 1, 'high', 'fixture-scene-2d', 'floor', 2]);
  await expect(page.locator('#scene-prev')).toBeDisabled();
  await expect(page.locator('#scene-next')).toBeDisabled();
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder'))).toHaveLength(2);
  await page.locator('#btn-home').click();
  expect(await page.evaluate(() => [currentFileId, folderStack.length])).toEqual(['fixture-scene-360', 0]);
});

test('親一覧に戻った後の画質変更と一括取込が表示中の子の写真に反映される', async ({ page }) => {
  await openChildMap(page, 'edit');
  await page.locator('#mode-toggle').click();
  await page.locator('#scene-list-toggle').click();
  await page.locator('#sidebar-back-btn').click();
  await expect(page.locator('.scene-folder-item')).toBeVisible();
  const before = await page.evaluate(() => sceneLoadGeneration);
  await page.locator('#quality-toggle-btn').click();
  await page.waitForFunction(() => !isSwitching);
  expect.soft(await page.evaluate(() => [sceneLoadGeneration, currentFileId, imageQualityMode]))
    .toEqual([before + 1, 'child-2D', 'high']);
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.bulkImportStudentSheet = { response: { success: true, count: 1 } };
    __HARNESS_BEHAVIOR__.loadHotspots = { response: { hotspots: [
      { id: 'imported', fileId: currentFileId, label: '取込分', pitch: 20, yaw: 30 }
    ] } };
    document.querySelector('[data-action="import-student-data"]').click();
  });
  await expect(page.locator('[data-hotspot-id="imported"]')).toBeVisible();
  expect(await page.evaluate(() => [folderStack.length, currentFileId])).toEqual([0, 'child-2D']);
});

test('開いた一覧で初めて取得したジャンプ先も引き続き選べる', async ({ page }) => {
  await openFolders(page);
  const marker = await addJump(page, 'child-map');
  await page.evaluate(() => {
    const scene = { ...getSceneImageById('fixture-scene-2d'), id: 'child-map', isRootScene: false, parentFolderId: 'fixture-subfolder' };
    __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [scene] } };
  });
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 1);
  await marker.click();
  expect(await page.evaluate(() => [currentFileId, folderStack.length])).toEqual(['child-map', 1]);
});

test('一覧更新で消えたジャンプ先を保存済みの一覧から開かない', async ({ page }) => {
  await openFolders(page);
  const marker = await addJump(page, 'fixture-scene-2d');
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.getConfig = { response: { images: allImages.filter(img => img.id !== 'fixture-scene-2d') } };
    __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [] } };
  });
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 1);
  await page.locator('#scene-refresh-btn').click();
  await page.waitForFunction(() => !isRefreshingSceneList && !folderStack.length);
  await marker.click();
  await expect(page.locator('#toast-msg')).toHaveText('ジャンプ先のシーンが見つかりません。');
  expect(await page.evaluate(() => currentFileId)).toBe('fixture-scene-360');
});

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
  await page.locator('#scene-list-toggle').click();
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
      { delay: 800, outcome, response: { images: [{ id: 'old', type: 'folder', name: '旧一覧' }] } },
      { response: { images: [{ id: 'new', type: 'folder', name: '新一覧' }] } }
    ] };
    document.querySelector('.scene-folder-item').click();
    goHome();
  }, outcome);
  await page.waitForFunction(() => !isSwitching);
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 2);
  const [oldCall, newCall] = await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder'));
  expect(newCall.completedAt).toBeLessThan(oldCall.completedAt);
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

for (const [location, outcome] of [
  ['ルート', 'success'], ['子フォルダ', 'success'], ['ルート', 'failure'], ['ルート', 'error']
]) test(`一覧更新中に開いたフォームの入力・写真・更新ボタンを保護する (${location}, ${outcome})`, async ({ page }) => {
  await openFolders(page, 'edit');
  await page.locator('#mode-toggle').click();
  const child = location === '子フォルダ';
  if (child) {
    await page.evaluate(() => {
      const scene = { ...allImages.find(img => img.type === '2D'), id: 'child-map', parentFolderId: 'fixture-subfolder', isRootScene: false };
      __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [scene] } };
    });
    await page.locator('.scene-folder-item').click();
    await page.locator('[data-id="child-map"] .scene-item-name').click();
    await page.waitForFunction(() => currentFileId === 'child-map' && !isSwitching);
  }
  const before = await page.evaluate(outcome => {
    __HARNESS_BEHAVIOR__.getConfig = { delay: 100, outcome };
    const before = __HARNESS_CALLS__.length;
    refreshSceneList();
    pendingPitch = 10;
    pendingYaw = 20;
    openPopup(220, 180);
    document.querySelector('#input-label').value = '未保存';
    return before;
  }, outcome);
  await page.waitForFunction(start => __HARNESS_CALLS__.slice(start).some(c => c.method === 'getConfig' && c.completedAt), before);
  const state = await page.evaluate(() => {
    const button = document.querySelector('#scene-refresh-btn');
    const result = {
      active: isHotspotFormSessionActive(), label: document.querySelector('#input-label').value,
      scene: currentFileId, depth: folderStack.length, locked: button.disabled,
      cardLocked: document.querySelector('.scene-item').getAttribute('aria-disabled')
    };
    closePopup();
    return { ...result, enabledAfterClose: !button.disabled && !isRefreshingSceneList };
  });
  expect(state).toEqual({
    active: true, label: '未保存', scene: child ? 'child-map' : 'fixture-scene-360', depth: child ? 1 : 0,
    locked: true, cardLocked: 'true', enabledAfterClose: true
  });
});

for (const operation of ['子フォルダ取得', '一覧更新', '並べ替え']) test(`${operation}中はシーンメニューを開けない`, async ({ page }) => {
  await openFolders(page, 'edit');
  await page.locator('#mode-toggle').click();
  const result = await page.evaluate(operation => {
    const menu = document.querySelector('#scene-context-menu');
    const button = document.querySelector('.scene-menu-button');
    button.click();
    const opened = menu.classList.contains('visible');
    if (operation === '子フォルダ取得') {
      __HARNESS_BEHAVIOR__.navigateToFolder = { delay: 100 };
      openSubfolder(allImages.find(item => item.type === 'folder'));
    } else if (operation === '一覧更新') {
      __HARNESS_BEHAVIOR__.getConfig = { delay: 100 };
      refreshSceneList();
    } else {
      document.querySelector('.scene-drag-handle').dispatchEvent(new DragEvent('dragstart', { cancelable: true }));
    }
    const closed = !menu.classList.contains('visible');
    button.click();
    return [opened, closed, menu.classList.contains('visible')];
  }, operation);
  expect(result).toEqual([true, true, false]);
});

for (const reason of ['位置保存中', 'ホーム画像なし']) test(`ホームを拒否しても子フォルダの取得を続ける (${reason})`, async ({ page }) => {
  await openFolders(page, 'edit');
  await page.locator('#mode-toggle').click();
  await page.evaluate(reason => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { delay: 100, response: { images: [] } };
    document.querySelector('.scene-folder-item').click();
    if (reason === '位置保存中') {
      hotspotMoveState.active = true;
      hotspotMoveState.saving = true;
    } else {
      homeImageId = 'missing';
    }
    goHome();
  }, reason);
  await waitForFolderCalls(page, 1);
  expect(await page.evaluate(() => [getCurrentFolderId(), folderStack.length])).toEqual(['fixture-subfolder', 1]);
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

test('一覧取得中に閉じたら完了まで一覧ボタンを無効にする', async ({ page }) => {
  await openFolders(page);
  const toggle = page.locator('#scene-list-toggle');
  const disabled = await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { delay: 200 };
    document.querySelector('.scene-folder-item').click();
    const toggle = document.querySelector('#scene-list-toggle');
    toggle.click();
    return toggle.disabled;
  });
  expect(disabled).toBe(true);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeEnabled();
  await expect(toggle).toBeFocused();
});

test('一覧を開いたまま画質を変更しても読込中は戻る・更新・フォルダ移動を受け付けない', async ({ page }) => {
  await openFolders(page);
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: allImages } }; });
  await page.locator('.scene-folder-item').click();
  await waitForFolderCalls(page, 1);
  const result = await page.evaluate(() => {
    clearHotspotCache();
    __HARNESS_BEHAVIOR__.loadHotspots = { delay: 200 };
    document.querySelector('#quality-toggle-btn').click();
    const start = __HARNESS_CALLS__.length;
    document.querySelector('#sidebar-back-btn').click();
    document.querySelector('.scene-folder-item').click();
    document.querySelector('#scene-refresh-btn').click();
    return [isSwitching, folderStack.length, __HARNESS_CALLS__.slice(start).map(c => c.method)];
  });
  expect(result).toEqual([true, 1, []]);
  await page.waitForFunction(() => !isSwitching);
  await page.locator('#sidebar-back-btn').click();
  expect(await page.evaluate(() => folderStack.length)).toBe(0);
});
