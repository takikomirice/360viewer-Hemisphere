const { openJapaneseTour } = require('./language');
const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');

const desktop = { width: 1024, height: 768 };
let harnessServer;

test.beforeAll(async () => {
  harnessServer = await startHarnessServer();
});

test.afterAll(async () => {
  if (harnessServer) await harnessServer.close();
});

async function openHarness(page, options = {}) {
  await page.setViewportSize(options.viewport || desktop);
  const params = new URLSearchParams({
    mode: options.mode || 'edit',
    sceneType: options.sceneType || '360'
  });
  if (options.delivery) params.set('delivery', options.delivery);
  if (options.storageMode) params.set('storageMode', options.storageMode);
  if (options.perf) params.set('perf', '1');
  for (const key of ['hotspotDelay', 'imageDelay', 'base64Delay', 'viewerDelay', 'imageOutcome', 'viewerOutcome']) {
    if (options[key] !== undefined) params.set(key, String(options[key]));
  }
  await openJapaneseTour(page, `/?${params}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
}

async function enterEditMode(page) {
  await page.locator('#mode-toggle').click();
  await expect(page.locator('body')).toHaveClass(/edit-mode-active/);
}

async function openHotspotPhotoPopup(page, label = '校庭の写真') {
  await page.evaluate((hotspotLabel) => {
    onMarkerClick({ clientX: 420, clientY: 280 }, {
      id: 'photo-hotspot',
      fileId: currentFileId || 'fixture-scene-360',
      label: hotspotLabel,
      description: '拡大表示の確認',
      photoId: 'fixture-photo'
    });
  }, label);
  await expect(page.locator('#active-info-popup')).toBeVisible();
  await expect(page.locator('#active-info-popup .info-popup-photo-button')).toBeVisible();
  return page.locator('#active-info-popup .info-popup-photo-button');
}

async function photoReadCallCount(page) {
  return page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotPhotoDataUri').length);
}

function readView(page) {
  return page.evaluate(() => ({
    id: currentFileId,
    view: viewer && [viewer.getYaw(), viewer.getPitch(), viewer.getHfov()],
    generation: sceneLoadGeneration,
    creations: __HARNESS_VIEWER_CREATIONS__.length,
    loads: __HARNESS_VIEWER_LOADS__.length,
    images: __HARNESS_IMAGE_REQUESTS__.length,
    base64: __HARNESS_CALLS__.filter(call => call.method === 'getImageDataUri').length
  }));
}

for (const [storageMode, sceneType] of [['folder', '360'], ['folder', '2D'], ['single', '360']]) {
  test(`編集とプレビューの往復で再読込しない ${storageMode} ${sceneType}`, async ({ page }) => {
    await openHarness(page, { storageMode, sceneType, imageDelay: 1 });
    const toggle = page.locator('#mode-toggle');
    await expect(toggle).toHaveAccessibleName('編集モードに切り替える');
    expect(await page.evaluate(() => [canEdit, isEditMode])).toEqual([true, false]);
    await enterEditMode(page);
    const flatImage = sceneType === '2D' && await page.locator('#flat-map-img').elementHandle();
    if (!flatImage) {
      await page.evaluate(() => {
        viewer.setYaw(47);
        viewer.setPitch(-16);
        viewer.setHfov(72);
      });
    }
    const before = await readView(page);
    await toggle.press('Enter');
    expect(await page.evaluate(() => __HARNESS_AUTO_ROTATE_STARTS__)).toHaveLength(0);
    expect(await readView(page)).toEqual(before);
    await expect(toggle).toHaveAccessibleName('編集に戻る');
    await expect(page.locator('#hint-bar')).toHaveCount(0);
    expect(await page.evaluate(() => [appMode, canEdit, isEditMode, isPublicViewingMode()]))
      .toEqual(['edit', true, false, false]);
    await toggle.press('Space');
    await expect(toggle).toHaveAccessibleName('プレビュー');
    await expect(page.locator('#edit-banner')).toBeVisible();
    expect(await readView(page)).toEqual(before);
    if (flatImage) expect(await flatImage.evaluate(img => img.isConnected)).toBe(true);
  });
}

for (const sceneType of ['360', '2D']) {
  test(`右上の操作の開閉はメニューを閉じ、フォーカスと視点を保つ ${sceneType}`, async ({ page }) => {
    await openHarness(page, { sceneType, viewport: { width: 320, height: 740 } });
    const toggle = page.locator('#toolbar-toggle');
    const actions = page.locator('#tour-actions');
    await expect(toggle).toHaveAccessibleName('操作を畳む');
    await expect(toggle).toHaveAttribute('aria-controls', 'tour-actions');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle.locator('svg:visible path')).toHaveCount(1);
    const mode = page.locator('#mode-toggle');
    const pen = mode.locator('.pen-icon');
    await expect(pen).toBeVisible();
    await enterEditMode(page);
    await expect(mode.locator('svg circle')).toBeVisible();
    if (sceneType === '360') await page.evaluate(() => { viewer.setYaw(47); viewer.setPitch(-16); viewer.setHfov(72); });
    const before = await readView(page);
    const image = page.locator(sceneType === '2D' ? '#flat-map-img' : '#panorama');
    const rect = await image.boundingBox();
    const position = await toggle.boundingBox();
    await page.locator('#bulk-input-trigger').click();
    await expect(page.locator('#bulk-input-dropdown')).toBeVisible();
    await toggle.click();
    await expect(toggle).toBeFocused();
    expect(await toggle.boundingBox()).toEqual(position);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAccessibleName('操作を開く');
    await expect(toggle).toHaveAttribute('title', '操作を開く');
    await expect(page.locator('.topbar-right svg:visible')).toHaveCount(1);
    await expect(toggle.locator('svg:visible circle')).toHaveCount(3);
    await expect(actions).toBeHidden();
    await expect(actions.getByRole('button')).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    expect(await actions.evaluate(el => el.contains(document.activeElement))).toBe(false);
    await toggle.press('Enter');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAccessibleName('操作を畳む');
    await expect(page.locator('#bulk-input-trigger')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#bulk-input-dropdown')).toBeHidden();
    await expect(mode).toBeEnabled();
    expect(await readView(page)).toEqual(before);
    expect(await image.boundingBox()).toEqual(rect);
    await mode.click();
    await expect(pen).toBeVisible();
    await expect(mode.locator('.preview-icon')).toBeHidden();
  });
}

test('画質ボタンは現在の状態と次の操作をアイコンと読み上げで区別する', async ({ page }) => {
  await openHarness(page, { mode: 'public' });
  const button = page.locator('#quality-toggle-btn');
  for (const [current, next, icon] of [['速度優先', '高画質', 'fast'], ['高画質', '速度優先', 'high']]) {
    const label = '現在は' + current + '。' + next + 'に切り替える';
    await expect(button).toHaveAccessibleName(label);
    await expect(button).toHaveAttribute('title', label);
    await expect(button.locator('svg:visible')).toHaveCount(1);
    await expect(button.locator('.quality-' + icon)).toBeVisible();
    await expect(page.locator('#quality-toggle-label[role=status]')).toHaveText(current);
    await button.click();
    await expect(button).toBeEnabled();
  }
  await expect(button.locator('.quality-fast')).toBeVisible();
});

test('単一画像の狭い画面でもプレビューと追加・画質ボタンが重ならない', async ({ page }) => {
  await openHarness(page, { storageMode: 'single' });
  await enterEditMode(page);
  for (const width of [320, 360, 481]) {
    await page.setViewportSize({ width, height: 740 });
    for (const id of ['mode-toggle', 'edit-banner', 'quality-toggle-btn']) {
      await page.locator('#' + id).click({ trial: true, timeout: 2000 });
    }
  }
  await page.locator('#mode-toggle').click();
  await expect(page.locator('#mode-toggle')).toHaveAccessibleName('編集に戻る');
  await expect(page.locator('#toggle-icon')).toBeVisible();
});

test('プレビューの一覧で管理操作を隠し、移動先の写真と視点のまま編集に戻る', async ({ page }) => {
  await openHarness(page, { sceneType: '2D', viewport: { width: 390, height: 844 } });
  await enterEditMode(page);
  await page.locator('#scene-list-toggle').click();
  const actions = page.locator('.scene-menu-button').first();
  await actions.click();
  await expect(page.locator('#scene-context-menu')).toBeVisible();
  const toggle = page.locator('#mode-toggle');
  await toggle.click();
  await expect(page.locator('#mode-toggle')).toHaveAccessibleName('編集に戻る');
  await expect(page.locator('#toggle-icon')).toBeVisible();
  await expect(actions).toBeHidden();
  await page.locator('.scene-item').first().click({ button: 'right' });
  await expect(page.locator('#scene-context-menu')).toBeHidden();
  await expect(page.locator('#edit-banner:visible, #mode-badge:visible, #bulk-input-group:visible, ' +
    '#upload-btn:visible, .hotspot-folder-button:visible, #open-folder-btn:visible, .scene-drag-handle:visible')).toHaveCount(0);
  await page.locator('.scene-item-name').last().click();
  await page.waitForFunction(() => currentFileId === 'fixture-scene-360' && !isSwitching);
  await page.evaluate(() => {
    viewer.setYaw(-81);
    viewer.setPitch(12);
    viewer.setHfov(63);
  });
  const destination = await readView(page);
  await toggle.click();
  expect(await readView(page)).toEqual(destination);
  await expect(toggle).toHaveAccessibleName('プレビュー');
  await expect(toggle.locator('#toggle-icon circle')).toBeVisible();
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-item.active .scene-menu-button')).toBeVisible();
});

test('プレビューと編集の切替はシーン移動中と一覧保存中に受け付けない', async ({ page }) => {
  await openHarness(page);
  await enterEditMode(page);
  const toggle = page.locator('#mode-toggle');
  const blocked = await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.reorderScenes = { delay: 300 };
    commitSceneOrder(currentFileId, 2);
    const disabled = document.getElementById('mode-toggle').disabled;
    toggleMode();
    return [sceneReorderState.saving, disabled, isEditMode];
  });
  expect(blocked).toEqual([true, true, true]);
  await expect(toggle).toBeEnabled();
  await toggle.click();
  expect(await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.loadHotspots = { delay: 300 };
    stepScene(1);
    const disabled = document.getElementById('mode-toggle').disabled;
    toggleMode();
    return [isSwitching, disabled, isEditMode];
  })).toEqual([true, true, false]);
  await expect(toggle).toBeEnabled();
  await enterEditMode(page);
});

test('写真の設定と追加を閉じるまでプレビューに移らない', async ({ page }) => {
  await openHarness(page);
  await enterEditMode(page);
  const toggle = page.locator('#mode-toggle');
  await page.locator('#scene-list-toggle').click();
  await page.locator('.scene-menu-button').first().click();
  await page.locator('#scene-context-menu [data-action="settings"]').click();
  const title = page.locator('#scene-settings-name');
  await expect(page.locator('#scene-settings-save-btn')).toBeEnabled();
  await title.fill('未保存の名前');
  await expect(toggle).toBeDisabled();
  await page.evaluate(() => toggleMode());
  await expect(title).toHaveValue('未保存の名前');
  await page.keyboard.press('Escape');
  await expect(toggle).toBeEnabled();
  await page.locator('#upload-btn').click();
  await expect(toggle).toBeDisabled();
  await page.evaluate(() => toggleMode());
  await expect(page.locator('#upload-modal')).toBeVisible();
  await page.evaluate(() => closeUploadModal());
  await expect(toggle).toHaveAccessibleName('プレビュー');
  await expect(toggle).toBeEnabled();
});

for (const state of ['表示中', '応答待ち', '応答待ちで編集に復帰']) {
  test(`プレビューに写真のプロパティを持ち込まない ${state}`, async ({ page }) => {
    await openHarness(page);
    const toggle = page.locator('#mode-toggle');
    const dialog = page.locator('#scene-properties-dialog');
    const link = dialog.locator('a');
    const properties = page.locator('#scene-context-menu [data-action="properties"]');
    await page.evaluate(() => {
      __HARNESS_BEHAVIOR__.getImageFileProperties = {
        response: { success: true, properties: { name: '原本.jpg', url: 'https://drive.google.com/file/d/original' } }
      };
    });
    // Properties remain available in view mode immediately after opening the edit URL.
    await page.locator('#scene-list-toggle').click();
    await page.locator('.scene-menu-button').first().click();
    await properties.click();
    await expect(link).toHaveAttribute('href', 'https://drive.google.com/file/d/original');
    await page.keyboard.press('Escape');
    await enterEditMode(page);
    await page.locator('.scene-menu-button').first().click();
    if (state === '表示中') {
      await properties.click();
      await expect(dialog).toBeVisible();
      await toggle.press('Enter');
    } else {
      await properties.evaluate((button, returnToEdit) => {
        __HARNESS_BEHAVIOR__.getImageFileProperties.delay = 300;
        button.click();
        document.getElementById('mode-toggle').click();
        if (returnToEdit) document.getElementById('mode-toggle').click();
      }, state === '応答待ちで編集に復帰');
      await page.waitForFunction(() =>
        __HARNESS_CALLS__.filter(call => call.method === 'getImageFileProperties' && call.completedAt).length === 2);
    }
    await expect(toggle).toHaveAccessibleName(state === '応答待ちで編集に復帰' ? 'プレビュー' : '編集に戻る');
    await expect(dialog).toBeHidden();
    await expect(link).toHaveCount(0);
  });
}

for (const [method, action, outcome] of [
  ['updateStudentSheetDropdowns', 'update-dropdowns', 'success'],
  ['bulkImportStudentSheet', 'import-student-data', 'failure']
]) {
  test(`一括入力の応答がフォーム表示中に届いても閉じた後に再操作できる ${method}`, async ({ page }) => {
    await openHarness(page);
    await enterEditMode(page);
    const item = page.locator(`.bulk-input-item[data-action="${action}"]`);
    await page.locator('#bulk-input-trigger').click();
    const label = await item.innerText();
    await item.evaluate((button, { method, outcome }) => {
      __HARNESS_BEHAVIOR__[method] = { delay: 300, outcome };
      button.click();
      document.getElementById('edit-banner').click();
    }, { method, outcome });
    await expect(page.locator('#hotspot-popup')).toBeVisible();
    await page.waitForFunction(method => __HARNESS_CALLS__.some(c => c.method === method && c.completedAt), method);
    await expect(item).toHaveJSProperty('disabled', true);
    await page.keyboard.press('Escape');
    await page.locator('#bulk-input-trigger').click();
    await expect(item).toBeEnabled();
    await expect(item).toHaveText(label);
    await expect(item.locator('svg')).toBeVisible();
    await item.click();
    expect(await page.evaluate(method => __HARNESS_CALLS__.filter(c => c.method === method).length, method)).toBe(2);
  });
}

for (const operation of ['子フォルダ', 'ホーム', '更新', '写真の選択']) {
  test(`写真書込中は追加画面を閉じても${operation}で送信先と一覧が変わらない`, async ({ page }) => {
    await openHarness(page);
    await enterEditMode(page);
    await page.locator('#scene-list-toggle').click();
    if (operation === 'ホーム') {
      await page.locator('.scene-folder-item').click();
      await expect(page.locator('#sidebar-back-btn')).toBeVisible();
    }
    const target = await page.evaluate(operation => {
      const files = ['up-1', 'up-2'].map(id => ({ ...allImages.find(i => i.type === '2D'), id, name: id }));
      __HARNESS_BEHAVIOR__.uploadImageToDrive = { queue: files.map((file, index) => ({
        delay: index === (operation === '更新' ? 1 : 0) ? 500 : 0, response: { success: true, file }
      })) };
      __HARNESS_BEHAVIOR__.getConfig = { response: { images: allImages.concat(files[0]) } };
      return getCurrentFolderId();
    }, operation);
    await page.locator('#upload-btn').click();
    await page.locator('#upload-file-input').setInputFiles(['a.png', 'b.png'].map(name => ({
      name, mimeType: 'image/png', buffer: Buffer.from('fixture')
    })));
    await page.locator('#upload-confirm-btn').click();
    await page.waitForFunction(n => __HARNESS_CALLS__.filter(c => c.method === 'uploadImageToDrive').length === n,
      operation === '更新' ? 2 : 1);
    const busy = await page.evaluate(operation => {
      document.querySelector('.btn-upload-cancel').click();
      const generation = sceneLoadGeneration;
      if (operation === 'ホーム') {
        goHome();
        goBackFolder();
      } else if (operation === '写真の選択') document.querySelector('[data-id="fixture-scene-2d"] .scene-item-name').click();
      else if (operation === '更新') refreshSceneList();
      else document.querySelector('.scene-folder-item').click();
      return [document.getElementById('mode-toggle').disabled, document.getElementById('btn-home').disabled,
        document.getElementById('scene-refresh-btn').disabled, sceneLoadGeneration === generation];
    }, operation);
    if (operation === '写真の選択') expect(await page.locator('#toast-msg').textContent()).toContain('完了までお待ちください');
    await page.waitForFunction(() => __HARNESS_CALLS__.filter(c => c.method === 'uploadImageToDrive' && c.completedAt).length === 2);
    expect(await page.evaluate(() => ({
      targets: __HARNESS_CALLS__.filter(c => c.method === 'uploadImageToDrive').map(c => c.args[0].targetFolderId),
      folder: getCurrentFolderId(), uploads: allImages.filter(i => i.id.startsWith('up-')).map(i => i.id).sort(),
      refreshes: __HARNESS_CALLS__.filter(c => c.method === 'getConfig').length
    }))).toEqual({ targets: [target, target], folder: target, uploads: ['up-1', 'up-2'], refreshes: 1 });
    expect(busy).toEqual([true, true, true, true]);
    await expect(page.locator('#scene-refresh-btn')).toBeEnabled();
    await expect(page.locator('#btn-home')).toBeEnabled();
    if (operation === '写真の選択') {
      await page.locator('[data-id="fixture-scene-2d"] .scene-item-name').click();
      await expect(page.locator('#flat-map-img')).toBeVisible();
    }
  });
}

async function startMarkerMove(page, sceneType) {
  await openHarness(page, { sceneType });
  await enterEditMode(page);
  await page.evaluate(() => {
    const center = is2DMode ? 50 : 0;
    addSpotToViewer({ fileId: currentFileId, label: '移動元', pitch: center, yaw: center }, 'moving');
    __HARNESS_BEHAVIOR__.updateHotspot = { delay: 600 };
  });
  await page.locator('[data-hotspot-id="moving"]').click({ button: 'right' });
  await page.locator('#hs-ctx-move-btn').click();
  await expect(page.locator('#cancel-hotspot-move')).toBeVisible();
}

for (const [sceneType, next] of [['360', '2D'], ['2D', '360']]) {
  for (const action of ['キャンセル', '削除する']) {
    test(`マーカー移動中の写真削除確認で位置を更新しない ${sceneType} ${action}`, async ({ page }) => {
      await startMarkerMove(page, sceneType);
      await page.locator('#scene-list-toggle').click();
      await page.locator('.scene-item.active .scene-menu-button').click();
      await page.locator('#scene-context-menu [data-action="delete"]').click();
      await page.getByRole('alertdialog').getByRole('button', { name: action }).click();
      await page.waitForFunction(() => !pendingSceneWrites && !isSwitching);
      const deleted = action === '削除する';
      const displayed = deleted ? next : sceneType;
      expect(await page.evaluate(() => ({
        moves: __HARNESS_CALLS__.filter(c => c.method === 'updateHotspot').length,
        deletes: __HARNESS_CALLS__.filter(c => c.method === 'deleteImageFile').map(c => c.args[0].fileId),
        moving: hotspotMoveState.active,
        current: currentFileId
      }))).toEqual({
        moves: 0, deletes: deleted ? ['fixture-scene-' + sceneType.toLowerCase()] : [],
        moving: false, current: 'fixture-scene-' + displayed.toLowerCase()
      });
      await expect(page.locator(displayed === '2D' ? '#flat-map-img' : '.playwright-panorama-surface')).toBeVisible();
    });
  }
}

test('マーカー移動の保存中は写真削除確認を開かない', async ({ page }) => {
  await startMarkerMove(page, '360');
  await page.mouse.click(600, 420);
  expect(await page.evaluate(() => {
    requestSceneDelete(getSceneImageById(currentFileId));
    return [hotspotMoveState.saving, !!document.getElementById('delete-confirmation')];
  })).toEqual([true, false]);
});

for (const [sceneType, outcome] of [['360', 'success'], ['2D', 'error'], ['360', 'failure']]) {
  test(`表示写真の削除待ちに編集を始めず、応答後に表示中の写真を編集できる ${sceneType} ${outcome}`, async ({ page }) => {
    await openHarness(page, { sceneType });
    await enterEditMode(page);
    await page.evaluate(outcome => { __HARNESS_BEHAVIOR__.deleteImageFile = { delay: 600, outcome }; }, outcome);
    await page.locator('#scene-list-toggle').click();
    await page.locator('.scene-item.active .scene-menu-button').click();
    await page.locator('#scene-context-menu [data-action="delete"]').click();
    await page.locator('.delete-confirmation-submit').click();
    if (outcome === 'failure') await page.locator('#edit-banner').press('Enter');
    else await page.mouse.click(600, 330);
    expect.soft(await page.locator('#toast-msg').textContent()).toContain('削除中');
    expect(await page.locator('#hotspot-popup').isVisible()).toBe(false);
    await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'deleteImageFile' && c.completedAt) && !isSwitching);
    const expected = outcome === 'success' ? 'fixture-scene-2d' : 'fixture-scene-' + sceneType.toLowerCase();
    expect(await page.evaluate(() => currentFileId)).toBe(expected);
    await page.locator('#quality-toggle-btn').click();
    await page.waitForFunction(() => !isSwitching);
    expect(await page.evaluate(() => currentFileId)).toBe(expected);
    await expect(page.locator(expected.endsWith('2d') ? '#flat-map-img' : '.playwright-panorama-surface')).toBeVisible();
    await page.locator('#edit-banner').press('Enter');
    await expect(page.locator('#hotspot-popup')).toBeVisible();
  });
}

for (const action of ['delete', 'set-home']) {
  test(`写真書込中はフォルダ移動と並べ替えを受け付けない ${action}`, async ({ page }) => {
    await openHarness(page);
    await enterEditMode(page);
    await page.locator('#scene-list-toggle').click();
    const method = action === 'delete' ? 'deleteImageFile' : 'setHomeScene';
    await page.evaluate(method => { __HARNESS_BEHAVIOR__[method] = { delay: 350 }; }, method);
    await page.locator('[data-id="fixture-scene-2d"] .scene-menu-button').click();
    const blocked = await page.evaluate(action => {
      document.querySelector('#scene-context-menu [data-action="' + action + '"]').click();
      if (action === 'delete') document.querySelector('.delete-confirmation-submit').click();
      const handle = document.querySelector('.scene-drag-handle');
      handle.dispatchEvent(new DragEvent('dragstart', { cancelable: true }));
      const dragged = sceneReorderState.draggedId;
      if (dragged) finishSceneReorderDrag();
      document.querySelector('.scene-menu-button').click();
      document.querySelector('.scene-folder-item').click();
      return [!!dragged, document.querySelector('#scene-context-menu').classList.contains('visible'),
        !!pendingSceneListRequest, document.getElementById('scene-next').disabled];
    }, action);
    await page.waitForFunction(method => __HARNESS_CALLS__.some(c => c.method === method && c.completedAt), method);
    expect(blocked).toEqual([false, false, false, true]);
    await expect(page.locator('.scene-folder-item')).toBeVisible();
    await page.locator('.scene-folder-item').click();
    await page.locator('#sidebar-back-btn').click();
    expect(await page.evaluate(() => [getOrderedSceneImageIds(allImages), updateRootHomeImageId().id])).toEqual(
      action === 'delete' ? [['fixture-scene-360'], 'fixture-scene-360'] : [['fixture-scene-360', 'fixture-scene-2d'], 'fixture-scene-2d']);
  });
}

test('並べ替え保存中に開いたフォームを閉じるとハンドルの無効表示が解除される', async ({ page }) => {
  await openHarness(page);
  await enterEditMode(page);
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.reorderScenes = { delay: 200 };
    commitSceneOrder(currentFileId, 2);
    document.getElementById('edit-banner').click();
  });
  await expect(page.locator('#hotspot-popup')).toBeVisible();
  await page.waitForFunction(() => !sceneReorderState.saving);
  await page.keyboard.press('Escape');
  await page.locator('#scene-list-toggle').click();
  expect(await page.locator('.scene-drag-handle').evaluateAll(handles =>
    handles.map(h => [h.disabled, h.draggable, h.getAttribute('aria-disabled')]))).toEqual([
    [false, true, 'false'], [false, true, 'false']
  ]);
});

async function startStudentImport(page) {
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.bulkImportStudentSheet = { delay: 300, response: { success: true, count: 3 } };
    __HARNESS_BEHAVIOR__.loadHotspots = { response: { hotspots: [
      { id: 'imported', fileId: currentFileId, label: '取込分', pitch: 20, yaw: 30 }
    ] } };
    document.querySelector('[data-action="import-student-data"]').click();
  });
}

for (const outcome of ['success', 'error', 'failure']) {
  test(`2Dの移動保存中は一括取込の成功を知らせ、移動の応答後に一度だけ反映する ${outcome}`, async ({ page }) => {
    await openHarness(page, { sceneType: '2D' });
    await enterEditMode(page);
    const before = await page.evaluate(outcome => {
      render2DHotspots([{ id: 'moving', fileId: currentFileId, label: '移動元', pitch: 40, yaw: 40 }]);
      __HARNESS_BEHAVIOR__.updateHotspot = { delay: 900, outcome };
      return sceneLoadGeneration;
    }, outcome);
    await page.locator('[data-hotspot-id="moving"]').click({ button: 'right' });
    await page.locator('#hs-ctx-move-btn').click();
    await page.mouse.click(600, 420);
    await startStudentImport(page);
    await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'bulkImportStudentSheet' && c.completedAt));
    expect(await page.evaluate(() => [hotspotMoveState.saving, sceneLoadGeneration])).toEqual([true, before]);
    expect.soft(await page.locator('#toast-msg').textContent()).toBe('3件のデータを取り込みました。');
    await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'updateHotspot' && c.completedAt));
    expect(await page.evaluate(() => sceneLoadGeneration)).toBe(before + 1);
    await expect(page.locator('[data-hotspot-id="imported"]')).toBeVisible();
  });
}

for (const [sceneType, finish] of [['360', '保存'], ['2D', '取消'], ['360', '保存応答前に閉じる'], ['2D', '子フォルダで取消']]) {
  test(`一括取込中の下書きと成功通知を守り、フォームを閉じてから取り込んだスポットを表示する ${sceneType} ${finish}`, async ({ page }) => {
    await openHarness(page, { sceneType });
    await enterEditMode(page);
    if (finish === '子フォルダで取消') {
      await page.evaluate(() => { __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [] } }; });
      await page.locator('#scene-list-toggle').click();
      await page.locator('.scene-folder-item').click();
      await expect(page.locator('#sidebar-back-btn')).toBeVisible();
    }
    await startStudentImport(page);
    const before = await page.evaluate(() => {
      if (viewer) {
        viewer.setYaw(80);
        viewer.setPitch(15);
        viewer.setHfov(62);
        const create = pannellum.viewer;
        pannellum.viewer = (id, config) => {
          const scene = config.scenes[config.default.firstScene];
          window.importView = [scene.yaw, scene.pitch, scene.hfov];
          return create(id, config);
        };
      }
      document.getElementById('edit-banner').click();
      document.querySelector('.hs-type-btn').click();
      document.getElementById('input-label').value = '入力中';
      return [sceneLoadGeneration, hotspotDraftState.coordinates];
    });
    await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'bulkImportStudentSheet' && c.completedAt));
    await expect(page.locator('#input-label')).toHaveValue('入力中');
    expect(await page.evaluate(() => [sceneLoadGeneration, hotspotDraftState.coordinates])).toEqual(before);
    expect.soft(await page.locator('#toast-msg').textContent()).toBe('3件のデータを取り込みました。');
    if (finish === '保存応答前に閉じる') {
      await page.evaluate(() => { __HARNESS_BEHAVIOR__.saveHotspot = { delay: 400 }; });
      await page.locator('#btn-save').click();
      await page.keyboard.press('Escape');
      expect(await page.evaluate(() => sceneLoadGeneration)).toBe(before[0]);
      await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'saveHotspot' && c.completedAt));
    } else if (finish === '保存') await page.locator('#btn-save').click();
    else await page.keyboard.press('Escape');
    await expect(page.locator('#hotspot-popup')).toBeHidden();
    await expect(page.locator('[data-hotspot-id="imported"]')).toBeVisible();
    expect(await page.evaluate(() => sceneLoadGeneration)).toBe(before[0] + 1);
    if (sceneType === '360') expect(await page.evaluate(() => window.importView)).toEqual([80, 15, 62]);
  });
}

test('一括取込とホーム設定が重なると両方の応答までプレビューを待つ', async ({ page }) => {
  await openHarness(page);
  await enterEditMode(page);
  const toggle = page.locator('#mode-toggle');
  expect(await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.setHomeScene = { delay: 300, outcome: 'failure' };
    __HARNESS_BEHAVIOR__.bulkImportStudentSheet = { response: { success: true, count: 0 } };
    requestSetHomeScene(getSceneImageById('fixture-scene-2d'));
    document.querySelector('[data-action="import-student-data"]').click();
    return new Promise(resolve => setTimeout(() => {
      toggleMode();
      resolve([!!__HARNESS_CALLS__.find(call => call.method === 'bulkImportStudentSheet').completedAt,
        document.getElementById('mode-toggle').disabled, isEditMode]);
    }, 0));
  })).toEqual([true, true, true]);
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAccessibleName('編集に戻る');
});

test('プレビューからの共有URLとQRと埋め込みは公開用の視点だけを渡す', async ({ page }) => {
  await openHarness(page);
  await enterEditMode(page);
  await page.evaluate(() => {
    appBaseUrl = location.origin + '/?mode=edit&editKey=secret&__actor=' + actorKey;
    viewer.setYaw(42);
    viewer.setPitch(-23);
  });
  await page.locator('#mode-toggle').click();
  await page.locator('#embed-btn').click();
  await page.locator('label:has(input[name="share-target"][value="view"])').click();
  const expected = new URL('/?mode=public&delivery=auto&scene=fixture-scene-360&yaw=42&pitch=-23', page.url()).href;
  const output = page.locator('#share-output');
  await expect(output).toHaveValue(expected);
  await page.locator('label:has(input[value="qr"])').click();
  await expect(page.locator('#share-qr-code svg')).toBeVisible();
  await expect(output).toHaveValue(expected);
  await page.locator('label:has(input[value="iframe"])').click();
  expect(await output.inputValue()).toContain(`src="${expected}"`);
  expect(await output.inputValue()).not.toMatch(/editKey|secret|token|__actor|playwright-owner/i);
});

test('編集権限がなくなったときは編集中の表示とプレビュー操作を残さない', async ({ page }) => {
  await openHarness(page);
  await enterEditMode(page);
  await page.locator('#scene-list-toggle').click();
  await page.evaluate(() => {
    canEdit = false;
    toggleMode({ forceExit: true });
  });
  await expect(page.locator('#mode-toggle:visible, #mode-badge:visible, #edit-banner:visible, #bulk-input-group:visible, ' +
    '#upload-btn:visible, .hotspot-folder-button:visible, .scene-menu-button:visible, .scene-drag-handle:visible')).toHaveCount(0);
  await expect(page.locator('#fullscreen-btn')).toBeEnabled();
});

for (const query of ['mode=public', 'mode=internal', '', 'mode=edit&role=viewer', 'mode=edit&editKey=invalid']) {
  test(`編集権限のないURLでプレビューと編集を開けない ${query || 'default'}`, async ({ page }) => {
    await openJapaneseTour(page, '/?' + query);
    await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
    await page.evaluate(() => toggleMode());
    expect(await page.evaluate(() => [canEdit, isEditMode, isPublicViewingMode()])).toEqual([false, false, true]);
    await page.locator('#scene-list-toggle').click();
    await expect(page.locator('#mode-toggle:visible, #mode-badge:visible, #edit-banner:visible, #bulk-input-group:visible, ' +
      '#upload-btn:visible, .hotspot-folder-button:visible, .scene-menu-button, .scene-drag-handle, #hint-bar')).toHaveCount(0);
  });
}

test('scene drag handles reorder only photos, preserve selection, and save one complete folder order', async ({ page }) => {
  await openHarness(page);
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('#scene-list .scene-item')).toHaveCount(2);
  await expect(page.locator('#scene-list .scene-folder-item')).toHaveCount(1);
  await expect(page.locator('#scene-list .scene-drag-handle')).toHaveCount(2);
  await expect(page.locator('#scene-list .scene-folder-item .scene-drag-handle')).toHaveCount(0);
  await expect(page.locator('#scene-list .scene-item').first()).not.toHaveAttribute('draggable', 'true');
  await expect(page.locator('#scene-list .scene-drag-handle').first()).toBeHidden();
  await expect(page.locator('#scene-list .scene-drag-handle').first()).toHaveAttribute('draggable', 'false');

  await enterEditMode(page);
  await expect(page.locator('#scene-list .scene-drag-handle').first()).toBeVisible();
  await expect(page.locator('#scene-list .scene-drag-handle').first()).toHaveAttribute('draggable', 'true');

  const selectedBefore = await page.evaluate(() => currentFileId);
  await page.locator('#scene-list .scene-drag-handle').first()
    .dragTo(page.locator('#scene-list .scene-drop-zone').last());

  await expect.poll(() => page.evaluate(() =>
    window.__HARNESS_CALLS__.filter((call) => call.method === 'reorderScenes').length
  )).toBe(1);
  expect(await page.locator('#scene-list .scene-item').evaluateAll((items) => items.map((item) => item.dataset.id)))
    .toEqual(['fixture-scene-2d', 'fixture-scene-360']);
  expect(await page.evaluate(() => currentFileId)).toBe(selectedBefore);
  await expect(page.locator(`.scene-item[data-id="${selectedBefore}"]`)).toHaveClass(/active/);

  const call = await page.evaluate(() =>
    window.__HARNESS_CALLS__.filter((entry) => entry.method === 'reorderScenes')[0]
  );
  expect(call.args[0]).toMatchObject({
    folderId: 'fixture-root-folder',
    orderedFileIds: ['fixture-scene-2d', 'fixture-scene-360']
  });
  expect(call.args[0].__actor).toBeTruthy();

  await page.waitForTimeout(850);
  await page.locator('#scene-list .scene-item').first().click();
  await expect.poll(() => page.evaluate(() => currentFileId)).toBe('fixture-scene-2d');
  await page.locator('#scene-list-toggle').click();
  await page.locator('#scene-list .scene-item').first().click({ button: 'right' });
  await expect(page.locator('#scene-context-menu')).toBeVisible();

  await page.locator('#mode-toggle').click();
  await expect(page.locator('#scene-list .scene-drag-handle').first()).toBeHidden();
  await expect(page.locator('#scene-list .scene-drag-handle').first()).toHaveAttribute('draggable', 'false');
});

test('scene reorder rolls back on save failure and blocks a second drag while saving', async ({ page }) => {
  await openHarness(page);
  await enterEditMode(page);
  await page.locator('#scene-list-toggle').click();
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.reorderScenes = { outcome: 'error', delay: 1500 };
  });
  const originalIds = await page.locator('#scene-list .scene-item')
    .evaluateAll((items) => items.map((item) => item.dataset.id));

  await page.locator('#scene-list .scene-drag-handle').first()
    .dragTo(page.locator('#scene-list .scene-drop-zone').last());
  await expect(page.locator('#scene-list .scene-drag-handle').first()).toHaveAttribute('aria-disabled', 'true');
  expect(await page.locator('#scene-list .scene-item').evaluateAll((items) => items.map((item) => item.dataset.id)))
    .toEqual(originalIds.slice().reverse());

  await page.locator('#scene-list .scene-drag-handle').first()
    .dragTo(page.locator('#scene-list .scene-drop-zone').last());
  expect(await page.evaluate(() =>
    window.__HARNESS_CALLS__.filter((call) => call.method === 'reorderScenes').length
  )).toBe(1);

  await expect.poll(() => page.locator('#scene-list .scene-item')
    .evaluateAll((items) => items.map((item) => item.dataset.id))).toEqual(originalIds);
  expect(await page.evaluate(() => getOrderedSceneImageIds(allImages))).toEqual(originalIds);
  await expect(page.locator('#toast')).toContainText(/保存|並び順|失敗/);
});

test('read-only scene list keeps normal selection and exposes no reorder handles', async ({ page }) => {
  await openHarness(page, { mode: 'public' });
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('#scene-list .scene-drag-handle')).toHaveCount(0);
  await page.locator('#scene-list .scene-item').nth(1).click();
  await expect.poll(() => page.evaluate(() => currentFileId)).toBe('fixture-scene-2d');
});

test('fullscreen control is hidden and inert throughout edit mode, then reusable in view mode', async ({ page }) => {
  await openHarness(page);
  const fullscreen = page.locator('#fullscreen-btn');
  await expect(fullscreen).toBeVisible();
  await expect(fullscreen).toBeEnabled();

  await enterEditMode(page);
  await expect(fullscreen).toBeHidden();
  await expect(fullscreen).toBeDisabled();

  const rejected = await page.evaluate(() => {
    window.__FULLSCREEN_TEST__ = { request: 0, opened: 0, css: 0 };
    document.documentElement.requestFullscreen = function () {
      window.__FULLSCREEN_TEST__.request += 1;
      return Promise.reject(new Error('must not be called'));
    };
    window.open = function () {
      window.__FULLSCREEN_TEST__.opened += 1;
      return null;
    };
    const originalCssEntry = enterCssFullscreen_;
    window.enterCssFullscreen_ = function () {
      window.__FULLSCREEN_TEST__.css += 1;
      return originalCssEntry();
    };
    const result = toggleFullscreen();
    setSceneDisplayReady(false);
    setSceneDisplayReady(true);
    return { result, calls: { ...window.__FULLSCREEN_TEST__ } };
  });
  expect(rejected.result).toBe(false);
  expect(rejected.calls).toEqual({ request: 0, opened: 0, css: 0 });
  await expect(fullscreen).toBeHidden();

  await page.locator('#mode-toggle').click();
  await expect(page.locator('body')).not.toHaveClass(/edit-mode-active/);
  await expect(fullscreen).toBeVisible();
  await expect(fullscreen).toBeEnabled();

  await page.evaluate(() => enterCssFullscreen_());
  await expect(page.locator('body')).toHaveClass(/is-fullscreen/);
  await page.evaluate(() => toggleMode());
  await expect(page.locator('body')).toHaveClass(/edit-mode-active/);
  await expect(page.locator('body')).not.toHaveClass(/is-fullscreen|css-fullscreen/);
  await expect(fullscreen).toBeHidden();
});

test('native fullscreen exits before edit UI becomes active', async ({ page }) => {
  await openHarness(page);
  const immediate = await page.evaluate(() => {
    window.__NATIVE_FULLSCREEN_ACTIVE__ = true;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: function () {
        return window.__NATIVE_FULLSCREEN_ACTIVE__ ? document.documentElement : null;
      }
    });
    document.exitFullscreen = function () {
      return new Promise(function (resolve) {
        setTimeout(function () {
          window.__NATIVE_FULLSCREEN_ACTIVE__ = false;
          document.dispatchEvent(new Event('fullscreenchange'));
          resolve();
        }, 120);
      });
    };
    document.dispatchEvent(new Event('fullscreenchange'));
    document.getElementById('mode-toggle').click();
    return {
      edit: isEditMode,
      bannerVisible: document.getElementById('edit-banner').classList.contains('visible')
    };
  });

  expect(immediate).toEqual({ edit: false, bannerVisible: false });
  await expect(page.locator('body')).toHaveClass(/edit-mode-active/);
  await expect(page.locator('body')).not.toHaveClass(/is-fullscreen/);
  expect(await page.evaluate(() => window.__NATIVE_FULLSCREEN_ACTIVE__)).toBe(false);
});

test('fullscreen request is single-flight and edit waits for promise or void native entry', async ({ page }) => {
  await openHarness(page);
  let immediate = await page.evaluate(() => {
    window.__FULLSCREEN_RACE__ = { active: false, requests: 0, exits: 0, opened: 0 };
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: function () { return window.__FULLSCREEN_RACE__.active ? document.documentElement : null; }
    });
    document.documentElement.requestFullscreen = function () {
      window.__FULLSCREEN_RACE__.requests += 1;
      return new Promise(function (resolve) {
        setTimeout(function () {
          window.__FULLSCREEN_RACE__.active = true;
          document.dispatchEvent(new Event('fullscreenchange'));
          resolve();
        }, 90);
      });
    };
    document.exitFullscreen = function () {
      window.__FULLSCREEN_RACE__.exits += 1;
      return new Promise(function (resolve) {
        setTimeout(function () {
          window.__FULLSCREEN_RACE__.active = false;
          document.dispatchEvent(new Event('fullscreenchange'));
          resolve();
        }, 70);
      });
    };
    window.open = function () { window.__FULLSCREEN_RACE__.opened += 1; };
    const first = toggleFullscreen();
    const second = toggleFullscreen();
    document.getElementById('mode-toggle').click();
    return {
      first,
      second,
      requests: window.__FULLSCREEN_RACE__.requests,
      edit: isEditMode,
      pending: !!fullscreenEntryPromise
    };
  });
  expect(immediate).toEqual({ first: true, second: false, requests: 1, edit: false, pending: true });
  await expect(page.locator('body')).toHaveClass(/edit-mode-active/);
  expect(await page.evaluate(() => ({ ...window.__FULLSCREEN_RACE__, pending: !!fullscreenEntryPromise })))
    .toEqual({ active: false, requests: 1, exits: 1, opened: 0, pending: false });

  await openHarness(page);
  immediate = await page.evaluate(() => {
    window.__FULLSCREEN_VOID__ = { active: false, requests: 0, exits: 0 };
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: function () { return window.__FULLSCREEN_VOID__.active ? document.documentElement : null; }
    });
    document.documentElement.requestFullscreen = function () {
      window.__FULLSCREEN_VOID__.requests += 1;
      setTimeout(function () {
        window.__FULLSCREEN_VOID__.active = true;
        document.dispatchEvent(new Event('fullscreenchange'));
      }, 90);
    };
    document.exitFullscreen = function () {
      window.__FULLSCREEN_VOID__.exits += 1;
      window.__FULLSCREEN_VOID__.active = false;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    const started = toggleFullscreen();
    document.getElementById('mode-toggle').click();
    return { started, edit: isEditMode, pending: !!fullscreenEntryPromise };
  });
  expect(immediate).toEqual({ started: true, edit: false, pending: true });
  await expect(page.locator('body')).toHaveClass(/edit-mode-active/);
  expect(await page.evaluate(() => ({ ...window.__FULLSCREEN_VOID__, pending: !!fullscreenEntryPromise })))
    .toEqual({ active: false, requests: 1, exits: 1, pending: false });

  await openHarness(page);
  immediate = await page.evaluate(() => {
    FULLSCREEN_REQUEST_SETTLE_TIMEOUT_MS = 60;
    window.__FULLSCREEN_STALLED__ = { requests: 0, opened: 0 };
    document.documentElement.requestFullscreen = function () {
      window.__FULLSCREEN_STALLED__.requests += 1;
      return new Promise(function () {});
    };
    window.open = function () { window.__FULLSCREEN_STALLED__.opened += 1; };
    const started = toggleFullscreen();
    document.getElementById('mode-toggle').click();
    return { started, edit: isEditMode, pending: !!fullscreenEntryPromise };
  });
  expect(immediate).toEqual({ started: true, edit: false, pending: true });
  await expect(page.locator('body')).toHaveClass(/edit-mode-active/);
  expect(await page.evaluate(() => ({ ...window.__FULLSCREEN_STALLED__, pending: !!fullscreenEntryPromise })))
    .toEqual({ requests: 1, opened: 0, pending: false });
});

test('photo lightbox reuses the popup Data URI and supports all close, focus, zoom, and drag controls', async ({ page }) => {
  const runtimeErrors = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  await openHarness(page, { mode: 'public' });
  const source = await openHotspotPhotoPopup(page);
  expect(await photoReadCallCount(page)).toBe(1);

  await source.click();
  const dialog = page.locator('#photo-lightbox');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('role', 'dialog');
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('#photo-lightbox-close')).toBeFocused();
  expect(await photoReadCallCount(page)).toBe(1);

  await page.locator('#photo-lightbox-zoom-in').click();
  expect(await page.evaluate(() => photoLightboxState.scale)).toBeGreaterThan(1);
  await page.locator('#photo-lightbox-zoom-out').click();
  expect(await page.evaluate(() => photoLightboxState.scale)).toBe(1);

  const stage = page.locator('#photo-lightbox-stage');
  await stage.hover();
  await page.mouse.wheel(0, -500);
  expect(await page.evaluate(() => photoLightboxState.scale)).toBeGreaterThan(1);
  await page.locator('#photo-lightbox-reset').click();
  expect(await page.evaluate(() => ({ scale: photoLightboxState.scale, x: photoLightboxState.x, y: photoLightboxState.y })))
    .toEqual({ scale: 1, x: 0, y: 0 });

  await page.locator('#photo-lightbox-zoom-in').click();
  await page.locator('#photo-lightbox-zoom-in').click();
  await page.locator('#photo-lightbox-zoom-in').click();
  const stageBox = await stage.boundingBox();
  const yawBefore = await page.evaluate(() => viewer.getYaw());
  await page.mouse.move(stageBox.x + stageBox.width * 0.52, stageBox.y + stageBox.height * 0.52);
  await page.mouse.down();
  await page.mouse.move(stageBox.x + stageBox.width * 0.68, stageBox.y + stageBox.height * 0.64, { steps: 4 });
  await page.mouse.up();
  const dragged = await page.evaluate(() => ({ x: photoLightboxState.x, y: photoLightboxState.y }));
  expect(Math.abs(dragged.x) + Math.abs(dragged.y)).toBeGreaterThan(0);
  expect(await page.evaluate(() => viewer.getYaw())).toBe(yawBefore);

  const overlap = await page.evaluate(() => {
    const stageRect = document.getElementById('photo-lightbox-stage').getBoundingClientRect();
    const imageRect = document.getElementById('photo-lightbox-image').getBoundingClientRect();
    return {
      width: Math.max(0, Math.min(stageRect.right, imageRect.right) - Math.max(stageRect.left, imageRect.left)),
      height: Math.max(0, Math.min(stageRect.bottom, imageRect.bottom) - Math.max(stageRect.top, imageRect.top))
    };
  });
  expect(overlap.width).toBeGreaterThan(0);
  expect(overlap.height).toBeGreaterThan(0);

  await page.locator('#photo-lightbox-close').click();
  await expect(dialog).toBeHidden();
  await expect(source).toBeFocused();
  expect(await page.evaluate(() => ({ scale: photoLightboxState.scale, x: photoLightboxState.x, y: photoLightboxState.y })))
    .toEqual({ scale: 1, x: 0, y: 0 });

  await source.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(source).toBeFocused();

  await page.keyboard.press('Space');
  await expect(dialog).toBeVisible();
  await page.locator('#photo-lightbox-image').click();
  await expect(dialog).toBeVisible();
  const backgroundStageBox = await stage.boundingBox();
  await stage.click({ position: { x: backgroundStageBox.width / 2, y: backgroundStageBox.height - 3 } });
  await expect(dialog).toBeHidden();
  await expect(source).toBeFocused();

  await source.click();
  await expect(dialog).toBeVisible();
  await page.locator('#photo-lightbox-backdrop').click({ position: { x: 4, y: 4 } });
  await expect(dialog).toBeHidden();
  expect(await photoReadCallCount(page)).toBe(1);
  expect(runtimeErrors).toEqual([]);
});

const lightboxViewports = [
  { name: 'pc', width: 1024, height: 768 },
  { name: '390x844', width: 390, height: 844 },
  { name: '360x800', width: 360, height: 800 },
  { name: '800x360', width: 800, height: 360 }
];

for (const viewport of lightboxViewports) {
  for (const theme of ['light', 'dark']) {
    test(`photo lightbox is overflow-safe in ${viewport.name} ${theme}`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const mode = viewport.name === 'pc' ? 'internal' : 'public';
      await openHarness(page, { mode, viewport });
      await page.evaluate((nextTheme) => applyTheme(nextTheme, false), theme);
      const source = await openHotspotPhotoPopup(page, `${viewport.name} ${theme}`);
      await source.click();
      await expect(page.locator('#photo-lightbox')).toBeVisible();

      const layout = await page.evaluate(() => {
        const dialog = document.getElementById('photo-lightbox').getBoundingClientRect();
        const stage = document.getElementById('photo-lightbox-stage').getBoundingClientRect();
        const image = document.getElementById('photo-lightbox-image').getBoundingClientRect();
        const toolbar = document.querySelector('.photo-lightbox-toolbar').getBoundingClientRect();
        return {
          dialog: { left: dialog.left, top: dialog.top, right: dialog.right, bottom: dialog.bottom },
          stage: { left: stage.left, top: stage.top, right: stage.right, bottom: stage.bottom },
          image: { left: image.left, top: image.top, right: image.right, bottom: image.bottom },
          toolbar: { left: toolbar.left, top: toolbar.top, right: toolbar.right, bottom: toolbar.bottom },
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: document.documentElement.clientWidth,
          bodyWidth: document.body.scrollWidth,
          bodyClientWidth: document.body.clientWidth,
          theme: document.documentElement.getAttribute('data-theme')
        };
      });

      expect(layout.theme).toBe(theme);
      expect(layout.dialog.left).toBeGreaterThanOrEqual(0);
      expect(layout.dialog.top).toBeGreaterThanOrEqual(0);
      expect(layout.dialog.right).toBeLessThanOrEqual(viewport.width);
      expect(layout.dialog.bottom).toBeLessThanOrEqual(viewport.height);
      for (const rect of [layout.stage, layout.image, layout.toolbar]) {
        expect(rect.left).toBeGreaterThanOrEqual(-1);
        expect(rect.top).toBeGreaterThanOrEqual(-1);
        expect(rect.right).toBeLessThanOrEqual(viewport.width + 1);
        expect(rect.bottom).toBeLessThanOrEqual(viewport.height + 1);
      }
      expect(layout.documentWidth).toBe(layout.viewportWidth);
      expect(layout.bodyWidth).toBe(layout.bodyClientWidth);
      expect(errors).toEqual([]);
    });
  }
}

const parallelCases = [
  { name: 'direct image first 360', delivery: 'direct', sceneType: '360', hotspotDelay: 360, imageDelay: 80 },
  { name: 'direct GAS first 2D', delivery: 'direct', sceneType: '2D', hotspotDelay: 80, imageDelay: 360 },
  { name: 'auto image first 2D', delivery: 'auto', sceneType: '2D', hotspotDelay: 360, imageDelay: 80 },
  { name: 'auto GAS first 360', delivery: 'auto', sceneType: '360', hotspotDelay: 80, imageDelay: 360 },
  { name: 'base64 image first 360', delivery: 'base64', sceneType: '360', hotspotDelay: 360, base64Delay: 80 },
  { name: 'base64 GAS first 2D', delivery: 'base64', sceneType: '2D', hotspotDelay: 80, base64Delay: 360 }
];

for (const scenario of parallelCases) {
  test(`scene preparation runs in parallel: ${scenario.name}`, async ({ page }) => {
    await openHarness(page, { mode: 'edit', perf: true, ...scenario });
    const trace = await page.evaluate(() => {
      const hotspot = window.__HARNESS_CALLS__.find((call) => call.method === 'loadHotspots');
      const base64 = window.__HARNESS_CALLS__.find((call) => call.method === 'getImageDataUri');
      const image = window.__HARNESS_IMAGE_REQUESTS__[0] || null;
      const performanceRecord = (window.__SCENE_PERF_RECORDS__ || []).slice(-1)[0] || null;
      return {
        hotspot,
        image,
        base64,
        viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.slice(),
        viewerLoads: window.__HARNESS_VIEWER_LOADS__.slice(),
        performanceRecord,
        errors: window.__HARNESS_ERRORS__.slice()
      };
    });

    const imageWork = scenario.delivery === 'base64' ? trace.base64 : trace.image;
    expect(trace.hotspot).toBeTruthy();
    expect(imageWork).toBeTruthy();
    expect(Math.abs(trace.hotspot.startedAt - imageWork.startedAt)).toBeLessThan(40);
    expect(trace.hotspot.completedAt).toBeGreaterThan(trace.hotspot.startedAt);
    expect(imageWork.completedAt).toBeGreaterThan(imageWork.startedAt);
    if (scenario.delivery !== 'base64') {
      expect(trace.image.crossOriginAtSrc).toBe('anonymous');
    }

    const marks = trace.performanceRecord && trace.performanceRecord.marks;
    expect(marks).toBeTruthy();
    expect(marks.hotspotsStart).toBeGreaterThanOrEqual(marks.sceneStart);
    expect(marks.imagePreparationStart).toBeGreaterThanOrEqual(marks.sceneStart);
    expect(marks.hotspotsEnd).toBeGreaterThanOrEqual(marks.hotspotsStart);
    expect(marks.total - marks.sceneStart).toBeLessThan(430);

    if (scenario.sceneType === '360') {
      expect(trace.viewerCreations).toHaveLength(1);
      expect(trace.viewerCreations[0].createdAt).toBeGreaterThanOrEqual(Math.max(trace.hotspot.completedAt, imageWork.completedAt) - 15);
      expect(marks.pannellumCreateStart).toBeTruthy();
      expect(marks.pannellumLoad).toBeGreaterThanOrEqual(marks.pannellumCreateStart);
    } else {
      expect(trace.viewerCreations).toHaveLength(0);
    }
    expect(trace.errors).toEqual([]);
  });
}

test('single-image base64 starts GAS image and hotspot requests together', async ({ page }) => {
  await openHarness(page, {
    mode: 'public',
    storageMode: 'single',
    delivery: 'base64',
    perf: true,
    hotspotDelay: 260,
    base64Delay: 70
  });
  const result = await page.evaluate(() => {
    const hotspot = window.__HARNESS_CALLS__.find((call) => call.method === 'loadHotspots');
    const image = window.__HARNESS_CALLS__.find((call) => call.method === 'getImageDataUri');
    return {
      startDelta: Math.abs(hotspot.startedAt - image.startedAt),
      viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
      errors: window.__HARNESS_ERRORS__.slice()
    };
  });
  expect(result.startDelta).toBeLessThan(40);
  expect(result.viewerCreations).toBe(1);
  expect(result.errors).toEqual([]);
});

test('fixed direct still tries display after preload failure or timeout, while auto falls back on clear failure', async ({ page }) => {
  await openHarness(page, {
    mode: 'edit',
    delivery: 'direct',
    imageDelay: 30,
    imageOutcome: 'failed',
    hotspotDelay: 80
  });
  let result = await page.evaluate(() => ({
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
    errors: window.__HARNESS_ERRORS__.slice()
  }));
  expect(result).toEqual({ viewerCreations: 1, base64Calls: 0, errors: [] });

  const timeoutStartedAt = Date.now();
  await openJapaneseTour(page, '/?mode=edit&sceneType=360&delivery=direct&imageOutcome=timeout&hotspotDelay=30', { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  const timeoutElapsed = Date.now() - timeoutStartedAt;
  result = await page.evaluate(() => ({
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
    imageOutcomes: window.__HARNESS_IMAGE_REQUESTS__.map((request) => request.outcome),
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
    errors: window.__HARNESS_ERRORS__.slice()
  }));
  expect(timeoutElapsed).toBeGreaterThanOrEqual(3500);
  expect(timeoutElapsed).toBeLessThan(7500);
  expect(result).toEqual({ viewerCreations: 1, imageOutcomes: ['timeout'], base64Calls: 0, errors: [] });

  await openJapaneseTour(page, '/?mode=edit&sceneType=360&delivery=auto&imageDelay=30&imageOutcome=failed&hotspotDelay=80&base64Delay=60', { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.waitForTimeout(180);
  result = await page.evaluate(() => ({
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
    viewerLoads: window.__HARNESS_VIEWER_LOADS__.length,
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
    errors: window.__HARNESS_ERRORS__.slice()
  }));
  expect(result).toEqual({ viewerCreations: 1, viewerLoads: 1, base64Calls: 1, errors: [] });
});

for (const scenario of [
  { name: 'folder 2D', storageMode: 'folder', sceneType: '2D' },
  { name: 'single-image 360', storageMode: 'single', sceneType: '360' }
]) {
  test(`auto preload failure starts Base64 promptly: ${scenario.name}`, async ({ page }) => {
    await openHarness(page, {
      mode: 'edit',
      delivery: 'auto',
      storageMode: scenario.storageMode,
      sceneType: scenario.sceneType,
      imageDelay: 1,
      hotspotDelay: 1
    });
    const baseline = await page.evaluate((currentScenario) => {
      DIRECT_FALLBACK_TIMEOUT_MS = 140;
      window.__HARNESS_IMAGE_BEHAVIOR__ = { queue: [{ delay: 5, outcome: 'failed' }] };
      window.__HARNESS_BEHAVIOR__.loadHotspots = {
        queue: [{ delay: 110, response: { hotspots: [], northOffset: 0 } }]
      };
      window.__HARNESS_BEHAVIOR__.getImageDataUri = { queue: [{ delay: 5 }] };
      window.__HARNESS_BEHAVIOR__.pannellum = { queue: [{ delay: 250, outcome: 'loaded' }] };
      const snapshot = {
        startedAt: performance.now(),
        base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
        viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length
      };
      if (currentScenario.storageMode === 'single') {
        loadSingleImageScene({
          fileId: 'fixture-single-scene',
          imageUrl: 'https://lh3.googleusercontent.com/d/fixture-single-scene=s0'
        });
      } else {
        loadScene(allImages.find((item) => item && item.type !== 'folder'));
      }
      return snapshot;
    }, scenario);
    await page.waitForTimeout(130);
    const result = await page.evaluate((snapshot) => {
      const base64Calls = window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri');
      const fallbackCall = base64Calls[snapshot.base64Calls] || null;
      return {
        base64Calls: base64Calls.length - snapshot.base64Calls,
        fallbackStartDelta: fallbackCall ? fallbackCall.startedAt - snapshot.startedAt : null,
        viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length - snapshot.viewerCreations,
        errors: window.__HARNESS_ERRORS__.slice()
      };
    }, baseline);
    expect(result.base64Calls).toBe(1);
    expect(result.fallbackStartDelta).toBeGreaterThanOrEqual(0);
    expect(result.fallbackStartDelta).toBeLessThan(70);
    expect(result.viewerCreations).toBe(scenario.sceneType === '360' ? 1 : 0);
    expect(result.errors).toEqual([]);
  });
}

test('auto preload hang starts Base64 from the folder scene deadline instead of adding a second timeout', async ({ page }) => {
  await openHarness(page, {
    mode: 'edit',
    delivery: 'auto',
    sceneType: '360',
    perf: true,
    imageDelay: 1,
    hotspotDelay: 1
  });
  const baseline = await page.evaluate(() => {
    DIRECT_FALLBACK_TIMEOUT_MS = 100;
    const originalDestroy = viewer.destroy.bind(viewer);
    viewer.destroy = function () {
      const blockedUntil = performance.now() + 80;
      while (performance.now() < blockedUntil) {}
      return originalDestroy();
    };
    window.__HARNESS_IMAGE_BEHAVIOR__ = { queue: [{ outcome: 'timeout' }] };
    window.__HARNESS_BEHAVIOR__.loadHotspots = {
      queue: [{ delay: 10, response: { hotspots: [], northOffset: 0 } }]
    };
    window.__HARNESS_BEHAVIOR__.getImageDataUri = { queue: [{ delay: 5 }] };
    window.__HARNESS_BEHAVIOR__.pannellum = {
      queue: [
        { delay: 250, outcome: 'loaded' },
        { delay: 20, outcome: 'loaded' }
      ]
    };
    const snapshot = {
      startedAt: performance.now(),
      base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
      viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
      viewerLoads: window.__HARNESS_VIEWER_LOADS__.length
    };
    loadScene(allImages.find((item) => item && item.type !== 'folder'));
    return snapshot;
  });
  await page.waitForFunction((snapshot) => (
    window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length > snapshot.base64Calls
  ), baseline);
  await page.waitForTimeout(20);
  const result = await page.evaluate((snapshot) => {
    const base64Calls = window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri');
    const fallbackCall = base64Calls[snapshot.base64Calls];
    const performanceRecord = (window.__SCENE_PERF_RECORDS__ || []).slice(-1)[0] || null;
    return {
      fallbackStartDelta: fallbackCall.startedAt - snapshot.startedAt,
      base64Calls: base64Calls.length - snapshot.base64Calls,
      viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length - snapshot.viewerCreations,
      viewerLoads: window.__HARNESS_VIEWER_LOADS__.length - snapshot.viewerLoads,
      marks: performanceRecord && performanceRecord.marks,
      errors: window.__HARNESS_ERRORS__.slice()
    };
  }, baseline);
  expect(result.fallbackStartDelta).toBeGreaterThanOrEqual(70);
  expect(result.fallbackStartDelta).toBeLessThan(150);
  expect(result.base64Calls).toBe(1);
  expect(result.viewerCreations).toBe(1);
  expect(result.viewerLoads).toBe(1);
  expect(result.marks.autoFallbackDeadline - result.marks.sceneStart).toBeGreaterThanOrEqual(90);
  expect(result.marks.autoFallbackDeadline - result.marks.sceneStart).toBeLessThan(130);
  expect(result.marks.autoFallbackStart).toBeGreaterThanOrEqual(result.marks.autoFallbackDeadline - 5);
  expect(result.marks.directDisplayStart).toBeUndefined();
  expect(result.errors).toEqual([]);
});

test('auto keeps only the scene-start remainder after preload succeeds and Pannellum stays slow', async ({ page }) => {
  await openHarness(page, { mode: 'edit', delivery: 'auto', sceneType: '360', perf: true, imageDelay: 1, hotspotDelay: 1 });
  const baseline = await page.evaluate(() => {
    DIRECT_FALLBACK_TIMEOUT_MS = 100;
    window.__HARNESS_IMAGE_BEHAVIOR__ = { queue: [{ delay: 70, outcome: 'loaded' }] };
    window.__HARNESS_BEHAVIOR__.loadHotspots = {
      queue: [{ delay: 10, response: { hotspots: [], northOffset: 0 } }]
    };
    window.__HARNESS_BEHAVIOR__.getImageDataUri = { queue: [{ delay: 5 }] };
    window.__HARNESS_BEHAVIOR__.pannellum = {
      queue: [
        { delay: 240, outcome: 'loaded' },
        { delay: 20, outcome: 'loaded' }
      ]
    };
    const snapshot = {
      startedAt: performance.now(),
      base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
      viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length
    };
    loadScene(allImages.find((item) => item && item.type !== 'folder'));
    return snapshot;
  });
  await page.waitForFunction((snapshot) => (
    window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length > snapshot.base64Calls
  ), baseline);
  const result = await page.evaluate((snapshot) => {
    const base64Calls = window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri');
    const record = (window.__SCENE_PERF_RECORDS__ || []).slice(-1)[0] || null;
    return {
      fallbackStartDelta: base64Calls[snapshot.base64Calls].startedAt - snapshot.startedAt,
      base64Calls: base64Calls.length - snapshot.base64Calls,
      viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length - snapshot.viewerCreations,
      marks: record && record.marks,
      errors: window.__HARNESS_ERRORS__.slice()
    };
  }, baseline);
  expect(result.fallbackStartDelta).toBeGreaterThanOrEqual(70);
  expect(result.fallbackStartDelta).toBeLessThan(150);
  expect(result.base64Calls).toBe(1);
  expect(result.viewerCreations).toBe(1);
  expect(result.marks.directDisplayStart).toBeGreaterThanOrEqual(result.marks.sceneStart);
  expect(result.marks.autoFallbackStart).toBeGreaterThanOrEqual(result.marks.autoFallbackDeadline - 5);
  expect(result.errors).toEqual([]);
});

for (const scenario of [
  { name: 'folder 360', storageMode: 'folder', sceneType: '360' },
  { name: 'folder 2D', storageMode: 'folder', sceneType: '2D' },
  { name: 'single-image 360', storageMode: 'single', sceneType: '360' }
]) {
  test(`auto direct success before the deadline cancels Base64: ${scenario.name}`, async ({ page }) => {
    await openHarness(page, {
      mode: 'edit',
      delivery: 'auto',
      storageMode: scenario.storageMode,
      sceneType: scenario.sceneType,
      perf: true,
      imageDelay: 1,
      hotspotDelay: 1
    });
    const baseline = await page.evaluate((currentScenario) => {
      DIRECT_FALLBACK_TIMEOUT_MS = 100;
      window.__HARNESS_IMAGE_BEHAVIOR__ = { queue: [{ delay: 5, outcome: 'loaded' }] };
      window.__HARNESS_BEHAVIOR__.loadHotspots = {
        queue: [{ delay: 5, response: { hotspots: [], northOffset: 0 } }]
      };
      window.__HARNESS_BEHAVIOR__.pannellum = { queue: [{ delay: 10, outcome: 'loaded' }] };
      const snapshot = {
        base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
        viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length
      };
      if (currentScenario.storageMode === 'single') {
        loadSingleImageScene({
          fileId: 'fixture-single-scene',
          imageUrl: 'https://lh3.googleusercontent.com/d/fixture-single-scene=s0'
        });
      } else {
        loadScene(allImages.find((item) => item && item.type !== 'folder'));
      }
      return snapshot;
    }, scenario);
    await page.waitForFunction(() => !isSwitching);
    await page.waitForTimeout(130);
    const result = await page.evaluate((snapshot) => {
      const record = (window.__SCENE_PERF_RECORDS__ || []).slice(-1)[0] || null;
      return {
        base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length - snapshot.base64Calls,
        viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length - snapshot.viewerCreations,
        marks: record && record.marks,
        errors: window.__HARNESS_ERRORS__.slice()
      };
    }, baseline);
    expect(result.base64Calls).toBe(0);
    expect(result.viewerCreations).toBe(scenario.sceneType === '360' ? 1 : 0);
    expect(result.marks.directDisplayStart).toBeGreaterThanOrEqual(result.marks.sceneStart);
    expect(result.marks.autoFallbackStart).toBeUndefined();
    expect(result.errors).toEqual([]);
  });
}

test('auto fallback queues until a loading Pannellum 2.5.6 viewer can change scenes', async ({ page }) => {
  await openHarness(page, { mode: 'edit', delivery: 'auto', imageDelay: 20, hotspotDelay: 20 });
  const initial = await page.evaluate(() => ({
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
    viewerLoads: window.__HARNESS_VIEWER_LOADS__.length,
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length
  }));
  await page.evaluate(() => {
    DIRECT_FALLBACK_TIMEOUT_MS = 70;
    window.__HARNESS_BEHAVIOR__.pannellum = {
      queue: [
        { delay: 180, outcome: 'loaded' },
        { delay: 20, outcome: 'loaded' }
      ]
    };
    window.__HARNESS_BEHAVIOR__.getImageDataUri = {
      queue: [{
        delay: 10,
        response: {
          success: true,
          imageUrl: 'data:image/svg+xml;charset=utf-8,%3Csvg%20data-route%3D%22fallback-route%22%3E%3C%2Fsvg%3E'
        }
      }]
    };
    loadScene(allImages.find((item) => item && item.type !== 'folder'));
  });
  await page.waitForFunction((baseline) => (
    !isSwitching &&
    window.__HARNESS_VIEWER_LOADS__.length - baseline.viewerLoads === 2 &&
    window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length - baseline.base64Calls === 1
  ), initial);
  const result = await page.evaluate((baseline) => ({
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length - baseline.viewerCreations,
    viewerLoads: window.__HARNESS_VIEWER_LOADS__.length - baseline.viewerLoads,
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length - baseline.base64Calls,
    currentScene: viewer && typeof viewer.getScene === 'function' ? viewer.getScene() : '',
    panoramas: window.__HARNESS_VIEWER_LOADS__.slice(baseline.viewerLoads).map((load) => load.panorama),
    errors: window.__HARNESS_ERRORS__.slice()
  }), initial);
  expect(result.viewerCreations).toBe(1);
  expect(result.viewerLoads).toBe(2);
  expect(result.base64Calls).toBe(1);
  expect(result.currentScene).toMatch(/^__delivery_/);
  expect(result.panoramas).toHaveLength(2);
  expect(result.panoramas[0]).not.toContain('fallback-route');
  expect(result.panoramas[1]).toContain('fallback-route');
  expect(result.errors).toEqual([]);
});

test('an auto fallback response from an older generation never creates or replaces the newer viewer', async ({ page }) => {
  await openHarness(page, { mode: 'edit', delivery: 'auto', sceneType: '360', imageDelay: 1, hotspotDelay: 1 });
  const baseline = await page.evaluate(() => {
    DIRECT_FALLBACK_TIMEOUT_MS = 50;
    window.__HARNESS_IMAGE_BEHAVIOR__ = {
      queue: [
        { outcome: 'timeout' },
        { delay: 5, outcome: 'loaded' }
      ]
    };
    window.__HARNESS_BEHAVIOR__.loadHotspots = {
      queue: [
        { delay: 10, response: { hotspots: [{ id: 'old', label: 'OLD', pitch: 0, yaw: 0 }], northOffset: 0 } },
        { delay: 5, response: { hotspots: [{ id: 'new', label: 'NEW', pitch: 1, yaw: 1 }], northOffset: 0 } }
      ]
    };
    window.__HARNESS_BEHAVIOR__.getImageDataUri = {
      queue: [{
        delay: 180,
        response: {
          success: true,
          imageUrl: 'data:image/svg+xml;charset=utf-8,%3Csvg%20data-route%3D%22old-fallback%22%3E%3C%2Fsvg%3E'
        }
      }]
    };
    window.__HARNESS_BEHAVIOR__.pannellum = { queue: [{ delay: 15, outcome: 'loaded' }] };
    const snapshot = {
      viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
      viewerLoads: window.__HARNESS_VIEWER_LOADS__.length,
      base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length
    };
    const scenes = allImages.filter((item) => item && item.type !== 'folder');
    loadScene(scenes[1]);
    setTimeout(function () { loadScene(scenes[0]); }, 70);
    return snapshot;
  });
  await page.waitForFunction(() => !isSwitching && currentFileId === 'fixture-scene-360');
  await page.waitForTimeout(220);
  const result = await page.evaluate((snapshot) => ({
    currentFileId,
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length - snapshot.viewerCreations,
    viewerLoads: window.__HARNESS_VIEWER_LOADS__.slice(snapshot.viewerLoads).map((load) => ({
      panorama: load.panorama,
      hotspotLabels: load.hotspotLabels
    })),
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length - snapshot.base64Calls,
    errors: window.__HARNESS_ERRORS__.slice()
  }), baseline);
  expect(result.currentFileId).toBe('fixture-scene-360');
  expect(result.viewerCreations).toBe(1);
  expect(result.viewerLoads).toHaveLength(1);
  expect(result.viewerLoads[0].panorama).not.toContain('old-fallback');
  expect(result.viewerLoads[0].hotspotLabels).toEqual(['NEW']);
  expect(result.base64Calls).toBe(1);
  expect(result.errors).toEqual([]);
});

test('new scene generation discards older image and GAS completions', async ({ page }) => {
  await openHarness(page, { mode: 'edit', delivery: 'direct', imageDelay: 20, hotspotDelay: 20, perf: true });
  const initialViewerCount = await page.evaluate(() => window.__HARNESS_VIEWER_CREATIONS__.length);
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.loadHotspots = {
      queue: [
        {
          delay: 240,
          response: { hotspots: [{ id: 'old', label: 'OLD', pitch: 0, yaw: 0, markerShape: 'circle', markerColor: 'red', markerIcon: 'info' }], northOffset: 0 }
        },
        {
          delay: 35,
          response: { hotspots: [{ id: 'new', label: 'NEW', pitch: 1, yaw: 1, markerShape: 'circle', markerColor: 'blue', markerIcon: 'info' }], northOffset: 0 }
        }
      ]
    };
    window.__HARNESS_IMAGE_BEHAVIOR__ = {
      queue: [
        { delay: 220, outcome: 'loaded' },
        { delay: 20, outcome: 'loaded' }
      ]
    };
    const scenes = allImages.filter((item) => item.type !== 'folder');
    loadScene(scenes[1]);
    setTimeout(function () { loadScene(scenes[0]); }, 10);
  });
  await page.waitForFunction(() => !isSwitching && currentFileId === 'fixture-scene-360');
  await page.waitForTimeout(280);
  const result = await page.evaluate(() => ({
    currentFileId,
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
    lastLabels: (window.__HARNESS_VIEWER_CREATIONS__.slice(-1)[0] || {}).hotspotLabels || [],
    discardedLoads: window.__HARNESS_VIEWER_LOADS__.filter((load) => load.discarded).length,
    perfRecords: (window.__SCENE_PERF_RECORDS__ || []).map((record) => ({
      status: record.status,
      finished: !!record.finished,
      hasTotal: !!(record.marks && Object.prototype.hasOwnProperty.call(record.marks, 'total'))
    })),
    errors: window.__HARNESS_ERRORS__.slice()
  }));
  expect(result.currentFileId).toBe('fixture-scene-360');
  expect(result.viewerCreations - initialViewerCount).toBe(1);
  expect(result.lastLabels).toEqual(['NEW']);
  expect(result.perfRecords.some((record) => record.status === 'superseded')).toBe(true);
  expect(result.perfRecords.every((record) => record.finished && record.hasTotal)).toBe(true);
  expect(result.errors).toEqual([]);
});

test('base64 generation discards older GAS image and hotspot responses before 2D display', async ({ page }) => {
  await openHarness(page, { mode: 'edit', sceneType: '2D', delivery: 'base64', base64Delay: 20, hotspotDelay: 20 });
  // Force two network completions so this still exercises stale-response rejection.
  await page.evaluate(() => clearBase64ImageCache());
  const initial = await page.evaluate(() => ({
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length
  }));
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.loadHotspots = {
      queue: [
        {
          delay: 240,
          response: { hotspots: [{ id: 'old', label: 'OLD', pitch: 0, yaw: 0, markerShape: 'circle', markerColor: 'red', markerIcon: 'info' }], northOffset: 0 }
        },
        {
          delay: 35,
          response: { hotspots: [{ id: 'new', label: 'NEW', pitch: 1, yaw: 1, markerShape: 'circle', markerColor: 'blue', markerIcon: 'info' }], northOffset: 0 }
        }
      ]
    };
    window.__HARNESS_BEHAVIOR__.getImageDataUri = {
      queue: [
        { delay: 220 },
        { delay: 25 }
      ]
    };
    const scenes = allImages.filter((item) => item.type !== 'folder');
    loadScene(scenes[1]);
    setTimeout(function () { loadScene(scenes[0]); }, 10);
  });
  await page.waitForFunction(() => !isSwitching && currentFileId === 'fixture-scene-2d');
  await page.waitForTimeout(280);
  const result = await page.evaluate(() => ({
    currentFileId,
    current2DLabels: current2DHotspots.map((hotspot) => hotspot.label),
    viewerCreations: window.__HARNESS_VIEWER_CREATIONS__.length,
    base64Calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getImageDataUri').length,
    flatMapVisible: getComputedStyle(document.getElementById('flat-map-container')).display !== 'none',
    errors: window.__HARNESS_ERRORS__.slice()
  }));
  expect(result.currentFileId).toBe('fixture-scene-2d');
  expect(result.current2DLabels).toEqual(['NEW']);
  expect(result.viewerCreations - initial.viewerCreations).toBe(0);
  expect(result.base64Calls - initial.base64Calls).toBe(2);
  expect(result.flatMapVisible).toBe(true);
  expect(result.errors).toEqual([]);
});

test('performance records are absent unless perf=1 and contain no URLs or scene IDs', async ({ page }) => {
  const performanceLogs = [];
  page.on('console', (message) => {
    if (message.text().startsWith('[scene-perf]')) performanceLogs.push(message.text());
  });
  await openHarness(page, { mode: 'public', delivery: 'direct' });
  expect(await page.evaluate(() => (window.__SCENE_PERF_RECORDS__ || []).length)).toBe(0);
  expect(performanceLogs).toHaveLength(0);

  await openJapaneseTour(page, '/?mode=public&sceneType=360&delivery=direct&perf=1&imageDelay=20&hotspotDelay=20', { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  const serialized = await page.evaluate(() => JSON.stringify((window.__SCENE_PERF_RECORDS__ || []).slice(-1)[0] || null));
  for (const mark of [
    'sceneStart',
    'imagePreparationStart',
    'hotspotsStart',
    'hotspotsEnd',
    'imagePreloadComplete',
    'pannellumCreateStart',
    'pannellumLoad',
    'total'
  ]) {
    expect(serialized).toContain(mark);
  }
  expect(serialized).not.toContain('fixture-scene');
  expect(serialized).not.toContain('googleusercontent');
  expect(serialized).not.toContain('data:image');
  expect(performanceLogs).toHaveLength(1);
  const loggedRecord = JSON.parse(performanceLogs[0].slice('[scene-perf] '.length));
  expect(loggedRecord.status).toBe('loaded');
  expect(loggedRecord.duration).toBeGreaterThan(0);
  expect(loggedRecord.marks.hotspotsEnd).toBeGreaterThanOrEqual(0);
});
