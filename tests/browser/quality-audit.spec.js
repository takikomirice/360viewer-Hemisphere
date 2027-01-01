const { openJapaneseTour } = require('./language');
const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');

let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

test('panorama starts still so markers remain available to point at and read', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  expect(await page.evaluate(() => createPannellumViewerConfig('fixture', [], null).autoRotate)).toBe(0);
});

test('default delivery automatically recovers when a Drive direct image is unavailable', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360&imageOutcome=failed');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await expect(page.locator('#loading')).toBeHidden();
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length)).toBe(1);
});

for (const mode of ['public', 'edit']) {
  test(`startup ${mode} uses the appropriate listing freshness and refresh always synchronizes`, async ({ page }) => {
    await openJapaneseTour(page, `/?mode=${mode}&sceneType=360`);
    await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
    expect(await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'getConfig').args[1])).toBe(mode === 'edit');
    await page.locator('#scene-list-toggle').click();
    await page.getByRole('button', { name: 'シーン一覧を更新', exact: true }).click();
    expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getConfig').at(-1).args[1])).toBe(true);
  });
}

test('opt-in startup timing includes config and records the first display only', async ({ page }) => {
  const logs = [];
  page.on('console', message => { if (message.text().startsWith('[app-perf]')) logs.push(message.text()); });
  await openJapaneseTour(page, '/?mode=public&sceneType=360&perf=1');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  expect(logs).toHaveLength(1);
  const record = JSON.parse(logs[0].slice('[app-perf] '.length));
  expect(record.status).toBe('loaded');
  expect(record.configDuration).toBeGreaterThanOrEqual(0);
  expect(record.duration).toBeGreaterThanOrEqual(record.configDuration);
  expect(logs[0]).not.toMatch(/https:|fixture-scene|editToken|__actor|playwright-owner/);
  await page.locator('#scene-list-toggle').click();
  await page.locator('.scene-item-name').nth(1).click();
  await expect(page.locator('#loading')).toBeHidden();
  expect(logs).toHaveLength(1);
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  expect(logs).toHaveLength(1);
});

test('compatible quality is sent to GAS and opt-in transfer diagnostics omit URLs and file IDs', async ({ page }) => {
  const logs = [];
  page.on('console', message => { if (message.text().startsWith('[image-delivery]')) logs.push(message.text()); });
  await openJapaneseTour(page, '/?mode=public&sceneType=360&delivery=base64&quality=high&perf=1');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  const args = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'getImageDataUri').args);
  expect(args[2]).toBe('high');
  expect(logs).toHaveLength(1);
  expect(logs[0]).not.toMatch(/data:|https:|fixture-scene/);
  expect(JSON.parse(logs[0].slice('[image-delivery] '.length))).toMatchObject({ requestedQuality: 'high', characters: expect.any(Number) });
});

test('quiz answer and close work by keyboard without leaking focus or the hidden answer link', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(() => {
    const hotspot = {
      markerIcon: 'quiz', label: '校内クイズ', description: '質問です|答えです', linkUrl: 'https://example.com/'
    };
    viewer.addHotSpot({
      id: 'quiz-test-marker', pitch: 0, yaw: 0, cssClass: 'hs-marker',
      createTooltipFunc: buildMarkerElement, createTooltipArgs: hotspot,
      clickHandlerFunc: onMarkerClick, clickHandlerArgs: hotspot
    });
  });
  const marker = page.getByRole('button', { name: '校内クイズを開く', exact: true });
  await marker.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'クイズ', exact: true });
  const flip = page.getByRole('button', { name: '答えを見る', exact: true });
  await expect(dialog).toBeVisible();
  await expect(flip).toBeFocused();
  await expect(page.getByRole('link', { name: 'さらに詳しく' })).toHaveCount(0);
  await flip.press('Enter');
  await expect(page.getByRole('link', { name: 'さらに詳しく' })).toBeVisible();
  await expect(page.getByRole('button', { name: '問題に戻る' })).toBeFocused();
  await page.getByRole('button', { name: '問題に戻る' }).press('Space');
  await expect(page.getByRole('link', { name: 'さらに詳しく' })).toHaveCount(0);
  await page.getByRole('button', { name: '答えを見る' }).press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'クイズを閉じる' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(marker).toBeFocused();
});

for (const storageMode of ['folder', 'single']) {
  test(`failed direct image has a one-click compatible retry without reloading config: ${storageMode}`, async ({ page }) => {
    await openJapaneseTour(page, `/?mode=public&sceneType=360&storageMode=${storageMode}&delivery=direct&viewerOutcome=failed`);
    const retry = page.getByRole('button', { name: '互換表示で再試行', exact: true });
    await expect(retry).toBeVisible();
    await page.evaluate(() => { window.__HARNESS_BEHAVIOR__.pannellum = { outcome: 'loaded' }; });
    await retry.click();
    await expect(page.locator('#loading')).toBeHidden();
    const calls = await page.evaluate(() => window.__HARNESS_CALLS__.map(call => call.method));
    expect(calls.filter(method => method === 'getConfig')).toHaveLength(1);
    expect(calls.filter(method => method === 'getImageDataUri')).toHaveLength(1);
  });
}

test('compatible images reuse recent visits and refresh invalidates them', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360&delivery=base64');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(async () => {
    const scenes = allImages.filter(item => item.type !== 'folder');
    const load = id => new Promise((resolve, reject) => loadBase64ImageForScene(id, resolve, reject));
    await load(scenes[1].id);
    await load(scenes[0].id);
  });
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length)).toBe(2);
  await page.locator('#scene-list-toggle').click();
  await page.getByRole('button', { name: 'シーン一覧を更新', exact: true }).click();
  await page.waitForFunction(() => !isRefreshingSceneList);
  await page.evaluate(() => new Promise((resolve, reject) => loadBase64ImageForScene(currentFileId, resolve, reject)));
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length)).toBe(3);
});

test('compatible image requests share in-flight work and failures allow retry', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360&delivery=direct');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  const result = await page.evaluate(async () => {
    const load = () => new Promise(resolve => loadBase64ImageForScene(currentFileId, () => resolve('loaded'), () => resolve('failed')));
    __HARNESS_BEHAVIOR__.getImageDataUri = { outcome: 'failure', delay: 50 };
    const failed = await Promise.all([load(), load()]);
    __HARNESS_BEHAVIOR__.getImageDataUri = { delay: 50 };
    const retried = await Promise.all([load(), load()]);
    return { failed, retried, calls: __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length };
  });
  expect(result).toEqual({ failed: ['failed', 'failed'], retried: ['loaded', 'loaded'], calls: 2 });
});

test('compatible image cache expires, evicts least recently used entries and respects its size limit', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360&delivery=direct');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  const result = await page.evaluate(async () => {
    const load = id => new Promise((resolve, reject) => loadBase64ImageForScene(id, resolve, reject));
    BASE64_IMAGE_CACHE_MAX_ENTRIES = 2;
    await load('a'); await load('b'); await load('a'); await load('c'); await load('b');
    const afterEviction = __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length;
    base64ImageCache.forEach(entry => { entry.expiresAt = 0; });
    await load('b');
    const afterExpiry = __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length;
    clearBase64ImageCache();
    BASE64_IMAGE_CACHE_MAX_CHARS = 1;
    await load('large'); await load('large');
    return { afterEviction, afterExpiry, total: __HARNESS_CALLS__.filter(c => c.method === 'getImageDataUri').length, retained: base64ImageCache.size };
  });
  expect(result).toEqual({ afterEviction: 4, afterExpiry: 5, total: 7, retained: 0 });
});

test('scene and folder navigation use keyboard buttons and scene actions restore focus', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=edit&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.locator('#scene-list-toggle').click();
  const scene = page.locator('.scene-item').nth(1);
  const sceneId = await scene.getAttribute('data-id');
  await scene.locator('.scene-item-name').press('Enter');
  await expect(scene).toHaveClass(/active/);
  await page.waitForFunction(id => currentFileId === id && !isSwitching, sceneId);
  await page.locator('#mode-toggle').click();
  await page.locator('#scene-list-toggle').click();
  const actions = scene.getByRole('button', { name: /の操作$/ });
  await actions.press('Enter');
  await expect(page.locator('#scene-context-menu button:enabled').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(actions).toBeFocused();
  const folder = page.locator('.scene-folder-item').first();
  await expect(folder).toHaveAttribute('role', 'button');
  await folder.press('Space');
  await expect.poll(() => page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder').length)).toBe(1);
});

test('editing a marker by keyboard offers a cancellable delete and sends only a confirmed delete', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=edit&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(() => {
    const hotspot = { id: 'delete-test', fileId: currentFileId, _pannellumId: 'delete-test', markerIcon: 'info', label: '確認対象', description: '保持するデータ' };
    viewer.addHotSpot({ id: hotspot.id, pitch: 0, yaw: 0, cssClass: 'hs-marker', createTooltipFunc: buildMarkerElement, createTooltipArgs: hotspot, clickHandlerFunc: onMarkerClick, clickHandlerArgs: hotspot });
  });
  await page.locator('#mode-toggle').click();
  const marker = page.getByRole('button', { name: '確認対象を開く', exact: true });
  await page.setViewportSize({ width: 320, height: 300 });
  await marker.press('Shift+F10');
  await expect(page.locator('#hs-ctx-edit-btn')).toBeFocused();
  const actions = page.locator('#hotspot-context-menu button');
  await expect(actions).toHaveText(['', '', '']);
  const boxes = await actions.evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().toJSON()));
  for (const [i, name] of ['編集', '移動', '削除'].entries()) {
    await expect(actions.nth(i)).toHaveAccessibleName(name);
    await expect(actions.nth(i)).toHaveAttribute('title', name);
    await expect(actions.nth(i).locator('svg[aria-hidden="true"]')).toBeVisible();
    await expect(actions.nth(i)).toBeInViewport({ ratio: 1 });
    expect(boxes[i].top).toBe(boxes[0].top);
    expect(Math.min(boxes[i].width, boxes[i].height)).toBeGreaterThanOrEqual(44);
    if (i) expect(boxes[i].left).toBeGreaterThan(boxes[i - 1].right);
  }
  await page.locator('#hs-ctx-delete-btn').click();
  const confirmation = page.getByRole('alertdialog', { name: '削除の確認', exact: true });
  await expect(confirmation).toContainText('確認対象');
  await expect(confirmation.getByRole('button', { name: 'キャンセル', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'deleteHotspot').length)).toBe(0);
  await expect(marker).toBeFocused();
  await marker.press('ContextMenu');
  await page.locator('#hs-ctx-delete-btn').click();
  await confirmation.getByRole('button', { name: '削除する', exact: true }).click();
  await expect.poll(() => page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'deleteHotspot').length)).toBe(1);
  await expect(marker).toHaveCount(0);
});

for (const [method, style, ja, en] of [
  ['deleteHotspot', 'warning', 'ホットスポットを削除しました。 古い添付ファイルの整理に失敗しました。',
    'Hotspot deleted. Some old attachments could not be removed.'],
  ['deleteImageFile', 'warning', '写真を削除しました。 関連データの一部を削除できませんでした。',
    'Photo deleted. Some related data could not be deleted.'],
  ['updateSceneSettings', 'error', '設定は保存しましたが、キャッシュ更新に失敗しました。',
    'Settings saved, but the cache could not be refreshed.'],
  ['uploadImageToDrive', 'error', '1 件アップロード完了 （1 件は後処理が部分成功）',
    'Uploaded 1 file. 1 file was saved but not fully processed.']
]) {
  test(`${method} localizes partial success without exposing server warnings`, async ({ page }) => {
    await openJapaneseTour(page, '/?mode=edit&sceneType=360');
    await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
    await page.locator('#mode-toggle').click();
    await page.evaluate(method => {
      const response = { success: true, partialSuccess: true, warning: 'private-warning-73' };
      __HARNESS_BEHAVIOR__[method] = { response };
      const image = allImages.find(i => i.type === '2D');
      if (method === 'deleteHotspot') {
        hotspotContextTarget = { id: 'cleanup-test', fileId: currentFileId, label: '確認対象' };
        onHotspotDeleteClick();
      } else if (method === 'deleteImageFile') {
        requestSceneDelete(image);
      } else if (method === 'updateSceneSettings') {
        response.scene = { ...image, name: 'Edited' };
        openSceneSettingsModal(image);
      } else {
        response.file = { ...image, id: 'upload-test', name: 'fixture.png' };
      }
    }, method);
    if (method === 'uploadImageToDrive') {
      await page.locator('#scene-list-toggle').click();
      await page.locator('#upload-btn').click();
      await page.locator('#upload-file-input').setInputFiles({
        name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from('fixture')
      });
      await page.locator('#upload-confirm-btn').click();
    } else if (method === 'updateSceneSettings') {
      await expect(page.locator('#scene-settings-save-btn')).toBeEnabled();
      await page.locator('#scene-settings-name').fill('Edited');
      await page.locator('#scene-settings-save-btn').click();
    } else {
      await page.getByRole('alertdialog').getByRole('button', { name: '削除する', exact: true }).click();
    }
    const toast = page.locator('#toast-msg');
    await expect(toast).toHaveText(ja);
    await expect(toast).toBeVisible();
    await expect(page.locator('#toast')).toHaveClass(new RegExp(style));
    await expect(page.locator('body')).not.toContainText('private-warning-73');
    await page.evaluate(() => I18n.setLanguage('en'));
    await expect(toast).toHaveText(en);
    await expect(page.locator('body')).not.toContainText('private-warning-73');
    expect(await page.evaluate(method => __HARNESS_CALLS__.filter(c => c.method === method).length, method)).toBe(1);
  });
}

test('scene deletion requires edit mode and its confirmation can be cancelled on a narrow screen', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=edit&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.locator('#scene-list-toggle').click();
  const actions = page.locator('.scene-menu-button').first();
  await actions.press('Enter');
  await expect(page.getByRole('button', { name: '写真を削除', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.locator('#mode-toggle').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await actions.press('Enter');
  await page.getByRole('button', { name: '写真を削除', exact: true }).click();
  const confirmation = page.getByRole('alertdialog', { name: '削除の確認', exact: true });
  await expect(confirmation).toBeVisible();
  const bounds = await confirmation.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await confirmation.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'deleteImageFile').length)).toBe(0);
});

test('2D viewing hides the inactive gyro control', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=2D');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await expect(page.locator('#gyro-toggle-btn')).toBeHidden();
  await expect(page.locator('#gyro-toggle-btn')).toBeDisabled();
});

test('gyro is unavailable when the viewer does not support orientation despite a browser API', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(() => {
    viewer.isOrientationSupported = () => false;
    syncSceneActionButtons();
  });
  await expect(page.locator('#gyro-toggle-btn')).toBeHidden();
  await expect(page.locator('#gyro-toggle-btn')).toBeDisabled();
});

test('gyro stays off when orientation startup does not activate the viewer', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(() => {
    viewer.isOrientationSupported = () => true;
    viewer.isOrientationActive = () => false;
    viewer.startOrientation = () => {};
    syncSceneActionButtons();
  });
  await page.locator('#gyro-toggle-btn').click();
  await expect(page.locator('#gyro-toggle-btn')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#gyro-toggle-btn')).toBeEnabled({ timeout: 5000 });
});

test('gyro reflects delayed viewer activation and stops when entering edit mode', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=edit&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(() => {
    let active = false;
    viewer.isOrientationSupported = () => true;
    viewer.isOrientationActive = () => active;
    viewer.startOrientation = () => { setTimeout(() => { active = true; }, 120); };
    viewer.stopOrientation = () => { active = false; };
    syncSceneActionButtons();
  });
  const gyro = page.locator('#gyro-toggle-btn');
  await gyro.click();
  await expect(gyro).toHaveAttribute('aria-pressed', 'true');
  await expect(gyro).toBeEnabled();
  await page.locator('#mode-toggle').click();
  await expect(gyro).toBeHidden();
  await expect(gyro).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => viewer.isOrientationActive())).toBe(false);
});

test('late gyro permission cannot activate a changed scene and duplicate requests are suppressed', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(() => {
    window.__gyroCalls = { permission: 0, start: 0 };
    DeviceOrientationEvent.requestPermission = () => {
      __gyroCalls.permission++;
      return new Promise(resolve => { window.__resolveGyroPermission = resolve; });
    };
    viewer.isOrientationSupported = () => true;
    viewer.isOrientationActive = () => false;
    viewer.startOrientation = () => { __gyroCalls.start++; };
    syncSceneActionButtons();
    toggleGyro();
    toggleGyro();
  });
  expect(await page.evaluate(() => __gyroCalls.permission)).toBe(1);
  await expect(page.locator('#gyro-toggle-btn')).toBeDisabled();
  await page.evaluate(async () => {
    stopGyroIfActive('load-scene');
    sceneLoadGeneration++;
    __resolveGyroPermission('granted');
    await Promise.resolve();
  });
  expect(await page.evaluate(() => __gyroCalls.start)).toBe(0);
  await expect(page.locator('#gyro-toggle-btn')).toHaveAttribute('aria-pressed', 'false');
});

test('quiz attachments render, support photo enlargement, and discard delayed media after close', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.evaluate(() => onMarkerClick({ clientX: 190, clientY: 220 }, { id: 'media-quiz', fileId: currentFileId, markerIcon: 'quiz', label: '写真のクイズ', description: '何が見えますか？|校舎', photoId: 'quiz-photo', audioId: 'quiz-audio' }));
  const quiz = page.getByRole('dialog', { name: 'クイズ', exact: true });
  await expect(quiz.getByRole('button', { name: '写真を拡大表示', exact: true })).toBeVisible();
  await expect(quiz.locator('audio')).toHaveAttribute('src', /^data:audio\//);
  await quiz.getByRole('button', { name: '写真を拡大表示', exact: true }).click();
  await expect(page.locator('#photo-lightbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(quiz).toBeVisible();
  await page.getByRole('button', { name: 'クイズを閉じる' }).click();
  await expect(page.locator('#active-info-popup')).toHaveCount(0);
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.getHotspotAudioData = { delay: 120 };
    __HARNESS_BEHAVIOR__.getHotspotPhotoDataUri = { delay: 120 };
    onMarkerClick({ clientX: 190, clientY: 220 }, { id: 'late-quiz', fileId: currentFileId, markerIcon: 'quiz', label: '遅いクイズ', description: '質問|答え', photoId: 'late-photo', audioId: 'late-audio' });
    closeQuizModal();
  });
  await page.waitForTimeout(180);
  await expect(page.locator('#active-info-popup')).toHaveCount(0);
  await expect(quiz).toBeHidden();
});

test('写真の選択・前後移動・フォルダ移動後もキーボード操作を継続できる', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  const toggle = page.locator('#scene-list-toggle');
  await toggle.press('Enter');
  await page.locator('.scene-item-name').last().press('Enter');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(toggle).toBeFocused();
  const prev = page.locator('#scene-prev');
  await prev.press('Space');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(prev).toBeFocused();
  await toggle.press('Enter');
  await page.locator('.scene-folder-item').press('Enter');
  await expect(page.locator('#sidebar-back-btn')).toBeVisible();
  await expect(page.locator('.scene-item-name').first()).toBeFocused();
  await page.locator('#sidebar-back-btn').press('Enter');
  await expect(page.locator('.scene-item-name').first()).toBeFocused();
});

for (const sceneType of ['360', '2D']) {
  test(`編集中の案内とモード表示を押しても写真に追加しない ${sceneType}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openJapaneseTour(page, '/?mode=edit&sceneType=' + sceneType);
    await expect(page.locator('#loading')).toBeHidden();
    await page.locator('#mode-toggle').click();
    for (const selector of ['#edit-banner', '#mode-badge']) {
      const rect = await page.locator(selector).boundingBox();
      await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await expect(page.locator('#hotspot-popup')).toBeHidden();
    }
  });
}
