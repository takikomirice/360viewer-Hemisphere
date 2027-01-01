const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
const { createWavBuffer } = require('../helpers/create-wav-fixture');

let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { await server?.close(); });
test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
});

async function edit(page, query = 'pack=ja') {
  await page.goto('/?mode=edit&sceneType=2D&' + query);
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await page.locator('#mode-toggle').click();
}

async function form(page, type = 'info') {
  await page.evaluate(type => {
    pendingPitch = 25;
    pendingYaw = 40;
    openPopup(220, 180);
    selectHotspotType(type);
  }, type);
  await expect(page.locator('#hs-form')).toBeVisible();
}

async function language(page, code) {
  await page.evaluate(code => I18n.setLanguage(code), code);
  await expect(page.locator('html')).toHaveAttribute('lang', code);
}

const writes = (page, method) => page.evaluate(method =>
  window.__HARNESS_CALLS__.filter(call => call.method === method).map(call => call.args[0]), method);

test('English-only editor can switch between editing and preview without management labels', async ({ page }) => {
  await edit(page, 'role=editor&pack=none');
  await expect(page.locator('#mode-toggle')).toHaveAccessibleName('Preview');
  await expect(page.locator('#mode-label')).toHaveText('Editing');
  expect(await page.evaluate(() => Object.keys(window.__I18N__.en).filter(id => id.startsWith('edit.manage.')))).toEqual([]);
  await page.locator('#mode-toggle').click();
  await expect(page.locator('#mode-toggle')).toHaveAccessibleName('Return to editing');
});

test('confirmation retains B and focus across languages, cancel deletes nothing, confirm deletes B once', async ({ page }) => {
  await edit(page);
  await page.evaluate(() => {
    current2DHotspots = ['A', 'B'].map((id, i) => ({
      id, label: '解説' + id + '<b>$&{name}', pitch: 30, yaw: 20 + i * 40
    }));
    render2DHotspots(current2DHotspots);
  });
  const ask = () => page.evaluate(() => {
    hotspotContextTarget = current2DHotspots[1];
    onHotspotDeleteClick();
    hotspotContextTarget = current2DHotspots[0];
  });
  const dialog = page.getByRole('alertdialog');
  await ask();
  await expect(dialog).toHaveAccessibleName('Confirm deletion');
  await language(page, 'ja');
  await expect(dialog).toContainText('解説B<b>$&{name}');
  await expect(dialog.getByText('キャンセル')).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await writes(page, 'deleteHotspot')).toEqual([]);
  await ask();
  await language(page, 'en');
  await expect(dialog).toContainText('解説B<b>$&{name}');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForFunction(() => current2DHotspots.length === 1);
  expect(await writes(page, 'deleteHotspot')).toEqual([expect.objectContaining({ id: 'B' })]);
  expect(await page.evaluate(() => current2DHotspots[0].id)).toBe('A');
});

test('quiz, link, marker choices and composition selection survive translation without replacing inputs', async ({ page }) => {
  await edit(page);
  await form(page, 'quiz');
  await expect(page.locator('#popup-header-title')).toHaveText('Add a quiz');
  await page.locator('#quiz-input-answer').fill('答え');
  await page.locator('#hs-link summary').click();
  await page.locator('#input-link-url').fill('https://example.test/?x=1');
  await page.evaluate(() => {
    document.querySelector('#marker-color').value = 'red';
    syncMarkerStyleSummaryFromInputs();
  });
  const question = page.locator('#quiz-input-question');
  await question.fill('質問変換中');
  await question.evaluate(input => {
    input.focus();
    input.setSelectionRange(2, 4);
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '変換' }));
    I18n.setLanguage('ja');
  });
  await expect(question).toBeFocused();
  expect(await question.evaluate(input => [input.value, input.selectionStart, input.selectionEnd])).toEqual(['質問変換中', 2, 4]);
  await question.dispatchEvent('compositionend');
  await expect(page.locator('#popup-header-title')).toHaveText('クイズスポットを追加');
  await language(page, 'en');
  await expect(page.locator('#quiz-input-answer')).toHaveValue('答え');
  await expect(page.locator('#input-link-url')).toHaveValue('https://example.test/?x=1');
  await expect(page.locator('#marker-color')).toHaveValue('red');
  await expect(page.locator('#marker-color option:checked')).toHaveText('Red');
});

test('trim and play a WAV, generate MP3, keep attachments and edit again after a single failed save', async ({ page }) => {
  await edit(page);
  await form(page);
  await page.locator('#input-label').fill('音声');
  await page.locator('#hs-media summary').click();
  const chosen = page.waitForEvent('filechooser');
  await page.locator('#hotspot-audio-open-editor-btn').click();
  await (await chosen).setFiles({
    name: '素材.wav', mimeType: 'audio/wav', buffer: createWavBuffer({ duration: 6, sampleRate: 8000 })
  });
  const start = page.locator('[data-hae-handle="start"]');
  await expect(start).toHaveAccessibleName('Start position');
  await start.press('ArrowRight');
  await page.locator('[data-hae-play="selection"]').click();
  await page.waitForFunction(() => HemisphereAudioEditor.getState().playhead > 0.2);
  const state = () => page.evaluate(() => HemisphereAudioEditor.getState());
  const before = await state();
  expect(before.selectionStart).toBeGreaterThan(0);
  await language(page, 'ja');
  await expect(start).toHaveAttribute('aria-valuetext', /^開始 /);
  const after = await state();
  expect(after.playbackMode).toBe('selection');
  expect(after.playhead).toBeGreaterThanOrEqual(before.playhead);
  expect([after.selectionStart, after.selectionEnd]).toEqual([before.selectionStart, before.selectionEnd]);
  await page.locator('[data-hae-play="selection"]').click();
  await language(page, 'en');
  await expect(start).toHaveAttribute('aria-valuetext', /^Start /);
  await page.locator('[data-hae-confirm]').click();
  const attach = page.locator('#hotspot-audio-attach-result');
  await expect(attach).toBeEnabled({ timeout: 15000 });
  const preview = page.locator('[data-hae-result-audio]');
  const url = await preview.getAttribute('src');
  await language(page, 'ja');
  await expect(preview).toHaveAttribute('src', url);
  await attach.click();
  await page.waitForFunction(() => !!hotspotAudioAttachmentState.base64);
  const png = await require('sharp')({ create: { width: 16, height: 16, channels: 3, background: 'red' } }).png().toBuffer();
  await page.locator('#hotspot-photo-file-input').setInputFiles({ name: '写真.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => !!hotspotPhotoUploadState.base64);
  const draft = () => page.evaluate(() => [hotspotPhotoUploadState.base64, hotspotAudioAttachmentState.base64, pendingPitch, pendingYaw]);
  const saved = await draft();
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.saveHotspot = () => new Promise(resolve => { window.finishSave = resolve; });
  });
  const save = page.locator('#btn-save');
  await save.click();
  await page.waitForFunction(() => window.finishSave);
  await language(page, 'en');
  await expect(save).toBeDisabled();
  await expect(save).toHaveAccessibleName('Saving…');
  await page.evaluate(() => window.finishSave({ success: false, error: 'private error' }));
  await expect(save).toBeEnabled();
  await expect(page.locator('#toast-msg')).toContainText('Could not save');
  await expect(page.locator('#toast-msg')).not.toContainText('private');
  await page.locator('#input-label').fill('再編集');
  expect(await draft()).toEqual(saved);
  expect(await writes(page, 'saveHotspot')).toHaveLength(1);
});

test('Classroom keeps the second student, group and scope through preview, registration, stop and resume', async ({ page }) => {
  await edit(page);
  await page.locator('#bulk-input-trigger').click();
  await page.locator('#members-open').click();
  const panel = page.locator('#members-panel');
  const click = name => panel.getByRole('button', { name, exact: true }).click();
  await expect(panel).toHaveAccessibleName('Manage members');
  await click('Add from Classroom');
  await click('地理 · 1組');
  const student = panel.getByRole('checkbox', { name: '佐藤 葵' }).nth(1);
  await student.check();
  await language(page, 'ja');
  await expect(student).toBeChecked();
  await expect(panel).toContainText('1人を選択');
  await click('班と範囲へ');
  await panel.getByLabel('所属する班').selectOption('blue');
  await panel.getByLabel('編集範囲').selectOption('group');
  await language(page, 'en');
  await expect(panel.getByLabel('Group', { exact: true })).toHaveValue('blue');
  await expect(panel.getByLabel('Editing scope')).toHaveValue('group');
  await click('Review additions');
  await expect(panel).toContainText('青班');
  await language(page, 'ja');
  await click('1人を登録');
  const row = panel.locator('.member-row').filter({ hasText: 'pupil2@example.test' });
  await expect(row).toContainText('青班');
  await language(page, 'en');
  await row.getByText('Suspend').click();
  await expect(row.getByText('Resume')).toBeVisible();
  await language(page, 'ja');
  await row.getByText('再開').click();
  await expect(row.getByText('停止', { exact: true })).toBeVisible();
  expect(await writes(page, 'commitMemberImport')).toEqual([expect.objectContaining({
    courseId: 'one', students: [{ id: 's2', email: 'pupil2@example.test' }], groupId: 'blue', scope: 'group'
  })]);
  expect(await writes(page, 'updateMember')).toEqual([
    expect.objectContaining({ disabled: true }), expect.objectContaining({ disabled: false })
  ]);
});

for (const code of ['EDIT_FORBIDDEN', 'ACCOUNT_CHANGED', 'OWNER_ONLY', 'IDENTITY_UNAVAILABLE',
  'HOTSPOT_UNAVAILABLE', 'ACCESS_CHECK_FAILED']) {
  test(code + ' uses a stable code and keeps or discards the draft as appropriate', async ({ page }) => {
    await edit(page);
    await form(page);
    await page.locator('#input-label').fill('下書き');
    await page.evaluate(code => {
      window.__HARNESS_BEHAVIOR__.saveHotspot = { response: { success: false, errorCode: code, error: 'private' } };
    }, code);
    await page.locator('#btn-save').click();
    if (['HOTSPOT_UNAVAILABLE', 'ACCESS_CHECK_FAILED'].includes(code)) {
      await expect(page.locator('#toast-msg')).toContainText('Your input');
      await language(page, 'ja');
      await expect(page.locator('#toast-msg')).toContainText(code === 'ACCESS_CHECK_FAILED' ? '一時的' : '編集範囲');
      await expect(page.locator('#input-label')).toHaveValue('下書き');
      await expect(page.locator('#btn-save')).toBeEnabled();
    } else {
      const warning = page.locator('#edit-access-warning');
      await expect(warning).toContainText('read-only');
      await language(page, 'ja');
      await expect(warning).toContainText('閲覧専用');
      await expect(page.locator('#input-label')).toHaveValue('');
      await expect(page.locator('#mode-toggle')).toBeHidden();
    }
    expect(await writes(page, 'saveHotspot')).toHaveLength(1);
  });
}

test('audio preparation distinguishes a temporary code from untrusted error text', async ({ page }) => {
  await edit(page);
  await form(page);
  await page.locator('#hs-media summary').click();
  const error = page.locator('#hotspot-audio-error');
  const attempt = message => page.evaluate(message => {
    window.__HARNESS_BEHAVIOR__.getAudioVendorBundle = { outcome: 'failure', message };
    openHotspotAudioEditor(document.getElementById('hotspot-audio-open-editor-btn'));
  }, message);
  await attempt('編集権限 private path');
  await expect(error).toContainText('audio editor');
  await language(page, 'ja');
  await expect(error).toContainText('音声エディターを準備できませんでした');
  await attempt('Exception: ACCESS_CHECK_FAILED');
  await expect(error).toContainText('一時的');
  await language(page, 'en');
  await expect(error).toContainText('try again');
});

test('scene action labels follow unnamed photo fallbacks and preserve author names', async ({ page }) => {
  await edit(page);
  await page.evaluate(() => {
    const first = allImages.find(image => image.type !== 'folder');
    first.name = first.displayName = first.driveName = '';
    buildSceneSidebar(allImages);
  });
  await page.locator('#scene-list-toggle').click();
  const photos = page.locator('#scene-list .scene-item');
  for (const code of ['en', 'ja', 'en']) {
    await language(page, code);
    const names = [code === 'ja' ? '名前のない写真' : 'Untitled photo', '体育館パノラマ'];
    await expect(photos.locator('.scene-item-name')).toHaveText(names);
    for (const [index, name] of names.entries()) {
      const menu = photos.nth(index).locator('.scene-menu-button');
      expect.soft(await menu.getAttribute('aria-label')).toBe(code === 'ja' ? name + 'の操作' : 'Actions for ' + name);
    }
  }
});

test('scene controls, settings and properties translate in place, import reports counts without server text', async ({ page }) => {
  await edit(page);
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-drag-handle').first()).toHaveAccessibleName('Reorder scene');
  await page.evaluate(() => openSceneSettingsModal(allImages.find(img => img.type !== 'folder')));
  const name = page.locator('#scene-settings-name');
  await expect(page.locator('#scene-settings-save-btn')).toBeEnabled();
  await name.fill('自作');
  await language(page, 'ja');
  await expect(name).toHaveValue('自作');
  await expect(page.locator('#scene-settings-title')).toHaveText('設定の変更');
  await page.evaluate(() => {
    closeSceneSettingsModal(true);
    renderSceneProperties({ name: '自作<b>', northOffset: 20, sizeBytes: 1000 });
  });
  await language(page, 'en');
  const properties = page.locator('#scene-properties-content');
  await expect(properties).toContainText('自作<b>');
  await expect(properties).toContainText('20°');
  await page.evaluate(() => {
    closeScenePropertiesDialog();
    window.__HARNESS_BEHAVIOR__.bulkImportStudentSheet = {
      response: { success: true, count: 1, skipped: 2, warning: 'private' }
    };
  });
  await page.locator('#bulk-input-trigger').click();
  await page.locator('[data-action="import-student-data"]').click();
  await expect(page.locator('#toast-msg')).toContainText('1 row');
  await expect(page.locator('#toast-msg')).toContainText('2 rows');
  await language(page, 'ja');
  await expect(page.locator('#toast-msg')).toContainText('2件');
  expect(await writes(page, 'bulkImportStudentSheet')).toHaveLength(1);
});

test('roster errors never expose unexpected exception fields and allow a fresh email preview', async ({ page }) => {
  await edit(page);
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.listMembers = { queue: [async () => {
      throw { code: 'UNKNOWN', message: 'private path', guidance: 'private exception field' };
    }] };
  });
  await page.locator('#bulk-input-trigger').click();
  await page.locator('#members-open').click();
  const panel = page.locator('#members-panel');
  await expect(panel.getByText('Reload roster')).toBeVisible();
  await expect(panel).not.toContainText('private');
  await panel.getByText('Reload roster').click();
  await panel.getByText('Add by email').click();
  const input = panel.locator('textarea');
  await input.fill('old@example.test, new@example.test, new@example.test, <b>無効</b>');
  await language(page, 'ja');
  await expect(input).toBeFocused();
  await panel.getByText('班と範囲へ').click();
  await panel.getByText('追加内容を確認').click();
  await panel.getByText(/無効 1件/).click();
  await language(page, 'en');
  await expect(panel.getByText('<b>無効</b>')).toBeVisible();
  await expect(panel.locator('summary')).toHaveText([
    '1 new address', '1 registered address', '1 duplicate address', '1 invalid address'
  ]);
  expect(await writes(page, 'previewMemberImport')).toHaveLength(1);
  expect(await writes(page, 'commitMemberImport')).toHaveLength(0);
});

test('only a temporary access failure leaves a move available for a manual retry', async ({ page }) => {
  await edit(page, 'pack=ja&role=editor');
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.updateHotspot = { queue: [
      { outcome: 'failure', message: 'Exception: ACCESS_CHECK_FAILED' },
      { response: { success: false, code: 'HOTSPOT_UNAVAILABLE', error: 'private' } }
    ] };
    editableHotspotIds.add('own');
    startHotspotMovePreview({ id: 'own', pitch: 10, yaw: 10, label: '作品' });
  });
  const box = await page.locator('#flat-map-img').boundingBox();
  const move = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await move();
  await expect(page.locator('#toast-msg')).toContainText('try again');
  await language(page, 'ja');
  await expect(page.locator('#toast-msg')).toContainText('一時的');
  expect(await page.evaluate(() => hotspotMoveState.active)).toBe(true);
  expect(await writes(page, 'updateHotspot')).toHaveLength(1);
  await move();
  await expect(page.locator('#toast-msg')).toContainText('編集範囲');
  await language(page, 'en');
  await expect(page.locator('#toast-msg')).toContainText('editing scope');
  expect(await page.evaluate(() => [canEdit, hotspotMoveState.active])).toEqual([true, false]);
  expect(await writes(page, 'updateHotspot')).toHaveLength(2);
});

test('upload progress and the saved count stay accurate when access ends mid-batch', async ({ page }) => {
  await edit(page);
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.uploadImageToDrive = { queue: [
      { response: { success: true, file: { id: 'one', name: '一.png', type: '360' } } },
      () => new Promise(resolve => { window.finishUpload = resolve; })
    ] };
    openUploadModal();
  });
  await page.locator('#upload-file-input').setInputFiles(['一.png', '二.png', '三.png'].map(name =>
    ({ name, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') })));
  await page.locator('#upload-confirm-btn').click();
  await page.waitForFunction(() => !!window.finishUpload);
  await expect(page.locator('#upload-status')).toHaveText('Uploading 2 of 3…');
  await language(page, 'ja');
  await expect(page.locator('#upload-status')).toContainText('2/3');
  await page.evaluate(() => window.finishUpload({ success: false, errorCode: 'IDENTITY_UNAVAILABLE' }));
  const warning = page.locator('#edit-access-warning');
  await expect(warning).toContainText('1枚保存済み');
  await language(page, 'en');
  await expect(warning).toContainText('saving 1 photo.');
  expect((await writes(page, 'uploadImageToDrive')).map(item => item.fileName)).toEqual(['一.png', '二.png']);
});

test('jump destination, draft position and undo survive switches on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await edit(page);
  await form(page, 'jump');
  const destination = page.locator('#input-jump-scene');
  await destination.selectOption('fixture-scene-360');
  await page.locator('#hs-change-position-btn').click();
  await language(page, 'ja');
  await expect(page.locator('#hs-position-cancel')).toBeFocused();
  const box = await page.locator('#flat-map-img').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await language(page, 'en');
  await expect(destination).toHaveValue('fixture-scene-360');
  await expect(destination.locator('option:checked')).toHaveText('体育館パノラマ');
  await expect(page.locator('#hs-position-status')).toContainText('New position');
  await expect(page.locator('#btn-save')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => [pendingPitch, pendingYaw].map(Math.round))).toEqual([50, 50]);
  await page.locator('#hs-change-position-btn').click();
  await page.locator('#hs-position-undo').click();
  await language(page, 'ja');
  expect(await page.evaluate(() => [pendingPitch, pendingYaw])).toEqual([25, 40]);
  expect(await writes(page, 'saveHotspot')).toHaveLength(0);
});

test('editing an existing hotspot keeps its legacy marker, photo ID and literal user content', async ({ page }) => {
  await edit(page);
  await page.evaluate(() => {
    openPopup(200, 180, {
      id: 'legacy', label: 'edit.preview', description: '<img>$&{name}', pitch: 10, yaw: 20,
      markerIcon: 'video', markerColor: 'cyan', markerShape: 'square', photoId: 'own-photo'
    });
  });
  await expect(page.locator('#marker-icon option:checked')).toHaveText('Video (legacy icon)');
  const photo = page.locator('#input-photo-id');
  await expect(photo).toHaveValue('own-photo');
  await expect(photo.locator('option:checked')).toHaveText('Current uploaded photo');
  await language(page, 'ja');
  await expect(page.locator('#marker-icon-legacy-group')).toHaveAttribute('label', '旧アイコン');
  await expect(page.locator('#marker-style-summary-text')).toHaveText('四角・水色・動画');
  await expect(page.locator('#input-desc')).toHaveValue('<img>$&{name}');
  await language(page, 'en');
  await expect(page.locator('#marker-icon')).toHaveValue('video');
  await expect(page.locator('#input-label')).toHaveValue('edit.preview');
  await page.locator('#hotspot-photo-file-input').setInputFiles({
    name: 'private.png', mimeType: 'image/png', buffer: Buffer.from('invalid image')
  });
  const error = page.locator('#hotspot-photo-error');
  await expect(error).toContainText('do not match');
  await language(page, 'ja');
  await expect(error).toContainText('一致しません');
  await expect(photo).toHaveValue('own-photo');
  expect(await writes(page, 'updateHotspot')).toHaveLength(0);
});
