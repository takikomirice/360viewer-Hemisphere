const { openJapaneseTour } = require('./language');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
const { createWavBuffer } = require('../helpers/create-wav-fixture');

const rootDir = path.resolve(__dirname, '..', '..');
const artifactRoot = path.join(rootDir, 'output', 'playwright');
const viewports = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'desktop-1024x768', width: 1024, height: 768 },
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'mobile-360x800', width: 360, height: 800 },
  { name: 'landscape-800x360', width: 800, height: 360 }
];
const selectableMarkerIcons = [
  'info', 'photo', 'audio', 'link', 'wifi', 'quiz', 'eye', 'warning', 'flag',
  'animal', 'leaf', 'flower', 'historic'
];
const legacyMarkerIcons = ['video'];
const supportedMarkerIcons = selectableMarkerIcons.concat(legacyMarkerIcons);
const hotspotPhotoUploadOption = '__hotspot_photo_upload__';
const tinyPngFile = {
  name: 'camera-photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64'
  )
};

let harnessServer;

test.beforeAll(async () => {
  harnessServer = await startHarnessServer();
});

test.afterAll(async () => {
  if (harnessServer) await harnessServer.close();
});

test.beforeEach(async ({ page }) => {
  // Fixture scene IDs do not exist on Drive. Keep layout checks independent of Google responses.
  // Direct delivery and fallback behavior are covered separately in thumbnail-delivery.spec.js.
  await page.route(/^https:\/\/lh3\.googleusercontent\.com\/d\/fixture-[^/?]+=w320$/, route => route.fulfill({
    status: 200,
    contentType: 'image/svg+xml',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160"><rect width="320" height="160" fill="#0f766e"/><rect x="30" y="25" width="120" height="100" fill="#67e8f9"/></svg>'
  }));
});

for (const sceneType of ['360', '2D']) {
  test(`一覧の開閉は写真の矩形に影響しない ${sceneType}`, async ({ page }) => {
    for (const width of [1360, 320, 390, 600, 601, 650, 700, 701, 844]) {
      const height = width === 844 ? 390 : 810;
      await page.setViewportSize({ width, height });
      await openJapaneseTour(page, `/?mode=${sceneType === '360' ? 'public' : 'edit'}&sceneType=${sceneType}`);
      await expect(page.locator('#loading')).toBeHidden();
      const scene = page.locator(activeContentSelector(sceneType));
      const before = await scene.boundingBox();
      expect(before).toEqual({ x: 0, y: 0, width, height });
      if (sceneType === '2D') await activateEditing(page);
      const photo = sceneType === '2D' ? page.locator('#flat-map-img') : scene;
      const photoBefore = await photo.boundingBox();
      if (sceneType === '2D') {
        const bulk = page.locator('#bulk-input-trigger');
        await expect(bulk.locator('svg:visible, span:visible').first()).toBeVisible();
      }
      const toggle = page.locator('#scene-list-toggle');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await toggle.click({ clickCount: 3 });
      await expect(page.locator('#scene-list')).toBeVisible();
      await expect(page.locator('.scene-item.active')).toBeInViewport({ ratio: 1 });
      await expect(toggle).toHaveCSS('color', 'rgb(255, 255, 255)');
      if (sceneType === '2D') {
        const banner = await page.locator('#edit-banner').boundingBox();
        const controls = await page.locator('#viewer-tools').boundingBox();
        expect(banner.x + banner.width <= controls.x || controls.y + controls.height <= banner.y).toBe(true);
      }
      const after = await scene.boundingBox();
      expect(after).toEqual(before);
      expect(await photo.boundingBox()).toEqual(photoBefore);
      if (process.env.UI_CAPTURE_PHASE === 'tour') {
        await expect(page.locator('.scene-item.active .scene-thumbnail')).toHaveClass(/loaded/);
        await page.screenshot({ path: path.join(artifactRoot, 'tour', `${sceneType}-${width}-open.png`), animations: 'disabled' });
      }
      await page.keyboard.press('Escape');
      await expect(toggle).toBeFocused();
      await expect(page.locator('#scene-list')).toBeHidden();
      expect(await scene.boundingBox()).toEqual(before);
      if (process.env.UI_CAPTURE_PHASE === 'tour') {
        await page.screenshot({ path: path.join(artifactRoot, 'tour', `${sceneType}-${width}-closed.png`) });
      }
    }
  });

  test(`解説・クイズ・移動マーカーは小さいままタップとキーで操作できる ${sceneType}`, async ({ page }) => {
    await openJapaneseTour(page, `/?mode=public&sceneType=${sceneType}`);
    await expect(page.locator('#loading')).toBeHidden();
    if (sceneType === '360') {
      await page.addStyleTag({ path: require.resolve('pannellum/build/pannellum.css') });
      await page.locator('#panorama').evaluate(el => el.classList.add('pnlm-container'));
    }
    await page.evaluate(() => {
      const spots = ['info', 'quiz', 'jump'].map((id, i) => ({
        id, label: id, markerIcon: id, description: '説明', pitch: is2DMode ? 50 : 0,
        yaw: is2DMode ? 30 + i * 20 : (i - 1) * 24,
        jumpSceneId: i === 2 ? allImages.find(img => img.type !== 'folder' && img.id !== currentFileId).id : ''
      }));
      if (is2DMode) render2DHotspots(spots);
      else createPannellumViewerConfig('', spots).hotSpots.forEach(spot => viewer.addHotSpot(spot));
    });
    const markers = page.locator('.hs-marker');
    await expect(markers).toHaveCount(3);
    for (const marker of await markers.all()) {
      await marker.focus();
      await expect(marker).toBeFocused();
      await expect(marker).toHaveAccessibleName(/info|quiz|jump/);
      const rect = await marker.boundingBox();
      expect(rect.width).toBeCloseTo(22);
      expect(rect.height).toBeCloseTo(22);
      expect(await marker.evaluate(el => {
        const r = el.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2;
        return [[21,0], [-21,0], [0,21], [0,-21]].every(([dx, dy]) => el.contains(document.elementFromPoint(x+dx, y+dy)));
      })).toBe(true);
    }
    await markers.first().press('Enter');
    await expect(page.locator('#active-info-popup')).toBeVisible();
    await markers.nth(1).press('Space');
    await expect(page.locator('#quiz-modal-overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    const id = await page.evaluate(() => currentFileId);
    await markers.last().click();
    await page.waitForFunction(previous => currentFileId !== previous && !isSwitching, id);
  });
}

test('320pxの編集ツールから共有URL・埋め込み・QRに編集情報を渡さない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openJapaneseTour(page, '/?mode=edit&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  await activateEditing(page);
  await page.locator('#embed-btn').click();
  for (const format of ['url', 'iframe', 'qr']) {
    await page.locator(`label:has(input[name="share-format"][value="${format}"])`).click();
    const output = await page.locator('#share-output').inputValue();
    expect(output).toContain('mode=public');
    expect(output).not.toMatch(/editKey|editToken|mode=edit|fixture-edit-token|__actor|playwright-owner/i);
    if (format === 'iframe') expect(output).toContain('<iframe');
  }
  await expect(page.locator('#share-qr-code svg')).toBeVisible();
});

test('単一画像は移動バーなし、空フォルダでも一覧と戻ると追加が使える', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=edit&storageMode=single');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#scene-nav')).toBeHidden();
  await openJapaneseTour(page, '/?mode=edit&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  await activateEditing(page);
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [] } }; });
  await page.locator('#scene-list-toggle').click();
  await page.locator('.scene-folder-item').click();
  await expect(page.locator('#sidebar-back-btn')).toBeVisible();
  for (const id of ['scene-prev', 'scene-next']) await expect(page.locator('#' + id)).toBeDisabled();
  await expect(page.locator('#btn-home')).toBeEnabled();
  await page.locator('#upload-btn').click();
  await expect(page.locator('#upload-modal')).toBeVisible();
  await page.evaluate(() => closeUploadModal());
  await page.locator('#sidebar-back-btn').click();
  await expect(page.locator('#scene-next')).toBeEnabled();
});

test('前後はフォルダを飛ばし表示順に循環、閲覧では管理操作を公開しない', async ({ page }) => {
  await openJapaneseTour(page, '/?mode=public&sceneType=360');
  await expect(page.locator('#loading')).toBeHidden();
  for (const [action, index] of [['prev', 1], ['next', 0], ['next', 1]]) {
    await page.locator('#scene-' + action).click();
    await expect(page.locator('#loading')).toBeHidden();
    await expect(page.locator('.scene-item').nth(index)).toHaveClass(/active/);
    expect(await page.evaluate(() => previousSceneId)).toBeNull();
  }
  await page.locator('#scene-list-toggle').click();
  await expect(page.locator('.scene-menu-button, .scene-drag-handle')).toHaveCount(0);
  await expect(page.locator('#upload-btn')).toBeHidden();
});

async function openHarness(page, viewport, options) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  const params = new URLSearchParams({
    mode: options.mode,
    sceneType: options.sceneType
  });
  if (options.storageMode) params.set('storageMode', options.storageMode);
  await openJapaneseTour(page, `/?${params.toString()}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await expect(page.locator('#scene-sidebar')).toBeHidden();
  if (options.storageMode === 'single') await expect(page.locator('#scene-nav')).toBeHidden();
  else await expect(page.locator('#scene-nav')).toBeVisible();
}

async function activateEditing(page) {
  if (await page.locator('body').evaluate((body) => body.classList.contains('edit-mode-active'))) return;
  await page.locator('#mode-toggle').click();
  await expect(page.locator('#edit-banner')).toHaveClass(/visible/);
}

async function openNewHotspotForm(page, sceneType) {
  await activateEditing(page);
  const target = page.locator(sceneType === '2D' ? '#flat-map-img' : activeContentSelector(sceneType));
  await expect(target).toBeVisible();
  const rect = await target.boundingBox();
  expect(rect).not.toBeNull();
  const point = {
    x: rect.x + Math.max(36, rect.width * 0.42),
    y: rect.y + Math.max(36, rect.height * 0.28)
  };
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);
  if (await page.locator('#hs-type-selector').isVisible()) {
    await page.locator('#hs-type-selector .hs-type-btn').first().click();
  }
  await expect(page.locator('#hs-form')).toBeVisible();
  return { target, rect, point };
}

async function openNewHotspotFormDirect(page, offset = 0) {
  await activateEditing(page);
  const opened = await page.evaluate((value) => {
    pendingPitch = 12 + value;
    pendingYaw = 24 + value;
    return openPopup(220, 180);
  }, offset);
  expect(opened).toBe(true);
  await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);
  if (await page.locator('#hs-type-selector').isVisible()) {
    await page.locator('#hs-type-selector .hs-type-btn').first().click();
  }
  await expect(page.locator('#hs-form')).toBeVisible();
}

async function chooseHotspotPhoto(page, options = {}) {
  if (!await page.locator('#input-photo-id').isVisible()) await page.locator('#hs-media summary').click();
  const file = {
    ...tinyPngFile,
    name: options.name || tinyPngFile.name
  };
  const fileChooserPromise = page.waitForEvent('filechooser');
  if (options.changeExisting) {
    await page.locator('#hotspot-photo-change-btn').click();
  } else {
    await page.locator('#input-photo-id').selectOption(hotspotPhotoUploadOption);
  }
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(file);
  await page.waitForFunction(() => !hotspotPhotoUploadState.processing && !!hotspotPhotoUploadState.blob);
  await expect(page.locator('#hotspot-photo-upload-card')).toBeVisible();
  await expect(page.locator('#hotspot-photo-error')).toBeHidden();
}

async function cancelHotspotPhotoChooser(page) {
  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.locator('#input-photo-id').selectOption(hotspotPhotoUploadOption);
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles([]);
  await page.locator('#hotspot-photo-file-input').dispatchEvent('cancel');
}

async function readPhotoUploadGeometry(page) {
  return page.evaluate(() => {
    function rect(id) {
      const element = document.getElementById(id);
      const box = element.getBoundingClientRect();
      return {
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        width: box.width,
        height: box.height
      };
    }
    return {
      popup: rect('hotspot-popup'),
      content: rect('hotspot-popup-content'),
      card: rect('hotspot-photo-upload-card'),
      change: rect('hotspot-photo-change-btn'),
      clear: rect('hotspot-photo-clear-btn'),
      save: rect('btn-save'),
      cancel: rect('hs-back-btn'),
      documentScrollWidth: document.documentElement.scrollWidth,
      documentClientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      bodyClientWidth: document.body.clientWidth
    };
  });
}

async function readDraftState(page) {
  return page.evaluate(() => ({
    active: hotspotDraftState.active,
    startSceneId: hotspotDraftState.startSceneId,
    sceneType: hotspotDraftState.sceneType,
    coordinates: hotspotDraftState.coordinates && { ...hotspotDraftState.coordinates },
    initialCoordinates: hotspotDraftState.initialCoordinates && { ...hotspotDraftState.initialCoordinates },
    positionBeforeChange: hotspotDraftState.positionBeforeChange && { ...hotspotDraftState.positionBeforeChange },
    repositioning: hotspotDraftState.repositioning,
    formStartSceneId: hotspotFormSessionState.startSceneId,
    currentFileId
  }));
}

async function readPopupGeometry(page) {
  return page.evaluate(() => {
    const popup = document.getElementById('hotspot-popup');
    const content = document.getElementById('hotspot-popup-content');
    const footer = document.getElementById('hotspot-popup-footer');
    const save = document.getElementById('btn-save');
    const cancel = document.getElementById('hs-back-btn');
    const visual = window.visualViewport;
    function rect(element) {
      const box = element.getBoundingClientRect();
      return {
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        width: box.width,
        height: box.height
      };
    }
    return {
      popup: rect(popup),
      content: rect(content),
      footer: rect(footer),
      adjust: rect(document.getElementById('hs-change-position-btn')),
      save: rect(save),
      cancel: rect(cancel),
      contentClientHeight: content.clientHeight,
      contentScrollHeight: content.scrollHeight,
      popupBackground: getComputedStyle(popup).backgroundColor,
      popupBorderTopLeftRadius: getComputedStyle(popup).borderTopLeftRadius,
      popupBorderBottomLeftRadius: getComputedStyle(popup).borderBottomLeftRadius,
      viewport: visual
        ? { left: visual.offsetLeft, top: visual.offsetTop, right: visual.offsetLeft + visual.width, bottom: visual.offsetTop + visual.height, width: visual.width, height: visual.height }
        : { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight },
      documentScrollWidth: document.documentElement.scrollWidth,
      documentClientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      bodyClientWidth: document.body.clientWidth
    };
  });
}

test('入力位置はクリック位置によらない。回転と高さ縮小でも下書きと添付を保持する', async ({ page }) => {
  await openHarness(page, viewports[0], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  for (const x of [18, 1422]) {
    await page.mouse.click(x, 360);
    await page.locator('.hs-type-btn').first().click();
    const { viewport, popup } = await readPopupGeometry(page);
    expect(Math.round(viewport.right - popup.right)).toBe(12);
    expect(popup.width).toBe(340);
    if (x === 18) await page.locator('#hs-back-btn').click();
  }
  await page.locator('#input-label').fill('右端で追加');
  await page.locator('#input-desc').fill('保持する説明');
  await page.locator('#hs-media summary').click();
  await chooseHotspotPhoto(page);
  await page.evaluate(() => { window.photoDraft = hotspotPhotoUploadState.blob; });
  const draft = await readDraftState(page);
  for (const [width, height] of [[701, 390], [700, 390], [390, 844], [390, 300], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { viewport, popup, adjust, save, cancel, content } = await readPopupGeometry(page);
    if (width > 700) expect([viewport.right - popup.right, popup.width]).toEqual([12, 340]);
    else expect([popup.bottom, popup.width]).toEqual([height, width - 16]);
    expect(content.height).toBeGreaterThan(36);
    for (const button of [adjust, save, cancel]) {
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.top).toBe(save.top);
      expect(button.bottom).toBeLessThanOrEqual(viewport.bottom);
    }
    await page.evaluate(() => stepScene(1));
    expect(await readDraftState(page)).toEqual(draft);
    await expect(page.locator('#input-label')).toHaveValue('右端で追加');
    await expect(page.locator('#input-desc')).toHaveValue('保持する説明');
    expect(await page.evaluate(() => hotspotPhotoUploadState.blob === photoDraft)).toBe(true);
  }
  await page.locator('#hs-back-btn').click();
  await expect(page.locator('#scene-nav')).toBeVisible();
});

async function addPanelSpots(page) {
  await page.evaluate(() => {
    const spots = [
      { label: '写真と音声', photoId: 'a.jpg', audioId: 'a.mp3', description: 'チャペルの解説', linkUrl: 'https://example.com/' },
      { label: '庭', description: '短い説明' },
      { label: '問題', markerIcon: 'quiz', description: '質問|回答' },
      { label: '行き先', jumpSceneId: allImages.find(i => i.type !== 'folder' && i.id !== currentFileId).id }
    ].map((spot, i) => ({ id: 'panel-' + i, fileId: currentFileId, pitch: is2DMode ? 32 : 35,
      yaw: is2DMode ? 12 + i * 11 : -136 + i * 38, ...spot }));
    if (is2DMode) render2DHotspots(spots);
    else createPannellumViewerConfig('', spots).hotSpots.forEach(spot => viewer.addHotSpot(spot));
  });
  return page.locator('.hs-marker:not(.hs-marker-draft)');
}

for (const sceneType of ['360', '2D']) {
  test(`プレビューの音声と強調を解除し同じスポットを編集できる ${sceneType}`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode: 'edit', sceneType });
    await activateEditing(page);
    const marker = (await addPanelSpots(page)).first();
    const wav = createWavBuffer({ duration: 5, sampleRate: 8000 });
    await page.evaluate(dataUri => {
      __HARNESS_BEHAVIOR__.getHotspotAudioData = { response: { success: true, dataUri, mimeType: 'audio/wav' } };
    }, 'data:audio/wav;base64,' + wav.toString('base64'));
    await page.locator('#mode-toggle').click();
    await marker.click();
    const panel = page.locator('#active-info-popup');
    await expect(panel).toContainText('チャペルの解説');
    await expect(marker).toHaveClass(/hs-marker-selected/);
    await expect(panel.locator('audio')).toHaveAttribute('src', /^data:audio/);
    const audio = await panel.locator('audio').elementHandle();
    await audio.evaluate(el => el.play());
    await page.getByRole('button', { name: '編集に戻る' }).click();
    expect(await audio.evaluate(el => el.paused && !el.hasAttribute('src'))).toBe(true);
    await expect(panel).toHaveCount(0);
    await expect(page.locator('.hs-marker-selected')).toHaveCount(0);
    await marker.click();
    await expect(page.locator('#input-label')).toHaveValue('写真と音声');
    await page.locator('#input-desc').fill('編集中の説明');
    await expect(page.locator('#mode-toggle')).toBeDisabled();
    await page.evaluate(() => toggleMode());
    await expect(page.locator('#hotspot-popup')).toBeVisible();
    await expect(page.locator('#input-desc')).toHaveValue('編集中の説明');
  });
}

test('スポットの保存中はフォームを閉じてもプレビューへ移らない', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await openNewHotspotForm(page, '360');
  await page.locator('#input-label').fill('保存完了待ち');
  expect(await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.saveHotspot = { delay: 300 };
    document.getElementById('btn-save').click();
    closePopup();
    const disabled = document.getElementById('mode-toggle').disabled;
    toggleMode();
    return [disabled, isEditMode];
  })).toEqual([true, true]);
  await expect(page.locator('#mode-toggle')).toBeEnabled();
  await page.locator('#mode-toggle').click();
  await page.getByRole('button', { name: '保存完了待ちを開く' }).click();
  await expect(page.locator('#active-info-popup')).toContainText('保存完了待ち');
});

test('プレビュー切替はスポット移動の開始から保存完了または取消までロックする', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  const marker = (await addPanelSpots(page)).nth(1);
  const toggle = page.locator('#mode-toggle');
  for (const save of [false, true]) {
    await marker.press('Shift+F10');
    await page.locator('#hs-ctx-move-btn').click();
    await expect(toggle).toBeDisabled();
    await page.evaluate(() => toggleMode());
    expect(await page.evaluate(() => [isEditMode, hotspotMoveState.active])).toEqual([true, true]);
    if (save) {
      await page.evaluate(() => { __HARNESS_BEHAVIOR__.updateHotspot = { delay: 500 }; });
      await page.mouse.click(470, 400);
      expect(await page.evaluate(() => {
        toggleMode();
        return [hotspotMoveState.saving, isEditMode];
      })).toEqual([true, true]);
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(toggle).toBeEnabled();
  }
  await toggle.click();
  await expect(page.locator('#edit-banner')).toBeHidden();
});

test('マーカーのShift+F10はビューアのズームキーを押したままにしない', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  const marker = (await addPanelSpots(page)).nth(1);
  await page.evaluate(() => {
    // Pannellum uses Shift and Ctrl for zooming. Moving focus to the menu prevents it from receiving keyup.
    window.viewerKeys = [];
    document.getElementById('panorama').addEventListener('keydown', e => viewerKeys.push(e.key));
  });
  await marker.press('Shift+F10');
  await expect(page.locator('#hs-ctx-edit-btn')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(marker).toBeFocused();
  await marker.press('Control');
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => viewerKeys)).toEqual(['ArrowRight']);
});

test('写真側で始まったズームは修飾キーを押したままマーカーや共有を選んでも止まる', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  const marker = (await addPanelSpots(page)).nth(1);
  const share = page.locator('#embed-btn');
  await page.evaluate(() => {
    const panorama = document.getElementById('panorama');
    panorama.tabIndex = 0;
    panorama.addEventListener('keydown', e => {
      if (e.key === 'Shift' || e.key === 'Control') window.zooming = true;
    });
    viewer.stopMovement = () => { window.zooming = false; };
  });
  for (const [key, target, button, opened] of [
    ['Control', marker, 'right', '#hotspot-context-menu'],
    ['Shift', marker, 'left', '#hotspot-popup'],
    ['Control', share, 'left', '#embed-modal'],
    ['Shift', share, 'left', '#embed-modal']
  ]) {
    await page.locator('#panorama').focus();
    await page.keyboard.down(key);
    await page.locator('#panorama').dispatchEvent('pointerdown', { ctrlKey: key === 'Control', shiftKey: key === 'Shift' });
    expect(await page.evaluate(() => window.zooming)).toBe(true);
    await target.click({ button });
    await page.keyboard.up(key);
    await expect(page.locator(opened)).toBeVisible();
    expect(await page.evaluate(() => window.zooming)).toBe(false);
    await page.keyboard.press('Escape');
  }
});

for (const [width, height] of [[844, 390], [667, 375], [390, 844], [600, 800]]) {
  test(`縦向き・横向きでキーボードを開いても入力・保存・取消を操作できる ${width}`, async ({ page }) => {
    await openHarness(page, { width, height }, { mode: 'edit', sceneType: '360' });
    await openNewHotspotFormDirect(page);
    const label = page.locator('#input-label');
    await label.fill('礼拝堂');
    for (const available of [150, 160, 180, 210, 260, 280, 300, 301, 310, 320, height]) {
      const field = available < 260 ? label : page.locator('#input-desc');
      await field.focus();
      await page.evaluate(h => {
        Object.defineProperty(visualViewport, 'height', { configurable: true, value: h });
        visualViewport.dispatchEvent(new Event('resize'));
      }, available);
      await page.waitForFunction(h => document.getElementById('ui-overlay').style
        .getPropertyValue('--hotspot-visual-height') === h + 'px', available);
      const { popup, content, adjust, save, cancel } = await readPopupGeometry(page);
      const input = await field.boundingBox();
      expect(popup.top).toBeGreaterThanOrEqual(0);
      expect(popup.bottom).toBeLessThanOrEqual(available);
      expect(input.y).toBeGreaterThanOrEqual(content.top);
      expect(input.y + input.height).toBeLessThanOrEqual(content.bottom);
      for (const button of [adjust, save, cancel]) {
        expect(button.top).toBeGreaterThanOrEqual(content.bottom);
        expect(button.bottom).toBeLessThanOrEqual(popup.bottom);
      }
      await page.locator('#hs-back-btn').click({ trial: true });
      await page.locator('#btn-save').click({ trial: true });
      await expect(label).toHaveValue('礼拝堂');
      if (available === 301) {
        // The user can focus the description while the keyboard stays open, even without a viewport resize.
        await label.focus();
        await field.focus();
        await expect(field).toBeInViewport({ ratio: 1 });
      }
    }
    await page.locator('#btn-save').click();
    await expect(page.locator('#hotspot-popup')).toBeHidden();
  });
}

for (const [width, height, available, input] of [[390, 844, 460, '#input-label'], [600, 800, 301, '#input-desc']]) {
  test(`入力欄から外観まで手動でスクロールしたら表示域が変わっても巻き戻さない ${width}`, async ({ page }) => {
    await openHarness(page, { width, height }, { mode: 'edit', sceneType: '360' });
    await openNewHotspotFormDirect(page);
    await page.locator('#hs-media summary').click();
    const field = page.locator(input);
    const content = page.locator('#hotspot-popup-content');
    const appearance = page.locator('#marker-style-toggle');
    const viewport = (height, type = 'resize') => page.evaluate(({ height, type }) => {
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: height });
      Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: type === 'scroll' ? 12 : 0 });
      visualViewport.dispatchEvent(new Event(type));
      return new Promise(resolve => requestAnimationFrame(resolve));
    }, { height, type });
    await field.focus();
    await viewport(available);
    await expect(field).toBeInViewport({ ratio: 1 });
    for (const [next, type] of [[available, 'scroll'], [available - 44, 'resize'], [height, 'resize']]) {
      const before = await content.evaluate(el => {
        el.scrollTop = el.scrollHeight;
        // The viewport may move before the form receives its scroll event.
        visualViewport.dispatchEvent(new Event('scroll'));
        return el.scrollTop;
      });
      await expect(appearance).toBeInViewport({ ratio: 1 });
      await viewport(next, type);
      await expect(field).toBeFocused();
      if (next < height) expect.soft(await content.evaluate(el => el.scrollTop), type).toBe(before);
      if (next >= available) await expect(appearance).toBeInViewport({ ratio: 1 });
    }
  });
}

test('調整取消と新規・既存フォームの閉鎖で起点にフォーカスを戻す', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  const add = page.locator('#edit-banner');
  await expect(add).toHaveText('');
  await expect(add).toHaveAttribute('title', 'スポットを追加');
  await expect(add.locator('svg')).toBeVisible();
  expect(await add.boundingBox()).toMatchObject({ width: 44, height: 44 });
  await add.press('Enter');
  await page.locator('.hs-type-btn').first().press('Enter');
  const adjust = page.locator('#hs-change-position-btn');
  await adjust.press('Enter');
  await expect(page.getByRole('button', { name: '調整を取消' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(adjust).toBeFocused();
  await page.locator('#hs-back-btn').press('Enter');
  await expect(add).toBeFocused();
  const marker = (await addPanelSpots(page)).nth(1);
  await marker.press('Enter');
  await expect(page.locator('#input-label')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(marker).toBeFocused();
  await marker.press('ContextMenu');
  await page.locator('#hs-ctx-edit-btn').press('Enter');
  await page.locator('#hs-back-btn').click();
  await expect(marker).toBeFocused();
  await marker.press('Enter');
  await expect(page.locator('#input-label')).toBeFocused();
  // Pannellum hides markers that rotate out of view.
  await marker.evaluate(el => { el.style.visibility = 'hidden'; });
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();
});

test('解説を閉じて見回しても吹き出しが残らない', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'internal', sceneType: '360' });
  const marker = (await addPanelSpots(page)).nth(1);
  await marker.click();
  await page.locator('.info-popup-close').click();
  await expect(marker).toBeFocused();
  await expect(page.locator('.jump-hover-tooltip')).toHaveCount(0);
  await marker.press('ArrowRight');
  await expect(page.locator('.jump-hover-tooltip')).toHaveCount(0);
  for (const key of ['d', 'w', 'a', 's', '-', '=', '+', ';']) {
    await page.mouse.move(10, 420);
    await marker.hover();
    await expect(page.locator('.jump-hover-tooltip')).toHaveText('庭');
    if (key === ';') await marker.dispatchEvent('keydown', { key, code: 'Semicolon', keyCode: 187 });
    else await marker.press(key);
    await expect(page.locator('.jump-hover-tooltip')).toHaveCount(0);
  }
  await page.mouse.move(10, 420);
  await marker.blur();
  await marker.focus();
  await expect(page.locator('.jump-hover-tooltip')).toHaveText('庭');
  await page.mouse.wheel(0, 100);
  await expect(page.locator('.jump-hover-tooltip')).toHaveCount(0);
});

test('解説上の共有をEscで先に閉じ、次のEscで解説を閉じる', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  const marker = (await addPanelSpots(page)).nth(1);
  await marker.click();
  await page.locator('#embed-btn').click();
  await expect(page.locator('#embed-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#embed-modal')).toBeHidden();
  await expect(page.locator('#embed-btn')).toBeFocused();
  await expect(page.locator('#active-info-popup')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#active-info-popup')).toHaveCount(0);
  await expect(marker).toBeFocused();
});

test('単一画像では移動先付きのマーカーを編集や位置変更で上書きしない', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await activateEditing(page);
  await page.evaluate(() => addSpotToViewer({
    fileId: currentFileId, label: '庭', jumpSceneId: 'garden', pitch: 0, yaw: 0
  }, 'jump'));
  const marker = page.getByRole('button', { name: '庭を開く' });
  await marker.click();
  await expect(page.locator('#hotspot-popup')).toBeHidden();
  await expect(page.locator('#toast-msg')).toContainText('単一画像');
  await marker.click({ button: 'right' });
  await page.locator('#hs-ctx-move-btn').click();
  await expect(page.locator('.hs-marker-move-preview')).toHaveCount(0);
  await expect(marker).toHaveClass(/hs-marker-jump/);
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => ['saveHotspot', 'updateHotspot'].includes(c.method)))).toHaveLength(0);
});

test.describe('パネル操作', () => {
  test.use({ hasTouch: true });
  for (const [width, height] of [
    [320, 300], [320, 320], [390, 360], [480, 300], [568, 280], [568, 320], [844, 300], [1360, 300],
    [1360, 381], [1360, 390], [1920, 381], [1920, 390], [1920, 420]
  ]) {
    test(`一覧を開いても移動の取消ボタンが隠れない ${width}×${height}`, async ({ page }) => {
      await openHarness(page, { width, height }, { mode: 'edit', sceneType: '360' });
      await activateEditing(page);
      // Use enough items for the list to extend below the Cancel button even on wide screens.
      await page.evaluate(() => {
        const extra = Array.from({ length: 12 }, (_, i) => ({ ...allImages[1], id: 'fixture-extra-' + i }));
        allImages.push(...extra);
        buildSceneSidebar(allImages);
      });
      const marker = (await addPanelSpots(page)).nth(2);
      await marker.press('Shift+F10');
      await page.locator('#hs-ctx-move-btn').tap();
      await page.locator('#scene-list-toggle').tap();
      const cancel = page.locator('#cancel-hotspot-move');
      const sidebar = page.locator('#scene-sidebar');
      const add = page.locator('#edit-banner');
      await expect(sidebar).toBeVisible();
      const rect = await cancel.evaluate(el => el.getBoundingClientRect().toJSON());
      for (const selector of ['#scene-sidebar', '#edit-banner', '#viewer-tools', '#tour-header', '#toast']) {
        const other = await page.locator(selector).evaluate(el => el.getBoundingClientRect().toJSON());
        expect(overlapArea(rect, other), selector).toBe(0);
      }
      if (width < 480) await expect(add).toBeHidden();
      else expect(rect.top).toBe((await add.boundingBox()).y);
      if (height <= 300) {
        expect(await sidebar.evaluate(el => {
          el.scrollTop = el.scrollHeight;
          return el.scrollTop;
        })).toBeGreaterThan(0);
      }
      await expect(page.locator('#mode-toggle')).toBeDisabled();
      await cancel.tap();
      await expect(sidebar).toBeVisible();
      await expect(add).toBeVisible();
      await expect(marker).toBeFocused();
    });
  }

  for (const action of ['取消ボタン', 'Escape']) {
    test(`移動元が画面外で非表示なら追加にフォーカスを戻す ${action}`, async ({ page }) => {
      await openHarness(page, { width: 320, height: 320 }, { mode: 'edit', sceneType: '360' });
      await activateEditing(page);
      const marker = (await addPanelSpots(page)).nth(2);
      await marker.press('Shift+F10');
      await page.locator('#hs-ctx-move-btn').tap();
      await page.evaluate(() => viewer.setYaw(hotspotMoveState.target.yaw + 180));
      await expect(marker).toBeHidden();
      if (action === 'Escape') await page.keyboard.press('Escape');
      else {
        await page.locator('#scene-list-toggle').tap();
        await page.locator('#cancel-hotspot-move').tap();
      }
      await expect(page.locator('#edit-banner')).toBeFocused();
      await expect(page.locator('#mode-toggle')).toBeEnabled();
    });
  }

  for (const [width, height, small, input, layout] of [
    [320, 568, 310, '#input-desc', false],
    [390, 844, 460, '#input-link-url', true]
  ]) {
    test(`手動で隠した欄が再び見えたら同じ欄の再タップ後も表示する ${width}`, async ({ page }) => {
      await openHarness(page, { width, height }, { mode: 'edit', sceneType: '360' });
      await openNewHotspotFormDirect(page);
      await page.locator('#hs-form details').evaluateAll(items => items.forEach(el => { el.open = true; }));
      if (layout) await page.locator('#marker-style-toggle').tap();
      const field = page.locator(input);
      const resize = async height => {
        if (layout) await page.setViewportSize({ width, height });
        else await page.evaluate(h => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: h });
          visualViewport.dispatchEvent(new Event('resize'));
        }, height);
        await expect(page.locator('#ui-overlay')).toHaveCSS('--hotspot-visual-height', height + 'px');
      };
      await field.tap();
      await resize(small);
      await expect(field).toBeInViewport({ ratio: 0.99 });
      await page.locator('#hotspot-popup-content').evaluate((el, bottom) => { el.scrollTop = bottom ? el.scrollHeight : 0; }, layout);
      await expect(field).not.toBeInViewport();
      await resize(height);
      await expect(field).toBeInViewport({ ratio: 0.99 });
      await expect(field).toBeFocused();
      await field.tap();
      await resize(small);
      await expect(field).toBeInViewport({ ratio: 0.99 });
    });
  }

  for (const [width, height, nextWidth, nextHeight, input] of [
    [320, 568, 568, 320, '#input-desc'],
    [390, 844, 390, 420, '#input-link-url']
  ]) {
    test(`画面の回転や縮小後もタップした入力欄を表示する ${width}×${height}`, async ({ page }) => {
      await openHarness(page, { width, height }, { mode: 'edit', sceneType: '360' });
      await openNewHotspotFormDirect(page);
      await expect(page.locator('#input-label')).toBeFocused();
      if (input === '#input-link-url') await page.locator('#hs-link summary').tap();
      const field = page.locator(input);
      await field.tap();
      // The link field boundary is subject to subpixel rounding.
      await expect(field).toBeInViewport({ ratio: 0.99 });
      await page.setViewportSize({ width: nextWidth, height: nextHeight });
      await expect(page.locator('#ui-overlay')).toHaveCSS('--hotspot-visual-height', nextHeight + 'px');
      await expect(field).toBeFocused();
      await expect(field).toBeInViewport({ ratio: 0.99 });
    });
  }

  for (const sceneType of ['360', '2D']) {
    test(`キーボードで移動を取り消すと元のマーカーにフォーカスが戻る ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await activateEditing(page);
      const marker = (await addPanelSpots(page)).nth(1);
      for (const key of ['Enter', 'Escape']) {
        await marker.press('Shift+F10');
        await page.keyboard.press('Tab');
        await expect(page.locator('#hs-ctx-move-btn')).toBeFocused();
        await page.keyboard.press('Enter');
        await focusWithKeyboard(page, '#cancel-hotspot-move');
        await page.keyboard.press(key);
        await expect(page.locator('#cancel-hotspot-move')).toBeHidden();
        await expect(marker).toBeFocused();
      }
    });

    test(`長押しで始めた移動をタップで取り消してプレビューに戻れる ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[2], { mode: 'edit', sceneType });
      await activateEditing(page);
      const marker = (await addPanelSpots(page)).nth(2);
      const before = await marker.boundingBox();
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [{ x: before.x + before.width / 2, y: before.y + before.height / 2 }]
      });
      await expect(page.locator('#hotspot-context-menu')).toBeVisible();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.locator('#hs-ctx-move-btn').tap();
      await expect(page.locator('#mode-toggle')).toBeDisabled();
      await expect(marker).toHaveClass(/hs-marker-moving-source/);
      const cancel = page.getByRole('button', { name: '移動を取り消す' });
      await expect(cancel).toBeVisible();
      expect((await cancel.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await expect(cancel).toHaveCSS('backdrop-filter', /blur/);
      await cancel.tap();
      await expect(cancel).toBeHidden();
      await expect(marker).toBeFocused();
      await expect(page.locator('.hs-move-preview-positioner, .hs-marker-moving-source')).toHaveCount(0);
      const after = await marker.boundingBox();
      expect(after.x).toBeCloseTo(before.x);
      expect(after.y).toBeCloseTo(before.y);
      expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'updateHotspot'))).toHaveLength(0);
      await page.locator('#mode-toggle').tap();
      await expect(page.locator('#mode-toggle')).toHaveAccessibleName('編集に戻る');
    });

    test(`空のサブフォルダでも編集と位置変更で表示中の移動先を保持する ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[0], { mode: 'edit', sceneType });
      await activateEditing(page);
      const jumpSceneId = await page.evaluate(() => {
        const target = allImages.find(i => i.type !== 'folder' && i.id !== currentFileId);
        const center = is2DMode ? 50 : 0;
        addSpotToViewer({ fileId: currentFileId, label: '庭', jumpSceneId: target.id, pitch: center, yaw: center }, 'jump');
        __HARNESS_BEHAVIOR__.navigateToFolder = { response: { images: [] } };
        return target.id;
      });
      await page.locator('#scene-list-toggle').click();
      await page.locator('.scene-folder-item').click();
      await page.waitForFunction(() => allImages.length === 0 && folderStack.length === 1);
      const marker = page.locator('.hs-marker-jump');
      await marker.click({ button: 'right' });
      await page.locator('#hs-ctx-edit-btn').click();
      await expect(page.locator('#input-jump-scene')).toHaveValue(jumpSceneId);
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      await marker.click({ button: 'right' });
      await page.locator('#hs-ctx-move-btn').click();
      await expect(page.locator('.hs-marker-move-preview')).toBeVisible();
      await page.mouse.click(840, 510);
      await expect(page.locator('.hs-marker-move-preview')).toHaveCount(0);
      const updates = await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'updateHotspot').map(c => c.args[0]));
      expect(updates).toMatchObject([{ jumpSceneId }, { jumpSceneId }]);
    });

    test(`移動中に別のマーカーを押しても移動を暗黙に取り消さない ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await activateEditing(page);
      const markers = await addPanelSpots(page);
      await markers.nth(1).click({ button: 'right' });
      await page.locator('#hs-ctx-move-btn').click();
      await markers.first().click();
      await markers.first().press('Shift+F10');
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      await expect(page.locator('#hotspot-context-menu')).toBeHidden();
      expect(await page.evaluate(() => hotspotMoveState.target?.id)).toBe('panel-1');
      await page.keyboard.press('Escape');
      expect(await page.evaluate(() => hotspotMoveState.active)).toBe(false);
      expect(await page.evaluate(() => __HARNESS_CALLS__.some(c => c.method === 'updateHotspot'))).toBe(false);
    });

    test(`既存の編集はタップで開き、種類と添付を保持する ${sceneType}`, async ({ page }) => {
      await openHarness(page, { width: 844, height: 390 }, { mode: 'edit', sceneType });
      await activateEditing(page);
      const markers = await addPanelSpots(page);
      await markers.first().tap();
      await expect(page.locator('#input-label')).toHaveValue('写真と音声');
      await expect(page.locator('#hs-type-back-btn')).toBeHidden();
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      const update = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'updateHotspot').args[0]);
      expect(update).toMatchObject({ photoId: 'a.jpg', audioId: 'a.mp3', description: 'チャペルの解説' });
      const quiz = page.getByRole('button', { name: '問題を開く' });
      await quiz.press('Enter');
      await expect(page.locator('#quiz-input-question')).toHaveValue('質問');
      await expect(page.locator('#quiz-input-answer')).toHaveValue('回答');
      await page.locator('#marker-style-toggle').click();
      await expect(page.locator('#marker-icon')).toBeDisabled();
      await page.locator('#hs-back-btn').click();
      await quiz.press('Shift+F10');
      await expect(page.locator('#hs-ctx-edit-btn')).toBeFocused();
      await expect(page.locator('#hs-ctx-move-btn')).toBeVisible();
      await expect(page.locator('#hs-ctx-delete-btn')).toBeVisible();
      await page.keyboard.press('Escape');
      const rect = await quiz.boundingBox();
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [{ x: rect.x + 11, y: rect.y + 11 }]
      });
      for (const dx of [1, 2, 4]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: rect.x + 11 + dx, y: rect.y + 11 }]
        });
      }
      await expect(page.locator('#hotspot-context-menu')).toBeVisible();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      await page.locator('#hs-ctx-edit-btn').tap();
      await expect(page.locator('#quiz-input-answer')).toHaveValue('回答');
    });

    test(`解説パネルを開いたまま見回して選択を切り替える ${sceneType}`, async ({ page }) => {
      await openHarness(page, { width: 701, height: 720 }, { mode: 'internal', sceneType });
      const src = 'data:audio/wav;base64,' + createWavBuffer({ duration: 5, sampleRate: 8000 }).toString('base64');
      await page.evaluate(dataUri => {
        // Hold the actual photo response for A until the panel switches to B.
        const requestPhoto = requestHotspotPhoto;
        requestHotspotPhoto = (args, callbacks) => {
          if (args.photoId !== 'a.jpg' || !callbacks?.success) return requestPhoto(args, callbacks);
          requestPhoto(args, {
            ...callbacks,
            success(uri) { window.deliverPhoto = () => callbacks.success(uri); }
          });
        };
        __HARNESS_BEHAVIOR__.getHotspotAudioData = { response: { success: true, dataUri, mimeType: 'audio/wav' } };
      }, src);
      const markers = await addPanelSpots(page);
      const a = markers.first(), b = markers.nth(1);
      const panel = page.locator('#active-info-popup');
      const tip = page.locator('.jump-hover-tooltip');
      await b.hover();
      await expect(tip).toHaveText('庭');
      await page.mouse.move(20, 410);
      await expect(tip).toBeHidden();
      await b.focus();
      await expect(tip).toHaveText('庭');
      await expect(panel).toHaveCount(0);
      await a.tap();
      await expect(panel).toContainText('チャペルの解説');
      await expect(a).toHaveClass(/hs-marker-selected/);
      const box = await panel.boundingBox();
      expect([box.x, box.width]).toEqual([349, 340]);
      const audio = await panel.locator('audio').elementHandle();
      await expect(panel.locator('audio')).toHaveAttribute('src', /^data:audio/);
      await audio.evaluate(el => el.play());
      if (sceneType === '360') {
        const yaw = await page.evaluate(() => viewer.getYaw());
        await page.mouse.move(130, 420);
        await page.mouse.down();
        await page.mouse.move(172, 425, { steps: 5 });
        await page.mouse.up();
        expect(await page.evaluate(() => viewer.getYaw())).not.toBe(yaw);
        expect(await panel.boundingBox()).toEqual(box);
      }
      await page.setViewportSize({ width: 700, height: 720 });
      const sheet = await panel.boundingBox();
      expect(sheet.width).toBe(684);
      expect(sheet.y + sheet.height).toBeLessThanOrEqual((await page.locator('#scene-nav').boundingBox()).y);
      await expect(panel.locator('img')).toHaveCount(0);
      await b.tap();
      await expect(panel).toHaveCount(1);
      await expect(panel).toContainText('短い説明');
      await expect(a).not.toBeFocused();
      await expect(page.locator('.hs-marker-selected')).toHaveCount(1);
      await expect(b).toHaveClass(/hs-marker-selected/);
      expect(await audio.evaluate(el => el.paused && !el.hasAttribute('src'))).toBe(true);
      await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'getHotspotPhotoDataUri' && c.completedAt));
      await page.evaluate(() => window.deliverPhoto());
      await expect(panel.locator('img, audio, a')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(b).toBeFocused();
      await expect(page.locator('.hs-marker-selected')).toHaveCount(0);
    });

    test(`解説パネルの写真拡大とEsc、クイズ、直接移動 ${sceneType}`, async ({ page }) => {
      await openHarness(page, { width: 844, height: 390 }, { mode: 'public', sceneType });
      const markers = await addPanelSpots(page);
      const panel = page.locator('#active-info-popup');
      await markers.first().press('Space');
      await expect(panel.locator('img')).toBeVisible();
      expect(overlapArea(await panel.evaluate(el => el.getBoundingClientRect().toJSON()),
        await page.locator('#scene-nav').evaluate(el => el.getBoundingClientRect().toJSON()))).toBe(0);
      await panel.locator('.info-popup-photo-button').click();
      await expect(page.locator('#photo-lightbox')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#photo-lightbox')).toBeHidden();
      await expect(panel).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(markers.first()).toBeFocused();
      await markers.nth(1).press('Enter');
      await markers.nth(2).click();
      await expect(panel).toHaveCount(0);
      await expect(page.locator('.hs-marker-selected')).toHaveCount(0);
      const quiz = await page.locator('.quiz-card-container').boundingBox();
      expect([quiz.x + quiz.width / 2, quiz.y + quiz.height / 2]).toEqual([422, 195]);
      await page.locator('#quiz-flip-button').click();
      await expect(page.locator('#quiz-card-answer')).toHaveText('回答');
      await page.keyboard.press('Escape');
      await markers.nth(1).click();
      await markers.last().focus();
      await expect(page.locator('.jump-hover-tooltip')).toContainText('へ');
      await expect(markers.last().locator('.marker-icon-info svg')).toBeHidden();
      expect(await markers.last().locator('.hs-marker-core').evaluate(el =>
        getComputedStyle(el, '::after').content)).not.toBe('none');
      const id = await page.evaluate(() => currentFileId);
      await markers.last().click();
      await expect(panel).toHaveCount(0);
      await expect(page.locator('.hs-marker-selected')).toHaveCount(0);
      await page.waitForFunction(old => currentFileId !== old && !isSwitching, id);
    });
  }
});

test('＋から種類を選び、折りたたみ内のエラーを展開して再入力できる', async ({ page }) => {
  await openHarness(page, { width: 390, height: 844 }, { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.getByRole('button', { name: 'スポットを追加' }).click();
  await expect(page.locator('#edit-banner')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(175, 235);
  await page.getByRole('button', { name: /^クイズ/ }).click();
  await page.locator('#input-label').fill('テスト');
  await page.locator('#quiz-input-question').fill('問い');
  await page.locator('#quiz-input-answer').fill('答え');
  const link = page.locator('#input-link-url');
  await expect(link).toBeHidden();
  await page.locator('#hs-link summary').click();
  await link.fill('invalid');
  await page.locator('#hs-link summary').click();
  await page.locator('#btn-save').click();
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  expect(await page.evaluate(() => __HARNESS_CALLS__.some(c => c.method === 'saveHotspot'))).toBe(false);
  await link.fill('https://example.com/');
  await page.locator('#btn-save').click();
  await expect(page.locator('#hotspot-popup')).toBeHidden();
  const save = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'saveHotspot').args[0]);
  expect(save).toMatchObject({ description: '問い|答え', markerIcon: 'quiz', linkUrl: 'https://example.com/' });
});

test('キーボードで中央に移動先を追加し、単一画像では解説とクイズだけ選べる', async ({ page }) => {
  for (const storageMode of ['folder', 'single']) {
    const sceneType = storageMode === 'single' ? '360' : '2D';
    await openHarness(page, viewports[1], { mode: 'edit', sceneType, storageMode });
    await activateEditing(page);
    await page.locator('#edit-banner').press('Enter');
    const center = sceneType === '360' ? 0 : 50;
    expect((await readDraftState(page)).coordinates).toEqual({ pitch: center, yaw: center });
    if (storageMode === 'single') {
      await page.locator('#input-label').fill('庭');
      await page.locator('#input-desc').fill('説明');
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      await page.locator('#edit-banner').press('Enter');
      await page.locator('#hs-type-back-btn').click();
      await expect(page.locator('.hs-type-btn:visible')).toHaveCount(2);
      await expect(page.locator('#hs-jump-type')).toBeHidden();
      await page.getByRole('button', { name: /^クイズ/ }).click();
      await expect(page.locator('#quiz-input-question')).toBeVisible();
      await expect(page.locator('#input-jump-scene')).toBeHidden();
      await page.locator('#input-label').fill('問題');
      await page.locator('#quiz-input-question').fill('質問');
      await page.locator('#quiz-input-answer').fill('答え');
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      const saves = await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'saveHotspot').map(c => c.args[0]));
      expect(saves).toMatchObject([
        { label: '庭', description: '説明', jumpSceneId: '' },
        { markerIcon: 'quiz', description: '質問|答え', jumpSceneId: '' }
      ]);
    } else {
      await page.locator('#hs-jump-type').click();
      await page.locator('#btn-save').click();
      await expect(page.locator('#input-jump-scene')).toBeFocused();
      const [id] = await page.locator('#input-jump-scene').selectOption({ index: 1 });
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      const save = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'saveHotspot').args[0]);
      expect(save).toMatchObject({ jumpSceneId: id, description: '', photoId: '', audioId: '' });
      const name = await page.evaluate(target => getSceneDisplayName(getSceneImageById(target)), id);
      await expect(page.locator('.hs-marker')).toHaveAccessibleName(name + 'を開く');
      await page.locator('.hs-marker').press('Enter');
      await expect(page.locator('#input-jump-scene')).toHaveValue(id);
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      expect(await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'updateHotspot').args[0].jumpSceneId)).toBe(id);
    }
  }
});

for (const touch of [false, true]) {
  test.describe(touch ? 'タッチ' : 'マウス', () => {
    test.use({ hasTouch: touch });
    const sceneType = touch ? '2D' : '360';
    const select = (locator, options) => touch ? locator.tap(options) : locator.click(options);

    test('クイズを閉じると元のマーカーに戻り、名前は残らない', async ({ page }) => {
      await openHarness(page, viewports[1], { mode: touch ? 'edit' : 'public', sceneType });
      if (touch) {
        await activateEditing(page);
        await page.locator('#mode-toggle').tap();
      }
      const marker = (await addPanelSpots(page)).nth(2);
      const overlay = page.locator('#quiz-modal-overlay');
      for (const via of ['閉じる', '背景', 'Escape']) {
        await select(marker);
        await expect(overlay).toBeVisible();
        if (via === 'Escape') await page.keyboard.press('Escape');
        else if (via === '背景') await select(overlay, { position: { x: 10, y: 10 } });
        else await select(page.locator('#quiz-modal-close'));
        await expect(overlay).toBeHidden();
        await expect(marker).toBeFocused();
        // Returning to the marker under the pointer with Escape can fire mouseenter after focus.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await expect.soft(page.locator('.jump-hover-tooltip'), via).toHaveCount(0);
      }
      if (!touch) {
        await page.mouse.move(10, 420);
        await marker.hover();
        await expect(page.locator('.jump-hover-tooltip')).toHaveText('問題');
        await page.mouse.move(10, 420);
      }
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(page.locator('.jump-hover-tooltip')).toHaveText('問題');
    });

    test('操作メニューは同じマーカーを押し直すと閉じる', async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await activateEditing(page);
      const marker = (await addPanelSpots(page)).nth(1);
      const menu = page.locator('#hotspot-context-menu');
      if (touch) {
        const point = await marker.boundingBox();
        const session = await page.context().newCDPSession(page);
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart', touchPoints: [{ x: point.x + 16, y: point.y + 16 }]
        });
        await expect(menu).toBeVisible();
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await marker.click({ button: 'right', position: { x: 16, y: 16 } });
      }
      await expect(menu).toBeVisible();
      await select(marker, { position: { x: 4, y: 4 } });
      await expect(menu).toBeHidden();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      await expect(marker).not.toHaveClass(/hs-marker-selected/);
      await select(marker);
      await expect(page.locator('#input-label')).toHaveValue('庭');
    });
  });
}

async function mockGyroSupport(page) {
  await page.evaluate(() => {
    window.DeviceOrientationEvent = function () {};
    viewer.isOrientationSupported = () => true;
    syncSceneActionButtons();
  });
}

test('白い半透明のロゴは編集時だけ消え、プレビューで戻る', async ({ page }) => {
  await openHarness(page, { width: 360, height: 740 }, { mode: 'edit', sceneType: '360' });
  const logo = page.locator('.topbar-left');
  await expect(logo).toHaveCSS('opacity', '0.5');
  await expect(logo).toHaveCSS('pointer-events', 'none');
  await expect(logo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const mark = await logo.locator('svg').boundingBox();
  const title = await logo.locator('.topbar-title').boundingBox();
  expect(mark.width).toBe(30);
  expect(title.y).toBeGreaterThanOrEqual(mark.y + mark.height);
  await expect(page.locator('#mode-badge')).not.toBeInViewport();
  await activateEditing(page);
  await expect(logo).toBeHidden();
  await expect(page.locator('#mode-badge')).not.toBeInViewport();
  await expect(page.getByRole('status', { name: '編集中' })).toHaveText('編集中');
  await page.locator('#mode-toggle').click();
  await page.locator('#toolbar-theme-toggle').click();
  await expect(logo).toBeInViewport({ ratio: 1 });
  await expect(logo.locator('.topbar-title')).toHaveCSS('color', 'rgb(255, 255, 255)');
});

for (const mode of ['public', 'internal', 'initial', 'edit', 'preview', 'single']) {
  test(`右上の操作は一つのガラス面に重ならず収まる ${mode}`, async ({ page }) => {
    const readOnly = mode === 'public' || mode === 'internal';
    await openHarness(page, viewports[1], {
      mode: readOnly ? mode : 'edit', sceneType: '360', storageMode: mode === 'single' ? 'single' : 'folder'
    });
    if (!readOnly && mode !== 'initial') await activateEditing(page);
    if (mode === 'preview') await page.locator('#mode-toggle').click();
    await mockGyroSupport(page);
    await expect(page.locator('#tour-header .tour-glass')).toHaveCount(1);
    const toolbar = page.locator('.topbar-right');
    const editing = mode === 'edit' || mode === 'single';
    const expected = ['language-trigger', 'toolbar-theme-toggle', 'quality-toggle-btn', 'toolbar-toggle'];
    if (mode !== 'single') expected.push('btn-home');
    if (!readOnly) expected.push('embed-btn', 'mode-toggle');
    if (editing) expected.push('bulk-input-trigger');
    else expected.push('fullscreen-btn', 'gyro-toggle-btn');
    if (mode === 'single') expected.push('open-hotspot-folder-topbar-btn');
    for (const width of [320, 360, 375, 390, 430, 437, 501, 568, 844, 1360]) {
      const height = width === 568 ? 300 : width === 844 ? 390 : 810;
      await page.setViewportSize({ width, height });
      const buttons = await toolbar.locator('button:visible').evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect();
        return {
          ...r.toJSON(), id: el.id, title: el.title, label: el.getAttribute('aria-label'),
          text: el.innerText.trim(), icons: [...el.querySelectorAll('svg')].filter(svg => svg.getClientRects().length).length,
          reachable: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        };
      }));
      expect(buttons.map(b => b.id).sort(), String(width)).toEqual(expected.sort());
      const glass = await toolbar.evaluate(el => el.getBoundingClientRect().toJSON());
      assertInsideViewport({ ...glass, visible: true }, { width, height }, 'toolbar');
      const [logo, add] = await page.evaluate(() => ['.topbar-left', '#edit-banner']
        .map(selector => document.querySelector(selector).getBoundingClientRect().toJSON()));
      expect(logo.width, width + ' logo').toBe(editing ? 0 : 56);
      expect(overlapArea(glass, logo), width + ' logo').toBe(0);
      expect(overlapArea(glass, add), width + ' add').toBe(0);
      const toggle = buttons.find(b => b.id === 'toolbar-toggle');
      expect(toggle.right).toBe(Math.max(...buttons.map(b => b.right)));
      expect(toggle.width).toBe(toggle.height);
      const rows = new Set(buttons.map(b => b.y + b.height / 2));
      const oneRow = readOnly || width >= (editing ? 360 : 390);
      expect(rows.size, String(width)).toBeLessThanOrEqual(oneRow ? 1 : 2);
      for (const [i, b] of buttons.entries()) {
        const id = width + ' ' + b.id;
        expect(b, id).toMatchObject({ text: '', icons: 1, reachable: true, label: b.title });
        expect(b.title, id).toBeTruthy();
        expect(Math.min(b.width, b.height), id).toBeGreaterThanOrEqual(40);
        expect(overlapArea(glass, b), id).toBeCloseTo(b.width * b.height);
        for (const other of buttons.slice(0, i)) expect(overlapArea(b, other), id + ' ' + other.id).toBe(0);
      }
    }
  });
}

for (const mode of ['initial', 'preview']) {
  test(`ジャイロ対応の全画面で操作を1段に保ち、一覧の通知が全画面解除を覆わない ${mode}`, async ({ page }) => {
    await openHarness(page, { width: 320, height: 300 }, { mode: 'edit', sceneType: '360' });
    if (mode === 'preview') {
      await activateEditing(page);
      await page.locator('#mode-toggle').click();
    }
    await mockGyroSupport(page);
    await page.evaluate(() => enterCssFullscreen_());
    const exit = page.getByRole('button', { name: '全画面を終了' });
    await expect(exit).toBeEnabled();
    await expect(page.locator('#gyro-toggle-btn')).toBeVisible();
    await expect(page.locator('#topbar')).toBeHidden();
    await page.locator('#scene-list-toggle').click();
    await page.evaluate(() => showToast('シーン一覧を更新できませんでした。もう一度お試しください。', 'error'));
    await expect(page.locator('#toast')).toHaveClass(/show/);
    for (const [width, height] of [[320, 300], [328, 320], [329, 420], [360, 640], [374, 280], [375, 300]]) {
      await page.setViewportSize({ width, height });
      const [bar, toast, list] = await page.evaluate(() => ['.topbar-right', '#toast', '#scene-sidebar']
        .map(selector => document.querySelector(selector).getBoundingClientRect().toJSON()));
      const size = width + '×' + height;
      if (height <= 420) expect(toast.height, size).toBe(42);
      expect.soft(bar.height, size).toBe(46);
      expect.soft(overlapArea(toast, bar), size + ' toolbar').toBe(0);
      expect.soft(overlapArea(toast, list), size + ' list').toBe(0);
    }
    await expect(page.locator('.topbar-left svg')).toBeVisible();
    await expect(page.locator('#mode-badge')).toBeHidden();
    await exit.click();
    await expect(page.locator('#mode-toggle')).toBeVisible();
    await expect(page.locator('#mode-badge')).not.toBeInViewport();
    await expect(page.locator('.topbar-title')).toBeVisible();
  });
}

for (const mode of ['edit', 'public', 'internal', 'preview']) {
  test(`短い画面で一覧の通知が上部操作や移動取消を隠さない ${mode}`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode: mode === 'preview' ? 'edit' : mode, sceneType: '360' });
    if (mode === 'preview') {
      await activateEditing(page);
      await page.locator('#mode-toggle').click();
    }
    if (mode === 'edit') {
      await activateEditing(page);
      await (await addPanelSpots(page)).nth(2).press('Shift+F10');
      await page.locator('#hs-ctx-move-btn').click();
    }
    await page.locator('#scene-list-toggle').click();
    for (const [width, height] of [[844, 390], [667, 375], [568, 320], [320, 320], [568, 300], [320, 300]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => showToast(innerHeight === 300
        ? 'シーン一覧を更新できませんでした。' + (innerWidth < 400 ? '' : 'ネットワーク接続を確認し、しばらく待ってから') + 'もう一度お試しください。'
        : 'シーン一覧を更新しました。', innerHeight === 300 ? 'error' : 'success'));
      await expect(page.locator('#toast')).toHaveClass(/show/);
      const toast = await page.locator('#toast').evaluate(el => el.getBoundingClientRect().toJSON());
      if (height === 300) expect(toast.height).toBeGreaterThanOrEqual(42);
      for (const selector of ['#tour-header', '.topbar-right', '#viewer-tools', '#cancel-hotspot-move', '#edit-banner', '#scene-sidebar']) {
        const other = await page.locator(selector).evaluate(el => el.getBoundingClientRect().toJSON());
        expect.soft(overlapArea(toast, other), width + ' ' + selector).toBe(0);
      }
    }
  });
}

async function disableBackdropFilter(page) {
  await page.evaluate(() => {
    for (const sheet of document.styleSheets) {
      if (sheet.href) continue;
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
        const rule = sheet.cssRules[i];
        if (rule instanceof CSSSupportsRule && rule.conditionText.includes('backdrop-filter')) sheet.deleteRule(i);
      }
    }
  });
}

for (const theme of ['light', 'dark']) {
  test(`共通ガラスと写真名は白黒の背景でも読め、ぼかし非対応時は不透明になる ${theme}`, async ({ page }) => {
    await openHarness(page, viewports[0], { mode: 'edit', sceneType: '360' });
    await page.evaluate(value => applyTheme(value, true), theme);
    await activateEditing(page);
    await page.locator('#scene-list-toggle').click();
    await page.locator('.scene-item:not(.active)').hover();
    for (const fallback of [false, true]) {
      if (fallback) await disableBackdropFilter(page);
      await expect(page.locator('.scene-item.active, .scene-item:hover')).toHaveCount(2);
      // Render over both white and black backgrounds, including the gradient and card highlight.
      const samples = await page.evaluate(() => {
        const strip = document.body.appendChild(document.createElement('div'));
        strip.id = 'glass-samples';
        strip.style.cssText = 'position:fixed;top:0;left:0;width:120px;z-index:3000;pointer-events:none';
        return [...document.querySelectorAll('.tour-glass, .scene-item.active, .scene-item:hover')].map(el => {
          const glass = el.closest('.tour-glass');
          const css = getComputedStyle(glass);
          for (const color of ['black', 'white']) {
            const row = strip.appendChild(document.createElement('div'));
            row.style.background = color;
            const layer = row.appendChild(document.createElement('div'));
            layer.style.background = css.background;
            const card = layer.appendChild(document.createElement('div'));
            card.style.height = '8px';
            if (el !== glass) card.style.background = getComputedStyle(el).background;
          }
          return { name: el.matches('.scene-item:hover') ? 'scene-item:hover' : el.id || el.className, filter: css.backdropFilter,
            text: getComputedStyle(el.querySelector('.scene-item-name') || el).color };
        });
      });
      const strip = page.locator('#glass-samples');
      const pixels = await sharp(await strip.screenshot()).removeAlpha().raw().toBuffer();
      await strip.evaluate(el => el.remove());
      const stride = pixels.length / samples.length;
      for (const [i, sample] of samples.entries()) {
        const row = pixels.subarray(i * stride, (i + 1) * stride);
        const label = sample.name + (fallback ? ' fallback' : ' glass');
        expect.soft(sample.filter.includes('blur'), label).toBe(!fallback);
        expect.soft(row.subarray(0, stride / 2).equals(row.subarray(stride / 2)), label).toBe(fallback);
        let min = Infinity;
        for (let j = 0; j < row.length; j += 3) {
          min = Math.min(min, contrastRatio(sample.text, 'rgb(' + row.subarray(j, j + 3).join(',') + ')'));
        }
        expect.soft(min, label).toBeGreaterThanOrEqual(4.5);
        test.info().annotations.push({ type: label, description: min.toFixed(2) });
      }
    }
  });

  test(`パネルと上端の吹き出しのガラス、代替背景とコントラスト ${theme}`, async ({ page }) => {
    await openHarness(page, { width: 1360, height: 810 }, { mode: 'edit', sceneType: '360' });
    await page.evaluate(value => applyTheme(value, true), theme);
    const markers = await addPanelSpots(page);
    await markers.first().evaluate(el => { el.style.top = '4px'; el.style.left = '2px'; });
    await markers.first().focus();
    const tip = page.locator('.jump-hover-tooltip');
    await expect(tip).toBeInViewport({ ratio: 1 });
    expect((await tip.boundingBox()).y).toBeGreaterThanOrEqual(54);
    async function checkGlass(selector, fallback = false) {
      const style = await page.locator(selector).evaluate(el => {
        const css = getComputedStyle(el);
        return { fg: css.color, bg: css.backgroundColor, filter: css.backdropFilter, border: css.borderTopWidth };
      });
      expect(style.border).toBe('1px');
      if (fallback) {
        expect(style.filter).toBe('none');
        expect(style.bg).toMatch(/^rgb\(/);
      } else {
        expect(style.filter).toContain('blur');
        expect(style.bg).toMatch(/^rgba\(/);
      }
      const opacity = Number(style.bg.match(/, (0?\.\d+)\)$/)?.[1] || 1);
      for (const photo of [0, 255]) {
        const rgb = parseRgb(style.bg).map(c => Math.round(c * opacity + photo * (1 - opacity)));
        expect(contrastRatio(style.fg, 'rgb(' + rgb.join(',') + ')'), selector).toBeGreaterThanOrEqual(4.5);
      }
    }
    await checkGlass('.jump-hover-tooltip');
    await markers.nth(1).click();
    await checkGlass('#active-info-popup');
    await markers.nth(2).click();
    await checkGlass('.quiz-card-container');
    await page.keyboard.press('Escape');
    await activateEditing(page);
    await markers.nth(1).click({ button: 'right' });
    await checkGlass('#hotspot-context-menu');
    await page.keyboard.press('Escape');
    await openNewHotspotFormDirect(page);
    await checkGlass('#hotspot-popup');
    await expect(page.locator('#input-label')).toHaveCSS('background-color', /^rgb\(/);
    for (const type of ['Photo', 'Audio']) {
      await page.evaluate(media => {
        document.querySelector('#hs-media').open = false;
        window['setHotspot' + media + 'Error']('添付エラー');
      }, type);
      const error = page.locator('#hotspot-' + type.toLowerCase() + '-error');
      await expect(error).toBeInViewport();
      const [fg, bg] = await error.evaluate(el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
    await page.locator('#hs-change-position-btn').click();
    await checkGlass('#hotspot-popup');
    expect((await page.locator('#hotspot-popup').boundingBox()).height).toBeLessThan(90);
    await page.keyboard.press('Escape');
    await disableBackdropFilter(page);
    await checkGlass('#hotspot-popup', true);
    const button = await page.locator('#hs-back-btn').evaluate(el => {
      const s = getComputedStyle(el);
      return [s.borderColor, s.backgroundColor, s.borderStyle];
    });
    expect(button[2]).toBe('solid');
    expect(contrastRatio(button[0], button[1])).toBeGreaterThanOrEqual(3);
  });
}

async function collectLayout(page) {
  return page.evaluate(() => {
    function snapshot(element) {
      if (!element) return null;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        display: style.display,
        visibility: style.visibility,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        backgroundColor: style.backgroundColor,
        color: style.color,
        filter: style.filter,
        visible: style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
      };
    }
    const selectors = [
      'body',
      '#topbar',
      '#edit-banner',
      '#panorama',
      '#flat-map-container',
      '#flat-map-img',
      '#scene-sidebar',
      '#loading',
      '#scene-transition-overlay',
      '#scene-nav',
      '#toast',
      '#bulk-input-trigger',
      '#embed-btn',
      '#mode-badge',
      '#mode-toggle',
      '#toolbar-theme-toggle',
      '#scene-refresh-btn',
      '#scene-list-toggle',
      '#upload-btn',
      '#open-folder-btn',
      '#open-hotspot-folder-btn',
      '#open-hotspot-folder-topbar-btn',
      '#scene-list .scene-item',
      '#fullscreen-btn',
      '#btn-home',
      '#quality-toggle-btn',
      '#gyro-toggle-btn'
    ];
    const elements = {};
    selectors.forEach((selector) => {
      elements[selector] = snapshot(document.querySelector(selector));
    });
    const rootStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(document.body);
    return {
      viewport: { width: innerWidth, height: innerHeight },
      theme: document.documentElement.getAttribute('data-theme'),
      colorScheme: rootStyle.colorScheme,
      scroll: {
        documentClientWidth: document.documentElement.clientWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
        bodyClientWidth: document.body.clientWidth,
        bodyScrollWidth: document.body.scrollWidth
      },
      cssVariables: {
        topOffset: bodyStyle.getPropertyValue('--app-top-offset').trim(),
        viewportHeight: bodyStyle.getPropertyValue('--app-viewport-height').trim(),
        tourTop: rootStyle.getPropertyValue('--tour-top').trim(),
        tourFoot: rootStyle.getPropertyValue('--tour-foot').trim()
      },
      bodyClasses: Array.from(document.body.classList),
      harnessErrors: window.__HARNESS_ERRORS__.slice(),
      elements
    };
  });
}

function activeContentSelector(sceneType) {
  return sceneType === '2D' ? '#flat-map-container' : '#panorama';
}

function assertNear(actual, expected, tolerance, message) {
  expect(Math.abs(actual - expected), message).toBeLessThanOrEqual(tolerance);
}

function assertInsideViewport(rect, viewport, label) {
  expect(rect.visible, `${label} should be visible`).toBe(true);
  expect(rect.left, `${label} left`).toBeGreaterThanOrEqual(-1);
  expect(rect.top, `${label} top`).toBeGreaterThanOrEqual(-1);
  expect(rect.right, `${label} right`).toBeLessThanOrEqual(viewport.width + 1);
  expect(rect.bottom, `${label} bottom`).toBeLessThanOrEqual(viewport.height + 1);
}

function overlapArea(left, right) {
  const width = Math.max(0, Math.min(left.right, right.right) - Math.max(left.left, right.left));
  const height = Math.max(0, Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top));
  return width * height;
}

function parseRgb(color) {
  const match = String(color).match(/rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)/);
  if (!match) throw new Error(`Unsupported computed color: ${color}`);
  return match.slice(1, 4).map(Number);
}

function relativeLuminance(color) {
  const channels = parseRgb(color).map((value) => {
    const normalized = value / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground, background) {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

async function seedStoredTheme(page, theme) {
  await page.addInitScript(({ storageKey, storedTheme }) => {
    window.localStorage.setItem(storageKey, storedTheme);
  }, { storageKey: 'hemisphereTheme', storedTheme: theme });
}

async function readThemeState(page) {
  return page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    storedTheme: window.localStorage.getItem('hemisphereTheme'),
    controls: Array.from(document.querySelectorAll('.theme-toggle')).map((control) => {
      const style = getComputedStyle(control);
      const rect = control.getBoundingClientRect();
      return {
        id: control.id,
        label: control.getAttribute('aria-label'),
        title: control.getAttribute('title'),
        pressed: control.getAttribute('aria-pressed'),
        visible: style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
      };
    })
  }));
}

function collectRuntimeErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  return errors;
}

async function focusWithKeyboard(page, selector) {
  await page.evaluate(() => {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  });
  for (let index = 0; index < 24; index += 1) {
    await page.keyboard.press('Tab');
    if (await page.locator(selector).evaluate((element) => document.activeElement === element)) return;
  }
  throw new Error(`${selector} was not reachable with the Tab key`);
}

for (const mode of ['public', 'internal', 'edit']) {
  test(`theme mode visibility ${mode}`, async ({ page }) => {
    const runtimeErrors = collectRuntimeErrors(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await openHarness(page, viewports[1], { mode, sceneType: '360' });
    await expect(page.locator('#hint-bar')).toHaveCount(0);
    await expect(page.getByText(/ドラッグで視点変更|マーカーをクリックで詳細表示/)).toHaveCount(0);

    const layout = await collectLayout(page);
    expect(layout.elements['#toolbar-theme-toggle'].visible).toBe(true);
    expect(layout.elements['#topbar'].visible).toBe(mode === 'edit');
    await expect(page.locator('.theme-toggle')).toHaveCount(1);
    expect(runtimeErrors).toEqual([]);
  });
}

for (const theme of ['light', 'dark']) {
  test(`theme component surfaces and contrast ${theme}`, async ({ page }) => {
    const runtimeErrors = collectRuntimeErrors(page);
    await seedStoredTheme(page, theme);
    await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
    await activateEditing(page);
    await page.locator('#scene-list-toggle').click();

    const controlSurfaces = await page.evaluate(() => {
      const glass = getComputedStyle(document.querySelector('.topbar-right')).backgroundColor;
      return ['.topbar-right', '#toolbar-theme-toggle', '#bulk-input-trigger', '#embed-btn',
        '#mode-toggle', '#upload-btn', '#open-folder-btn', '#open-hotspot-folder-btn',
        '#scene-place', '#scene-count'].map(selector => {
        const style = getComputedStyle(document.querySelector(selector));
        return {
          selector, foreground: style.color,
          background: style.backgroundColor === 'rgba(0, 0, 0, 0)' ? glass : style.backgroundColor
        };
      });
    });
    for (const surface of controlSurfaces) {
      expect(contrastRatio(surface.foreground, surface.background), `${surface.selector} text contrast`).toBeGreaterThanOrEqual(4.5);
    }

    await page.locator('#embed-btn').click();
    await expect(page.locator('#embed-modal')).toHaveClass(/visible/);
    const shareSurfaces = await page.locator('#embed-modal, #share-output').evaluateAll((elements) => elements.map((element) => {
      const style = getComputedStyle(element);
      return { id: element.id, foreground: style.color, background: style.backgroundColor };
    }));
    for (const surface of shareSurfaces) {
      expect(contrastRatio(surface.foreground, surface.background), `${surface.id} text contrast`).toBeGreaterThanOrEqual(4.5);
    }
    await page.locator('.embed-modal-close').click();

    await page.locator('#upload-btn').click();
    await expect(page.locator('#upload-modal')).toBeVisible();
    const uploadSurface = await page.locator('#upload-modal-inner').evaluate((element) => {
      const style = getComputedStyle(element);
      return { foreground: style.color, background: style.backgroundColor };
    });
    expect(contrastRatio(uploadSurface.foreground, uploadSurface.background), 'upload modal text contrast').toBeGreaterThanOrEqual(4.5);
    await page.evaluate(() => closeUploadModal());

    const panorama = await page.locator('#panorama').boundingBox();
    await page.mouse.click(panorama.x + panorama.width * 0.55, panorama.y + panorama.height * 0.5);
    await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);
    const popupSurface = await page.locator('#hotspot-popup').evaluate((element) => {
      const style = getComputedStyle(element);
      return { foreground: style.color, background: style.backgroundColor };
    });
    expect(contrastRatio(popupSurface.foreground, popupSurface.background), 'hotspot popup text contrast').toBeGreaterThanOrEqual(4.5);
    if (theme === 'dark') {
      const background = parseRgb(popupSurface.background);
      expect(background[2]).toBeGreaterThan(background[0]);
      expect(Math.max(...background), 'dark glass stays dark').toBeLessThanOrEqual(45);
      expect(popupSurface.background).toMatch(/^rgba\(/);

      await page.locator('#hs-type-selector .hs-type-btn').first().click();
      const saveBackground = await page.locator('#btn-save').evaluate((element) => getComputedStyle(element).backgroundColor);
      const saveAccent = parseRgb(saveBackground);
      expect(saveAccent[2] - saveAccent[0], 'dark save action should use the cool accent').toBeGreaterThanOrEqual(40);
    }
    await page.evaluate(() => closePopup());

    await page.evaluate(() => showToast('テーマのコントラスト確認', 'success'));
    await expect(page.locator('#toast')).toHaveClass(/show/);
    const toastSurface = await page.locator('#toast').evaluate((element) => {
      const style = getComputedStyle(element);
      return { foreground: style.color, background: style.backgroundColor };
    });
    expect(contrastRatio(toastSurface.foreground, toastSurface.background), 'toast text contrast').toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('#hint-bar')).toHaveCount(0);
    expect(runtimeErrors).toEqual([]);
  });
}

test('theme initial state uses a valid saved preference before OS preference', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await seedStoredTheme(page, 'light');
  await openHarness(page, viewports[2], { mode: 'public', sceneType: '360' });

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect((await readThemeState(page)).storedTheme).toBe('light');
});

for (const colorScheme of ['light', 'dark']) {
  test(`theme initial state falls back to ${colorScheme} OS preference`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openHarness(page, viewports[2], { mode: 'internal', sceneType: '2D' });

    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    expect((await readThemeState(page)).storedTheme).toBeNull();
  });
}

test('theme persistence synchronizes the shared control and survives reload', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await openHarness(page, viewports[3], { mode: 'public', sceneType: '360' });

  const before = await readThemeState(page);
  expect(before.theme).toBe('light');
  expect(before.storedTheme).toBeNull();
  await page.locator('#toolbar-theme-toggle').click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const after = await readThemeState(page);
  expect(after.storedTheme).toBe('dark');
  expect(after.controls).toHaveLength(1);
  for (const control of after.controls) {
    expect(control.label).toBe('ライトテーマに切り替える');
    expect(control.title).toBe('ライトテーマに切り替える');
    expect(control.pressed).toBe('true');
  }

  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect((await readThemeState(page)).storedTheme).toBe('dark');
  expect(runtimeErrors).toEqual([]);
});

for (const viewport of viewports) {
  for (const mode of ['public', 'internal', 'edit']) {
    for (const sceneType of ['360', '2D']) {
      for (const theme of ['light', 'dark']) {
        test(`theme responsive layout and image integrity ${theme} ${mode} ${sceneType} ${viewport.name}`, async ({ page }) => {
          const runtimeErrors = collectRuntimeErrors(page);
          await page.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
          await seedStoredTheme(page, theme);
          await openHarness(page, viewport, { mode, sceneType });
          if (mode === 'edit') await activateEditing(page);

          const layout = await collectLayout(page);
          const contentSelector = activeContentSelector(sceneType);
          const content = layout.elements[contentSelector];
          const activeThemeSelector = '#toolbar-theme-toggle';
          const activeThemeButton = layout.elements[activeThemeSelector];

          expect(layout.theme).toBe(theme);
          expect(layout.colorScheme).toContain(theme);
          await expect(page.locator('.theme-toggle:visible')).toHaveCount(1);
          assertInsideViewport(activeThemeButton, layout.viewport, activeThemeSelector);
          expect(activeThemeButton.width, `${activeThemeSelector} tap width`).toBeGreaterThanOrEqual(44);
          expect(activeThemeButton.height, `${activeThemeSelector} tap height`).toBeGreaterThanOrEqual(44);
          assertInsideViewport(content, layout.viewport, contentSelector);
          expect(content.width).toBeGreaterThan(100);
          expect(content.height).toBeGreaterThan(80);
          expect(layout.scroll.documentScrollWidth).toBeLessThanOrEqual(layout.scroll.documentClientWidth + 1);
          expect(layout.scroll.bodyScrollWidth).toBeLessThanOrEqual(layout.scroll.bodyClientWidth + 1);

          if (mode !== 'edit') {
            for (const selector of ['#fullscreen-btn', '#btn-home', '#quality-toggle-btn', '#gyro-toggle-btn']) {
              const control = layout.elements[selector];
              if (control && control.visible) {
                expect(overlapArea(activeThemeButton, control), `${activeThemeSelector} overlaps ${selector}`).toBe(0);
              }
            }
            const sidebar = layout.elements['#scene-sidebar'];
            if (sidebar && sidebar.visible) {
              expect(overlapArea(activeThemeButton, sidebar), `${activeThemeSelector} overlaps scene list`).toBe(0);
            }
          }

          const imageSelectors = sceneType === '2D'
            ? ['#flat-map-container', '#flat-map-img']
            : ['#panorama'];
          for (const selector of imageSelectors) {
            const imageSurface = layout.elements[selector];
            expect(imageSurface, `${selector} should exist`).not.toBeNull();
            expect(imageSurface.filter, `${selector} theme filter`).toBe('none');
          }

          await focusWithKeyboard(page, activeThemeSelector);
          const focusStyle = await page.locator(activeThemeSelector).evaluate((element) => {
            const style = getComputedStyle(element);
            return {
              outlineStyle: style.outlineStyle,
              outlineWidth: parseFloat(style.outlineWidth) || 0,
              boxShadow: style.boxShadow
            };
          });
          expect(
            (focusStyle.outlineStyle !== 'none' && focusStyle.outlineWidth > 0) || focusStyle.boxShadow !== 'none',
            `${activeThemeSelector} should have a visible focus ring`
          ).toBe(true);

          expect(layout.harnessErrors).toEqual([]);
          expect(runtimeErrors).toEqual([]);
        });
      }
    }
  }
}

for (const viewport of viewports) {
  for (const mode of ['public', 'internal']) {
    for (const theme of ['light', 'dark']) {
      test(`theme fullscreen layout ${theme} ${mode} ${viewport.name}`, async ({ page }) => {
        const runtimeErrors = collectRuntimeErrors(page);
        await seedStoredTheme(page, theme);
        await openHarness(page, viewport, { mode, sceneType: '360' });
        await page.evaluate(() => enterCssFullscreen_());
        await expect(page.locator('body')).toHaveClass(/is-fullscreen/);

        const layout = await collectLayout(page);
        const themeButton = layout.elements['#toolbar-theme-toggle'];
        expect(layout.elements['#topbar'].visible).toBe(false);
        await expect(page.locator('.theme-toggle:visible')).toHaveCount(1);
        assertInsideViewport(themeButton, layout.viewport, '#toolbar-theme-toggle fullscreen');
        for (const selector of ['#fullscreen-btn', '#btn-home', '#quality-toggle-btn', '#gyro-toggle-btn']) {
          const control = layout.elements[selector];
          if (control && control.visible) {
            expect(overlapArea(themeButton, control), `fullscreen theme button overlaps ${selector}`).toBe(0);
          }
        }

        await page.locator('#toolbar-theme-toggle').click();
        const expectedTheme = theme === 'dark' ? 'light' : 'dark';
        await expect(page.locator('html')).toHaveAttribute('data-theme', expectedTheme);
        expect((await readThemeState(page)).storedTheme).toBe(expectedTheme);
        expect(runtimeErrors).toEqual([]);
      });
    }
  }
}

for (const viewport of viewports) {
  for (const mode of ['public', 'internal', 'edit']) {
    for (const theme of ['light', 'dark']) {
      test(`theme scene list stability ${theme} ${mode} ${viewport.name}`, async ({ page }) => {
        await seedStoredTheme(page, theme);
        await openHarness(page, viewport, { mode, sceneType: '360' });
        if (mode === 'edit') await activateEditing(page);

        const themeSelector = '#toolbar-theme-toggle';
        const before = await collectLayout(page);
        const initialButton = before.elements[themeSelector];
        const initialContentTop = before.elements['#panorama'].top;

        await page.locator('#scene-list-toggle').click();
        const expanded = await collectLayout(page);
        assertNear(expanded.elements[themeSelector].top, initialButton.top, 1, 'theme button top with scene list open');
        assertNear(expanded.elements[themeSelector].right, initialButton.right, 1, 'theme button right with scene list open');
        expect(overlapArea(expanded.elements[themeSelector], expanded.elements['#scene-sidebar'])).toBe(0);
        if (mode === 'edit') await page.locator('#scene-list .scene-item').first().click();
        else await page.locator('#scene-list-toggle').click();
        await expect(page.locator('#scene-list-toggle')).toHaveAttribute('aria-expanded', 'false');

        const after = await collectLayout(page);
        assertNear(after.elements[themeSelector].top, initialButton.top, 1, 'theme button top after scene list interaction');
        assertNear(after.elements[themeSelector].right, initialButton.right, 1, 'theme button right after scene list interaction');
        assertNear(after.elements['#panorama'].top, initialContentTop, 1, 'content top after scene list interaction');
        expect(after.scroll.documentScrollWidth).toBeLessThanOrEqual(after.scroll.documentClientWidth + 1);
        expect(after.harnessErrors).toEqual([]);
      });
    }
  }
}

for (const mode of ['public', 'internal', 'edit']) {
  test(`theme surfaces change without changing image pixels in ${mode}`, async ({ page }) => {
    await seedStoredTheme(page, 'light');
    await openHarness(page, viewports[1], { mode, sceneType: '2D' });
    if (mode === 'edit') await activateEditing(page);

    const themeSelector = '#toolbar-theme-toggle';
    const surfaceSelector = mode === 'edit' ? '.topbar-right' : '#scene-nav';
    const before = await page.evaluate(({ surfaceSelector, themeSelector }) => {
      const surface = getComputedStyle(document.querySelector(surfaceSelector));
      const button = getComputedStyle(document.querySelector(themeSelector));
      const image = getComputedStyle(document.querySelector('#flat-map-img'));
      return {
        surfaceBackground: surface.backgroundColor,
        surfaceColor: surface.color,
        buttonBackground: button.backgroundColor,
        buttonColor: button.color,
        imageFilter: image.filter
      };
    }, { surfaceSelector, themeSelector });

    await page.locator(themeSelector).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const after = await page.evaluate(({ surfaceSelector, themeSelector }) => {
      const surface = getComputedStyle(document.querySelector(surfaceSelector));
      const button = getComputedStyle(document.querySelector(themeSelector));
      const image = getComputedStyle(document.querySelector('#flat-map-img'));
      return {
        surfaceBackground: surface.backgroundColor,
        surfaceColor: surface.color,
        buttonBackground: button.backgroundColor,
        buttonColor: button.color,
        imageFilter: image.filter
      };
    }, { surfaceSelector, themeSelector });

    expect(after.surfaceBackground).not.toBe(before.surfaceBackground);
    expect(after.surfaceColor).not.toBe(before.surfaceColor);
    expect(after.buttonBackground).not.toBe(before.buttonBackground);
    expect(after.buttonColor).not.toBe(before.buttonColor);
    expect(before.imageFilter).toBe('none');
    expect(after.imageFilter).toBe('none');
  });
}

for (const mode of ['public', 'internal']) {
  test(`Drive folder controls stay hidden and inoperable in ${mode} mode`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode, sceneType: '360' });

    for (const selector of ['#open-folder-btn', '#open-hotspot-folder-btn', '#open-hotspot-folder-topbar-btn']) {
      await expect(page.locator(selector)).toBeHidden();
      await expect(page.locator(selector)).toBeDisabled();
    }
    const result = await page.evaluate(() => ({
      opened: openHotspotFolderInDrive(),
      calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit').length
    }));
    expect(result).toEqual({ opened: false, calls: 0 });
  });

  test(`single-image ${mode} mode hides every Drive control and rejects direct Hotspot-folder calls`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode, sceneType: '360', storageMode: 'single' });

    for (const selector of ['#open-folder-btn', '#open-hotspot-folder-btn', '#open-hotspot-folder-topbar-btn']) {
      await expect(page.locator(selector)).toBeHidden();
      await expect(page.locator(selector)).toBeDisabled();
    }
    const result = await page.evaluate(() => ({
      opened: openHotspotFolderInDrive(),
      calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit').length
    }));
    expect(result).toEqual({ opened: false, calls: 0 });
  });
}

test('edit mode exposes both accessible Drive folder controls only after editing is activated', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await expect(page.locator('#open-folder-btn')).toBeHidden();
  await expect(page.locator('#open-hotspot-folder-btn')).toBeHidden();

  await activateEditing(page);
  await page.locator('#scene-list-toggle').click();

  const sceneDrive = page.locator('#open-folder-btn');
  const photoDrive = page.locator('#open-hotspot-folder-btn');
  const topbarPhotoDrive = page.locator('#open-hotspot-folder-topbar-btn');
  await expect(sceneDrive).toBeVisible();
  await expect(photoDrive).toBeVisible();
  await expect(topbarPhotoDrive).toBeHidden();
  await expect(topbarPhotoDrive).toBeDisabled();
  await expect(sceneDrive).toBeEnabled();
  await expect(photoDrive).toBeEnabled();
  await expect(sceneDrive.locator('.scene-action-label-full')).toHaveText('シーンDrive');
  await expect(photoDrive.locator('.scene-action-label-full')).toHaveText('Hotspotフォルダ');
  await expect(sceneDrive).toHaveAttribute('title', 'シーン画像フォルダをGoogle Driveで開く');
  await expect(sceneDrive).toHaveAttribute('aria-label', 'シーン画像フォルダをGoogle Driveで開く');
  await expect(photoDrive).toHaveAttribute('title', 'HotspotフォルダをGoogle Driveで開く');
  await expect(photoDrive).toHaveAttribute('aria-label', 'HotspotフォルダをGoogle Driveで開く');
});

test('single-image edit mode exposes only the accessible topbar Hotspot-folder control', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  const sceneDrive = page.locator('#open-folder-btn');
  const sidebarPhotoDrive = page.locator('#open-hotspot-folder-btn');
  const topbarPhotoDrive = page.locator('#open-hotspot-folder-topbar-btn');

  for (const control of [sceneDrive, sidebarPhotoDrive, topbarPhotoDrive]) {
    await expect(control).toBeHidden();
    await expect(control).toBeDisabled();
  }

  await activateEditing(page);

  await expect(sceneDrive).toBeHidden();
  await expect(sceneDrive).toBeDisabled();
  await expect(sidebarPhotoDrive).toBeHidden();
  await expect(sidebarPhotoDrive).toBeDisabled();
  await expect(topbarPhotoDrive).toBeVisible();
  await expect(topbarPhotoDrive).toBeEnabled();
  await expect(topbarPhotoDrive.locator('svg')).toBeVisible();
  await expect(topbarPhotoDrive).toHaveAccessibleName('HotspotフォルダをGoogle Driveで開く');
  await expect(topbarPhotoDrive).toHaveAttribute('title', 'HotspotフォルダをGoogle Driveで開く');
  await expect(topbarPhotoDrive).toHaveAttribute('aria-label', 'HotspotフォルダをGoogle Driveで開く');

  await page.locator('#mode-toggle').click();
  await expect(topbarPhotoDrive).toBeHidden();
  await expect(topbarPhotoDrive).toBeDisabled();
});

async function checkHotspotFolderRequest(page, button) {
  const driveUrl = 'https://drive.google.com/drive/folders/fixture-hotspot-root-folder';
  await page.context().route('https://drive.google.com/**', route => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><title>Drive fixture</title>'
  }));
  await button.evaluate((el, url) => {
    const originalOpen = window.open;
    window.callsAtOpen = [];
    window.open = function (...args) {
      callsAtOpen.push(__HARNESS_CALLS__.filter(c => c.method === 'getHotspotFolderUrlForEdit').length);
      return originalOpen.apply(window, args);
    };
    __HARNESS_BEHAVIOR__.getHotspotFolderUrlForEdit = { response: { success: true, url } };
    // Check the pending state and duplicate action prevention within the same event as onclick.
    el.addEventListener('click', () => {
      window.busyButtons = Array.from(document.querySelectorAll('.hotspot-folder-button'),
        b => ({ disabled: b.disabled, busy: b.getAttribute('aria-busy') }));
      openHotspotFolderInDrive();
    }, { once: true });
  }, driveUrl);
  const popupPromise = page.waitForEvent('popup');
  await button.click();
  const popup = await popupPromise;
  const state = await page.evaluate(() => ({
    calls: __HARNESS_CALLS__.filter(c => c.method === 'getHotspotFolderUrlForEdit'),
    callsAtOpen, busyButtons
  }));
  expect(state.busyButtons).toEqual([
    { disabled: true, busy: 'true' },
    { disabled: true, busy: 'true' }
  ]);
  expect(state.calls).toHaveLength(1);
  expect(state.calls[0].args).toEqual([{ __actor: 'playwright-owner' }]);
  expect(state.callsAtOpen).toEqual([0]);
  await popup.waitForURL(driveUrl);
  await expect(button).toBeEnabled();
  await expect(button).toHaveAttribute('aria-busy', 'false');
}

test('single-image Hotspot-folder control shares busy state, opens one blank tab, and sends one authenticated API call', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await activateEditing(page);
  await checkHotspotFolderRequest(page, page.locator('#open-hotspot-folder-topbar-btn'));
  await expect(page.locator('#open-hotspot-folder-btn')).toHaveAttribute('aria-busy', 'false');
});

test('single-image Hotspot-folder API failure closes the blank tab and restores the shared control state', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await activateEditing(page);
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.getHotspotFolderUrlForEdit = {
      delay: 80,
      response: { success: false, error: 'Hotspotフォルダを開けませんでした。' }
    };
  });

  const popupPromise = page.waitForEvent('popup');
  await page.locator('#open-hotspot-folder-topbar-btn').click();
  const popup = await popupPromise;

  await expect.poll(() => popup.isClosed()).toBe(true);
  await expect(page.locator('#open-hotspot-folder-topbar-btn')).toBeEnabled();
  await expect(page.locator('#open-hotspot-folder-topbar-btn')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#toast-msg')).toContainText('Hotspotフォルダを開けませんでした');
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit'))).toHaveLength(1);
});

test('single-image popup blocker skips the Hotspot-folder API', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await activateEditing(page);
  await page.evaluate(() => { window.open = function () { return null; }; });

  await page.locator('#open-hotspot-folder-topbar-btn').click();

  await expect(page.locator('#toast-msg')).toContainText('ポップアップ');
  await expect(page.locator('#open-hotspot-folder-topbar-btn')).toBeEnabled();
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit'))).toHaveLength(0);
});

test('single-image hotspot form disables the topbar Hotspot-folder control before tab or API work', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await openNewHotspotForm(page, '360');
  await expect(page.locator('#open-hotspot-folder-topbar-btn')).toBeDisabled();
  const result = await page.evaluate(() => {
    var opens = 0;
    window.open = function () { opens += 1; return null; };
    return {
      returnValue: openHotspotFolderInDrive(),
      opens: opens,
      calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit').length
    };
  });

  expect(result).toEqual({ returnValue: false, opens: 0, calls: 0 });
  await expect(page.locator('#toast-msg')).toHaveText('ホットスポットの保存またはキャンセル後に操作してください。');
});

test('folder navigation keeps scene Drive on the current folder and Hotspot Drive on the official root API', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.locator('#scene-list-toggle').click();
  await page.locator('#scene-list .scene-folder-item').click();
  await page.waitForFunction(() => folderStack.length === 1);
  const opened = await page.evaluate(() => {
    var urls = [];
    window.open = function (url) { urls.push(String(url || '')); return {}; };
    return {
      sceneOpened: openCurrentFolderInDrive(),
      urls: urls,
      currentFolderId: getCurrentFolderId()
    };
  });
  expect(opened).toEqual({
    sceneOpened: true,
    urls: ['https://drive.google.com/drive/folders/fixture-subfolder'],
    currentFolderId: 'fixture-subfolder'
  });
  await expect(page.locator('#open-hotspot-folder-btn')).toBeVisible();
  await expect(page.locator('#open-hotspot-folder-topbar-btn')).toBeHidden();
});

test('Hotspot folder control opens a blank tab synchronously, calls the authenticated API once, and navigates the tab', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.locator('#scene-list-toggle').click();
  await checkHotspotFolderRequest(page, page.locator('#open-hotspot-folder-btn'));
});

test('Hotspot folder API failure closes its blank tab, restores the control, and shows an error toast', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.locator('#scene-list-toggle').click();
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.getHotspotFolderUrlForEdit = {
      delay: 80,
      response: { success: false, error: 'Hotspotフォルダを開けませんでした。' }
    };
  });

  const popupPromise = page.waitForEvent('popup');
  await page.locator('#open-hotspot-folder-btn').click();
  const popup = await popupPromise;

  await expect.poll(() => popup.isClosed()).toBe(true);
  await expect(page.locator('#open-hotspot-folder-btn')).toBeEnabled();
  await expect(page.locator('#open-hotspot-folder-btn')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#toast-msg')).toContainText('Hotspotフォルダを開けませんでした');
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit'))).toHaveLength(1);
});

test('popup blocker guidance skips the Hotspot folder API entirely', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.locator('#scene-list-toggle').click();
  await page.evaluate(() => { window.open = function () { return null; }; });

  await page.locator('#open-hotspot-folder-btn').click();

  await expect(page.locator('#toast-msg')).toContainText('ポップアップ');
  await expect(page.locator('#open-hotspot-folder-btn')).toBeEnabled();
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit'))).toHaveLength(0);
});

test('active hotspot form guards the Hotspot folder control before opening a tab or calling GAS', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotForm(page, '360');
  await expect(page.locator('#open-hotspot-folder-btn')).toBeDisabled();
  const result = await page.evaluate(() => {
    var opens = 0;
    window.open = function () { opens += 1; return null; };
    return {
      returnValue: openHotspotFolderInDrive(),
      opens: opens,
      calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotFolderUrlForEdit').length
    };
  });

  expect(result).toEqual({ returnValue: false, opens: 0, calls: 0 });
  await expect(page.locator('#toast-msg')).toHaveText('ホットスポットの保存またはキャンセル後に操作してください。');
});

for (const viewport of viewports) {
  for (const theme of ['light', 'dark']) {
    test(`Drive folder controls remain touch-sized and non-overlapping ${theme} ${viewport.name}`, async ({ page }) => {
      await seedStoredTheme(page, theme);
      await openHarness(page, viewport, { mode: 'edit', sceneType: '360' });
      await activateEditing(page);
      await page.locator('#scene-list-toggle').click();

      const layout = await collectLayout(page);
      const selectors = ['#upload-btn', '#open-folder-btn', '#open-hotspot-folder-btn', '#scene-list .scene-item'];
      const controls = selectors.map((selector) => ({ selector, rect: layout.elements[selector] }));
      for (const control of controls) {
        assertInsideViewport(control.rect, layout.viewport, control.selector);
        expect(control.rect.width, `${control.selector} tap width`).toBeGreaterThanOrEqual(44);
        expect(control.rect.height, `${control.selector} tap height`).toBeGreaterThanOrEqual(44);
      }
      for (let index = 0; index < controls.length; index += 1) {
        for (let other = index + 1; other < controls.length; other += 1) {
          expect(overlapArea(controls[index].rect, controls[other].rect), `${controls[index].selector} overlaps ${controls[other].selector}`).toBe(0);
        }
      }
      expect(layout.scroll.documentScrollWidth).toBeLessThanOrEqual(layout.scroll.documentClientWidth + 1);
      expect(layout.scroll.bodyScrollWidth).toBeLessThanOrEqual(layout.scroll.bodyClientWidth + 1);
      expect(layout.harnessErrors).toEqual([]);
    });
  }
}

for (const viewport of viewports) {
  for (const theme of ['light', 'dark']) {
    test(`single-image attachment-folder topbar controls are touch-sized and non-overlapping ${theme} ${viewport.name}`, async ({ page }) => {
      await seedStoredTheme(page, theme);
      await openHarness(page, viewport, { mode: 'edit', sceneType: '360', storageMode: 'single' });
      await activateEditing(page);

      const layout = await collectLayout(page);
      const topbarPhotoDrive = layout.elements['#open-hotspot-folder-topbar-btn'];
      assertInsideViewport(topbarPhotoDrive, layout.viewport, '#open-hotspot-folder-topbar-btn');
      expect(topbarPhotoDrive.width).toBeGreaterThanOrEqual(44);
      expect(topbarPhotoDrive.height).toBeGreaterThanOrEqual(44);
      expect(layout.elements['#open-folder-btn'].visible).toBe(false);
      expect(layout.elements['#open-hotspot-folder-btn'].visible).toBe(false);

      const topbarControls = await page.locator('.topbar-right button:visible').evaluateAll((elements) => elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          id: element.id,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        };
      }));
      for (const control of topbarControls) {
        assertInsideViewport({ ...control, visible: true }, layout.viewport, `#${control.id}`);
      }
      for (let index = 0; index < topbarControls.length; index += 1) {
        for (let other = index + 1; other < topbarControls.length; other += 1) {
          expect(overlapArea(topbarControls[index], topbarControls[other]), `#${topbarControls[index].id} overlaps #${topbarControls[other].id}`).toBe(0);
        }
      }
      const contrast = await page.locator('#open-hotspot-folder-topbar-btn').evaluate((element) => {
        const style = getComputedStyle(element);
        return { foreground: style.color, background: style.backgroundColor };
      });
      expect(contrastRatio(contrast.foreground, contrast.background), 'topbar Hotspot-folder text contrast').toBeGreaterThanOrEqual(4.5);
      expect(layout.scroll.documentScrollWidth).toBeLessThanOrEqual(layout.scroll.documentClientWidth + 1);
      expect(layout.scroll.bodyScrollWidth).toBeLessThanOrEqual(layout.scroll.bodyClientWidth + 1);
      expect(layout.harnessErrors).toEqual([]);
    });
  }
}

for (const viewport of viewports) {
  test(`before diagnostics ${viewport.name}`, async ({ page }) => {
    test.skip(process.env.UI_CAPTURE_PHASE !== 'before', 'Run with UI_CAPTURE_PHASE=before');
    const outputDir = path.join(artifactRoot, 'before', viewport.name);
    fs.mkdirSync(outputDir, { recursive: true });

    for (const mode of ['public', 'internal', 'edit']) {
      for (const sceneType of ['360', '2D']) {
        await openHarness(page, viewport, { mode, sceneType });
        if (mode === 'edit') await page.locator('#mode-toggle').click();
        await page.locator('#scene-list-toggle').click();
        const layout = await collectLayout(page);
        const stem = `${mode}-${sceneType.toLowerCase()}-open`;
        fs.writeFileSync(path.join(outputDir, `${stem}.json`), `${JSON.stringify(layout, null, 2)}\n`);
        await page.screenshot({ path: path.join(outputDir, `${stem}.png`), fullPage: false });

        await page.locator('#scene-list-toggle').click();
        const closedLayout = await collectLayout(page);
        fs.writeFileSync(path.join(outputDir, `${mode}-${sceneType.toLowerCase()}-closed.json`), `${JSON.stringify(closedLayout, null, 2)}\n`);
      }
    }
  });
}

for (const viewport of viewports) {
  for (const mode of ['public', 'internal']) {
    for (const sceneType of ['360', '2D']) {
      test(`top offset contract ${mode} ${sceneType} ${viewport.name}`, async ({ page }) => {
        await openHarness(page, viewport, { mode, sceneType });
        const contentSelector = activeContentSelector(sceneType);
        const layout = await collectLayout(page);
        const content = layout.elements[contentSelector];

        expect(layout.elements['#topbar'].visible).toBe(false);
        expect(layout.elements['#edit-banner'].visible).toBe(false);
        assertNear(content.top, 0, 1, `${contentSelector} should start at the viewport top`);
        expect(content.height).toBeGreaterThan(100);
        assertNear(layout.elements['#scene-transition-overlay'].top, 0, 1, 'transition overlay top');

        const loadingTop = await page.locator('#loading').evaluate((loading) => {
          loading.classList.remove('hidden');
          const top = loading.getBoundingClientRect().top;
          loading.classList.add('hidden');
          return top;
        });
        assertNear(loadingTop, 0, 1, 'loading overlay top');

        assertInsideViewport(layout.elements['#scene-nav'], layout.viewport, 'scene navigation');
        expect(layout.scroll.documentScrollWidth).toBeLessThanOrEqual(layout.scroll.documentClientWidth + 1);
        expect(layout.scroll.bodyScrollWidth).toBeLessThanOrEqual(layout.scroll.bodyClientWidth + 1);
        expect(layout.harnessErrors).toEqual([]);
      });
    }
  }
}

for (const viewport of viewports) {
  for (const sceneType of ['360', '2D']) {
    test(`responsive edit controls ${sceneType} ${viewport.name}`, async ({ page }) => {
      await openHarness(page, viewport, { mode: 'edit', sceneType });
      await activateEditing(page);
      await page.locator('#scene-list-toggle').click();
      await page.waitForTimeout(50);
      const contentSelector = activeContentSelector(sceneType);
      const layout = await collectLayout(page);
      const topbar = layout.elements['#topbar'];
      const banner = layout.elements['#edit-banner'];
      const content = layout.elements[contentSelector];

      assertInsideViewport(topbar, layout.viewport, 'edit topbar');
      assertInsideViewport(banner, layout.viewport, 'edit banner');
      assertNear(content.top, 0, 1, 'editing overlays the image');
      expect(content.width).toBeGreaterThan(100);
      expect(content.height).toBeGreaterThan(80);
      expect(layout.scroll.documentScrollWidth).toBeLessThanOrEqual(layout.scroll.documentClientWidth + 1);
      expect(layout.scroll.bodyScrollWidth).toBeLessThanOrEqual(layout.scroll.bodyClientWidth + 1);

      const controls = await page.locator('.topbar-right button:visible').evaluateAll((elements) => elements
        .map((element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return {
            id: element.id,
            visible: style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height
          };
        })
        .filter((item) => item.visible));

      controls.forEach((control) => assertInsideViewport(control, layout.viewport, `#${control.id}`));
      for (let index = 0; index < controls.length; index += 1) {
        for (let other = index + 1; other < controls.length; other += 1) {
          expect(overlapArea(controls[index], controls[other]), `${controls[index].id} overlaps ${controls[other].id}`).toBe(0);
        }
      }
      if (viewport.width <= 600 || viewport.height <= 420) {
        for (const control of controls) {
          expect(control.height, `#${control.id} tap height`).toBeGreaterThanOrEqual(44);
        }
      }

      if (viewport.height <= 420) {
        const landscapeTapTargets = [
          '#scene-refresh-btn',
          '#scene-list-toggle',
          '#upload-btn',
          '#open-folder-btn',
          '#open-hotspot-folder-btn',
          '#scene-list .scene-item',
          '#btn-home',
          '#quality-toggle-btn'
        ];
        for (const selector of landscapeTapTargets) {
          const target = page.locator(selector).first();
          await expect(target, `${selector} should be visible in short landscape edit`).toBeVisible();
          const rect = await target.boundingBox();
          expect(rect.width, `${selector} tap width`).toBeGreaterThanOrEqual(44);
          expect(rect.height, `${selector} tap height`).toBeGreaterThanOrEqual(44);
          assertInsideViewport({ ...rect, right: rect.x + rect.width, bottom: rect.y + rect.height, left: rect.x, top: rect.y, visible: true }, layout.viewport, selector);
        }
        await expect(page.locator('#fullscreen-btn')).toBeHidden();
        await expect(page.locator('#fullscreen-btn')).toBeDisabled();
        await expect(page.locator('#gyro-toggle-btn')).toBeHidden();
        await expect(page.locator('#gyro-toggle-btn')).toBeDisabled();
      }

      if (viewport.width <= 600) {
        const sceneList = await page.locator('#scene-list').evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
            visible: rect.width > 0 && rect.height > 0
          };
        });
        assertInsideViewport(sceneList, layout.viewport, '#scene-list');
        expect(sceneList.width, 'mobile edit scene list keeps an operable width').toBeGreaterThanOrEqual(90);

        const firstScene = page.locator('#scene-list .scene-item').first();
        await expect(firstScene).toBeVisible();
        const firstSceneRect = await firstScene.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
            visible: rect.width > 0 && rect.height > 0
          };
        });
        assertInsideViewport(firstSceneRect, layout.viewport, 'first mobile edit scene');
        expect(firstSceneRect.height, 'mobile scene tap height').toBeGreaterThanOrEqual(44);
        await firstScene.click();
        await page.waitForFunction((expectedSceneType) => {
          const loading = document.getElementById('loading');
          const displayReady = expectedSceneType === '2D'
            ? is2DMode && !!document.getElementById('flat-map-img')
            : !!viewer;
          return displayReady && !isSwitching && loading && loading.classList.contains('hidden');
        }, sceneType);
      }

      if (viewport.width > 600) await page.locator('#scene-list-toggle').click();
      if (sceneType === '360') {
        const viewBeforeDrag = await page.evaluate(() => ({ yaw: viewer.getYaw(), pitch: viewer.getPitch() }));
        const point = {
          x: content.left + Math.max(30, content.width * 0.55),
          y: content.top + Math.max(30, content.height * 0.55)
        };
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        await page.mouse.move(point.x + 24, point.y + 8, { steps: 4 });
        await page.mouse.up();
        const viewAfterDrag = await page.evaluate(() => ({ yaw: viewer.getYaw(), pitch: viewer.getPitch() }));
        expect(
          Math.abs(viewAfterDrag.yaw - viewBeforeDrag.yaw) + Math.abs(viewAfterDrag.pitch - viewBeforeDrag.pitch),
          '360 drag should change the harness view coordinates'
        ).toBeGreaterThan(0);
      }
      expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
    });
  }
}

for (const viewport of viewports.filter((item) => item.width > 600)) {
  for (const mode of ['public', 'internal', 'edit']) {
    test(`scene list states ${mode} ${viewport.name}`, async ({ page }) => {
      await openHarness(page, viewport, { mode, sceneType: '360' });
      if (mode === 'edit') await activateEditing(page);
      const before = await collectLayout(page);
      const initialTop = before.elements['#panorama'].top;

      await page.locator('#scene-list-toggle').click();
      await expect(page.locator('#scene-sidebar')).toBeVisible();
      await page.locator('#scene-list-toggle').click();
      const closed = await collectLayout(page);
      assertNear(closed.elements['#panorama'].top, initialTop, 1, 'closing sidebar must not change the top offset');
      expect(closed.elements['#scene-list-toggle'].visible).toBe(true);
      expect(closed.scroll.documentScrollWidth).toBeLessThanOrEqual(closed.scroll.documentClientWidth + 1);

      await page.locator('#scene-list-toggle').click();
      const reopened = await collectLayout(page);
      assertNear(reopened.elements['#panorama'].top, initialTop, 1, 'reopening sidebar must not change the top offset');
      expect(reopened.elements['#scene-sidebar'].visible).toBe(true);
      expect(reopened.harnessErrors).toEqual([]);
    });
  }
}

for (const viewport of viewports.filter((item) => item.width <= 600)) {
  for (const mode of ['public', 'internal']) {
    test(`scene list states ${mode} ${viewport.name}`, async ({ page }) => {
      await openHarness(page, viewport, { mode, sceneType: '360' });
      const before = await collectLayout(page);
      expect(await page.locator('#scene-list-toggle').getAttribute('aria-expanded')).toBe('false');
      await page.evaluate(() => showToast('モバイル操作案内', 'success'));
      const closedWithToast = await collectLayout(page);
      expect(overlapArea(closedWithToast.elements['#toast'], closedWithToast.elements['#scene-sidebar']), 'toast overlaps collapsed scene sheet').toBe(0);
      expect(overlapArea(closedWithToast.elements['#toast'], closedWithToast.elements['#scene-nav']), 'toast overlaps navigation').toBe(0);

      await page.locator('#scene-list-toggle').click();
      await expect(page.locator('#scene-list-toggle')).toHaveAttribute('aria-expanded', 'true');
      await page.evaluate(() => showToast('モバイル操作案内', 'success'));
      const open = await collectLayout(page);
      assertNear(open.elements['#panorama'].top, 0, 1, 'expanded mobile sheet must not create top whitespace');
      expect(open.elements['#scene-sidebar'].height).toBeGreaterThan(before.elements['#scene-sidebar'].height);
      expect(overlapArea(open.elements['#toast'], open.elements['#scene-sidebar']), 'toast overlaps expanded scene sheet').toBe(0);
      expect(overlapArea(open.elements['#toast'], open.elements['#scene-nav']), 'toast overlaps navigation').toBe(0);

      await page.locator('#scene-list-toggle').click();
      await expect(page.locator('#scene-list-toggle')).toHaveAttribute('aria-expanded', 'false');
      const closed = await collectLayout(page);
      assertNear(closed.elements['#panorama'].top, 0, 1, 'collapsed mobile sheet must not create top whitespace');
      expect(closed.harnessErrors).toEqual([]);
    });
  }
}

for (const viewport of viewports) {
  for (const sceneType of ['360', '2D']) {
    test(`hotspot draft and responsive form ${sceneType} ${viewport.name}`, async ({ page }) => {
      const runtimeErrors = collectRuntimeErrors(page);
      await openHarness(page, viewport, { mode: 'edit', sceneType });
      await page.evaluate(() => applyTheme('light', true));
      const { target } = await openNewHotspotForm(page, sceneType);

      const draft = page.locator('.hs-marker-draft');
      await expect(draft).toHaveCount(1);
      const draftStyle = await draft.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          opacity: Number(style.opacity),
          pointerEvents: style.pointerEvents
        };
      });
      expect(draftStyle.opacity).toBeGreaterThan(0);
      expect(draftStyle.opacity).toBeLessThan(1);
      expect(draftStyle.pointerEvents).toBe('none');

      const initialState = await readDraftState(page);
      expect(initialState.active).toBe(true);
      expect(initialState.startSceneId).toBe(initialState.currentFileId);
      expect(initialState.formStartSceneId).toBe(initialState.currentFileId);
      expect(initialState.sceneType).toBe(sceneType);
      expect(initialState.coordinates).toEqual(initialState.initialCoordinates);

      const beforeAppearanceBox = await draft.boundingBox();
      await page.locator('#marker-style-toggle').click();
      await page.locator('#marker-shape').selectOption('diamond');
      await page.locator('#marker-color').selectOption('pink');
      await page.locator('#marker-icon').selectOption('historic');
      await expect(draft).toHaveClass(/marker-shape-diamond/);
      await expect(draft).toHaveClass(/marker-color-pink/);
      await expect(draft.locator('.hs-marker-core')).toHaveClass(/marker-icon-historic/);
      expect(await draft.boundingBox()).not.toBeNull();
      expect(beforeAppearanceBox).not.toBeNull();

      await page.locator('#marker-icon').scrollIntoViewIfNeeded();
      const markerControlGeometry = await page.evaluate(() => {
        function rect(element) {
          const box = element.getBoundingClientRect();
          return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
        }
        const popup = document.getElementById('hotspot-popup');
        const select = document.getElementById('marker-icon');
        const preview = document.querySelector('#marker-style-preview .marker-icon-svg');
        return {
          popup: rect(popup),
          select: rect(select),
          preview: rect(preview),
          svgColor: getComputedStyle(preview).color,
          documentScrollWidth: document.documentElement.scrollWidth,
          documentClientWidth: document.documentElement.clientWidth
        };
      });
      expect(markerControlGeometry.select.left).toBeGreaterThanOrEqual(markerControlGeometry.popup.left - 1);
      expect(markerControlGeometry.select.right).toBeLessThanOrEqual(markerControlGeometry.popup.right + 1);
      expect(markerControlGeometry.preview.width).toBeGreaterThan(0);
      expect(markerControlGeometry.preview.height).toBeGreaterThan(0);
      expect(markerControlGeometry.svgColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(markerControlGeometry.documentScrollWidth).toBeLessThanOrEqual(markerControlGeometry.documentClientWidth + 1);

      const lightGeometry = await readPopupGeometry(page);
      await page.evaluate(() => applyTheme('dark', true));
      const darkGeometry = await readPopupGeometry(page);
      expect(darkGeometry.popupBackground).not.toBe(lightGeometry.popupBackground);
      await expect(draft).toHaveCount(1);

      const geometry = darkGeometry;
      await expect(page.locator('#hs-back-btn')).toHaveAccessibleName('キャンセル');
      await expect(page.locator('#hs-type-back-btn')).toBeVisible();
      if (process.env.UI_CAPTURE_PHASE === 'hotspot') {
        const outputDir = path.join(artifactRoot, 'hotspot-form', viewport.name);
        fs.mkdirSync(outputDir, { recursive: true });
        await page.screenshot({ path: path.join(outputDir, `${sceneType.toLowerCase()}-dark-expanded.png`), fullPage: false });
      }
      expect(geometry.popup.left).toBeGreaterThanOrEqual(geometry.viewport.left - 1);
      expect(geometry.popup.top).toBeGreaterThanOrEqual(geometry.viewport.top - 1);
      expect(geometry.popup.right).toBeLessThanOrEqual(geometry.viewport.right + 1);
      expect(geometry.popup.bottom).toBeLessThanOrEqual(geometry.viewport.bottom + 1);
      expect(geometry.footer.top).toBeGreaterThanOrEqual(geometry.popup.top);
      expect(geometry.footer.bottom).toBeLessThanOrEqual(geometry.popup.bottom + 1);
      expect(geometry.save.height).toBeGreaterThanOrEqual(44);
      expect(geometry.cancel.height).toBeGreaterThanOrEqual(44);
      expect(geometry.documentScrollWidth).toBeLessThanOrEqual(geometry.documentClientWidth + 1);
      expect(geometry.bodyScrollWidth).toBeLessThanOrEqual(geometry.bodyClientWidth + 1);

      if (viewport.width <= 600) {
        expect(geometry.popup.width).toBeGreaterThanOrEqual(geometry.viewport.width * 0.9);
        expect(geometry.popup.height).toBeLessThanOrEqual(geometry.viewport.height * 0.86 + 1);
        expect(parseFloat(geometry.popupBorderTopLeftRadius)).toBeGreaterThan(0);
        expect(parseFloat(geometry.popupBorderBottomLeftRadius)).toBe(0);
      }

      if (viewport.height <= 360) {
        await page.locator('#marker-icon').selectOption('quiz');
        const longForm = await readPopupGeometry(page);
        expect(longForm.contentScrollHeight).toBeGreaterThan(longForm.contentClientHeight);
        await page.locator('#hotspot-popup-content').evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
        await expect(page.locator('#btn-save')).toBeVisible();
        await expect(page.locator('#hs-back-btn')).toBeVisible();
      }

      const targetRect = sceneType === '2D'
        ? await page.locator('#flat-map-img').boundingBox()
        : await target.boundingBox();
      const popupRect = await page.locator('#hotspot-popup').boundingBox();
      expect(targetRect).not.toBeNull();
      expect(popupRect).not.toBeNull();
      // On a short landscape display the header covers the strip above the form.
      const availableTop = popupRect.x > targetRect.x + targetRect.width * 0.2 + 36
        ? targetRect.y + targetRect.height / 2
        : Math.max(targetRect.y + 6, Math.min(targetRect.y + targetRect.height - 12, popupRect.y - 18));
      const moveStart = {
        x: Math.max(targetRect.x + 12, Math.min(targetRect.x + targetRect.width - 52, targetRect.x + targetRect.width * 0.2)),
        y: availableTop
      };
      const dragEnd = {
        x: Math.min(targetRect.x + targetRect.width - 12, moveStart.x + 28),
        y: Math.min(targetRect.y + targetRect.height - 12, moveStart.y + 8)
      };

      await page.locator('#hs-change-position-btn').click();
      await expect(page.locator('#hotspot-popup')).toHaveClass(/is-repositioning/);
      await page.mouse.move(moveStart.x, moveStart.y);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const hoveredState = await readDraftState(page);
      expect(hoveredState.repositioning).toBe(true);
      expect(hoveredState.coordinates).toEqual(initialState.coordinates);

      await page.mouse.down();
      await page.mouse.move(dragEnd.x, dragEnd.y, { steps: 4 });
      await page.mouse.up();
      expect((await readDraftState(page)).repositioning, 'a panorama drag must not confirm the draft position').toBe(true);
      await expect(draft).toHaveCount(1);

      await page.mouse.click(moveStart.x + 4, moveStart.y + 2);
      const confirmed = await readDraftState(page);
      expect(confirmed.repositioning).toBe(false);
      expect(confirmed.coordinates).not.toEqual(initialState.coordinates);
      await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);

      if (sceneType === '2D') {
        const expectedX = ((moveStart.x + 4 - targetRect.x) / targetRect.width) * 100;
        const expectedY = ((moveStart.y + 2 - targetRect.y) / targetRect.height) * 100;
        expect(confirmed.coordinates.yaw).toBeCloseTo(expectedX, 2);
        expect(confirmed.coordinates.pitch).toBeCloseTo(expectedY, 2);
      } else {
        const viewBeforeDrag = await page.evaluate(() => ({ yaw: viewer.getYaw(), pitch: viewer.getPitch() }));
        await page.mouse.move(moveStart.x, moveStart.y);
        await page.mouse.down();
        await page.mouse.move(dragEnd.x, dragEnd.y, { steps: 4 });
        await page.mouse.up();
        const viewAfterDrag = await page.evaluate(() => ({ yaw: viewer.getYaw(), pitch: viewer.getPitch() }));
        expect(Math.abs(viewAfterDrag.yaw - viewBeforeDrag.yaw) + Math.abs(viewAfterDrag.pitch - viewBeforeDrag.pitch)).toBeGreaterThan(0);
        await expect(draft).toHaveCount(1);
      }

      const beforeEscape = (await readDraftState(page)).coordinates;
      await page.locator('#hs-change-position-btn').click();
      await page.mouse.move(dragEnd.x, dragEnd.y);
      expect((await readDraftState(page)).coordinates).toEqual(beforeEscape);
      await page.keyboard.press('Escape');
      const restored = await readDraftState(page);
      expect(restored.repositioning).toBe(false);
      expect(restored.coordinates).toEqual(beforeEscape);
      await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);

      await page.keyboard.press('Escape');
      await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
      await expect(draft).toHaveCount(0);
      await expect(page.locator('#mode-toggle')).toBeEnabled();
      const mutationCalls = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) =>
        call.method === 'saveHotspot' || call.method === 'updateHotspot'
      ));
      expect(mutationCalls).toHaveLength(0);
      expect(runtimeErrors).toEqual([]);
      expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
    });
  }
}

test('new marker selector exposes thirteen grouped choices and saves every new nature icon', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await openNewHotspotFormDirect(page);
  await page.locator('#marker-style-toggle').click();

  const catalog = await page.locator('#marker-icon').evaluate((select) => ({
    value: select.value,
    options: Array.from(select.options).map((option) => ({ value: option.value, label: option.textContent })),
    groups: Array.from(select.children).filter((child) => child.tagName === 'OPTGROUP').map((group) => ({
      label: group.label,
      hidden: group.hidden,
      options: Array.from(group.children).map((option) => option.value)
    }))
  }));
  expect(catalog.value).toBe('info');
  expect(catalog.options).toEqual([
    { value: 'info', label: '情報' },
    { value: 'photo', label: '写真' },
    { value: 'audio', label: '音声' },
    { value: 'link', label: 'リンク' },
    { value: 'wifi', label: 'Wi-Fi' },
    { value: 'quiz', label: 'クイズ' },
    { value: 'eye', label: '観察' },
    { value: 'warning', label: '注意' },
    { value: 'flag', label: '目的地' },
    { value: 'animal', label: '動物' },
    { value: 'leaf', label: '葉っぱ' },
    { value: 'flower', label: '花' },
    { value: 'historic', label: '史跡' }
  ]);
  expect(catalog.groups).toEqual([
    { label: '基本', hidden: false, options: selectableMarkerIcons.slice(0, 9) },
    { label: '自然・地域学習', hidden: false, options: selectableMarkerIcons.slice(9) },
    { label: '旧アイコン', hidden: true, options: [] }
  ]);

  for (const icon of ['eye', 'warning', 'animal', 'leaf', 'flower', 'historic']) {
    await page.locator('#marker-icon').selectOption(icon);
    const previewCore = page.locator('#marker-style-preview .hs-marker-core');
    await expect(previewCore).toHaveClass(new RegExp(`marker-icon-${icon}`));
    await expect(previewCore.locator('svg.marker-icon-svg')).toBeVisible();
  }

  const natureIcons = ['animal', 'leaf', 'flower', 'historic'];
  for (let index = 0; index < natureIcons.length; index += 1) {
    const icon = natureIcons[index];
    if (index > 0) {
      await openNewHotspotFormDirect(page, index);
      if (!(await page.locator('#marker-icon').isVisible())) await page.locator('#marker-style-toggle').click();
      await expect(page.locator('#marker-icon')).toHaveValue(natureIcons[index - 1]);
    }
    await page.locator('#marker-icon').selectOption(icon);
    await page.locator('#input-label').fill(`新規 ${icon}`);
    await page.locator('#btn-save').click();
    await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);

    const saveCalls = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot'));
    expect(saveCalls).toHaveLength(index + 1);
    expect(saveCalls[index].args[0].markerIcon).toBe(icon);
    expect(saveCalls[index].args[0].__actor).toBe('playwright-owner');
    await expect(page.locator(`[data-pannellum-hotspot-id] .marker-icon-${icon}`)).toHaveCount(1);
  }

  expect(await page.evaluate(() => window.localStorage.getItem('hsMarkerIcon'))).toBe('historic');
  expect(runtimeErrors).toEqual([]);
  expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
});

test('audio marker can be selected, saved, and restored from localStorage', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await openNewHotspotFormDirect(page);
  await page.locator('#marker-style-toggle').click();
  await page.locator('#marker-icon').selectOption('audio');
  await expect(page.locator('#marker-style-preview .hs-marker-core')).toHaveClass(/marker-icon-audio/);
  await page.locator('#input-label').fill('音声アイコン');
  await page.locator('#btn-save').click();

  const saveCall = await page.evaluate(() => window.__HARNESS_CALLS__.find((call) => call.method === 'saveHotspot'));
  expect(saveCall.args[0].markerIcon).toBe('audio');
  expect(await page.evaluate(() => window.localStorage.getItem('hsMarkerIcon'))).toBe('audio');
  await expect(page.locator('[data-pannellum-hotspot-id] .marker-icon-audio')).toHaveCount(1);

  await openNewHotspotFormDirect(page, 1);
  if (!(await page.locator('#marker-icon').isVisible())) await page.locator('#marker-style-toggle').click();
  await expect(page.locator('#marker-icon')).toHaveValue('audio');
  await page.keyboard.press('Escape');
  expect(runtimeErrors).toEqual([]);
  expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
});

test('legacy video edits preserve the old value until a current icon is selected', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);

  for (const legacyIcon of legacyMarkerIcons) {
    await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
    await activateEditing(page);
    const opened = await page.evaluate((icon) => {
      var target = {
        _pannellumId: 'legacy-' + icon,
        id: 'legacy-' + icon,
        fileId: currentFileId,
        label: icon + ' marker',
        description: 'legacy description',
        linkUrl: '',
        markerShape: 'circle',
        markerColor: 'blue',
        markerIcon: icon,
        pitch: 10,
        yaw: 20,
        photoId: '',
        jumpSceneId: ''
      };
      window.__LEGACY_MARKER_TARGET__ = target;
      return openPopup(240, 180, target);
    }, legacyIcon);
    expect(opened).toBe(true);

    const legacySelection = await page.locator('#marker-icon').evaluate((select) => ({
      value: select.value,
      values: Array.from(select.options).map((option) => option.value),
      selectedLabel: select.selectedOptions[0].textContent,
      legacyGroupHidden: document.getElementById('marker-icon-legacy-group').hidden
    }));
    expect(legacySelection.value).toBe(legacyIcon);
    expect(legacySelection.values).toEqual(selectableMarkerIcons.concat(legacyIcon));
    expect(legacySelection.selectedLabel).toBe('動画（旧アイコン）');
    expect(legacySelection.legacyGroupHidden).toBe(false);

    await page.locator('#input-label').fill(`${legacyIcon} renamed`);
    await page.locator('#input-desc').fill('description changed only');
    await page.locator('#btn-save').click();
    await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);

    let updateCalls = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'updateHotspot'));
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].args[0].markerIcon).toBe(legacyIcon);
    expect(updateCalls[0].args[0].__actor).toBe('playwright-owner');
    expect(updateCalls[0].args[1]).toBe(`legacy-${legacyIcon}`);
    expect(await page.evaluate(() => window.__LEGACY_MARKER_TARGET__.markerIcon)).toBe(legacyIcon);
    expect(await page.evaluate(() => window.localStorage.getItem('hsMarkerIcon'))).toBe('info');

    await page.evaluate(() => openPopup(240, 180, window.__LEGACY_MARKER_TARGET__));
    if (!(await page.locator('#marker-icon').isVisible())) await page.locator('#marker-style-toggle').click();
    await page.locator('#marker-icon').selectOption('leaf');
    await page.locator('#btn-save').click();
    await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);

    updateCalls = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'updateHotspot'));
    expect(updateCalls).toHaveLength(2);
    expect(updateCalls[1].args[0].markerIcon).toBe('leaf');
    expect(await page.evaluate(() => window.__LEGACY_MARKER_TARGET__.markerIcon)).toBe('leaf');

    await openNewHotspotFormDirect(page, 4);
    const newSelection = await page.locator('#marker-icon').evaluate((select) => ({
      value: select.value,
      values: Array.from(select.options).map((option) => option.value),
      legacyGroupHidden: document.getElementById('marker-icon-legacy-group').hidden
    }));
    expect(newSelection).toEqual({
      value: 'leaf',
      values: selectableMarkerIcons,
      legacyGroupHidden: true
    });
    await page.keyboard.press('Escape');
  }

  expect(runtimeErrors).toEqual([]);
  expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
});

test('all current and legacy icons render in public, internal, and edit views for 360 and 2D', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);

  for (const mode of ['public', 'internal', 'edit']) {
    for (const sceneType of ['360', '2D']) {
      await openHarness(page, viewports[1], { mode, sceneType });
      await page.evaluate(({ icons, type }) => {
        var hotspots = icons.map(function (icon, index) {
          return {
            id: 'compat-' + icon,
            fileId: currentFileId,
            label: icon + ' marker',
            description: icon === 'quiz' ? 'question|answer' : 'description',
            linkUrl: icon === 'link' ? 'https://example.com/' : '',
            markerShape: ['circle', 'square', 'diamond'][index % 3],
            markerColor: ['blue', 'yellow', 'white'][index % 3],
            markerIcon: icon,
            pitch: type === '2D' ? 12 + (index % 5) * 14 : -15 + index * 2,
            yaw: type === '2D' ? 10 + (index % 7) * 12 : -40 + index * 6,
            photoId: '',
            jumpSceneId: ''
          };
        });
        if (type === '2D') {
          render2DHotspots(hotspots);
        } else {
          hotspots.forEach(function (hotspot) {
            viewer.addHotSpot({
              id: hotspot.id,
              pitch: hotspot.pitch,
              yaw: hotspot.yaw,
              type: 'custom',
              cssClass: 'hs-marker',
              createTooltipFunc: buildMarkerElement,
              createTooltipArgs: hotspot,
              clickHandlerFunc: onMarkerClick,
              clickHandlerArgs: hotspot
            });
          });
        }
      }, { icons: supportedMarkerIcons, type: sceneType });

      const markerRoots = sceneType === '2D'
        ? page.locator('#flat-map-inner .flat-hs-marker')
        : page.locator('[data-pannellum-hotspot-id^="compat-"]');
      await expect(markerRoots).toHaveCount(supportedMarkerIcons.length);
      await expect(markerRoots.locator('svg.marker-icon-svg')).toHaveCount(supportedMarkerIcons.length);
      for (const icon of supportedMarkerIcons) {
        await expect(markerRoots.locator(`.marker-icon-${icon}`)).toHaveCount(1);
      }

      await markerRoots.locator('.marker-icon-video').click({ force: true });
      await expect(page.locator('#active-info-popup')).toBeVisible();
      await expect(page.locator('#quiz-modal-overlay')).toHaveClass(/hidden/);
      expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
    }
  }

  expect(runtimeErrors).toEqual([]);
});

test('all thirteen selectable icons render across three shapes, key colors, and both themes', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'public', sceneType: '2D' });

  for (const theme of ['light', 'dark']) {
    const rendered = await page.evaluate(({ icons, nextTheme }) => {
      applyTheme(nextTheme, false);
      var shapes = ['circle', 'square', 'diamond'];
      var colors = ['blue', 'yellow', 'white'];
      var results = [];
      icons.forEach(function (icon) {
        shapes.forEach(function (shape) {
          colors.forEach(function (color) {
            var marker = createStandaloneMarkerElement({ markerIcon: icon, markerShape: shape, markerColor: color });
            marker.style.position = 'fixed';
            marker.style.left = '20px';
            marker.style.top = '100px';
            document.body.appendChild(marker);
            var core = marker.querySelector('.hs-marker-core');
            var svg = marker.querySelector('svg.marker-icon-svg');
            var box = svg.getBoundingClientRect();
            results.push({
              icon: icon,
              shape: shape,
              color: color,
              markerClass: marker.className,
              coreClass: core.className,
              viewBox: svg.getAttribute('viewBox'),
              width: box.width,
              height: box.height,
              computedColor: getComputedStyle(svg).color
            });
            marker.remove();
          });
        });
      });
      return results;
    }, { icons: selectableMarkerIcons, nextTheme: theme });

    expect(rendered).toHaveLength(selectableMarkerIcons.length * 3 * 3);
    for (const result of rendered) {
      expect(result.markerClass).toContain(`marker-shape-${result.shape}`);
      expect(result.markerClass).toContain(`marker-color-${result.color}`);
      expect(result.coreClass).toContain(`marker-icon-${result.icon}`);
      expect(result.viewBox).toBe('0 0 24 24');
      expect(result.width).toBeGreaterThan(0);
      expect(result.height).toBeGreaterThan(0);
      expect(result.computedColor).not.toBe('rgba(0, 0, 0, 0)');
    }
  }

  const scroll = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    documentClientWidth: document.documentElement.clientWidth,
    errors: window.__HARNESS_ERRORS__.slice()
  }));
  expect(scroll.documentWidth).toBeLessThanOrEqual(scroll.documentClientWidth + 1);
  expect(scroll.errors).toEqual([]);
});

test('hotspot photo select orders upload, none, and existing photos and preserves picker state', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotForm(page, '360');

  const options = await page.locator('#input-photo-id option').evaluateAll((items) => items.map((item) => ({
    value: item.value,
    text: item.textContent
  })));
  expect(options.slice(0, 2)).toEqual([
    { value: hotspotPhotoUploadOption, text: '写真をアップロード…' },
    { value: '', text: '（なし）' }
  ]);
  expect(options.slice(2).map((item) => item.value)).toEqual(['fixture-scene-360', 'fixture-scene-2d']);

  await page.locator('#hs-media summary').click();
  await page.locator('#input-photo-id').selectOption('fixture-scene-360');
  await cancelHotspotPhotoChooser(page);
  await expect(page.locator('#input-photo-id')).toHaveValue('fixture-scene-360');
  await expect(page.locator('#hotspot-photo-upload-card')).toBeHidden();

  await chooseHotspotPhoto(page);
  await expect(page.locator('#hotspot-photo-file-name')).toHaveText('camera-photo.png');
  await expect(page.locator('#hotspot-photo-file-size')).toContainText('元');
  await expect(page.locator('#hotspot-photo-preview')).toHaveAttribute('src', /^blob:/);
  expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) =>
    call.method === 'saveHotspot' || call.method === 'updateHotspot'
  ))).toHaveLength(0);

  await chooseHotspotPhoto(page, { changeExisting: true, name: 'replacement.png' });
  await expect(page.locator('#hotspot-photo-file-name')).toHaveText('replacement.png');
  await page.locator('#hotspot-photo-clear-btn').click();
  await expect(page.locator('#input-photo-id')).toHaveValue('');
  await expect(page.locator('#hotspot-photo-upload-card')).toBeHidden();
  expect(await page.evaluate(() => ({
    hasBlob: !!hotspotPhotoUploadState.blob,
    calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot' || call.method === 'updateHotspot').length
  }))).toEqual({ hasBlob: false, calls: 0 });
  expect(runtimeErrors).toEqual([]);
  expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
});

test('hotspot photo processing failure preserves the previous upload and shows an inline error', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotForm(page, '360');
  await chooseHotspotPhoto(page);
  const previousPreviewUrl = await page.locator('#hotspot-photo-preview').getAttribute('src');

  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.locator('#hotspot-photo-change-btn').click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: 'spoof.png',
    mimeType: 'image/png',
    buffer: Buffer.from('GIF89a', 'ascii')
  });
  await page.waitForFunction(() => !hotspotPhotoUploadState.processing);

  await expect(page.locator('#hotspot-photo-error')).toBeVisible();
  await expect(page.locator('#hotspot-photo-error')).toContainText('一致');
  await expect(page.locator('#input-photo-id')).toHaveValue(hotspotPhotoUploadOption);
  await expect(page.locator('#hotspot-photo-file-name')).toHaveText('camera-photo.png');
  await expect(page.locator('#hotspot-photo-preview')).toHaveAttribute('src', previousPreviewUrl);
  expect(await page.evaluate(() => ({
    hasBlob: !!hotspotPhotoUploadState.blob,
    mutations: window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot' || call.method === 'updateHotspot').length
  }))).toEqual({ hasBlob: true, mutations: 0 });
});

test('closing during photo decode immediately revokes every owned object URL', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotForm(page, '360');
  await page.evaluate(() => {
    window.__HARNESS_REVOKED_URLS__ = [];
    const originalRevoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = function(url) {
      window.__HARNESS_REVOKED_URLS__.push(String(url));
      originalRevoke(url);
    };
    window.Image = function() {
      this.naturalWidth = 0;
      this.naturalHeight = 0;
    };
  });

  await page.locator('#hs-media summary').click();
  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.locator('#input-photo-id').selectOption(hotspotPhotoUploadOption);
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(tinyPngFile);
  await page.waitForFunction(() => hotspotPhotoUploadState.decodeObjectUrls.length === 1);
  const decodeUrl = await page.evaluate(() => hotspotPhotoUploadState.decodeObjectUrls[0]);

  await page.locator('#hotspot-popup .popup-close-btn').click();

  expect(await page.evaluate(() => ({
    decodeUrls: hotspotPhotoUploadState.decodeObjectUrls.slice(),
    processing: hotspotPhotoUploadState.processing,
    revoked: window.__HARNESS_REVOKED_URLS__.slice()
  }))).toEqual({ decodeUrls: [], processing: false, revoked: [decodeUrl] });
});

test('single-image mode supports pending hotspot photo upload and confirmed public rendering', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360', storageMode: 'single' });
  await openNewHotspotForm(page, '360');
  await page.locator('#hs-media summary').click();
  await expect(page.locator('#photo-select-group')).toBeVisible();
  expect(await page.locator('#input-photo-id option').allTextContents()).toEqual([
    '写真をアップロード…',
    '（なし）'
  ]);
  await page.locator('#input-label').fill('単一画像の写真付きスポット');
  await chooseHotspotPhoto(page);
  await page.locator('#btn-save').click();

  await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
  const saveCall = await page.evaluate(() => window.__HARNESS_CALLS__.find((call) => call.method === 'saveHotspot'));
  expect(saveCall.args[0].fileId).toBe('');
  expect(saveCall.args[0].photoUpload).toBeTruthy();
  await page.evaluate(() => {
    isEditMode = false;
    document.querySelector('.hs-marker:not(.hs-marker-draft)').click();
  });
  await page.waitForFunction(() => window.__HARNESS_CALLS__.some((call) => call.method === 'getHotspotPhotoDataUri'));
  const photoCall = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotPhotoDataUri').pop());
  expect(photoCall.args[0]).toEqual({
    fileId: 'fixture-single-scene',
    hotspotId: 'fixture-hotspot-1',
    photoId: 'fixture-upload-photo-1'
  });
});

test('closing a hotspot form releases the pending photo without uploading it', async ({ page }) => {
  await openHarness(page, viewports[2], { mode: 'edit', sceneType: '2D' });
  await openNewHotspotForm(page, '2D');
  await chooseHotspotPhoto(page);
  const previewUrl = await page.locator('#hotspot-photo-preview').getAttribute('src');

  await page.locator('#hotspot-popup .popup-close-btn').click();

  await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
  expect(await page.evaluate(() => ({
    blob: hotspotPhotoUploadState.blob,
    previewUrl: hotspotPhotoUploadState.previewUrl,
    mutations: window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot' || call.method === 'updateHotspot').length
  }))).toEqual({ blob: null, previewUrl: '', mutations: 0 });
  expect(previewUrl).toMatch(/^blob:/);
});

for (const sceneType of ['360', '2D']) {
  test(`hotspot photo save uses the server-confirmed photo id in the real ${sceneType} marker`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode: 'edit', sceneType });
    await openNewHotspotForm(page, sceneType);
    await page.locator('#input-label').fill('写真付きスポット');
    await chooseHotspotPhoto(page);
    await page.locator('#btn-save').click();

    await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
    await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
    await expect(page.locator('.hs-marker:not(.hs-marker-draft)')).toHaveCount(1);
    const saveCalls = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot'));
    expect(saveCalls).toHaveLength(1);
    expect(saveCalls[0].args[0].photoId).toBe('');
    expect(saveCalls[0].args[0].photoUpload).toMatchObject({
      fileName: 'camera-photo.png',
      mimeType: 'image/png'
    });
    expect(saveCalls[0].args[0].photoUpload.base64.length).toBeGreaterThan(0);

    await page.evaluate(() => {
      isEditMode = false;
      document.querySelector('.hs-marker:not(.hs-marker-draft)').click();
    });
    await page.waitForFunction(() => window.__HARNESS_CALLS__.some((call) => call.method === 'getHotspotPhotoDataUri'));
    const photoCall = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'getHotspotPhotoDataUri').pop());
    expect(photoCall.args[0]).toEqual({
      fileId: sceneType === '2D' ? 'fixture-scene-2d' : 'fixture-scene-360',
      hotspotId: 'fixture-hotspot-1',
      photoId: 'fixture-upload-photo-1'
    });
    await expect(page.locator('#active-info-popup .info-popup-photo')).toBeVisible();
  });
}

for (const failureMode of ['error', 'failure']) {
  test(`hotspot photo save ${failureMode} preserves the form, draft, and selected file`, async ({ page }) => {
    const sceneType = failureMode === 'error' ? '360' : '2D';
    await openHarness(page, viewports[1], { mode: 'edit', sceneType });
    await page.evaluate((mode) => { window.__HARNESS_BEHAVIOR__.saveHotspot = mode; }, failureMode);
    await openNewHotspotForm(page, sceneType);
    await page.locator('#input-label').fill('写真保存失敗');
    await page.locator('#input-desc').fill('写真と入力を維持');
    await chooseHotspotPhoto(page);
    await page.locator('#btn-save').click();

    await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);
    await expect(page.locator('.hs-marker-draft')).toHaveCount(1);
    await expect(page.locator('#input-label')).toHaveValue('写真保存失敗');
    await expect(page.locator('#input-desc')).toHaveValue('写真と入力を維持');
    await expect(page.locator('#input-photo-id')).toHaveValue(hotspotPhotoUploadOption);
    await expect(page.locator('#hotspot-photo-upload-card')).toBeVisible();
    await expect(page.locator('#hotspot-photo-file-name')).toHaveText('camera-photo.png');
    await expect(page.locator('#btn-save')).toBeEnabled();
    expect(await page.evaluate(() => !!hotspotPhotoUploadState.blob)).toBe(true);
  });
}

test('editing an existing hotspot can replace its photo with a pending upload', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.evaluate(() => {
    window.__EDIT_TARGET__ = {
      id: 'existing-hotspot-photo',
      fileId: currentFileId,
      label: '既存写真スポット',
      description: '置換前',
      linkUrl: '',
      markerShape: 'circle',
      markerColor: 'amber',
      markerIcon: 'info',
      pitch: 3,
      yaw: 7,
      photoId: 'fixture-scene-360',
      jumpSceneId: ''
    };
    openPopup(520, 300, window.__EDIT_TARGET__);
  });
  await expect(page.locator('#input-photo-id')).toHaveValue('fixture-scene-360');
  await chooseHotspotPhoto(page, { name: 'replacement.png' });
  await page.locator('#btn-save').click();

  await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
  const result = await page.evaluate(() => ({
    targetPhotoId: window.__EDIT_TARGET__.photoId,
    calls: window.__HARNESS_CALLS__.filter((call) => call.method === 'updateHotspot')
  }));
  expect(result.calls).toHaveLength(1);
  expect(result.calls[0].args[0].photoId).toBe('');
  expect(result.calls[0].args[0].photoUpload.fileName).toBe('replacement.png');
  expect(result.calls[0].args[1]).toBe('existing-hotspot-photo');
  expect(result.targetPhotoId).toBe('fixture-upload-photo-1');
});

test('existing hotspot photo replacement failure preserves the old marker and pending preview', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.evaluate(() => {
    window.__HARNESS_BEHAVIOR__.updateHotspot = 'failure';
    window.__EDIT_TARGET__ = {
      id: 'existing-hotspot-photo-failure',
      fileId: currentFileId,
      label: '既存写真スポット',
      description: '置換前',
      linkUrl: '',
      markerShape: 'circle',
      markerColor: 'amber',
      markerIcon: 'info',
      pitch: 3,
      yaw: 7,
      photoId: 'fixture-scene-360',
      jumpSceneId: ''
    };
    openPopup(520, 300, window.__EDIT_TARGET__);
  });
  await chooseHotspotPhoto(page, { name: 'pending-replacement.png' });
  await page.locator('#input-desc').fill('失敗後も入力保持');
  await page.locator('#btn-save').click();

  await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);
  await expect(page.locator('#hotspot-photo-file-name')).toHaveText('pending-replacement.png');
  await expect(page.locator('#input-desc')).toHaveValue('失敗後も入力保持');
  await expect(page.locator('#btn-save')).toBeEnabled();
  expect(await page.evaluate(() => ({
    targetPhotoId: window.__EDIT_TARGET__.photoId,
    hasBlob: !!hotspotPhotoUploadState.blob
  }))).toEqual({ targetPhotoId: 'fixture-scene-360', hasBlob: true });
});

for (const viewport of [viewports[0], viewports[2], viewports[4]]) {
  for (const sceneType of ['360', '2D']) {
    for (const theme of ['light', 'dark']) {
      test(`hotspot photo form layout ${viewport.name} ${sceneType} ${theme}`, async ({ page }) => {
        const runtimeErrors = collectRuntimeErrors(page);
        await openHarness(page, viewport, { mode: 'edit', sceneType });
        await page.evaluate((nextTheme) => applyTheme(nextTheme, true), theme);
        await openNewHotspotForm(page, sceneType);
        await chooseHotspotPhoto(page);

        if (viewport.height <= 360) {
          await page.locator('#hotspot-popup-content').evaluate((element) => {
            element.scrollTop = element.scrollHeight;
          });
        }
        await expect(page.locator('#btn-save')).toBeVisible();
        await expect(page.locator('#hs-back-btn')).toBeVisible();
        const geometry = await readPhotoUploadGeometry(page);
        expect(geometry.card.left).toBeGreaterThanOrEqual(geometry.content.left - 1);
        expect(geometry.card.right).toBeLessThanOrEqual(geometry.content.right + 1);
        expect(geometry.change.height).toBeGreaterThanOrEqual(44);
        expect(geometry.clear.height).toBeGreaterThanOrEqual(44);
        expect(geometry.save.height).toBeGreaterThanOrEqual(44);
        expect(geometry.cancel.height).toBeGreaterThanOrEqual(44);
        expect(overlapArea(geometry.change, geometry.clear)).toBe(0);
        expect(geometry.documentScrollWidth).toBeLessThanOrEqual(geometry.documentClientWidth + 1);
        expect(geometry.bodyScrollWidth).toBeLessThanOrEqual(geometry.bodyClientWidth + 1);
        expect(runtimeErrors).toEqual([]);
        expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);

        if (viewport.name === 'landscape-800x360' && sceneType === '360' && theme === 'light') {
          await page.locator('#hs-back-btn').click();
          await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
          expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) =>
            call.method === 'saveHotspot' || call.method === 'updateHotspot'
          ))).toHaveLength(0);
        }
        if (viewport.name === 'landscape-800x360' && sceneType === '2D' && theme === 'dark') {
          await page.locator('#input-label').fill('800×360保存確認');
          await page.locator('#btn-save').click();
          await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
          expect(await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot'))).toHaveLength(1);
        }
      });
    }
  }
}

for (const sceneType of ['360', '2D']) {
  test(`hotspot draft save success replaces the temporary marker in ${sceneType}`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode: 'edit', sceneType });
    await openNewHotspotForm(page, sceneType);
    await page.locator('#input-label').fill('保存成功スポット');
    await page.locator('#btn-save').click();

    await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
    await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
    await expect(page.locator('.hs-marker:not(.hs-marker-draft)')).toHaveCount(1);
    const calls = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot'));
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0].label).toBe('保存成功スポット');
  });
}

for (const failureMode of ['error', 'failure']) {
  test(`hotspot save ${failureMode} keeps inputs and draft`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode: 'edit', sceneType: failureMode === 'error' ? '360' : '2D' });
    await page.evaluate((mode) => { window.__HARNESS_BEHAVIOR__.saveHotspot = mode; }, failureMode);
    await openNewHotspotForm(page, failureMode === 'error' ? '360' : '2D');
    const before = await readDraftState(page);
    await page.locator('#input-label').fill('失敗後も保持');
    await page.locator('#input-desc').fill('入力内容を消さない');
    await page.locator('#btn-save').click();

    await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);
    await expect(page.locator('.hs-marker-draft')).toHaveCount(1);
    await expect(page.locator('#input-label')).toHaveValue('失敗後も保持');
    await expect(page.locator('#input-desc')).toHaveValue('入力内容を消さない');
    await expect(page.locator('#btn-save')).toBeEnabled();
    expect((await readDraftState(page)).coordinates).toEqual(before.coordinates);

    await page.locator('#hotspot-popup .popup-close-btn').click();
    await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
    await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
    await expect(page.locator('#mode-toggle')).toBeEnabled();
    expect(await page.evaluate(() => !document.getElementById('hotspot-popup').contains(document.activeElement))).toBe(true);
  });
}

test('forced edit-mode exit tears down the hotspot form, draft, and interaction lock', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotForm(page, '360');

  await page.evaluate(() => toggleMode({ forceExit: true }));

  await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
  await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
  expect(await page.evaluate(() => hotspotFormSessionState.active)).toBe(false);
  expect(await page.evaluate(() => isEditMode)).toBe(false);
  await expect(page.locator('#mode-toggle')).toBeEnabled();
});

test('hotspot form guard blocks scene and conflicting operations then restores them', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotForm(page, '360');
  const initialScene = await page.evaluate(() => currentFileId);

  await expect(page.locator('#scene-nav')).toBeHidden();
  await page.evaluate(() => { setSceneListOpen(true); stepScene(1); });
  await expect(page.locator('#scene-sidebar')).toBeHidden();
  for (const selector of ['#scene-prev', '#scene-next', '#scene-list-toggle', '#mode-toggle', '#scene-refresh-btn', '#upload-btn', '#quality-toggle-btn', '#btn-home', '#bulk-input-trigger']) {
    await expect(page.locator(selector), `${selector} should be disabled while editing a hotspot`).toBeDisabled();
  }
  await expect(page.locator('#toolbar-theme-toggle')).toBeEnabled();
  await expect(page.locator('#fullscreen-btn')).toBeHidden();
  await expect(page.locator('#fullscreen-btn')).toBeDisabled();
  await expect(page.locator('#scene-list .scene-item').nth(1)).toHaveAttribute('aria-disabled', 'true');

  await page.locator('#scene-list .scene-item').nth(1).evaluate((element) => element.click());
  expect(await page.evaluate(() => currentFileId)).toBe(initialScene);
  await expect(page.locator('#toast-msg')).toHaveText('ホットスポットの保存またはキャンセル後に操作してください。');

  await page.locator('#hotspot-popup .popup-close-btn').click();
  await expect(page.locator('#mode-toggle')).toBeEnabled();
  await expect(page.locator('#scene-refresh-btn')).toBeEnabled();
  await expect(page.locator('#fullscreen-btn')).toBeHidden();
  await expect(page.locator('#fullscreen-btn')).toBeDisabled();
  await expect(page.locator('#scene-list .scene-item').nth(1)).not.toHaveAttribute('aria-disabled', 'true');

  await page.locator('#scene-list-toggle').click();
  await page.locator('#scene-list .scene-item').nth(1).click();
  await page.waitForFunction((previous) => currentFileId !== previous && !isSwitching, initialScene);
});

test('save refuses a scene identity mismatch before calling the server', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotForm(page, '360');
  await page.locator('#input-label').fill('送信してはいけない');
  await page.evaluate(() => { currentFileId = 'unexpected-scene-change'; });
  await page.locator('#btn-save').click();

  const saveCalls = await page.evaluate(() => window.__HARNESS_CALLS__.filter((call) => call.method === 'saveHotspot'));
  expect(saveCalls).toHaveLength(0);
  await expect(page.locator('#hotspot-popup')).not.toHaveClass(/visible/);
  await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
  await expect(page.locator('#toast-msg')).toContainText('シーン');
});

test('editing an existing hotspot locks its scene without creating a new draft', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.evaluate(() => openPopup(520, 300, {
    id: 'existing-hotspot',
    fileId: currentFileId,
    label: '既存スポット',
    description: '既存説明',
    linkUrl: '',
    markerShape: 'square',
    markerColor: 'teal',
    markerIcon: 'eye',
    pitch: 4,
    yaw: 12,
    photoId: '',
    jumpSceneId: ''
  }));

  await expect(page.locator('#hotspot-popup')).toHaveClass(/visible/);
  await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
  expect(await page.evaluate(() => hotspotFormSessionState.active && hotspotFormSessionState.editing)).toBe(true);
  await expect(page.locator('#scene-refresh-btn')).toBeDisabled();
  await page.locator('#hotspot-popup .popup-close-btn').click();
  await expect(page.locator('#scene-refresh-btn')).toBeEnabled();
});

for (const viewport of viewports) {
  test(`after screenshots ${viewport.name}`, async ({ page }) => {
    test.skip(process.env.UI_CAPTURE_PHASE !== 'after', 'Run with UI_CAPTURE_PHASE=after');
    const outputDir = path.join(artifactRoot, 'after', viewport.name);
    fs.mkdirSync(outputDir, { recursive: true });
    for (const theme of ['light', 'dark']) {
      for (const mode of ['public', 'internal', 'edit']) {
        for (const sceneType of ['360', '2D']) {
          await openHarness(page, viewport, { mode, sceneType });
          await page.evaluate((nextTheme) => applyTheme(nextTheme, true), theme);
          if (mode === 'edit') await activateEditing(page);
          await page.locator('#scene-list-toggle').click();
          const stem = `${theme}-${mode}-${sceneType.toLowerCase()}-open`;
          const layout = await collectLayout(page);
          fs.writeFileSync(path.join(outputDir, `${stem}.json`), `${JSON.stringify(layout, null, 2)}\n`);
          await page.screenshot({ path: path.join(outputDir, `${stem}.png`), fullPage: false });
        }
      }
    }
  });
}

for (const sceneType of ['2D', '360']) {
  test(`移動中は写真上の操作ボタンで保存しない ${sceneType}`, async ({ page }) => {
    await openHarness(page, { width: 1280, height: 720 }, { mode: 'edit', sceneType });
    await activateEditing(page);
    await page.evaluate(() => {
      const spot = { id: 'move', fileId: currentFileId, label: '移動', pitch: is2DMode ? 50 : 0, yaw: is2DMode ? 50 : 0 };
      if (is2DMode) render2DHotspots([spot]);
      else viewer.addHotSpot(createPannellumViewerConfig('', [spot]).hotSpots[0]);
    });
    await page.locator('.hs-marker').click({ button: 'right' });
    await page.locator('#hs-ctx-move-btn').click();
    const moves = () => page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'updateHotspot'));
    await page.locator('#scene-list-toggle').click();
    expect(await moves()).toHaveLength(0);
    await page.locator('#toolbar-theme-toggle').click();
    await page.locator('#edit-banner').click();
    expect(await moves()).toHaveLength(0);
    expect(await page.evaluate(() => hotspotMoveState.active)).toBe(true);
    await page.mouse.click(300, 280);
    expect(await moves()).toHaveLength(1);
  });

  test(`位置変更中はテーマとフォームの操作で下書き座標を変えない ${sceneType}`, async ({ page }) => {
    await openHarness(page, { width: 1280, height: 720 }, { mode: 'edit', sceneType });
    await openNewHotspotForm(page, sceneType);
    await page.locator('#input-label').fill('元の座標');
    await page.locator('#hs-change-position-btn').click();
    const before = await readDraftState(page);
    await page.locator('#toolbar-theme-toggle').hover();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect((await readDraftState(page)).coordinates).toEqual(before.coordinates);
    await page.locator('#toolbar-theme-toggle').click();
    await page.getByRole('button', { name: '調整を取消' }).click();
    expect((await readDraftState(page)).coordinates).toEqual(before.coordinates);
    expect((await readDraftState(page)).repositioning).toBe(false);
    await page.locator('#btn-save').click();
    await expect(page.locator('#hotspot-popup')).toBeHidden();
    const saved = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'saveHotspot').args[0]);
    expect(saved).toMatchObject(before.coordinates);
  });
}

test.describe('位置調整中', () => {
  test.use({ hasTouch: true });

  const coordinates = page => page.evaluate(() => editingHotspot
    ? { pitch: pendingPitch, yaw: pendingYaw } : hotspotDraftState.coordinates);
  const writes = page => page.evaluate(() => __HARNESS_CALLS__.filter(c =>
    c.method === 'saveHotspot' || c.method === 'updateHotspot'));

  async function startMarkerDrag(page) {
    const marker = await page.locator('.hs-marker-draft').boundingBox();
    await page.mouse.move(marker.x + marker.width / 2, marker.y + marker.height / 2);
    await page.mouse.down();
  }

  async function dragMarker(page, x, y) {
    await startMarkerDrag(page);
    await page.mouse.move(x, y, { steps: 5 });
    await page.mouse.up();
  }

  for (const sceneType of ['360', '2D']) {
    for (const existing of [false, true]) {
      test(`位置調整中だけマーカーをドラッグできる ${sceneType} ${existing ? '既存' : '新規'}`, async ({ page }) => {
        await openHarness(page, viewports[1], { mode: 'edit', sceneType });
        await activateEditing(page);
        if (existing) await (await addPanelSpots(page)).first().click();
        else await openNewHotspotForm(page, sceneType);
        await page.locator('#input-label').fill('位置と添付');
        const original = await coordinates(page);
        const adjust = page.locator('#hs-change-position-btn');
        const undo = page.getByRole('button', { name: '位置を戻す' });
        const redo = page.getByRole('button', { name: '位置をやり直す' });
        await expect(adjust).toBeVisible();
        await adjust.click();
        const view = () => page.evaluate(() => is2DMode ? null : [viewer.getYaw(), viewer.getPitch()]);
        const before = await view();
        await dragMarker(page, 512, 384);
        expect(await view()).toEqual(before);
        const moved = await coordinates(page);
        const area = await page.locator(sceneType === '360' ? '#panorama' : '#flat-map-img').boundingBox();
        const x = (512 - area.x) / area.width;
        const y = (384 - area.y) / area.height;
        expect(moved.yaw).toBeCloseTo(before ? before[0] + x * 360 - 180 : x * 100, 3);
        expect(moved.pitch).toBeCloseTo(before ? before[1] + 90 - y * 180 : y * 100, 3);
        await undo.press('Enter');
        expect(await coordinates(page)).toEqual(original);
        await expect(undo).toBeDisabled();
        await redo.click();
        expect(await coordinates(page)).toEqual(moved);
        await page.getByRole('button', { name: '調整を取消' }).click();
        const restored = await coordinates(page);
        expect(restored).toEqual(original);
        if (existing) await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
        const writeCalls = await writes(page);
        expect(writeCalls).toHaveLength(0);

        await adjust.click();
        await expect(undo).toBeDisabled();
        await expect(redo).toBeDisabled();
        await dragMarker(page, 430, 420);
        await undo.click();
        await dragMarker(page, 512, 384);
        await expect(redo).toBeDisabled();
        await page.getByRole('button', { name: '調整を完了' }).click();
        await expect(page.locator('.hs-marker-draft')).toHaveCSS('pointer-events', 'none');
        await page.locator('#btn-save').click();
        await expect(page.locator('#hotspot-popup')).toBeHidden();
        const saved = await writes(page);
        expect(saved).toHaveLength(1);
        expect(saved[0].method).toBe(existing ? 'updateHotspot' : 'saveHotspot');
        expect(saved[0].args[0]).toMatchObject({ ...moved, label: '位置と添付' });
        if (existing) expect(saved[0].args[0]).toMatchObject({ photoId: 'a.jpg', audioId: 'a.mp3' });
        await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
      });
    }

    test(`背景ドラッグ、タッチ中断とEscで誤保存しない ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[2], { mode: 'edit', sceneType });
      await openNewHotspotForm(page, sceneType);
      const original = await coordinates(page);
      const adjust = page.locator('#hs-change-position-btn');
      await adjust.click();
      const bar = page.locator('#hs-adjust-bar');
      await expect(page.locator('#hotspot-popup')).toHaveCSS('backdrop-filter', /blur/);
      await expect(bar.getByText(/ドラッグ/)).toBeVisible();
      await expect(bar).toBeInViewport({ ratio: 1 });
      expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.mouse.move(240, 430);
      await page.mouse.down();
      await page.mouse.move(268, 445, { steps: 4 });
      await page.mouse.up();
      expect(await coordinates(page)).toEqual(original);
      if (sceneType === '360') expect(await page.evaluate(() => viewer.getYaw())).not.toBe(0);
      else {
        await dragMarker(page, 200, 160);
        expect(await coordinates(page)).toEqual(original);
      }
      const client = await page.context().newCDPSession(page);
      const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
      for (const end of ['touchCancel', 'touchEnd']) {
        const marker = await page.locator('.hs-marker-draft').boundingBox();
        await touch('touchStart', { x: marker.x + 11, y: marker.y + 11 });
        await touch('touchMove', { x: 225, y: 415 });
        await expect.poll(() => coordinates(page)).not.toEqual(original);
        await touch(end);
        if (end === 'touchCancel') {
          await expect(adjust).toBeVisible();
          expect(await coordinates(page)).toEqual(original);
          await adjust.click();
        } else {
          await expect(page.getByRole('button', { name: '位置を戻す' })).toBeEnabled();
          await page.keyboard.press('Escape');
        }
      }
      expect(await coordinates(page)).toEqual(original);
      await expect(adjust).toBeFocused();
      await page.locator('#hs-back-btn').click();
      expect(await writes(page)).toHaveLength(0);
    });

    test(`移動メニューと編集で保存失敗後も元の位置と添付を保持する ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await activateEditing(page);
      const source = (await addPanelSpots(page)).first();
      const rect = await source.boundingBox();
      await page.evaluate(() => { __HARNESS_BEHAVIOR__.updateHotspot = { queue: ['error', 'failure'] }; });
      await source.click({ button: 'right' });
      await page.locator('#hs-ctx-move-btn').click();
      await page.mouse.click(510, 370);
      await expect.poll(() => page.evaluate(() => hotspotMoveState.active)).toBe(false);
      expect(await source.boundingBox()).toEqual(rect);
      expect((await writes(page))[0].args[0]).toMatchObject({ photoId: 'a.jpg', audioId: 'a.mp3' });
      await source.click();
      const original = await coordinates(page);
      await page.locator('#input-desc').fill('変更中の本文');
      await chooseHotspotPhoto(page, { name: 'pending.png' });
      await page.evaluate(() => { window.pendingPhoto = hotspotPhotoUploadState.blob; });
      await expect(page.locator('#hs-change-position-btn')).toBeVisible();
      await page.locator('#hs-change-position-btn').click();
      await page.setViewportSize({ width: 320, height: 720 });
      await expect(page.locator('#hs-adjust-bar')).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: '調整を完了' })).toBeInViewport({ ratio: 1 });
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.mouse.click(512, 384);
      const moved = await coordinates(page);
      expect(moved).not.toEqual(original);
      await page.locator('#btn-save').click();
      await expect(page.locator('#btn-save')).toBeEnabled();
      expect(await writes(page)).toHaveLength(2);
      expect(await source.boundingBox()).toEqual(rect);
      expect(await page.evaluate(() => ({
        pitch: editingHotspot.pitch, yaw: editingHotspot.yaw, photo: editingHotspot.photoId,
        audio: editingHotspot.audioId, pending: hotspotPhotoUploadState.blob === pendingPhoto
      }))).toEqual({ ...original, photo: 'a.jpg', audio: 'a.mp3', pending: true });
      await expect(page.locator('#input-desc')).toHaveValue('変更中の本文');
      expect(await coordinates(page)).toEqual(moved);
      await page.locator('#hs-change-position-btn').click();
      await page.getByRole('button', { name: '位置を戻す' }).click();
      expect(await coordinates(page)).toEqual(original);
      await page.keyboard.press('Escape');
      await page.locator('#hs-back-btn').click();
      await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
      expect(await source.boundingBox()).toEqual(rect);
    });

    test(`再調整の取消で分岐前の位置と戻す・やり直すを復元する ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await openNewHotspotForm(page, sceneType);
      await page.locator('#input-label').fill('保存まで位置を保持');
      const original = await coordinates(page);
      const adjust = page.locator('#hs-change-position-btn');
      const undo = page.locator('#hs-position-undo');
      const redo = page.locator('#hs-position-redo');
      await adjust.click();
      await dragMarker(page, 490, 320);
      const first = await coordinates(page);
      await dragMarker(page, 590, 420);
      const second = await coordinates(page);
      await undo.click();
      await page.getByRole('button', { name: '調整を完了' }).click();
      await adjust.click();
      await dragMarker(page, 640, 380);
      await expect(redo).toBeDisabled();
      await page.locator('#hs-position-cancel').click();
      expect(await coordinates(page)).toEqual(first);
      await adjust.click();
      expect(await undo.isEnabled()).toBe(true);
      expect(await redo.isEnabled()).toBe(true);
      await undo.click();
      expect(await coordinates(page)).toEqual(original);
      await page.keyboard.press('Escape');
      expect(await coordinates(page)).toEqual(first);
      await adjust.click();
      await redo.click();
      expect(await coordinates(page)).toEqual(second);
      await page.getByRole('button', { name: '調整を完了' }).click();
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      expect(await writes(page)).toHaveLength(1);
      expect(await page.evaluate(() => hotspotPositionHistory)).toEqual([]);
    });

    test(`既存の元位置で完了すると仮マーカーだけを除き履歴を残す ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await activateEditing(page);
      await (await addPanelSpots(page)).first().click();
      const adjust = page.locator('#hs-change-position-btn');
      await adjust.click();
      await dragMarker(page, 530, 400);
      const moved = await coordinates(page);
      await page.locator('#hs-position-undo').click();
      await page.getByRole('button', { name: '調整を完了' }).click();
      expect(await page.locator('.hs-marker-draft').count()).toBe(0);
      await adjust.click();
      await page.locator('#hs-position-redo').click();
      expect(await coordinates(page)).toEqual(moved);
      await page.keyboard.press('Escape');
      await adjust.click();
      await expect(page.locator('#hs-position-redo')).toBeEnabled();
      await page.keyboard.press('Escape');
      await page.locator('#hs-back-btn').click();
      expect(await page.evaluate(() => hotspotPositionHistory)).toEqual([]);
      expect(await writes(page)).toHaveLength(0);
    });

    for (const interrupt of ['blur', 'lostpointercapture', 'touchCancel']) {
      test(`ドラッグ中断後も確定位置を戻して完了できる ${interrupt} ${sceneType}`, async ({ page }) => {
        await openHarness(page, viewports[1], { mode: 'edit', sceneType });
        await openNewHotspotForm(page, sceneType);
        const original = await coordinates(page);
        await page.locator('#hs-change-position-btn').click();
        await dragMarker(page, 480, 350);
        const moved = await coordinates(page);
        if (interrupt === 'touchCancel') {
          const client = await page.context().newCDPSession(page);
          await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 380 }] });
          await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        } else if (interrupt === 'blur') {
          await page.mouse.move(300, 380);
          await page.mouse.down();
          await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        } else {
          await startMarkerDrag(page);
          await page.mouse.move(610, 420);
          await expect.poll(() => coordinates(page)).not.toEqual(moved);
          await page.evaluate(() => document.body.releasePointerCapture(hotspotDraftState.pointerDown.pointerId));
          await page.mouse.move(611, 421);
        }
        expect(await page.evaluate(() => hotspotDraftState.pointerDown)).toBeNull();
        if (interrupt !== 'touchCancel') await page.mouse.up();
        expect(await coordinates(page)).toEqual(moved);
        await expect(page.locator('#hs-position-undo')).toBeEnabled();
        await page.locator('#hs-position-undo').click();
        expect(await coordinates(page)).toEqual(original);
        await page.getByRole('button', { name: '調整を完了' }).click();
        await expect(page.locator('#hs-form')).toBeVisible();
        expect(await writes(page)).toHaveLength(0);
      });
    }

    test(`隣のマーカーのタッチ領域へ一気にドロップできる ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await activateEditing(page);
      const markers = await addPanelSpots(page);
      await markers.first().click();
      await page.locator('#hs-change-position-btn').click();
      const other = await markers.nth(1).boundingBox();
      const x = Math.round(other.x + other.width / 2 + 14);
      const y = Math.round(other.y + other.height / 2);
      const area = await page.locator(sceneType === '360' ? '#panorama' : '#flat-map-img').boundingBox();
      await startMarkerDrag(page);
      await page.mouse.move(x, y);
      await page.mouse.up();
      const moved = await coordinates(page);
      const u = (x - area.x) / area.width;
      const v = (y - area.y) / area.height;
      expect(moved.yaw).toBeCloseTo(sceneType === '360' ? 360 * u - 180 : 100 * u, 3);
      expect(moved.pitch).toBeCloseTo(sceneType === '360' ? 90 - 180 * v : 100 * v, 3);
      await expect(page.locator('#hs-position-undo')).toBeEnabled();
      expect(await writes(page)).toHaveLength(0);
    });

    test(`新規の移動先を選ぶと仮マーカーの外観がすぐ変わり位置履歴を保つ ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await openNewHotspotForm(page, sceneType);
      const original = await coordinates(page);
      await page.locator('#hs-change-position-btn').click();
      await page.mouse.click(450, 400);
      await page.locator('#hs-type-back-btn').click();
      await page.locator('#hs-jump-type').click();
      expect(await page.locator('.hs-marker-draft.hs-marker-jump').count()).toBe(1);
      await page.locator('#hs-type-back-btn').click();
      await page.locator('.hs-type-btn').first().click();
      await expect(page.locator('.hs-marker-draft')).not.toHaveClass(/hs-marker-jump/);
      await page.locator('#hs-change-position-btn').click();
      await page.locator('#hs-position-undo').click();
      expect(await coordinates(page)).toEqual(original);
    });
  }
});

// Hold the actual harness response until the next action for the first save only.
async function holdNextHotspotSave(page) {
  await page.evaluate(() => {
    const send = runEditRequest;
    const held = new Promise(resolve => { window.releaseSave = resolve; });
    runEditRequest = (...args) => {
      runEditRequest = send;
      return send(...args).finally(() => held);
    };
  });
}

for (const sceneType of ['360', '2D']) {
  for (const editing of [false, true]) {
    test(`閉じたフォームの保存成功で次の${editing ? '既存位置調整' : '新規下書き'}を消さない ${sceneType}`, async ({ page }) => {
      await openHarness(page, viewports[1], { mode: 'edit', sceneType });
      await activateEditing(page);
      const marker = editing && (await addPanelSpots(page)).nth(1);
      await openNewHotspotFormDirect(page);
      await page.locator('#input-label').fill('先の保存');
      await holdNextHotspotSave(page);
      await page.locator('#btn-save').click();
      await page.locator('#hs-back-btn').click();
      if (editing) await marker.click();
      else await openNewHotspotFormDirect(page, 10);
      await page.locator('#input-label').fill('次の保存');
      if (editing) await page.locator('#hs-change-position-btn').click();
      const draft = await readDraftState(page);
      expect(draft.active).toBe(true);
      await page.evaluate(() => window.releaseSave());
      await expect(page.locator('#toast-msg')).toContainText('保存しました');
      expect(await readDraftState(page)).toEqual(draft);
      await expect(page.locator('.hs-marker-draft')).toHaveCount(1);
      if (!editing) await page.locator('#hs-change-position-btn').click();
      await page.locator('#hs-position-cancel').click();
      await page.locator('#btn-save').click();
      await expect(page.locator('#hotspot-popup')).toBeHidden();
      const writes = await page.evaluate(() => __HARNESS_CALLS__.filter(c => ['saveHotspot', 'updateHotspot'].includes(c.method)));
      expect(writes.map(c => c.method)).toEqual(['saveHotspot', editing ? 'updateHotspot' : 'saveHotspot']);
      expect(writes[1].args[0]).toMatchObject({ label: '次の保存', ...draft.coordinates });
    });
  }
}

for (const [method, message, notice] of [
  ['saveHotspot', 'network failure', '通信エラー'],
  ['updateHotspot', '編集権限がありません', '編集権限']
]) {
  test(`閉じたフォームの失敗通知では入力を保持したと表示しない ${method}`, async ({ page }) => {
    await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
    await activateEditing(page);
    if (method === 'updateHotspot') await (await addPanelSpots(page)).nth(1).click();
    else await openNewHotspotFormDirect(page);
    await page.locator('#input-label').fill('保存待ち');
    await page.evaluate(({ method, message }) => {
      __HARNESS_BEHAVIOR__[method] = { outcome: 'failure', message };
    }, { method, message });
    await holdNextHotspotSave(page);
    await page.locator('#btn-save').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#hotspot-popup')).toBeHidden();
    if (method === 'updateHotspot') await openNewHotspotFormDirect(page, 5);
    await page.evaluate(() => window.releaseSave());
    const toast = page.locator('#toast-msg');
    await expect(toast).toContainText(notice);
    expect(await toast.textContent()).not.toContain('入力内容は保持');
    if (method === 'saveHotspot') {
      await openNewHotspotFormDirect(page, 5);
      await page.locator('#input-label').fill('再入力');
      await page.locator('#btn-save').click();
      await expect(toast).toContainText('入力内容は保持');
      await expect(page.locator('#input-label')).toHaveValue('再入力');
    }
  });
}

test('日本語変換中のEscapeは入力と添付を保ち、変換終了後のEscapeで閉じる', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotFormDirect(page);
  await page.locator('#input-desc').fill('入力済みの説明');
  await chooseHotspotPhoto(page);
  const label = page.locator('#input-label');
  await label.focus();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: 'こうしゃ', selectionStart: 4, selectionEnd: 4 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#hotspot-popup')).toBeVisible();
  await expect(page.locator('#input-desc')).toHaveValue('入力済みの説明');
  expect(await page.evaluate(() => !!hotspotPhotoUploadState.blob)).toBe(true);
  await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
  await label.dispatchEvent('keydown', { key: 'Escape', keyCode: 229, isComposing: false, bubbles: true });
  await expect(page.locator('#hotspot-popup')).toBeVisible();
  expect(await page.evaluate(() => !!hotspotPhotoUploadState.blob)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#hotspot-popup')).toBeHidden();
});

test('新規の種類を移動から解説に戻すと題名と添付を復元し、移動の保存データには含めない', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await openNewHotspotFormDirect(page);
  await page.locator('#input-label').fill('礼拝堂');
  await page.locator('#input-desc').fill('解説文');
  await chooseHotspotPhoto(page);
  await page.locator('#hs-type-back-btn').click();
  await page.locator('#hs-jump-type').click();
  await page.locator('#hs-type-back-btn').click();
  await page.locator('.hs-type-btn').first().click();
  await expect(page.locator('#input-label')).toHaveValue('礼拝堂');
  await expect(page.locator('#input-desc')).toHaveValue('解説文');
  expect(await page.evaluate(() => !!hotspotPhotoUploadState.blob)).toBe(true);
  await page.locator('#hs-type-back-btn').click();
  await page.locator('#hs-jump-type').click();
  const [jumpSceneId] = await page.locator('#input-jump-scene').selectOption({ index: 1 });
  await page.locator('#btn-save').click();
  await expect(page.locator('#hotspot-popup')).toBeHidden();
  const data = await page.evaluate(() => __HARNESS_CALLS__.find(c => c.method === 'saveHotspot').args[0]);
  expect(data).toMatchObject({ jumpSceneId, label: '', description: '', photoId: '' });
  expect(data).not.toHaveProperty('photoUpload');
});

test('位置調整バーの余白を保ち、案内は1行、4ボタンは均等幅にする', async ({ page }) => {
  await openHarness(page, viewports[2], { mode: 'edit', sceneType: '360' });
  await openNewHotspotFormDirect(page);
  await page.locator('#hs-change-position-btn').click();
  const popup = page.locator('#hotspot-popup');
  await expect(popup).toHaveCSS('backdrop-filter', /blur/);
  for (const [width, height] of [[320, 640], [360, 800], [390, 844], [641, 360], [800, 360], [1360, 810]]) {
    await page.setViewportSize({ width, height });
    await expect(popup).toBeInViewport({ ratio: 1 });
    const layout = await popup.evaluate(el => {
      const box = el.getBoundingClientRect();
      const [hint, ...buttons] = el.querySelector('#hs-adjust-bar').children;
      const line = hint.getBoundingClientRect();
      const rects = buttons.map(button => button.getBoundingClientRect());
      const text = document.createRange();
      text.selectNodeContents(hint);
      const label = text.getBoundingClientRect();
      return {
        width: box.width, height: box.height, margin: Math.min(box.left, innerWidth - box.right),
        font: parseFloat(getComputedStyle(hint).fontSize),
        top: line.top - box.top, side: Math.min(label.left - box.left, box.right - label.right),
        rowGap: rects[0].top - line.bottom, inlineGap: rects[0].left - label.right,
        edge: Math.min(rects[0].left - box.left, box.right - rects[3].right),
        gap: Math.min(...rects.slice(1).map((r, i) => r.left - rects[i].right)),
        widths: rects.map(r => r.width), minHeight: Math.min(...rects.map(r => r.height)),
        oneLine: text.getClientRects().length === 1 && hint.scrollWidth <= hint.clientWidth
      };
    });
    const atWidth = expect.configure({ message: width + 'px' });
    atWidth(layout.oneLine).toBe(true);
    atWidth(Math.max(...layout.widths) - Math.min(...layout.widths)).toBeLessThan(1);
    atWidth(Math.min(layout.minHeight, ...layout.widths)).toBeGreaterThanOrEqual(44);
    atWidth(Math.min(layout.gap, layout.edge, layout.top)).toBeGreaterThanOrEqual(8);
    atWidth(layout.font).toBeGreaterThanOrEqual(13);
    if (width <= 390) {
      atWidth(layout.width).toBeGreaterThanOrEqual(Math.min(350, width - 26));
      atWidth(layout.width).toBeLessThanOrEqual(360);
      atWidth(layout.margin).toBeGreaterThanOrEqual(12);
      atWidth(layout.edge).toBeLessThanOrEqual(16);
      atWidth(layout.side).toBeGreaterThanOrEqual(10);
      atWidth(layout.rowGap).toBeGreaterThanOrEqual(8);
    } else {
      atWidth(layout.inlineGap).toBeGreaterThanOrEqual(8);
      atWidth(layout.height).toBeLessThan(90);
    }
  }
});

test('位置調整バーの4アイコンに操作名とツールチップがあり、完了は青地に白のチェック', async ({ page }) => {
  await openHarness(page, viewports[3], { mode: 'edit', sceneType: '2D' });
  await openNewHotspotFormDirect(page);
  await page.locator('#hs-change-position-btn').click();
  const actions = page.locator('#hs-adjust-bar button');
  const names = ['位置を戻す', '位置をやり直す', '調整を取消', '調整を完了'];
  await expect(actions).toHaveText(['', '', '', '']);
  for (const [i, name] of names.entries()) {
    const button = actions.nth(i);
    await expect(button).toHaveAccessibleName(name);
    await expect(button).toHaveAttribute('title', name);
    const icon = button.locator('svg[aria-hidden="true"]');
    await expect(icon.locator('path')).toBeVisible();
    await expect(icon).toHaveCSS('width', /^(20|21|22)px$/);
    await expect(icon).toHaveCSS('height', /^(20|21|22)px$/);
    await expect(icon).toHaveCSS('stroke-width', /^2(\.\d)?px$/);
  }
  for (const theme of ['light', 'dark']) {
    await page.evaluate(value => applyTheme(value, true), theme);
    await expect(actions.last().locator('svg')).toHaveCSS('stroke', 'rgb(255, 255, 255)');
    const [r, g, b] = parseRgb(await actions.last().evaluate(el => getComputedStyle(el).backgroundColor));
    expect(b).toBeGreaterThan(Math.max(r, g));
  }
});

async function expectPopupIcon(button, name) {
  await expect(button).toHaveAccessibleName(name);
  await expect(button).toHaveAttribute('title', name);
  await expect(button).toHaveText('');
  const icon = button.locator('svg');
  await expect(icon).toBeVisible();
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
  await expect(icon).toHaveCSS('stroke-linecap', 'round');
  await expect(icon).toHaveCSS('stroke-width', '2px');
  // Settings and properties scale up when opening. Wait until they reach their interactive size.
  await expect.poll(async () => {
    const { width, height } = await button.boundingBox();
    return Math.min(width, height);
  }).toBeGreaterThanOrEqual(44);
  const glyph = await icon.boundingBox();
  expect(Math.min(glyph.width, glyph.height)).toBeGreaterThanOrEqual(20);
  expect(Math.max(glyph.width, glyph.height)).toBeLessThanOrEqual(22);
}

async function expectSaveIcon(button, name) {
  await expectPopupIcon(button, name);
  await expect(button.locator('svg')).toHaveCSS('stroke', 'rgb(255, 255, 255)');
  const [red, , blue] = parseRgb(await button.evaluate(el => getComputedStyle(el).backgroundColor));
  expect(blue - red).toBeGreaterThanOrEqual(40);
}

for (const editing of [false, true]) {
  const action = editing ? '更新' : '保存';
  test(`編集パネルのアイコンと${action}中の表示が失敗後も操作に合う`, async ({ page }) => {
    await openHarness(page, editing ? viewports[1] : { width: 320, height: 568 }, { mode: 'edit', sceneType: '360' });
    await activateEditing(page);
    await page.evaluate(dark => applyTheme(dark ? 'dark' : 'light', true), editing);
    if (editing) await (await addPanelSpots(page)).nth(1).click();
    else {
      await openNewHotspotFormDirect(page);
      const back = page.locator('#hs-type-back-btn');
      await expectPopupIcon(back, '種類へ戻る');
      await back.click();
      await expectPopupIcon(page.locator('#hs-type-footer button'), 'キャンセル');
      await page.locator('.hs-type-btn').first().click();
    }
    const adjust = page.locator('#hs-change-position-btn');
    await expectPopupIcon(adjust, '位置を調整');
    await expect(adjust).toBeInViewport({ ratio: 1 });
    const footer = page.locator('#hs-form-footer');
    const buttons = footer.locator('button:visible');
    const labels = ['位置を調整', 'キャンセル', action + 'する'];
    if (!editing) labels.unshift('種類へ戻る');
    expect(await buttons.evaluateAll(items => items.map(b => b.title))).toEqual(labels);
    const row = await footer.boundingBox();
    expect((await buttons.first().boundingBox()).x).toBe(row.x);
    const position = await adjust.boundingBox();
    expect(position.x + position.width).toBeLessThan(row.x + row.width / 2);
    const cancel = await page.locator('#hs-back-btn').boundingBox();
    expect(cancel.x).toBeGreaterThan(row.x + row.width / 2);
    await adjust.click();
    await page.locator('#hs-position-cancel').click();
    await expect(adjust).toBeFocused();
    await expect(page.locator('#hs-position-status')).toContainText('取り消しました');
    expect(await footer.boundingBox()).toEqual(row);
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      expect(box.y + box.height / 2).toBe(row.y + row.height / 2);
    }
    await expectPopupIcon(page.locator('#hs-back-btn'), 'キャンセル');
    const save = page.locator('#btn-save');
    await expectSaveIcon(save, action + 'する');
    await page.locator('#input-label').fill('保存待ち');
    await page.evaluate(method => { __HARNESS_BEHAVIOR__[method] = 'error'; }, editing ? 'updateHotspot' : 'saveHotspot');
    await holdNextHotspotSave(page);
    await save.click();
    await expect(save).toBeDisabled();
    await expect(save).toHaveAccessibleName(action + '中…');
    await expect(save).toHaveAttribute('title', action + '中…');
    await expect(save.locator('.spinner')).toBeVisible();
    await expect(save.locator('svg')).toBeHidden();
    await page.evaluate(() => window.releaseSave());
    await expect(save).toBeEnabled();
    await expect(save.locator('.spinner')).toBeHidden();
    await expectPopupIcon(save, action + 'する');
  });
}

test('シーン設定とプロパティのアイコンで保存・取消・閉じる操作ができる', async ({ page }) => {
  await openHarness(page, viewports[1], { mode: 'edit', sceneType: '360' });
  await activateEditing(page);
  await page.evaluate(() => openSceneSettingsModal(allImages.find(img => img.id === currentFileId)));
  const save = page.locator('#scene-settings-save-btn');
  const cancel = page.locator('.scene-settings-buttons .btn-cancel');
  await expect(save).toBeEnabled();
  await expectPopupIcon(cancel, 'キャンセル');
  await expectSaveIcon(save, '保存');
  expect(await save.evaluate(button => {
    __HARNESS_BEHAVIOR__.updateSceneSettings = 'error';
    button.click();
    return [button.disabled, button.title, button.getAttribute('aria-label'), !!button.querySelector('.spinner')?.offsetWidth];
  })).toEqual([true, '保存中…', '保存中…', true]);
  await expect(page.locator('#scene-settings-error')).toContainText('保存に失敗');
  await expectPopupIcon(save, '保存');
  await cancel.click();
  await expect(page.locator('#scene-settings-dialog')).toBeHidden();
  await page.evaluate(() => renderSceneProperties({ name: '原本.jpg' }));
  const close = page.locator('#scene-properties-dialog .popup-buttons button');
  await expectPopupIcon(close, '閉じる');
  await close.click();
  await expect(page.locator('#scene-properties-dialog')).toBeHidden();
});

for (const [width, height] of [[844, 390], [568, 320]]) {
  test(`横向きの写真のプロパティは一覧だけをスクロールでき上下どちらでも閉じられる ${width}×${height}`, async ({ page }) => {
    await openHarness(page, { width, height }, { mode: 'edit', sceneType: '360' });
    const open = () => page.evaluate(() => renderSceneProperties({
      name: '原本.jpg', url: 'https://drive.google.com/file/d/original/view'
    }));
    const dialog = page.locator('#scene-properties-dialog');
    const list = dialog.locator('#scene-properties-content');
    const top = dialog.locator('.popup-close-btn');
    const bottom = dialog.getByRole('button', { name: '閉じる' });
    await open();
    await expectPopupIcon(bottom, '閉じる');
    await expect(top).toBeInViewport({ ratio: 1 });
    await expect(bottom).toBeInViewport({ ratio: 1 });
    await expect(list.getByText('原本.jpg')).toBeInViewport({ ratio: 1 });
    await list.hover();
    await page.mouse.wheel(0, 900);
    // The last row's link is subject to subpixel rounding at the scroll limit.
    await expect(list.getByRole('link')).toBeInViewport({ ratio: 0.99 });
    await expect(list.getByText('原本.jpg')).not.toBeInViewport();
    await expect(top).toBeInViewport({ ratio: 1 });
    await expect(bottom).toBeInViewport({ ratio: 1 });
    await bottom.click();
    await expect(dialog).toBeHidden();
    await open();
    await top.click();
    await expect(dialog).toBeHidden();
  });
}
