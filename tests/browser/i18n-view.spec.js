const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
const { createWavBuffer } = require('../helpers/create-wav-fixture');

let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

async function open(page, query) {
  await page.goto('/?pack=ja&delivery=direct&imageDelay=10&' + query);
  await expect(page.locator('#loading')).toBeHidden();
}

async function roundTrip(page, check) {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  for (const lang of ['en', 'ja', 'en']) {
    await page.evaluate(code => I18n.setLanguage(code), lang);
    await check(lang === 'ja');
  }
  expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
}

test('folder navigation keeps scene order, selection, panorama and date locale independent', async ({ page }) => {
  await open(page, 'mode=public&quality=high');
  await page.locator('#scene-list-toggle').click();
  await page.evaluate(() => {
    viewer.setYaw(41);
    viewer.setPitch(-12);
    viewer.setHfov(79);
  });
  await roundTrip(page, async ja => {
    await expect(page.locator('#scene-next')).toHaveAccessibleName(ja ? '次の写真' : 'Next photo');
    await expect(page.locator('#scene-prev')).toHaveAccessibleName(ja ? '前の写真' : 'Previous photo');
    await expect(page.locator('#scene-sidebar')).toHaveAccessibleName(ja ? '写真一覧' : 'Photo list');
    await expect(page.locator('#quality-toggle-label')).toHaveText(ja ? '高画質' : 'High quality');
    await expect(page.locator('.scene-item-name')).toHaveText(['中庭パノラマ', '避難経路図']);
    await expect(page.locator('.scene-item.active .scene-item-name')).toHaveText('中庭パノラマ');
    expect(await page.evaluate(() => [currentFileId, viewer.getYaw(), viewer.getPitch(), viewer.getHfov(),
      __HARNESS_VIEWER_CREATIONS__.length, formatDateTime('2026-01-24T12:34:56')]))
      .toEqual(['fixture-scene-360', 41, -12, 79, 1, ja ? '2026/1/24 12:34:56' : '1/24/2026, 12:34:56 PM']);
  });
  await page.locator('#scene-next').click();
  await expect(page.locator('#flat-map-img')).toBeVisible();
  await expect(page.locator('#scene-place')).toHaveText('避難経路図');
});

test('single image controls and panorama strings use the selected language', async ({ page }) => {
  await open(page, 'mode=internal&storageMode=single');
  await page.locator('#toolbar-theme-toggle').click();
  await roundTrip(page, async ja => {
    await expect(page.locator('#mode-badge')).toHaveAttribute('aria-label', ja ? '閲覧中' : 'Viewing');
    await expect(page.locator('#mode-label')).toHaveText(ja ? '閲覧中' : 'Viewing');
    await expect(page.locator('#toolbar-theme-toggle')).toHaveAttribute('title',
      ja ? 'ライトテーマに切り替える' : 'Switch to light theme');
    await expect(page.locator('#fullscreen-btn')).toHaveAccessibleName(ja ? '全画面表示' : 'Full screen');
    const strings = await page.evaluate(() => createPannellumViewerConfig('private-path', [], 12).strings);
    expect(strings.loadingLabel).toBe(ja ? '読み込み中…' : 'Loading…');
    expect(strings.fileAccessError).not.toMatch(/%s|private-path/);
    expect(await page.evaluate(() => __HARNESS_VIEWER_CREATIONS__.length)).toBe(1);
  });
});

test('read-only and rejected edit entries explain how to sign in without exposing edit controls', async ({ page }) => {
  for (const [query, notice] of [['', '#view-only-notice'], ['mode=edit&role=viewer', '#edit-access-warning']]) {
    await open(page, query);
    await expect(page.locator(notice)).toBeVisible();
    await roundTrip(page, async ja => {
      await expect(page.locator(notice)).toContainText(ja ? '閲覧専用' : 'View only');
      await expect(page.locator(notice)).toContainText('/exec?mode=edit');
      await expect(page.locator('#mode-toggle')).toBeHidden();
    });
  }
});

test('2D jump tooltip and quiz keep the map and the authored answer open', async ({ page }) => {
  await open(page, 'mode=public&sceneType=2D');
  await page.evaluate(() => {
    window.originalMap = document.getElementById('flat-map-img');
    render2DHotspots([
      { id: 'jump', jumpSceneId: 'fixture-scene-360', yaw: 22, pitch: 52 },
      { id: 'named', jumpSceneId: 'fixture-scene-360', label: '出口 $& {name}', yaw: 83, pitch: 30 },
      { id: 'quiz', label: 'view.next', description: '日本語の問題|<答え> $& {name}', markerIcon: 'quiz', yaw: 60, pitch: 50 }
    ]);
  });
  await page.locator('[data-hotspot-id="jump"]').focus();
  await expect(page.getByRole('tooltip')).toHaveText('Go to 体育館パノラマ');
  await page.locator('[data-hotspot-id="named"]').focus();
  await roundTrip(page, async ja => {
    await expect(page.locator('[data-hotspot-id="named"]')).toHaveAccessibleName(ja ? '出口 $& {name}を開く' : 'Open 出口 $& {name}');
    await expect(page.locator('[data-hotspot-id="jump"]')).toHaveAccessibleName(ja ? '体育館パノラマを開く' : 'Open 体育館パノラマ');
    await expect(page.getByRole('tooltip')).toHaveText(ja ? '体育館パノラマ へ' : 'Go to 体育館パノラマ');
    await expect(page.locator('[data-hotspot-id="quiz"]')).toHaveAccessibleName(ja ? 'view.nextを開く' : 'Open view.next');
  });
  await page.locator('[data-hotspot-id="quiz"]').click();
  await page.locator('#quiz-flip-button').click();
  await roundTrip(page, async ja => {
    await expect(page.locator('#quiz-flip-button')).toHaveText(ja ? '問題に戻る' : 'Back to question');
    await expect(page.locator('#quiz-flip-button')).toBeFocused();
    await expect(page.locator('#quiz-card')).toHaveClass(/is-flipped/);
    await expect(page.locator('#quiz-card-title')).toHaveText('view.next');
    await expect(page.locator('#quiz-card-answer')).toHaveText('<答え> $& {name}');
    expect(await page.evaluate(() => originalMap === document.getElementById('flat-map-img'))).toBe(true);
  });
  await page.locator('#quiz-flip-button').click();
  await expect(page.locator('#quiz-card-question')).toHaveText('日本語の問題');
});

test('information, audio playback and photo zoom survive language changes', async ({ page }) => {
  await open(page, 'mode=public');
  const wav = createWavBuffer({ silent: true, duration: 15 });
  await page.evaluate(dataUri => {
    __HARNESS_BEHAVIOR__.getHotspotAudioData = { response: { success: true, dataUri } };
    onMarkerClick(null, { id: 'media', label: '花 $&', description: '作者の解説', audioId: 'sound', photoId: 'photo',
      linkUrl: 'https://example.org/' });
  }, 'data:audio/wav;base64,' + wav.toString('base64'));
  const audio = page.locator('#popup-audio-area audio');
  await expect(audio).toHaveAttribute('aria-disabled', 'false');
  await audio.evaluate(async el => {
    window.playingAudio = el;
    el.muted = true;
    await el.play();
    el.currentTime = 1;
  });
  await roundTrip(page, async ja => {
    await expect(audio).toHaveAccessibleName(ja ? '花 $&の音声' : 'Audio for 花 $&');
    await expect(page.locator('.info-popup-body')).toHaveText('作者の解説');
    await expect(page.locator('.info-popup a')).toHaveText(ja ? 'リンクを開く' : 'Open link');
    await expect(page.locator('.info-popup-photo')).toHaveAttribute('alt', ja ? '花 $&の写真' : 'Photo of 花 $&');
    expect(await audio.evaluate(el => el === playingAudio && !el.paused && el.currentTime >= 1)).toBe(true);
  });
  await page.locator('.info-popup-photo-button').click();
  await page.locator('#photo-lightbox-zoom-in').click();
  const image = page.locator('#photo-lightbox-image');
  const zoom = await image.evaluate(el => el.style.transform);
  await roundTrip(page, async ja => {
    await expect(image).toHaveAttribute('alt', ja ? '花 $&の拡大写真' : 'Enlarged photo of 花 $&');
    await expect(page.locator('#photo-lightbox-reset')).toHaveText(ja ? '初期' : 'Reset');
    expect(await image.evaluate(el => el.style.transform)).toBe(zoom);
  });
  expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => /^getHotspot/.test(c.method)).length)).toBe(2);
});

test('share URL, iframe and QR preserve the selected view, output and matrix', async ({ page }) => {
  await open(page, 'mode=edit');
  await page.evaluate(() => { viewer.setYaw(38); viewer.setPitch(12); });
  await page.locator('#embed-btn').click();
  await page.locator('label:has(input[value="view"])').click();
  for (const format of ['url', 'iframe', 'qr']) {
    await page.locator('label:has(input[name="share-format"][value="' + format + '"])').click();
    const output = page.locator('#share-output');
    const original = await output.inputValue();
    expect(original).toContain('yaw=38');
    expect(original).not.toMatch(/pack=|language=|editKey=/);
    if (format === 'iframe') expect(original).toContain('<iframe');
    const matrix = page.locator('#share-qr-code svg path');
    const path = format === 'qr' && await matrix.getAttribute('d');
    await roundTrip(page, async ja => {
      await expect(page.locator('#embed-modal')).toHaveAccessibleName(ja ? '共有' : 'Share');
      await expect(output).toHaveValue(original);
      await expect(page.locator('input[value="view"]')).toBeChecked();
      if (format === 'qr') {
        await expect(page.locator('#share-qr-code svg')).toHaveAccessibleName(ja ? '閲覧用リンクのQRコード' : 'QR code for the viewing link');
        await expect(matrix).toHaveAttribute('d', path);
      }
    });
  }
});

test('direct image failure keeps a working localized compatibility retry', async ({ page }) => {
  await page.goto('/?mode=public&delivery=direct&viewerOutcome=failed&pack=ja');
  const retry = page.locator('.compatible-retry-button');
  await expect(retry).toBeVisible();
  await roundTrip(page, async ja => {
    await expect(retry).toHaveText(ja ? '互換表示で再試行' : 'Retry in compatibility mode');
  });
  // A manual retry creates a new viewer, with its own load attempt counter.
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.pannellum = { outcome: 'loaded' }; });
  await retry.click();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#scene-next')).toBeEnabled();
});

test('configuration and image failures never display server details', async ({ page }) => {
  await open(page, 'mode=public');
  await page.evaluate(() => onConfigLoaded({ errorCode: 'CONFIG_UNAVAILABLE', error: 'private-path' }));
  const loading = page.locator('#loading');
  await expect(loading).not.toContainText('private-path');
  await roundTrip(page, async ja => {
    await expect(loading).toContainText(ja ? '設定の読み込みに失敗しました' : 'Could not load the tour settings');
  });
  await page.evaluate(() => onConfigLoaded({ errorCode: 'IMAGE_UNAVAILABLE', error: 'private-path' }));
  await expect(loading).toContainText('Could not load the image');
  await page.evaluate(() => onConfigLoaded({ code: 'SCENE_UNAVAILABLE', error: 'private-path' }));
  await expect(loading).toContainText('Could not load the photo list');
  await page.evaluate(() => onConfigLoaded({ errorCode: 'view.next', error: 'private-path' }));
  await expect(loading).toContainText('Could not load the tour settings');
  await expect(loading).not.toContainText('private-path');
  await page.evaluate(() => {
    deliveryMode = 'base64';
    __HARNESS_BEHAVIOR__.getImageDataUri = { response: { success: false, error: 'private-path', errorCode: 'IMAGE_UNAVAILABLE' } };
    loadSingleImageScene({ fileId: 'unavailable', imageUrl: 'invalid' });
  });
  await expect(loading.locator('button')).toBeVisible();
  await roundTrip(page, async ja => {
    await expect(loading).not.toContainText('private-path');
    await expect(loading).toContainText(ja ? '画像を読み込めませんでした' : 'Could not load the image');
  });
});

test('QR and clipboard failures show safe localized guidance', async ({ page }) => {
  await open(page, 'mode=edit');
  await page.locator('#embed-btn').click();
  await page.evaluate(() => {
    appBaseUrl = 'https://example.org/' + 'x'.repeat(4000);
    document.querySelector('input[value="qr"]').click();
    document.execCommand = () => false;
    fallbackCopy_(document.getElementById('share-output'));
  });
  await roundTrip(page, async ja => {
    await expect(page.locator('#share-qr-code')).toContainText(ja ? '長すぎます' : 'too long');
    await expect(page.locator('#toast-msg')).toContainText(ja ? '手動でコピー' : 'Copy the text manually');
  });
  await page.evaluate(() => {
    appBaseUrl = location.origin;
    updateShareOutput();
  });
  await roundTrip(page, async () => {
    await expect(page.locator('#share-qr-code svg')).toBeVisible();
  });
});

test('empty and unnamed scenes use translated fallbacks without renaming files', async ({ page }) => {
  await open(page, 'mode=public');
  await page.evaluate(() => {
    const current = getSceneImageById(currentFileId);
    current.name = current.displayName = current.driveName = '';
    buildSceneSidebar(allImages);
    syncActiveSceneItem(currentFileId);
  });
  await roundTrip(page, async ja => {
    await expect(page.locator('.scene-item.active .scene-item-name')).toHaveText(ja ? '名前のない写真' : 'Untitled photo');
    await expect(page.locator('#scene-place')).toHaveText(ja ? '名前のない写真' : 'Untitled photo');
    expect(await page.evaluate(() => getSceneImageById(currentFileId).name)).toBe('');
  });
  await page.evaluate(() => onConfigLoaded({ images: [] }));
  await roundTrip(page, async ja => {
    await expect(page.locator('#scene-place')).toHaveText(ja ? '写真を選択' : 'Choose a photo');
    await expect(page.locator('#loading')).toHaveText(ja ? '写真がありません。' : 'No photos available.');
  });
});

test('failed quiz attachments and missing answers stay localized', async ({ page }) => {
  await open(page, 'mode=public');
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.getHotspotPhotoDataUri = __HARNESS_BEHAVIOR__.getHotspotAudioData = {
      response: { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: 'private-path' }
    };
    onMarkerClick(null, { id: 'quiz', markerIcon: 'quiz', audioId: 'audio', photoId: 'photo' });
  });
  await page.locator('#quiz-flip-button').click();
  await roundTrip(page, async ja => {
    await expect(page.locator('#quiz-card-answer')).toHaveText(ja ? '答えが設定されていません' : 'No answer provided');
    await expect(page.locator('#popup-photo-area')).toHaveText(ja ? '写真を読み込めませんでした' : 'Could not load the photo');
    await expect(page.locator('.info-popup-audio-status')).toHaveText(ja ? '音声を読み込めませんでした' : 'Could not load the audio');
    await expect(page.locator('#quiz-modal-overlay')).not.toContainText('private-path');
  });
});

test('narrow screens keep the view-only label and embed option on one line', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, '');
  const heightInLines = el => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight);
  await roundTrip(page, async () => {
    expect(await page.locator('#view-only-notice strong').evaluate(heightInLines)).toBeLessThan(1.1);
  });
  await open(page, 'mode=edit');
  await page.locator('#embed-btn').click();
  await roundTrip(page, async () => {
    expect(await page.locator('label:has([value="iframe"]) span:last-child').evaluate(heightInLines)).toBeLessThan(1.1);
    expect(await page.locator('.embed-modal-body').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});

test('clipboard denial allows manual copying, even from the QR panel', async ({ page }) => {
  await open(page, 'mode=edit');
  await page.locator('#embed-btn').click();
  await page.locator('label:has([value="qr"])').click();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      get() { throw new DOMException('private-path', 'SecurityError'); }
    });
    document.execCommand = () => false;
  });
  await page.locator('.share-qr-copy-btn').click();
  await expect(page.locator('#share-output')).toBeVisible();
  await expect(page.locator('#toast')).toHaveCSS('opacity', '1');
  // Include the normally click-through notification in the hit test.
  expect(await page.locator('#toast').evaluate(toast => {
    const bounds = toast.getBoundingClientRect();
    toast.style.pointerEvents = 'auto';
    const top = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    toast.style.removeProperty('pointer-events');
    return toast.contains(top);
  })).toBe(true);
  await roundTrip(page, async ja => {
    await expect(page.locator('#toast-msg')).toContainText(ja ? '手動でコピー' : 'Copy the text manually');
    await expect(page.locator('#share-output')).toHaveValue(/mode=public/);
  });
  await page.locator('.embed-modal-close').click();
  await expect(page.locator('#ui-overlay #toast')).toHaveCount(1);
});

test('folder errors and the open folder list follow the language without retriggering navigation', async ({ page }) => {
  await open(page, 'mode=public');
  await page.locator('#scene-list-toggle').click();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.navigateToFolder = { queue: [
      { response: { errorCode: 'SCENE_UNAVAILABLE', error: 'private-path' } }
    ] };
  });
  await page.locator('.scene-folder-item').click();
  await roundTrip(page, async ja => {
    await expect(page.locator('#toast-msg')).toContainText(ja ? 'フォルダを開けませんでした' : 'Could not open the folder');
    await expect(page.locator('#toast-msg')).not.toContainText('private-path');
  });
  await page.locator('.scene-folder-item').click();
  await roundTrip(page, async ja => {
    await expect(page.locator('#sidebar-back-btn')).toHaveAccessibleName(ja ? '戻る' : 'Back');
    expect(await page.evaluate(() => __HARNESS_CALLS__.filter(c => c.method === 'navigateToFolder').length)).toBe(2);
  });
});

test('permission denial uses the current language, with no second gyroscope request', async ({ page }) => {
  await open(page, 'mode=public');
  await page.evaluate(() => {
    viewer.isOrientationSupported = () => true;
    window.requests = 0;
    window.DeviceOrientationEvent = {
      requestPermission() {
        window.requests++;
        return new Promise(resolve => { window.deny = () => resolve('denied'); });
      }
    };
    syncSceneActionButtons();
  });
  const button = page.locator('#gyro-toggle-btn');
  await button.click();
  await page.evaluate(() => I18n.setLanguage('ja'));
  await expect(button).toHaveAccessibleName('ジャイロの起動を確認中');
  await page.evaluate(() => deny());
  await expect(page.locator('#toast-msg')).toContainText('ジャイロの許可が得られませんでした');
  await page.evaluate(() => I18n.setLanguage('en'));
  await expect(page.locator('#toast-msg')).toContainText('Gyroscope access was denied.');
  await expect(button).toHaveAccessibleName('Turn on gyroscope');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => requests)).toBe(1);
});
