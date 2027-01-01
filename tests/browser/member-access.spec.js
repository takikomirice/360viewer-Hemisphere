const fs = require('node:fs');
const { openJapaneseTour } = require('./language');
const vm = require('node:vm');
const { test, expect } = require('@playwright/test');
const { createMemberApp, installer } = require('../helpers/member-app');
const { createClock, createClassroom } = require('../helpers/access-fixtures');
const { renderPage } = require('./harness-server');

const author = 'author@example.test';
const peer = 'peer@example.test';
const hour = 3600000;

// The integrated save appends to both sheets. Reload through loadHotspots using the same rows.
function appendSheet(header) {
  const rows = [header];
  return {
    rows,
    getLastRow: () => rows.length,
    getLastColumn: () => header.length,
    appendRow: row => rows.push([...row]),
    getRange(row, col, height, width) {
      return {
        getValues: () => rows.slice(row - 1, row - 1 + height).map(r => r.slice(col - 1, col - 1 + width)),
        getFormulas: () => Array.from({ length: height }, () => Array(width).fill(''))
      };
    }
  };
}

async function tour(page, type = '360') {
  const { gas, session, parent, state } = createMemberApp({
    members: [['author', author, '', 'self', false], ['peer', peer, '', 'self', false]]
  });
  vm.runInContext(fs.readFileSync(require.resolve('../../Ja.js'), 'utf8'), gas);
  session.activeEmail = author;
  const info = appendSheet(vm.runInContext('INFO_HEADERS', gas));
  const hotspotOwners = appendSheet(vm.runInContext('HOTSPOT_OWNER_HEADERS', gas));
  const lookup = parent.getSheetByName;
  parent.getSheetByName = name => lookup(name) || { info, hotspotOwners }[name];
  const clock = createClock();
  gas.Date = clock.Date;
  gas.Utilities.formatDate = date => date.toISOString();
  session.getScriptTimeZone = () => 'UTC';
  gas.Classroom = createClassroom();
  gas.getAppConfig_ = () => ({ IMAGE_DRIVE_URL: 'https://drive.google.com/drive/folders/rootfolder12345678901234567890' });
  const scene = { id: 'hall', type, name: 'Hall', isHome: true, isRootScene: true,
    imageUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"/>') };
  gas.syncDriveFolderToScenes_ = () => ({ images: [scene] });
  gas.getEditableSceneContext_ = fileId => ({ fileId, scene, rootFolderId: 'root' });
  gas.getOrExtractNorthOffset_ = () => 0;

  // Every navigation (including reload and iframe) uses the current server-side identity.
  gas.HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    createTemplateFromFile: () => ({
      evaluate() { return this; }, addMetaTag() { return this; }, setTitle() { return this; },
      setXFrameOptionsMode(mode) { this.frameMode = mode; }
    })
  };
  await page.route(url => url.pathname === '/', route => {
    const url = new URL(route.request().url());
    const template = gas.doGet({ parameter: Object.fromEntries(url.searchParams) });
    return route.fulfill({
      contentType: 'text/html; charset=utf-8',
      headers: template.frameMode === 'ALLOWALL' ? {} : { 'X-Frame-Options': 'DENY' },
      body: renderPage(url.href, template)
    });
  });
  const bindings = ['getConfig', 'loadHotspots', 'saveHotspot'];
  for (const method of bindings) {
    await page.exposeFunction('rpc_' + method, (...args) => gas[method](...args));
  }
  await page.addInitScript(names => {
    document.addEventListener('DOMContentLoaded', () => {
      if (!window.__HARNESS_BEHAVIOR__) return;
      for (const name of names) __HARNESS_BEHAVIOR__[name] = window['rpc_' + name];
    });
  }, bindings);
  await page.clock.install({ time: clock.Date.now() });
  async function advance(hours) {
    clock.advance(hours * hour);
    // A 29-day jump exceeds Playwright's signed 32-bit timer range.
    if (hours * hour > 0x7fffffff) await page.clock.setSystemTime(clock.Date.now());
    else await page.clock.fastForward(hours * hour);
  }
  await openJapaneseTour(page, '/?mode=edit');
  await ready(page, type);
  return { gas, session, state, parent, advance, info: info.rows, owners: hotspotOwners.rows };
}

async function ready(frame, type) {
  await frame.waitForFunction(() => document.body.dataset.harnessReady === 'true' && sceneDisplayReady);
  expect(await frame.evaluate(() => [currentFileId, is2DMode, __HARNESS_ERRORS__])).toEqual(['hall', type === '2D', []]);
  await expect(frame.locator(type === '2D' ? '#flat-map-img' : '.playwright-panorama-surface')).toBeVisible();
}

const methods = frame => frame.evaluate(() => __HARNESS_CALLS__.map(call => call.method));

async function publicView(frame, type) {
  await ready(frame, type);
  await expect(frame.locator('#mode-toggle')).toBeHidden();
  await expect(frame.locator('#members-open')).toBeHidden();
  expect(await frame.evaluate(() => [appMode, canEdit, canManage, actorKey, window.__EDIT_ACCESS__]))
    .toEqual(['public', false, false, '', null]);
  expect(await methods(frame)).toEqual(['getConfig', 'loadHotspots']);
  expect(await frame.evaluate(() => __HARNESS_CALLS__[1].args)).toEqual(['hall']);
}

for (const [device, viewport] of [['desktop', { width: 1360, height: 810 }], ['phone', { width: 390, height: 844 }]]) {
  test.describe(device, () => {
    test.use({ viewport, hasTouch: device === 'phone', isMobile: device === 'phone' });
    for (const type of ['360', '2D']) {
      test(type + ' editor preview, public link, iframe and QR use the right access', async ({ page }) => {
        const { gas, session, state } = await tour(page, type);
        const toggle = page.locator('#mode-toggle');
        await toggle.click();
        await expect(page.locator('#edit-banner')).toBeVisible();
        await expect(page.locator('#members-open')).toBeHidden();
        expect(await page.evaluate(() => [canEdit, canManage, isEditMode])).toEqual([true, false, true]);
        await toggle.click();
        await expect(page.locator('body')).toHaveClass(/preview-mode/);
        await expect(page.locator('#edit-banner')).toBeHidden();
        await page.locator(type === '2D' ? '#flat-map-img' : '#panorama').click();
        await expect(page.locator('#hotspot-popup')).toBeHidden();
        await toggle.click();
        await expect(page.locator('#edit-banner')).toBeVisible();
        expect(await methods(page)).toEqual(['getConfig', 'loadHotspots']);

        await page.locator('#embed-btn').click();
        await page.locator('label:has(input[name="share-target"][value="scene"])').click();
        const url = await page.locator('#share-output').inputValue();
        expect(Object.fromEntries(new URL(url).searchParams)).toEqual({ mode: 'public', delivery: 'auto', scene: 'hall' });
        await page.locator('label:has(input[name="share-format"][value="iframe"])').click();
        const iframe = await page.locator('#share-output').inputValue();
        // Capture the encoder input, not the hidden URL field beside the QR code.
        await page.evaluate(() => {
          const encode = createQrMatrix;
          createQrMatrix = text => { window.qrPayload = text; return encode(text); };
        });
        await page.locator('label:has(input[name="share-format"][value="qr"])').click();
        await expect(page.locator('#share-qr-code svg path')).toHaveCount(1);
        const qr = await page.evaluate(() => window.qrPayload);
        expect(qr).toBe(url);

        state.reads.length = 0;
        let identityReads = 0;
        const activeUser = session.getActiveUser.bind(session);
        session.getActiveUser = () => { identityReads++; return activeUser(); };
        await page.goto(url);
        await publicView(page, type);
        session.activeEmail = installer;
        await page.goto('about:blank');
        await page.setContent(iframe);
        await expect(page.locator('iframe')).toHaveAttribute('src', url);
        await publicView(page.frame({ url }), type);
        session.activeEmail = '';
        await page.goto(qr);
        await publicView(page, type);
        expect(identityReads).toBe(0);
        expect(state.reads).toEqual(['info', 'info', 'info']);
        expect(gas.Classroom.calls).toEqual([]);
      });
    }
  });
}

async function draft(page) {
  await page.locator('#mode-toggle').click();
  await page.locator('#panorama').click();
  await page.locator('#hs-type-selector .hs-type-btn').first().click();
  await page.locator('#input-label').fill('講堂');
  await page.locator('#input-desc').fill('未送信の説明');
}

// The first two reads authorize the editor before and inside the lock. A later read opens the data sheet.
for (const [operation, failAt] of [['list', 1], ['openById', 1], ['getDeveloperMetadata', 1],
  ['openById', 3], ['getDeveloperMetadata', 3]]) {
  test(`draft stays until the editor retries after failure of ${operation} #${failAt}`, async ({ page }) => {
    const { gas, info, owners, advance, parent } = await tour(page);
    await draft(page);
    const service = { list: gas.Drive.Permissions, openById: gas.SpreadsheetApp, getDeveloperMetadata: parent }[operation];
    const original = service[operation];
    let reads = 0;
    service[operation] = (...args) => {
      if (++reads === failAt) throw Error('temporary service failure');
      return original(...args);
    };
    await page.locator('#btn-save').click();
    await page.waitForFunction(() => !hotspotSaveUiRequestId && __HARNESS_CALLS__.some(c => c.method === 'saveHotspot'));
    await expect(page.locator('#input-desc')).toHaveValue('未送信の説明');
    await expect(page.locator('#hotspot-popup')).toBeVisible();
    const message = await page.locator('#toast-msg').textContent();
    expect(message).toMatch(/確認|照合/);
    expect(message).not.toMatch(/通信エラー|ACCESS_CHECK_FAILED/);
    expect(info).toHaveLength(1);
    expect(owners).toHaveLength(1);
    service[operation] = original;
    await advance(1);
    expect((await methods(page)).filter(name => name === 'saveHotspot')).toHaveLength(1);
    await page.locator('#btn-save').click();
    await expect(page.locator('#hotspot-popup')).toBeHidden();
    expect(info).toHaveLength(2);
    expect(info[1][3]).toBe('未送信の説明');
    expect(owners).toHaveLength(2);
  });
}

test('same editor saves once after seven hours and can revisit tomorrow and on day 30', async ({ page }) => {
  const { advance, info, owners, session } = await tour(page);
  await draft(page);
  await advance(7);
  await expect(page.locator('#input-desc')).toHaveValue('未送信の説明');
  expect(await methods(page)).toEqual(['getConfig', 'loadHotspots']);
  await page.locator('#btn-save').click();
  await expect(page.locator('#hotspot-popup')).toBeHidden();
  expect(info).toHaveLength(2);
  expect(info[1].slice(1, 4)).toEqual(['hall', '講堂', '未送信の説明']);
  expect(owners.slice(1)).toEqual([[info[1][12], 'author', '']]);
  await advance(17);
  expect(await methods(page)).toEqual(['getConfig', 'loadHotspots', 'saveHotspot']);
  for (const day of [1, 30]) {
    if (day === 30) await advance(29 * 24);
    await page.reload();
    await ready(page, '360');
    expect(await page.evaluate(() => new Date().getUTCDate())).toBe(day + 1);
    await page.locator('#mode-toggle').click();
    expect(await page.evaluate(() => [...editableHotspotIds])).toEqual([info[1][12]]);
    expect(await methods(page)).toEqual(['getConfig', 'loadHotspots']);
  }
  session.activeEmail = peer;
  await page.reload();
  await ready(page, '360');
  await page.locator('#mode-toggle').click();
  await expect(page.locator('.hs-marker[data-hotspot-id]')).toHaveCount(1);
  expect(await page.evaluate(() => [...editableHotspotIds])).toEqual([]);
});

for (const [change, email] of [['stop', author], ['switch', peer], ['logout', ''], ['unregistered', 'new@example.test']]) {
  test('old draft is rejected once, erased and not restored on reload after ' + change, async ({ page }) => {
    const { gas, session, advance, info, owners } = await tour(page);
    const key = await page.evaluate(() => actorKey);
    await draft(page);
    await advance(7);
    if (change === 'stop') {
      session.activeEmail = installer;
      const owner = { __actor: gas.getEditAccess_().actorKey };
      const { revision } = gas.listMembers(owner);
      gas.updateMember({ ...owner, revision, memberId: 'author', disabled: true });
    }
    session.activeEmail = email;
    await page.locator('#btn-save').click();
    await expect(page.locator('#edit-access-warning')).toContainText('未保存');
    await expect(page.locator('#edit-access-warning')).toContainText('保存できませんでした');
    await expect(page.locator('#hotspot-popup')).toBeHidden();
    await expect(page.locator('.hs-marker-draft')).toHaveCount(0);
    await expect(page.locator('#mode-toggle')).toBeHidden();
    await expect(page.locator('#input-label')).toHaveValue('');
    await expect(page.locator('#input-desc')).toHaveValue('');
    await advance(1);
    expect(await methods(page)).toEqual(['getConfig', 'loadHotspots', 'saveHotspot']);
    expect(await page.evaluate(() => [actorKey, canEdit, isEditMode, editableHotspotIds.size, __HARNESS_ERRORS__]))
      .toEqual(['', false, false, 0, []]);
    expect(info).toHaveLength(1);
    expect(owners).toHaveLength(1);
    await page.reload();
    await ready(page, '360');
    await expect(page.locator('#mode-toggle')).toBeVisible({ visible: email === peer });
    expect(await page.evaluate(() => actorKey)).not.toBe(key);
    await expect(page.locator('#input-desc')).toHaveValue('');
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/講堂|未送信の説明/);
  });
}
