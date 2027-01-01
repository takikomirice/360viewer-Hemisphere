const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');

let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { if (server) await server.close(); });

async function open(page, query) {
  await page.goto('/?imageDelay=10&delivery=direct&' + query);
  await expect(page.locator('body')).toHaveAttribute('data-harness-ready', 'true');
}

test('English needs no pack, Japanese survives reload, and removing the pack restores English', async ({page}) => {
  await page.setViewportSize({width:320, height:568});
  await open(page, 'mode=public&pack=none');
  const root = page.locator('html');
  const select = page.locator('#language-select');
  const trigger = page.locator('#language-trigger');
  await expect(root).toHaveAttribute('lang','en');
  await expect(select).toHaveCount(0);
  await expect(trigger).toHaveCount(0);
  const bar = page.locator('.topbar-right');
  const width = (await bar.boundingBox()).width;
  await open(page, 'mode=public&pack=ja');
  await expect(root).toHaveAttribute('lang','en');
  expect((await bar.boundingBox()).width).toBe(width);
  // Account for the ordinary delayed prefetch before measuring a switch.
  await expect.poll(() => page.evaluate(() => __HARNESS_CALLS__
    .filter(c => c.method === 'loadHotspots' && c.completedAt).map(c => c.args[0])))
    .toEqual(['fixture-scene-360', 'fixture-scene-2d']);
  await trigger.click({timeout:3000});
  await expect(select).toHaveAccessibleName('Language');
  const loaded = await page.evaluate(() => {
    window.pageMarker = 1;
    return [__HARNESS_CALLS__.length, __HARNESS_IMAGE_REQUESTS__.length, __HARNESS_VIEWER_CREATIONS__.length];
  });
  const result = await select.evaluate(el => {
    const add = EventTarget.prototype.addEventListener;
    let listeners = 0;
    EventTarget.prototype.addEventListener = function(...args) { listeners++; return add.apply(this, args); };
    try {
      el.value = 'ja';
      el.dispatchEvent(new Event('change', {bubbles:true}));
      return [listeners, localStorage.getItem('hemisphere.language')];
    } finally { EventTarget.prototype.addEventListener = add; }
  });
  expect(result).toEqual([0,'ja']);
  await expect(trigger).toHaveAccessibleName('その他の操作');
  await expect(select).toHaveAccessibleName('言語');
  await expect(root).toHaveAttribute('lang','ja');
  await expect(page).toHaveTitle(/ビューア/);
  expect(await page.evaluate(() => [window.pageMarker, __HARNESS_CALLS__.length,
    __HARNESS_IMAGE_REQUESTS__.length, __HARNESS_VIEWER_CREATIONS__.length])).toEqual([1,...loaded]);
  await page.reload();
  await expect(root).toHaveAttribute('lang','ja');
  await expect(select).toHaveValue('ja');
  await open(page, 'mode=public&pack=none');
  await expect(root).toHaveAttribute('lang','en');
  await expect(select).toHaveCount(0);
  expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
});

test('embedded storage denial keeps language local and text-only updates preserve the input and icon', async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('blocked','SecurityError'); }
  }));
  await open(page, 'mode=internal&pack=ja');
  const result = await page.evaluate(() => {
    const field = document.createElement('input');
    field.value = '原文';
    field.setAttribute('data-i18n-placeholder','common.cancel');
    field.setAttribute('data-i18n-onclick','common.cancel');
    document.body.appendChild(field);
    const icon = document.querySelector('#language-trigger svg');
    field.focus();
    field.setSelectionRange(1,1);
    I18n.setLanguage('ja');
    return [field.placeholder, field.getAttribute('onclick'), field.value, document.activeElement === field,
      field.selectionStart, icon?.isConnected, document.documentElement.lang, __HARNESS_ERRORS__];
  });
  expect(result).toEqual(['キャンセル',null,'原文',true,1,true,'ja',[]]);
});

test('the owner menu and preview use a single language control with no duplicate handlers', async ({page}) => {
  await open(page,'mode=edit&pack=ja');
  await page.locator('#mode-toggle').click();
  await expect(page.getByRole('button',{ name:'More actions', exact:true })).toHaveCount(1);
  for (const code of ['ja','en']) {
    await page.locator('#bulk-input-trigger').click();
    await page.locator('#bulk-input-dropdown #language-select').selectOption(code,{timeout:3000});
    await expect(page.locator('html')).toHaveAttribute('lang',code);
    await page.locator('#bulk-input-trigger').click();
  }
  await page.locator('#mode-toggle').click();
  await page.locator('#language-trigger').click();
  await page.locator('#language-select').selectOption('ja');
  await expect(page.locator('html')).toHaveAttribute('lang','ja');
  await expect(page.locator('#language-select')).toHaveCount(1);
  expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
});

test('keyboard opening More actions closes the language popover before moving its control', async ({page}) => {
  await open(page, 'mode=edit&pack=ja');
  await page.locator('#mode-toggle').click();
  const globe = page.locator('#language-trigger');
  const more = page.locator('#bulk-input-trigger');
  await globe.press('Enter');
  await expect(page.locator('#language-menu')).toBeVisible();
  await more.press('Enter');
  await expect(page.locator('#bulk-input-dropdown #language-select')).toBeVisible();
  expect.soft(await page.locator('#language-menu').isVisible()).toBe(false);
  await page.keyboard.press('Escape');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeFocused();
  await globe.press('Enter');
  await expect(page.locator('#language-menu #language-select')).toBeVisible();
});

test('a declined edit entry keeps the globe centered when the mode badge is hidden', async ({page}) => {
  await page.setViewportSize({width:360, height:640});
  await open(page, 'mode=edit&role=viewer&pack=ja');
  await expect(page.locator('#mode-badge')).toBeHidden();
  const trigger = page.locator('#language-trigger');
  const button = await trigger.boundingBox();
  const icon = await trigger.locator('svg').boundingBox();
  expect(icon.y + icon.height / 2).toBeCloseTo(button.y + button.height / 2, 0);
  await trigger.click();
  await page.locator('#language-select').selectOption('ja');
  await expect(page.locator('#edit-access-warning')).toContainText('閲覧専用');
});

for (const pack of ['none', 'ja']) {
  test('English mode badge leaves room for one row of controls with pack=' + pack, async ({page}) => {
    await open(page, 'mode=edit&pack=' + pack);
    await page.evaluate(() => {
      window.DeviceOrientationEvent = function () {};
      viewer.isOrientationSupported = () => true;
      syncSceneActionButtons();
    });
    await expect(page.locator('#gyro-toggle-btn')).toBeVisible();
    // Check either side of the breakpoints for the badge, globe, title and full-size tools.
    for (const width of [409, 412, 414, 420, 440, 441, 453, 500, 501, 590, 591, 600, 620, 621, 375]) {
      await page.setViewportSize({width, height:700});
      if (width === 375) await page.locator('#mode-toggle').click();
      await expect(page.locator('#mode-label')).toHaveText(width === 375 ? 'Editing' : 'Viewing');
      const controls = await page.locator('.topbar-right button:visible').evaluateAll(buttons =>
        buttons.map(button => button.getBoundingClientRect().y));
      expect(controls.length).toBe(width === 375 ? 7 : 8);
      expect.soft(new Set(controls).size, 'width ' + width).toBe(1);
    }
  });
}

test('narrow editing keeps the language globe, current mode and toolbar usable together', async ({page}) => {
  await page.setViewportSize({width:430, height:810});
  await open(page, 'mode=edit&pack=ja');
  await page.evaluate(() => {
    window.DeviceOrientationEvent = function () {};
    viewer.isOrientationSupported = () => true;
    syncSceneActionButtons();
  });
  const trigger = page.locator('#language-trigger');
  for (const width of [430, 390]) {
    if (width === 390) await page.locator('#mode-toggle').click();
    await page.setViewportSize({width, height:810});
    for (const code of ['ja', 'en']) {
      await expect(trigger.locator('svg')).toBeVisible();
      await trigger.click();
      await page.locator('#language-select').selectOption(code);
      await page.keyboard.press('Escape');
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      const label = await page.locator('#mode-label').boundingBox();
      const icon = await trigger.locator('svg').boundingBox();
      expect(icon.y + icon.height <= label.y || icon.x + icon.width <= label.x).toBe(true);
      const actions = page.locator('.topbar-right button:visible');
      const rows = await actions.evaluateAll(buttons =>
        new Set(buttons.map(btn => btn.getBoundingClientRect().y)).size);
      expect(rows, width + ' ' + code).toBe(1);
    }
  }
});
