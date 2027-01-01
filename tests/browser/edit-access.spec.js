const { openJapaneseTour } = require('./language');
const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');

let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

async function open(page, query) {
  await openJapaneseTour(page, '/?' + query);
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true' && sceneDisplayReady);
}

for (const query of ['mode=public&role=owner', 'mode=internal', 'mode=edit&role=viewer',
  'mode=edit&editKey=', 'mode=edit&__editToken=old', 'mode=edit&deliveryLab=1']) {
  test('view only, no actor or protected RPC for ' + query, async ({ page }) => {
    await open(page, query);
    await expect(page.locator('#mode-toggle')).toBeHidden();
    expect(await page.evaluate(() => [canEdit, canManage, actorKey])).toEqual([false, false, '']);
    const calls = await page.evaluate(() => __HARNESS_CALLS__);
    expect(JSON.stringify(calls)).not.toMatch(/__actor|prepareSceneThumbnail|listMembers|Classroom/);
    expect(typeof calls.find(call => call.method === 'loadHotspots').args[0]).toBe('string');
  });
}

for (const [storage, type] of [['folder', '360'], ['folder', '2D'], ['single', '360']]) {
  test('editor gets only scene-specific actions and new hotspot IDs in ' + storage + ' ' + type, async ({ page }) => {
    await open(page, 'mode=edit&role=editor&storageMode=' + storage + '&sceneType=' + type);
    await page.locator('#mode-toggle').click();
    await expect(page.locator('#upload-btn:visible, .scene-menu-button, .scene-drag-handle, #bulk-input-group:visible, ' +
      '.hotspot-folder-button:visible, #drive-folder-actions:visible')).toHaveCount(0);
    const request = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'loadHotspots').args[0]);
    expect(request).toEqual({ fileId: expect.any(String), hotspotFileId: storage === 'single' ? '' : request.fileId,
      __actor: 'playwright-editor' });
    if (storage === 'single') expect(request.fileId).toBe('fixture-single-scene');
    await page.evaluate(() => {
      __HARNESS_BEHAVIOR__.loadHotspots = { response: { editableIds: ['own'], hotspots: [] } };
      return new Promise(resolve => loadHotspotsCached(currentFileId, resolve, resolve, 'scene'));
    });
    const checks = await page.evaluate(() => {
      const other = { id: 'other' };
      openHotspotContextMenu({}, other);
      onHotspotEditClick({}, other);
      const denied = !hotspotContextTarget && !isHotspotFormSessionActive() && !startHotspotMovePreview(other);
      return [denied, canEditHotspot({ id: 'own' }), Object.keys(hotspotCacheByFileId).length];
    });
    expect(checks).toEqual([true, true, 0]);
    await page.evaluate(() => { pendingPitch = pendingYaw = 0; openPopup(100, 100); setPopupMode('info'); });
    await page.locator('#input-label').fill('新規');
    await page.locator('#btn-save').click();
    await expect(page.locator('#hotspot-popup')).toBeHidden();
    expect(await page.evaluate(() => editableHotspotIds.size)).toBe(2);
    expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
  });
}

for (const type of ['360', '2D']) {
  test('read-only markers cannot move an editor away from an active move in ' + type, async ({ page }) => {
    await open(page, 'mode=edit&role=editor&sceneType=' + type);
    await page.locator('#mode-toggle').click();
    const state = await page.evaluate(() => {
      const before = currentFileId;
      const next = allImages.find(img => img.id !== before && img.isRootScene);
      editableHotspotIds.add('own');
      const started = startHotspotMovePreview({ id: 'own', pitch: 0, yaw: 0, label: '自分の作品' });
      onMarkerClick({}, { id: 'other', label: '別の作品' });
      const info = !!document.querySelector('#active-info-popup');
      onMarkerClick({}, { id: 'jump', jumpSceneId: next.id });
      return { started, info, moving: hotspotMoveState.active, sameScene: currentFileId === before };
    });
    expect(state).toEqual({ started: true, info: false, moving: true, sameScene: true });
  });

  test('read-only markers cannot interrupt an editor draft in ' + type, async ({ page }) => {
    await open(page, 'mode=edit&role=editor&sceneType=' + type);
    await page.locator('#mode-toggle').click();
    await page.evaluate(() => {
      pendingPitch = pendingYaw = 0;
      openPopup(100, 100);
      setPopupMode('info');
    });
    await page.locator('#input-label').fill('編集中');
    for (const reposition of [false, true]) {
      const state = await page.evaluate(reposition => {
        if (reposition) startHotspotDraftReposition();
        const other = { id: 'other', label: '解説', description: '他の人の作品' };
        onMarkerClick({}, other);
        const info = !!document.querySelector('#active-info-popup');
        onMarkerClick({}, { ...other, markerIcon: 'quiz' });
        return { info, repositioning: hotspotDraftState.repositioning, editing: isHotspotFormSessionActive() };
      }, reposition);
      expect(state).toEqual({ info: false, repositioning: reposition, editing: true });
      await expect(page.locator('#quiz-modal-overlay')).toBeHidden();
      await expect(page.locator('#input-label')).toHaveValue('編集中');
    }
  });
}

for (const [action, method] of [['update-dropdowns', 'updateStudentSheetDropdowns'], ['import-student-data', 'bulkImportStudentSheet']]) {
  test('admin access loss preserves the save warning during ' + method, async ({ page }) => {
    await open(page, 'mode=edit');
    await page.locator('#mode-toggle').click();
    await page.evaluate(method => {
      __HARNESS_BEHAVIOR__[method] = { outcome: 'failure', message: 'Error: ACCOUNT_CHANGED' };
    }, method);
    await page.locator('#bulk-input-trigger').click();
    await page.locator('[data-action="' + action + '"]').click();
    await expect(page.locator('#edit-access-warning')).toBeVisible();
    await page.waitForFunction(() => pendingSceneWrites === 0);
    const toast = await page.locator('#toast-msg').textContent();
    expect(toast).not.toMatch(/通信エラー|ACCOUNT_CHANGED/);
    expect(toast).toContain('閲覧専用');
    await expect(page.locator('#edit-access-warning')).toContainText('保存できませんでした');
    expect(await page.evaluate(name => __HARNESS_CALLS__.filter(c => c.method === name).length, method)).toBe(1);
  });
}

for (const code of ['ACCESS_CHECK_FAILED', 'HOTSPOT_UNAVAILABLE']) {
  test('a recoverable rejection keeps the same editor draft for ' + code, async ({ page }) => {
    await open(page, 'mode=edit&role=editor');
    await page.locator('#mode-toggle').click();
    await page.evaluate(code => {
      __HARNESS_BEHAVIOR__.updateHotspot = { outcome: 'failure', message: 'Error: ' + code };
      editableHotspotIds.add('own');
      openPopup(100, 100, { id: 'own', label: '元の題名', pitch: 1, yaw: 2 });
    }, code);
    await page.locator('#input-label').fill('下書き');
    await page.locator('#btn-save').click();
    await page.waitForFunction(() => !hotspotSaveUiRequestId && __HARNESS_CALLS__.some(c => c.method === 'updateHotspot'));
    await expect(page.locator('#hotspot-popup')).toBeVisible();
    await expect(page.locator('#input-label')).toHaveValue('下書き');
    const toast = await page.locator('#toast-msg').textContent();
    expect(toast).not.toMatch(/通信エラー|ACCESS_CHECK_FAILED|HOTSPOT_UNAVAILABLE/);
    expect(toast).toMatch(code === 'ACCESS_CHECK_FAILED' ? /確認|照合/ : /対象|スポット/);
    expect(await page.evaluate(() => [canEdit, isEditMode, __HARNESS_CALLS__.filter(c => c.method === 'updateHotspot').length]))
      .toEqual([true, true, 1]);
  });
}

for (const newDraft of [false, true]) {
  test('access loss while saving distinguishes a second draft: ' + newDraft, async ({ page }) => {
    await open(page, 'mode=edit');
    await page.locator('#mode-toggle').click();
    await page.evaluate(() => {
      __HARNESS_BEHAVIOR__.saveHotspot = { delay: 700, response: { success: true, id: 'saved' } };
      pendingPitch = pendingYaw = 0;
      openPopup(100, 100);
      setPopupMode('info');
    });
    await page.locator('#input-label').fill('送信済み');
    await page.locator('#btn-save').click();
    await page.evaluate(async newDraft => {
      if (newDraft) {
        closePopup();
        pendingPitch = pendingYaw = 0;
        openPopup(120, 120);
        setPopupMode('info');
        document.getElementById('input-desc').value = '次の未送信の説明';
      }
      __HARNESS_BEHAVIOR__.getImageFileProperties = { outcome: 'failure', message: 'ACCOUNT_CHANGED' };
      await runEditRequest('getImageFileProperties', { fileId: currentFileId }).catch(() => {});
    }, newDraft);
    const warning = page.locator('#edit-access-warning');
    await expect(warning).toBeVisible();
    await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'saveHotspot' && c.completedAt));
    const message = await warning.textContent();
    expect(message).toMatch(/結果|反映/);
    expect(message).not.toContain('保存できませんでした');
    if (newDraft) expect(message).toMatch(/破棄|消去/);
    else expect(message).not.toMatch(/未保存|破棄/);
    await expect(page.locator('#input-label')).toHaveValue('');
    await expect(page.locator('#input-desc')).toHaveValue('');
    expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'saveHotspot').length)).toBe(1);
  });
}

for (const code of ['EDIT_FORBIDDEN', 'ACCOUNT_CHANGED', 'IDENTITY_UNAVAILABLE']) {
  test('save rejected once, closes editing and clears the draft for ' + code, async ({ page }) => {
    await open(page, 'mode=edit&role=editor');
    await page.locator('#mode-toggle').click();
    await page.evaluate(code => {
      __HARNESS_BEHAVIOR__.saveHotspot = { outcome: 'failure', message: 'Error: ' + code };
      pendingPitch = pendingYaw = 0;
      openPopup(100, 100);
      setPopupMode('info');
    }, code);
    await page.locator('#input-label').fill('private');
    await page.locator('#btn-save').click();
    await expect(page.locator('#edit-access-warning')).toBeVisible();
    await expect(page.locator('#edit-access-warning')).toContainText('保存できませんでした');
    await expect(page.locator('#edit-access-warning')).toContainText('未保存');
    await expect(page.locator('#hotspot-popup')).toBeHidden();
    await expect(page.locator('#input-label')).toHaveValue('');
    await expect(page.locator('#mode-toggle')).toBeHidden();
    expect(await page.evaluate(() => [canEdit, canManage, isEditMode, actorKey])).toEqual([false, false, false, '']);
    expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'saveHotspot').length)).toBe(1);
    expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
  });
}

for (const outcome of ['success', 'failure']) {
  test('late ' + outcome + ' cannot reopen owner UI or retain drafts after account change', async ({ page }) => {
    await open(page, 'mode=edit');
    await page.locator('#mode-toggle').click();
    await page.evaluate(outcome => {
      __HARNESS_BEHAVIOR__.getImageFileProperties = {
        delay: 300, outcome, response: { success: true, properties: { name: 'private.jpg' } }
      };
      openSceneProperties({ id: currentFileId });
      pendingPitch = pendingYaw = 0;
      openPopup(100, 100);
      setPopupMode('info');
      document.getElementById('input-label').value = 'private';
      __HARNESS_BEHAVIOR__.prepareSceneThumbnail = { outcome: 'failure', message: 'ACCOUNT_CHANGED' };
      return runEditRequest('prepareSceneThumbnail', { fileId: currentFileId }).catch(error => error.message);
    }, outcome);
    await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'getImageFileProperties' && c.completedAt));
    await expect(page.locator('#edit-access-warning')).toContainText('未保存');
    await expect(page.locator('#scene-properties-content')).toBeEmpty();
    await expect(page.locator('#input-label')).toHaveValue('');
    await expect(page.locator('.scene-menu-button, .scene-drag-handle, #bulk-input-group:visible')).toHaveCount(0);
    expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
  });
}

test('opening a new tab from a legacy link never forwards credentials or requests edit mode', async ({ page }) => {
  await open(page, 'mode=edit&editKey=legacy');
  const url = await page.evaluate(() => {
    appBaseUrl = '';
    let target;
    window.open = url => { target = url; };
    openInNewTab_();
    return target;
  });
  expect(new URL(url).search).toBe('?mode=public');
});

for (const code of ['ACCESS_CHECK_FAILED', 'HOTSPOT_UNAVAILABLE']) {
  test('a rejected move can only be retried for a transient failure: ' + code, async ({ page }) => {
    await open(page, 'mode=edit&role=editor&sceneType=2D');
    await page.locator('#mode-toggle').click();
    await page.evaluate(code => {
      __HARNESS_BEHAVIOR__.updateHotspot = { outcome: 'failure', message: code };
      editableHotspotIds.add('own');
      startHotspotMovePreview({ id: 'own', pitch: 10, yaw: 10, label: '自分の作品' });
    }, code);
    const box = await page.locator('#flat-map-img').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(() => !hotspotMoveState.saving &&
      __HARNESS_CALLS__.some(c => c.method === 'updateHotspot' && c.completedAt));
    const retry = code === 'ACCESS_CHECK_FAILED';
    expect(await page.evaluate(() => [canEdit, hotspotMoveState.active])).toEqual([true, retry]);
    await expect(page.locator('#toast-msg')).toContainText(retry ? /確認|照合/ : /対象|スポット/);
    if (retry) {
      await page.evaluate(() => { __HARNESS_BEHAVIOR__.updateHotspot = { response: { success: true } }; });
      await page.mouse.click(box.x + box.width / 3, box.y + box.height / 2);
      await expect(page.locator('#toast-msg')).toContainText('移動しました');
    }
    expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'updateHotspot').length))
      .toBe(retry ? 2 : 1);
    expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
    await expect(page.locator('#mode-toggle')).toBeEnabled();
  });
}

for (const code of ['ACCESS_CHECK_FAILED', 'IDENTITY_UNAVAILABLE']) {
  test('photo batch interrupted after one success: ' + code, async ({ page }) => {
    await open(page, 'mode=edit');
    await page.locator('#mode-toggle').click();
    await page.evaluate(code => {
      const saved = id => ({ response: { success: true, file: { id, name: id + '.png', type: '360', isRootScene: true } } });
      __HARNESS_BEHAVIOR__.uploadImageToDrive = {
        queue: [saved('one'), { outcome: 'failure', message: code }, saved('two'), saved('three')]
      };
      openUploadModal();
    }, code);
    const files = ['one.png', 'two.png', 'three.png'];
    const input = page.locator('#upload-file-input');
    const submit = page.locator('#upload-confirm-btn');
    await input.setInputFiles(files.map(name => ({ name, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') })));
    const sent = () => page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'uploadImageToDrive').map(c => c.args[0].fileName));
    await submit.click();
    const retry = code === 'ACCESS_CHECK_FAILED';
    const notice = page.locator(retry ? '#upload-status' : '#edit-access-warning');
    await expect(notice).toContainText(/1\s*(件|枚)/);
    expect(await sent()).toEqual(files.slice(0, 2));
    if (retry) {
      await expect(notice).toContainText(/確認|照合/);
      expect(await input.evaluate(el => Array.from(el.files, f => f.name))).toEqual(files.slice(1));
      await submit.click();
      await expect.poll(sent).toEqual(['one.png', 'two.png', 'two.png', 'three.png']);
      await page.waitForFunction(() => pendingSceneWrites === 0);
      await page.evaluate(() => {
        __HARNESS_BEHAVIOR__.getImageFileProperties = { outcome: 'failure', message: 'ACCOUNT_CHANGED' };
        return runEditRequest('getImageFileProperties', { fileId: currentFileId }).catch(() => {});
      });
      const warning = page.locator('#edit-access-warning');
      await expect(warning).toBeVisible();
      expect(await warning.textContent()).not.toMatch(/写真|アップロード|枚保存済み/);
    } else {
      await expect(notice).toContainText('閲覧専用');
      await expect(input).toHaveValue('');
    }
  });
}

test('no draft is lost when access ends before scene settings load', async ({ page }) => {
  await open(page, 'mode=edit');
  await page.locator('#mode-toggle').click();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.getSceneSettings = { outcome: 'failure', message: 'ACCOUNT_CHANGED' };
    openSceneSettingsModal({ id: currentFileId });
  });
  const warning = page.locator('#edit-access-warning');
  await expect(warning).toBeVisible();
  expect(await warning.textContent()).not.toMatch(/未保存|下書き|破棄/);
});

test('temporary verification failure on scene settings keeps the edited name', async ({ page }) => {
  await open(page, 'mode=edit');
  await page.locator('#mode-toggle').click();
  await page.evaluate(() => {
    const scene = allImages.find(image => image.id === currentFileId);
    __HARNESS_BEHAVIOR__.getSceneSettings = { response: { success: true, scene } };
    __HARNESS_BEHAVIOR__.updateSceneSettings = { outcome: 'failure', message: 'ACCESS_CHECK_FAILED' };
    openSceneSettingsModal(scene);
  });
  const save = page.locator('#scene-settings-save-btn');
  await expect(save).toBeEnabled();
  const name = page.locator('#scene-settings-name');
  await name.fill('新しい写真の名前');
  await save.click();
  await expect(page.locator('#scene-settings-error')).toContainText(/確認|照合/);
  await expect(name).toHaveValue('新しい写真の名前');
  await expect(save).toBeEnabled();
});

test('temporary verification failure loading hotspots explains a retry', async ({ page }) => {
  await open(page, 'mode=edit&role=editor');
  await page.locator('#mode-toggle').click();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.loadHotspots = { outcome: 'failure', message: 'ACCESS_CHECK_FAILED' };
    const scene = allImages.find(image => image.id !== currentFileId && image.isRootScene);
    return new Promise(resolve => loadHotspotsCached(scene.id, () => resolve(), () => resolve(), scene.id));
  });
  await expect(page.locator('#toast-msg')).toContainText(/確認|照合/);
  expect(await page.evaluate(() => [canEdit, isEditMode])).toEqual([true, true]);
});
